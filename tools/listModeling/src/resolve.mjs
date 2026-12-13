// Decides what one run uses. Value by value, the first of these wins: a flag on the command
// line, the config folder's prompt.md, the saved settings, the default.

import path from 'node:path';

import { usageError } from './errors.mjs';

/** The AI tools the command knows, in the order they are looked for when none is chosen. */
export const AI_TOOL_NAMES = Object.freeze(['claude', 'codex', 'copilot', 'gemini']);

/** The effort levels, as the person writes them. */
export const EFFORT_LEVELS = Object.freeze(['low', 'medium', 'high', 'extra', 'max']);

/** What a run uses when nothing says otherwise. */
export const DEFAULTS = Object.freeze({
  // How long one AI call may take.
  timeoutSeconds: 900,
  // How long Rhino may take to build and save a list for --run.
  runTimeoutSeconds: 300,
  // How often a list with errors goes back to the AI.
  repairRounds: 1,
});

/** One line that shows how to choose the AI tool, the model and the effort. */
export const GETTING_STARTED =
  'Getting started: listModeling -a claude -m opus5.5 -e extra   (saves the AI tool, model and effort)';

// Other spellings of "extra".
const EXTRA_SPELLINGS = new Set(['extra', 'xhigh', 'extrahigh']);

/**
 * Reads an effort word, whatever its spelling, as one of EFFORT_LEVELS.
 *
 * @param {string} word for example "extra", "xhigh", "X-High" or "extra high"
 * @param {string} [from] where the word was written, for the error message ("in the prompt.md")
 * @returns {string}
 */
export function parseEffort(word, from) {
  const compact = word.trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (EXTRA_SPELLINGS.has(compact)) return 'extra';
  if (EFFORT_LEVELS.includes(compact)) return compact;
  throw usageError(`Unknown effort "${word}"${suffix(from)}. Use ${orList(EFFORT_LEVELS)}.`);
}

/**
 * Checks that a name is one of the AI tools the command knows.
 *
 * @param {string} name
 * @param {string} [from] where the name was written, for the error message
 * @returns {string} the name in lower case
 */
export function parseAiTool(name, from) {
  const lower = name.trim().toLowerCase();
  if (AI_TOOL_NAMES.includes(lower)) return lower;
  throw usageError(`Unknown AI tool "${name}"${suffix(from)}. Use ${orList(AI_TOOL_NAMES)}.`);
}

/**
 * True when a value written for the list file means standard output: nothing, or the word
 * "stdout" in any case.
 *
 * @param {string | undefined} value
 */
export function meansStandardOutput(value) {
  return value === undefined || value.trim() === '' || value.trim().toLowerCase() === 'stdout';
}

/**
 * Makes a path complete. A relative path starts at `base`, `~` at its start is the home
 * folder, and on Windows both slashes work.
 *
 * @param {string} text the path as written
 * @param {string} base the folder a relative path starts at
 * @param {{ homedir: string, platform: string }} machine
 * @returns {string}
 */
export function resolvePath(text, base, { homedir, platform }) {
  const paths = platform === 'win32' ? path.win32 : path.posix;
  let written = text;
  if (written === '~') {
    written = homedir;
  } else if (written.startsWith('~/') || (platform === 'win32' && written.startsWith('~\\'))) {
    written = paths.join(homedir, written.slice(2));
  }
  return paths.resolve(base, written);
}

/**
 * Merges the command line, the config folder and the saved settings into one request.
 *
 * @param {object} sources
 * @param {object} sources.flags the result of `parseCommandLine`
 * @param {object} [sources.config] what a config folder's prompt.md gave, its paths already complete
 * @param {string} [sources.configFile] the prompt.md that was read, for messages
 * @param {string} [sources.configFolder] the folder of that prompt.md, where its relative paths start
 * @param {Record<string, string>} [sources.saved] the saved settings
 * @param {string} [sources.savedFile] the settings file, for messages
 * @param {string} sources.cwd the folder a relative path on the command line starts at
 * @param {string} sources.homedir
 * @param {string} sources.platform
 * @param {(name: string) => string | null} sources.findProgram finds a program on PATH
 * @returns {object} the request: aiTool, model, effort (each `{ value, source }`), images,
 *   imageSources, listFile (null for standard output), prompt, timeoutSeconds, repairRounds,
 *   check, dryRun, notes. `images` are the paths as written, made complete; `imageSources`
 *   holds each as written with the folder it starts at, which is what `expandImages` reads
 *   to turn a pattern or a folder into files
 */
