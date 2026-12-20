import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { LAST_ANSWER_FILE } from '../src/answer.mjs';
import { CLOSING_LINE } from '../src/prompt.mjs';
import { AI_TOOL_NAMES } from '../src/resolve.mjs';
import { startProgram } from '../src/spawn.mjs';
import { adapterFor, askAiTool, checkSignIn, commandLine, extraArguments, locateProgram, programVariable, refusedText, startWaitNotes } from '../src/tools/index.mjs';
import { claudeVersion, effortWord, hyphenAfterVendor } from '../src/tools/names.mjs';
import { FAILURE_EXIT_CODE, FAILURE_LINES, GOOD_LIST, IS_ERROR_TEXT, PROSE_ANSWER } from './fakes/answers.mjs';
import { FAKE, SYSTEM, readJson, runTool, runWithFake, stagingFolders, tempDir, writeSample } from './helpers.mjs';

const FORBIDDEN = ['--dangerously-skip-permissions', '--yolo', '--allow-all', '--allow-all-tools', '--allow-all-paths', '--full-auto', 'danger-full-access', 'bypassPermissions'];

// ---- names ----------------------------------------------------------------------

test('a Claude family with a version is read out of a name', () => {
  assert.deepEqual(claudeVersion('opus5.5'), { family: 'opus', major: '5', minor: '5' });
  assert.deepEqual(claudeVersion('opus 5.5'), { family: 'opus', major: '5', minor: '5' });
  assert.deepEqual(claudeVersion('opus-5-5'), { family: 'opus', major: '5', minor: '5' });
  assert.deepEqual(claudeVersion('claude-opus-5.5'), { family: 'opus', major: '5', minor: '5' });
  assert.deepEqual(claudeVersion('claude sonnet 4 5'), { family: 'sonnet', major: '4', minor: '5' });
  assert.deepEqual(claudeVersion('haiku5'), { family: 'haiku', major: '5' });
  assert.deepEqual(claudeVersion(' fable5.2 '), { family: 'fable', major: '5', minor: '2' });

  for (const name of ['opus', 'sonnet', 'claude-sonnet-4-5-20250929', 'claude-3-5-sonnet-20241022', 'gpt-5', 'opus5.5-fast', '']) {
    assert.equal(claudeVersion(name), null, name);
  }
});

test('gpt and gemini get their hyphen when a digit follows directly', () => {
  assert.equal(hyphenAfterVendor('gpt4.1'), 'gpt-4.1');
  assert.equal(hyphenAfterVendor('gpt5.1-codex'), 'gpt-5.1-codex');
  assert.equal(hyphenAfterVendor('gemini2.5-pro'), 'gemini-2.5-pro');
  for (const name of ['gpt-4.1', 'gemini-2.5-pro', 'o3', 'gpt', 'opus5.5', 'my-gpt4']) {
    assert.equal(hyphenAfterVendor(name), name);
  }
  assert.equal(effortWord('extra'), 'xhigh');
  for (const level of ['low', 'medium', 'high', 'max']) assert.equal(effortWord(level), level);
});

test('claude: a family with a version becomes the full id; a family alone and a full id pass', () => {
  const claude = adapterFor('claude');
  const table = {
    'opus5.5': 'claude-opus-5-5',
    'opus 5.5': 'claude-opus-5-5',
    'opus-5-5': 'claude-opus-5-5',
    'claude-opus-5.5': 'claude-opus-5-5',
    'claude-opus-5-5': 'claude-opus-5-5',
    'sonnet4.5': 'claude-sonnet-4-5',
    'fable5.2': 'claude-fable-5-2',
    haiku5: 'claude-haiku-5',
    opus: 'opus',
    sonnet: 'sonnet',
    haiku: 'haiku',
    fable: 'fable',
    'claude-sonnet-4-5-20250929': 'claude-sonnet-4-5-20250929',
    'some-future-model-9': 'some-future-model-9',
  };
  for (const [written, sent] of Object.entries(table)) assert.equal(claude.model(written), sent, written);
});

test('copilot: a Claude version gets a dot, gpt and gemini their hyphen', () => {
  const copilot = adapterFor('copilot');
  const table = {
    'opus5.5': 'claude-opus-5.5',
    'sonnet 4.5': 'claude-sonnet-4.5',
    'claude-sonnet-4-5': 'claude-sonnet-4.5',
    haiku5: 'claude-haiku-5',
    'gpt4.1': 'gpt-4.1',
    'gemini2.5-pro': 'gemini-2.5-pro',
    'gpt-5': 'gpt-5',
    sonnet: 'sonnet',
    auto: 'auto',
  };
  for (const [written, sent] of Object.entries(table)) assert.equal(copilot.model(written), sent, written);
});

test('codex and gemini: only the hyphen rule', () => {
  for (const name of ['codex', 'gemini']) {
    const adapter = adapterFor(name);
    assert.equal(adapter.model('gpt5.1'), 'gpt-5.1');
    assert.equal(adapter.model('gemini2.5-pro'), 'gemini-2.5-pro');
    assert.equal(adapter.model('opus5.5'), 'opus5.5');
    assert.equal(adapter.model('o3'), 'o3');
  }
});

test('the effort each AI tool is sent', () => {
  for (const name of ['claude', 'copilot']) {
    const adapter = adapterFor(name);
    assert.deepEqual(adapter.effort('extra'), { value: 'xhigh' });
    for (const level of ['low', 'medium', 'high', 'max']) assert.deepEqual(adapter.effort(level), { value: level });
  }

  const codex = adapterFor('codex');
  assert.deepEqual(codex.effort('extra'), { value: 'xhigh' });
  assert.deepEqual(codex.effort('high'), { value: 'high' });
  assert.deepEqual(codex.effort('max'), { value: 'xhigh', note: 'The effort max is sent to codex as xhigh, its highest level.' });

  assert.deepEqual(adapterFor('gemini').effort('high'), { note: 'gemini has no effort setting, so the effort high is not sent.' });
});

