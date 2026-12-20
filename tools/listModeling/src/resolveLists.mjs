// Where the lists of a resolve run go, and what they are named.
//
// A list is named after its part: housing.3dm gives housing.md, the assembly assembly.md.
// When that name is taken in the output folder, the next free housing-1.md, housing-2.md
// and so on. A part keeps the name it got for the whole run, so an entry that changes it
// again writes the same file. A frozen copy of an object a list imports goes into a folder
// beside the part, named after it: housing-kept/front-shell.3dm. A list is pasted into its
// part, whose folder its Import paths start at, so it finds the copy there.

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
 * Where the frozen copy of one object of a part goes, from the part's folder, and how the
 * part's list names it.
 *
 * Two objects of a part can come to the same name, such as two screws named alike or two
 * objects with no name on one layer: the second gets "-2", the third "-3", so that no copy
 * takes the place of another.
 *
 * @param {string} part the part's model
 * @param {{ name?: string, layer?: string }} object
 * @param {object} [paths] `path.win32` or `path.posix`
 * @param {Set<string>} [taken] the `relative` paths already given to this part's objects;
 *   the one returned is added
 * @returns {{ relative: string, folder: string, file: string }} `relative` is the path the
 *   part's list imports, from the part's folder, with forward slashes
 */
export function frozenCopyPath(part, object, paths = path, taken = new Set()) {
  const base = paths.basename(part, paths.extname(part)) || 'part';
  const word = object.name || (object.layer ?? '').split('::').pop() || 'object';
  const slug = word.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'object';
  const folder = `${base}-kept`;
  let file = `${slug}.3dm`;
  for (let number = 2; taken.has(`${folder}/${file}`.toLowerCase()); number += 1) file = `${slug}-${number}.3dm`;
  taken.add(`${folder}/${file}`.toLowerCase());
  return { relative: `${folder}/${file}`, folder, file };
}
