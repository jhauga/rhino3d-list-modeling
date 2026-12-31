// Reads a config folder: a folder whose prompt.md says which AI tool, model and effort to
// use, which images to read, where the list goes and what the images show.
//
// The file is read much like a list: only property lines count, and a line that starts
// with ()-> or ()=> is a note.

import path from 'node:path';

import { usageError } from './errors.mjs';
import { meansStandardOutput, resolvePath } from './resolve.mjs';

/** The name of the file a config folder must hold. */
export const PROMPT_FILE_NAME = 'prompt.md';

// A key as written, with its case, spaces, hyphens and underscores taken out, and the
// value it stands for.
const KEYS = new Map([
  ['aitool', 'aiTool'],
  ['model', 'model'],
  ['effort', 'effort'],
  ['image', 'images'],
  ['images', 'images'],
  ['output', 'output'],
  ['listfile', 'output'],
  ['prompt', 'prompt'],
  ['timeout', 'timeout'],
  // How the parts are made: fdm, resin or none.
  ['process', 'process'],
  // An assembly: the files of `image` are its parts, `sketch` names pictures of the idea,
  // and `type` says what the list is.
  ['assemble', 'assemble'],
  ['sketch', 'sketches'],
  ['sketches', 'sketches'],
  ['type', 'type'],
  // Whether the list also makes render materials and sets them: true or false.
  ['creatematerials', 'createMaterials'],
]);

/**
 * What a key may look like. A bullet whose text before the colon is anything else, a
 * sentence or a path with a drive letter, is not a property line.
 */
export const KEY_PATTERN = /^[A-Za-z][A-Za-z0-9 _-]{0,31}$/;

const QUOTES = ['"', "'", '`'];

/**
 * A key as it is compared: in lower case, with its spaces, hyphens and underscores taken
 * out. "AI Tool", "ai-tool" and "ai_tool" are one key.
 *
 * @param {string} written
 * @returns {string}
 */
export function keyName(written) {
  return written.toLowerCase().replace(/[\s_-]+/g, '');
}

/**
 * One line as these files are read: a tab counts as four spaces, a bullet is -, * or +,
 * and `lineText` is the text after the bullet, or the whole line when it has none.
 *
 * @param {string} raw the line as written
 * @returns {{ trimmed: string, indent: number, bullet: string | null, lineText: string }}
 */
export function splitLine(raw) {
  const expanded = raw.replace(/\t/g, '    ');
  const trimmed = expanded.trim();
  const indent = expanded.length - expanded.trimStart().length;
  // A bullet mark with nothing after it is an empty bullet, not text.
  const bullet = /^([-*+])(?:\s+(.*))?$/.exec(trimmed);
  return { trimmed, indent, bullet: bullet ? bullet[1] : null, lineText: bullet ? (bullet[2] ?? '').trim() : trimmed };
}

/** Whether the text of a line is a note: it starts with ()-> or ()=>. */
export function isNoteLine(lineText) {
  return lineText.startsWith('()->') || lineText.startsWith('()=>');
}

/**
 * Whether the text of a line opens an HTML comment, and whether the comment goes on
 * after the line.
 *
 * @param {string} lineText
 * @returns {{ opens: boolean, goesOn: boolean }}
 */
export function htmlComment(lineText) {
  if (!lineText.startsWith('<!--')) return { opens: false, goesOn: false };
  return { opens: true, goesOn: !lineText.includes('-->', 4) };
}

/**
 * Reads the text of a prompt.md.
 *
 * The rules:
 * - A property line is a bullet (-, * or +) with `key: value`. A line `key: value` without
 *   a bullet counts only when the key is a known one.
 * - Headers, blank lines, block quotes, rules (---) and code fence lines are skipped.
 * - A line whose text starts with ()->, ()=> or <!-- is a comment, nested or not. An HTML
 *   comment may run over several lines.
 * - Keys ignore case, spaces, hyphens and underscores. An unknown key on a bullet gives a
 *   note. A key written again replaces the earlier one, with a note.
 * - A value loses one pair of wrapping quotes; a value that opens with a quote and does
 *   not end with it loses the opening quote. Quotes inside a value stay.
 * - `image` takes one path on its line, one path on each line nested under it, or both. A
 *   value of nothing but quoted names and commas is several paths. `sketch` takes paths
 *   the same way.
 * - `prompt` goes on over the lines nested or indented under it.
 * - `assemble`, `type`, `timeout`, `process` and `create-materials` are returned in lower
 *   case as written. Whether they can be used is decided where a run is put together.
 *   `timeout` is a number of seconds or the word none; `process` is fdm, resin or none;
 *   `create-materials` is true or false.
 *
 * Paths are returned as written. `readConfigFolder` makes them complete. A key that is not
 * written is not among the values.
 *
 * @param {string} text
 * @returns {{
 *   values: { aiTool?: string, model?: string, effort?: string, images?: string[], output?: string, prompt?: string,
 *     timeout?: string, assemble?: string, sketches?: string[], type?: string, process?: string, createMaterials?: string },
 *   notes: string[],
 * }}
 */
