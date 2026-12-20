// script: true: the script a resolve run writes to rebuild each part from its list.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { SCRIPT_MARKER } from '../src/resolveArchive.mjs';
import { scriptCommand, scriptFile, scriptLines, scriptText } from '../src/resolveScript.mjs';
import { findProgram } from '../src/spawn.mjs';
import { tempDir } from './helpers.mjs';

const LINES = [
  { list: 'lists\\sleeve.md', model: 'parts\\sleeve.3dm' },
  { list: 'lists\\shell 50%.md', model: 'parts\\shell.3dm' },
  { list: 'lists\\assembly.md', model: 'enclosure.3dm' },
];

test('the batch file: its marker, a copy before each part, a stop at the first list that does not build, and the last model shown', () => {
  const text = scriptText({ kind: 'cmd', name: 'rebuild.bat', lines: LINES, command: 'listModeling', written: '2026-01-15 09:30', report: 'assembly-report.md' });
  assert.equal(
    text,
    [
      '@echo off',
      `REM rebuild - ${SCRIPT_MARKER} on 2026-01-15 09:30 from assembly-report.md`,
      'REM Rebuilds each part from its list. A copy of each part goes into .backup beside it first.',
      'SETLOCAL',
      'cd /d "%~dp0"',
      'set "_listAssemblyReport=lists\\sleeve.md"',
      'call listModeling --run "lists\\sleeve.md" --into "parts\\sleeve.3dm" --close',
      'if %ERRORLEVEL% NEQ 0 goto :_failedAssemblyReport',
      'set "_listAssemblyReport=lists\\shell 50%%.md"',
      'call listModeling --run "lists\\shell 50%%.md" --into "parts\\shell.3dm" --close',
      'if %ERRORLEVEL% NEQ 0 goto :_failedAssemblyReport',
      'set "_listAssemblyReport=lists\\assembly.md"',
      'call listModeling --run "lists\\assembly.md" --into "enclosure.3dm"',
      'if %ERRORLEVEL% NEQ 0 goto :_failedAssemblyReport',
      'ENDLOCAL',
      'goto :eof',
      '',
      ':_failedAssemblyReport',
      'echo The list %_listAssemblyReport% did not build. The parts built before it keep their copies in .backup beside them.',
      'ENDLOCAL',
      'exit /b 1',
      '',
    ].join('\r\n'),
  );
  // Node with the tool's entry is started without call.
  assert.match(scriptText({ kind: 'cmd', name: 'a.cmd', lines: LINES.slice(0, 1), command: 'node "C:\\Tools\\listModeling.mjs"', written: 'w', report: 'r.md' }), /\r\nnode "C:\\Tools\\listModeling\.mjs" --run "lists\\sleeve\.md" --into "parts\\sleeve\.3dm"\r\n/);
});

