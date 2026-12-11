import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { commandFor, findProgram, runProgramSync, startProgram } from '../src/spawn.mjs';
import { tempDir } from './helpers.mjs';

// A machine whose only files are the ones listed.
function machine(platform, env, files) {
  const known = new Set(files.map((file) => (platform === 'win32' ? file.toLowerCase() : file)));
  return {
    platform,
    env,
    isRunnable: (file) => known.has(platform === 'win32' ? file.toLowerCase() : file),
  };
}

const WINDOWS_PATH = 'C:\\Tools\\first;C:\\Tools\\second';

test('Windows: a name is tried with the extensions of PATHEXT in each folder of PATH', () => {
  const found = findProgram(
    'claude',
    machine('win32', { PATH: WINDOWS_PATH, PATHEXT: '.COM;.EXE;.BAT;.CMD' }, ['C:\\Tools\\second\\claude.exe']),
  );
  assert.equal(found, 'C:\\Tools\\second\\claude.exe');
});

test('Windows: inside one folder the order of PATHEXT decides', () => {
  const files = ['C:\\Tools\\first\\copilot.cmd', 'C:\\Tools\\first\\copilot.exe'];
  assert.equal(
    findProgram('copilot', machine('win32', { PATH: WINDOWS_PATH, PATHEXT: '.EXE;.CMD' }, files)),
    'C:\\Tools\\first\\copilot.exe',
  );
  assert.equal(
    findProgram('copilot', machine('win32', { PATH: WINDOWS_PATH, PATHEXT: '.CMD;.EXE' }, files)),
    'C:\\Tools\\first\\copilot.cmd',
  );
});

test('Windows: an earlier folder wins over a better extension in a later one', () => {
  const files = ['C:\\Tools\\first\\copilot.cmd', 'C:\\Tools\\second\\copilot.exe'];
  assert.equal(
    findProgram('copilot', machine('win32', { PATH: WINDOWS_PATH, PATHEXT: '.COM;.EXE;.BAT;.CMD' }, files)),
    'C:\\Tools\\first\\copilot.cmd',
  );
});

test('Windows: a file of that name without an extension is never picked', () => {
  const env = { PATH: WINDOWS_PATH, PATHEXT: '.COM;.EXE;.BAT;.CMD' };
  assert.equal(findProgram('copilot', machine('win32', env, ['C:\\Tools\\first\\copilot'])), null);
  assert.equal(
    findProgram('copilot', machine('win32', env, ['C:\\Tools\\first\\copilot', 'C:\\Tools\\first\\copilot.cmd'])),
    'C:\\Tools\\first\\copilot.cmd',
  );
});

test('Windows: a name that already ends in a PATHEXT extension is looked for as it is', () => {
  const env = { PATH: WINDOWS_PATH, PATHEXT: '.COM;.EXE;.BAT;.CMD' };
  assert.equal(
    findProgram('claude.EXE', machine('win32', env, ['C:\\Tools\\second\\claude.exe'])),
    'C:\\Tools\\second\\claude.EXE',
  );
  // ".5" is not a program extension, so the usual ones are still added.
  assert.equal(
    findProgram('tool-1.5', machine('win32', env, ['C:\\Tools\\first\\tool-1.5.exe'])),
    'C:\\Tools\\first\\tool-1.5.exe',
  );
});

test('Windows: PATH and PATHEXT are found whatever the case of their names, and PATHEXT has a default', () => {
  const files = ['C:\\Tools\\first\\claude.exe'];
  assert.equal(findProgram('claude', machine('win32', { Path: WINDOWS_PATH, PathExt: '.EXE' }, files)), 'C:\\Tools\\first\\claude.exe');
  assert.equal(findProgram('claude', machine('win32', { Path: WINDOWS_PATH }, files)), 'C:\\Tools\\first\\claude.exe');
});

test('Windows: quotes around a PATH entry and empty entries are dealt with', () => {
  const env = { PATH: ';"C:\\Program Files\\Tools";;C:\\Tools\\first;', PATHEXT: '.EXE' };
  assert.equal(
    findProgram('claude', machine('win32', env, ['C:\\Program Files\\Tools\\claude.exe'])),
    'C:\\Program Files\\Tools\\claude.exe',
  );
});

