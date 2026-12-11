// Builds the text that is sent to the AI tool: the guide, the syntax reference, three
// example lists, the inputs of this run and the person's description.

import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { runError } from './errors.mjs';

/** The tool's own folder, found from this file and never from the current folder. */
export const TOOL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The example lists that go into every prompt, in this order. */
export const EXAMPLE_FILES = Object.freeze(['bracket.md', 'plate-with-feet.md', 'knob-and-spring.md']);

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

// The sentence that tells the AI how the files reach it, by the way its tool takes them.
const HOW_FILES_ARRIVE = {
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
 * @param {object} machine
 * @param {{ readFileSync: Function }} machine.fs
 * @param {string} [machine.toolDir] the tool's folder; the repository is two folders up
 * @returns {{ guide: string, syntax: string, examples: Array<{ name: string, text: string }> }}
 */
export function loadReference({ fs, toolDir = TOOL_DIR }) {
  const repository = path.resolve(toolDir, '..', '..');
  const read = (file, what) => {
    try {
      return tidy(fs.readFileSync(file, 'utf8'));
    } catch {
      throw runError(
        `${what} was not found: ${file}\n` +
          'listFromImage reads it from the repository it is part of. Run the tool from a complete copy of the repository.',
      );
    }
  };
  return {
    guide: read(path.join(toolDir, 'prompts', 'guide.md'), 'The guide for the AI'),
    syntax: read(path.join(repository, 'docs', 'syntax.md'), 'The syntax reference'),
    examples: EXAMPLE_FILES.map((name) => ({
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
 * word for word, and the closing line.
 *
 * @param {object} parts
 * @param {ReturnType<typeof loadReference>} parts.reference
 * @param {{ folder: string, inputs: Array<object> }} parts.staging the result of `stageInputs`
 * @param {string} parts.description the person's own text, or an empty string
 * @param {'open' | 'attached' | 'at-names'} [parts.files] "open": the AI opens each file
 *   by its path in the staging folder with its own file tool. "attached": the AI tool
 *   attaches the files to the message, and the prompt names them only. "at-names": each
 *   file is written as `@name`, which the AI tool reads from its working folder.
 * @returns {string}
 */
export function buildPrompt({ reference, staging, description, files = 'open' }) {
  const sections = [
    referenceSections(reference),
    inputsSection(staging, files),
    descriptionSection(description),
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
 * @param {string} parts.list the list to correct
 * @param {string[]} parts.report what the parser reports, one line each, such as
 *   `error, line 16: Cannot read width 'wide'.`
 * @returns {string}
 */
export function buildRepairPrompt({ reference, staging, description, files = 'open', list, report }) {
  const lines = tidy(list).replace(/\s+$/, '').split('\n');
  const width = String(lines.length).length;
  const numbered = lines.map((line, index) => `${String(index + 1).padStart(width)} | ${line}`.trimEnd());

  const sections = [
    referenceSections(reference),
    inputsSection(staging, files),
    descriptionSection(description),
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
 * examples, each inside a tag of its own.
 *
 * @param {ReturnType<typeof loadReference>} reference
 * @returns {string}
 */
export function referenceSections(reference) {
  return [
    wrap('guide', reference.guide),
    wrap('syntax_reference', reference.syntax),
    ...reference.examples.map((example) => wrap('example_list', example.text, ` file="${example.name}"`)),
  ].join('\n\n');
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

function descriptionSection(description) {
  const text = tidy(description).trim();
  if (text === '') {
    return wrap('description_from_the_person', 'Description from the person\n\nThe person gave no description. Work from the inputs alone.');
  }
  return [
    wrap('description_from_the_person', `Description from the person\n\n${text}`),
    'The sizes and facts in that description win over what a picture seems to show.',
  ].join('\n\n');
}

function wrap(tag, text, attributes = '') {
  return `<${tag}${attributes}>\n${text.replace(/\s+$/, '')}\n</${tag}>`;
}

// A name as the person wrote it, safe to put on one line.
function quoted(name) {
  return `"${name.replace(/[\u0000-\u001f"]+/g, ' ').replace(/ {2,}/g, ' ').trim()}"`;
}

// One form for every text that goes into a prompt: no byte order mark, plain line ends.
function tidy(text) {
  const start = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  return text.slice(start).replace(/\r\n?/g, '\n');
}