test('the batch file keeps the batch rules: keywords in capitals, every other command in lower case, every variable with an underscore, no echo that can print "ECHO is off."', () => {
  const text = scriptText({ kind: 'cmd', name: 'rebuild.bat', lines: LINES, command: 'listModeling', written: 'w', report: 'r.md' });
  const lines = text.split('\r\n').filter((line) => line !== '');
  for (const line of lines) {
    // A keyword inside the text of a comment or an echo is a plain word.
    if (line.startsWith('REM ') || line.startsWith(':') || /^echo /.test(line)) continue;
    const words = line.replace(/"[^"]*"/g, '""').split(/\s+/);
    for (const keyword of ['not', 'exist', 'defined', 'for', 'do', 'setlocal', 'endlocal', 'equ', 'neq', 'lss', 'leq', 'gtr', 'geq']) {
      for (const word of words) if (word.toLowerCase() === keyword) assert.equal(word, keyword.toUpperCase(), line);
    }
    const first = words[0].replace(/^@/, '');
    if (!['SETLOCAL', 'ENDLOCAL'].includes(first)) assert.equal(first, first.toLowerCase(), line);
  }
  for (const name of text.matchAll(/set "([^=]+)=/g)) assert.ok(name[1].startsWith('_'), name[1]);
  for (const line of lines.filter((one) => /^echo\b/i.test(one) && one !== '@echo off')) assert.match(line, /^echo [A-Z][a-z]/, line);
});

test('the shell script: its marker, quoting for sh, and a stop at the first list that does not build', () => {
  const text = scriptText({
    kind: 'sh',
    name: 'rebuild.sh',
    lines: [{ list: 'lists/sleeve $1.md', model: 'parts/sleeve.3dm' }, { list: 'lists/assembly.md', model: 'enclosure.3dm' }],
    command: 'listModeling',
    written: '2026-01-15 09:30',
    report: 'assembly-report.md',
  });
  assert.equal(
    text,
    [
      '#!/bin/sh',
      `# rebuild - ${SCRIPT_MARKER} on 2026-01-15 09:30 from assembly-report.md`,
      '# Rebuilds each part from its list. A copy of each part goes into .backup beside it first.',
      'cd "$(dirname "$0")" || exit 1',
      'failed() {',
      '  echo "The list $1 did not build. The parts built before it keep their copies in .backup beside them." >&2',
      '  exit 1',
      '}',
      'listModeling --run "lists/sleeve \\$1.md" --into "parts/sleeve.3dm" --close || failed "lists/sleeve \\$1.md"',
      'listModeling --run "lists/assembly.md" --into "enclosure.3dm" || failed "lists/assembly.md"',
      '',
    ].join('\n'),
  );
});

test('the lines: the parts to size in the order of the loop, then the others by name, the assembly last, from the script\'s folder in its own separators', () => {
  const lists = [
    { list: '/projects/acme/lists/assembly.md', model: '/projects/acme/enclosure.3dm' },
    { list: '/projects/acme/lists/knob.md', model: '/projects/acme/parts/knob.3dm' },
    { list: '/projects/acme/lists/tray.md', model: '/projects/acme/parts/tray.3dm' },
    { list: '/projects/acme/lists/base.md', model: '/projects/acme/parts/base.3dm' },
    { list: '/projects/acme/lists/sleeve.md', model: '/projects/acme/parts/sleeve.3dm' },
  ];
  const order = { sized: ['/projects/acme/parts/sleeve.3dm', '/projects/acme/parts/tray.3dm'], assembly: '/projects/acme/enclosure.3dm' };
  assert.deepEqual(scriptLines(lists, order, { folder: '/projects/acme', kind: 'sh', platform: 'linux' }), [
    { list: 'lists/sleeve.md', model: 'parts/sleeve.3dm' },
    { list: 'lists/tray.md', model: 'parts/tray.3dm' },
    { list: 'lists/base.md', model: 'parts/base.3dm' },
    { list: 'lists/knob.md', model: 'parts/knob.3dm' },
    { list: 'lists/assembly.md', model: 'enclosure.3dm' },
  ]);
  const windows = lists.map((one) => ({ list: `C:${one.list.replace(/\//g, '\\')}`, model: `C:${one.model.replace(/\//g, '\\')}` }));
  const winOrder = { sized: order.sized.map((one) => `C:${one.replace(/\//g, '\\')}`), assembly: 'C:\\PROJECTS\\ACME\\ENCLOSURE.3dm' };
  assert.deepEqual(scriptLines(windows, winOrder, { folder: 'C:\\Projects\\acme', kind: 'cmd', platform: 'win32' }).map((one) => one.model), [
    'parts\\sleeve.3dm', 'parts\\tray.3dm', 'parts\\base.3dm', 'parts\\knob.3dm', 'enclosure.3dm',
  ]);
  // A shell script written on Windows takes forward slashes.
  assert.equal(scriptLines(windows.slice(1, 2), winOrder, { folder: 'C:\\Projects\\acme', kind: 'sh', platform: 'win32' })[0].list, 'lists/knob.md');
});

test('a script this tool wrote is replaced; a file of that name a person wrote keeps it, and the script takes the next free -1; the command is found or Node starts the tool', (t) => {
  const folder = tempDir(t);
  const file = path.join(folder, 'rebuild.bat');
  assert.deepEqual(scriptFile(file, { fs, platform: process.platform }), { file, moved: false });
  fs.writeFileSync(file, `@echo off\nREM rebuild - ${SCRIPT_MARKER} on w from r.md\n`);
  assert.deepEqual(scriptFile(file, { fs, platform: process.platform }), { file, moved: false });
  fs.writeFileSync(file, '@echo off\necho my own\n');
  fs.writeFileSync(path.join(folder, 'rebuild-1.bat'), 'mine too');
  assert.deepEqual(scriptFile(file, { fs, platform: process.platform }), { file: path.join(folder, 'rebuild-2.bat'), moved: true });

  assert.deepEqual(scriptCommand({ findProgram: () => 'C:\\npm\\listModeling.cmd', toolDir: 'C:\\Tools\\lm', platform: 'win32' }), { words: 'listModeling', found: true });
  assert.deepEqual(scriptCommand({ findProgram: () => null, toolDir: '/opt/lm', platform: 'linux' }), { words: 'node "/opt/lm/bin/listModeling.mjs"', found: false });
});

// Runs a script for real with a stand-in for listModeling that writes each call into a log and
// fails on a list whose name holds "bad".
function standIn(folder, kind) {
  const log = path.join(folder, 'calls.log');
  if (kind === 'cmd') {
    const file = path.join(folder, 'stand-in.cmd');
    fs.writeFileSync(file, ['@echo off', `>> "${log}" echo(%*`, 'echo %* | findstr /c:"bad" >nul', 'if %ERRORLEVEL% EQU 0 exit /b 1', 'exit /b 0', ''].join('\r\n'));
    return { command: `"${file}"`, log };
  }
  const file = path.join(folder, 'stand-in.sh');
  fs.writeFileSync(file, ['#!/bin/sh', `echo "$*" >> "${log.replace(/\\/g, '/')}"`, 'case "$*" in *bad*) exit 1 ;; esac', 'exit 0', ''].join('\n'));
  return { command: `sh "${file.replace(/\\/g, '/')}"`, log };
}

const CMD = process.platform === 'win32' ? findProgram('cmd', { env: process.env, platform: process.platform }) : null;
const SH = findProgram('sh', { env: process.env, platform: process.platform });

test('the batch file runs in cmd: each line in order, and it stops at the first list that does not build', { skip: CMD ? false : 'cmd runs on Windows only' }, (t) => {
  const folder = tempDir(t);
  const { command, log } = standIn(folder, 'cmd');
  const lines = [{ list: 'lists\\a.md', model: 'a.3dm' }, { list: 'lists\\bad.md', model: 'b.3dm' }, { list: 'lists\\c.md', model: 'c.3dm' }];
  const file = path.join(folder, 'rebuild.bat');
  fs.writeFileSync(file, scriptText({ kind: 'cmd', name: 'rebuild.bat', lines, command, written: 'w', report: 'r.md' }));
  const ran = spawnSync(CMD, ['/d', '/c', file], { encoding: 'utf8' });
  assert.equal(ran.status, 1, ran.stdout + ran.stderr);
  assert.match(ran.stdout, /The list lists\\bad\.md did not build\./);
  assert.deepEqual(fs.readFileSync(log, 'utf8').trim().split(/\r?\n/), ['--run "lists\\a.md" --into "a.3dm" --close', '--run "lists\\bad.md" --into "b.3dm" --close']);
});

test('the shell script runs in sh: each line in order, and it stops at the first list that does not build', { skip: SH ? false : 'sh was not found' }, (t) => {
  const folder = tempDir(t);
  const { command, log } = standIn(folder, 'sh');
  const lines = [{ list: 'lists/a.md', model: 'a.3dm' }, { list: 'lists/bad.md', model: 'b.3dm' }, { list: 'lists/c.md', model: 'c.3dm' }];
  const file = path.join(folder, 'rebuild.sh');
  fs.writeFileSync(file, scriptText({ kind: 'sh', name: 'rebuild.sh', lines, command, written: 'w', report: 'r.md' }));
  const ran = spawnSync(SH, [file.replace(/\\/g, '/')], { encoding: 'utf8' });
  assert.equal(ran.status, 1, ran.stdout + ran.stderr);
  assert.match(ran.stderr, /The list lists\/bad\.md did not build\./);
  assert.deepEqual(fs.readFileSync(log, 'utf8').trim().split(/\r?\n/), ['--run lists/a.md --into a.3dm --close', '--run lists/bad.md --into b.3dm --close']);
});
