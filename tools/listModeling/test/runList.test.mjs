// --run: Rhino builds a list and saves the model. A stand-in is started in place of Rhino,
// so these tests need neither Rhino nor the plugin. The list is read with the real checker.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { CHOICE_LINE, NAME_LINES } from '../src/ask.mjs';
import { checkerPath } from '../src/check.mjs';
import { toolVersion } from '../src/cli.mjs';
import { driverPath } from '../src/rhino.mjs';
import { findProgram } from '../src/spawn.mjs';
import { GOOD_LIST, LIST_WITH_ERROR, LIST_WITH_WARNING } from './fakes/answers.mjs';
import { SYSTEM, TOOL_DIR, readJson, runTool, tempDir } from './helpers.mjs';

const REPOSITORY = path.resolve(TOOL_DIR, '..', '..');
const DOTNET = findProgram('dotnet', { env: process.env, platform: process.platform });
const BUILD = `dotnet build "${path.join(REPOSITORY, 'tools', 'listCheck', 'ListCheck.csproj')}" -c Release`;
const withChecker = { skip: DOTNET !== null && fs.existsSync(checkerPath()) ? false : `the checker is not built: ${BUILD}` };
const dotnetOnPath = (name) => (name === 'dotnet' ? DOTNET : null);

const FAKE_RHINO = path.join(TOOL_DIR, 'test', 'fakes', 'fake-rhino.mjs');

// The good list with a line that names its model.
const namedList = (name) => GOOD_LIST.replace('- units: mm\n', `- units: mm\n- FileName: ${name}\n`);

const QUESTION = (name) => `The file name property 'FileName' is missing. Name the Rhino model '${name}'?\n${CHOICE_LINE}\n`;
const NAME_QUESTION = `${NAME_LINES.join('\n')}\n`;

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function stop(pid) {
  try {
    process.kill(pid);
  } catch {
    // It has ended already.
  }
}

/**
 * Runs `--run` on a list that is written into a new folder first, with the stand-in in
 * place of Rhino.
 *
 * @param {import('node:test').TestContext} t
 * @param {object} [options]
 * @param {string} [options.list] the text of the list
 * @param {string} [options.listName] its file name
 * @param {string} [options.mode] how the stand-in answers
 * @param {string[]} [options.argv] what follows the list file on the command line
 * @param {(string | null)[]} [options.answers] a person's answers; with them a person is at the terminal
 * @param {Record<string, string>} [options.env]
 * @param {string} [options.work] the folder of the list, when the test has made one
 * @param {object} [options.overrides]
 */
async function runList(t, options = {}) {
  const work = options.work ?? tempDir(t);
  const listFile = path.join(work, options.listName ?? 'bracket.md');
  fs.writeFileSync(listFile, options.list ?? namedList('bracket'));
  const recordFile = path.join(tempDir(t), 'rhino.json');

  const answers = options.answers === undefined ? undefined : [...options.answers];
  const asked = { count: 0 };
  const result = await runTool(t, ['--run', listFile, ...(options.argv ?? [])], {
    cwd: work,
    findProgram: dotnetOnPath,
    env: {
      ...SYSTEM,
      _LIST_MODELING_RHINO: FAKE_RHINO,
      _LIST_MODELING_FAKE_RHINO: options.mode ?? 'saved',
      _LIST_MODELING_FAKE_RHINO_RECORD: recordFile,
      ...options.env,
    },
    overrides: {
      interactive: answers !== undefined,
      ask: async () => {
        asked.count += 1;
        return answers !== undefined && answers.length > 0 ? answers.shift() : null;
      },
      pollMs: 20,
      closeWaitMs: 5000,
      ...options.overrides,
    },
  });

  const record = fs.existsSync(recordFile) ? readJson(recordFile) : null;
  // A stand-in that was left "open" must not outlive its test.
  if (record) t.after(() => stop(record.pid));
  // What the plain Rhino that opens a saved model was started with, once it has started.
  const plain = async (waitMs = 5000) => {
    const file = `${recordFile}.plain.json`;
    for (let waited = 0; !fs.existsSync(file) && waited < waitMs; waited += 20) await new Promise((done) => setTimeout(done, 20));
    return fs.existsSync(file) ? readJson(file) : null;
  };
  return { ...result, work, listFile, record, plain, asked: asked.count, model: (name) => path.join(work, name) };
}

const runFolders = (tmpdir) => fs.readdirSync(tmpdir).filter((name) => name.startsWith('list-modeling-run-'));

// ---- a model is saved ---------------------------------------------------------------

test('--run builds a list that names its model: the path on standard output, the rest on standard error', withChecker, async (t) => {
  const result = await runList(t);
  const model = result.model('bracket.3dm');

  assert.equal(result.code, 0, result.err);
  assert.equal(result.out, `${model}\n`);
  assert.equal(
    result.err,
    'The checker found nothing wrong with the list.\n' +
      `Starting Rhino (${FAKE_RHINO}). It builds the list in a new model, which can take a minute.\n` +
      'Rhino built the list (List Modeling 0.0.0-fake):\n' +
      '  Source: bracket.md\n' +
      '  Objects added: 2\n' +
      `The model was saved as ${model}\n` +
      `The Rhino that built it was closed. A new Rhino opens the model (process id ${/\(process id (\d+)\)\.\n$/.exec(result.err)?.[1]}).\n`,
  );
  assert.ok(fs.statSync(model).size > 0, 'the model is on disk');
  assert.equal(result.asked, 0, 'nothing is asked when the list names its model');
});

