// Assemble: what is only about a run whose files of `image` are the parts of an assembly.
//
// Such a run is asked for with --assemble, or with `assemble: true` in the prompt.md. Each
// file of `image` is then another object, and no longer another view of one. `sketch`
// names pictures of the idea, and `type` says what the list is: a new part that fits the
// parts (model), the parts put together (assembly), or both.

import path from 'node:path';

import { checkListFile, diagnosticLines, locateChecker } from './check.mjs';
import { EXIT, ToolError, runError, usageError } from './errors.mjs';
import { isImportable } from './prompt.mjs';

// Which part a list can import is said where the prompt is built, and is the same here.
export { isImportable };

/** What the list of an assembly run can be. The first is used when the prompt.md says nothing. */
export const ASSEMBLE_TYPES = Object.freeze(['model', 'assembly', 'both']);

/** The endings of a list. A list is taken as a part of an assembly, and nowhere else. */
export const LIST_EXTENSIONS = Object.freeze(['.md', '.txt']);

/** Bytes of one list that is a part. */
export const LIST_PART_BYTES = 256 * 1024;

const ON = new Set(['true', 'yes', 'on']);
const OFF = new Set(['false', 'no', 'off']);

/**
 * Reads the `assemble` value of a prompt.md. Nothing written means off. A word that is
 * none of the six is a wrong call in every run, since nobody can tell what was meant.
 *
 * @param {string | undefined} word the value in lower case
 * @param {string} from where it was written, for the message ("in the prompt.md (...)")
 * @returns {boolean}
 */
export function readAssemble(word, from) {
  if (word === undefined || word === '') return false;
  if (ON.has(word)) return true;
  if (OFF.has(word)) return false;
  throw usageError(`assemble ${from} is "${word}". Write true or false.`);
}

/**
 * Reads the `type` value of a prompt.md, for an assembly run.
 *
 * @param {string | undefined} word the value in lower case
 * @param {string} from where it was written, for the message
 * @returns {string} one of ASSEMBLE_TYPES
 */
export function readType(word, from) {
  if (word === undefined || word === '') return ASSEMBLE_TYPES[0];
  if (ASSEMBLE_TYPES.includes(word)) return word;
  throw usageError(`type ${from} is "${word}". Write ${ASSEMBLE_TYPES.slice(0, -1).join(', ')} or ${ASSEMBLE_TYPES.at(-1)}.`);
}

/**
 * Puts the files of `image` and of `sketch` into one row, parts first, each with its role.
 *
 * - The prompt.md of the config folder and the file the list is written to are never a
 *   part or a sketch. A pattern or a folder leaves them out, with a note for the list
 *   file. Named by its own path, either is a wrong call.
 * - A file that is named in both is a part, with a note.
 *
 * @param {object} given
 * @param {{ files: string[], origins: Array<string | undefined>, counts: string[] }} given.parts the result of `expandImages` for `image`
 * @param {{ files: string[], origins: Array<string | undefined>, counts: string[] }} given.sketches the same for `sketch`
 * @param {string} [given.configFile] the prompt.md that was read
 * @param {string | null} [given.listFile] the file the list goes to, or null for standard output
 * @param {string} given.platform
 * @returns {{ files: string[], origins: Array<string | undefined>, roles: string[], counts: string[], notes: string[] }}
 */
export function gatherFiles({ parts, sketches, configFile, listFile, platform }) {
  const paths = platform === 'win32' ? path.win32 : path.posix;
  const key = platform === 'linux' ? (file) => file : (file) => file.toLowerCase();
  const own = new Map();
  if (configFile) own.set(key(configFile), 'prompt');
  if (listFile) own.set(key(listFile), 'list');

  const gathered = { files: [], origins: [], roles: [], counts: [...parts.counts, ...sketches.counts], notes: [] };
  const partKeys = new Set();

  const add = (source, role) => {
    source.files.forEach((file, index) => {
      const origin = source.origins[index];
      const which = own.get(key(file));
      if (which !== undefined) {
        // Named by its own path, nobody can have meant it.
        if (origin === undefined) throw usageError(`${file} cannot be a part of its own assembly.`);
        if (which === 'list') {
          gathered.notes.push(`${paths.basename(file)} is the file the list is written to, so it is left out of the ${role === 'part' ? 'parts' : 'sketches'}.`);
        }
        return;
      }
      if (role === 'part') {
        partKeys.add(key(file));
      } else if (partKeys.has(key(file))) {
        gathered.notes.push(`${paths.basename(file)} is named in image and in sketch. It is taken as a part.`);
        return;
      }
      gathered.files.push(file);
      gathered.origins.push(origin);
      gathered.roles.push(role);
    });
  };
  add(parts, 'part');
  add(sketches, 'sketch');
  return gathered;
}