test('there is an adapter for every AI tool the command knows, each of the same shape', () => {
  for (const name of AI_TOOL_NAMES) {
    const adapter = adapterFor(name);
    assert.equal(adapter.name, name);
    assert.ok(Array.isArray(adapter.programs) && adapter.programs.length > 0);
    assert.equal(typeof adapter.reads.pdf, 'boolean');
    assert.ok(['open', 'attached', 'at-names'].includes(adapter.files));
    for (const method of ['model', 'effort', 'build', 'parse']) assert.equal(typeof adapter[method], 'function', `${name}.${method}`);
  }
  assert.equal(adapterFor('claude').reads.pdf, true);
  assert.equal(adapterFor('codex').reads.pdf, false);
});

// ---- finding the program ----------------------------------------------------------

test('the program of an AI tool is looked for on PATH under its names', () => {
  const machine = (found) => ({ env: {}, platform: 'linux', cwd: '/work', fs, findProgram: (name) => found[name] ?? null });
  assert.equal(locateProgram(adapterFor('claude'), machine({ claude: '/usr/bin/claude' })), '/usr/bin/claude');
  assert.equal(locateProgram(adapterFor('codex'), machine({ claude: '/usr/bin/claude' })), null);
});

test('the program variable names the program in place of the one on PATH', (t) => {
  assert.equal(programVariable('claude'), '_LIST_MODELING_BIN_CLAUDE');
  assert.equal(programVariable('copilot'), '_LIST_MODELING_BIN_COPILOT');

  const folder = tempDir(t);
  const script = writeSample(folder, 'tools/my-ai.mjs', '// a script');
  const machine = (value, found = {}) => ({
    env: { _LIST_MODELING_BIN_CLAUDE: value },
    platform: process.platform,
    cwd: folder,
    fs,
    findProgram: (name) => found[name] ?? null,
  });

  // A script is taken by its path, complete or from the current folder.
  assert.equal(locateProgram(adapterFor('claude'), machine(script, { claude: '/usr/bin/claude' })), script);
  assert.equal(locateProgram(adapterFor('claude'), machine(path.join('tools', 'my-ai.mjs'))), script);
  // Any other value is a program, looked for as PATH would.
  assert.equal(locateProgram(adapterFor('claude'), machine('claude-beta', { 'claude-beta': '/opt/claude-beta' })), '/opt/claude-beta');
  // The variable of another tool means nothing here.
  assert.equal(locateProgram(adapterFor('codex'), machine(script)), null);

  for (const missing of [path.join(folder, 'not-here.mjs'), 'no-such-program']) {
    assert.throws(
      () => locateProgram(adapterFor('claude'), machine(missing)),
      (error) => error.exitCode === 2 && error.message === `_LIST_MODELING_BIN_CLAUDE names a program that was not found: ${missing}`,
    );
  }
});

test('_LIST_MODELING_TOOL_ARGS is split on spaces', () => {
  assert.deepEqual(extraArguments({}, 'linux'), []);
  assert.deepEqual(extraArguments({ _LIST_MODELING_TOOL_ARGS: '' }, 'linux'), []);
  assert.deepEqual(extraArguments({ _LIST_MODELING_TOOL_ARGS: '  --max-turns 4   --verbose ' }, 'linux'), ['--max-turns', '4', '--verbose']);
});

test('a command is shown on one line, with quotes around a part that needs them', () => {
  assert.equal(commandLine('/usr/bin/claude', ['-p', '--tools', 'Read']), '/usr/bin/claude -p --tools Read');
  assert.equal(
    commandLine('C:\\Program Files\\Tools\\copilot.cmd', ['-p', 'Follow the instructions.', '--model', 'gpt-5']),
    '"C:\\Program Files\\Tools\\copilot.cmd" -p "Follow the instructions." --model gpt-5',
  );
});

// ---- what each adapter sends --------------------------------------------------------

test('claude: the exact arguments, the staging folder as working folder, the prompt on standard input', async (t) => {
  const result = await runWithFake(t, ['plate.png', '-a', 'claude', '-m', 'Opus 5.5', '-e', 'extra', '-p', 'A plate, 5 thick.']);
  assert.equal(result.code, 0, result.err);
  assert.equal(result.calls.length, 1);
  const [call] = result.calls;

  assert.deepEqual(call.args, [
    '-p', '--tools', 'Read', '--output-format', 'stream-json', '--verbose', '--no-session-persistence', '--safe-mode',
    '--model', 'claude-opus-5-5', '--effort', 'xhigh',
  ]);

  // The working folder was a staging folder inside the temp folder, holding the input.
  assert.equal(path.dirname(call.cwd), result.tmpdir);
  assert.match(path.basename(call.cwd), /^list-modeling-/);
  assert.deepEqual(call.files, ['input-1.png']);

  // Standard input was the whole prompt, which names the file by its path in that folder.
  assert.ok(call.stdin.startsWith('<guide>\n# Writing a List Modeling list\n'));
  assert.ok(call.stdin.includes(`Input 1: "plate.png", a PNG picture.\n  File: ${path.join(call.cwd, 'input-1.png')}\n`));
  assert.ok(call.stdin.includes('Description from the person\n\nA plate, 5 thick.\n'));
  assert.ok(call.stdin.endsWith(`${CLOSING_LINE}\n`));
  assert.ok(call.stdin.length > 40000);
});

test('the prompt is never an argument, for any AI tool', async (t) => {
  for (const tool of AI_TOOL_NAMES) {
    const result = await runWithFake(t, ['plate.png', '-a', tool, '-p', 'A plate with a very particular description.'], { tool });
    assert.equal(result.code, 0, `${tool}: ${result.err}`);
    const [call] = result.calls;
    const line = call.args.join(' ');
    assert.ok(line.length < 1000, `${tool} got ${line.length} characters of arguments`);
    assert.ok(!line.includes('List Syntax'), tool);
    assert.ok(!line.includes('Writing a List Modeling list'), tool);
    assert.ok(!line.includes('very particular description'), tool);
    assert.ok(call.stdin.includes('A plate with a very particular description.'), tool);
    assert.ok(call.stdin.includes('# List Syntax'), tool);
  }
});

