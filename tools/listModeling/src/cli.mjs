// The command line: its options, the help text and the version.

import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

import { usageError } from './errors.mjs';
import { DEFAULTS, GETTING_STARTED, PROCESS_WORDS, TIME_LIMIT_WORDS, readProcess, readTimeLimit } from './resolve.mjs';

const OPTIONS = {
  image: { type: 'string', short: 'i', multiple: true },
  'list-file': { type: 'string', short: 'l' },
  output: { type: 'string', short: 'o' },
  prompt: { type: 'string', short: 'p' },
  config: { type: 'string', short: 'c' },
  // Names the config folder, or stands alone: see `withBareOptions`.
  assemble: { type: 'string' },
  // Each names a folder or stands alone for the current one.
  'assembly-report': { type: 'string' },
  resolve: { type: 'string' },
  'ai-tool': { type: 'string', short: 'a' },
  model: { type: 'string', short: 'm' },
  effort: { type: 'string', short: 'e' },
  timeout: { type: 'string' },
  process: { type: 'string' },
  'create-materials': { type: 'boolean' },
  'no-check': { type: 'boolean' },
  'repair-rounds': { type: 'string' },
  'dry-run': { type: 'boolean' },
  run: { type: 'string', short: 'r' },
  into: { type: 'string' },
  close: { type: 'boolean' },
  // Written once. It may be read more than once only so that a second one can be told.
  new: { type: 'string', short: 'n', multiple: true },
  help: { type: 'boolean', short: 'h' },
  version: { type: 'boolean', short: 'v' },
};

/** Every option, by its long name and, where it has one, its short letter. */
export const OPTION_NAMES = Object.freeze(
  Object.entries(OPTIONS).map(([name, option]) => Object.freeze({ name, short: option.short })),
);

/** The usage line of each job that is started by an option of its own. */
export const USAGE = Object.freeze({
  new: 'listModeling --new <folder-name> [options]',
  run: 'listModeling --run <list-file> [--close]',
  assemble: 'listModeling --assemble <folder>',
  assemblyReport: 'listModeling --assembly-report [folder]',
  resolve: 'listModeling --resolve [folder]',
});

/**
 * Reads the arguments that follow the command.
 *
 * A value that was not given is `undefined`, so "not given" and "given but empty" stay
 * apart: `--model=` (or `-m ""`) means no model, which is how a saved model is removed.
 *
 * `--assemble` names the config folder or stands alone, so `assemble` is the folder as
 * written, an empty string for a bare one, and is left out when the option is not given.
 * `--assembly-report` and `--resolve` are read the same way, as `assemblyReport` and
 * `resolve`.
 *
 * An option the command does not know, and an option without its value, are thrown as a
 * wrong call. A value that an option cannot take is not: it is kept in `problems`, and the
 * job that uses the value decides. Every job but --new stops at the first one, through
 * `checkValues`; --new turns it into a warning and still makes its folder.
 *
 * @param {string[]} argv
 * @returns {{
 *   help: boolean, version: boolean, dryRun: boolean, check: boolean,
 *   images: string[], listFile?: string, prompt?: string, config?: string,
 *   aiTool?: string, model?: string, effort?: string,
 *   timeoutSeconds?: number (NO_TIME_LIMIT for none), repairRounds?: number,
 *   run?: string, close: boolean, newFolders: string[], assemble?: string,
 *   assemblyReport?: string, resolve?: string,
 *   process?: 'fdm' | 'resin' | 'none', createMaterials?: true,
 *   problems: Array<{ option: string, message: string }>,
 * }}
 */
