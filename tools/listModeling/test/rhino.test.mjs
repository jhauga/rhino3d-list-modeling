// Finding Rhino, the command that starts it, and the wait for its report. No Rhino is
// started here; test/runList.test.mjs starts a stand-in.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { test } from 'node:test';

import { ATTEMPTS, CHOICE_LINE, NAME_LINES, askChoice, askName, lineReader, personAtTerminal, readChoice } from '../src/ask.mjs';
import { parseCommandLine, helpText } from '../src/cli.mjs';
import { ToolError } from '../src/errors.mjs';
import {
  OLD_PLUGIN_PROBLEM,
  REQUEST_VARIABLE,
  RHINO_VARIABLE,
  driverPath,
  findRhino,
  parseRegistryValue,
  rhinoCommand,
  rhinoSourceText,
  waitForEnd,
  waitForReport,
} from '../src/rhino.mjs';
import { TOOL_DIR, tempDir } from './helpers.mjs';

const WINDOWS_RHINO = 'C:\\Program Files\\Rhino 8\\System\\Rhino.exe';

// A file system in which exactly the given files exist.
const filesOnly = (...files) => ({
  statSync(file) {
    if (!files.includes(file)) throw Object.assign(new Error('not found'), { code: 'ENOENT' });
    return { isFile: () => true };
  },
});

// ---- the names -------------------------------------------------------------------------

test('the variables of --run start as every variable of the command does', () => {
  assert.equal(RHINO_VARIABLE, '_LIST_MODELING_RHINO');
  assert.equal(REQUEST_VARIABLE, '_LIST_MODELING_RUN_REQUEST');
  assert.equal(OLD_PLUGIN_PROBLEM, 'The List Modeling plugin in Rhino is older than this command.');
  assert.equal(driverPath(), path.join(TOOL_DIR, 'rhino', 'run_list.py'));
  assert.equal(driverPath(path.join('C:', 'Projects', 'sample')), path.join('C:', 'Projects', 'sample', 'rhino', 'run_list.py'));
});

// ---- finding Rhino ---------------------------------------------------------------------

test('reg query output gives the value that was asked for', () => {
  const output =
    '\r\nHKEY_LOCAL_MACHINE\\SOFTWARE\\McNeel\\Rhinoceros\\8.0\\Install\r\n' +
    '    ExePath    REG_SZ    C:\\Program Files\\Rhino 8\\System\\Rhino.exe\r\n\r\n';
  assert.equal(parseRegistryValue(output, 'ExePath'), WINDOWS_RHINO);
  assert.equal(parseRegistryValue(output, 'exepath'), WINDOWS_RHINO);
  assert.equal(parseRegistryValue(output, 'InstallPath'), null);
  assert.equal(parseRegistryValue('', 'ExePath'), null);
  assert.equal(parseRegistryValue(undefined, 'ExePath'), null);
});

test('on Windows Rhino is found through the registry, then at its usual place', () => {
  const other = 'D:\\Apps\\Rhino 8\\System\\Rhino.exe';
  const machine = { env: {}, platform: 'win32', cwd: 'C:\\Projects\\sample' };

  const asked = [];
  const registry = (key, value) => {
    asked.push([key, value]);
    return other;
  };
  assert.deepEqual(findRhino({ ...machine, fs: filesOnly(other, WINDOWS_RHINO), queryRegistry: registry }), { program: other, source: 'registry' });
  assert.deepEqual(asked, [['HKLM\\SOFTWARE\\McNeel\\Rhinoceros\\8.0\\Install', 'ExePath']]);

  // A path in the registry that is not there, or no entry at all: the usual place.
  assert.deepEqual(findRhino({ ...machine, fs: filesOnly(WINDOWS_RHINO), queryRegistry: registry }), { program: WINDOWS_RHINO, source: 'default' });
  assert.deepEqual(findRhino({ ...machine, fs: filesOnly(WINDOWS_RHINO), queryRegistry: () => null }), { program: WINDOWS_RHINO, source: 'default' });

  assert.deepEqual(findRhino({ ...machine, fs: filesOnly(), queryRegistry: () => null }), {
    program: null,
    message: 'Rhino 8 was not found.\nInstall it, or name its program with _LIST_MODELING_RHINO.',
  });
});

