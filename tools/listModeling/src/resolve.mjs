// Decides what one run uses. Value by value, the first of these wins: a flag on the command
// line, the config folder's prompt.md, the saved settings, the default. The time limit, the
// process and create-materials are never saved, so they come from the first two or the
// default.

import path from 'node:path';

import { NEEDS_A_MODEL, readAssemble, readType } from './assemble.mjs';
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
  // How often the lists of a resolve entry that failed a check go back to the AI. They are
  // checked in Rhino too (built, compared, placed), so they fail more often than a list alone.
  resolveRepairRounds: 3,
});

/** The time limit "none": the run waits for as long as it takes. */
export const NO_TIME_LIMIT = 0;

/** What a time limit may be, for the messages that turn one down. */
export const TIME_LIMIT_WORDS = 'a number of seconds above 0, or none';

/**
 * Reads a time limit as written with --timeout or on the timeout line of a prompt.md: a
 * number of seconds above 0, or the word "none" in any case for no limit.
 *
 * @param {string} written
 * @returns {number | null} the seconds, NO_TIME_LIMIT for none, or null when it is neither
 */
export function readTimeLimit(written) {
  const text = written.trim();
  if (text.toLowerCase() === 'none') return NO_TIME_LIMIT;
  const number = Number(text);
  return text !== '' && Number.isFinite(number) && number > 0 ? number : null;
}

/**
 * A time limit in words: "900 seconds", "1 second", or "none, no limit".
 *
 * @param {number} seconds
 */
export function timeLimitText(seconds) {
  if (seconds === NO_TIME_LIMIT) return 'none, no limit';
  return `${seconds} ${seconds === 1 ? 'second' : 'seconds'}`;
}

/** How the parts of a run are made, as `process` and --process take it. */
export const PROCESSES = Object.freeze(['fdm', 'resin', 'none']);

/** What a process may be, for the messages that turn one down. */
export const PROCESS_WORDS = 'fdm, resin or none';

/**
 * Reads how the parts are made, as written with --process or on the process line of a
 * prompt.md: fdm, resin or none, in any case.
 *
 * @param {string} written
 * @returns {'fdm' | 'resin' | 'none' | null} null when it is none of the three
 */
export function readProcess(written) {
  const word = written.trim().toLowerCase();
  return PROCESSES.includes(word) ? word : null;
}

/** What the status line of an assembly report takes. */
export const STATUS_WORDS = Object.freeze(['reset', 'open', 'resolved']);

/**
 * Reads the status line of an assembly report: reset, open or resolved, in any case.
 *
 * @param {string} written
 * @returns {'reset' | 'open' | 'resolved' | null} null when it is none of the three
 */
export function readStatus(written) {
  const word = written.trim().toLowerCase();
  return STATUS_WORDS.includes(word) ? word : null;
}

/** What the do line of an assembly report takes. */
export const DO_WORDS = Object.freeze(['3d-printing']);

// The other ways to write each word of DO_WORDS, as they are compared: in lower case,
// without spaces, hyphens and underscores.
const DO_SPELLINGS = new Map([
  ['3dprinting', '3d-printing'],
  ['3dprint', '3d-printing'],
  ['printing', '3d-printing'],
]);

/**
 * Reads the do line of an assembly report: 3d-printing, also written 3d-print, 3dprinting,
 * 3d printing or printing, in any case.
 *
 * @param {string} written
 * @returns {'3d-printing' | null} null when it is none of these
 */
export function readDo(written) {
  return DO_SPELLINGS.get(written.trim().toLowerCase().replace(/[\s_-]+/g, '')) ?? null;
}

/**
 * Reads a switch of an assembly report, such as the script line: true or yes, false or no,
 * in any case.
 *
 * @param {string} written
 * @returns {boolean | null} null when it is none of the four
 */
export function readSwitch(written) {
  const word = written.trim().toLowerCase();
  if (word === 'true' || word === 'yes') return true;
  if (word === 'false' || word === 'no') return false;
  return null;
}

/** The kind of script each ending of a script's name makes; a name with no ending is sh. */
export const SCRIPT_KINDS = Object.freeze({ '.bat': 'cmd', '.cmd': 'cmd', '.sh': 'sh', '': 'sh' });

/** The endings a script's name may have, for the messages that turn one down. */
export const SCRIPT_ENDING_WORDS = '.bat, .cmd or .sh, or no ending';

/**
 * The kind of script a name makes, by its ending: cmd for .bat and .cmd, sh for .sh or no
 * ending. Either slash may part the folders of the name.
 *
 * @param {string} name
 * @returns {'cmd' | 'sh' | null} null for any other ending
 */
export function scriptKind(name) {
  const last = name.split(/[\\/]/).pop() ?? '';
  const dot = last.lastIndexOf('.');
  const ending = dot <= 0 ? '' : last.slice(dot).toLowerCase();
  return SCRIPT_KINDS[ending] ?? null;
}

