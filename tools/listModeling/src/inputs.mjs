// Tells what each input file is, holds the limits, and stages the files: everything the
// AI is to read is copied into one new temp folder under a plain name.

import path from 'node:path';

import { LIST_EXTENSIONS, LIST_PART_BYTES } from './assemble.mjs';
import { ToolError, usageError } from './errors.mjs';
import { digestGcode, digestStep } from './prepare/digest.mjs';
import { readMeshFile } from './prepare/mesh.mjs';
import { describeModel, readModel } from './prepare/model3dm.mjs';
import { PDF_CONVERTERS, countPdfPages, renderPdfPages } from './prepare/pdf.mjs';
import { renderViews } from './prepare/render.mjs';
import { SVG_CONVERTERS, renderSvg } from './prepare/svg.mjs';

/** The limits of one run. Past a limit the run stops and says which; nothing is cut short. */
export const LIMITS = Object.freeze({
  // Files in one run.
  files: 20,
  // Bytes of one picture or PDF.
  pictureBytes: 20 * 1024 * 1024,
  // Bytes of SVG text.
  svgBytes: 256 * 1024,
  // Pages of one PDF.
  pdfPages: 20,
  // Bytes of one model, mesh, STEP or G-code file.
  modelBytes: 100 * 1024 * 1024,
});

const startsWith = (head, bytes, offset = 0) =>
  head.length >= offset + bytes.length && bytes.every((byte, index) => head[offset + index] === byte);
const ascii = (text) => [...text].map((character) => character.charCodeAt(0));

// The start of a file as text, or null when it holds a zero byte and so is no text.
const asText = (head) => (head.includes(0) ? null : withoutMark(head.toString('utf8')));

// What can be given, by extension, with the first bytes each file must have. The binary
// kinds come first, so a file with the wrong extension is named for what it really is.
// A kind marked "plain" is text with no mark of its own at its start: it is checked when
// its extension is given, and never offered as what some other file "really" is.
const FORMATS = [
  {
    kind: 'picture',
    label: 'PNG picture',
    article: 'a',
    extensions: ['.png'],
    matches: (head) => startsWith(head, [0x89, ...ascii('PNG')]),
  },
  {
    kind: 'picture',
    label: 'JPEG picture',
    article: 'a',
    extensions: ['.jpg', '.jpeg'],
    matches: (head) => startsWith(head, [0xff, 0xd8]),
  },
  {
    kind: 'picture',
    label: 'GIF picture',
    article: 'a',
    extensions: ['.gif'],
    matches: (head) => startsWith(head, ascii('GIF8')),
  },
  {
    kind: 'picture',
    label: 'WebP picture',
    article: 'a',
    extensions: ['.webp'],
    matches: (head) => startsWith(head, ascii('RIFF')) && startsWith(head, ascii('WEBP'), 8),
  },
  {
    kind: 'pdf',
    label: 'PDF document',
    article: 'a',
    extensions: ['.pdf'],
    // The header may sit a little way into the file.
    matches: (head) => head.subarray(0, 1024).includes('%PDF-', 0, 'latin1'),
  },
  {
    kind: 'model3dm',
    label: 'Rhino model',
    article: 'a',
    extensions: ['.3dm'],
    matches: (head) => startsWith(head, ascii('3D Geometry File Format')),
  },
  {
    kind: 'digest',
    label: 'STEP file',
    article: 'a',
    extensions: ['.step', '.stp'],
    matches: (head) => (asText(head) ?? '').trimStart().startsWith('ISO-10303-21'),
  },
  {
    kind: 'mesh',
    label: 'STL mesh',
    article: 'an',
    extensions: ['.stl'],
    plain: true,
    // A binary one has exactly the size its triangle count gives; a text one starts with "solid".
    matches: (head, size) =>
      (head.length >= 84 && size === 84 + head.readUInt32LE(80) * 50) || /^\s*solid\b/i.test(asText(head) ?? ''),
  },
  {
    kind: 'mesh',
    label: 'OBJ mesh',
    article: 'an',
    extensions: ['.obj'],
    plain: true,
    matches: (head) => /^[ \t]*(v|vn|vt|f|o|g|mtllib|usemtl)[ \t]+\S/m.test(asText(head) ?? ''),
  },
  {
    kind: 'digest',
    label: 'G-code file',
    article: 'a',
    extensions: ['.gcode'],
    plain: true,
    matches: (head) => /^[ \t]*[GMT]\d/im.test(asText(head) ?? ''),
  },
  {
    kind: 'svg',
    label: 'SVG drawing',
    article: 'an',
    extensions: ['.svg'],
    matches: (head) => {
      const text = withoutMark(head.toString('utf8')).trimStart();
      return text.startsWith('<svg') || text.startsWith('<?xml') || (text.startsWith('<') && text.includes('<svg'));
    },
  },
];