test('the variable wins over the installed Rhino, and a program that is not there is named', { skip: process.platform !== 'win32' && 'the paths of this test are Windows paths' }, () => {
  const mine = 'D:\\Tools\\fake-rhino.mjs';
  const machine = { platform: 'win32', cwd: 'C:\\Projects\\sample', queryRegistry: () => WINDOWS_RHINO };

  assert.deepEqual(findRhino({ ...machine, env: { _LIST_MODELING_RHINO: mine }, fs: filesOnly(mine, WINDOWS_RHINO) }), { program: mine, source: 'variable' });
  // Windows does not tell the case of the name apart.
  assert.deepEqual(findRhino({ ...machine, env: { _list_modeling_rhino: mine }, fs: filesOnly(mine) }), { program: mine, source: 'variable' });
  // A relative value starts at the current folder.
  assert.deepEqual(findRhino({ ...machine, env: { _LIST_MODELING_RHINO: 'tools\\rhino.cmd' }, fs: filesOnly('C:\\Projects\\sample\\tools\\rhino.cmd') }), {
    program: 'C:\\Projects\\sample\\tools\\rhino.cmd',
    source: 'variable',
  });

  assert.deepEqual(findRhino({ ...machine, env: { _LIST_MODELING_RHINO: mine }, fs: filesOnly(WINDOWS_RHINO) }), {
    program: null,
    message: `_LIST_MODELING_RHINO names a program that was not found: ${mine}`,
  });
});

test('elsewhere than on Windows --run stops, unless the variable names Rhino', () => {
  const never = () => {
    throw new Error('the registry is not asked on another system');
  };
  for (const platform of ['darwin', 'linux']) {
    assert.deepEqual(findRhino({ env: {}, platform, cwd: '/home/demo-user', fs: filesOnly(), queryRegistry: never }), {
      program: null,
      message: '--run has been tried on Windows only.\nTo try it on this system, name the Rhino program with _LIST_MODELING_RHINO.',
    });
  }
});

test('where a found Rhino came from is said in plain words', () => {
  assert.equal(rhinoSourceText('variable'), 'named by _LIST_MODELING_RHINO');
  assert.equal(rhinoSourceText('registry'), 'the installed Rhino 8');
  assert.equal(rhinoSourceText('default'), 'the usual place of Rhino 8');
});

// ---- the command that starts Rhino --------------------------------------------------------

test('on Windows Rhino gets its arguments as written, with the script in doubled quotes', () => {
  const driver = 'C:\\Projects\\sample tools\\rhino\\run_list.py';
  const command = rhinoCommand(WINDOWS_RHINO, driver, { platform: 'win32' });

  assert.deepEqual(command, {
    file: WINDOWS_RHINO,
    args: ['/nosplash', '/netcore', `/runscript="-_RunPythonScript ""${driver}"""`],
    verbatim: true,
    // With arguments passed as written, the program's path needs its quotes too.
    argv0: `"${WINDOWS_RHINO}"`,
    line: `"${WINDOWS_RHINO}" /nosplash /netcore /runscript="-_RunPythonScript ""${driver}"""`,
  });
});

test('no file is named in the command, so Rhino opens a new model', () => {
  const command = rhinoCommand(WINDOWS_RHINO, 'C:\\tools\\run_list.py', { platform: 'win32' });
  assert.equal(command.args.filter((word) => /\.3dm/i.test(word)).length, 0);
  assert.equal(command.args.length, 3);
});