export function parseCommandLine(argv) {
  let parsed;
  try {
    parsed = parseArgs({ args: withBareOptions(argv), options: OPTIONS, allowPositionals: true, strict: true });
  } catch (error) {
    if (typeof error.code === 'string' && error.code.startsWith('ERR_PARSE_ARGS')) {
      const missing = missingValue(error);
      const next = missing?.beforeOption ? ', and the next word is another option' : '';
      if (missing?.option === 'run') throw usageError(`--run needs a list file${next}.\nUsage: ${USAGE.run}`);
      if (missing?.option === 'new') throw usageError(`--new needs a folder name${next}.\nUsage: ${USAGE.new}`);
      throw usageError(`${plainParseMessage(error)}\nRun listModeling --help to see the options.`);
    }
    throw error;
  }
  const { values, positionals } = parsed;
  const problems = [];

  // Paths written without a flag are images too, read before the --image ones.
  const images = [...positionals, ...(values.image ?? [])].map((written) => written.trim());
  if (images.some((written) => written === '')) problems.push({ option: 'image', message: 'An image path is empty.' });

  const listFile = trimmed(values['list-file']);
  const output = trimmed(values.output);
  if (listFile !== undefined && output !== undefined && listFile !== output) {
    problems.push({ option: 'list-file', message: '--list-file and --output mean the same. Give one of them.' });
  }

  const config = trimmed(values.config);
  if (config === '') problems.push({ option: 'config', message: 'The --config folder is empty.' });

  const timeout = timeLimit(values.timeout);
  if (timeout.problem) problems.push({ option: 'timeout', message: timeout.problem });
  const repairRounds = wholeNumber(values['repair-rounds'], '--repair-rounds');
  if (repairRounds.problem) problems.push({ option: 'repair-rounds', message: repairRounds.problem });
  const how = processOption(values.process);
  if (how.problem) problems.push({ option: 'process', message: how.problem });

  return {
    help: values.help === true,
    version: values.version === true,
    dryRun: values['dry-run'] === true,
    check: values['no-check'] !== true,
    images,
    listFile: listFile ?? output,
    prompt: trimmed(values.prompt),
    config,
    aiTool: lowered(values['ai-tool']),
    model: lowered(values.model),
    effort: lowered(values.effort),
    timeoutSeconds: timeout.value,
    repairRounds: repairRounds.value,
    run: trimmed(values.run),
    // Only there when the option is: a call without it reads as it always did.
    ...(values.into === undefined ? {} : { into: values.into.trim() }),
    close: values.close === true,
    newFolders: (values.new ?? []).map((written) => written.trim()),
    // Only there when the option is: a call without it reads as it always did.
    ...(values.assemble === undefined ? {} : { assemble: values.assemble.trim() }),
    ...(values['assembly-report'] === undefined ? {} : { assemblyReport: values['assembly-report'].trim() }),
    ...(values.resolve === undefined ? {} : { resolve: values.resolve.trim() }),
    // The same for --process: fdm, resin or none, in lower case.
    ...(how.value === undefined ? {} : { process: how.value }),
    // And for --create-materials, which is on or not given.
    ...(values['create-materials'] === true ? { createMaterials: true } : {}),
    problems,
  };
}

// The options that name a folder or stand alone.
const MAY_STAND_ALONE = new Set(['--assemble', '--assembly-report', '--resolve']);

// parseArgs has no option that takes a value only sometimes. A bare --assemble,
// --assembly-report or --resolve, the last word or one whose next word starts with a dash,
// is given an empty value before the arguments are parsed. What follows a lone "--" is
// left as it is.
function withBareOptions(argv) {
  const end = argv.indexOf('--');
  return argv.map((word, index) => {
    if (!MAY_STAND_ALONE.has(word) || (end !== -1 && index > end)) return word;
    const next = argv[index + 1];
    return next === undefined || next.startsWith('-') ? `${word}=` : word;
  });
}

/**
 * Stops at the first value an option cannot take, as a wrong call. The words are the ones
 * the command has always used for them.
 *
 * @param {{ problems: Array<{ message: string }> }} flags the result of `parseCommandLine`
 */
export function checkValues(flags) {
  if (flags.problems.length > 0) throw usageError(flags.problems[0].message);
}

/** The version in the tool's package.json. */
export function toolVersion() {
  const text = readFileSync(new URL('../package.json', import.meta.url), 'utf8');
  return JSON.parse(text).version;
}

