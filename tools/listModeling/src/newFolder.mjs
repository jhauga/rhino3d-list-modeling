// --new: makes a config folder, ready for --config. The folder gets an empty folder img
// for the pictures and a prompt.md that is filled in from the saved settings and from what
// else is on the command line.
//
// --new always wins: whatever else is given, the call makes one folder and ends. Nothing
// is sent to an AI and nothing is saved. A value that cannot be used gives a warning, its
// line is left empty, and the folder is made all the same.

import path from 'node:path';

import { USAGE } from './cli.mjs';
import { PROMPT_FILE_NAME, parsePromptFile } from './configFolder.mjs';
import { EXIT, usageError } from './errors.mjs';
import { looksLikePatternOrFolder } from './expandImages.mjs';
import { SUPPORTED_EXTENSIONS } from './inputs.mjs';
import { NO_TIME_LIMIT, meansStandardOutput, parseAiTool, parseEffort, resolvePath } from './resolve.mjs';

/** The folder for the pictures that a new config folder gets. */
export const IMAGE_FOLDER_NAME = 'img';

/**
 * Runs `--new <folder-name> [options]` and returns the exit code.
 *
 * @param {object} flags the result of `parseCommandLine`, with `newFolders` not empty
 * @param {Record<string, string>} saved the saved settings: `aiTool`, `model`, `effort`
 * @param {object} io the machine of the run, as `run()` builds it
 * @returns {number}
 */