/**
 * The name of the script a report's run writes when the report gives none: a batch file
 * on Windows, a shell script elsewhere.
 *
 * @param {string} platform
 */
export function defaultScriptName(platform) {
  return platform === 'win32' ? 'assemblyReport.bat' : 'assemblyReport.sh';
}

/**
 * The material of a part to size that names none: resin when the parts are made of resin,
 * PLA otherwise.
 *
 * @param {string | undefined} processName fdm, resin or none
 */
export function defaultMaterial(processName) {
  return processName === 'resin' ? 'resin' : 'pla';
}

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
 *   imageSources, listFile (null for standard output), prompt, timeoutSeconds
 *   (NO_TIME_LIMIT for none), timeoutSource, process (fdm, resin or none), processSource,
 *   createMaterials (whether the list also makes render materials), createMaterialsSource,
 *   repairRounds, check, dryRun, notes. `images` are the paths as written, made complete; `imageSources`
 *   holds each as written with the folder it starts at, which is what `expandImages` reads
 *   to turn a pattern or a folder into files. An assembly run (--assemble, or
 *   `assemble: true` in the prompt.md) also has `assemble: true`, `type` (model, assembly
 *   or both) and `sketchSources`, in the form of `imageSources`; any other run has none
 *   of the three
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

  // An assembly run: --assemble on the command line, or `assemble: true` in the prompt.md.
  // The option wins over a prompt.md that says false. Without either, the run is the one it
  // always was, and the lines that belong to an assembly are skipped with a note each.
  const assemble = readAssemble(config.assemble, places.config) || flags.assemble !== undefined;
  const assembly = {};
  if (assemble) {
    assembly.assemble = true;
    assembly.type = readType(config.type, places.config);
    assembly.sketchSources = (config.sketchesWritten ?? []).map((written) => ({ written, base: configFolder ?? cwd }));
  } else {
    if (config.sketchesWritten?.length > 0) notes.push('sketch is used with assemble: true or --assemble only. It was skipped.');
    if (config.type) notes.push('type is used with assemble: true or --assemble only. It was skipped.');
  }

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
    if (assemble) {
      throw usageError(`${NEEDS_A_MODEL} ${configFile ? `The prompt.md names no file under image (${configFile}).` : 'No file is named under image.'}`);
    }
    throw usageError(
      configFile
        ? `No image was given: the prompt.md names none (${configFile}), and none is on the command line.`
        : 'No image was given. Write its path after the command, or use --image.',
    );
  }

  // How long one AI call may take: --timeout, then the prompt.md, then the default. The
  // value of the prompt.md is read only when it is the one used, as the effort is.
  let timeout = { value: DEFAULTS.timeoutSeconds, source: 'default' };
  if (flags.timeoutSeconds !== undefined) {
    timeout = { value: flags.timeoutSeconds, source: 'flag' };
  } else if (config.timeout) {
    const seconds = readTimeLimit(config.timeout);
    if (seconds === null) {
      throw usageError(`The timeout "${config.timeout}" ${places.config} cannot be used. Write ${TIME_LIMIT_WORDS}.`);
    }
    timeout = { value: seconds, source: 'config' };
  }

  // How the parts are made: --process, then the prompt.md, then none. It is never saved.
  let processChoice = { value: 'none', source: 'default' };
  if (flags.process !== undefined) {
    processChoice = { value: flags.process, source: 'flag' };
  } else if (config.process) {
    const name = readProcess(config.process);
    if (name === null) {
      throw usageError(`The process "${config.process}" ${places.config} cannot be used. Write ${PROCESS_WORDS}.`);
    }
    processChoice = { value: name, source: 'config' };
  }

  // Whether the list also makes render materials: --create-materials, then the prompt.md,
  // then no. The option only turns it on. It is never saved, and the line of the prompt.md
  // is read only when it is the one used.
  let createMaterials = { value: false, source: 'default' };
  if (flags.createMaterials === true) {
    createMaterials = { value: true, source: 'flag' };
  } else if (config.createMaterials) {
    const wanted = readSwitch(config.createMaterials);
    if (wanted === null) {
      throw usageError(`create-materials ${places.config} is "${config.createMaterials}". Write true or false.`);
    }
    createMaterials = { value: wanted, source: 'config' };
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
    timeoutSeconds: timeout.value,
    timeoutSource: timeout.source,
    process: processChoice.value,
    processSource: processChoice.source,
    createMaterials: createMaterials.value,
    createMaterialsSource: createMaterials.source,
    repairRounds: flags.repairRounds ?? DEFAULTS.repairRounds,
    check: flags.check,
    dryRun: flags.dryRun,
    ...assembly,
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
