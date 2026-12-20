// script: true. A resolve run writes a script that rebuilds each part from its list with
// `listModeling --run <list> --into <part>`: the printed parts first, in the order of the size
// loop, then any other part, the assembly last. Each line copies its part into a dated .backup
// folder beside it before the part is replaced (see runInto in runList.mjs).
//
// A batch file for cmd (.bat, .cmd) or a shell script for sh (.sh, or no ending). Its first
// lines say that this tool wrote it, and when, from which report: a later run replaces such a
// script, and a reset moves it into .archive; a file of that name without them is a person's
// and is left alone. The script stops at the first list that does not build.

import path from 'node:path';

import { SCRIPT_MARKER, hasMarker } from './resolveArchive.mjs';

/**
 * The command a script starts listModeling with: its name, when it is found on PATH (npm link
 * puts listModeling.cmd there on Windows and listModeling elsewhere), or Node with the full
 * path of the tool's entry.
 *
 * @param {{ findProgram?: (name: string) => string | null, toolDir: string, platform: string }} machine
 * @returns {{ words: string, found: boolean }}
 */
export function scriptCommand({ findProgram, toolDir, platform }) {
  if (findProgram?.('listModeling')) return { words: 'listModeling', found: true };
  const paths = platform === 'win32' ? path.win32 : path.posix;
  return { words: `node "${paths.join(toolDir, 'bin', 'listModeling.mjs')}"`, found: false };
}

/**
 * Where the script goes: its name, or, when a file of that name is there that this tool did
 * not write, the next free -1, -2 and so on beside it.
 *
 * @param {string} wanted the full path the report asks for
 * @param {{ fs: object, platform: string }} machine
 * @returns {{ file: string, moved: boolean }} `moved` is true when the name was taken
 */
export function scriptFile(wanted, { fs, platform }) {
  const paths = platform === 'win32' ? path.win32 : path.posix;
  const there = (file) => {
    try {
      fs.statSync(file);
      return true;
    } catch {
      return false;
    }
  };
  if (!there(wanted) || hasMarker(wanted, fs)) return { file: wanted, moved: false };
  const ending = paths.extname(wanted);
  const stem = wanted.slice(0, wanted.length - ending.length);
  let file = `${stem}-1${ending}`;
  for (let count = 2; there(file) && !hasMarker(file, fs); count += 1) file = `${stem}-${count}${ending}`;
  return { file, moved: true };
}

/**
 * The text of the script.
 *
 * @param {object} script
 * @param {'cmd' | 'sh'} script.kind
 * @param {string} script.name the file name of the script, for its first line
 * @param {Array<{ list: string, model: string }>} script.lines each list and the model it
 *   rebuilds, as paths from the script's folder in the words of its kind, in order
 * @param {string} script.command the result of `scriptCommand`
 * @param {string} script.written when the run wrote it, "yyyy-mm-dd hh:mm"
 * @param {string} script.report the file name of the report
 * @returns {string} with CRLF line ends for cmd and LF for sh
 */
export function scriptText({ kind, name, lines, command, written, report }) {
  const stem = name.replace(/\.[^.]*$/, '');
  return kind === 'cmd' ? batchText({ stem, lines, command, written, report }) : shellText({ stem, lines, command, written, report });
}

function batchText({ stem, lines, command, written, report }) {
  // A % in a batch file is doubled to stand for itself.
  const literal = (text) => text.replace(/%/g, '%%');
  const call = command.startsWith('node ') ? command : `call ${command}`;
  const out = [
    '@echo off',
    `REM ${stem} - ${SCRIPT_MARKER} on ${written} from ${literal(report)}`,
    'REM Rebuilds each part from its list. A copy of each part goes into .backup beside it first.',
    'SETLOCAL',
    'cd /d "%~dp0"',
  ];
  lines.forEach((line, index) => {
    const last = index === lines.length - 1;
    out.push(
      `set "_listAssemblyReport=${literal(line.list)}"`,
      `${call} --run "${literal(line.list)}" --into "${literal(line.model)}"${last ? '' : ' --close'}`,
      'if %ERRORLEVEL% NEQ 0 goto :_failedAssemblyReport',
    );
  });
  out.push(
    'ENDLOCAL',
    'goto :eof',
    '',
    ':_failedAssemblyReport',
    'echo The list %_listAssemblyReport% did not build. The parts built before it keep their copies in .backup beside them.',
    'ENDLOCAL',
    'exit /b 1',
  );
  return `${out.join('\r\n')}\r\n`;
}

function shellText({ stem, lines, command, written, report }) {
  // Each path in double quotes, with the characters sh reads inside them escaped.
  const quoted = (text) => `"${text.replace(/(["$`\\])/g, '\\$1')}"`;
  const out = [
    '#!/bin/sh',
    `# ${stem} - ${SCRIPT_MARKER} on ${written} from ${report}`,
    '# Rebuilds each part from its list. A copy of each part goes into .backup beside it first.',
    'cd "$(dirname "$0")" || exit 1',
    'failed() {',
    '  echo "The list $1 did not build. The parts built before it keep their copies in .backup beside them." >&2',
    '  exit 1',
    '}',
  ];
  lines.forEach((line, index) => {
    const last = index === lines.length - 1;
    out.push(`${command} --run ${quoted(line.list)} --into ${quoted(line.model)}${last ? '' : ' --close'} || failed ${quoted(line.list)}`);
  });
  return `${out.join('\n')}\n`;
}

/**
 * The lines of a script, in order: the lists of the parts to size in the order of the size
 * loop, then those of any other part by its name, the assembly's last. Each path is written
 * from the script's folder, with the separators of the script's kind.
 *
 * @param {Array<{ list: string, model: string }>} lists full paths: each list and its model
 * @param {object} order
 * @param {string[]} [order.sized] the models of the size loop, in its order
 * @param {string | null} [order.assembly] the assembly's model
 * @param {object} machine
 * @param {string} machine.folder the script's folder
 * @param {'cmd' | 'sh'} machine.kind
 * @param {string} machine.platform
 * @returns {Array<{ list: string, model: string }>}
 */
export function scriptLines(lists, { sized = [], assembly = null }, { folder, kind, platform }) {
  const paths = platform === 'win32' ? path.win32 : path.posix;
  const key = (file) => (platform === 'linux' ? paths.resolve(file) : paths.resolve(file).toLowerCase());
  const rank = (one) => {
    if (assembly && key(one.model) === key(assembly)) return [2, 0, ''];
    const at = sized.findIndex((file) => key(file) === key(one.model));
    return at === -1 ? [1, 0, paths.basename(one.model).toLowerCase()] : [0, at, ''];
  };
  const ordered = [...lists].sort((first, second) => {
    const [a, b] = [rank(first), rank(second)];
    return a[0] - b[0] || a[1] - b[1] || a[2].localeCompare(b[2]);
  });
  const written = (file) => {
    const relative = paths.relative(folder, file);
    const shown = relative === '' || paths.isAbsolute(relative) ? file : relative;
    return kind === 'cmd' ? shown.replace(/\//g, '\\') : shown.replace(/\\/g, '/');
  };
  return ordered.map((one) => ({ list: written(one.list), model: written(one.model) }));
}