test('elsewhere the name is looked for as it is in each folder of PATH', () => {
  const env = { PATH: '/usr/local/bin:/usr/bin', PATHEXT: '.EXE' };
  assert.equal(findProgram('claude', machine('linux', env, ['/usr/bin/claude'])), '/usr/bin/claude');
  assert.equal(
    findProgram('claude', machine('linux', env, ['/usr/bin/claude', '/usr/local/bin/claude'])),
    '/usr/local/bin/claude',
  );
  assert.equal(findProgram('claude', machine('linux', env, ['/usr/bin/claude.exe'])), null);
});

test('elsewhere the names of the variables keep their case', () => {
  assert.equal(findProgram('claude', machine('linux', { Path: '/usr/bin' }, ['/usr/bin/claude'])), null);
});

test('a program that is nowhere on PATH is not found, and neither is one in the current folder', () => {
  assert.equal(findProgram('codex', machine('win32', { PATH: WINDOWS_PATH }, ['codex.exe', '.\\codex.exe'])), null);
  assert.equal(findProgram('codex', machine('linux', { PATH: '/usr/bin' }, ['codex', './codex'])), null);
  assert.equal(findProgram('codex', machine('linux', {}, ['/usr/bin/codex'])), null);
});

test('a name with a folder in it is checked where it says, not on PATH', () => {
  const windows = machine('win32', { PATH: WINDOWS_PATH }, ['D:\\Apps\\fake-ai.cmd', 'C:\\Tools\\first\\fake-ai.exe']);
  assert.equal(findProgram('D:\\Apps\\fake-ai', windows), 'D:\\Apps\\fake-ai.cmd');
  assert.equal(findProgram('D:/Apps/fake-ai.cmd', windows), 'D:\\Apps\\fake-ai.cmd');
  assert.equal(findProgram('D:\\Elsewhere\\fake-ai', windows), null);

  const linux = machine('linux', { PATH: '/usr/bin' }, ['/opt/fake-ai', '/usr/bin/fake-ai']);
  assert.equal(findProgram('/opt/fake-ai', linux), '/opt/fake-ai');
  assert.equal(findProgram('/srv/fake-ai', linux), null);
});

test('on this machine a real file in a PATH folder is found, and a folder of that name is not', (t) => {
  const first = tempDir(t);
  const second = tempDir(t);
  const windows = process.platform === 'win32';
  const fileName = windows ? 'demo-tool.cmd' : 'demo-tool';

  // The first folder holds a folder of the program's name, the second the program itself.
  fs.mkdirSync(path.join(first, fileName));
  const program = path.join(second, fileName);
  fs.writeFileSync(program, windows ? '@echo off\r\n' : '#!/bin/sh\n');
  if (!windows) fs.chmodSync(program, 0o755);

  const env = { PATH: [first, second].join(path.delimiter) };
  assert.equal(findProgram('demo-tool', { env, platform: process.platform }), program);
  assert.equal(findProgram('demo-tool-that-is-not-there', { env, platform: process.platform }), null);
});

// ---- running a short program ----------------------------------------------------

const NODE = process.execPath;

test('a program that ends with exit code 0 worked', () => {
  assert.deepEqual(runProgramSync(NODE, ['-e', 'process.exit(0)']), { ok: true, message: '' });
});

test('a program that fails gives the first line it wrote to standard error', () => {
  const script = "console.error(''); console.error('  the drawing is broken  '); console.error('and more'); process.exit(3)";
  assert.deepEqual(runProgramSync(NODE, ['-e', script]), { ok: false, message: 'the drawing is broken' });
});

test('a program that fails without a word gives its exit code', () => {
  assert.deepEqual(runProgramSync(NODE, ['-e', 'process.exit(4)']), { ok: false, message: 'it ended with exit code 4' });
});

test('a long line of a failing program is cut short', () => {
  const result = runProgramSync(NODE, ['-e', "console.error('x'.repeat(500)); process.exit(1)"]);
  assert.equal(result.ok, false);
  assert.equal(result.message, `${'x'.repeat(200)}...`);
});

test('a program that is not there did not work', (t) => {
  const result = runProgramSync(path.join(tempDir(t), 'not-a-program'), []);
  assert.equal(result.ok, false);
  assert.notEqual(result.message, '');
});