/**
 * The rules for the parts of an assembly, once each file is known for what it is. Both are
 * wrong calls: two parts with one file name, and no part that is a 3D model.
 *
 * @param {Array<{ role: string, name: string, path: string, kind: string, extension: string }>} inputs
 */
export function checkParts(inputs) {
  const parts = inputs.filter((input) => input.role === 'part');

  // A list names a part by its file name, so a name can stand for one file only.
  const byName = new Map();
  for (const part of parts) {
    const earlier = byName.get(part.name.toLowerCase());
    if (earlier !== undefined) {
      throw usageError(
        `Two parts are named ${part.name}: ${earlier.path} and ${part.path}. ` +
          'A part is known by its file name, so each name can be used once.',
      );
    }
    byName.set(part.name.toLowerCase(), part);
  }

  if (!parts.some(isImportable)) {
    throw usageError(`${NEEDS_A_MODEL} ${whatWasGiven(parts)}`);
  }
}

/** The start of the message of an assembly without a 3D model among its parts. */
export const NEEDS_A_MODEL =
  'Assemble needs at least one 3D model among the files of image: a Rhino model (.3dm), a mesh (.stl, .obj), ' +
  'a STEP file (.step, .stp) or a list (.md, .txt).';

/**
 * One line that says what an assembly run works with:
 * `Assemble: 3 parts (1 Rhino model, 1 mesh, 1 list), 1 sketch; type: assembly`.
 *
 * @param {Array<{ role: string, kind: string, extension: string }>} inputs
 * @param {string} type
 */
export function describeAssembly(inputs, type) {
  const parts = inputs.filter((input) => input.role === 'part');
  const sketches = inputs.length - parts.length;
  const kinds = counted(parts).map(([noun, count]) => `${count} ${count === 1 ? noun.one : noun.many}`);
  const partText = `${parts.length} ${parts.length === 1 ? 'part' : 'parts'}${kinds.length > 0 ? ` (${kinds.join(', ')})` : ''}`;
  const sketchText = sketches === 0 ? 'no sketch' : `${sketches} ${sketches === 1 ? 'sketch' : 'sketches'}`;
  return `Assemble: ${partText}, ${sketchText}; type: ${type}`;
}

/**
 * Checks every part that is a list, before anything is staged and before the AI is asked.
 * The checker reads each file itself, so the list's own imports are looked for from its
 * own folder. A list with errors, and a file that holds no part at all, end the call with
 * the exit code of a list with errors. This check is not the one --no-check turns off:
 * that one is about the answer.
 *
 * @param {Array<{ role: string, kind: string, name: string, path: string }>} inputs
 * @param {object} io the machine of the run, as `run()` builds it
 */
export async function checkListParts(inputs, io) {
  const lists = inputs.filter((input) => input.role === 'part' && input.kind === 'list');
  if (lists.length === 0) return;

  const checker = locateChecker({ findProgram: io.findProgram, fs: io.fs, toolDir: io.toolDir, checkerDll: io.checkerDll });
  if (!checker.ok) {
    const how = checker.reason.startsWith('dotnet')
      ? `Install the .NET SDK, then build the checker once with: ${checker.build}`
      : `Build it once with: ${checker.build}`;
    throw usageError(`A list that is a part is read with the list checker before the AI is asked, and ${checker.reason}.\n${how}`);
  }
  const machine = { startProgram: io.startProgram, env: io.env, platform: io.platform };

  for (const part of lists) {
    const check = await checkListFile(part.path, checker, machine);
    if (!check.ok) throw runError(`The part ${part.name} was not read: ${check.note.replace(/^The list is not checked: /, '')}`);
    if (check.errors.length > 0) {
      const lines = diagnosticLines(check).map((line) => `  ${line}`);
      throw new ToolError(EXIT.listHasErrors, [`The part ${part.name} is not a valid list:`, ...lines].join('\n'));
    }
    if (check.parts === 0) {
      throw new ToolError(EXIT.listHasErrors, `The part ${part.name} is not a valid list: it holds no part.`);
    }
  }
}