/** The text `--help` prints. The saved settings are added below it by the caller. */
export function helpText(version) {
  return `listModeling ${version}

The command line of List Modeling. It does five jobs:
  a list from a picture   gives pictures, drawings or model files to an AI command line
                          tool you already have and gets back a List Modeling list: the
                          Markdown the plugin turns into geometry. With --assemble the
                          files are the parts of an assembly, and the list is a new part
                          that fits them, the parts put together, or both
  a model from a list     --run has Rhino build a list and save the model
  a new config folder     --new makes a folder with a prompt.md to fill in
  a report of changes     --assembly-report writes an assembly-report.md to fill in:
                          one entry for each change an assembly needs
  an assembly resolved    --resolve carries the entries of a report out: the AI tool
                          writes the lists of the parts each one changes, and Rhino
                          checks them; no part is changed

Usage: listModeling [options] [image ...]
       ${USAGE.new}
       ${USAGE.run}
       ${USAGE.assemble}
       ${USAGE.assemblyReport}
       ${USAGE.resolve}

  -i, --image <path>       a picture, drawing or model file, a pattern such as img/*.png,
                           or a folder of such files; may be repeated
  -l, --list-file <path>   write the list to this file (-o, --output mean the same)
  -p, --prompt <text>      what the picture shows, sizes, anything that helps
  -c, --config <folder>    read everything from the folder's prompt.md
      --assemble [folder]  the files of image are the parts of an assembly; names the
                           config folder as --config does, or stands alone beside it
  -a, --ai-tool <name>     claude, copilot, codex or gemini
  -m, --model <name>       for example opus5.5 or sonnet; the tool's own default when left out
  -e, --effort <level>     low, medium, high, extra or max
  -n, --new <folder-name>  make a config folder: an empty img folder and a prefilled prompt.md
  -r, --run <list-file>    build the list in Rhino and save the model beside the list
      --into <model.3dm>   with --run: build the list as that model's own list and replace
                           the model, after a copy into a dated .backup folder beside it
      --assembly-report [folder]
                           write a prefilled assembly-report.md into the folder, or into
                           the current folder
      --resolve [folder]   carry out the entries of the folder's assembly-report.md in a
                           Rhino the command starts; also takes the report file itself
      --close              with --run: close Rhino when the model is saved; with
                           --resolve: close Rhino when the last entry is done
      --timeout <seconds>  how long one AI call may take (default ${DEFAULTS.timeoutSeconds}), or none for
                           no limit; with --run, how long Rhino may take (default ${DEFAULTS.runTimeoutSeconds});
                           with --resolve the default is none, for the AI and for Rhino
      --process <how>      how the parts are made: fdm, resin or none; with fdm or resin
                           the AI also gets the text on fits and fasteners, which an
                           assembly run whose type is model or both, and every resolve
                           run, always gets
      --create-materials   the list also makes render materials and sets them on its
                           layers and parts, so the model looks like the thing; with
                           --resolve, every list the run writes does
      --no-check           do not check the list with the parser
      --repair-rounds <n>  how often a list with errors goes back to the AI (default ${DEFAULTS.repairRounds});
                           with --resolve, how often lists that failed their checks do (default ${DEFAULTS.resolveRepairRounds})
      --dry-run            print what would be sent and the command that would run; call nothing
  -h, --help               this text and the saved settings
  -v, --version

Several images are views of one model and give one list. The list is printed unless
--list-file names a file.

Examples:
  listModeling sketch.png                          the list is printed
  listModeling -i sketch.png -l bracket.md         the list is written to a file
  listModeling -i "img/*.png" -l bracket.md        every PNG of a folder, as views of one model
  listModeling sketch.png -p "A steel bracket, 3 mm thick, with two 6 mm holes."
  listModeling --config "folder with prompt.md"    everything comes from a config folder
  listModeling --assemble shelf                    the files of shelf's prompt.md are parts
  listModeling -a claude -m opus5.5 -e extra       saves which AI tool, model and effort to use
  listModeling --new bracket                       makes the folder bracket, ready for --config
  listModeling --run bracket.md                    Rhino builds the list and saves bracket.3dm
  listModeling --assembly-report shelf             writes shelf/assembly-report.md to fill in
  listModeling --resolve shelf --dry-run           shows what resolving shelf's report would do

Given without an image, -a, -m and -e are saved for later runs; an empty value, as in
--model=, removes one (PowerShell drops the empty value of -m ""). Given with an image
they apply to that run only.

--assemble makes the files of image the parts of an assembly: each file is another
object, and no longer another view of one. It needs a config folder, which it names
itself or --config names; alone, it uses the current folder when that holds a
prompt.md. The line "assemble: true" of a prompt.md says the same. At least one part
is a 3D model: a Rhino model, a mesh, a STEP file or a list. In the prompt.md, "type"
says what the list is (model: a new part that fits the parts; assembly: the parts put
together; both), and "sketch" names pictures of the idea.

--create-materials has the AI declare render materials in the "# Document" block of
the list and set them on its layers and parts. The line "create-materials: true" of a
prompt.md says the same; the option turns it on for one run and is never saved. With
--resolve the line goes in the assembly-report.md, and the AI is also told the render
materials each part has now.

--new makes the folder, an empty folder img in it for the pictures, and a prompt.md.
The prompt.md is filled in from the saved settings and from -i, -a, -m, -e, -p and -l
when they are given with it. Nothing is sent to an AI and nothing is saved. A folder
that exists is never written into.

--run starts Rhino, has the List Modeling plugin build the list in a new model, and
saves the model under the name the list gives in its "# Document" block (FileName: bracket).
A list without that line is named after the list file, after a question at the terminal.
The model's path is printed. Rhino stays open with the model unless --close is given.

--assembly-report writes an assembly-report.md, filled in from the saved settings and
from -a, -m, -e and --timeout. A report lists changes to an assembly of linked parts.
Each entry names the part a change starts in (master), what changed (issue), what to
do (do), and the parts that must follow (affected parts): paths, "add: <a new part>",
none, or unknown. A report that is there is never written over.

--resolve carries a report out, entry by entry. The AI tool answers each entry with
List Modeling lists: one for each part the entry changes, and one for the assembly
when parts move, are added or swapped. A Rhino the command starts builds each list
out of sight, compares it with the part, and places it among the other parts; the
parser checks every list first, so the checker must be built. Lists that fail a
check go back to the AI. A list that passes is written into the output folder of the
report (the current folder without one), named after its part. No part is changed:
build a list into its part yourself: open the part, delete everything, and run the
list in its Embedded List panel, where its Import paths start at the part's folder. The
record of a run is in the folder resolved beside the report, and a finished entry gets
a line "resolved" in the report.

Without "npm link", write "node" and the path of this tool's folder in place of
listModeling.

Exit codes: 0 done (a list was produced, a folder or a report was made, a model was
saved, or every entry of a report was resolved), 1 the run failed or was cancelled, or
an entry of a report was not resolved, 2 the call was wrong or the report has a
problem, 3 the list has errors (a list that was written still has them, or --run was
given one that has them).

${GETTING_STARTED}
`;
}

