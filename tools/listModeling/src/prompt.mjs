// Builds the text that is sent to the AI tool: the guide, the syntax reference, three
// example lists, the inputs of this run and the person's description. A run that asks for
// render materials adds the text on materials and an example list that has them.

import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { runError } from './errors.mjs';

/** The tool's own folder, found from this file and never from the current folder. */
export const TOOL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The example lists that go into every prompt, in this order. */
export const EXAMPLE_FILES = Object.freeze(['bracket.md', 'plate-with-feet.md', 'knob-and-spring.md']);

/** The one example that imports. It follows the others in an assembly run that places parts. */
export const ASSEMBLY_EXAMPLE_FILE = 'assembly.md';

/**
 * The texts an assembly run adds after the guide, by the `type` of the run, in the order
 * they are read. The rules for a new part and the rules for placing stand in one file each,
 * so a run that does both reads the same words as the two runs that do one.
 */
export const ASSEMBLE_TEXTS = Object.freeze({
  model: Object.freeze(['assemble.md', 'assemble-type-model.md', 'assemble-new-part.md']),
  assembly: Object.freeze(['assemble.md', 'assemble-type-assembly.md', 'assemble-placing.md']),
  both: Object.freeze(['assemble.md', 'assemble-type-both.md', 'assemble-new-part.md', 'assemble-placing.md']),
});

/** The text on fits and fasteners. It follows the texts of an assembly run, or the guide. */
export const FIT_TEXT_FILE = 'fit.md';

/** The text on render materials. It follows the text on fits, in a run that asks for materials. */
export const MATERIALS_TEXT_FILE = 'materials.md';

/** The example list with materials. It follows the other examples in a run that asks for materials. */
export const MATERIALS_EXAMPLE_FILE = 'lamp-base.md';

/**
 * The line after the description that says whether the list makes render materials. Every
 * prompt has one of the two: the syntax reference describes materials in every run, so a
 * run that wants none says so.
 */
export const MATERIALS_LINES = Object.freeze({
  wanted: 'Materials: wanted. Declare them in the # Document block and set them, as the materials guide says.',
  none: 'Materials: none. Do not declare or set a material.',
});

/** The line after the description that says how the parts are made, by `process`. */
export const MADE_BY_LINES = Object.freeze({
  fdm: 'Made by: FDM printing',
  resin: 'Made by: resin printing',
});

/**
 * Whether a run sends the text on fits and fasteners: always when an assembly run designs
 * a part (`type` model or both), and in any run that says the parts are printed.
 *
 * @param {object} run
 * @param {boolean} [run.assemble] true for an assembly run
 * @param {'model' | 'assembly' | 'both'} [run.type] the `type` of an assembly run
 * @param {'fdm' | 'resin' | 'none'} [run.process] how the parts are made
 */
export function sendsFitText({ assemble, type, process }) {
  if (assemble === true && (type === 'model' || type === 'both')) return true;
  return process === 'fdm' || process === 'resin';
}

/** The last line of every prompt. It repeats the rule for the answer. */
export const CLOSING_LINE =
  'Return the list and nothing else: no sentence before it, no sentence after it, no code fence around it.';

/** The last line of the prompt of a repair round. */
export const REPAIR_CLOSING_LINE =
  'Correct every error the parser reports, and each warning that a small change settles. Keep the rest of the list as it is. ' +
  'Return the whole corrected list, without the line numbers, and nothing else: no sentence before it, no sentence after it, no code fence around it.';

// How the text made from an input is named and wrapped, by the input's kind.
const INPUT_TEXTS = {
  svg: { tag: 'svg_source', title: (input) => `Source of input ${input.number}, the SVG drawing ${quoted(input.name)}:` },
  model3dm: { tag: 'model_inventory', title: (input) => `Inventory of input ${input.number}, the Rhino model ${quoted(input.name)}:` },
  mesh: { tag: 'model_inventory', title: (input) => `Inventory of input ${input.number}, the ${input.label} ${quoted(input.name)}:` },
  digest: { tag: 'file_digest', title: (input) => `Digest of input ${input.number}, the ${input.label} ${quoted(input.name)}:` },
};
const OTHER_TEXT = { tag: 'input_text', title: (input) => `Text made from input ${input.number}, ${quoted(input.name)}:` };