test('no AI tool is ever given a flag that lets it write or run commands unasked', async (t) => {
  for (const tool of AI_TOOL_NAMES) {
    const result = await runWithFake(t, ['plate.png', '-a', tool, '-m', 'sonnet', '-e', 'max'], { tool });
    assert.equal(result.code, 0, `${tool}: ${result.err}`);
    for (const flag of FORBIDDEN) {
      assert.ok(!result.calls[0].args.some((arg) => arg.includes(flag)), `${tool} was given ${flag}`);
    }
  }
});

test('without a model and an effort, their flags are left out', async (t) => {
  const expected = {
    claude: ['-p', '--tools', 'Read', '--output-format', 'stream-json', '--verbose', '--no-session-persistence', '--safe-mode'],
    gemini: [],
  };
  for (const [tool, args] of Object.entries(expected)) {
    const result = await runWithFake(t, ['plate.png', '-a', tool], { tool });
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(result.calls[0].args, args);
    assert.equal(result.err, `Asking ${tool} for the list. This can take several minutes.\n${result.err.split('\n')[1]}\n`);
  }
});

test('copilot: the files are attached, the prompt names them without a path', async (t) => {
  const result = await runWithFake(t, ['top.png', 'side.jpg', '-a', 'copilot', '-m', 'sonnet4.5', '-e', 'high'], {
    tool: 'copilot',
    samples: ['top.png', 'side.jpg'],
  });
  assert.equal(result.code, 0, result.err);
  const [call] = result.calls;

  // No -p: the prompt alone on standard input is what copilot takes as its instructions.
  assert.deepEqual(call.args, [
    '-s', '--no-custom-instructions', '--disable-builtin-mcps', '--no-ask-user',
    '--deny-tool', 'shell', '--deny-tool', 'write',
    '--attachment', 'input-1.png', '--attachment', 'input-2.jpg',
    '--model', 'claude-sonnet-4.5', '--reasoning-effort', 'high',
  ]);
  assert.ok(call.stdin.startsWith('<guide>\n'));
  assert.deepEqual(call.files, ['input-1.png', 'input-2.jpg']);
  assert.ok(call.stdin.includes('The files are attached to this message. Look at every one of them before you answer.\n'));
  assert.ok(call.stdin.includes('Input 1: "top.png", a PNG picture.\n  File: input-1.png\n'));
  assert.ok(!call.stdin.includes(call.cwd), 'the prompt holds the staging folder');
  assert.equal(result.out, GOOD_LIST);
});

test('codex: exec with a read-only sandbox, pictures with -i, the answer from its file', async (t) => {
  const result = await runWithFake(t, ['top.png', '-a', 'codex', '-m', 'gpt5.1', '-e', 'max'], { tool: 'codex', samples: ['top.png'] });
  assert.equal(result.code, 0, result.err);
  const [call] = result.calls;

  assert.deepEqual(call.args, [
    'exec', '-', '--sandbox', 'read-only', '--skip-git-repo-check',
    '-m', 'gpt-5.1', '-c', 'model_reasoning_effort=xhigh',
    '-i', 'input-1.png',
    '-o', path.join(call.cwd, 'answer-from-codex.txt'),
  ]);
  assert.ok(call.stdin.includes('The file is attached to this message. Look at it before you answer.\n'));
  assert.ok(result.err.startsWith('Note: The effort max is sent to codex as xhigh, its highest level.\n'));
  assert.equal(result.out, GOOD_LIST);
});

test('gemini: only the model, the files as @ names, and a note that the effort is not sent', async (t) => {
  const result = await runWithFake(t, ['top.png', '-a', 'gemini', '-m', 'gemini2.5-pro', '-e', 'high'], { tool: 'gemini', samples: ['top.png'] });
  assert.equal(result.code, 0, result.err);
  const [call] = result.calls;

  assert.deepEqual(call.args, ['-m', 'gemini-2.5-pro']);
  assert.ok(call.stdin.includes('The file is given below by an @ name, which brings it into this message. Look at it before you answer.\n'));
  assert.ok(call.stdin.includes('Input 1: "top.png", a PNG picture.\n  File: @input-1.png\n'));
  assert.ok(result.err.startsWith('Note: gemini has no effort setting, so the effort high is not sent.\n'));
  assert.equal(result.out, GOOD_LIST);
});

test('the words of _LIST_MODELING_TOOL_ARGS follow the arguments of the AI tool', async (t) => {
  const result = await runWithFake(t, ['plate.png', '-a', 'claude', '-m', 'sonnet'], {
    env: { _LIST_MODELING_TOOL_ARGS: '--max-turns 4' },
  });
  assert.equal(result.code, 0, result.err);
  assert.deepEqual(result.calls[0].args.slice(-4), ['--model', 'sonnet', '--max-turns', '4']);
});

test('a PDF goes to claude and to copilot as it is', async (t) => {
  const claude = await runWithFake(t, ['sheet.pdf', '-a', 'claude'], { samples: ['sheet.pdf'] });
  assert.equal(claude.code, 0, claude.err);
  assert.deepEqual(claude.calls[0].files, ['input-1.pdf']);
  assert.ok(claude.calls[0].stdin.includes('Input 1: "sheet.pdf", a PDF document of 1 page.\n'));

  const copilot = await runWithFake(t, ['sheet.pdf', '-a', 'copilot'], { tool: 'copilot', samples: ['sheet.pdf'] });
  assert.equal(copilot.code, 0, copilot.err);
  assert.deepEqual(copilot.calls[0].files, ['input-1.pdf']);
  assert.deepEqual(copilot.calls[0].args.slice(-2), ['--attachment', 'input-1.pdf']);
  assert.equal(adapterFor('copilot').reads.pdf, true);
});

test('codex and gemini are not given a PDF: without a converter the call is wrong', async (t) => {
  for (const tool of ['codex', 'gemini']) {
    const result = await runWithFake(t, ['sheet.pdf', '-a', tool], { tool, samples: ['sheet.pdf'] });
    assert.equal(result.code, 2, tool);
    assert.match(result.err, new RegExp(`sheet\\.pdf is a PDF\\. The AI tool ${tool} cannot read one, and no converter was found`));
    assert.deepEqual(result.calls, []);
  }
});

