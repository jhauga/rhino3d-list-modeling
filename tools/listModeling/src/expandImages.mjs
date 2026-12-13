// What an image may be written as: a file, a pattern such as img/*.png, or a folder, which
// stands for every file in it as img/* does. This turns what was written into the files
// of the run, in a fixed order. Whether each file can be used is decided afterwards, by
// classifyInputs: a file that a pattern or a folder gives is checked like any other.

import path from 'node:path';

import { usageError } from './errors.mjs';
import { resolvePath } from './resolve.mjs';

// Files a system keeps in a folder for itself. Nobody means them when naming a folder.
const SYSTEM_FILES = new Set(['thumbs.db', 'desktop.ini']);

const WHAT_A_PATTERN_TAKES = 'A pattern takes * and ? in the file name only, for example img/*.png.';

/**
 * Turns the images as written into the files of the run.
 *
 * - A value that names a file is that file, also when its name holds a * or a ?.
 * - A value that names a folder, with or without a slash at its end, is every file of the
 *   folder, with a note. A value that ends in a slash and names no folder is a wrong call.
 * - A value with * or ? in its last part is a pattern: * stands for any run of characters,
 *   also for none, and ? for exactly one. Names are compared without regard to case.
 *   Brackets are ordinary characters. `**`, and a wildcard in a folder part, are wrong calls.
 * - A pattern or a folder gives files only, never what is inside a folder in it, and
 *   leaves out names that start with a dot, Thumbs.db and desktop.ini. Its files come in
 *   the order of their names, without regard to case.
 * - A file that is reached twice, and at least once through a pattern or a folder, is
 *   used once, at its first place, with a note.
 *
 * @param {Array<{ written: string, base: string }>} sources each image as written, with the
 *   folder a relative path starts at: the current folder on the command line, the config
 *   folder in a prompt.md
 * @param {object} machine
 * @param {{ statSync: Function, readdirSync: Function }} machine.fs
 * @param {string} machine.homedir
 * @param {string} machine.platform
 * @returns {{ files: string[], origins: Array<string | undefined>, counts: string[], notes: string[] }}
 *   `files` are complete paths. `origins` holds, for a file that a pattern or a folder
 *   gave, the line that says so and how to narrow it. `counts` says how many files each
 *   pattern or folder gave.
 */
export function expandImages(sources, { fs, homedir, platform }) {
  const paths = platform === 'win32' ? path.win32 : path.posix;
  const sameFile = platform === 'linux' ? (file) => file : (file) => file.toLowerCase();
  const isSeparator = (character) => character === '/' || (platform === 'win32' && character === '\\');

  const files = [];
  const origins = [];
  const counts = [];
  const notes = [];
  // Each file that is in, by its path, with whether a pattern or a folder gave it.
  const seen = new Map();

  const add = (file, origin) => {
    const key = sameFile(file);
    const earlier = seen.get(key);
    // Two plain paths to one file stay two inputs, as they always were.
    if (earlier !== undefined && (origin !== undefined || earlier.origin !== undefined)) {
      if (!earlier.noted) notes.push(`A file is reached more than once and is used once: ${file}`);
      earlier.noted = true;
      return;
    }
    if (earlier === undefined) seen.set(key, { origin, noted: false });
    files.push(file);
    origins.push(origin);
  };

  for (const { written: raw, base } of sources) {
    const written = raw.trim();
    if (written === '') throw usageError('An image path is empty.');

    const endsInSlash = isSeparator(written.at(-1));
    // The slash is looked at here, because making the path complete drops it.
    const full = resolvePath(written, base, { homedir, platform });
    const kind = kindOf(full, fs);

    if (kind === 'folder' || endsInSlash) {
      if (kind !== 'folder') throw usageError(`The folder was not found: ${full}`);
      const name = withoutEndSlashes(written, isSeparator) || written;
      // The pattern in the note is written with the slash the person used.
      const backslashes = endsInSlash ? written.at(-1) === '\\' : !name.includes('/') && name.includes('\\');
      const slash = platform === 'win32' && backslashes ? '\\' : '/';
      const prefix = isSeparator(name.at(-1)) ? name : `${name}${slash}`;
      notes.push(`${name} is a folder, so every file in it is used, as ${prefix}* would.`);

      const found = filesOf(full, () => true, fs, paths);
      if (found.length === 0) throw usageError(`The folder holds no files: ${name}`);
      counts.push(`${name} gave ${countText(found.length)}`);
      const origin = `It is in the folder ${name}, which stands for every file in it. To leave it out, name the files you mean with a pattern, for example ${prefix}*.png.`;
      for (const file of found) add(file, origin);
      continue;
    }

    // A file wins, also one whose own name holds a * or a ?.
    if (kind === 'file') {
      add(full, undefined);
      continue;
    }

    const cut = lastSeparator(written, isSeparator);
    const folderPart = written.slice(0, cut + 1);
    const lastPart = written.slice(cut + 1);
    if (!/[*?]/.test(written)) {
      // An ordinary path to a file that is not there. The check of the files says so.
      add(full, undefined);
      continue;
    }
    if (written.includes('**')) {
      throw usageError(`** is not supported in an image path: ${written}\n${WHAT_A_PATTERN_TAKES}`);
    }
    if (/[*?]/.test(folderPart)) {
      throw usageError(`A wildcard in a folder name is not supported: ${written}\n${WHAT_A_PATTERN_TAKES}`);
    }

    const matches = patternTest(lastPart);
    const folder = paths.dirname(full);
    const found = kindOf(folder, fs) === 'folder' ? filesOf(folder, matches, fs, paths) : [];
    if (found.length === 0) throw usageError(`No file matches: ${written}`);
    counts.push(`${written} gave ${countText(found.length)}`);
    const origin = `It comes from the pattern ${written}. To leave it out, narrow the pattern to the files you mean, for example ${folderPart}*.png.`;
    for (const file of found) add(file, origin);
  }

  return { files, origins, counts, notes };
}