export function resolveRequest({
  flags,
  config = {},
  configFile,
  configFolder,
  saved = {},
  savedFile,
  cwd,
  homedir,
  platform,
  findProgram,
}) {
  const notes = [];
  const machine = { homedir, platform };
  const places = {
    flag: 'on the command line',
    config: configFile ? `in the prompt.md (${configFile})` : 'in the prompt.md',
    saved: savedFile ? `in the saved settings (${savedFile})` : 'in the saved settings',
  };

  const aiTool = firstOf('aiTool', flags, config, saved);
  if (aiTool.value !== undefined) {
    aiTool.value = parseAiTool(aiTool.value, places[aiTool.source]);
  } else {
    const found = AI_TOOL_NAMES.find((name) => findProgram(name));
    if (!found) {
      throw usageError(
        `No AI command line tool was found. Install one of ${AI_TOOL_NAMES.join(', ')}, ` +
          `or name the one to use with --ai-tool.\n${GETTING_STARTED}`,
      );
    }
    aiTool.value = found;
    aiTool.source = 'default';
    notes.push(`No AI tool is chosen, so the first one found is used: ${found}.`);
  }

  const model = firstOf('model', flags, config, saved);

  const effort = firstOf('effort', flags, config, saved);
  if (effort.value !== undefined) effort.value = parseEffort(effort.value, places[effort.source]);

  let images;
  let imageSources;
  if (flags.images.length > 0) {
    images = flags.images.map((written) => resolvePath(written, cwd, machine));
    imageSources = flags.images.map((written) => ({ written, base: cwd }));
  } else {
    images = config.images ?? [];
    // A prompt.md's paths start at its own folder. Without the written form, the complete
    // paths stand in for it.
    imageSources = (config.imagesWritten ?? images).map((written) => ({ written, base: configFolder ?? cwd }));
  }
  if (images.length === 0) {
    throw usageError(
      configFile
        ? `No image was given: the prompt.md names none (${configFile}), and none is on the command line.`
        : 'No image was given. Write its path after the command, or use --image.',
    );
  }

  let listFile = null;
  if (flags.listFile !== undefined) {
    if (!meansStandardOutput(flags.listFile)) listFile = resolvePath(flags.listFile, cwd, machine);
  } else if (config.output) {
    listFile = config.output;
  }

  return {
    aiTool,
    model,
    effort,
    images,
    imageSources,
    listFile,
    prompt: flags.prompt ?? config.prompt ?? '',
    timeoutSeconds: flags.timeoutSeconds ?? DEFAULTS.timeoutSeconds,
    repairRounds: flags.repairRounds ?? DEFAULTS.repairRounds,
    check: flags.check,
    dryRun: flags.dryRun,
    notes,
  };
}

/**
 * Says where a resolved value came from, for the dry run.
 *
 * @param {string} source "flag", "config", "saved" or "default"
 */
export function sourceText(source) {
  switch (source) {
    case 'flag':
      return 'from the command line';
    case 'config':
      return 'from the prompt.md';
    case 'saved':
      return 'from the saved settings';
    default:
      return 'the default';
  }
}

// The first source that says anything about a key. A flag that is given but empty means
// "none for this run": the search stops there and the value stays undefined.
function firstOf(key, flags, config, saved) {
  if (flags[key] !== undefined) return { value: flags[key] === '' ? undefined : flags[key], source: 'flag' };
  if (config[key]) return { value: config[key], source: 'config' };
  if (saved[key]) return { value: saved[key], source: 'saved' };
  return { value: undefined, source: 'default' };
}

function suffix(from) {
  return from ? ` ${from}` : '';
}

function orList(words) {
  return `${words.slice(0, -1).join(', ')} or ${words[words.length - 1]}`;
}