test('a script that stands in for Rhino is started with Node, with the same arguments', () => {
  const command = rhinoCommand('D:\\Tools\\fake-rhino.mjs', 'C:\\tools\\run_list.py', { platform: 'win32', nodePath: 'C:\\node\\node.exe' });

  assert.equal(command.file, 'C:\\node\\node.exe');
  assert.deepEqual(command.args, ['D:\\Tools\\fake-rhino.mjs', '/nosplash', '/netcore', '/runscript="-_RunPythonScript ""C:\\tools\\run_list.py"""']);
  assert.equal(command.verbatim, false);
  assert.equal(command.argv0, undefined);
  for (const name of ['rhino.js', 'rhino.CJS']) {
    assert.equal(rhinoCommand(`D:\\Tools\\${name}`, 'x.py', { platform: 'win32', nodePath: 'node' }).file, 'node');
  }
});

test('elsewhere the command has the dash form, and nothing is passed as written', () => {
  const command = rhinoCommand('/Applications/Rhino 8.app/Contents/MacOS/Rhinoceros', '/opt/tools/run_list.py', { platform: 'darwin' });

  assert.equal(command.file, '/Applications/Rhino 8.app/Contents/MacOS/Rhinoceros');
  assert.deepEqual(command.args, ['-nosplash', '-runscript=-_RunPythonScript "/opt/tools/run_list.py"']);
  assert.equal(command.verbatim, false);
  assert.equal(command.argv0, undefined);
});

// ---- waiting for the report ---------------------------------------------------------------

const running = { hasEnded: () => false, startError: () => null };

test('a report that is there is read at once', async (t) => {
  const reportFile = path.join(tempDir(t), 'report.json');
  fs.writeFileSync(reportFile, '\uFEFF{ "done": true, "saved": true }');

  assert.deepEqual(await waitForReport({ reportFile, rhino: running, timeoutMs: 5000, fs, pollMs: 5 }), { report: { done: true, saved: true } });
});

test('a report that comes later is waited for', async (t) => {
  const reportFile = path.join(tempDir(t), 'report.json');
  setTimeout(() => fs.writeFileSync(reportFile, '{ "done": true }'), 60);

  assert.deepEqual(await waitForReport({ reportFile, rhino: running, timeoutMs: 5000, fs, pollMs: 5 }), { report: { done: true } });
});

test('with no time limit the wait goes on past any short limit until the report is there', async (t) => {
  const reportFile = path.join(tempDir(t), 'report.json');
  setTimeout(() => fs.writeFileSync(reportFile, '{ "done": true }'), 150);

  const started = Date.now();
  assert.deepEqual(await waitForReport({ reportFile, rhino: running, timeoutMs: 0, fs, pollMs: 5 }), { report: { done: true } });
  assert.ok(Date.now() - started >= 140, 'it did not stop before the report came');
});

test('without a report the wait ends when Rhino has ended, when it could not start, or when the time is up', async (t) => {
  const reportFile = path.join(tempDir(t), 'report.json');

  assert.deepEqual(await waitForReport({ reportFile, rhino: { hasEnded: () => true, startError: () => null }, timeoutMs: 5000, fs, pollMs: 5 }), { ended: true });

  const failure = new Error('spawn ENOENT');
  assert.deepEqual(await waitForReport({ reportFile, rhino: { hasEnded: () => true, startError: () => failure }, timeoutMs: 5000, fs, pollMs: 5 }), { notStarted: failure });

  const started = Date.now();
  assert.deepEqual(await waitForReport({ reportFile, rhino: running, timeoutMs: 80, fs, pollMs: 5 }), { timedOut: true });
  assert.ok(Date.now() - started >= 70, 'the whole time is waited');
});

test('a report written in the moment before Rhino ended is still read', async (t) => {
  const reportFile = path.join(tempDir(t), 'report.json');
  let asked = 0;
  // The first look finds nothing; then Rhino has ended, and the report is there.
  const rhino = {
    hasEnded: () => {
      asked += 1;
      fs.writeFileSync(reportFile, '{ "done": true }');
      return true;
    },
    startError: () => null,
  };

  assert.deepEqual(await waitForReport({ reportFile, rhino, timeoutMs: 5000, fs, pollMs: 5 }), { report: { done: true } });
  assert.equal(asked, 1);
});