test('the model and the effort of a config folder and of the saved settings reach the AI tool', async (t) => {
  const home = tempDir(t);
  await runTool(t, ['-e', 'extra'], { home });
  const folder = tempDir(t);
  fs.writeFileSync(path.join(folder, 'prompt.md'), '- ai-tool: claude\n- model: sonnet4.5\n- image: plate.png\n');
  writeSample(folder, 'plate.png');

  const recordFile = path.join(tempDir(t), 'calls.json');
  const result = await runTool(t, ['--config', folder], {
    home,
    env: { ...SYSTEM, _LIST_MODELING_BIN_CLAUDE: FAKE, _LIST_MODELING_FAKE_ANSWER: 'list', _LIST_MODELING_FAKE_RECORD: recordFile },
  });
  assert.equal(result.code, 0, result.err);
  assert.deepEqual(readJson(recordFile)[0].args.slice(-4), ['--model', 'claude-sonnet-4-5', '--effort', 'xhigh']);
});

// ---- the answer ---------------------------------------------------------------------

test('standard output holds the list and nothing else; progress goes to standard error', async (t) => {
  const result = await runWithFake(t, ['plate.png', '-a', 'claude', '-m', 'sonnet', '-e', 'low']);
  assert.equal(result.code, 0);
  assert.equal(result.out, GOOD_LIST);
  assert.match(
    result.err,
    /^Asking claude for the list \(model sonnet, effort low\)\. This can take several minutes\.\nclaude answered after \d+ seconds? \(fake-model-1-0, 2 turns, \$0\.0123\)\.\n$/,
  );
});

test('a list inside a fence, with prose around it, comes out as the list alone', async (t) => {
  const result = await runWithFake(t, ['plate.png', '-a', 'claude'], { answer: 'fenced' });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.out, GOOD_LIST);
});

test('--list-file writes the list to the file and leaves standard output empty', async (t) => {
  const work = tempDir(t);
  const file = path.join(work, 'lists', 'new folder', 'plate.md');
  const result = await runWithFake(t, ['plate.png', '-a', 'claude', '-l', path.join('lists', 'new folder', 'plate.md')], { cwd: work });

  assert.equal(result.code, 0, result.err);
  assert.equal(result.out, '');
  assert.ok(result.err.endsWith(`The list was written to ${file}\n`));

  // UTF-8 without a byte order mark, plain line ends, one final newline.
  const written = fs.readFileSync(file);
  assert.equal(written.toString('utf8'), GOOD_LIST);
  assert.notEqual(written[0], 0xef);
  assert.ok(!written.includes(0x0d));
  assert.ok(GOOD_LIST.endsWith('\n') && !GOOD_LIST.endsWith('\n\n'));
});

test('an existing list file is replaced', async (t) => {
  const work = tempDir(t);
  const file = writeSample(work, 'plate.md', '# An older list\n\n- width: 1\n- more: lines\n'.repeat(200));
  const result = await runWithFake(t, ['plate.png', '-a', 'claude', '-o', 'plate.md'], { cwd: work });
  assert.equal(result.code, 0, result.err);
  assert.equal(fs.readFileSync(file, 'utf8'), GOOD_LIST);
});

test('a list file that is a folder is a wrong call before the AI is asked', async (t) => {
  const work = tempDir(t);
  fs.mkdirSync(path.join(work, 'lists'));
  const result = await runWithFake(t, ['plate.png', '-a', 'claude', '-l', 'lists'], { cwd: work });
  assert.equal(result.code, 2);
  assert.match(result.err, /^listModeling: The list file is a folder: .*lists\nGive the path of a file, for example one that ends in \.md\.\n$/);
  assert.deepEqual(result.calls, []);
  assert.deepEqual(fs.readdirSync(result.tmpdir), []);
});

test('the list of a config folder goes to its output file, with paths taken from that folder', async (t) => {
  const folder = tempDir(t);
  fs.writeFileSync(path.join(folder, 'prompt.md'), '- ai-tool: claude\n- image: drawings/plate.png\n- output: "lists/plate list.md"\n');
  writeSample(folder, 'drawings/plate.png');

  const result = await runTool(t, ['--config', folder], {
    cwd: tempDir(t),
    env: { ...SYSTEM, _LIST_MODELING_BIN_CLAUDE: FAKE, _LIST_MODELING_FAKE_ANSWER: 'list' },
  });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.out, '');
  assert.equal(fs.readFileSync(path.join(folder, 'lists', 'plate list.md'), 'utf8'), GOOD_LIST);
});

test('the staging folder is gone after a run, whether it worked or not', async (t) => {
  for (const answer of ['list', 'prose', 'exit']) {
    const result = await runWithFake(t, ['plate.png', '-a', 'claude'], { answer });
    assert.deepEqual(stagingFolders(result.tmpdir), [], answer);
    // While the AI tool ran, the folder was there.
    assert.deepEqual(result.calls[0].files, ['input-1.png']);
    assert.equal(fs.existsSync(result.calls[0].cwd), false);
  }
});

// ---- failures -----------------------------------------------------------------------

test('an AI tool that is not installed is a wrong call, with what can be done', async (t) => {
  const result = await runTool(t, ['plate.png', '-a', 'codex'], { samples: ['plate.png'] });
  assert.equal(result.code, 2);
  assert.equal(result.out, '');
  assert.equal(
    result.err,
    'listModeling: The AI tool codex was not found on PATH.\n' +
      'Install it, choose another one with --ai-tool, or name its program with _LIST_MODELING_BIN_CODEX.\n',
  );
  assert.deepEqual(fs.readdirSync(result.tmpdir), []);
});

test('a dry run still shows the command of an AI tool that is not installed, and says so', async (t) => {
  const result = await runTool(t, ['plate.png', '-a', 'claude', '-m', 'opus5.5', '-e', 'extra', '--dry-run'], { samples: ['plate.png'] });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.err, '');
  assert.ok(
    result.out.includes(
      'Command:  claude -p --tools Read --output-format stream-json --verbose --no-session-persistence --safe-mode --model claude-opus-5-5 --effort xhigh\n' +
        '          It is started in the staging folder and gets the prompt on standard input.\n' +
        '          claude was not found on PATH: a real run would stop before this.\n',
    ),
  );
});