// The same for a part or a sketch of an assembly run, which is counted among its own kind.
const ASSEMBLY_TEXT_FORMS = {
  svg: { tag: 'svg_source', title: (what, input) => `Source of ${what}, the SVG drawing ${quoted(input.name)}:` },
  model3dm: { tag: 'model_inventory', title: (what, input) => `Inventory of ${what}, the Rhino model ${quoted(input.name)}:` },
  mesh: { tag: 'model_inventory', title: (what, input) => `Inventory of ${what}, the ${input.label} ${quoted(input.name)}:` },
  digest: { tag: 'file_digest', title: (what, input) => `Digest of ${what}, the ${input.label} ${quoted(input.name)}:` },
  list: { tag: 'list_part', title: (what, input) => `Text of ${what}, the list ${quoted(input.name)}:` },
};
const OTHER_ASSEMBLY_TEXT = { tag: 'input_text', title: (what, input) => `Text made from ${what}, ${quoted(input.name)}:` };

/** The sentence that tells the AI how the files reach it, by the way its tool takes them. */
export const HOW_FILES_ARRIVE = {
  // The AI opens each file itself, by the full path the prompt gives.
  open: (one) => `Open ${one ? 'the file' : 'every file'} named below with your file reading tool before you answer.`,
  // The AI tool attaches the files to the message.
  attached: (one) => `${one ? 'The file is' : 'The files are'} attached to this message. Look at ${one ? 'it' : 'every one of them'} before you answer.`,
  // The AI tool reads each @name from its working folder and puts it into the message.
  'at-names': (one) => `${one ? 'The file is' : 'Each file is'} given below by an @ name, which brings it into this message. Look at ${one ? 'it' : 'every one of them'} before you answer.`,
};

/**
 * Reads what every prompt holds: the guide of this tool, and the syntax reference and
 * the example lists of the repository the tool sits in. They are read where they are
 * kept, so there is one source and no copy to keep in step.
 *
 * An assembly run reads more: the texts of its `type`, which follow the guide, and for a
 * run that places parts the example list that imports. A run that sends the text on fits
 * and fasteners (see `sendsFitText`) reads it as `fit`. A run that asks for render materials
 * reads the text on materials as `materials`, and the example list with materials after the
 * other examples. Any other run reads what it always read, and its reference has none of
 * `assemble`, `fit` and `materials`.
 *
 * @param {object} machine
 * @param {{ readFileSync: Function }} machine.fs
 * @param {string} [machine.toolDir] the tool's folder; the repository is two folders up
 * @param {'model' | 'assembly' | 'both'} [machine.assemble] the `type` of an assembly run
 * @param {boolean} [machine.fit] true to read the text on fits and fasteners
 * @param {boolean} [machine.materials] true to read the text on render materials and its example
 * @returns {{ guide: string, syntax: string, examples: Array<{ name: string, text: string }>, assemble?: string, fit?: string,
 *   materials?: string }}
 */
export function loadReference({ fs, toolDir = TOOL_DIR, assemble, fit = false, materials = false }) {
  const repository = path.resolve(toolDir, '..', '..');
  const read = (file, what) => {
    try {
      return tidy(fs.readFileSync(file, 'utf8'));
    } catch {
      throw runError(
        `${what} was not found: ${file}\n` +
          'listModeling reads it from the repository it is part of. Run the tool from a complete copy of the repository.',
      );
    }
  };
  const examples = [
    ...EXAMPLE_FILES,
    ...(assemble === 'assembly' || assemble === 'both' ? [ASSEMBLY_EXAMPLE_FILE] : []),
    ...(materials ? [MATERIALS_EXAMPLE_FILE] : []),
  ];
  return {
    guide: read(path.join(toolDir, 'prompts', 'guide.md'), 'The guide for the AI'),
    ...(assemble === undefined
      ? {}
      : {
          assemble: ASSEMBLE_TEXTS[assemble]
            .map((name) => read(path.join(toolDir, 'prompts', name), `The text for an assembly run ${name}`).replace(/\s+$/, ''))
            .join('\n\n'),
        }),
    ...(fit ? { fit: read(path.join(toolDir, 'prompts', FIT_TEXT_FILE), 'The text on fits and fasteners').replace(/\s+$/, '') } : {}),
    ...(materials
      ? { materials: read(path.join(toolDir, 'prompts', MATERIALS_TEXT_FILE), 'The text on render materials').replace(/\s+$/, '') }
      : {}),
    syntax: read(path.join(repository, 'docs', 'syntax.md'), 'The syntax reference'),
    examples: examples.map((name) => ({
      name,
      text: read(path.join(repository, 'examples', name), `The example list ${name}`),
    })),
  };
}