export function parsePromptFile(text) {
  const notes = [];
  const found = new Map();
  let current = null;
  let insideHtmlComment = false;

  const lines = (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text).split(/\r?\n/);
  lines.forEach((raw, index) => {
    const lineNumber = index + 1;

    if (insideHtmlComment) {
      if (raw.includes('-->')) insideHtmlComment = false;
      return;
    }

    const { trimmed, indent, bullet, lineText } = splitLine(raw);
    if (trimmed === '') {
      if (current?.name === 'prompt') current.blankLines += 1;
      return;
    }

    if (isNoteLine(lineText)) return;
    const comment = htmlComment(lineText);
    if (comment.opens) {
      if (comment.goesOn) insideHtmlComment = true;
      return;
    }

    if (current !== null && indent > current.indent) {
      addNestedLine(current, bullet ? `${bullet} ${lineText}`.trim() : trimmed, lineText, lineNumber, notes);
      return;
    }
    current = null;

    if (!bullet && isStructureLine(trimmed)) return;

    const colon = lineText.indexOf(':');
    if (colon === -1) return;
    const keyText = lineText.slice(0, colon).trim();
    if (!KEY_PATTERN.test(keyText)) return;

    const name = KEYS.get(keyName(keyText));
    if (name === undefined) {
      if (bullet) notes.push(`line ${lineNumber}: the key "${keyText}" is not known and is skipped.`);
      return;
    }
    if (found.has(name)) {
      notes.push(`line ${lineNumber}: "${keyText}" is written again; this later one is used.`);
    }

    current = {
      name,
      indent,
      // The value on the property's own line, and the lines nested under it.
      first: lineText.slice(colon + 1).trim(),
      nested: [],
      blankLines: 0,
      noted: false,
    };
    found.set(name, current);
  });

  const values = {};
  for (const [name, entry] of found) {
    if (name === 'images' || name === 'sketches') {
      values[name] = [entry.first, ...entry.nested].flatMap(imagePaths);
    } else if (name === 'prompt') {
      const lines = entry.first === '' ? entry.nested : [entry.first, ...entry.nested];
      values.prompt = unquote(lines.join('\n'));
    } else if (name === 'output') {
      values.output = unquote(entry.first);
    } else {
      values[name] = unquote(entry.first).toLowerCase();
    }
  }
  return { values, notes };
}

/**
 * Finds and reads the prompt.md of a config folder, and makes its paths complete. A
 * relative path starts at the config folder, never at the current folder, so a config
 * folder can be moved or shared.
 *
 * @param {string} written the folder as given to --config, or the path of a .md file
 * @param {object} machine
 * @param {{ statSync: Function, readFileSync: Function }} machine.fs
 * @param {string} machine.cwd the folder a relative --config path starts at
 * @param {string} machine.homedir
 * @param {string} machine.platform
 * @param {string} [option] the option that named the folder, for a message: --config or --assemble
 * @returns {{ file: string, folder: string, notes: string[],
 *   config: { aiTool?: string, model?: string, effort?: string, images: string[], imagesWritten: string[], output?: string, prompt?: string,
 *     timeout?: string, process?: string, createMaterials?: string, assemble?: string, type?: string, sketches?: string[],
 *     sketchesWritten?: string[] } }}
 *   `timeout`, `process`, `createMaterials`, `assemble`, `type` and the two sketch lists are there only when the
 *   prompt.md has their lines
 */