// A list of List Modeling: plain text. It is taken as a part of an assembly and nowhere
// else, so it stands beside the formats above and is not one of them.
const LIST_FORMAT = {
  kind: 'list',
  label: 'list',
  article: 'a',
  extensions: LIST_EXTENSIONS,
  matches: (head) => asText(head) !== null,
};

/** Every extension that can be given, in the order the help and the messages list them. */
export const SUPPORTED_EXTENSIONS = Object.freeze(
  ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.pdf', '.3dm', '.obj', '.stl', '.step', '.stp', '.gcode'].filter((extension) =>
    FORMATS.some((format) => format.extensions.includes(extension)),
  ),
);

/**
 * Tells what each file is. The kind comes from the extension and is confirmed by the
 * first bytes. Anything wrong is a wrong call (exit 2) that names the file: a missing
 * file, an unsupported extension, content that does not fit the extension, a limit that
 * is passed.
 *
 * A file that a pattern or a folder gave is checked like one named by its own path, and no
 * file is skipped to make a call work: the first one that cannot be used stops the call,
 * with a line that says where it came from and how to leave it out.
 *
 * @param {string[]} files complete paths, in the order they were given
 * @param {object} machine
 * @param {object} machine.fs
 * @param {Array<string | undefined>} [machine.origins] for each file that a pattern or a
 *   folder gave, the line that says so (see `expandImages`)
 * @param {string[]} [machine.counts] how many files each pattern or folder gave, for the
 *   message about too many files
 * @param {string[]} [machine.roles] in an assembly run, what each file is: "part" or
 *   "sketch". Each input then carries its `role`, a part may be a list (.md, .txt), and
 *   the limit of files counts the parts and the sketches together. Any other run gives no
 *   roles, and its inputs carry none
 * @returns {Array<{ number: number, path: string, name: string, extension: string, kind: string,
 *   label: string, article: string, bytes: number, pages?: number | null, role?: string }>}
 */
export function classifyInputs(files, { fs, origins = [], counts = [], roles }) {
  if (files.length > LIMITS.files) {
    const gave = counts.length > 0 ? `\n${counts.join('; ')}.` : '';
    throw usageError(`Too many files: ${files.length} were given, and one run takes ${LIMITS.files} at most.${gave}`);
  }
  return files.map((file, index) => {
    try {
      return classifyInput(file, index + 1, fs, roles?.[index]);
    } catch (error) {
      if (error instanceof ToolError && origins[index] !== undefined) {
        throw new ToolError(error.exitCode, `${error.message}\n${origins[index]}`);
      }
      throw error;
    }
  });
}

/**
 * Copies what the AI is to read into one new temp folder and prepares what has to be made
 * first: the text of an SVG and a picture of it, the pages of a PDF as pictures for an AI
 * tool that reads no PDF.
 *
 * The AI tool is later started with this folder as its working folder, so it can read
 * the inputs and nothing else of the person's files.
 *
 * @param {ReturnType<typeof classifyInputs>} inputs
 * @param {object} machine
 * @param {object} machine.fs
 * @param {string} machine.tmpdir the folder the staging folder is made in
 * @param {(name: string) => string | null} machine.findProgram looks for a converter
 * @param {Function} machine.runProgram starts a converter and waits for it
 * @param {string} machine.aiTool the AI tool of this run, for messages
 * @param {boolean} machine.canReadPdf whether that AI tool reads a PDF as it is
 * @param {object} [machine.rhino] the loaded rhino3dm module; needed only when an input is a Rhino model
 * @param {boolean} [machine.whole] in an assembly run: the inventory of a model or a mesh
 *   starts with the box around the whole of it, which is what an Import line places it by
 * @returns {{ folder: string, notes: string[], cleanup: () => void,
 *   inputs: Array<object> }} each input with `files` (`{ name, what }`, the files the AI is
 *   to open), `text` (text made from the input, if any) and `converter` (if one ran)
 */