test('a program is started in the folder it is given', (t) => {
  const folder = tempDir(t);
  const script = "require('node:fs').writeFileSync('made-here.txt', 'x')";
  assert.equal(runProgramSync(NODE, ['-e', script], { cwd: folder }).ok, true);
  assert.equal(fs.existsSync(path.join(folder, 'made-here.txt')), true);
});

test('a program that takes too long is stopped', () => {
  const result = runProgramSync(NODE, ['-e', 'setTimeout(() => {}, 30000)'], { timeoutMs: 300 });
  assert.deepEqual(result, { ok: false, message: 'it did not finish in 0.3 seconds' });
});

// ---- how a program is started -----------------------------------------------------

test('a script is started with Node', () => {
  for (const script of ['/opt/tools/fake-ai.mjs', '/opt/tools/fake-ai.js', '/opt/tools/fake-ai.cjs', '/opt/tools/FAKE.MJS']) {
    assert.deepEqual(commandFor(script, ['-p', 'two words'], { platform: 'linux', env: {}, nodePath: '/usr/bin/node' }), {
      file: '/usr/bin/node',
      args: [script, '-p', 'two words'],
      verbatim: false,
    });
  }
});

test('a program is started as it is', () => {
  assert.deepEqual(commandFor('/usr/bin/claude', ['-p'], { platform: 'linux', env: {} }), { file: '/usr/bin/claude', args: ['-p'], verbatim: false });
  assert.deepEqual(commandFor('C:\\Tools\\claude.exe', ['-p'], { platform: 'win32', env: {} }), { file: 'C:\\Tools\\claude.exe', args: ['-p'], verbatim: false });
  // Elsewhere than on Windows a .cmd file is a file like any other.
  assert.equal(commandFor('/opt/tools/copilot.cmd', [], { platform: 'linux', env: {} }).file, '/opt/tools/copilot.cmd');
});

test('Windows: a .cmd or .bat file goes through cmd.exe with every part in quotes', () => {
  const env = { ComSpec: 'C:\\Windows\\System32\\cmd.exe' };
  assert.deepEqual(
    commandFor('C:\\Program Files\\npm & co\\copilot.cmd', ['-p', 'Follow the instructions.', '--model', 'gpt-5', '--attachment', 'input-1.png'], { platform: 'win32', env }),
    {
      file: 'C:\\Windows\\System32\\cmd.exe',
      args: ['/d', '/s', '/c', '""C:\\Program Files\\npm & co\\copilot.cmd" "-p" "Follow the instructions." "--model" "gpt-5" "--attachment" "input-1.png""'],
      verbatim: true,
    },
  );
  assert.equal(commandFor('C:\\Tools\\run.BAT', [], { platform: 'win32', env: {} }).file, 'cmd.exe');
  assert.equal(commandFor('C:\\Tools\\run.bat', [], { platform: 'win32', env: { comspec: 'D:\\cmd.exe' } }).file, 'D:\\cmd.exe');
});

test('Windows: a backslash at the end of a part for a batch file is doubled, so it does not take the quote', () => {
  const { args } = commandFor('C:\\Tools\\tool.cmd', ['--add-dir', 'C:\\Temp\\staging\\'], { platform: 'win32', env: {} });
  assert.equal(args[3], '""C:\\Tools\\tool.cmd" "--add-dir" "C:\\Temp\\staging\\\\""');
});

test('Windows: a batch file cannot be given a quote, a percent sign or a line break', () => {
  for (const bad of ['say "hello"', '100%', 'two\nlines']) {
    assert.throws(
      () => commandFor('C:\\Tools\\tool.cmd', ['-p', bad], { platform: 'win32', env: {} }),
      (error) => error.exitCode === 1 && error.message.startsWith('tool.cmd is a batch file, and a batch file cannot be given an argument that holds a quote, a percent sign or a line break: '),
    );
  }
  // A program that is no batch file takes them.
  assert.deepEqual(commandFor('C:\\Tools\\tool.exe', ['say "hello"', '100%'], { platform: 'win32', env: {} }).args, ['say "hello"', '100%']);
});

// ---- starting a program that is fed a prompt ------------------------------------------