test('a report that is not a JSON object is said to be unreadable', async (t) => {
  const reportFile = path.join(tempDir(t), 'report.json');

  fs.writeFileSync(reportFile, 'not json');
  assert.deepEqual(await waitForReport({ reportFile, rhino: running, timeoutMs: 5000, fs, pollMs: 5 }), { unreadable: 'it is not valid JSON' });
  fs.writeFileSync(reportFile, '[1, 2]');
  assert.deepEqual(await waitForReport({ reportFile, rhino: running, timeoutMs: 5000, fs, pollMs: 5 }), { unreadable: 'it does not hold a JSON object' });
});

test('the wait for Rhino to end has a limit', async () => {
  assert.equal(await waitForEnd({ hasEnded: () => true }, 1000, 5), true);
  assert.equal(await waitForEnd(running, 40, 5), false);

  let looks = 0;
  assert.equal(await waitForEnd({ hasEnded: () => (looks += 1) > 3 }, 1000, 5), true);
});

// ---- the questions ----------------------------------------------------------------------

test('the words of the questions are fixed', () => {
  assert.equal(CHOICE_LINE, 'Input: Y = Yes ; N = No (Cancel) ; I = Input file name here, excluding extension');
  assert.deepEqual([...NAME_LINES], ['Input the file name', 'IMPORTANT - exclude the "3dm" extension']);
  assert.equal(ATTEMPTS, 3);
});

test('an answer is read without regard to case', () => {
  for (const yes of ['y', 'Y', 'yes', 'YES', ' Yes ']) assert.equal(readChoice(yes), 'yes', yes);
  for (const no of ['n', 'N', 'no', 'No']) assert.equal(readChoice(no), 'no', no);
  for (const input of ['i', 'I', 'input', 'INPUT']) assert.equal(readChoice(input), 'input', input);
  for (const other of ['', 'maybe', 'yess', 'in', 'n o', null, undefined]) assert.equal(readChoice(other), null, String(other));
});

// A terminal that gives the answers in turn, and null once they are used up.
function terminalWith(answers) {
  const said = [];
  const left = [...answers];
  return { said, say: (line) => said.push(line), ask: async () => (left.length > 0 ? left.shift() : null) };
}

test('a choice is asked again after an answer that is none of the three', async () => {
  const terminal = terminalWith(['perhaps', 'I']);
  assert.equal(await askChoice('Replace it?', terminal), 'input');
  assert.deepEqual(terminal.said, ['Replace it?', CHOICE_LINE, '"perhaps" is not one of Y, N and I.', 'Replace it?', CHOICE_LINE]);

  const never = terminalWith(['a', 'b', 'c', 'y']);
  assert.equal(await askChoice('Replace it?', never), 'no');
  assert.equal(never.said.at(-1), 'No answer could be read after 3 tries.');

  const ended = terminalWith([]);
  assert.equal(await askChoice('Replace it?', ended), 'no');
  assert.deepEqual(ended.said, ['Replace it?', CHOICE_LINE, 'The input ended before an answer came.']);
});

test('a name is asked for until one can be used, three times at most', async () => {
  const judge = async (typed) => (typed.startsWith('bad') ? { ok: false, problem: `${typed} is no name` } : { ok: true, value: `${typed}.3dm` });

  const second = terminalWith(['bad one', '  plate  ']);
  assert.equal(await askName(judge, second), 'plate.3dm');
  assert.deepEqual(second.said, [...NAME_LINES, 'That name cannot be used: bad one is no name.', ...NAME_LINES]);

  const never = terminalWith(['bad 1', 'bad 2', 'bad 3', 'plate']);
  assert.equal(await askName(judge, never), null);
  assert.equal(never.said.at(-1), 'No name could be used after 3 tries.');

  const ended = terminalWith([]);
  assert.equal(await askName(judge, ended), null);
  assert.equal(ended.said.at(-1), 'The input ended before a name came.');
});

