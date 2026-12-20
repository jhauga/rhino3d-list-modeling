// Where the lists of a resolve run go, and what they are named.
//
// A list is named after its part: housing.3dm gives housing.md, the assembly assembly.md.
// When that name is taken in the output folder, the next free housing-1.md, housing-2.md
// and so on. A part keeps the name it got for the whole run, so an entry that changes it
// again writes the same file. The output line of a report may name the list file of a part:
// that file is used, and replaced when a record says this tool wrote it; a file of that name
// the tool did not write keeps it, and the list takes the next free -1 name beside it. A
// frozen copy of an object a list imports goes into a folder beside the part, named after
// it: housing-kept/front-shell.3dm. A list is pasted into its part, whose folder its Import
// paths start at, so it finds the copy there.

import path from 'node:path';

/**
 * The folder the lists go into: the report's output folder; without one, the folder of its
 * path line, or the folder the command is run in when it has none.
 *
 * @param {{ path: string | null }} output what `findPaths` found of the report's output line
 * @param {string} cwd
 * @param {{ folder: string, line: number }} [base] the result of `findBase`
 */
export function outputFolder(output, cwd, base) {
  return output?.path ?? ((base?.line ?? 0) > 0 ? base.folder : cwd);
}

/**
 * The name of a part's list in this run: the one it already has, the list file the report
 * names for it, or the first free name in the output folder. A name is a path from the
 * output folder with forward slashes: a bare file name for a list in that folder.
 *
 * @param {string} part the part's model, a full path
 * @param {object} machine
 * @param {string} machine.folder the output folder
 * @param {Map<string, string>} machine.names the names given so far in this run, by part
 * @param {{ existsSync: Function }} machine.fs
 * @param {object} [machine.paths] `path.win32` or `path.posix`
 * @param {Array<{ path: string | null, listPath: string | null }>} [machine.named] the list
 *   files the output line names, by part (`found.output.parts`)
 * @param {Set<string>} [machine.written] the list files earlier runs wrote (`listsWritten`),
 *   as `fileKey` gives them
 * @returns {string}
 */
export function listFileName(part, { folder, names, fs, paths = path, named = [], written = new Set() }) {
  const key = paths.resolve(part).toLowerCase();
  if (names.has(key)) return names.get(key);
  const given = new Set([...names.values()].map((name) => paths.resolve(folder, name).toLowerCase()));
  const taken = (file) => given.has(paths.resolve(file).toLowerCase()) || fs.existsSync(file);
  const relative = (file) => {
    const from = paths.relative(folder, file);
    return (paths.isAbsolute(from) ? file : from).split(paths.sep).join('/');
  };

  let name;
  const target = named.find((one) => one.path !== null && one.listPath !== null && paths.resolve(one.path).toLowerCase() === key)?.listPath;
  if (target !== undefined) {
    // The named file, unless a file of that name is there that this tool did not write.
    const mine = written.has(paths.resolve(target).toLowerCase());
    if (!given.has(paths.resolve(target).toLowerCase()) && (mine || !fs.existsSync(target))) {
      name = relative(target);
    } else {
      const stem = paths.join(paths.dirname(target), paths.basename(target, paths.extname(target)));
      let file = `${stem}-1.md`;
      for (let count = 2; taken(file); count += 1) file = `${stem}-${count}.md`;
      name = relative(file);
    }
  } else {
    const base = paths.basename(part, paths.extname(part)) || 'part';
    let file = paths.join(folder, `${base}.md`);
    for (let count = 1; taken(file); count += 1) file = paths.join(folder, `${base}-${count}.md`);
    name = relative(file);
  }
  names.set(key, name);
  return name;
}

/**
 * The list files the earlier runs of a report wrote, by their records: each list a section
 * names as written, in the folder the record says the lists went to. A record that cannot be
 * read for it is passed by.
 *
 * @param {Array<{ text: string, read: { entries: Array<{ lists: string[] }> } }>} records the
 *   result of `readRecords`
 * @param {{ base: string, paths: object }} machine `base` is the folder of path, which a
 *   record's output folder is named from
 * @returns {Set<string>} full paths, in lower case
 */
export function listsWritten(records, { base, paths }) {
  const written = new Set();
  for (const record of records) {
    const goes = /^- lists go to: (.*)$/m.exec(record.text)?.[1]?.trim();
    if (!goes) continue;
    const folder = goes === 'the folder of the report' || goes === 'the folder of path' ? base : paths.resolve(base, goes);
    for (const section of record.read?.entries ?? []) {
      for (const line of section.lists ?? []) {
        const name = /^(.+?) \(written\)/.exec(line)?.[1];
        if (name) written.add(paths.resolve(folder, name).toLowerCase());
      }
    }
  }
  return written;
}

/**
 * The lists earlier runs wrote, each with its part, the newest run first: what a script
 * rebuilds beside the lists of this run.
 *
 * @param {Array<{ text: string, read: { entries: Array<{ lists: string[] }> } }>} records newest first
 * @param {{ base: string, paths: object }} machine
 * @returns {Array<{ list: string, part: string }>} full paths
 */
export function earlierLists(records, { base, paths }) {
  const found = [];
  for (const record of records) {
    const goes = /^- lists go to: (.*)$/m.exec(record.text)?.[1]?.trim();
    if (!goes) continue;
    const folder = goes === 'the folder of the report' || goes === 'the folder of path' ? base : paths.resolve(base, goes);
    for (const section of record.read?.entries ?? []) {
      for (const line of section.lists ?? []) {
        const match = /^(.+?) \(written\), \d+ lines?, for (.+?)(?:, a new part)?; a copy is /.exec(line);
        if (match) found.push({ list: paths.resolve(folder, match[1]), part: paths.resolve(base, match[2]) });
      }
    }
  }
  return found;
}

/**
 * Where the frozen copy of one object of a part goes, from the part's folder, and how the
 * part's list names it.
 *
 * Two objects of a part can come to the same name, such as two screws named alike or two
 * objects with no name on one layer: the second gets "-2", the third "-3", so that no copy
 * takes the place of another.
 *
 * A copy is written fresh each run from the part as it is. `fits` says whether a name can
 * hold this object's copy: when no file of that name is there, or when the file there is
 * still the same as the object. A file that is not the same keeps its name, which a list or
 * a part may still import, and the copy takes the next free "-2", "-3" name.
 *
 * @param {string} part the part's model
 * @param {{ name?: string, layer?: string }} object
 * @param {object} [paths] `path.win32` or `path.posix`
 * @param {Set<string>} [taken] the `relative` paths already given to this part's objects;
 *   the one returned is added
 * @param {(relative: string) => boolean} [fits] whether the copy can have that name; every
 *   name fits when it is not given
 * @returns {{ relative: string, folder: string, file: string }} `relative` is the path the
 *   part's list imports, from the part's folder, with forward slashes
 */
export function frozenCopyPath(part, object, paths = path, taken = new Set(), fits = () => true) {
  const base = paths.basename(part, paths.extname(part)) || 'part';
  const word = object.name || (object.layer ?? '').split('::').pop() || 'object';
  const slug = word.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'object';
  const folder = `${base}-kept`;
  let file = `${slug}.3dm`;
  for (let number = 2; taken.has(`${folder}/${file}`.toLowerCase()) || !fits(`${folder}/${file}`); number += 1) file = `${slug}-${number}.3dm`;
  taken.add(`${folder}/${file}`.toLowerCase());
  return { relative: `${folder}/${file}`, folder, file };
}