/**
 * Builds the prompt for one run.
 *
 * Its parts, in order: the guide, the whole syntax reference, the example lists, the
 * inputs with the files to open and the text made from them, the person's description
 * word for word, the line that says how the parts are made when they are printed, the line
 * that says whether the list makes render materials, and the closing line. A reference that
 * was read with the text on materials (see `loadReference`) makes it a run that wants them.
 *
 * @param {object} parts
 * @param {ReturnType<typeof loadReference>} parts.reference
 * @param {{ folder: string, inputs: Array<object> }} parts.staging the result of `stageInputs`
 * @param {string} parts.description the person's own text, or an empty string
 * @param {'open' | 'attached' | 'at-names'} [parts.files] "open": the AI opens each file
 *   by its path in the staging folder with its own file tool. "attached": the AI tool
 *   attaches the files to the message, and the prompt names them only. "at-names": each
 *   file is written as `@name`, which the AI tool reads from its working folder.
 * @param {'fdm' | 'resin' | 'none'} [parts.process] how the parts are made; fdm and resin
 *   add a line after the description
 * @returns {string}
 */
export function buildPrompt({ reference, staging, description, files = 'open', process = 'none' }) {
  const sections = [
    referenceSections(reference),
    filesSection(reference, staging, files),
    descriptionSection(description, process, reference.materials !== undefined),
    CLOSING_LINE,
  ];
  return `${sections.join('\n\n')}\n`;
}

/**
 * Builds the prompt of a repair round: everything the first prompt held, then the list
 * with its line numbers and what the parser reports about it, and the request for the
 * whole corrected list. The AI starts fresh, so it is told all of it again.
 *
 * @param {object} parts
 * @param {ReturnType<typeof loadReference>} parts.reference
 * @param {{ folder: string, inputs: Array<object> }} parts.staging
 * @param {string} parts.description
 * @param {'open' | 'attached' | 'at-names'} [parts.files]
 * @param {'fdm' | 'resin' | 'none'} [parts.process]
 * @param {string} parts.list the list to correct
 * @param {string[]} parts.report what the parser reports, one line each, such as
 *   `error, line 16: Cannot read width 'wide'.`
 * @returns {string}
 */
export function buildRepairPrompt({ reference, staging, description, files = 'open', process = 'none', list, report }) {
  const lines = tidy(list).replace(/\s+$/, '').split('\n');
  const width = String(lines.length).length;
  const numbered = lines.map((line, index) => `${String(index + 1).padStart(width)} | ${line}`.trimEnd());

  const sections = [
    referenceSections(reference),
    filesSection(reference, staging, files),
    descriptionSection(description, process, reference.materials !== undefined),
    wrap(
      'list_to_correct',
      'List to correct\n\n' +
        'This list was written for the inputs above. Each line starts with its line number and a bar. They are there to find a line by, and are not part of the list.\n\n' +
        numbered.join('\n'),
    ),
    wrap('parser_report', `What the parser of List Modeling reports about that list\n\n${report.join('\n')}`),
    REPAIR_CLOSING_LINE,
  ];
  return `${sections.join('\n\n')}\n`;
}

/**
 * The parts of a prompt that are the same in every run: the guide, the reference and the
 * examples, each inside a tag of its own. In an assembly run the texts of its `type`
 * stand between the guide and the reference, and the text on fits and fasteners, when it
 * is sent, comes after them, so that its numbers are the last ones read. The text on
 * render materials, when it is sent, follows the text on fits.
 *
 * @param {ReturnType<typeof loadReference>} reference
 * @returns {string}
 */