export function stageInputs(inputs, { fs, tmpdir, findProgram, runProgram, aiTool, canReadPdf, rhino, whole = false }) {
  const folder = fs.mkdtempSync(path.join(tmpdir, 'list-modeling-'));
  const staging = {
    folder,
    notes: [],
    inputs: [],
    cleanup: () => fs.rmSync(folder, { recursive: true, force: true }),
  };
  const machine = { fs, folder, findProgram, runProgram, aiTool, canReadPdf, rhino, whole, notes: staging.notes };

  try {
    for (const input of inputs) staging.inputs.push({ ...input, ...STAGERS[input.kind](input, machine) });
  } catch (error) {
    staging.cleanup();
    throw error;
  }
  return staging;
}

/**
 * The staged inputs as lines for the dry run.
 *
 * @param {ReturnType<typeof stageInputs>} staging
 * @returns {string[]}
 */
export function describeStaging(staging) {
  const lines = ['Inputs:'];
  for (const input of staging.inputs) {
    const facts = [input.label];
    if (typeof input.pages === 'number') facts.push(input.pages === 1 ? '1 page' : `${input.pages} pages`);
    facts.push(formatBytes(input.bytes));

    const names = input.files.map((file) => file.name);
    const made = input.converter ? ` (made with ${input.converter})` : '';
    const sent = [];
    if (input.text !== undefined) sent.push('as text');
    if (names.length === 1) {
      sent.push(input.kind === 'svg' ? `as the picture ${names[0]}${made}` : `as ${names[0]}${made}`);
    } else if (names.length > 1) {
      sent.push(`as ${names.length} pictures, ${names[0]} to ${names[names.length - 1]}${made}`);
    }

    lines.push(`  ${input.number}. ${input.path}`);
    lines.push(`     ${facts.join(', ')}: sent ${sent.join(', and ')}`);
  }
  lines.push(`Staging folder, kept for this dry run: ${staging.folder}`);
  return lines;
}

/**
 * A size in bytes in the unit a person would use.
 *
 * @param {number} bytes
 */
