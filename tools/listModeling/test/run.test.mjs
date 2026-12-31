import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { toolVersion } from '../src/cli.mjs';
import { formatBytes } from '../src/inputs.mjs';
import { BIN, SAMPLES, TOOL_DIR, readJson, runTool, stagingFolders, tempDir, writeSample } from './helpers.mjs';

const claudeOnPath = (name) => (name === 'claude' ? '/usr/bin/claude' : null);

// ---- the entry point --------------------------------------------------------

test('git does not ignore the entry point of the tool', (t) => {
  // A repository often ignores every folder named bin as build output. This one holds
  // source, and a clone without it cannot start the tool.
  const result = spawnSync('git', ['check-ignore', '-q', BIN], { cwd: TOOL_DIR, encoding: 'utf8' });
  if (result.error || result.status === null || result.status > 1) {
    t.skip('git is not at hand, or the tool is not inside a repository');
    return;
  }
  assert.equal(result.status, 1, 'git check-ignore reports the entry point as ignored');
});

// ---- version and help -------------------------------------------------------

test('--version and -v print the version and nothing else', async (t) => {
  for (const flag of ['--version', '-v']) {
    const result = await runTool(t, [flag]);
    assert.equal(result.code, 0);
    assert.equal(result.out, `${toolVersion()}\n`);
    assert.equal(result.err, '');
  }
});

test('--help and -h print the help and the saved settings', async (t) => {
  for (const flag of ['--help', '-h']) {
    const result = await runTool(t, [flag]);
    assert.equal(result.code, 0);
    assert.match(result.out, /^listModeling \S+\n/);
    assert.match(result.out, /Usage: listModeling \[options\] \[image \.\.\.\]/);
    assert.ok(result.out.includes(`Saved settings: none yet. They will be kept in ${result.settingsFile}`));
    assert.equal(result.err, '');
    assert.equal(fs.existsSync(result.settingsFile), false, 'showing the help must not write the settings');
  }
});

test('nothing at all gives the help and the saved settings', async (t) => {
  const result = await runTool(t, []);
  assert.equal(result.code, 0);
  assert.match(result.out, /Usage: listModeling/);
  assert.match(result.out, /Saved settings: none yet/);
  assert.equal(result.err, '');
});

test('the help shows what is saved', async (t) => {
  const home = tempDir(t);
  await runTool(t, ['-a', 'claude', '-m', 'opus5.5', '-e', 'extra'], { home });

  const result = await runTool(t, ['--help'], { home });
  assert.equal(result.code, 0);
  assert.ok(
    result.out.endsWith(
      `Saved settings (${result.settingsFile}):\n  AI tool: claude\n  model:   opus5.5\n  effort:  extra\n`,
    ),
    result.out,
  );
});

test('--help wins over everything else on the line', async (t) => {
  const result = await runTool(t, ['plate.png', '-a', 'codex', '--version', '--help']);
  assert.equal(result.code, 0);
  assert.match(result.out, /Usage: listModeling/);
  assert.equal(fs.existsSync(result.settingsFile), false);
});

// ---- saving the settings ----------------------------------------------------

test('-a, -m and -e without an image are saved, and the settings and their file are printed', async (t) => {
  const result = await runTool(t, ['-a', 'claude', '-m', 'opus5.5', '-e', 'extra']);
  assert.equal(result.code, 0);
  assert.equal(result.err, '');
  assert.deepEqual(readJson(result.settingsFile), { aiTool: 'claude', model: 'opus5.5', effort: 'extra' });
  assert.equal(
    result.out,
    `Saved settings (${result.settingsFile}):\n  AI tool: claude\n  model:   opus5.5\n  effort:  extra\n`,
  );
});

test('the long forms save too, and the words are kept in lower case', async (t) => {
  const result = await runTool(t, ['--ai-tool', 'Claude', '--model', ' Opus5.5 ', '--effort', 'XHigh']);
  assert.equal(result.code, 0);
  // The effort is kept as typed, not as the level it stands for: it is read again on each run.
  assert.deepEqual(readJson(result.settingsFile), { aiTool: 'claude', model: 'opus5.5', effort: 'xhigh' });
});