export function referenceSections(reference) {
  return [
    wrap('guide', reference.guide),
    ...(reference.assemble === undefined ? [] : [wrap('assemble_guide', reference.assemble)]),
    ...(reference.fit === undefined ? [] : [wrap('fit_guide', reference.fit)]),
    ...(reference.materials === undefined ? [] : [wrap('materials_guide', reference.materials)]),
    wrap('syntax_reference', reference.syntax),
    ...reference.examples.map((example) => wrap('example_list', example.text, ` file="${example.name}"`)),
  ].join('\n\n');
}

// What the run was given: the inputs of one object, or the parts and the sketches of an
// assembly. A reference that was read for an assembly run says which.
function filesSection(reference, staging, files) {
  return reference.assemble === undefined ? inputsSection(staging, files) : assemblySections(staging, files);
}

// The parts of an assembly, then its sketches when it has any. Each part is another
// object, and is named by the file name a list writes after Import.
function assemblySections(staging, files) {
  const parts = staging.inputs.filter((input) => input.role !== 'sketch');
  const sketches = staging.inputs.filter((input) => input.role === 'sketch');

  const partsIntro =
    (parts.length === 1
      ? 'The part below is the one part of the assembly that was given.'
      : `The ${parts.length} parts below are the parts of the assembly. Each is a different object: a part is never another view of another part.`) +
    (sketches.length === 0 ? '' : ` ${sketches.length === 1 ? 'A sketch follows' : `${sketches.length} sketches follow`} after the parts.`);
  const sections = [groupSection({ tag: 'parts', title: 'Parts', word: 'Part', inputs: parts, intro: partsIntro, isPart: true, staging, files })];

  if (sketches.length > 0) {
    const sketchesIntro =
      `${sketches.length === 1 ? 'The file below is a sketch. It shows' : `The ${sketches.length} files below are sketches. They show`} ` +
      'the idea: how the parts might sit together, or what the thing to make might look like. ' +
      'A sketch is rough: where a size in it and a size of a part or of the description disagree, the sketch gives way.';
    sections.push(groupSection({ tag: 'sketches', title: 'Sketches', word: 'Sketch', inputs: sketches, intro: sketchesIntro, isPart: false, staging, files }));
  }
  return sections.join('\n\n');
}

// One group of files of an assembly run: its title, what it is, each file with what it is
// and how it reaches the AI, and the text made from each.
function groupSection({ tag, title, word, inputs, intro, isPart, staging, files }) {
  const fileCount = inputs.reduce((total, input) => total + input.files.length, 0);
  const lines = [title, '', intro];
  if (fileCount > 0) lines.push(HOW_FILES_ARRIVE[files](fileCount === 1));

  inputs.forEach((input, index) => {
    lines.push('', `${word} ${index + 1}: ${quoted(input.name)}, ${describeInput(input)}`);
    if (isPart) {
      lines.push(
        isImportable(input)
          ? `  This part can be imported. Its file name, which is what a list writes after Import, is ${input.name}`
          : '  This part cannot be imported.',
      );
    }
    for (const file of input.files) {
      const name = files === 'open' ? path.join(staging.folder, file.name) : files === 'at-names' ? `@${file.name}` : file.name;
      lines.push(`  File: ${name}`);
    }
  });

  inputs.forEach((input, index) => {
    if (input.text === undefined) return;
    const form = ASSEMBLY_TEXT_FORMS[input.kind] ?? OTHER_ASSEMBLY_TEXT;
    lines.push('', form.title(`${word.toLowerCase()} ${index + 1}`, input), wrap(form.tag, tidy(input.text)));
  });
  return wrap(tag, lines.join('\n'));
}

/**
 * Whether a part is a 3D model: a file a list can import. A Rhino model, a mesh, a STEP
 * file and a list are; a picture, a drawing, a PDF and a G-code file are not.
 *
 * @param {{ kind: string, extension: string }} input
 */
export function isImportable(input) {
  if (input.kind === 'model3dm' || input.kind === 'mesh' || input.kind === 'list') return true;
  return input.kind === 'digest' && (input.extension === '.step' || input.extension === '.stp');
}