/**
 * Turns the file names an answer writes after Import into the paths of the parts.
 *
 * The AI is given file names only, and writes `Import: shelf.3dm`. The checker says which
 * lines import (its `imports`), so nothing here decides what an import line is. For each of
 * them the last part of the written path is looked up among the parts, without regard to
 * case, so `parts/shelf.3dm` finds `shelf.3dm` too.
 *
 * - A name that is no part, and a part that cannot be imported, are errors on that line.
 *   They go to the AI in a repair round, with the names that can be imported.
 * - Every other import line gets the path of its part: relative to the folder of the list
 *   file, with forward slashes, when both are on one drive; the full path otherwise, and
 *   whenever the list goes to standard output. A path that holds more than letters,
 *   digits, spaces and / \ : . - _ ~ ( ) is written in double quotes.
 *
 * @param {string} text the list as the AI wrote it
 * @param {Array<{ line: number, path: string }>} entries the import lines the checker found in it
 * @param {Array<{ name: string, path: string, kind: string, extension: string }>} parts the parts of the run
 * @param {string | null} listFolder the folder of the list file; null when the list goes to standard output
 * @param {string} [platform]
 * @returns {{ text: string, errors: Array<{ line: number, message: string }>, used: object[] }}
 *   the list with paths, the errors, and the parts that are imported
 */
export function resolveImports(text, entries, parts, listFolder, platform = process.platform) {
  const paths = platform === 'win32' ? path.win32 : path.posix;
  const byName = new Map(parts.map((part) => [part.name.toLowerCase(), part]));
  const importable = parts.filter(isImportable).map((part) => part.name);
  const canBe = importable.length > 0 ? ` The parts that can be imported: ${importable.join(', ')}.` : ' None of the parts can be imported.';

  const errors = [];
  const used = [];
  const lines = text.split('\n');
  // An Import line on a header above reaches several parts, and each is an entry of that
  // one line: the line is written once.
  const written = new Set();
  for (const entry of entries) {
    const name = lastPartOf(entry.path);
    const part = byName.get(name.toLowerCase());
    if (part === undefined || !isImportable(part)) {
      const message =
        part === undefined ? `Import: "${name}" is not one of the parts.${canBe}` : `Import: "${name}" is a part that cannot be imported.${canBe}`;
      if (!errors.some((error) => error.line === entry.line && error.message === message)) errors.push({ line: entry.line, message });
      continue;
    }
    if (!used.includes(part)) used.push(part);

    const index = entry.line - 1;
    if (index < 0 || index >= lines.length || written.has(index)) continue;
    written.add(index);
    lines[index] = withPath(lines[index], entry.path, writtenPath(part.path, listFolder, paths));
  }
  return { text: lines.join('\n'), errors, used };
}

/**
 * What the checker says about an answer of an assembly run, with its import lines judged
 * against the parts. The answer names files, not paths, so the checker is given no folder
 * and looks for none of them; what it says about an import line is put aside, and the
 * errors of `resolveImports` stand in its place.
 *
 * @param {object} check the result of `checkList` for the answer, checked without a folder
 * @param {string} text the answer
 * @param {object[]} parts the parts of the run
 * @param {string | null} listFolder
 * @param {string} [platform]
 * @returns {object} the check, with the errors and info lines an assembly run goes by
 */
export function judgeImports(check, text, parts, listFolder, platform = process.platform) {
  if (!check.ok) return check;
  const importLines = new Set(check.imports.map((entry) => entry.line));
  const aboutAFile = (entry) => importLines.has(entry.line) && entry.message.startsWith('Import: ');
  const resolved = resolveImports(text, check.imports, parts, listFolder, platform);
  return {
    ...check,
    errors: [...check.errors.filter((entry) => !aboutAFile(entry)), ...resolved.errors].sort((a, b) => a.line - b.line),
    // The names are turned into paths here, so nothing is left unchecked for want of a folder.
    infos: check.infos.filter((entry) => !entry.message.startsWith('Relative Import paths were not checked')),
  };
}