test('a dry run shows the program that would be started, and starts nothing', async (t) => {
  const result = await runWithFake(t, ['plate.png', '-a', 'copilot', '-m', 'gpt4.1', '--dry-run'], { tool: 'copilot' });
  assert.equal(result.code, 0, result.err);
  assert.deepEqual(result.calls, []);
  assert.ok(result.out.includes(`Command:  ${commandLine(FAKE, ['-s', '--no-custom-instructions'])}`), result.out.slice(-1500));
  assert.ok(result.out.includes('--attachment input-1.png --model gpt-4.1\n          It is started in the staging folder'));
  assert.ok(!result.out.includes('was not found on PATH'));
});

test('a program variable that names nothing is a wrong call', async (t) => {
  const missing = path.join(tempDir(t), 'not-here.mjs');
  const result = await runWithFake(t, ['plate.png', '-a', 'claude'], { program: missing });
  assert.equal(result.code, 2);
  assert.equal(result.err, `listModeling: _LIST_MODELING_BIN_CLAUDE names a program that was not found: ${missing}\n`);
});

test('a non-zero exit code fails the run and shows the last 20 lines of standard error', async (t) => {
  const result = await runWithFake(t, ['plate.png', '-a', 'claude', '-m', 'opus5.5'], { answer: 'exit' });
  assert.equal(result.code, 1);
  assert.equal(result.out, '');
  assert.equal(
    result.err,
    'Asking claude for the list (model claude-opus-5-5). This can take several minutes.\n' +
      `listModeling: claude failed: it ended with exit code ${FAILURE_EXIT_CODE}\n` +
      'The model name sent to it: claude-opus-5-5 (written as opus5.5)\n' +
      'The last lines it wrote to standard error:\n' +
      `${FAILURE_LINES.slice(-20).map((line) => `  ${line}`).join('\n')}\n`,
  );
});

test('an error the AI tool reports itself is shown in its own words, with the model name that was sent', async (t) => {
  const result = await runWithFake(t, ['plate.png', '-a', 'claude', '-m', 'opus9.9'], { answer: 'is-error' });
  assert.equal(result.code, 1);
  assert.equal(result.out, '');
  assert.ok(
    result.err.endsWith(
      `listModeling: claude failed: it ended with exit code 1: ${IS_ERROR_TEXT}\n` +
        'The model name sent to it: claude-opus-9-9 (written as opus9.9)\n',
    ),
    result.err,
  );

  const sameName = await runWithFake(t, ['plate.png', '-a', 'claude', '-m', 'sonnet'], { answer: 'is-error' });
  assert.ok(sameName.err.endsWith('The model name sent to it: sonnet\n'));
});

test('a read of a file the call was not given is refused, said, and the answer stands', async (t) => {
  const result = await runWithFake(t, ['plate.png', '-a', 'claude'], { answer: 'denied' });
  assert.equal(result.code, 0, result.err);
  assert.match(result.err, /\nclaude asked to read \/somewhere\/else\/notes\.txt, which it was not given, and was refused; its answer was used\.\n/);
});

test('Claude Code: a refused read of an input fails the call; a refused read of anything else is passed on with the answer', () => {
  const claude = adapterFor('claude');
  const denied = (file_path) => event({ ...RESULT, permission_denials: [{ tool_name: 'Read', tool_use_id: 'x', tool_input: { file_path } }] });

  // An input lies in the working folder of the call, the staging folder.
  const input = claude.parse({ stdout: denied('/tmp/staging/plate.png'), cwd: '/tmp/staging', platform: 'linux' });
  assert.deepEqual(input, {
    ok: false,
    message: 'it was not allowed to use Read on /tmp/staging/plate.png, so it has not seen every input',
    details: { costUsd: 0.5, turns: 3, models: [] },
  });
  assert.equal(claude.parse({ stdout: denied('C:\\Temp\\Staging\\plate.png'), cwd: 'c:\\temp\\staging', platform: 'win32' }).ok, false);

  // A model the call was never given: the answer stands, and the refusal goes with it.
  const model = claude.parse({ stdout: denied('D:\\Work\\Acme\\parts\\housing.3dm'), cwd: 'C:\\Temp\\staging', platform: 'win32' });
  assert.equal(model.ok, true);
  assert.equal(model.text, GOOD_LIST);
  assert.deepEqual(model.details.refused, [{ tool: 'Read', target: 'D:\\Work\\Acme\\parts\\housing.3dm' }]);
  assert.equal(
    refusedText('claude', model.details, (file) => path.win32.basename(file)),
    'claude asked to read housing.3dm, which it was not given, and was refused; its answer was used.',
  );
  assert.equal(refusedText('claude', { refused: [] }), '');

  // Without the working folder nothing can be told apart, and a refusal fails the call as before.
  assert.equal(claude.parse({ stdout: denied('/elsewhere/notes.txt') }).ok, false);
});

test('an empty answer fails the run', async (t) => {
  for (const tool of ['claude', 'gemini']) {
    const result = await runWithFake(t, ['plate.png', '-a', tool], { tool, answer: 'empty' });
    assert.equal(result.code, 1, tool);
    assert.equal(result.out, '');
    assert.ok(result.err.endsWith(`listModeling: ${tool} failed: it gave an empty answer\n`), result.err);
  }
});

test('an answer of claude that is not JSON fails the run and shows how it starts', async (t) => {
  const result = await runWithFake(t, ['plate.png', '-a', 'claude'], { answer: 'not-json' });
  assert.equal(result.code, 1);
  assert.ok(result.err.endsWith('listModeling: claude failed: its answer is not the JSON it was asked for: Welcome! Please sign in first.\n'), result.err);
});

test('an answer that is no list fails the run, and the answer is saved for the person to read', async (t) => {
  const result = await runWithFake(t, ['plate.png', '-a', 'gemini'], { tool: 'gemini', answer: 'prose' });
  const saved = path.join(result.tmpdir, LAST_ANSWER_FILE);
  assert.equal(result.code, 1);
  assert.equal(result.out, '');
  assert.ok(
    result.err.endsWith(
      'listModeling: The AI answered, but what it wrote is not a list: it holds no header line and no "key: value" line.\n' +
        `Its answer was saved to ${saved}\n`,
    ),
    result.err,
  );
  assert.equal(fs.readFileSync(saved, 'utf8'), PROSE_ANSWER);
});