const ECHO = [
  "let text = '';",
  "process.stdin.setEncoding('utf8');",
  "process.stdin.on('data', (chunk) => { text += chunk; });",
  "process.stdin.on('end', () => {",
  "  process.stdout.write(JSON.stringify({ length: text.length, start: text.slice(0, 12), end: text.slice(-12), args: process.argv.slice(1), cwd: process.cwd(), marker: process.env.MARKER }));",
  "  process.stderr.write('a word on standard error');",
  "  process.exit(Number(process.env.EXIT_WITH ?? 0));",
  '});',
].join('\n');

test('a started program gets its arguments, its folder, its environment and all of standard input', async (t) => {
  const folder = tempDir(t);
  const input = `<guide>start ${'x'.repeat(300000)} the very end`;
  const result = await startProgram({
    program: NODE,
    args: ['-e', ECHO, 'two words', 'a & b'],
    input,
    cwd: folder,
    env: { ...process.env, MARKER: 'set by the test' },
  });

  assert.equal(result.status, 0);
  assert.equal(result.timedOut, false);
  assert.equal(result.interrupted, false);
  assert.equal(result.error, undefined);
  assert.equal(result.stderr, 'a word on standard error');
  assert.ok(result.durationMs >= 0);
  const seen = JSON.parse(result.stdout);
  assert.equal(seen.length, input.length);
  assert.equal(seen.start, '<guide>start');
  assert.equal(seen.end, 'the very end');
  assert.deepEqual(seen.args, ['two words', 'a & b']);
  assert.equal(fs.realpathSync(seen.cwd), fs.realpathSync(folder));
  assert.equal(seen.marker, 'set by the test');
});

test('the exit code of a started program is passed on', async () => {
  const result = await startProgram({ program: NODE, args: ['-e', ECHO], input: 'x', env: { ...process.env, EXIT_WITH: '7' } });
  assert.equal(result.status, 7);
  assert.equal(JSON.parse(result.stdout).length, 1);
});

test('a program that ends without reading its input is no problem', async () => {
  const result = await startProgram({ program: NODE, args: ['-e', "process.stdout.write('done'); process.exit(0);"], input: 'y'.repeat(2000000), env: process.env });
  assert.equal(result.status, 0);
  assert.equal(result.stdout, 'done');
});

test('a program that cannot be started gives the error and no exit code', async (t) => {
  const result = await startProgram({ program: path.join(tempDir(t), 'not-a-program'), args: [], input: '', env: process.env });
  assert.equal(result.status, null);
  assert.ok(result.error instanceof Error);
  assert.equal(result.timedOut, false);
});

test('an argument a batch file cannot take is reported as the error of the start', { skip: process.platform !== 'win32' && 'only Windows starts .cmd files' }, async () => {
  const result = await startProgram({ program: 'C:\\Tools\\tool.cmd', args: ['say "hello"'], input: '', env: process.env });
  assert.equal(result.status, null);
  assert.match(result.error.message, /^tool\.cmd is a batch file/);
});

test('when the time is up, the program and what it started are stopped', async (t) => {
  const folder = tempDir(t);
  const pidFile = path.join(folder, 'pids.json');
  // A program that starts another one, writes down both process ids and then waits.
  const script = [
    "const { spawn } = require('node:child_process');",
    "const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' });",
    `require('node:fs').writeFileSync(${JSON.stringify(pidFile)}, JSON.stringify([process.pid, child.pid]));`,
    'setTimeout(() => {}, 60000);',
  ].join('\n');

  const started = Date.now();
  const result = await startProgram({ program: NODE, args: ['-e', script], input: '', env: process.env, timeoutMs: 1500 });
  assert.equal(result.timedOut, true);
  assert.ok(Date.now() - started < 15000);

  const pids = JSON.parse(fs.readFileSync(pidFile, 'utf8'));
  assert.equal(pids.length, 2);
  // Give the system a moment to take the processes away.
  await new Promise((resolve) => setTimeout(resolve, 500));
  for (const pid of pids) assert.throws(() => process.kill(pid, 0), `the process ${pid} is still running`);
});

test('without a timeout a program may take its time', async () => {
  const result = await startProgram({ program: NODE, args: ['-e', "setTimeout(() => process.stdout.write('late'), 300)"], input: '', env: process.env });
  assert.equal(result.timedOut, false);
  assert.equal(result.stdout, 'late');
});