export function readConfigFolder(written, { fs, cwd, homedir, platform }, option = '--config') {
  const paths = platform === 'win32' ? path.win32 : path.posix;
  const where = { homedir, platform };
  const target = resolvePath(written, cwd, where);

  const kind = kindOf(target, fs);
  let file;
  if (kind === 'folder') {
    file = paths.join(target, PROMPT_FILE_NAME);
    if (kindOf(file, fs) !== 'file') {
      throw usageError(`The config folder has no ${PROMPT_FILE_NAME}: ${target}`);
    }
  } else if (kind === 'file') {
    if (paths.extname(target).toLowerCase() !== '.md') {
      throw usageError(`${option} takes a folder that holds a ${PROMPT_FILE_NAME}, or a .md file, and this is neither: ${target}`);
    }
    file = target;
  } else {
    throw usageError(`The config folder was not found: ${target}`);
  }

  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (error) {
    throw usageError(`The ${PROMPT_FILE_NAME} could not be read (${file}): ${error.message}`);
  }

  const folder = paths.dirname(file);
  const { values, notes } = parsePromptFile(text);
  const fileName = paths.basename(file);
  return {
    file,
    folder,
    notes: notes.map((note) => `${fileName}, ${note}`),
    config: {
      aiTool: values.aiTool,
      model: values.model,
      effort: values.effort,
      images: (values.images ?? []).map((image) => resolvePath(image, folder, where)),
      // As written, for a pattern or a folder: a slash at the end is gone once a path is complete.
      imagesWritten: values.images ?? [],
      output: meansStandardOutput(values.output) ? undefined : resolvePath(values.output, folder, where),
      prompt: values.prompt,
      ...(values.timeout === undefined ? {} : { timeout: values.timeout }),
      ...(values.process === undefined ? {} : { process: values.process }),
      ...(values.createMaterials === undefined ? {} : { createMaterials: values.createMaterials }),
      // The lines of an assembly are passed on only when they are written.
      ...(values.assemble === undefined ? {} : { assemble: values.assemble }),
      ...(values.type === undefined ? {} : { type: values.type }),
      ...(values.sketches === undefined
        ? {}
        : { sketches: values.sketches.map((sketch) => resolvePath(sketch, folder, where)), sketchesWritten: values.sketches }),
    },
  };
}

// A line nested under a property. Only `image`, `sketch` and `prompt` take such lines.
function addNestedLine(entry, withBullet, lineText, lineNumber, notes) {
  if (entry.name === 'images' || entry.name === 'sketches') {
    entry.nested.push(lineText);
    return;
  }
  if (entry.name === 'prompt') {
    // A blank line between two lines of the prompt is kept. One after its last line is not.
    for (; entry.blankLines > 0; entry.blankLines -= 1) entry.nested.push('');
    entry.nested.push(withBullet);
    return;
  }
  if (!entry.noted) {
    notes.push(`line ${lineNumber}: only "image" and "prompt" take lines under them; what is nested here is skipped.`);
    entry.noted = true;
  }
}

/** Whether a line without a bullet is a header, a block quote, a rule or a code fence line. */
export function isStructureLine(trimmed) {
  return (
    /^#{1,6}(\s|$)/.test(trimmed) ||
    trimmed.startsWith('>') ||
    /^(-{3,}|\*{3,}|_{3,})$/.test(trimmed) ||
    trimmed.startsWith('```') ||
    trimmed.startsWith('~~~')
  );
}

/**
 * Takes one pair of wrapping quotes off a value. A value that opens with a quote and does
 * not end with it loses the opening quote.
 *
 * @param {string} value
 * @returns {string}
 */
export function unquote(value) {
  const text = value.trim();
  const quote = text[0];
  if (!QUOTES.includes(quote)) return text;
  if (text.length >= 2 && text.endsWith(quote)) return text.slice(1, -1).trim();
  return text.slice(1).trim();
}

// The paths in one `image` value: several when the value is nothing but quoted names and
// commas, otherwise one. Any other comma belongs to the path.
function imagePaths(value) {
  const text = value.trim();
  if (text === '') return [];
  const several = quotedNames(text);
  if (several !== null) return several;
  const one = unquote(text);
  return one === '' ? [] : [one];
}

// Reads `"a.png", "b.png"` into its names, or returns null when the text is anything else.
function quotedNames(text) {
  const names = [];
  let rest = text;
  for (;;) {
    const quote = rest[0];
    if (!QUOTES.includes(quote)) return null;
    const end = rest.indexOf(quote, 1);
    if (end === -1) return null;
    names.push(rest.slice(1, end).trim());
    rest = rest.slice(end + 1).trimStart();
    if (rest === '') break;
    if (rest[0] !== ',') return null;
    rest = rest.slice(1).trimStart();
    if (rest === '') break;
  }
  return names.length >= 2 ? names.filter((name) => name !== '') : null;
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