test('with --timeout none the AI tool is started with no time limit, and the run works as any other', async (t) => {
  const seen = [];
  const overrides = {
    startProgram: (job) => {
      seen.push(job.timeoutMs);
      return startProgram(job);
    },
  };
  const result = await runWithFake(t, ['plate.png', '-a', 'claude', '--timeout', 'none'], { overrides });

  assert.equal(result.code, 0, result.err);
  assert.ok(result.out.includes('# Document'), result.out);
  assert.deepEqual(seen, [0], 'one call, and 0 means no limit to startProgram');
});

test('an AI tool that takes longer than the timeout is stopped, and the run fails', async (t) => {
  const started = Date.now();
  const result = await runWithFake(t, ['plate.png', '-a', 'claude', '--timeout', '1'], { answer: 'sleep' });
  const took = Date.now() - started;

  assert.equal(result.code, 1);
  assert.equal(result.out, '');
  assert.ok(result.err.endsWith('listModeling: claude failed: it did not answer within 1 second and was stopped. --timeout, or timeout in the prompt.md, sets a longer time; none sets no limit.\n'), result.err);
  assert.ok(took < 15000, `the run took ${took} ms`);

  // The program is gone, not left to finish on its own.
  const { pid } = result.calls[0];
  assert.throws(() => process.kill(pid, 0), `the process ${pid} is still there`);
  assert.deepEqual(stagingFolders(result.tmpdir), []);
});

// ---- while the AI tool works -------------------------------------------------------------

test('a line says the AI tool still works after 1, 2 and 5 minutes, then every 5 minutes, until it is stopped', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const lines = [];
  const stop = startWaitNotes({ say: (line) => lines.push(line), name: 'claude', timeoutSeconds: 0 });
  t.mock.timers.tick(59999);
  assert.deepEqual(lines, []);
  for (const ms of [1, 60000, 180000, 300000, 300000]) t.mock.timers.tick(ms);
  const shown = (time) => `claude is still working (${time} so far; no time limit is set). Ctrl+C stops the run.`;
  assert.deepEqual(lines, [shown('1 minute'), shown('2 minutes'), shown('5 minutes'), shown('10 minutes'), shown('15 minutes')]);
  stop();
  t.mock.timers.tick(3600000);
  assert.equal(lines.length, 5);
});

test('with a time limit, the line says when the AI tool is stopped', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const lines = [];
  const stop = startWaitNotes({ say: (line) => lines.push(line), name: 'codex', timeoutSeconds: 900 });
  t.mock.timers.tick(60000);
  stop();
  assert.deepEqual(lines, ['codex is still working (1 minute so far; it is stopped after 15 minutes). Ctrl+C stops the run.']);
});

test('askAiTool says the tool still works while it waits, and nothing more once it has answered', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  const lines = [];
  const stdout = JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: GOOD_LIST, permission_denials: [] });
  const startProgram = () =>
    new Promise((resolve) => {
      setTimeout(() => resolve({ status: 0, stdout, stderr: '', timedOut: false, interrupted: false, durationMs: 150000 }), 150000);
    });
  const asked = askAiTool(
    { adapter: adapterFor('claude'), program: 'claude', command: { args: [], input: '', cwd: '.' }, timeoutSeconds: 0 },
    { env: {}, platform: process.platform, startProgram, fs, say: (line) => lines.push(line) },
  );
  t.mock.timers.tick(150000);
  const answer = await asked;
  assert.equal(answer.text, GOOD_LIST);
  assert.equal(lines.length, 2);
  t.mock.timers.tick(3600000);
  assert.equal(lines.length, 2);
});

test('a run that makes a list says that the AI tool still works while it waits', async (t) => {
  const slow = async (job) => {
    await new Promise((resolve) => setTimeout(resolve, 1300));
    return startProgram(job);
  };
  const result = await runWithFake(t, ['plate.png', '-a', 'claude'], { overrides: { startProgram: slow, waitNotes: { firstMs: [1000], everyMs: 600000 } } });
  assert.equal(result.code, 0, result.err);
  assert.match(result.err, /\nclaude is still working \(1 second so far; it is stopped after 15 minutes\)\. Ctrl\+C stops the run\.\n/);
});

// ---- following Claude Code while it works ---------------------------------------------------

const event = (value) => `${JSON.stringify(value)}\n`;
const RESULT = { type: 'result', subtype: 'success', is_error: false, result: GOOD_LIST, permission_denials: [], total_cost_usd: 0.5, num_turns: 3 };

test('Claude Code: the answer is the last result among the events of stream-json, and a line that is no event is passed over', () => {
  const claude = adapterFor('claude');
  const stdout = event({ type: 'system', subtype: 'init' }) + 'not an event\n' + event({ type: 'assistant', message: { content: [] } }) + event(RESULT);
  assert.deepEqual(claude.parse({ stdout }), { ok: true, text: GOOD_LIST, details: { costUsd: 0.5, turns: 3, models: [] } });
  // The json format, one object, is still read.
  assert.equal(claude.parse({ stdout: JSON.stringify(RESULT) }).text, GOOD_LIST);
  // Events that end before a result say so.
  assert.deepEqual(claude.parse({ stdout: event({ type: 'system', subtype: 'init' }) }), { ok: false, message: 'it ended before it gave its result' });
  assert.deepEqual(claude.parse({ stdout: event({ type: 'system', subtype: 'init' }) + event({ type: 'assistant', message: { content: [] } }) }), {
    ok: false,
    message: 'it ended before it gave its result',
  });
  assert.deepEqual(claude.parse({ stdout: 'Error: something else\nand more' }), { ok: false, message: 'its answer is not the JSON it was asked for: Error: something else' });
});

