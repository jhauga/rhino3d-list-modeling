// status: reset. What earlier runs of a report wrote moves into .archive under the folder of
// path, so that a run starts over; nothing is deleted.
//
// What moves is what the records of the earlier runs name: each record folder
// (resolved/<stamp>), each list a record names as written when it is still there, and the
// script a record names when it still holds the line that says this tool wrote it. A part,
// the assembly, a frozen copy (<part>-kept/), which a part's list may still import, and a
// file no record names stay where they are. Records go to .archive/resolved/<stamp>; any
// other file keeps its name in .archive, with -1, -2 and so on when the name is taken. A
// file Rhino has open, which shows by a lock file beside it, stops the reset before anything
// moves.
//
// The report loses the resolved lines this tool wrote, and its status line becomes open.

import path from 'node:path';

import { RECORD_FOLDER_NAME } from './resolveRecord.mjs';

/** The folder under the folder of path that a reset moves what earlier runs wrote into. */
export const ARCHIVE_FOLDER_NAME = '.archive';

/**
 * The words in the first lines of a script a resolve run writes. A reset moves a script only
 * when it holds them; a file of that name without them is the person's.
 */
export const SCRIPT_MARKER = 'written by listModeling --resolve';

// How many lines at the start of a script are looked at for the marker.
const MARKER_LINES = 5;

// The resolved line this tool writes under an entry (markerText of resolveRecord.mjs).
const TOOL_RESOLVED_LINE = /^\s*[-*+]\s+resolved:\s*\d{4}-\d{2}-\d{2} \d{2}:\d{2}, (?:by hand, )?resolved\/\d{4}-\d{2}-\d{2}-\d{6}\/resolution\.md/i;

/**
 * What a reset would move, what it leaves, and the lock files that stop it.
 *
 * @param {object} reset
 * @param {string} reset.base the folder of path
 * @param {string} reset.report the report file, which never moves
 * @param {Array<{ stamp: string, folder: string, text: string, read: { entries: Array<{ lists: string[] }> } }>} reset.records
 *   the records of the earlier runs, as `readRecords` gives them
 * @param {object} machine
 * @param {{ existsSync: Function, readdirSync: Function, readFileSync: Function, statSync: Function }} machine.fs
 * @param {string} machine.platform
 * @returns {{ moves: Array<{ from: string, to: string, kind: 'record' | 'list' | 'script' }>,
 *   left: Array<{ file: string, why: string }>, locks: string[] }}
 */
export function planReset({ base, report, records }, { fs, platform }) {
  const paths = platform === 'win32' ? path.win32 : path.posix;
  const key = (file) => (platform === 'linux' ? paths.resolve(file) : paths.resolve(file).toLowerCase());
  const archive = paths.join(base, ARCHIVE_FOLDER_NAME);
  const moves = [];
  const left = [];
  const seen = new Set([key(report)]);
  const targets = new Set();
  const free = (file) => !targets.has(key(file)) && !fs.existsSync(file);
  // The place in .archive for a name: the name, or the next free -1, -2 and so on.
  const placeFor = (folder, name, isFolder) => {
    const ending = isFolder ? '' : paths.extname(name);
    const stem = isFolder ? name : name.slice(0, name.length - ending.length);
    let target = paths.join(folder, name);
    for (let count = 1; !free(target); count += 1) target = paths.join(folder, `${stem}-${count}${ending}`);
    targets.add(key(target));
    return target;
  };
  const inside = (file) => {
    const relative = paths.relative(base, file);
    return relative !== '' && !relative.startsWith('..') && !paths.isAbsolute(relative);
  };
  const add = (from, kind) => {
    if (seen.has(key(from))) return;
    seen.add(key(from));
    if (kind === 'record') moves.push({ from, to: placeFor(paths.join(archive, RECORD_FOLDER_NAME), paths.basename(from), true), kind });
    else moves.push({ from, to: placeFor(archive, paths.basename(from), false), kind });
  };

  // The oldest record first, so that the newer of two files of one name takes the -1.
  const oldestFirst = [...records].sort((one, two) => one.stamp.localeCompare(two.stamp));
  for (const record of oldestFirst) add(record.folder, 'record');

  for (const record of oldestFirst) {
    const goes = /^- lists go to: (.*)$/m.exec(record.text)?.[1]?.trim();
    const folder = !goes || goes === 'the folder of the report' || goes === 'the folder of path' ? base : paths.resolve(base, goes);
    for (const section of record.read?.entries ?? []) {
      for (const line of section.lists ?? []) {
        const name = /^(.+?) \(written\)/.exec(line)?.[1];
        if (!name) continue;
        const file = paths.resolve(folder, name);
        if (seen.has(key(file)) || !fs.existsSync(file)) continue;
        if (!inside(file)) {
          seen.add(key(file));
          left.push({ file, why: 'it lies outside the folder of path' });
        } else if (/\.3dm$/i.test(file) || paths.dirname(file).split(/[\\/]/).some((part) => /-kept$/i.test(part))) {
          seen.add(key(file));
          left.push({ file, why: 'it is a model or a frozen copy, which a part may still use' });
        } else {
          add(file, 'list');
        }
      }
    }

    const script = /^- script: (.*)$/m.exec(record.text)?.[1]?.trim();
    if (script) {
      const file = paths.resolve(base, script);
      if (!seen.has(key(file)) && fs.existsSync(file)) {
        if (hasMarker(file, fs)) add(file, 'script');
        else {
          seen.add(key(file));
          left.push({ file, why: `it has no line that says "${SCRIPT_MARKER}", so it is taken as yours` });
        }
      }
    }
  }

  // A lock file beside a file that moves, or anywhere in a record folder that moves.
  const locks = [];
  for (const move of moves) {
    if (move.kind === 'record') locks.push(...locksIn(move.from, fs, paths));
    else if (fs.existsSync(`${move.from}.rhl`)) locks.push(`${move.from}.rhl`);
  }
  return { moves, left, locks };
}

