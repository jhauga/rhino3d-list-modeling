// Where the lists of a resolve run go, and what they are named.
//
// A list is named after its part: housing.3dm gives housing.md, the assembly assembly.md.
// When that name is taken in the output folder, the next free housing-1.md, housing-2.md
// and so on. A part keeps the name it got for the whole run, so an entry that changes it
// again writes the same file. A frozen copy of an object a list imports goes into a folder
// beside the list, named after the part: housing-kept/front-shell.3dm.

import path from 'node:path';

/**
 * The folder the lists go into: the report's output folder, or the folder the command is
 * run in.
 *
 * @param {{ path: string | null }} output what `findPaths` found of the report's output line
 * @param {string} cwd
 */
export function outputFolder(output, cwd) {
  return output?.path ?? cwd;
}

/**
 * The file name of a part's list in this run: the one it already has, or the first free
 * one in the folder.
 *
 * @param {string} part the part's model, a full path
 * @param {object} machine
 * @param {string} machine.folder the output folder
 * @param {Map<string, string>} machine.names the names given so far in this run, by part
 * @param {{ existsSync: Function }} machine.fs
 * @param {object} [machine.paths] `path.win32` or `path.posix`
 * @returns {string} a file name, without a folder
 */
export function listFileName(part, { folder, names, fs, paths = path }) {
  const key = paths.resolve(part).toLowerCase();
  if (names.has(key)) return names.get(key);
  const base = paths.basename(part, paths.extname(part)) || 'part';
  const given = new Set([...names.values()].map((name) => name.toLowerCase()));
  const free = (name) => !given.has(name.toLowerCase()) && !fs.existsSync(paths.join(folder, name));
  let name = `${base}.md`;
  for (let count = 1; !free(name); count += 1) name = `${base}-${count}.md`;
  names.set(key, name);
  return name;
}

/**
 * Where the frozen copy of one object of a part goes, from the output folder, and how a
 * list next to it names it.
 *
 * @param {string} part the part's model
 * @param {{ name?: string, layer?: string }} object
 * @param {object} [paths] `path.win32` or `path.posix`
 * @returns {{ relative: string, folder: string, file: string }} `relative` is the path a
 *   list in the output folder imports, with forward slashes
 */
export function frozenCopyPath(part, object, paths = path) {
  const base = paths.basename(part, paths.extname(part)) || 'part';
  const word = object.name || (object.layer ?? '').split('::').pop() || 'object';
  const slug = word.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'object';
  const folder = `${base}-kept`;
  return { relative: `${folder}/${slug}.3dm`, folder, file: `${slug}.3dm` };
}