test('--run tells Rhino what to do through a request file, and starts it with the script', withChecker, async (t) => {
  const result = await runList(t);
  const { request, requestFile, argv } = result.record;

  assert.deepEqual(Object.keys(request).sort(), ['close', 'handOver', 'list', 'model', 'report']);
  assert.equal(request.list, result.listFile);
  assert.equal(request.model, result.model('bracket.3dm'));
  assert.equal(request.close, false);
  assert.equal(request.handOver, true);
  assert.equal(path.dirname(request.report), path.dirname(requestFile), 'the report goes beside the request');
  assert.match(path.basename(path.dirname(requestFile)), /^list-modeling-run-/);
  assert.equal(path.dirname(path.dirname(requestFile)), result.tmpdir, 'the request is in a new folder of the temporary folder');

  const driver = driverPath();
  assert.ok(fs.statSync(driver).isFile(), 'the script for Rhino is part of the tool');
  const expected =
    process.platform === 'win32'
      ? ['/nosplash', '/netcore', `/runscript="-_RunPythonScript ""${driver}"""`]
      : ['-nosplash', `-runscript=-_RunPythonScript "${driver}"`];
  assert.deepEqual(argv, expected);
});

test('the folder of the request is removed when the run is over', withChecker, async (t) => {
  const saved = await runList(t);
  assert.deepEqual(runFolders(saved.tmpdir), []);

  const failed = await runList(t, { mode: 'run-errors' });
  assert.deepEqual(runFolders(failed.tmpdir), []);

  const silent = await runList(t, { mode: 'no-report' });
  assert.deepEqual(runFolders(silent.tmpdir), []);
});

test('FileName with and without .3dm names the same model', withChecker, async (t) => {
  for (const written of ['file', 'file.3dm']) {
    const result = await runList(t, { list: namedList(written) });
    assert.equal(result.code, 0, result.err);
    assert.equal(result.out, `${result.model('file.3dm')}\n`, written);
  }
});

test('a relative FileName starts at the folder of the list, and a missing folder is made', withChecker, async (t) => {
  const work = tempDir(t);
  const lists = path.join(work, 'lists');
  fs.mkdirSync(lists);
  const elsewhere = tempDir(t);

  // The list is in another folder than the one the command is called from.
  const listFile = path.join(lists, 'bracket.md');
  fs.writeFileSync(listFile, namedList('models/steel bracket'));
  const recordFile = path.join(tempDir(t), 'rhino.json');
  const result = await runTool(t, ['-r', listFile], {
    cwd: elsewhere,
    findProgram: dotnetOnPath,
    env: { ...SYSTEM, _LIST_MODELING_RHINO: FAKE_RHINO, _LIST_MODELING_FAKE_RHINO_RECORD: recordFile },
    overrides: { interactive: false, pollMs: 20 },
  });

  const model = path.join(lists, 'models', 'steel bracket.3dm');
  assert.equal(result.code, 0, result.err);
  assert.equal(result.out, `${model}\n`);
  assert.ok(fs.statSync(model).isFile());
  assert.equal(readJson(recordFile).request.model, model);
});

test('a full path in FileName is where the model goes', withChecker, async (t) => {
  const target = path.join(tempDir(t), 'out', 'bracket.3dm');
  const result = await runList(t, { list: namedList(target) });

  assert.equal(result.code, 0, result.err);
  assert.equal(result.out, `${target}\n`);
  assert.ok(fs.statSync(target).isFile());
});

test('a relative list file starts at the current folder', withChecker, async (t) => {
  const work = tempDir(t);
  fs.writeFileSync(path.join(work, 'bracket.md'), namedList('bracket'));
  const result = await runTool(t, ['--run', 'bracket.md'], {
    cwd: work,
    findProgram: dotnetOnPath,
    env: { ...SYSTEM, _LIST_MODELING_RHINO: FAKE_RHINO },
    overrides: { interactive: false, pollMs: 20 },
  });

  assert.equal(result.code, 0, result.err);
  assert.equal(result.out, `${path.join(work, 'bracket.3dm')}\n`);
});

test('warnings of the checker are shown, and the list is built', withChecker, async (t) => {
  const result = await runList(t, { list: LIST_WITH_WARNING.replace('- units: mm\n', '- units: mm\n- FileName: bracket\n') });

  assert.equal(result.code, 0, result.err);
  assert.match(result.err, /^The checker found 1 warning in the list:\n {2}warning, line \d+: Unknown orientation 'sideways'; using top\.\nStarting Rhino /);
  assert.equal(result.out, `${result.model('bracket.3dm')}\n`);
});

// ---- --close ------------------------------------------------------------------------

test('without --close a saved model is handed over: the Rhino that built it closes, and a plain Rhino opens the model', withChecker, async (t) => {
  const result = await runList(t, { env: { _LIST_MODELING_FAKE_RHINO_LINGER: '15000' } });

  assert.equal(result.code, 0, result.err);
  assert.equal(result.record.request.close, false);
  assert.equal(result.record.request.handOver, true);
  assert.match(result.err, /\nThe Rhino that built it was closed\. A new Rhino opens the model \(process id \d+\)\.\n$/);
  assert.equal(alive(result.record.pid), false, 'the Rhino that was started with the script has ended');
  // The new Rhino gets the model and nothing else: no script, and not the request.
  assert.deepEqual((await result.plain()).argv, [result.model('bracket.3dm')]);
});

test('without --close a list with errors leaves the Rhino that built it open, to be seen, and opens no other', withChecker, async (t) => {
  const result = await runList(t, { mode: 'run-errors', env: { _LIST_MODELING_FAKE_RHINO_LINGER: '15000' } });

  assert.equal(result.code, 1);
  assert.ok(alive(result.record.pid), 'the stand-in is still running after the command has returned');
  assert.equal(await result.plain(500), null);
});

test('--close asks Rhino to close, waits for it, and says so', withChecker, async (t) => {
  const result = await runList(t, { argv: ['--close'], env: { _LIST_MODELING_FAKE_RHINO_LINGER: '15000' } });

  assert.equal(result.code, 0, result.err);
  assert.equal(result.record.request.close, true);
  assert.match(result.err, /\nRhino was closed\.\n$/);
  assert.equal(alive(result.record.pid), false, 'the stand-in has ended when the command returns');
});