/**
 * Moves what `planReset` found. A lock file stops it before anything moves.
 *
 * @param {{ moves: Array<{ from: string, to: string }>, locks: string[] }} plan
 * @param {{ fs: { mkdirSync: Function, renameSync: Function } }} machine
 * @returns {Array<{ from: string, to: string, kind: string }>} the moves made
 */
export function applyReset(plan, { fs }) {
  if (plan.locks.length > 0) throw new Error(lockedText(plan.locks));
  const made = [];
  for (const move of plan.moves) {
    fs.mkdirSync(path.dirname(move.to), { recursive: true });
    fs.renameSync(move.from, move.to);
    made.push(move);
  }
  return made;
}

/**
 * Why a reset cannot start: the files Rhino has open.
 *
 * @param {string[]} locks the lock files found
 */
export function lockedText(locks) {
  return (
    `The reset cannot start: Rhino has ${locks.length === 1 ? 'a file' : 'files'} open that it would move (a lock file is beside ${locks.length === 1 ? 'it' : 'each'}):\n` +
    `${locks.map((lock) => `  ${lock}`).join('\n')}\n` +
    'Close them in Rhino first. Nothing was moved. A lock file left by a Rhino that was stopped can be removed.'
  );
}

/**
 * The text of a report after a reset: the resolved lines this tool wrote are taken out, and
 * the status line says open.
 *
 * @param {string} text the report as it is
 * @param {{ settings: { status?: { line: number } } }} report the result of `parseReport`
 * @returns {string}
 */
export function resetReportText(text, report) {
  const status = report.settings.status;
  const withOpen = status === undefined ? text : withStatus(text, status.line, 'open');
  const lines = withOpen.split('\n');
  return lines.filter((line) => !TOOL_RESOLVED_LINE.test(line.replace(/\r$/, ''))).join('\n');
}

/**
 * A report with the value of its status line changed. The bullet, the indent and the key stay
 * as written.
 *
 * @param {string} text
 * @param {number} line the line of the status setting, from 1
 * @param {'open' | 'resolved'} value
 * @returns {string}
 */
export function withStatus(text, line, value) {
  const lines = text.split('\n');
  const index = line - 1;
  if (index < 0 || index >= lines.length) return text;
  const ending = lines[index].endsWith('\r') ? '\r' : '';
  const match = /^(\s*[-*+]\s+)(?:\([^()]*\)\s*[-=]>\s*)?([^:]+):/.exec(lines[index]);
  if (!match) return text;
  lines[index] = `${match[1]}${match[2].trim()}: ${value}${ending}`;
  return lines.join('\n');
}

/**
 * Whether a script holds the marker of this tool in its first lines.
 *
 * @param {string} file
 * @param {{ readFileSync: Function }} fs
 */
export function hasMarker(file, fs) {
  try {
    return fs.readFileSync(file, 'utf8').split(/\r?\n/).slice(0, MARKER_LINES).some((line) => line.includes(SCRIPT_MARKER));
  } catch {
    return false;
  }
}

// The lock files in a folder and below it.
function locksIn(folder, fs, paths) {
  const found = [];
  let items = [];
  try {
    items = fs.readdirSync(folder, { withFileTypes: true });
  } catch {
    return found;
  }
  for (const item of items) {
    const full = paths.join(folder, item.name);
    if (item.isDirectory()) found.push(...locksIn(full, fs, paths));
    else if (/\.rhl$/i.test(item.name)) found.push(full);
  }
  return found;
}