export function newFolder(flags, saved, io) {
  const warn = (text) => io.stderr.write(`Warning: ${text}\n`);
  const note = (text) => io.stderr.write(`Note: ${text}\n`);
  const paths = io.platform === 'win32' ? path.win32 : path.posix;

  // ---- the name ----------------------------------------------------------------------
  if (flags.newFolders.length > 1) {
    throw usageError(`--new is given ${flags.newFolders.length} times. One call makes one folder.\nUsage: ${USAGE.new}`);
  }
  const name = flags.newFolders[0];
  if (name === '') throw usageError(`--new needs a folder name.\nUsage: ${USAGE.new}`);

  const folder = resolvePath(name, io.cwd, io);
  switch (kindOf(folder, io.fs)) {
    case 'folder':
      throw usageError(
        `The folder exists already: ${folder}\n` +
          '--new never writes into a folder that is there. Give another name, or remove the folder first.',
      );
    case 'none':
      break;
    default:
      throw usageError(`A file of that name exists already: ${folder}\n--new makes a folder, so the name has to be free.`);
  }

  // ---- what the prompt.md holds --------------------------------------------------------
  const problems = new Set(flags.problems.map((problem) => problem.option));

  // An option that was given and turned down leaves its line empty. A saved setting fills
  // in only for an option that was not given at all.
  const aiTool = chosen(flags.aiTool, saved.aiTool, parseAiTool, (word) => {
    warn(`"${word}" is not an AI tool the command knows, so the ai-tool line is left empty.`);
  });
  const model = flags.model ?? saved.model ?? '';
  // An effort is written in its plain form: "xhigh" becomes "extra".
  const effort = chosen(flags.effort, saved.effort, parseEffort, (word) => {
    warn(`"${word}" is not an effort the command knows, so the effort line is left empty.`);
  });

  // A time limit is written as a number of seconds, or as none.
  let timeout = '';
  const timeoutProblem = flags.problems.find((problem) => problem.option === 'timeout');
  if (timeoutProblem) {
    warn(`${timeoutProblem.message} The timeout line is left empty.`);
  } else if (flags.timeoutSeconds !== undefined) {
    timeout = flags.timeoutSeconds === NO_TIME_LIMIT ? 'none' : String(flags.timeoutSeconds);
  }

  const images = [];
  for (const image of flags.images) {
    if (image === '') {
      warn('An image path is empty and is left out.');
    } else if (!looksLikePatternOrFolder(image) && paths.extname(image) !== '' && !SUPPORTED_EXTENSIONS.includes(paths.extname(image).toLowerCase())) {
      warn(`${image} is a ${paths.extname(image).toLowerCase()} file, which is not supported, so it is left out.`);
    } else {
      images.push(image);
    }
  }

  let output = '';
  if (problems.has('list-file')) {
    warn('--list-file and --output mean the same and are given with different values, so the output line is left empty.');
  } else if (flags.listFile !== undefined && !meansStandardOutput(flags.listFile)) {
    output = flags.listFile;
  }

  const prompt = flags.prompt ?? '';

  for (const option of noPlaceInAPromptFile(flags, problems)) {
    warn(`${option} has no place in a prompt.md and is left out.`);
  }
  // A new prompt.md is never one of an assembly: that is a choice for the person to make.
  if (flags.assemble !== undefined) {
    warn('--assemble has no place in a new prompt.md, which starts with assemble: false. Change the line by hand for an assembly.');
  }
  // Nor is how the parts are made: a new prompt.md has no process line.
  if (flags.process !== undefined || problems.has('process')) {
    warn('--process has no place in a new prompt.md and is left out. Add a line such as "- process: fdm" by hand when the parts must fit.');
  }

  // Whether the list also makes render materials: the line is always written, and says
  // true only when --create-materials is given.
  const values = { aiTool, model, effort, timeout, images, output, prompt, createMaterials: flags.createMaterials === true };
  const text = promptFileText(titleOf(paths.basename(folder)), values);
  for (const key of keysThatReadBackDifferently(text, values)) {
    warn(`The ${key} line of the prompt.md does not read back the way it was given. Look at it before you use the folder.`);
  }

  // ---- the folder -----------------------------------------------------------------------
  const file = paths.join(folder, PROMPT_FILE_NAME);
  try {
    io.fs.mkdirSync(paths.join(folder, IMAGE_FOLDER_NAME), { recursive: true });
    io.fs.writeFileSync(file, text, 'utf8');
  } catch (error) {
    // Nothing half made is left behind. The folder was not there before this call.
    try {
      io.fs.rmSync(folder, { recursive: true, force: true });
    } catch {
      // What is left is said in the message below.
    }
    throw usageError(`The folder could not be made (${folder}): ${error.message}`);
  }

  // A prompt.md reads a relative path from its own folder, and the pictures are often not there yet.
  const isRelative = (written) => !paths.isAbsolute(written) && written !== '~' && !written.startsWith('~/') && !written.startsWith('~\\');
  if ([...images, ...(output === '' ? [] : [output])].some(isRelative)) {
    note(
      'a relative path in the prompt.md is read from the new folder, not from the folder you are in. ' +
        'Put the files there, for example in img, or write full paths.',
    );
  }

  io.stdout.write(
    `Made ${folder}\n` +
      `  ${IMAGE_FOLDER_NAME.padEnd(13)}put the pictures and drawings here\n` +
      `  ${PROMPT_FILE_NAME.padEnd(13)}the settings of the run\n` +
      `Next: listModeling --config "${name}"\n`,
  );
  return EXIT.ok;
}

/**
 * The title of a new prompt.md: the folder's name as words. The name is split at spaces,
 * hyphens and underscores, and where a lower case letter is followed by a capital; each
 * word then starts with a capital. `imageModel` gives `Image Model`.
 *
 * @param {string} folderName the last part of the folder's path
 * @returns {string}
 */
export function titleOf(folderName) {
  const words = folderName
    .replace(/([\p{Ll}])(\p{Lu})/gu, '$1 $2')
    .split(/[\s_-]+/u)
    .filter((word) => word !== '')
    .map((word) => word[0].toUpperCase() + word.slice(1));
  return words.length > 0 ? words.join(' ') : folderName;
}