// ---- what Rhino reports ---------------------------------------------------------------

test('the plugin is not installed: exit 2, with where to get it', withChecker, async (t) => {
  const result = await runList(t, { mode: 'plugin-missing' });

  assert.equal(result.code, 2);
  assert.equal(result.out, '');
  assert.ok(
    result.err.endsWith(
      'listModeling: The List Modeling plugin is not installed in the Rhino that was started.\n' +
        'Install it (https://jhauga.github.io/rhino3d-list-modeling/install.html), restart Rhino, and run the command again.\n',
    ),
    result.err,
  );
  assert.equal(fs.existsSync(result.model('bracket.3dm')), false);
});

test('the plugin is older than the command: exit 2, with both versions', withChecker, async (t) => {
  const result = await runList(t, { mode: 'old-plugin' });

  assert.equal(result.code, 2);
  assert.equal(result.out, '');
  assert.ok(
    result.err.endsWith(
      `listModeling: The List Modeling plugin in Rhino is version 0.0.0-alpha.2.1.0, and this command is version ${toolVersion()}.\n` +
        '--run needs a plugin that can save a model, which this one cannot yet. Build or install the plugin again and restart Rhino.\n',
    ),
    result.err,
  );
});

test('the script for Rhino and the command agree on the sentence for an old plugin', () => {
  const script = fs.readFileSync(driverPath(), 'utf8');
  assert.ok(script.includes('OLD_PLUGIN_PROBLEM = "The List Modeling plugin in Rhino is older than this command."'));
  assert.ok(fs.readFileSync(FAKE_RHINO, 'utf8').includes("'The List Modeling plugin in Rhino is older than this command.'"));
});