// parseArgs explains an unknown option with a second sentence about "--" that does not
// help here. Its other messages are kept whole: they say how to give a value that starts
// with a dash.
function plainParseMessage(error) {
  const message =
    error.code === 'ERR_PARSE_ARGS_UNKNOWN_OPTION' ? error.message.split('. ')[0] : error.message;
  return /[.!?]$/.test(message) ? message : `${message}.`;
}

// Which option was given without its value, when that is what parseArgs reports. The code
// is the same for "nothing follows the option" and for "another option follows it"; the
// message tells the two apart ("argument missing", "argument is ambiguous"), and names the
// option as '-r, --run <value>', '--run' or '-r'. Node.js 20, 22 and 24 word it alike.
function missingValue(error) {
  if (error.code !== 'ERR_PARSE_ARGS_INVALID_OPTION_VALUE') return null;
  const named = /^Option '(?:-(\w), )?(--[\w-]+|-\w)/.exec(error.message);
  if (!named) return null;

  const word = named[2];
  const option = word.startsWith('--')
    ? word.slice(2)
    : Object.keys(OPTIONS).find((name) => OPTIONS[name].short === word.slice(1));
  if (!option || OPTIONS[option]?.type !== 'string') return null;
  return { option, beforeOption: /argument is ambiguous/.test(error.message) };
}

function trimmed(value) {
  return value === undefined ? undefined : value.trim();
}

function lowered(value) {
  return value === undefined ? undefined : value.trim().toLowerCase();
}

// The time limit of --timeout: `{ value }`, with nothing in it when the option was not
// given, or `{ problem }` with the sentence that says what the option takes.
function timeLimit(value) {
  if (value === undefined) return {};
  const seconds = readTimeLimit(value);
  return seconds === null ? { problem: `--timeout takes ${TIME_LIMIT_WORDS}, not "${value}".` } : { value: seconds };
}

// How the parts are made, from --process: `{ value }`, with nothing in it when the option
// was not given, or `{ problem }` with the sentence that names the three it takes.
function processOption(value) {
  if (value === undefined) return {};
  const name = readProcess(value);
  return name === null ? { problem: `--process takes ${PROCESS_WORDS}, not "${value}".` } : { value: name };
}

function wholeNumber(value, option) {
  if (value === undefined) return {};
  if (!/^\d+$/.test(value.trim())) {
    return { problem: `${option} takes a whole number, 0 or more, not "${value}".` };
  }
  return { value: Number(value.trim()) };
}