/**
 * What an assembly run says once its list stands: for a list that places the parts, each
 * part that can be imported and that no line imports; for a list of a new part, each part
 * that is imported all the same.
 *
 * @param {string} type model, assembly or both
 * @param {object[]} parts the parts of the run
 * @param {object[]} used the parts the list imports
 * @returns {string[]}
 */
export function importNotes(type, parts, used) {
  if (type === 'model') return used.map((part) => `The list imports ${part.name}, although type is model.`);
  return parts.filter((part) => isImportable(part) && !used.includes(part)).map((part) => `The list does not import ${part.name}.`);
}

// The file a written path names: what follows its last slash, of either kind.
function lastPartOf(written) {
  return written.slice(Math.max(written.lastIndexOf('/'), written.lastIndexOf('\\')) + 1).trim();
}

// The path of a part as a list writes it.
function writtenPath(file, listFolder, paths) {
  let written = file;
  if (listFolder !== null) {
    const relative = paths.relative(listFolder, file);
    // On another drive there is no way from one to the other, and the full path comes back.
    if (relative !== '' && !paths.isAbsolute(relative)) written = relative.split(paths.sep).join('/');
  }
  return /^[\p{L}\p{N} /\\:.\-_~()]*$/u.test(written) ? written : `"${written}"`;
}

// One line of a list with the path after its colon put in place of the one written there,
// quotes around it included. A line that does not hold the written path is left as it is.
function withPath(line, written, replacement) {
  const colon = line.indexOf(':');
  const at = colon === -1 ? -1 : line.indexOf(written, colon + 1);
  if (at === -1) return line;
  let start = at;
  let end = at + written.length;
  const quote = line[start - 1];
  if ((quote === '"' || quote === "'" || quote === '`') && line[end] === quote) {
    start -= 1;
    end += 1;
  }
  return line.slice(0, start) + replacement + line.slice(end);
}

// What a part is, in one word or two, as it is counted and as it is named alone.
const NOUNS = {
  model: { one: 'Rhino model', many: 'Rhino models', article: 'a' },
  mesh: { one: 'mesh', many: 'meshes', article: 'a' },
  step: { one: 'STEP file', many: 'STEP files', article: 'a' },
  list: { one: 'list', many: 'lists', article: 'a' },
  picture: { one: 'picture', many: 'pictures', article: 'a' },
  svg: { one: 'SVG drawing', many: 'SVG drawings', article: 'an' },
  pdf: { one: 'PDF document', many: 'PDF documents', article: 'a' },
  gcode: { one: 'G-code file', many: 'G-code files', article: 'a' },
};

function nounOf(input) {
  switch (input.kind) {
    case 'model3dm':
      return NOUNS.model;
    case 'mesh':
      return NOUNS.mesh;
    case 'list':
      return NOUNS.list;
    case 'digest':
      return input.extension === '.gcode' ? NOUNS.gcode : NOUNS.step;
    case 'svg':
      return NOUNS.svg;
    case 'pdf':
      return NOUNS.pdf;
    default:
      return NOUNS.picture;
  }
}

// The inputs by what they are, in the order of NOUNS, each with how many there are.
function counted(inputs) {
  const counts = new Map();
  for (const input of inputs) counts.set(nounOf(input), (counts.get(nounOf(input)) ?? 0) + 1);
  return Object.values(NOUNS).filter((noun) => counts.has(noun)).map((noun) => [noun, counts.get(noun)]);
}

// The last sentence of the message of an assembly without a 3D model: what was given instead.
function whatWasGiven(parts) {
  if (parts.length === 0) return 'No file is left under image.';
  const kinds = counted(parts);
  if (kinds.length === 1) {
    const [noun, count] = kinds[0];
    return count === 1 ? `The file given is ${noun.article} ${noun.one}.` : `The ${count} files given are ${noun.many}.`;
  }
  const words = kinds.map(([noun, count]) => (count === 1 ? `${noun.article} ${noun.one}` : `${count} ${noun.many}`));
  return `The ${parts.length} files given are ${words.slice(0, -1).join(', ')} and ${words.at(-1)}.`;
}