test('Claude Code: the follower adds up the thinking and the files read, across pieces that split a line, and hands back each retry', () => {
  const watcher = adapterFor('claude').watch();
  assert.equal(watcher.summary(), '');
  const text =
    event({ type: 'system', subtype: 'thinking_tokens', estimated_tokens: 1500, estimated_tokens_delta: 1500 }) +
    event({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: {} }, { type: 'text', text: 'x' }] } }) +
    event({ type: 'system', subtype: 'thinking_tokens', estimated_tokens: 1700, estimated_tokens_delta: 200 });
  assert.deepEqual(watcher.feed(text.slice(0, 40)), []);
  assert.deepEqual(watcher.feed(text.slice(40)), []);
  assert.equal(watcher.summary(), 'about 1,700 tokens of thinking, 1 file read');

  const retry = { type: 'system', subtype: 'api_retry', attempt: 1, max_retries: 10, retry_delay_ms: 2000, error_status: null, error: 'unknown', no_response: { waited_ms: 300000 } };
  assert.deepEqual(watcher.feed(event(retry)), [
    { kind: 'retry', attempt: 1, maxRetries: 10, delayMs: 2000, noResponse: true, waitedMs: 300000, usageLimit: false, error: 'unknown', status: undefined },
  ]);
});

test('askAiTool says how far a followed call has come, and each request the tool makes again, as it happens', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  const lines = [];
  const early =
    event({ type: 'system', subtype: 'init' }) +
    event({ type: 'system', subtype: 'thinking_tokens', estimated_tokens: 1500, estimated_tokens_delta: 1500 }) +
    event({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: {} }, { type: 'tool_use', name: 'Read', input: {} }] } }) +
    event({ type: 'system', subtype: 'thinking_tokens', estimated_tokens: 10850, estimated_tokens_delta: 10850 });
  const retry = event({ type: 'system', subtype: 'api_retry', attempt: 2, max_retries: 10, retry_delay_ms: 4000, error_status: 529, error: 'overloaded' });
  const startProgram = (job) =>
    new Promise((resolve) => {
      job.onOutput(Buffer.from(early.slice(0, 50)));
      job.onOutput(Buffer.from(early.slice(50)));
      setTimeout(() => job.onOutput(Buffer.from(retry)), 90000);
      setTimeout(() => {
        job.onOutput(Buffer.from(event(RESULT)));
        resolve({ status: 0, stdout: early + retry + event(RESULT), stderr: '', timedOut: false, interrupted: false, aborted: false, durationMs: 130000 });
      }, 130000);
    });
  const asked = askAiTool(
    { adapter: adapterFor('claude'), program: 'claude', command: { args: [], input: '', cwd: '.' }, timeoutSeconds: 0 },
    { env: {}, platform: process.platform, startProgram, fs, say: (line) => lines.push(line) },
  );
  t.mock.timers.tick(130000);
  const answer = await asked;
  assert.equal(answer.text, GOOD_LIST);
  assert.deepEqual(lines, [
    'claude is still working (1 minute so far, about 12,350 tokens of thinking, 2 files read; no time limit is set). Ctrl+C stops the run.',
    'claude: its service answered with an error (overloaded, 529). It asks again in 4 seconds (retry 2 of 10).',
    'claude is still working (2 minutes so far, about 12,350 tokens of thinking, 2 files read; no time limit is set). Ctrl+C stops the run.',
  ]);
});

test('a request Claude Code makes again because its service sent nothing is said in the run', async (t) => {
  const result = await runWithFake(t, ['plate.png', '-a', 'claude'], { answer: 'retry' });
  assert.equal(result.code, 0, result.err);
  assert.match(result.err, /\nclaude: its service sent nothing for 5 minutes\. It asks again in 2 seconds \(retry 1 of 10\)\.\n/);
  assert.ok(result.out.includes('# Document'), result.out);
});

test('a call that writes nothing for the stall time is stopped and made once more', async (t) => {
  const result = await runWithFake(t, ['plate.png', '-a', 'claude'], { answer: 'stall,list', overrides: { stallMs: 1000 } });
  assert.equal(result.code, 0, result.err);
  assert.match(result.err, /\nclaude wrote nothing for 1 second, so the call has stalled\. It was stopped and is made once more\.\n/);
  assert.equal(result.calls.length, 2);
  // The call that stalled is gone, not left to run on.
  assert.throws(() => process.kill(result.calls[0].pid, 0));
  assert.ok(result.out.includes('# Document'), result.out);
});

test('a call that stalls twice fails the run, and says so', async (t) => {
  const result = await runWithFake(t, ['plate.png', '-a', 'claude'], { answer: 'stall', overrides: { stallMs: 1000 } });
  assert.equal(result.code, 1);
  assert.equal(result.out, '');
  assert.ok(
    result.err.includes('listModeling: claude failed: it wrote nothing for 1 second, in two calls one after the other, so it was stopped. Its service may be having trouble; try again later.'),
    result.err,
  );
  assert.equal(result.calls.length, 2);
  for (const call of result.calls) assert.throws(() => process.kill(call.pid, 0), `the process ${call.pid} is still there`);
  assert.deepEqual(stagingFolders(result.tmpdir), []);
});

// ---- signed in -------------------------------------------------------------------------------

test('Claude Code: the sign-in check reads claude auth status, and only a login that is gone counts as signed out', () => {
  const { signIn } = adapterFor('claude');
  assert.deepEqual(signIn.args, ['auth', 'status']);
  assert.deepEqual(signIn.parse(JSON.stringify({ loggedIn: false, authMethod: 'none', apiProvider: 'firstParty' })), {
    known: true,
    signedIn: false,
    help: 'Run claude auth login in a terminal to sign in, then start the run again.',
  });
  assert.deepEqual(signIn.parse(JSON.stringify({ loggedIn: true, authMethod: 'claude.ai' })), { known: true, signedIn: true });
  // A key or a token in the environment is another way in.
  assert.deepEqual(signIn.parse(JSON.stringify({ loggedIn: false, authMethod: 'api_key' })), { known: true, signedIn: true });
  for (const text of ['', 'not json', 'null', '[]', '{"authMethod":"none"}']) assert.deepEqual(signIn.parse(text), { known: false }, text);
  for (const name of ['codex', 'copilot', 'gemini']) assert.equal(adapterFor(name).signIn, undefined, name);
});