/**
 * Whether a value is written as a pattern or as a folder, as far as that shows without
 * looking at the disk: a * or a ? in it, or a slash at its end.
 *
 * @param {string} written
 */
export function looksLikePatternOrFolder(written) {
  return /[*?]/.test(written) || /[\\/]$/.test(written);
}

// A test for a file name against the last part of a pattern. Every character but * and ?
// stands for itself, brackets too.
function patternTest(pattern) {
  const source = [...pattern]
    .map((character) => {
      if (character === '*') return '.*';
      if (character === '?') return '.';
      return character.replace(/[.+^${}()|[\]\\]/, '\\$&');
    })
    .join('');
  const expression = new RegExp(`^${source}$`, 'isu');
  return (name) => expression.test(name);
}

// The files of one folder whose names pass the test, as complete paths, in the order of
// their names without regard to case. Folders are not entered and not given.
function filesOf(folder, matches, fs, paths) {
  let entries;
  try {
    entries = fs.readdirSync(folder, { withFileTypes: true });
  } catch (error) {
    throw usageError(`The folder could not be read (${folder}): ${error.message}`);
  }

  const names = [];
  for (const entry of entries) {
    const name = entry.name;
    if (name.startsWith('.') || SYSTEM_FILES.has(name.toLowerCase())) continue;
    if (!matches(name)) continue;
    // A link counts as what it leads to.
    const isFile = entry.isSymbolicLink() ? kindOf(paths.join(folder, name), fs) === 'file' : entry.isFile();
    if (isFile) names.push(name);
  }

  names.sort((first, second) => {
    const a = first.toLowerCase();
    const b = second.toLowerCase();
    if (a !== b) return a < b ? -1 : 1;
    return first < second ? -1 : first > second ? 1 : 0;
  });
  return names.map((name) => paths.join(folder, name));
}

function kindOf(target, fs) {
  try {
    const stat = fs.statSync(target);
    if (stat.isDirectory()) return 'folder';
    return stat.isFile() ? 'file' : 'other';
  } catch {
    return 'missing';
  }
}

function lastSeparator(text, isSeparator) {
  for (let index = text.length - 1; index >= 0; index -= 1) {
    if (isSeparator(text[index])) return index;
  }
  return -1;
}

function withoutEndSlashes(text, isSeparator) {
  let end = text.length;
  while (end > 0 && isSeparator(text[end - 1])) end -= 1;
  return text.slice(0, end);
}

function countText(count) {
  return `${count} ${count === 1 ? 'file' : 'files'}`;
}