test('saving merges: one value given changes only that one', async (t) => {
  const home = tempDir(t);
  await runTool(t, ['-a', 'claude', '-m', 'opus5.5', '-e', 'extra'], { home });

  const result = await runTool(t, ['-e', 'high'], { home });
  assert.equal(result.code, 0);
  assert.deepEqual(readJson(result.settingsFile), { aiTool: 'claude', model: 'opus5.5', effort: 'high' });

  await runTool(t, ['-a', 'copilot'], { home });
  assert.deepEqual(readJson(result.settingsFile), { aiTool: 'copilot', model: 'opus5.5', effort: 'high' });
});

test('an empty value removes that setting', async (t) => {
  const home = tempDir(t);
  await runTool(t, ['-a', 'claude', '-m', 'opus5.5', '-e', 'extra'], { home });

  const result = await runTool(t, ['-m', ''], { home });
  assert.equal(result.code, 0);
  assert.deepEqual(readJson(result.settingsFile), { aiTool: 'claude', effort: 'extra' });
  assert.match(result.out, /model: {3}not set \(the AI tool's own default\)/);

  await runTool(t, ['-a', '', '-e', ''], { home });
  assert.deepEqual(readJson(result.settingsFile), {});
});

test('an AI tool or an effort that no run would accept is not saved', async (t) => {
  const tool = await runTool(t, ['-a', 'chatbot', '-m', 'opus5.5']);
  assert.equal(tool.code, 2);
  assert.match(tool.err, /^listModeling: Unknown AI tool "chatbot"\. Use claude, codex, copilot or gemini\.\n$/);
  assert.equal(tool.out, '');
  assert.equal(fs.existsSync(tool.settingsFile), false);

  const effort = await runTool(t, ['-e', 'silly']);
  assert.equal(effort.code, 2);
  assert.match(effort.err, /Unknown effort "silly"\. Use low, medium, high, extra or max\./);
  assert.equal(fs.existsSync(effort.settingsFile), false);
});

test('any model name is saved: the tool keeps no list of models', async (t) => {
  const result = await runTool(t, ['-m', 'some-future-model-9']);
  assert.equal(result.code, 0);
  assert.deepEqual(readJson(result.settingsFile), { model: 'some-future-model-9' });
});

test('saving over a settings file that is not JSON writes it anew and says so', async (t) => {
  const home = tempDir(t);
  const file = path.join(home, 'settings.json');
  fs.writeFileSync(file, 'not json');

  const result = await runTool(t, ['-a', 'claude'], { home });
  assert.equal(result.code, 0);
  assert.match(result.err, /^Note: the settings file is written anew \(.*settings\.json\): it is not valid JSON\.\n$/);
  assert.deepEqual(readJson(file), { aiTool: 'claude' });
});

test('settings that cannot be written fail the call with the reason', async (t) => {
  // The settings folder is a file, so no file can be made inside it.
  const blocker = path.join(tempDir(t), 'not-a-folder');
  fs.writeFileSync(blocker, '');

  const result = await runTool(t, ['-a', 'claude'], { home: blocker });
  assert.equal(result.code, 1);
  assert.match(result.err, /^listModeling: The settings could not be saved to /m);
  assert.equal(result.out, '');
});

// ---- where the settings file is ---------------------------------------------

test('_LIST_MODELING_HOME names the folder of the settings file', async (t) => {
  const home = path.join(tempDir(t), 'made', 'on', 'demand');
  const result = await runTool(t, ['-e', 'low'], { home });
  assert.equal(result.code, 0);
  assert.deepEqual(readJson(path.join(home, 'settings.json')), { effort: 'low' });
});

test('without _LIST_MODELING_HOME the file is in the place of the platform', async (t) => {
  const base = tempDir(t);
  const cases = [
    {
      platform: 'win32',
      env: { APPDATA: path.join(base, 'Roaming') },
      file: path.join(base, 'Roaming', 'list-modeling', 'settings.json'),
    },
    {
      platform: 'linux',
      env: { XDG_CONFIG_HOME: path.join(base, 'xdg') },
      file: path.join(base, 'xdg', 'list-modeling', 'settings.json'),
    },
  ];
  // Each layout can only be written on its own kind of machine.
  const mine = cases.find((entry) => (entry.platform === 'win32') === (process.platform === 'win32'));

  const result = await runTool(t, ['-m', 'sonnet'], {
    overrides: { env: mine.env, platform: process.platform, homedir: path.join(base, 'home') },
  });
  assert.equal(result.code, 0);
  assert.deepEqual(readJson(mine.file), { model: 'sonnet' });
  assert.ok(result.out.includes(mine.file));
});

// ---- wrong calls ------------------------------------------------------------

test('an unknown option is exit 2, with the option and a pointer to the help on standard error', async (t) => {
  const result = await runTool(t, ['plate.png', '--bogus']);
  assert.equal(result.code, 2);
  assert.equal(result.out, '');
  assert.equal(result.err, "listModeling: Unknown option '--bogus'.\nRun listModeling --help to see the options.\n");
});

test('an option that needs an image, given without one, is exit 2', async (t) => {
  const lines = [
    [['-l', 'plate.md'], /No image was given, and --list-file needs one\.\n$/],
    [['-o', 'plate.md'], /--list-file needs one/],
    [['-p', 'A plate.'], /--prompt needs one/],
    [['--timeout', '60'], /--timeout needs one/],
    [['--repair-rounds', '0'], /--repair-rounds needs one/],
    [['--no-check'], /--no-check needs one/],
    [['--dry-run'], /--dry-run needs one/],
    [['--dry-run', '-p', 'A plate.'], /--prompt, --dry-run need one/],
  ];
  for (const [argv, pattern] of lines) {
    const result = await runTool(t, argv);
    assert.equal(result.code, 2, argv.join(' '));
    assert.match(result.err, pattern);
    assert.equal(result.out, '');
  }
});

test('settings are not saved when the line also holds an option that needs an image', async (t) => {
  const result = await runTool(t, ['-a', 'claude', '-l', 'plate.md']);
  assert.equal(result.code, 2);
  assert.match(result.err, /--list-file needs one\. To save the AI tool, model or effort, give only -a, -m or -e\./);
  assert.equal(fs.existsSync(result.settingsFile), false);
});

// ---- with an image ----------------------------------------------------------

test('with an image, -a, -m and -e apply to that run and nothing is saved', async (t) => {
  const home = tempDir(t);
  await runTool(t, ['-a', 'claude', '-m', 'opus5.5', '-e', 'extra'], { home });
  const before = fs.readFileSync(path.join(home, 'settings.json'), 'utf8');

  const result = await runTool(t, ['plate.png', '-a', 'codex', '-m', 'gpt5', '-e', 'low', '--dry-run'], { home, samples: ['plate.png'] });
  assert.equal(result.code, 0);
  assert.match(result.out, /^AI tool: {2}codex \(from the command line\)$/m);
  assert.match(result.out, /^Model: {4}gpt5 \(from the command line\)$/m);
  assert.match(result.out, /^Effort: {3}low \(from the command line\)$/m);
  assert.equal(fs.readFileSync(path.join(home, 'settings.json'), 'utf8'), before);

  const fresh = await runTool(t, ['plate.png', '-a', 'codex', '--dry-run'], { samples: ['plate.png'] });
  assert.equal(fresh.code, 0);
  assert.equal(fs.existsSync(fresh.settingsFile), false);
});

test('the dry run shows what was resolved and where each value came from', async (t) => {
  const home = tempDir(t);
  const work = tempDir(t);
  await runTool(t, ['-a', 'claude', '-e', 'x-high'], { home });

  const result = await runTool(
    t,
    ['top view.png', '-i', 'side.png', '-p', 'An "L-shaped" plate, 5 thick.', '-l', 'lists/plate.md', '--dry-run'],
    { home, cwd: work, samples: ['top view.png', 'side.png'] },
  );
  assert.equal(result.code, 0);
  assert.equal(result.err, '');
  const size = formatBytes(SAMPLES['.png'].length);

  // The facts of the run follow the prompt, which ends at the last rule.
  const rule = `\n${'-'.repeat(72)}\n`;
  assert.match(result.out, /^Dry run: nothing is sent and no AI tool is started\.\n\nThe prompt that would be sent \(\d+ characters\):\n-{72}\n<guide>\n/);
  assert.equal(
    result.out.slice(result.out.lastIndexOf(rule) + rule.length),
    [
      '',
      'AI tool:  claude (from the saved settings)',
      "Model:    the AI tool's own default",
      'Effort:   extra (from the saved settings)',
      'Inputs:',
      `  1. ${path.join(work, 'top view.png')}`,
      `     PNG picture, ${size}: sent as input-1.png`,
      `  2. ${path.join(work, 'side.png')}`,
      `     PNG picture, ${size}: sent as input-2.png`,
      `Staging folder, kept for this dry run: ${stagingFolders(result.tmpdir)[0]}`,
      'Command:  claude -p --tools Read --output-format stream-json --verbose --no-session-persistence --safe-mode --effort xhigh',
      '          It is started in the staging folder and gets the prompt on standard input.',
      '          claude was not found on PATH: a real run would stop before this.',
      `List:     ${path.join(work, 'lists', 'plate.md')}`,
      'Timeout:  900 seconds (the default)',
      'Check:    on, 1 repair round',
      'Process:  none (the default)',
      'Fit text: no',
      'Materials: no',
      'Description from the person:',
      '  An "L-shaped" plate, 5 thick.',
      '',
    ].join('\n'),
  );
});

test('the dry run names standard output, the switches and an empty description', async (t) => {
  const result = await runTool(t, ['plate.png', '-a', 'gemini', '--no-check', '--timeout', '30', '--dry-run'], { samples: ['plate.png'] });
  assert.equal(result.code, 0);
  assert.match(result.out, /^List: {5}standard output$/m);
  assert.match(result.out, /^Timeout: {2}30 seconds \(from the command line\)$/m);
  assert.match(result.out, /^Check: {4}off$/m);
  assert.match(result.out, /^Description from the person:\n {2}\(none\)\n$/m);

  const unlimited = await runTool(t, ['plate.png', '-a', 'gemini', '--timeout', 'none', '--dry-run'], { samples: ['plate.png'] });
  assert.equal(unlimited.code, 0, unlimited.err);
  assert.match(unlimited.out, /^Timeout: {2}none, no limit \(from the command line\)$/m);

  const rounds = await runTool(t, ['plate.png', '-a', 'gemini', '--repair-rounds', '2', '--dry-run'], { samples: ['plate.png'] });
  assert.match(rounds.out, /^Check: {4}on, 2 repair rounds$/m);
});

test('with no AI tool chosen, the one found on PATH is used and named on standard error', async (t) => {
  const result = await runTool(t, ['plate.png', '--dry-run'], { findProgram: claudeOnPath, samples: ['plate.png'] });
  assert.equal(result.code, 0);
  assert.equal(result.err, 'Note: No AI tool is chosen, so the first one found is used: claude.\n');
  assert.match(result.out, /^AI tool: {2}claude \(the default\)$/m);
});

test('with no AI tool chosen and none installed, the call is wrong and points to getting started', async (t) => {
  const result = await runTool(t, ['plate.png', '--dry-run']);
  assert.equal(result.code, 2);
  assert.equal(result.out, '');
  assert.match(result.err, /^listModeling: No AI command line tool was found\./);
  assert.match(result.err, /\nGetting started: listModeling -a claude -m opus5\.5 -e extra/);
});

test('a settings file that is not JSON is ignored for a run, with a note', async (t) => {
  const home = tempDir(t);
  fs.writeFileSync(path.join(home, 'settings.json'), '{ broken');

  const result = await runTool(t, ['plate.png', '--dry-run'], { home, findProgram: claudeOnPath, samples: ['plate.png'] });
  assert.equal(result.code, 0);
  assert.match(result.err, /^Note: the settings file is ignored \(.*settings\.json\): it is not valid JSON\.\n/);
  assert.match(result.out, /^AI tool: {2}claude \(the default\)$/m);
});

test('a bad word in the saved settings stops a run and names the file', async (t) => {
  const home = tempDir(t);
  const file = path.join(home, 'settings.json');
  fs.writeFileSync(file, '{ "aiTool": "chatbot" }');

  const result = await runTool(t, ['plate.png', '--dry-run'], { home });
  assert.equal(result.code, 2);
  assert.ok(result.err.includes(`Unknown AI tool "chatbot" in the saved settings (${file}).`), result.err);
});

// ---- errors that are nobody's fault -----------------------------------------

test('an error the tool did not expect is exit 1 and says so', async (t) => {
  const result = await runTool(t, ['--version'], {
    overrides: {
      stdout: {
        write: () => {
          throw new Error('the pipe is gone');
        },
      },
    },
  });
  assert.equal(result.code, 1);
  assert.match(result.err, /^listModeling: an unexpected error stopped the run\.\nError: the pipe is gone/);
});

// ---- the real command -------------------------------------------------------

function startTool(t, args, { cwd } = {}) {
  const home = tempDir(t);
  return spawnSync(process.execPath, args, {
    cwd: cwd ?? home,
    env: { ...process.env, _LIST_MODELING_HOME: home },
    encoding: 'utf8',
  });
}

test('the entry script prints the version and ends with exit code 0', (t) => {
  const result = startTool(t, [BIN, '--version']);
  assert.equal(result.status, 0);
  assert.equal(result.stdout, `${toolVersion()}\n`);
  assert.equal(result.stderr, '');
});

test('the tool runs by the path of its folder, from another folder', (t) => {
  const result = startTool(t, [TOOL_DIR, '--version'], { cwd: os.tmpdir() });
  assert.equal(result.status, 0);
  assert.equal(result.stdout, `${toolVersion()}\n`);
});

test('the tool runs by the name of its folder, from the folder above it', (t) => {
  const result = startTool(t, [path.basename(TOOL_DIR), '--version'], { cwd: path.dirname(TOOL_DIR) });
  assert.equal(result.status, 0);
  assert.equal(result.stdout, `${toolVersion()}\n`);
});

test('the process ends with the exit code of the run, and errors go to standard error', (t) => {
  const result = startTool(t, [BIN, '--bogus']);
  assert.equal(result.status, 2);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /^listModeling: Unknown option '--bogus'\./);
});

test('the real command saves into _LIST_MODELING_HOME and reads it back', (t) => {
  const home = tempDir(t);
  // The staging folder of the dry run is made in the temp folder the process is told of.
  const temp = tempDir(t);
  const env = { ...process.env, _LIST_MODELING_HOME: home, TEMP: temp, TMP: temp, TMPDIR: temp };
  const options = { cwd: home, env, encoding: 'utf8' };
  writeSample(home, 'plate.png');

  const save = spawnSync(process.execPath, [BIN, '-a', 'claude', '-m', 'opus5.5', '-e', 'extra'], options);
  assert.equal(save.status, 0, save.stderr);
  assert.deepEqual(readJson(path.join(home, 'settings.json')), { aiTool: 'claude', model: 'opus5.5', effort: 'extra' });

  const dry = spawnSync(process.execPath, [BIN, 'plate.png', '--dry-run'], options);
  assert.equal(dry.status, 0, dry.stderr);
  assert.match(dry.stdout, /^AI tool: {2}claude \(from the saved settings\)$/m);
  assert.match(dry.stdout, /^Model: {4}opus5\.5 \(from the saved settings\)$/m);
  assert.match(dry.stdout, /^Effort: {3}extra \(from the saved settings\)$/m);
  assert.match(dry.stdout, /^ {5}PNG picture, \d+ bytes: sent as input-1\.png$/m);
  assert.equal(stagingFolders(temp).length, 1);
});