test('the script for Rhino is plain ASCII, and its opening text is not cut short by a quote', () => {
  const script = fs.readFileSync(driverPath(), 'utf8');
  assert.doesNotMatch(script, /[^\x09\x0A\x0D\x20-\x7E]/, 'IronPython 2.7 stops at a character outside ASCII');
  assert.match(script, /^# -\*- coding: utf-8 -\*-\n/);

  // Three double quotes in a row end a Python text. The opening text must reach its last
  // paragraph, or Rhino stops with a syntax error and never reports.
  const opening = script.slice(script.indexOf('"""') + 3);
  const text = opening.slice(0, opening.indexOf('"""'));
  assert.match(text, /IronPython 2\.7/);
  assert.match(text, /_LIST_MODELING_RUN_REQUEST/);
});

test('a run with errors in Rhino: exit 1, the summary, and nothing saved', withChecker, async (t) => {
  const result = await runList(t, { mode: 'run-errors' });

  assert.equal(result.code, 1);
  assert.equal(result.out, '');
  assert.ok(
    result.err.endsWith(
      'listModeling: The run in Rhino had errors, so the model was not saved:\n' +
        '  Source: bracket.md\n  Objects added: 1\n\n  Errors:\n' +
        "    line 12: Part 'Plate' is missing: width.\n",
    ),
    result.err,
  );
  assert.equal(fs.existsSync(result.model('bracket.3dm')), false);
});

test('a save that did not work: exit 1, with the path', withChecker, async (t) => {
  const result = await runList(t, { mode: 'save-failed' });

  assert.equal(result.code, 1);
  assert.equal(result.out, '');
  assert.match(result.err, new RegExp(`listModeling: Rhino built the list, and the model could not be saved as .*bracket\\.3dm\\n {2}Source: bracket\\.md\\n {2}Objects added: 2\\n$`));
});

test('a model that is reported as saved and is not there: exit 1', withChecker, async (t) => {
  const result = await runList(t, { mode: 'saved-no-file' });

  assert.equal(result.code, 1);
  assert.equal(result.out, '');
  assert.ok(result.err.endsWith(`listModeling: Rhino reported the model as saved, and the file is not there: ${result.model('bracket.3dm')}\n`), result.err);
});

test('a script that failed inside Rhino: exit 1, with what it said', withChecker, async (t) => {
  const result = await runList(t, { mode: 'script-failed' });

  assert.equal(result.code, 1);
  assert.ok(
    result.err.endsWith(
      'listModeling: The script in Rhino did not run the list:\n' +
        '  Traceback (most recent call last):\n    File "run_list.py", line 90, in build\n  IOError: the list is gone\n',
    ),
    result.err,
  );
});

test('Rhino ends without a report: exit 1', withChecker, async (t) => {
  const result = await runList(t, { mode: 'no-report' });

  assert.equal(result.code, 1);
  assert.equal(result.out, '');
  assert.ok(result.err.endsWith('listModeling: Rhino ended without a report, so nothing is known about the model.\n'), result.err);
});

test('a report that cannot be read: exit 1', withChecker, async (t) => {
  const result = await runList(t, { mode: 'bad-report' });

  assert.equal(result.code, 1);
  assert.ok(result.err.endsWith('listModeling: The report of Rhino could not be read: it is not valid JSON.\n'), result.err);
});

test('the time is up: exit 1 with the process id, and Rhino is left open', withChecker, async (t) => {
  const result = await runList(t, { mode: 'never', argv: ['--timeout', '1'] });

  assert.equal(result.code, 1);
  assert.equal(result.out, '');
  assert.ok(
    result.err.endsWith(
      `listModeling: Rhino did not report within 1 second (process id ${result.record.pid}).\n` +
        'It is left open, so that you can see what it waits for. --timeout sets a longer time; none sets no limit.\n',
    ),
    result.err,
  );
  assert.ok(alive(result.record.pid), 'the stand-in is still running');
});

test('the time is up with --close: the Rhino this call started is stopped', withChecker, async (t) => {
  const result = await runList(t, { mode: 'never', argv: ['--timeout', '1', '--close'] });

  assert.equal(result.code, 1);
  assert.ok(
    result.err.endsWith(
      `listModeling: Rhino did not report within 1 second (process id ${result.record.pid}).\n` +
        'It was stopped, as --close asks. --timeout sets a longer time; none sets no limit.\n',
    ),
    result.err,
  );
  assert.equal(alive(result.record.pid), false, 'the stand-in was stopped');
});

// ---- a list with errors never reaches Rhino ---------------------------------------------

test('a list with errors is not built: its diagnostics, exit 3, and Rhino is not started', withChecker, async (t) => {
  const result = await runList(t, { list: LIST_WITH_ERROR });

  assert.equal(result.code, 3);
  assert.equal(result.out, '');
  assert.equal(
    result.err,
    'The checker found 2 errors in the list:\n' +
      "  error, line 12: Part 'Plate' is missing: width.\n" +
      "  error, line 16: Cannot read width 'wide'.\n" +
      'The list has errors, so Rhino is not started and nothing is built.\n',
  );
  assert.equal(result.record, null, 'the stand-in was never started');
  assert.equal(result.asked, 0);
});

// ---- the files a list imports -----------------------------------------------------------

// The good list with one more header, which imports a file.
const importingList = (file) => `${namedList('bracket')}\n## Screws\n\n- Import: ${file}\n- positions: (-50, -30), (50, -30)\n`;

test('a file the list imports is looked for beside the list: when it is missing, exit 3 and Rhino is not started', withChecker, async (t) => {
  const result = await runList(t, { list: importingList('parts/screw.stl') });

  assert.equal(result.code, 3);
  assert.equal(result.out, '');
  assert.equal(
    result.err,
    'The checker found 1 error in the list:\n' +
      `  error, line 32: Import: "${path.join(result.work, 'parts', 'screw.stl')}" was not found.\n` +
      'The list has errors, so Rhino is not started and nothing is built.\n',
  );
  assert.equal(result.record, null, 'the stand-in was never started');
  assert.equal(fs.existsSync(result.model('bracket.3dm')), false);
});

test('a file the list imports and that is there lets the list through to Rhino', withChecker, async (t) => {
  const work = tempDir(t);
  fs.mkdirSync(path.join(work, 'parts'));
  fs.writeFileSync(path.join(work, 'parts', 'screw.stl'), 'solid screw\nendsolid screw\n');
  const result = await runList(t, { work, list: importingList('parts/screw.stl'), argv: ['--close'] });

  assert.equal(result.code, 0, result.err);
  assert.equal(result.out, `${result.model('bracket.3dm')}\n`);
  assert.ok(result.err.startsWith('The checker found nothing wrong with the list.\n'), result.err);
  assert.notEqual(result.record, null, 'the stand-in was started');
});

test('a list that is imported and has errors stops the call too, with the name of that list', withChecker, async (t) => {
  const work = tempDir(t);
  fs.writeFileSync(path.join(work, 'foot.md'), LIST_WITH_ERROR);
  const result = await runList(t, { work, list: importingList('foot.md') });

  assert.equal(result.code, 3);
  assert.equal(
    result.err,
    'The checker found 1 error in the list:\n' +
      "  error, line 32: Import: \"foot.md\" has 2 errors. The first, at line 12: Part 'Plate' is missing: width.\n" +
      'The list has errors, so Rhino is not started and nothing is built.\n',
  );
  assert.equal(result.record, null);
});

test('the dry run looks for the files a list imports too', withChecker, async (t) => {
  const result = await runList(t, { list: importingList('parts/screw.stl'), argv: ['--dry-run'] });
  assert.equal(result.code, 3);
  assert.ok(result.out.includes(`error, line 32: Import: "${path.join(result.work, 'parts', 'screw.stl')}" was not found.`), result.out);
  assert.equal(result.record, null);
});

// ---- the name, when the list gives none --------------------------------------------------

test('with nobody at the terminal a list without FileName is named after the list file, with a note', withChecker, async (t) => {
  const result = await runList(t, { list: GOOD_LIST, listName: 'plate with holes.md' });

  assert.equal(result.code, 0, result.err);
  assert.equal(result.out, `${result.model('plate with holes.3dm')}\n`);
  assert.match(result.err, /\nNote: the list has no FileName, so the model is named after the list file: plate with holes\.3dm\nStarting Rhino /);
  assert.equal(result.asked, 0);
});

test('with a person at the terminal the question is asked, and Y takes the name of the list file', withChecker, async (t) => {
  for (const answer of ['Y', 'y', 'yes', ' YES ']) {
    const result = await runList(t, { list: GOOD_LIST, answers: [answer] });
    assert.equal(result.code, 0, result.err);
    assert.equal(result.out, `${result.model('bracket.3dm')}\n`);
    assert.ok(result.err.startsWith(`The checker found nothing wrong with the list.\n${QUESTION('bracket.3dm')}Starting Rhino `), result.err);
    assert.equal(result.asked, 1);
  }
});

test('N cancels: nothing is built, Rhino is not started, exit 1', withChecker, async (t) => {
  for (const answer of ['N', 'n', 'No']) {
    const result = await runList(t, { list: GOOD_LIST, answers: [answer] });
    assert.equal(result.code, 1);
    assert.equal(result.out, '');
    assert.ok(result.err.endsWith(`${QUESTION('bracket.3dm')}Cancelled: Rhino was not started and nothing was built.\n`), result.err);
    assert.equal(result.record, null);
  }
});

test('I asks for a name, which is read by the rules of FileName', withChecker, async (t) => {
  const cases = [
    [['I', 'steel bracket'], 'steel bracket.3dm'],
    [['i', 'plate.3dm'], 'plate.3dm'],
    [['Input', ' plate.3DM '], 'plate.3DM'],
    [['i', 'models/plate.v2'], path.join('models', 'plate.v2.3dm')],
  ];
  for (const [answers, expected] of cases) {
    const result = await runList(t, { list: GOOD_LIST, answers });
    assert.equal(result.code, 0, result.err);
    assert.equal(result.out, `${result.model(expected)}\n`, answers.join(' / '));
    assert.ok(result.err.includes(`${QUESTION('bracket.3dm')}${NAME_QUESTION}Starting Rhino `), result.err);
    assert.equal(result.asked, 2);
  }
});

test('a typed name that cannot be a file name is turned down with the reason and asked again', withChecker, async (t) => {
  const result = await runList(t, { list: GOOD_LIST, answers: ['i', 'CON', '', 'plate'] });

  assert.equal(result.code, 0, result.err);
  assert.equal(result.out, `${result.model('plate.3dm')}\n`);
  assert.ok(
    result.err.includes(
      `${NAME_QUESTION}That name cannot be used: 'CON' is a device name of Windows.\n` +
        `${NAME_QUESTION}That name cannot be used: it is empty.\n` +
        `${NAME_QUESTION}Starting Rhino `,
    ),
    result.err,
  );
});

test('three names that cannot be used cancel the call', withChecker, async (t) => {
  const result = await runList(t, { list: GOOD_LIST, answers: ['i', 'a?', 'b*', 'c|', 'plate'] });

  assert.equal(result.code, 1);
  assert.ok(result.err.endsWith('No name could be used after 3 tries.\nCancelled: Rhino was not started and nothing was built.\n'), result.err);
  assert.equal(result.asked, 4);
  assert.equal(result.record, null);
});

test('an answer that is none of Y, N and I is asked again, three times at most', withChecker, async (t) => {
  const again = await runList(t, { list: GOOD_LIST, answers: ['maybe', 'y'] });
  assert.equal(again.code, 0, again.err);
  assert.ok(again.err.includes(`${QUESTION('bracket.3dm')}"maybe" is not one of Y, N and I.\n${QUESTION('bracket.3dm')}Starting Rhino `), again.err);

  const never = await runList(t, { list: GOOD_LIST, answers: ['maybe', '', 'x', 'y'] });
  assert.equal(never.code, 1);
  assert.equal(never.asked, 3);
  assert.ok(never.err.endsWith('No answer could be read after 3 tries.\nCancelled: Rhino was not started and nothing was built.\n'), never.err);
  assert.equal(never.record, null);
});

test('when the input ends the call is cancelled', withChecker, async (t) => {
  const atOnce = await runList(t, { list: GOOD_LIST, answers: [] });
  assert.equal(atOnce.code, 1);
  assert.ok(atOnce.err.endsWith('The input ended before an answer came.\nCancelled: Rhino was not started and nothing was built.\n'), atOnce.err);

  const atTheName = await runList(t, { list: GOOD_LIST, answers: ['i'] });
  assert.equal(atTheName.code, 1);
  assert.ok(atTheName.err.endsWith('The input ended before a name came.\nCancelled: Rhino was not started and nothing was built.\n'), atTheName.err);
});

test('a list file whose own name cannot name a model: a person is asked for a name, a script is stopped', withChecker, async (t) => {
  const person = await runList(t, { list: GOOD_LIST, listName: 'con.md', answers: ['plate'] });
  assert.equal(person.code, 0, person.err);
  assert.equal(person.out, `${person.model('plate.3dm')}\n`);
  assert.ok(
    person.err.includes(
      "The file name property 'FileName' is missing, and the name of the list file cannot name a model: 'con' is a device name of Windows.\n" +
        NAME_QUESTION,
    ),
    person.err,
  );

  const script = await runList(t, { list: GOOD_LIST, listName: 'con.md' });
  assert.equal(script.code, 2);
  assert.ok(
    script.err.endsWith(
      "listModeling: The file name property 'FileName' is missing, and the name of the list file cannot name a model: 'con' is a device name of Windows.\n" +
        'Add a line such as "- FileName: bracket" to the "# Document" block of the list.\n',
    ),
    script.err,
  );
  assert.equal(script.record, null);
});

// ---- a model that exists ------------------------------------------------------------------

function withModel(t, name = 'bracket.3dm') {
  const work = tempDir(t);
  const model = path.join(work, name);
  fs.writeFileSync(model, 'the model of before\n');
  return { work, model };
}

const REPLACE = (model) => `The model '${model}' exists already. Replace it?\n${CHOICE_LINE}\n`;

test('with nobody at the terminal a model that exists stops the call: exit 2', withChecker, async (t) => {
  const { work, model } = withModel(t);
  const result = await runList(t, { work });

  assert.equal(result.code, 2);
  assert.equal(result.out, '');
  assert.ok(
    result.err.endsWith(
      `listModeling: The model exists already: ${model}\n` +
        'Nobody is at the terminal to say whether it may be replaced. Remove the file, or give the model another name.\n',
    ),
    result.err,
  );
  assert.equal(fs.readFileSync(model, 'utf8'), 'the model of before\n');
  assert.equal(result.record, null);
});

test('a person is asked before a model is replaced: Y replaces, N cancels', withChecker, async (t) => {
  const first = withModel(t);
  const yes = await runList(t, { work: first.work, answers: ['y'] });
  assert.equal(yes.code, 0, yes.err);
  assert.ok(yes.err.includes(`${REPLACE(first.model)}Starting Rhino `), yes.err);
  assert.notEqual(fs.readFileSync(first.model, 'utf8'), 'the model of before\n');

  const second = withModel(t);
  const no = await runList(t, { work: second.work, answers: ['n'] });
  assert.equal(no.code, 1);
  assert.ok(no.err.endsWith(`${REPLACE(second.model)}Cancelled: Rhino was not started and nothing was built.\n`), no.err);
  assert.equal(fs.readFileSync(second.model, 'utf8'), 'the model of before\n');
  assert.equal(no.record, null);
});

test('I gives the model another name, and that name is looked at too', withChecker, async (t) => {
  const { work, model } = withModel(t);
  const other = path.join(work, 'plate.3dm');
  fs.writeFileSync(other, 'another model of before\n');

  // The first other name exists as well, so the question comes again for it.
  const result = await runList(t, { work, answers: ['i', 'plate', 'i', 'bracket-2'] });

  assert.equal(result.code, 0, result.err);
  assert.equal(result.out, `${path.join(work, 'bracket-2.3dm')}\n`);
  assert.ok(result.err.includes(`${REPLACE(model)}${NAME_QUESTION}${REPLACE(other)}${NAME_QUESTION}Starting Rhino `), result.err);
  assert.equal(fs.readFileSync(model, 'utf8'), 'the model of before\n');
  assert.equal(fs.readFileSync(other, 'utf8'), 'another model of before\n');
});

test('the question for a missing name and the question for a model that exists follow each other', withChecker, async (t) => {
  const { work, model } = withModel(t);
  const result = await runList(t, { work, list: GOOD_LIST, answers: ['y', 'y'] });

  assert.equal(result.code, 0, result.err);
  assert.ok(result.err.includes(`${QUESTION('bracket.3dm')}${REPLACE(model)}Starting Rhino `), result.err);
});

test('a model name that is the name of a folder is a wrong call', withChecker, async (t) => {
  const work = tempDir(t);
  fs.mkdirSync(path.join(work, 'bracket.3dm'));
  const result = await runList(t, { work });

  assert.equal(result.code, 2);
  assert.ok(result.err.endsWith(`listModeling: The name of the model is the name of a folder: ${path.join(work, 'bracket.3dm')}\n`), result.err);
});

// ---- wrong calls --------------------------------------------------------------------------

test('--run without a list file shows the usage line', async (t) => {
  const none = await runTool(t, ['--run']);
  assert.equal(none.code, 2);
  assert.equal(none.err, 'listModeling: --run needs a list file.\nUsage: listModeling --run <list-file> [--close]\n');

  const option = await runTool(t, ['-r', '--close']);
  assert.equal(option.code, 2);
  assert.equal(option.err, 'listModeling: --run needs a list file, and the next word is another option.\nUsage: listModeling --run <list-file> [--close]\n');

  const empty = await runTool(t, ['--run=']);
  assert.equal(empty.code, 2);
  assert.equal(empty.err, 'listModeling: --run needs a list file.\nUsage: listModeling --run <list-file> [--close]\n');
});

test('a list file that is not there, or is a folder, is a wrong call', async (t) => {
  const work = tempDir(t);
  const missing = await runTool(t, ['--run', 'bracket.md'], { cwd: work });
  assert.equal(missing.code, 2);
  assert.equal(missing.err, `listModeling: The list file was not found: ${path.join(work, 'bracket.md')}\n`);

  const folder = await runTool(t, ['--run', '.'], { cwd: work });
  assert.equal(folder.code, 2);
  assert.equal(folder.err, `listModeling: This is a folder, not a list file: ${work}\n`);
});

test('options of the other jobs do not go with --run, and the message names them', async (t) => {
  const usage =
    'It takes a list file, and beside it only --into, --close, --timeout and --dry-run.\n' +
    'Usage: listModeling --run <list-file> [--close] [--timeout <seconds>] [--dry-run]\n';
  const cases = [
    [['plate.png'], 'an image'],
    [['-i', 'plate.png'], 'an image'],
    [['top.png', '-i', 'side.png'], 'images'],
    [['-c', 'folder'], '--config'],
    [['-l', 'plate.md'], '--list-file'],
    [['-o', 'plate.md'], '--list-file'],
    [['-p', 'A plate.'], '--prompt'],
    [['-a', 'claude'], '--ai-tool'],
    [['-m', 'sonnet'], '--model'],
    [['-e', 'low'], '--effort'],
    [['--no-check'], '--no-check'],
    [['--repair-rounds', '2'], '--repair-rounds'],
    [['-a', 'claude', '-m', 'sonnet'], '--ai-tool and --model'],
    [['plate.png', '-p', 'A plate.', '--no-check'], 'an image, --prompt and --no-check'],
  ];
  for (const [argv, named] of cases) {
    const result = await runTool(t, ['--run', 'bracket.md', ...argv]);
    assert.equal(result.code, 2, argv.join(' '));
    assert.equal(result.err, `listModeling: --run does not go with ${named}.\n${usage}`, argv.join(' '));
    assert.equal(result.out, '');
  }
});

test('--run does not go with --process', async (t) => {
  for (const argv of [['--process', 'fdm'], ['--process', 'none'], ['-a', 'claude', '--process', 'resin']]) {
    const result = await runTool(t, ['--run', 'bracket.md', ...argv]);
    assert.equal(result.code, 2, argv.join(' '));
    assert.match(result.err, argv.length === 2 ? /^listModeling: --run does not go with --process\.\n/ : /^listModeling: --run does not go with --ai-tool and --process\.\n/, argv.join(' '));
    assert.equal(result.out, '');
  }
});

test('--close without --run or --resolve is a wrong call', async (t) => {
  for (const argv of [['--close'], ['plate.png', '--close'], ['--close', '-a', 'claude']]) {
    const result = await runTool(t, argv, { samples: ['plate.png'] });
    assert.equal(result.code, 2, argv.join(' '));
    assert.equal(result.err, 'listModeling: --close goes with --run or --resolve and with nothing else.\nUsage: listModeling --run <list-file> [--close]\n');
  }
});

test('--run cannot do without the checker: exit 2 with the build command', async (t) => {
  const work = tempDir(t);
  fs.writeFileSync(path.join(work, 'bracket.md'), namedList('bracket'));

  const noDotnet = await runTool(t, ['--run', 'bracket.md'], { cwd: work, env: { _LIST_MODELING_RHINO: FAKE_RHINO } });
  assert.equal(noDotnet.code, 2);
  assert.ok(noDotnet.err.startsWith('listModeling: --run reads the list with the list checker before Rhino is started, and dotnet was not found on PATH.\nInstall the .NET SDK, then build the checker once with: dotnet build "'), noDotnet.err);
  assert.match(noDotnet.err, /ListCheck\.csproj" -c Release\n$/);

  const notBuilt = await runTool(t, ['--run', 'bracket.md'], {
    cwd: work,
    findProgram: (name) => (name === 'dotnet' ? '/usr/bin/dotnet' : null),
    env: { _LIST_MODELING_RHINO: FAKE_RHINO },
    overrides: { checkerDll: path.join(work, 'not-built', 'ListCheck.dll') },
  });
  assert.equal(notBuilt.code, 2);
  assert.ok(notBuilt.err.startsWith('listModeling: --run reads the list with the list checker before Rhino is started, and the checker is not built.\nBuild it once with: dotnet build "'), notBuilt.err);
  assert.equal(fs.existsSync(path.join(work, 'bracket.3dm')), false);
});

test('a Rhino program that is not there is a wrong call that names the variable', withChecker, async (t) => {
  const missing = path.join(tempDir(t), 'Rhino.exe');
  const result = await runList(t, { list: GOOD_LIST, answers: ['y'], env: { _LIST_MODELING_RHINO: missing } });

  assert.equal(result.code, 2);
  assert.ok(result.err.endsWith(`listModeling: _LIST_MODELING_RHINO names a program that was not found: ${missing}\n`), result.err);
  assert.equal(result.asked, 0, 'nothing is asked when the call cannot go on');
});

// ---- the dry run ---------------------------------------------------------------------------

test('--dry-run with --run starts nothing and asks nothing, and says what a run would do', withChecker, async (t) => {
  const result = await runList(t, { argv: ['--dry-run', '--close', '--timeout', '45'], answers: ['n'] });
  const driver = driverPath();
  const line =
    process.platform === 'win32'
      ? `"${process.execPath}" "${FAKE_RHINO}" /nosplash /netcore /runscript="-_RunPythonScript ""${driver}"""`
      : `"${process.execPath}" "${FAKE_RHINO}" -nosplash -runscript=-_RunPythonScript "${driver}"`;

  assert.equal(result.code, 0, result.err);
  assert.equal(result.err, '');
  assert.equal(
    result.out,
    'Dry run: Rhino is not started, nothing is asked and nothing is saved.\n' +
      '\n' +
      `List:     ${result.listFile}\n` +
      'Checker:  The checker found nothing wrong with the list.\n' +
      'Model:    bracket.3dm (the FileName of the list)\n' +
      `Path:     ${result.model('bracket.3dm')}\n` +
      `Rhino:    ${FAKE_RHINO} (named by _LIST_MODELING_RHINO)\n` +
      `Command:  ${line}\n` +
      '          The script finds its request through _LIST_MODELING_RUN_REQUEST.\n' +
      'Close:    Rhino is closed when the model is saved\n' +
      'Timeout:  45 seconds\n',
  );
  assert.equal(result.record, null, 'the stand-in was not started');
  assert.equal(result.asked, 0);
  assert.equal(fs.existsSync(result.model('bracket.3dm')), false);
});

test('the dry run says which question a real run would ask, or what it would do with nobody there', withChecker, async (t) => {
  const person = await runList(t, { list: GOOD_LIST, argv: ['--dry-run'], answers: [] });
  assert.equal(person.code, 0);
  assert.match(person.out, /\nModel: {4}bracket\.3dm \(the list has no FileName, so it is named after the list file\)\n {10}A real run asks at the terminal whether to take this name\.\n/);
  assert.match(person.out, /\nClose: {4}a saved model opens in a new Rhino, and the Rhino that built it closes; with errors it stays open\nTimeout: {2}300 seconds\n$/);

  const unlimited = await runList(t, { argv: ['--dry-run', '--timeout', 'none'], answers: [] });
  assert.equal(unlimited.code, 0, unlimited.err);
  assert.match(unlimited.out, /\nTimeout: {2}none, no limit\n$/);

  const script = await runList(t, { list: GOOD_LIST, argv: ['--dry-run'] });
  assert.match(script.out, /\n {10}With nobody at the terminal, a real run takes this name and says so\.\n/);

  const { work } = withModel(t);
  const exists = await runList(t, { work, argv: ['--dry-run'] });
  assert.match(exists.out, /\n {10}The file exists already: with nobody at the terminal, a real run stops here\.\n/);
  const asked = await runList(t, { work, argv: ['--dry-run'], answers: [] });
  assert.match(asked.out, /\n {10}The file exists already: a real run asks before it replaces it\.\n/);
  assert.equal(fs.readFileSync(path.join(work, 'bracket.3dm'), 'utf8'), 'the model of before\n');
});

test('the dry run of a list with errors shows them and ends with 3', withChecker, async (t) => {
  const result = await runList(t, { list: LIST_WITH_ERROR, argv: ['--dry-run'] });

  assert.equal(result.code, 3);
  assert.equal(result.err, '');
  assert.ok(
    result.out.endsWith(
      'Checker:  The checker found 2 errors in the list:\n' +
        "          error, line 12: Part 'Plate' is missing: width.\n" +
        "          error, line 16: Cannot read width 'wide'.\n" +
        '\n' +
        'The list has errors: a real run stops here, with exit code 3.\n',
    ),
    result.out,
  );
});

test('the dry run goes on without Rhino, and says that a real run would stop', withChecker, async (t) => {
  const missing = path.join(tempDir(t), 'Rhino.exe');
  const result = await runList(t, { argv: ['--dry-run'], env: { _LIST_MODELING_RHINO: missing } });

  assert.equal(result.code, 0);
  assert.match(result.out, /\nRhino: {4}not found: a real run stops before Rhino is started\.\n {10}_LIST_MODELING_RHINO names a program that was not found: /);
  assert.doesNotMatch(result.out, /\nCommand: /);
});

// ---- --into: a list built as a model's own list ---------------------------------------------

const INTO_NOW = () => new Date(2026, 0, 15, 9, 30, 0);

test('--into builds the list as the model\'s own: Imports start at its folder, the model is copied into .backup first, and nothing is asked', withChecker, async (t) => {
  const work = tempDir(t);
  const model = path.join(work, 'parts', 'bracket.3dm');
  fs.mkdirSync(path.dirname(model));
  fs.writeFileSync(model, 'the bracket as it was');
  const result = await runList(t, { work, list: GOOD_LIST, listName: 'bracket list.md', argv: ['--into', 'parts/bracket.3dm', '--close'], overrides: { now: INTO_NOW } });

  assert.equal(result.code, 0, result.err);
  const backup = path.join(work, 'parts', '.backup', '2026-01-15-093000', 'bracket.3dm');
  assert.equal(fs.readFileSync(backup, 'utf8'), 'the bracket as it was');
  assert.equal(result.out, `${model}\n`);
  assert.equal(result.asked, 0);
  const { request, argv } = result.record;
  assert.equal(request.model, model);
  assert.equal(request.baseFolder, path.join(work, 'parts'));
  assert.equal(request.like, model);
  assert.equal(request.list, result.listFile);
  assert.ok(argv.some((word) => word.includes('into_list.py')), argv.join(' '));
  assert.ok(result.err.includes(`A copy of the model was kept before it is replaced: ${backup}\n`), result.err);
  assert.ok(result.err.includes(`The model as it was before is kept in ${backup}\n`), result.err);
});

test('--into a model that is not there makes it new, with no copy, in the units of the list', withChecker, async (t) => {
  const work = tempDir(t);
  const result = await runList(t, { work, list: GOOD_LIST, argv: ['--into', 'new/plate.3dm', '--close'] });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.record.request.like, null);
  assert.equal(fs.existsSync(path.join(work, 'new', '.backup')), false);
  assert.doesNotMatch(result.err, /A copy of the model/);
});

test('--into a build with errors leaves the model as it was, beside its copy', withChecker, async (t) => {
  const work = tempDir(t);
  const model = path.join(work, 'bracket.3dm');
  fs.writeFileSync(model, 'the bracket as it was');
  const result = await runList(t, { work, list: GOOD_LIST, mode: 'run-errors', argv: ['--into', model, '--close'], overrides: { now: INTO_NOW } });
  assert.equal(result.code, 1);
  assert.match(result.err, /The run in Rhino had errors, so the model was not saved and is as it was:/);
  assert.equal(fs.readFileSync(model, 'utf8'), 'the bracket as it was');
  assert.equal(fs.existsSync(path.join(work, '.backup', '2026-01-15-093000', 'bracket.3dm')), true);
});

test('--into stops on a model Rhino has open, on a list with errors and on a name that is no model, before Rhino starts', withChecker, async (t) => {
  const work = tempDir(t);
  const model = path.join(work, 'bracket.3dm');
  fs.writeFileSync(model, 'the bracket');
  fs.writeFileSync(`${model}.rhl`, '');
  const locked = await runList(t, { work, list: GOOD_LIST, argv: ['--into', model] });
  assert.equal(locked.code, 2);
  assert.match(locked.err, /The model is open in Rhino \(.*bracket\.3dm\.rhl is beside it\), so it is not replaced\. Close it in Rhino first\./);
  assert.equal(locked.record, null);
  assert.equal(fs.existsSync(path.join(work, '.backup')), false);

  const wrong = await runList(t, { list: GOOD_LIST, argv: ['--into', 'bracket.step'] });
  assert.equal(wrong.code, 2);
  assert.match(wrong.err, /--into takes a Rhino model \(\.3dm\), and this is not one: /);

  const errors = await runList(t, { list: LIST_WITH_ERROR, argv: ['--into', 'plate.3dm'] });
  assert.equal(errors.code, 3);
  assert.match(errors.err, /The list has errors, so Rhino is not started and the model is left as it is\.\n$/);
  assert.equal(errors.record, null);
});

test('--into checks the Import paths of the list from the folder of the model, not of the list', withChecker, async (t) => {
  const work = tempDir(t);
  fs.mkdirSync(path.join(work, 'lists'));
  fs.mkdirSync(path.join(work, 'parts', 'bracket-kept'), { recursive: true });
  fs.writeFileSync(path.join(work, 'parts', 'bracket-kept', 'tab.3dm'), 'a frozen copy');
  const importing = GOOD_LIST.replace('# Element: BooleanDifference', '# Element: Kept\n\n## Tab\n\n- Import: bracket-kept/tab.3dm\n\n# Element: BooleanDifference');
  const into = await runList(t, { work, list: importing, listName: 'lists/bracket.md', argv: ['--into', 'parts/bracket.3dm', '--dry-run'] });
  assert.equal(into.code, 0, into.err);
  assert.match(into.out, /\nImports: {2}start at .*parts, the folder of the model, as when the list is pasted into it\n/);
  assert.match(into.out, /\nBackup: {3}none: there is no model to keep\n/);
  // Without --into the same list starts at its own folder, where the copy is not.
  const plain = await runList(t, { work, list: importing, listName: 'lists/bracket.md', argv: ['--dry-run'] });
  assert.equal(plain.code, 3);
});

test('--into goes with --run only', async (t) => {
  const result = await runTool(t, ['--into', 'bracket.3dm', 'sketch.png'], { cwd: tempDir(t) });
  assert.equal(result.code, 2);
  assert.match(result.err, /--into goes with --run and with nothing else: it names the model a list is built into\.\nUsage: listModeling --run <list-file> --into <model\.3dm> \[--close\]\n/);
  const empty = await runTool(t, ['--run', 'bracket.md', '--into', ''], { cwd: tempDir(t) });
  assert.equal(empty.code, 2);
});