/**
 * The text of a prefilled prompt.md. A value that is not there leaves its line with
 * nothing after the colon. No line ends in a space, and the text ends with one newline.
 * The line `timeout` comes after `effort`, empty unless --timeout gave a value, so that
 * the key can be seen. The line `assemble: false` is always there: a new folder is for a
 * list from pictures until its owner says otherwise. The lines `sketch` and `type` belong
 * to an assembly and are not written. The line `create-materials` follows, for the same
 * reason: `false` unless --create-materials is given.
 *
 * @param {string} title
 * @param {{ aiTool: string, model: string, effort: string, timeout?: string, images: string[], output: string, prompt: string,
 *   createMaterials?: boolean }} values
 * @returns {string}
 */
export function promptFileText(title, { aiTool, model, effort, timeout = '', images, output, prompt, createMaterials = false }) {
  const line = (key, value) => (value === '' ? `- ${key}:` : `- ${key}: ${value}`);
  const quoted = (value) => (value === '' ? '' : `"${value}"`);

  const lines = [
    `# ${title}`,
    '',
    line('ai-tool', aiTool),
    line('model', model),
    line('effort', effort),
    line('timeout', timeout),
    '- assemble: false',
    `- create-materials: ${createMaterials === true}`,
    '- image:',
  ];
  for (const image of images) lines.push(`  - "${image}"`);
  lines.push(line('output', quoted(output)));

  // A prompt of several lines goes on the lines nested under its key.
  const promptLines = prompt.split(/\r?\n/).map((part) => part.trimEnd());
  if (promptLines.length > 1) {
    lines.push('- prompt:', ...promptLines.map((part) => (part === '' ? '' : `  ${part}`)));
  } else {
    lines.push(line('prompt', quoted(prompt)));
  }
  return `${lines.join('\n')}\n`;
}

// The keys whose value, read from the text as a run would read it, is not what was meant.
function keysThatReadBackDifferently(text, values) {
  const read = parsePromptFile(text).values;
  const same = (first, second) => (first ?? '') === (second ?? '');
  const keys = [];
  if (!same(read.aiTool, values.aiTool)) keys.push('ai-tool');
  if (!same(read.model, values.model)) keys.push('model');
  if (!same(read.effort, values.effort)) keys.push('effort');
  if (!same(read.timeout, values.timeout)) keys.push('timeout');
  if (read.assemble !== 'false') keys.push('assemble');
  if (read.createMaterials !== String(values.createMaterials === true)) keys.push('create-materials');
  const images = read.images ?? [];
  if (images.length !== values.images.length || images.some((image, index) => image !== values.images[index])) keys.push('image');
  if (!same(read.output, values.output)) keys.push('output');
  if (!same(read.prompt, values.prompt.split(/\r?\n/).map((part) => part.trimEnd()).join('\n'))) keys.push('prompt');
  return keys;
}

// The value of a line: the option when it is given and can be used, the saved setting when
// the option is not given, and nothing otherwise. A saved setting that cannot be used is
// left out without a word; a run that reads it says so.
function chosen(given, saved, parse, turnedDown) {
  if (given !== undefined) {
    if (given === '') return '';
    try {
      return parse(given);
    } catch {
      turnedDown(given);
      return '';
    }
  }
  if (!saved) return '';
  try {
    return parse(saved);
  } catch {
    return '';
  }
}

// The options on the line that a prompt.md has no key for, in the order of the help.
function noPlaceInAPromptFile(flags, problems) {
  const options = [];
  if (flags.config !== undefined) options.push('--config');
  if (flags.run !== undefined) options.push('--run');
  if (flags.assemblyReport !== undefined) options.push('--assembly-report');
  if (flags.resolve !== undefined) options.push('--resolve');
  if (flags.close) options.push('--close');
  if (!flags.check) options.push('--no-check');
  if (flags.repairRounds !== undefined || problems.has('repair-rounds')) options.push('--repair-rounds');
  if (flags.dryRun) options.push('--dry-run');
  return options;
}

// "file", "folder", or "none" when there is nothing of that name.
function kindOf(target, fs) {
  try {
    return fs.statSync(target).isDirectory() ? 'folder' : 'file';
  } catch {
    return 'none';
  }
}