export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${trimZero((bytes / 1024).toFixed(1))} KB`;
  return `${trimZero((bytes / (1024 * 1024)).toFixed(1))} MB`;
}

// `role` is "part" or "sketch" in an assembly run, and undefined in any other.
function classifyInput(file, number, fs, role) {
  let stat;
  try {
    stat = fs.statSync(file);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') throw usageError(`The image was not found: ${file}`);
    throw usageError(`The image could not be read (${file}): ${error.message}`);
  }
  // A folder never gets here: it stands for the files in it (see expandImages).
  if (!stat.isFile()) throw usageError(`This is not a file: ${file}`);

  const extension = path.extname(file).toLowerCase();
  const isList = LIST_EXTENSIONS.includes(extension);
  // A list is a part of an assembly. A sketch shows the idea, and a list is no picture.
  if (isList && role === 'sketch') {
    throw usageError(`sketch names a list, ${path.basename(file)}. A list is a part: name it under image.`);
  }
  const format = FORMATS.find((candidate) => candidate.extensions.includes(extension)) ?? (isList && role === 'part' ? LIST_FORMAT : undefined);
  if (!format) {
    const what = extension === '' ? 'has no extension' : `is a ${extension} file`;
    const supported = role === undefined ? SUPPORTED_EXTENSIONS : [...SUPPORTED_EXTENSIONS, ...LIST_EXTENSIONS];
    // Outside an assembly a list file is turned down as any other file is, with where it belongs.
    const hint = role === undefined && extension === '.md' ? '\nA list is a part of an assembly. Set assemble: true, or use --assemble.' : '';
    throw usageError(`${file} ${what}, which is not supported.\nSupported: ${listOf(supported)}.${hint}`);
  }
  if (stat.size === 0) throw usageError(`The file is empty: ${file}`);

  const head = readHead(file, fs);
  if (!format.matches(head, stat.size)) {
    const actual = FORMATS.find((candidate) => !candidate.plain && candidate.matches(head, stat.size));
    const looksLike = actual ? `: it starts like ${actual.article} ${actual.label}` : '';
    throw usageError(
      `${file} has the extension ${extension}, but it does not hold ${format.article} ${format.label}${looksLike}.\n` +
        'Give the file its true extension, or export it again.',
    );
  }

  const input = {
    number,
    path: file,
    name: path.basename(file),
    extension,
    kind: format.kind,
    label: format.label,
    article: format.article,
    bytes: stat.size,
    ...(role === undefined ? {} : { role }),
  };

  if (format.kind === 'list' && stat.size > LIST_PART_BYTES) {
    throw usageError(`${file} is ${formatBytes(stat.size)}. A list that is a part may be ${formatBytes(LIST_PART_BYTES)} at most.`);
  }
  if ((format.kind === 'picture' || format.kind === 'pdf') && stat.size > LIMITS.pictureBytes) {
    throw usageError(
      `${file} is ${formatBytes(stat.size)}. A picture or a PDF may be ${formatBytes(LIMITS.pictureBytes)} at most.`,
    );
  }
  if (format.kind === 'svg' && stat.size > LIMITS.svgBytes) {
    throw usageError(
      `${file} holds ${formatBytes(stat.size)} of SVG text, and ${formatBytes(LIMITS.svgBytes)} is the most that is sent.\n` +
        'Simplify the drawing, or export it as PNG.',
    );
  }
  if (['model3dm', 'mesh', 'digest'].includes(format.kind) && stat.size > LIMITS.modelBytes) {
    throw usageError(`${file} is ${formatBytes(stat.size)}. ${capital(format.article)} ${format.label} may be ${formatBytes(LIMITS.modelBytes)} at most.`);
  }
  if (format.kind === 'pdf') {
    input.pages = countPdfPages(fs.readFileSync(file));
    if (input.pages !== null && input.pages > LIMITS.pdfPages) throw tooManyPages(file, input.pages);
  }
  return input;
}

// How each kind is staged. Each returns what is added to its input.
const STAGERS = {
  picture(input, { fs, folder }) {
    const name = `input-${input.number}${input.extension}`;
    fs.copyFileSync(input.path, path.join(folder, name));
    return { files: [{ name, what: 'the picture' }] };
  },

  svg(input, { fs, folder, findProgram, runProgram, notes }) {
    const text = withoutMark(fs.readFileSync(input.path, 'utf8'));

    // The source is in the folder only while the converter reads it: the AI gets it as text.
    const source = `input-${input.number}.svg`;
    const picture = `input-${input.number}.png`;
    fs.copyFileSync(input.path, path.join(folder, source));
    const rendered = renderSvg({ folder, source, target: picture, findProgram, runProgram });
    fs.rmSync(path.join(folder, source), { force: true });

    if (rendered.ok && isFile(path.join(folder, picture), fs)) {
      return { text, files: [{ name: picture, what: 'the drawing as a picture' }], converter: rendered.converter };
    }
    fs.rmSync(path.join(folder, picture), { force: true });
    notes.push(
      rendered.converter === null
        ? `No converter was found (${SVG_CONVERTERS.join(' or ')}), so ${input.name} goes to the AI as text only, without a picture of it.`
        : `${input.name} could not be turned into a picture (${rendered.converter}: ${rendered.message || 'it made no picture'}), so it goes to the AI as text only.`,
    );
    return { text, files: [] };
  },

  pdf(input, { fs, folder, findProgram, runProgram, aiTool, canReadPdf }) {
    const source = `input-${input.number}.pdf`;
    fs.copyFileSync(input.path, path.join(folder, source));
    if (canReadPdf) return { files: [{ name: source, what: 'the document' }] };

    const rendered = renderPdfPages({
      folder,
      source,
      prefix: `input-${input.number}-page`,
      maxPages: LIMITS.pdfPages,
      fs,
      findProgram,
      runProgram,
    });
    fs.rmSync(path.join(folder, source), { force: true });

    if (!rendered.ok) {
      const why =
        rendered.converter === null
          ? `no converter was found (${PDF_CONVERTERS.join(' or ')})`
          : `it could not be turned into pictures (${rendered.message})`;
      throw usageError(
        `${input.path} is a PDF. The AI tool ${aiTool} cannot read one, and ${why}.\n` +
          'Export the page as PNG and give that file.',
      );
    }
    if (rendered.files.length > LIMITS.pdfPages) throw tooManyPages(input.path, null);
    return {
      pages: rendered.files.length,
      converter: rendered.converter,
      files: rendered.files.map((name, index) => ({ name, what: `page ${index + 1} of the document as a picture` })),
    };
  },

  // A model becomes numbers and pictures: the inventory read from the file, and four views
  // drawn from its display meshes.
  model3dm(input, machine) {
    let model;
    try {
      model = readModel(machine.fs.readFileSync(input.path), machine.rhino);
    } catch (error) {
      throw usageError(`${input.path} could not be read as a Rhino model: ${error?.message ?? 'the reader stopped'}`);
    }
    return stageModel(model, input, machine);
  },

  // A mesh file gets the same inventory and views, from its triangles.
  mesh(input, machine) {
    let model;
    try {
      model = readMeshFile(machine.fs.readFileSync(input.path), input.extension);
    } catch (error) {
      throw usageError(`${input.path} could not be read as ${input.article} ${input.label}: ${error?.message ?? 'the reader stopped'}`);
    }
    return stageModel(model, input, machine);
  },

  // A STEP or G-code file goes as a short text of the numbers that matter. There are no views.
  digest(input, { fs }) {
    const content = withoutMark(fs.readFileSync(input.path, 'utf8'));
    return { text: input.extension === '.gcode' ? digestGcode(content, input.name) : digestStep(content, input.name), files: [] };
  },

  // A list that is a part of an assembly goes as its own text.
  list(input, { fs }) {
    return { text: withoutMark(fs.readFileSync(input.path, 'utf8')), files: [] };
  },
};

// Stages a model that has been read: its inventory as text, and its four views as files.
function stageModel(model, input, { fs, folder, notes, whole }) {
  const text = describeModel(model, input.name, { whole });
  const meshes = model.shapes.filter((shape) => shape.mesh).map((shape) => ({ ...shape.mesh, color: shape.color }));
  const views = renderViews(meshes);
  if (views.length === 0) {
    notes.push(
      model.shapes.length === 0
        ? `${input.name} holds no solid, surface or mesh on a visible layer, so there is nothing to draw; its inventory goes to the AI as text.`
        : `${input.name} holds no display meshes (it may have been saved small), so no views of it could be drawn; its inventory goes to the AI as text.`,
    );
    return { text, files: [] };
  }

  const files = views.map((view) => {
    const name = `input-${input.number}-view-${view.name}.png`;
    fs.writeFileSync(path.join(folder, name), view.png);
    return { name, what: `the model seen from the ${view.name === 'perspective' ? 'front right above, in perspective' : view.name}` };
  });
  return { text, files };
}

function tooManyPages(file, pages) {
  const has = pages === null ? `has more than ${LIMITS.pdfPages} pages` : `has ${pages} pages`;
  return usageError(
    `${file} ${has}, and ${LIMITS.pdfPages} is the most.\nSplit it, or export the pages that matter as PNG.`,
  );
}

// The first bytes of a file: enough for every signature and for the start of an SVG.
function readHead(file, fs, length = 4096) {
  const handle = fs.openSync(file, 'r');
  try {
    const buffer = Buffer.alloc(length);
    const count = fs.readSync(handle, buffer, 0, length, 0);
    return buffer.subarray(0, count);
  } finally {
    fs.closeSync(handle);
  }
}

function isFile(file, fs) {
  try {
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

function listOf(words) {
  if (words.length === 1) return words[0];
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

function capital(word) {
  return word[0].toUpperCase() + word.slice(1);
}

function trimZero(number) {
  return number.replace(/\.0$/, '');
}

// A byte order mark at the start of a text file is not part of its text.
function withoutMark(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}