test('checkSignIn: a check that cannot be run or read lets the run go on, and a run stopped meanwhile stops', async () => {
  const claude = adapterFor('claude');
  const jobs = [];
  const machine = (result) => ({
    env: {},
    platform: process.platform,
    startProgram: async (job) => {
      jobs.push(job);
      return { status: 0, stdout: '', stderr: '', timedOut: false, interrupted: false, durationMs: 1, ...result };
    },
  });
  const check = (result) => checkSignIn({ adapter: claude, program: 'claude' }, machine(result));

  assert.deepEqual(await check({ error: new Error('spawn ENOENT') }), { known: false });
  assert.deepEqual(await check({ timedOut: true }), { known: false });
  assert.deepEqual(await check({ status: 1, stdout: '{"loggedIn": false, "authMethod": "none"}' }), {
    known: true,
    signedIn: false,
    help: 'Run claude auth login in a terminal to sign in, then start the run again.',
  });
  await assert.rejects(check({ interrupted: true }), /The run was stopped while claude was asked whether it is signed in\./);
  assert.deepEqual(jobs[0].args, ['auth', 'status']);
  assert.equal(jobs[0].timeoutMs, 30000);

  // A tool that has no such check is not started for it.
  const before = jobs.length;
  assert.deepEqual(await checkSignIn({ adapter: adapterFor('copilot'), program: 'copilot' }, machine({})), { known: false });
  assert.equal(jobs.length, before);
});

test('a program that cannot be started fails the run with the reason', async (t) => {
  const folder = tempDir(t);
  // A file that is neither a script nor a program.
  const notAProgram = writeSample(folder, process.platform === 'win32' ? 'not-a-program.exe' : 'not-a-program', 'just text');
  const result = await runTool(t, ['plate.png', '-a', 'claude'], {
    samples: ['plate.png'],
    env: { ...SYSTEM },
    findProgram: (name) => (name === 'claude' ? notAProgram : null),
  });
  assert.equal(result.code, 1);
  assert.equal(result.out, '');
  assert.match(result.err, /listModeling: claude (could not be started \(.*not-a-program|failed: it ended with exit code)/);
  assert.deepEqual(stagingFolders(result.tmpdir), []);
});

// ---- odd paths ------------------------------------------------------------------------

test('paths with spaces and an ampersand work for the image, the list file and the program', async (t) => {
  const work = tempDir(t);
  const tools = path.join(tempDir(t), 'my tools & more');
  fs.mkdirSync(tools);
  const program = path.join(tools, 'fake ai.mjs');
  fs.copyFileSync(FAKE, program);
  fs.copyFileSync(path.join(path.dirname(FAKE), 'answers.mjs'), path.join(tools, 'answers.mjs'));
  writeSample(work, 'sketches & drafts/plate top (1).png');

  const result = await runWithFake(
    t,
    ['-i', path.join('sketches & drafts', 'plate top (1).png'), '-a', 'claude', '-l', path.join('lists & more', 'plate list.md')],
    { cwd: work, program, samples: [] },
  );
  assert.equal(result.code, 0, result.err);
  assert.equal(result.out, '');
  assert.equal(fs.readFileSync(path.join(work, 'lists & more', 'plate list.md'), 'utf8'), GOOD_LIST);
  assert.ok(result.calls[0].stdin.includes('Input 1: "plate top (1).png", a PNG picture.\n'));
  assert.deepEqual(result.calls[0].files, ['input-1.png']);
});

test('Windows: a .cmd program in a folder with a space and an ampersand gets every argument whole', { skip: process.platform !== 'win32' && 'only Windows starts .cmd files' }, async (t) => {
  const tools = path.join(tempDir(t), 'npm shims & co');
  fs.mkdirSync(tools);
  const shim = path.join(tools, 'codex.cmd');
  fs.writeFileSync(shim, `@echo off\r\n"${process.execPath}" "${FAKE}" %*\r\n`);

  // The temp folder has a space and an ampersand too, and codex is given a path inside it.
  const tmpdir = path.join(tempDir(t), 'temp files & more');
  fs.mkdirSync(tmpdir);

  const result = await runWithFake(t, ['plate.png', '-a', 'codex', '-m', 'gpt5.1', '-e', 'high'], { tool: 'codex', program: shim, tmpdir });
  assert.equal(result.code, 0, result.err);
  const [call] = result.calls;
  assert.equal(path.dirname(call.cwd), tmpdir);
  assert.deepEqual(call.args, [
    'exec', '-', '--sandbox', 'read-only', '--skip-git-repo-check',
    '-m', 'gpt-5.1', '-c', 'model_reasoning_effort=high',
    '-i', 'input-1.png',
    '-o', path.join(call.cwd, 'answer-from-codex.txt'),
  ]);
  // The prompt came through cmd.exe unharmed.
  assert.ok(call.stdin.endsWith(`${CLOSING_LINE}\n`));
  assert.ok(call.stdin.length > 40000);
  assert.equal(result.out, GOOD_LIST);
});

test('Windows: the .cmd program found on PATH is started through cmd.exe', { skip: process.platform !== 'win32' && 'only Windows starts .cmd files' }, async (t) => {
  const tools = tempDir(t);
  const shim = path.join(tools, 'claude.cmd');
  fs.writeFileSync(shim, `@echo off\r\n"${process.execPath}" "${FAKE}" %*\r\n`);
  const recordFile = path.join(tempDir(t), 'calls.json');

  const result = await runTool(t, ['plate.png'], {
    samples: ['plate.png'],
    env: { ...SYSTEM, _LIST_MODELING_FAKE_ANSWER: 'list', _LIST_MODELING_FAKE_RECORD: recordFile },
    findProgram: (name) => (name === 'claude' ? shim : null),
  });
  assert.equal(result.code, 0, result.err);
  assert.ok(result.err.startsWith('Note: No AI tool is chosen, so the first one found is used: claude.\n'));
  assert.equal(result.out, GOOD_LIST);
  assert.equal(readJson(recordFile).length, 1);
});