function inputsSection(staging, files) {
  const count = staging.inputs.length;
  const fileCount = staging.inputs.reduce((total, input) => total + input.files.length, 0);

  const lines = ['Inputs', ''];
  lines.push(
    count === 1
      ? 'The input below shows the object to model.'
      : `The ${count} inputs below show one object, from different sides or in different forms. They are never different objects.`,
  );
  if (fileCount > 0) lines.push(HOW_FILES_ARRIVE[files](fileCount === 1));

  for (const input of staging.inputs) {
    lines.push('', `Input ${input.number}: ${quoted(input.name)}, ${describeInput(input)}`);
    for (const file of input.files) {
      const name = files === 'open' ? path.join(staging.folder, file.name) : files === 'at-names' ? `@${file.name}` : file.name;
      lines.push(`  File: ${name}`);
    }
  }

  for (const input of staging.inputs) {
    if (input.text === undefined) continue;
    const form = INPUT_TEXTS[input.kind] ?? OTHER_TEXT;
    lines.push('', form.title(input), wrap(form.tag, tidy(input.text)));
  }
  return wrap('inputs', lines.join('\n'));
}

// One sentence on what an input is and how it reaches the AI.
function describeInput(input) {
  const what = `${input.article} ${input.label}`;

  if (input.kind === 'model3dm' || input.kind === 'mesh') {
    const measured = 'Its inventory follows below as text. The numbers in it are measured from the model itself and are exact unless a line says otherwise.';
    return input.files.length > 0
      ? `${what}. ${measured} The files are pictures drawn from the model: from the top, the front and the right, and in perspective from the front right above.`
      : `${what}. It is given as text only. ${measured}`;
  }
  if (input.kind === 'digest') {
    return `${what}. It is given as text only: a digest of the numbers in it follows below. There is no picture of it, so the shape has to come from the other inputs and from the description.`;
  }
  if (input.kind === 'list') {
    return `${what}. Its text follows below: what that list builds is the part. It is built in the units the list itself names.`;
  }

  if (input.kind === 'svg') {
    return input.files.length > 0
      ? `${what}. Its source follows below as text, and the numbers in it are exact. The file is the same drawing as a picture.`
      : `${what}. It is given as text only: its source follows below, and the numbers in it are exact.`;
  }
  if (input.kind === 'pdf') {
    const pages = typeof input.pages === 'number' ? ` of ${input.pages === 1 ? '1 page' : `${input.pages} pages`}` : '';
    if (input.converter) return `${what}${pages}, given here as one picture for each page.`;
    return typeof input.pages === 'number' && input.pages > 1
      ? `${what}${pages}. Read every page; if your tool takes a range of pages, read range after range until you have them all.`
      : `${what}${pages}.`;
  }
  return `${what}.`;
}

// The description, and after it the line that says how the parts are made when they are
// printed, and the line that says whether render materials are wanted.
function descriptionSection(description, process, materials) {
  const madeBy = MADE_BY_LINES[process];
  const text = tidy(description).trim();
  const sections =
    text === ''
      ? [wrap('description_from_the_person', 'Description from the person\n\nThe person gave no description. Work from the inputs alone.')]
      : [
          wrap('description_from_the_person', `Description from the person\n\n${text}`),
          'The sizes and facts in that description win over what a picture seems to show.',
        ];
  if (madeBy !== undefined) sections.push(madeBy);
  sections.push(materials ? MATERIALS_LINES.wanted : MATERIALS_LINES.none);
  return sections.join('\n\n');
}

/** A text inside a tag of its own, which is how every part of a prompt is told apart. */
export function wrap(tag, text, attributes = '') {
  return `<${tag}${attributes}>\n${text.replace(/\s+$/, '')}\n</${tag}>`;
}

/** A name as the person wrote it, safe to put on one line. */
export function quoted(name) {
  return `"${name.replace(/[\u0000-\u001f"]+/g, ' ').replace(/ {2,}/g, ' ').trim()}"`;
}

/** One form for every text that goes into a prompt: no byte order mark, plain line ends. */
export function tidy(text) {
  const start = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  return text.slice(start).replace(/\r\n?/g, '\n');
}