test('answers are lines of the input, none is lost, and the end of the input is null', async () => {
  const input = new PassThrough();
  const reader = lineReader(input);

  // Lines that are there before they are asked for wait their turn.
  input.write('y\r\nsteel bracket\n');
  assert.equal(await reader.ask(), 'y');
  assert.equal(await reader.ask(), 'steel bracket');

  // An answer that is asked for before it is typed is waited for.
  const later = reader.ask();
  input.write('n\n');
  assert.equal(await later, 'n');

  const atTheEnd = reader.ask();
  input.end();
  assert.equal(await atTheEnd, null);
  assert.equal(await reader.ask(), null);
  reader.close();
});

test('a person is at the terminal only when input and messages are both a terminal', () => {
  assert.equal(personAtTerminal({ isTTY: true }, { isTTY: true }), true);
  assert.equal(personAtTerminal({ isTTY: true }, { isTTY: false }), false);
  assert.equal(personAtTerminal({ isTTY: false }, { isTTY: true }), false);
  assert.equal(personAtTerminal({}, {}), false);
});

// ---- the command line ---------------------------------------------------------------------

test('--run and -r take the list file, and --close is a switch', () => {
  assert.equal(parseCommandLine(['--run', ' bracket.md ']).run, 'bracket.md');
  assert.equal(parseCommandLine(['-r', 'lists/bracket.md', '--close']).run, 'lists/bracket.md');
  assert.equal(parseCommandLine(['--run=bracket.md']).close, false);
  assert.equal(parseCommandLine(['-r', 'bracket.md', '--close']).close, true);

  const none = parseCommandLine(['plate.png']);
  assert.equal(none.run, undefined);
  assert.equal(none.close, false);
});

test('--run without its value is a wrong call with the usage line', () => {
  for (const [argv, message] of [
    [['--run'], '--run needs a list file.\nUsage: listModeling --run <list-file> [--close]'],
    [['-r'], '--run needs a list file.\nUsage: listModeling --run <list-file> [--close]'],
    [['--run', '--close'], '--run needs a list file, and the next word is another option.\nUsage: listModeling --run <list-file> [--close]'],
    [['-r', '--dry-run'], '--run needs a list file, and the next word is another option.\nUsage: listModeling --run <list-file> [--close]'],
  ]) {
    assert.throws(
      () => parseCommandLine(argv),
      (error) => error instanceof ToolError && error.exitCode === 2 && error.message === message,
      argv.join(' '),
    );
  }
  // Another option without its value keeps the message it always had.
  assert.throws(() => parseCommandLine(['--model']), (error) => /argument missing\.\nRun listModeling --help/.test(error.message));
});

test('the help names --run and --close, the second usage line and the time Rhino gets', () => {
  const text = helpText('1.2.3');
  assert.match(text, /^Usage: listModeling \[options\] \[image \.\.\.\]\n {7}listModeling --new <folder-name> \[options\]\n {7}listModeling --run <list-file> \[--close\]\n/m);
  assert.match(text, /^ {2}-r, --run <list-file> {4}build the list in Rhino and save the model beside the list$/m);
  assert.match(text, /^ {6}--close {14}with --run: close Rhino when the model is saved; with$/m);
  assert.match(text, /with --run, how long Rhino may take \(default 300\)/);
  assert.match(text, /^ {2}listModeling --run bracket\.md /m);
  assert.match(text, /Exit codes: 0 done \(a list was produced, a folder or a report was made, a model was\nsaved, or every entry of a report was resolved\), 1 the run failed or was cancelled, or\nan entry of a report was not resolved, 2 the call was wrong or the report has a\nproblem, 3 the list has errors/);
});
