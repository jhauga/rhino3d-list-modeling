// An assembly report: the file assembly-report.md, a loose list of the changes an
// assembly needs. Each entry names the part a change starts in (master), what changed
// (issue), what to do (do) and the parts that must follow (affected parts).
//
// The command has to find little in it: the assembly, the master of each entry, its
// affected parts, and whether the entry is resolved. Everything else in an entry is
// passed on word for word. The lines are read by the rules of a prompt.md.

import path from 'node:path';

import { KEY_PATTERN, htmlComment, isNoteLine, keyName, splitLine, unquote } from './configFolder.mjs';
import {
  SCRIPT_ENDING_WORDS,
  STATUS_WORDS,
  defaultMaterial,
  defaultScriptName,
  readDo,
  readStatus,
  readSwitch,
  resolvePath,
  scriptKind,
} from './resolve.mjs';

/** The name of the file a report is kept in. */
export const REPORT_FILE_NAME = 'assembly-report.md';

// The settings a report can carry at its outer level, by their key as it is compared.
const SETTING_KEYS = new Map([
  ['assembly', 'assembly'],
  ['aitool', 'aiTool'],
  ['model', 'model'],
  ['effort', 'effort'],
  ['timeout', 'timeout'],
  ['process', 'process'],
  ['output', 'output'],
  ['goal', 'goal'],
  ['printedparts', 'printedParts'],
  ['printedpart', 'printedParts'],
  ['path', 'path'],
  ['status', 'status'],
  ['do', 'do'],
  ['script', 'script'],
  ['scriptname', 'scriptName'],
  ['creatematerials', 'createMaterials'],
]);

// The settings whose value keeps its case: a path, or words for the AI.
const CASE_KEPT = new Set(['assembly', 'output', 'goal', 'path', 'scriptName']);

// The keys of the lines under a printed part, as they are compared.
const NOTE_KEYS = new Set(['note', 'notes']);
const FITS_KEYS = new Set(['fits', 'fit']);
const POST_PROCESS_KEYS = new Set(['postprocess', 'postprocessing']);

// A part with an optional material: "<part>.3dm", "<part>.3dm: <material>", with remarks
// in round brackets after the part or the material. The part may be quoted.
const PART_LINE = /^(.+?\.3dm)(["'`]?)((?:\s*\([^()]*\))*)\s*(?::\s*(.*))?$/i;

/** The materials a printed part can be made of, as `printed parts` takes them. */
export const MATERIALS = ['pla', 'petg', 'abs', 'asa', 'tpu', 'nylon', 'resin'];

const MATERIAL_WORDS = `${MATERIALS.slice(0, -1).join(', ')} or ${MATERIALS.at(-1)}`;

// The notes of a new report on the settings and lines it may hold beside the ones it is
// written with.
const TEMPLATE_HINTS = [
  '()-> goal: what every change must keep true, given to the AI first with each entry, ' +
    'for example "- goal: every printed part fits the parts it touches once printed".',
  `()-> printed parts: the parts that are printed, each in a bullet nested under it as "<part>.3dm: <material>", with ${MATERIAL_WORDS}. ` +
    'A part not named is bought and keeps its true size.',
  "()-> output: the folder a run writes its lists into, from this file's folder. Without it the lists go into the folder " +
    'the command is run in. Each list is named after its part, with -1, -2 and so on when the name is taken.',
  '()-> list: nested under a master or an affected part, the list that builds that part, used in place of the list ' +
    'its model carries.',
  "()-> path: the folder every relative path of this file starts from, and the only folder a run writes in. Without it, that is this file's folder.",
  '()-> status: open, resolved or reset. reset moves what earlier runs wrote into .archive and starts over; a run writes open or resolved here.',
  '()-> do: 3d-printing sizes the printed parts so they fit together once printed, from the outside in, one step for each part, ' +
    'with the 3d-printing skill.',
  '()-> With do: 3d-printing, name no part to size every part of the assembly; nest "- <part>.3dm: <material>" bullets under goal ' +
    'to size only those; or nest them under printed parts, with "Fits:" over the parts that fit inside a part, and "NOTE:" and ' +
    '"Post Process:" lines under a part. A part with no material is PLA, or resin with process: resin.',
  '()-> script: true writes a script at path that rebuilds each part from its list, after a copy of each part is kept. ' +
    'script-name names it; without it, it is assemblyReport.bat on Windows and assemblyReport.sh elsewhere.',
  '()-> create-materials: true has the AI declare render materials in each list it writes and set them on its layers and parts. ' +
    'A render material is how a part looks in Rhino, not what it is printed from.',
];

// The ways to write the key of the parts that must follow.
const AFFECTED_KEYS = new Set(['affectedparts', 'affectedpart', 'affected', 'affects']);

// The keys an affected part may be written after: "- part: housing.3dm".
const PART_KEYS = new Set(['part', 'path', 'file', 'model']);

const NOT_A_MODEL = 'is not a Rhino model (.3dm). A resolve run writes lists of Rhino models only.';

/**
 * Reads the text of a report.
 *
 * The rules:
 * - A bullet is -, * or +. Nesting is by indent, and a tab counts as four spaces.
 * - A line that starts with ()-> or ()=> is a note, and so is an HTML comment, which may
 *   run over several lines. A note in round brackets before an arrow at the start of a
 *   line is dropped and the rest of the line is read. Blank lines and rules are skipped.
 *   A code fence is text of the bullet it sits under and is read for nothing.
 * - A key is the text before the first colon of a bullet, when it looks like a key. Its
 *   case, spaces, hyphens and underscores are ignored. A value loses one pair of quotes.
 * - The first # header is the title. Any other header names a section, and an entry
 *   carries the names of the sections it sits under.
 * - A bullet at the outer level is a setting (assembly, ai-tool, model, effort, timeout,
 *   process, output, goal, printed parts, path, status, do, script, script-name,
 *   create-materials), the
 *   start of an entry (master), or a note of the report that is passed on. A setting
 *   written again replaces the earlier one, with a note. The values of assembly, output,
 *   goal, path and script-name keep their case; the others are read in lower case.
 * - status takes reset, open or resolved; do takes 3d-printing (`readDo` has its other
 *   spellings); script and create-materials take true or false (also yes or no); script-name a name that ends
 *   in .bat, .cmd or .sh, or has no ending. Any other word is a problem.
 * - goal may go on in the bullets nested under it; they are part of its text. With
 *   do: 3d-printing, a bullet under it that is a part ("<part>.3dm", with ": <material>" or
 *   not, and remarks in round brackets) is a part to size instead.
 * - printed parts takes "<part>.3dm: <material>" in the bullets nested under it, or on its
 *   own line with commas between them, or none. A material is one of `MATERIALS`. Under a
 *   part, at any depth: NOTE lines, Fits (the parts nested under it fit inside the part),
 *   Post Process lines, list, and any other line, which is kept as words for that part.
 *   Lines right under printed parts that are no part apply to every part.
 * - Without do: 3d-printing a part under printed parts needs its material, a part named
 *   again replaces the earlier one with a note, and the lines under the parts are only
 *   noted. With it, a part with no material is PLA (resin with process: resin), and a part
 *   named twice with two materials is a problem.
 * - output may hold "<part>.3dm: <list file>.md" in the bullets nested under it: the list
 *   file of that part.
 * - An entry goes from its master bullet to the next bullet at the outer level or the
 *   next header. Under it, at any depth: issue and do, any number of each; affected
 *   parts (also affected part, affected, affects), whose value and nested bullets are
 *   paths that end in .3dm, "add: <words>" for a new part, none, or unknown; list, the
 *   list that builds a part, nested under the master, an affected part or an add line;
 *   and resolved, which the command writes when the entry is done.
 *
 * Paths are returned as written; `findPaths` looks for the files.
 *
 * @param {string} text
 * @returns {{
 *   title: string,
 *   settings: Record<string, { value: string, line: number }>,
 *     `printedParts` also has `parts`, an array of `{ written, material, line }`, and `none`;
 *     `output` has `parts`, an array of `{ written, list, line }`, when bullets are nested
 *     under it; `script` and `createMaterials` have `on`, and `scriptName` has `kind` (cmd or sh)
 *   context: Array<{ line: number, text: string }>,
 *   entries: Entry[],
 *   sizing: Sizing | null,
 *   notes: string[],
 *   problems: Array<{ line: number, message: string }>,
 * }} `problems` holds what stops a run and can be told from the text alone, and only for
 *   entries that are not resolved. `sizing` is null without do: 3d-printing
 */
export function parseReport(text) {
  const notes = [];
  const settings = {};
  const context = [];
  const entries = [];
  let title = '';
  let sections = [];
  let insideHtmlComment = false;
  let fence = null;
  // The bullet at the outer level that the lines being read belong to.
  let open = null;
  // The lines that go on with the goal, what is read under printed parts, and what is wrong
  // under output; each is started again when its setting is written again. A line of the
  // goal is its text, or `{ part, text }` for a bullet that names a part.
  let goalLines = [];
  let printedTree = null;
  let outputProblems = [];

  const lines = (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text).split(/\r?\n/);
  lines.forEach((raw, index) => {
    const lineNumber = index + 1;

    if (insideHtmlComment) {
      if (raw.includes('-->')) insideHtmlComment = false;
      return;
    }

    const split = splitLine(raw);
    const { trimmed, indent, bullet } = split;
    let { lineText } = split;

    if (fence !== null) {
      if (trimmed.startsWith(fence)) fence = null;
      keepText(open, raw, lineNumber);
      return;
    }
    if (!bullet && (trimmed.startsWith('```') || trimmed.startsWith('~~~'))) {
      fence = trimmed.slice(0, 3);
      keepText(open, raw, lineNumber);
      return;
    }

    if (trimmed === '') {
      if (open?.lines) open.lines.push('');
      return;
    }

    if (isNoteLine(lineText)) return;
    const comment = htmlComment(lineText);
    if (comment.opens) {
      if (comment.goesOn) insideHtmlComment = true;
      return;
    }

    // "(a note)=> the line": the note is dropped, here and in the text that is passed on.
    let written = raw;
    const noted = /^\([^()]*\)\s*[-=]>\s*(.*)$/.exec(lineText);
    if (noted) {
      lineText = noted[1].trim();
      if (lineText === '') return;
      written = `${leadingSpace(raw)}${bullet ? `${bullet} ` : ''}${lineText}`;
    }

    if (!bullet) {
      const header = /^(#{1,6})(?:\s+(.*))?$/.exec(trimmed);
      if (header) {
        open = null;
        const level = header[1].length;
        const name = (header[2] ?? '').trim();
        if (level === 1 && title === '' && name !== '') {
          title = name;
          sections = [];
        } else {
          sections = sections.filter((section) => section.level < level);
          if (name !== '') sections.push({ level, name });
        }
        return;
      }
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) return;
      // Text indented under the goal goes on with it; anything else after a setting is passed by.
      if (open?.goal && indent > open.indent) {
        open.goal.push(lineText);
        return;
      }
      keepText(open, written, lineNumber);
      return;
    }

    const key = splitKey(lineText);

    if (open === null || indent <= open.indent) {
      // ---- a bullet at the outer level -------------------------------------------------
      if (key?.name === 'master') {
        const entry = newEntry({ number: entries.length + 1, lineNumber, indent, sections, value: key.value, written });
        entries.push(entry);
        open = entry;
        return;
      }

      const setting = key ? SETTING_KEYS.get(key.name) : undefined;
      if (setting !== undefined) {
        if (settings[setting] !== undefined) notes.push(`line ${lineNumber}: "${key.keyText}" is written again; this later one is used.`);
        const value = unquote(key.value);
        settings[setting] = { value: CASE_KEPT.has(setting) ? value : value.toLowerCase(), line: lineNumber };
        open = { kind: 'setting', indent, keyText: key.keyText, noted: false, setting };
        if (setting === 'goal') {
          goalLines = [];
          open.goal = goalLines;
        } else if (setting === 'printedParts') {
          const printed = { ...settings[setting], parts: [], none: false };
          settings[setting] = printed;
          printedTree = newPrintedTree(indent);
          open.printed = printed;
          open.tree = printedTree;
          readPrintedValue(printed, printedTree, value, lineNumber);
        } else if (setting === 'output') {
          outputProblems = [];
          open.output = settings[setting];
        }
        return;
      }

      const item = { kind: 'context', indent, line: lineNumber, lines: [written] };
      context.push(item);
      open = item;
      return;
    }

    // ---- a bullet nested under the open one ------------------------------------------------
    if (open.kind === 'entry') {
      nestedInEntry(open, { indent, lineText, key, lineNumber, written });
    } else if (open.kind === 'context') {
      open.lines.push(written);
    } else if (open.goal) {
      const part = key === null ? readPartText(lineText) : null;
      open.goal.push(part === null ? `${bullet} ${lineText}` : { part: { ...part, line: lineNumber }, text: `${bullet} ${lineText}` });
    } else if (open.printed) {
      nestedInPrinted(open.tree, { indent, lineText, key, lineNumber });
    } else if (open.output) {
      readOutputPart(open.output, lineText, lineNumber, outputProblems, notes);
    } else if (!open.noted) {
      notes.push(`line ${lineNumber}: nothing is read under "${open.keyText}"; what is nested here is skipped.`);
      open.noted = true;
    }
  });

  const problems = [...outputProblems];
  const doing = readNewSettings(settings, problems, notes);

  // With do: 3d-printing the parts under the goal are parts to size; without it they stay
  // words of the goal.
  const goalParts = goalLines.filter((piece) => typeof piece !== 'string').map((piece) => piece.part);
  const goalText = goalLines.filter((piece) => !doing || typeof piece === 'string').map((piece) => (typeof piece === 'string' ? piece : piece.text));
  if (settings.goal !== undefined && goalText.length > 0) {
    settings.goal.value = [settings.goal.value, ...goalText].filter((piece) => piece !== '').join('\n');
  }
  if (!doing && goalParts.length > 0) {
    notes.push(`line ${goalParts[0].line}: the goal names parts; add "- do: 3d-printing" to size these parts. Without it they are words of the goal.`);
  }

  const sizing = finishPrinted(settings, printedTree, { doing, goalParts: doing ? goalParts : [], problems, notes });
  if (settings.printedParts?.parts.length > 0) settings.printedParts.none = false;
  const assembly = settings.assembly;
  if (assembly === undefined || assembly.value === '') {
    problems.push({ line: assembly?.line ?? 1, message: 'the report names no assembly. Add a line such as "- assembly: assembly.3dm".' });
  } else if (!isModelPath(assembly.value)) {
    problems.push({ line: assembly.line, message: `${assembly.value} ${NOT_A_MODEL}` });
  }
  if (settings.output !== undefined && isModelPath(settings.output.value)) {
    problems.push({ line: settings.output.line, message: `"output" names a Rhino model (${settings.output.value}); it takes the folder the lists of a run are written into.` });
  }

  const read = entries.map((entry) => {
    const { affected } = entry;
    if (affected.none && (affected.unknown || affected.parts.length > 0 || affected.adds.length > 0)) {
      notes.push(`line ${entry.line}: the affected parts of this entry say none and name parts as well; the parts are used.`);
    }
    notes.push(...entry.notes);
    // A resolved entry is skipped by a run, so nothing in it can stop one.
    if (entry.resolved === null) problems.push(...entry.problems);
    return {
      number: entry.number,
      line: entry.line,
      endLine: entry.endLine,
      indent: entry.indent,
      childIndent: entry.childIndent,
      section: entry.section,
      master: entry.master,
      issues: entry.issues,
      dos: entry.dos,
      affected: {
        written: affected.written,
        kind: affected.unknown ? 'unknown' : affected.parts.length + affected.adds.length > 0 ? 'named' : 'none',
        parts: affected.parts,
        adds: affected.adds,
      },
      resolved: entry.resolved,
      text: trimBlankEnd(entry.lines).join('\n'),
    };
  });

  problems.sort((first, second) => first.line - second.line);
  return {
    title,
    settings,
    context: context.map((item) => ({ line: item.line, text: trimBlankEnd(item.lines).join('\n') })),
    entries: read,
    sizing,
    notes,
    problems,
  };
}

// Reads the words of status, do, script, script-name and create-materials into what they
// mean, and tells what is wrong with them. Returns whether the report asks for do: 3d-printing.
function readNewSettings(settings, problems, notes) {
  const { status, do: doLine, script, scriptName, createMaterials } = settings;
  if (status !== undefined) {
    const word = readStatus(status.value);
    if (word === null) problems.push({ line: status.line, message: `"status" takes ${STATUS_WORDS.slice(0, -1).join(', ')} or ${STATUS_WORDS.at(-1)}, not "${status.value}".` });
    else status.value = word;
  }

  let doing = false;
  if (doLine !== undefined) {
    const word = readDo(doLine.value);
    if (word === null) {
      problems.push({ line: doLine.line, message: `"do" at the outer level of a report takes 3d-printing, not "${doLine.value}". A "do" of an entry is nested under its master.` });
    } else {
      // Whether the process says no part is printed is told once the run's process is known:
      // --process may change it (`sizingProblem` in resolveReport.mjs).
      doLine.value = word;
      doing = true;
    }
  }

  if (script !== undefined) {
    const on = readSwitch(script.value);
    if (on === null) problems.push({ line: script.line, message: `"script" takes true or false (also yes or no), not "${script.value}".` });
    else {
      script.value = String(on);
      script.on = on;
    }
  }
  if (scriptName !== undefined) {
    const kind = scriptKind(scriptName.value);
    if (scriptName.value === '') problems.push({ line: scriptName.line, message: '"script-name" has no name.' });
    else if (kind === null) problems.push({ line: scriptName.line, message: `"script-name" takes a name that ends in ${SCRIPT_ENDING_WORDS}, not "${scriptName.value}".` });
    else scriptName.kind = kind;
    if (script?.on !== true) notes.push(`line ${scriptName.line}: "script-name" is used with "script: true" only.`);
  }
  if (createMaterials !== undefined) {
    const on = readSwitch(createMaterials.value);
    if (on === null) problems.push({ line: createMaterials.line, message: `"create-materials" takes true or false (also yes or no), not "${createMaterials.value}".` });
    else {
      createMaterials.value = String(on);
      createMaterials.on = on;
    }
  }
  return doing;
}

/**
 * The problems of a report as lines for the terminal, each with its line number.
 *
 * @param {Array<{ line?: number, message: string }>} problems
 * @returns {string[]}
 */
export function problemLines(problems) {
  return problems.map((problem) => (problem.line ? `line ${problem.line}: ${problem.message}` : problem.message));
}

/**
 * The name of the system a platform stands for, in the words a message uses.
 *
 * @param {string} platform
 */
export function systemName(platform) {
  if (platform === 'win32') return 'Windows';
  if (platform === 'darwin') return 'macOS';
  return 'Linux';
}

/**
 * Whether a path of a report is written for another system than the one the run is on,
 * and cannot be read here: a drive letter or a \\server share on Linux or macOS. A path
 * that starts with / is a path on Windows too (from the root of the current drive), so it
 * is only told as such when it is not found (`findPaths`).
 *
 * @param {string} written the path as the report writes it
 * @param {string} platform
 * @returns {string | null} the end of a message after the path, or null when it can be read
 */
export function foreignPath(written, platform) {
  if (platform === 'win32') return null;
  if (/^[A-Za-z]:(?:[\\/]|$)/.test(written) || written.startsWith('\\\\')) {
    return `is a Windows path (it starts with a drive letter or \\\\server), and this machine (${systemName(platform)}) reads paths by its own rules. Write a path of this machine.`;
  }
  return null;
}

// For a path that was not found on Windows: whether it reads like a path of Linux or macOS.
function posixOnWindows(written, platform) {
  return platform === 'win32' && /^\/(?!\/)/.test(written);
}

/**
 * The folder every relative path of a report starts from: its path line, made complete from
 * the folder of the report, or else that folder. A path line that cannot be used is a
 * problem, and the folder of the report stands in for it, so that the other paths are still
 * looked for.
 *
 * @param {object} report the result of `parseReport`
 * @param {object} machine
 * @param {{ statSync: Function }} machine.fs
 * @param {string} machine.reportFolder
 * @param {string} machine.homedir
 * @param {string} machine.platform
 * @returns {{ folder: string, line: number, wanted: string | null, problems: Array<{ line: number, message: string }> }}
 *   `line` is the line of the path line that is used, or 0 when the folder is the report's
 *   own; `wanted` is the folder a path line that cannot be used names, when it names one
 */
export function findBase(report, { fs, reportFolder, homedir, platform }) {
  const setting = report.settings.path;
  const own = (problems, wanted = null) => ({ folder: reportFolder, line: 0, wanted, problems });
  if (setting === undefined) return own([]);
  const { value: written, line } = setting;
  if (written === '') return own([{ line, message: '"path" has no folder. Write the folder every relative path of the report starts from, or take the line out.' }]);
  const foreign = foreignPath(written, platform);
  if (foreign !== null) return own([{ line, message: `"path" (${written}) ${foreign}` }]);

  const folder = resolvePath(platform === 'win32' ? written : written.replace(/\\/g, '/'), reportFolder, { homedir, platform });
  let kind = 'none';
  try {
    kind = fs.statSync(folder).isFile() ? 'file' : 'folder';
  } catch {
    kind = 'none';
  }
  if (kind === 'none') {
    const posix = posixOnWindows(written, platform) ? ` It reads like a path of Linux or macOS, and this machine (${systemName(platform)}) reads paths by its own rules.` : '';
    return own([{ line, message: `the folder of "path" is not there: ${folder}.${posix}` }], folder);
  }
  if (kind === 'file') return own([{ line, message: `"path" names a file (${folder}); it takes the folder every relative path of the report starts from.` }], folder);
  return { folder, line, wanted: null, problems: [] };
}

/**
 * Looks for the files a report names.
 *
 * A path that is not complete is looked for in this order, and the first file that is
 * there wins: the folder of the report; the current folder; for an affected part, the
 * folder of the master and then the folder of the assembly; and for an affected part
 * written as a bare file name, the parts the assembly links, by file name, whatever the
 * case. A complete path is taken as it is. The paths of a resolved entry are not looked
 * for: a run skips it. A report with a path line (`base`) has its folder in place of the
 * folder of the report and of the current folder: a path is looked for there only.
 *
 * A path written for another system (`foreignPath`) is a problem of its own.
 *
 * The output folder and every list a report names are taken from the folder of the report,
 * or from the folder of its path line. Each part the output line names a list file for is
 * looked for as a master is, and its list file is taken from the same folder.
 * A list that is not there is kept apart in `listProblems`: a run stops on it, a dry run
 * only tells it. When the assembly's links are known, a master that is neither the
 * assembly nor one of its parts is a problem, unless its entry adds a part (an add line)
 * or names the assembly among its affected parts.
 *
 * @param {object} report the result of `parseReport`
 * @param {object} machine
 * @param {{ statSync: Function, realpathSync: Function }} machine.fs
 * @param {string} machine.reportFolder the folder of the report
 * @param {string} machine.cwd the current folder
 * @param {string} machine.homedir
 * @param {string} machine.platform
 * @param {(assembly: string) => { links: Array<{ block: string, file: string }> } | null} [machine.linksOf]
 *   reads what the assembly links, as `readAssemblyLinks` returns it; it may throw
 * @param {{ folder: string, line: number }} [machine.base] the result of `findBase`; without
 *   it, the folder of the report
 * @returns {{
 *   assembly: { written: string, line: number, path: string | null },
 *   output: { written: string, line: number, path: string | null,
 *     parts?: Array<{ written: string, list: string, line: number, path: string | null, listPath: string | null }> },
 *   links: Array<{ block: string, file: string, path: string | null, placements?: object[] }> | null,
 *   read: object | null,
 *   entries: Array<Entry & { masterPath: string | null, masterList: FoundList | null,
 *     parts: Array<{ written: string, line: number, path: string | null, place: string, list: FoundList | null }>,
 *     adds: Array<{ words: string, line: number, list: FoundList | null }> }>,
 *   sizing: (Sizing & { parts: Array<SizedPart & { path: string | null, list: FoundList | null }> }) | null,
 *   notes: string[],
 *   problems: Array<{ line: number, message: string }>,
 *   listProblems: Array<{ line: number, message: string }>,
 * }} `links` is null when the assembly's links were not read; the `path` of a link is
 *   the file it leads to, or null when that file is not there. `read` is what `linksOf`
 *   returned. The `path` of `output` is null when the report has no output line
 */
export function findPaths(report, { fs, reportFolder: ownFolder, cwd, homedir, platform, linksOf, base }) {
  const paths = platform === 'win32' ? path.win32 : path.posix;
  // The folder paths start at: the path line's, or the report's own.
  const reportFolder = base?.folder ?? ownFolder;
  const onlyBase = (base?.line ?? 0) > 0;
  const where = { homedir, platform };
  const notes = [];
  const problems = [];
  const listProblems = [];

  const kindOf = (file) => {
    try {
      return fs.statSync(file).isFile() ? 'file' : 'folder';
    } catch {
      return 'none';
    }
  };
  const isFile = (file) => kindOf(file) === 'file';
  const real = (file) => {
    try {
      return fs.realpathSync(file);
    } catch {
      return paths.resolve(file);
    }
  };
  const fold = (file) => (platform === 'linux' ? file : file.toLowerCase());
  const sameFolder = (first, second) => fold(paths.resolve(first)) === fold(paths.resolve(second));
  const isComplete = (written) => paths.isAbsolute(written) || written === '~' || written.startsWith('~/') || written.startsWith('~\\');

  const first = [{ folder: reportFolder, words: onlyBase ? 'the folder of path' : 'the folder of the report' }];
  if (!onlyBase && !sameFolder(reportFolder, cwd)) first.push({ folder: cwd, words: 'the current folder' });

  // The file a written path stands for, or null. `tried` lists where it was looked for.
  // A report written on Windows may hold backslashes; elsewhere they are read as slashes.
  // A path written for another system is not looked for.
  const look = (asWritten, places) => {
    if (foreignPath(asWritten, platform) !== null) return { path: null, place: '', tried: [] };
    const written = platform === 'win32' ? asWritten : asWritten.replace(/\\/g, '/');
    if (isComplete(written)) {
      const full = resolvePath(written, reportFolder, where);
      return { path: isFile(full) ? full : null, place: '', tried: [full] };
    }
    const hits = [];
    for (const place of places) {
      const candidate = resolvePath(written, place.folder, where);
      if (isFile(candidate)) hits.push({ path: candidate, place });
    }
    // The first two places are the ones a person can mix up: the report's folder and the current one.
    const [one, two] = hits;
    if (one && two && places.indexOf(two.place) <= 1 && fold(real(one.path)) !== fold(real(two.path))) {
      notes.push(`${written} was found in ${one.place.words} (${one.place.folder}); ${two.place.words} (${two.place.folder}) has a file of that name too.`);
    }
    return { path: one?.path ?? null, place: one?.place.words ?? '', tried: places.map((place) => place.folder) };
  };
  const notFound = (line, written, tried, among = false) => {
    const foreign = foreignPath(written, platform);
    if (foreign !== null) {
      problems.push({ line, message: `${written} ${foreign}` });
      return;
    }
    const posix = posixOnWindows(written, platform) ? ` It reads like a path of Linux or macOS, and this machine (${systemName(platform)}) reads paths by its own rules.` : '';
    problems.push({
      line,
      message: `${written} was not found. It was looked for in ${tried.join(', ')}${among ? ', and among the parts the assembly links' : ''}.${posix}`,
    });
  };
  // A path that belongs to the report, not to a part: taken from the folder of the report,
  // or of its path line.
  const fromReport = (asWritten) => resolvePath(platform === 'win32' ? asWritten : asWritten.replace(/\\/g, '/'), reportFolder, where);
  const findList = (list) => {
    if (list === null || list === undefined) return null;
    const foreign = foreignPath(list.written, platform);
    if (foreign !== null) {
      listProblems.push({ line: list.line, message: `the list ${list.written} ${foreign}` });
      return { ...list, path: null };
    }
    const full = fromReport(list.written);
    const found = { ...list, path: isFile(full) ? full : null };
    if (found.path === null) listProblems.push({ line: list.line, message: `the list ${list.written} was not found (${full}).` });
    return found;
  };

  // ---- the output folder ----------------------------------------------------------------
  const outputSetting = report.settings.output;
  const output = { written: outputSetting?.value ?? '', line: outputSetting?.line ?? 0, path: null };
  if (output.written !== '' && !isModelPath(output.written)) {
    const foreign = foreignPath(output.written, platform);
    if (foreign !== null) {
      problems.push({ line: output.line, message: `"output" (${output.written}) ${foreign}` });
    } else {
      output.path = fromReport(output.written);
      const kind = kindOf(output.path);
      if (kind === 'file') {
        problems.push({ line: output.line, message: `"output" names a file (${output.path}); it takes the folder the lists of a run are written into.` });
      } else if (kind === 'none') {
        notes.push(`the output folder ${output.path} is not there yet; a run makes it.`);
      }
    }
  }
  // The list file the output line names for a part: the part is looked for as a master is.
  if (outputSetting?.parts !== undefined) {
    output.parts = outputSetting.parts.map((named) => {
      const result = look(named.written, first);
      if (result.path === null) notFound(named.line, named.written, result.tried);
      const foreign = foreignPath(named.list, platform);
      if (foreign !== null) problems.push({ line: named.line, message: `the list file ${named.list} ${foreign}` });
      return { ...named, path: result.path, listPath: foreign === null ? fromReport(named.list) : null };
    });
  }

  // ---- the assembly ---------------------------------------------------------------------
  const setting = report.settings.assembly;
  const assembly = { written: setting?.value ?? '', line: setting?.line ?? 0, path: null };
  if (assembly.written !== '' && isModelPath(assembly.written)) {
    const found = look(assembly.written, first);
    assembly.path = found.path;
    if (found.path === null) notFound(assembly.line, assembly.written, found.tried);
  }

  // ---- what it links --------------------------------------------------------------------
  let links = null;
  let read = null;
  if (assembly.path !== null && linksOf) {
    try {
      read = linksOf(assembly.path);
    } catch (error) {
      notes.push(`the parts ${paths.basename(assembly.path)} links could not be read: ${firstLine(error?.message ?? String(error))}`);
    }
    if (read) {
      const folder = paths.dirname(assembly.path);
      // A link made through the real folder of a report the run reaches by a link (a
      // symbolic link or a junction) is named through the report's folder, as every other
      // path of the run is.
      const realRoot = real(reportFolder);
      const inReportFolder = (file) => {
        if (file === null || fold(realRoot) === fold(paths.resolve(reportFolder))) return file;
        const relative = paths.relative(realRoot, file);
        if (relative === '' || relative.startsWith('..') || paths.isAbsolute(relative)) return file;
        return paths.join(reportFolder, relative);
      };
      links = read.links.map((link) => ({ ...link, path: inReportFolder(linkedFile(link.file, folder, { isFile, paths })) }));
    }
  }

  // ---- the entries ------------------------------------------------------------------------
  const entries = report.entries.map((entry) => {
    const found = { ...entry, masterPath: null, masterList: null, parts: [], adds: entry.affected.adds.map((add) => ({ ...add, list: null })) };
    if (entry.resolved !== null) return found;
    found.masterList = findList(entry.master.list);
    found.adds = entry.affected.adds.map((add) => ({ ...add, list: findList(add.list) }));

    const master = entry.master.written;
    if (master !== '' && isModelPath(master)) {
      const result = look(master, first);
      found.masterPath = result.path;
      if (result.path === null) notFound(entry.master.line, master, result.tried);
    }

    const places = [...first];
    const addPlace = (folder, words) => {
      if (!places.some((place) => sameFolder(place.folder, folder))) places.push({ folder, words });
    };
    if (found.masterPath !== null) addPlace(paths.dirname(found.masterPath), "the master's folder");
    if (assembly.path !== null) addPlace(paths.dirname(assembly.path), "the assembly's folder");

    for (const part of entry.affected.parts) {
      const result = look(part.written, places);
      let { path: file, place } = result;
      const bare = !/[\\/]/.test(part.written) && !isComplete(part.written);
      if (file === null && bare && links !== null) {
        const named = links.filter((link) => link.path !== null && paths.basename(link.path).toLowerCase() === part.written.toLowerCase());
        if (named.length > 0) {
          file = named[0].path;
          place = 'the parts the assembly links';
          if (named.some((link) => fold(real(link.path)) !== fold(real(file)))) {
            notes.push(`${part.written} is the name of more than one part the assembly links; ${file} was taken.`);
          }
        }
      }
      if (file === null) notFound(part.line, part.written, result.tried, bare && links !== null);
      found.parts.push({ ...part, path: file, place, list: findList(part.list) });
    }

    // A master that is not in the assembly yet is a part the entry has to add. A link
    // counts by its file name too: an assembly in a folder that was copied still links
    // the files it was copied from.
    if (found.masterPath !== null && assembly.path !== null && links !== null) {
      const same = (one, two) => fold(real(one)) === fold(real(two));
      const named = (file) => paths.basename(file).toLowerCase() === paths.basename(found.masterPath).toLowerCase();
      const inAssembly =
        same(found.masterPath, assembly.path) || links.some((link) => link.path !== null && (same(link.path, found.masterPath) || named(link.path)));
      const adds = entry.affected.adds.length > 0 || found.parts.some((part) => part.path !== null && same(part.path, assembly.path));
      if (!inAssembly && !adds) {
        const name = paths.basename(assembly.path);
        problems.push({
          line: entry.master.line,
          message: `${master} is not a part of ${name}, and this entry does not add it. Name the new part under its affected parts with "add:", or name ${name} among them.`,
        });
      }
    }
    return found;
  });

  // ---- the parts to size ----------------------------------------------------------------------
  // Each is looked for as a master is, and must be a part the assembly places: by its file,
  // or by its name, as for a master.
  let sizing = null;
  if (report.sizing) {
    const placed = links === null ? null : links.filter((link) => link.path !== null && (link.placements?.length ?? 0) > 0);
    const same = (one, two) => fold(real(one)) === fold(real(two));
    sizing = {
      ...report.sizing,
      parts: report.sizing.parts.map((part) => {
        const result = look(part.written, first);
        if (result.path === null) {
          notFound(part.line, part.written, result.tried);
        } else if (placed !== null && assembly.path !== null) {
          const name = paths.basename(result.path).toLowerCase();
          if (!placed.some((link) => same(link.path, result.path) || paths.basename(link.path).toLowerCase() === name)) {
            problems.push({
              line: part.line,
              message: `${part.written} is not one of the parts ${paths.basename(assembly.path)} places, and only those are sized. Place it in the assembly, or take it out of the report.`,
            });
          }
        }
        return { ...part, path: result.path, list: findList(part.list) };
      }),
    };
  }

  problems.sort((one, two) => one.line - two.line);
  listProblems.sort((one, two) => one.line - two.line);
  return { assembly, output, links, read, entries, sizing, notes, problems, listProblems };
}

/**
 * Checks what a run would write. A run writes only inside the folder of the report, after
 * links are followed: the assembly, the masters and the affected parts that are named
 * must lie in it. A model that Rhino has open, which shows by a lock file beside it,
 * stops the run as well. Resolved entries are left out.
 *
 * @param {object} found the result of `findPaths`
 * @param {object} machine
 * @param {{ statSync: Function, realpathSync: Function }} machine.fs
 * @param {string} machine.reportFolder the folder of the report, or of its path line
 * @param {string} machine.platform
 * @param {string} [machine.words] how the messages name that folder
 * @returns {{ root: string, files: string[], problems: Array<{ message: string }> }} `root` is the
 *   real path of the folder a run may write in, and `files` the models that were checked
 */
export function checkWrites(found, { fs, reportFolder, platform, words = 'the folder of the report' }) {
  const paths = platform === 'win32' ? path.win32 : path.posix;
  const real = (file) => {
    try {
      return fs.realpathSync(file);
    } catch {
      return paths.resolve(file);
    }
  };
  const exists = (file) => {
    try {
      fs.statSync(file);
      return true;
    } catch {
      return false;
    }
  };

  const root = real(reportFolder);
  const problems = [];
  const files = [];
  const seen = new Set();
  const check = (file) => {
    if (file === null || file === undefined) return;
    const key = platform === 'linux' ? paths.resolve(file) : paths.resolve(file).toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    files.push(file);

    if (!isInside(real(file), root, paths)) {
      problems.push({
        message:
          `${file} is outside ${words} (${reportFolder}), and a resolve run writes only inside it. ` +
          'Put the report in a folder that holds every part it changes.',
      });
    } else if (exists(`${file}.rhl`)) {
      problems.push({
        message: `${file} is open in Rhino (${file}.rhl is beside it). Close it in Rhino first. A lock file left by a Rhino that was stopped can be removed.`,
      });
    }
  };

  check(found.assembly.path);
  for (const entry of found.entries) {
    if (entry.resolved !== null) continue;
    check(entry.masterPath);
    for (const part of entry.parts) check(part.path);
  }
  return { root, files, problems };
}

/**
 * The script a run writes, when the report asks for one (script: true): its file, from the
 * folder of path, and its kind. Its name is the report's script-name, or the name of this
 * system's default.
 *
 * @param {object} report the result of `parseReport`
 * @param {object} machine
 * @param {{ folder: string }} machine.base the result of `findBase`
 * @param {string} machine.homedir
 * @param {string} machine.platform
 * @returns {{ file: string | null, name: string, kind: 'cmd' | 'sh', line: number, problem: { line: number, message: string } | null } | null}
 *   null when the report asks for no script; `line` is the line of script-name, 0 when it
 *   is not given; `file` is null when the name is written for another system
 */
export function scriptPath(report, { base, homedir, platform }) {
  const { script, scriptName } = report.settings;
  if (script?.on !== true) return null;
  const named = scriptName?.kind !== undefined;
  const name = named ? scriptName.value : defaultScriptName(platform);
  const line = named ? scriptName.line : 0;
  const kind = scriptKind(name);
  const foreign = foreignPath(name, platform);
  if (foreign !== null) return { file: null, name, kind, line, problem: { line, message: `"script-name" (${name}) ${foreign}` } };
  return { file: resolvePath(platform === 'win32' ? name : name.replace(/\\/g, '/'), base.folder, { homedir, platform }), name, kind, line, problem: null };
}

/**
 * With a path line, a run writes only inside the folder of path: the output folder, the
 * list files the output line names, and the script must lie in it, after links are followed.
 * A folder or file that is not there yet is judged by the nearest folder above it that is.
 *
 * @param {object} found the result of `findPaths`
 * @param {object} machine
 * @param {{ realpathSync: Function }} machine.fs
 * @param {{ folder: string, line: number }} machine.base the result of `findBase`
 * @param {string} machine.platform
 * @param {{ file: string | null, line: number } | null} [machine.script] the result of `scriptPath`
 * @returns {Array<{ line: number, message: string }>}
 */
export function checkOutputs(found, { fs, base, platform, script = null }) {
  if ((base?.line ?? 0) === 0) return [];
  const paths = platform === 'win32' ? path.win32 : path.posix;
  const realOf = (file) => {
    const rest = [];
    for (let current = paths.resolve(file); ; ) {
      try {
        return paths.join(fs.realpathSync(current), ...[...rest].reverse());
      } catch {
        const parent = paths.dirname(current);
        if (parent === current) return paths.resolve(file);
        rest.push(paths.basename(current));
        current = parent;
      }
    }
  };
  const root = realOf(base.folder);
  const fold = (file) => (platform === 'linux' ? file : file.toLowerCase());
  const within = (file) => {
    const real = realOf(file);
    return fold(paths.resolve(real)) === fold(paths.resolve(root)) || isInside(real, root, paths);
  };
  const outside = (what, file) => `${what} ${file} is outside the folder of path (${base.folder}), and a run writes only inside it.`;

  const problems = [];
  const { output } = found;
  if (output.path !== null && !within(output.path)) problems.push({ line: output.line, message: outside('the output folder', output.path) });
  for (const named of output.parts ?? []) {
    if (named.listPath !== null && !within(named.listPath)) problems.push({ line: named.line, message: outside('the list file', named.listPath) });
  }
  if (script?.file && !within(script.file)) problems.push({ line: script.line || base.line, message: outside('the script', script.file) });
  return problems;
}

/**
 * Whether a file lies inside a folder. Both are real paths, with links followed.
 *
 * @param {string} file
 * @param {string} folder
 * @param {object} paths `path.win32` or `path.posix`
 */
export function isInside(file, folder, paths) {
  const relative = paths.relative(folder, file);
  return relative !== '' && relative !== '..' && !relative.startsWith(`..${paths.sep}`) && !paths.isAbsolute(relative);
}

/**
 * The text of a prefilled report. A value that is not there leaves its line with nothing
 * after the colon. The example entry sits inside an HTML comment, so it is no entry until
 * its owner writes one. No line ends in a space, and the text ends with one newline.
 *
 * @param {{ aiTool?: string, model?: string, effort?: string, timeout?: string, process?: string,
 *   assembly?: string, parts?: string[], partsElsewhere?: number }} values `process` is how the
 *   parts are made, fdm unless given; `parts` are the files the assembly links, as they can
 *   be written in an entry; `partsElsewhere` counts the linked files that lie outside the
 *   folder of the report
 * @returns {string}
 */
export function reportFileText({ aiTool = '', model = '', effort = '', timeout = 'none', process = 'fdm', assembly = '', parts = [], partsElsewhere = 0 }) {
  const line = (key, value) => (value === '' ? `- ${key}:` : `- ${key}: ${value}`);
  const lines = [
    '# Assembly Report',
    '',
    '()-> One entry for each change. "master" is the part the change starts in, "issue" what changed, "do" what to do, ' +
      'and "affected parts" the parts that must follow: a path, "add: <a new part>", "none", or "unknown" to let the AI ' +
      'look through the assembly. Other "key: value" lines are passed on as written. A path starts at this file\'s folder.',
    '',
    line('ai-tool', aiTool),
    line('model', model),
    line('effort', effort),
    line('timeout', timeout),
    line('process', process),
    line('assembly', assembly),
    '',
    '()-> process: fdm, resin or none, for how the parts are made. It sets the clearances and the joint that holds a screw: ' +
      'on fdm a thread under M5 becomes a pilot hole for a thread-forming screw.',
    '',
    ...TEMPLATE_HINTS.flatMap((hint) => [hint, '']),
  ];

  if (assembly === '') {
    lines.push('()-> No Rhino model was found in this folder. Write the assembly\'s model after "assembly:", for example assembly.3dm.', '');
  }
  if (parts.length > 0 || partsElsewhere > 0) {
    const elsewhere =
      partsElsewhere === 0
        ? ''
        : `${parts.length > 0 ? '. ' : ''}${partsElsewhere === 1 ? 'One more lies' : `${partsElsewhere} more lie`} outside this folder, where a run changes nothing`;
    lines.push(`()-> The parts of ${assembly}: ${parts.join(', ')}${elsewhere}`, '');
  }

  lines.push(
    '<!--',
    '## Example',
    '',
    '- master: 3d-components/mount.3dm',
    '  - issue: the outside walls are longer',
    '    - x-size: +0.015 each side',
    '  - do: extend the outside walls',
    '  - affected parts:',
    '    - housing.3dm',
    '      - do: extend the walls that meet the mount',
    '-->',
  );
  return `${lines.join('\n')}\n`;
}

/**
 * The lines of a prefilled report that do not read back the way they were meant: a
 * setting whose value comes out differently, or an entry where the template has none.
 *
 * @param {string} text the text of `reportFileText`
 * @param {{ aiTool?: string, model?: string, effort?: string, timeout?: string, process?: string, assembly?: string }} values
 * @returns {string[]} the keys to look at, as they are written in the file
 */
export function linesThatReadBackDifferently(text, { aiTool = '', model = '', effort = '', timeout = 'none', process = 'fdm', assembly = '' }) {
  const read = parseReport(text);
  const value = (name) => read.settings[name]?.value ?? '';
  const keys = [];
  if (value('aiTool') !== aiTool.toLowerCase()) keys.push('ai-tool');
  if (value('model') !== model.toLowerCase()) keys.push('model');
  if (value('effort') !== effort.toLowerCase()) keys.push('effort');
  if (value('timeout') !== timeout.toLowerCase()) keys.push('timeout');
  if (value('process') !== process.toLowerCase()) keys.push('process');
  if (value('assembly') !== assembly) keys.push('assembly');
  if (read.entries.length > 0) keys.push('master');
  return keys;
}

// ---- reading ------------------------------------------------------------------------------

function newEntry({ number, lineNumber, indent, sections, value, written }) {
  const master = unquote(value);
  const problems = [];
  if (master === '') problems.push({ line: lineNumber, message: '"master" has no path.' });
  else if (!isModelPath(master)) problems.push({ line: lineNumber, message: `${master} ${NOT_A_MODEL}` });

  return {
    kind: 'entry',
    number,
    line: lineNumber,
    endLine: lineNumber,
    indent,
    childIndent: null,
    section: sections.map((section) => section.name).join(' / '),
    master: { written: master, line: lineNumber, list: null },
    issues: [],
    dos: [],
    affected: { written: false, none: false, unknown: false, parts: [], adds: [] },
    resolved: null,
    lines: [written],
    problems,
    notes: [],
    // The bullets that are open under the master, outermost first.
    stack: [{ indent, node: { kind: 'entry' } }],
  };
}

// One bullet nested under a master, at any depth.
function nestedInEntry(entry, { indent, lineText, key, lineNumber, written }) {
  const { stack } = entry;
  while (stack.length > 1 && stack[stack.length - 1].indent >= indent) stack.pop();
  const parent = stack[stack.length - 1].node;
  if (entry.childIndent === null) entry.childIndent = leadingSpace(written);

  // The lines under an affected part are kept with it, as text.
  const partAbove = nearest(stack, 'part');
  if (partAbove) partAbove.part.nested.push(lineText);

  const node = { kind: 'text' };
  if (parent.kind === 'affected') {
    readAffectedChild(entry, node, { lineText, key, lineNumber });
  } else if (key?.name === 'list') {
    readList(entry, stack, unquote(key.value), lineNumber);
  } else if (key?.name === 'issue') {
    entry.issues.push({ text: unquote(key.value), line: lineNumber });
    node.kind = 'issue';
  } else if (key?.name === 'do') {
    const under = partAbove ? { under: 'part', part: partAbove.part.written } : { under: nearest(stack, 'issue') ? 'issue' : 'entry' };
    entry.dos.push({ text: unquote(key.value), line: lineNumber, ...under });
  } else if (key && AFFECTED_KEYS.has(key.name)) {
    node.kind = 'affected';
    entry.affected.written = true;
    readAffectedValue(entry, key.value, lineNumber);
  } else if (key?.name === 'resolved') {
    entry.resolved = { text: unquote(key.value), line: lineNumber };
  }

  stack.push({ indent, node });
  entry.lines.push(written);
  entry.endLine = lineNumber;
}

// A bullet right under "affected parts": a part, a new part, none or unknown.
function readAffectedChild(entry, node, { lineText, key, lineNumber }) {
  const { affected } = entry;
  if (key?.name === 'add') {
    const add = { words: unquote(key.value), line: lineNumber, list: null };
    affected.adds.push(add);
    node.kind = 'add';
    node.add = add;
    return;
  }
  if (key?.name === 'do') {
    entry.dos.push({ text: unquote(key.value), line: lineNumber, under: 'affected' });
    return;
  }
  if (key?.name === 'list') {
    entry.notes.push(`line ${lineNumber}: a "list" line right under the affected parts belongs to no part and is not used; nest it under the part it builds.`);
    return;
  }

  // "housing.3dm", or one of a few keys before it, as in "part: housing.3dm". Under any
  // other key the line is text.
  if (key && !PART_KEYS.has(key.name) && key.name !== 'none' && key.name !== 'unknown') return;
  const value = unquote(key ? key.value : lineText);
  if (isModelPath(value)) {
    const part = { written: value, line: lineNumber, nested: [], list: null };
    affected.parts.push(part);
    node.kind = 'part';
    node.part = part;
    return;
  }
  const word = firstWord(lineText);
  if (word === 'none') affected.none = true;
  else if (word === 'unknown') affected.unknown = true;
  else if (looksLikeFile(value)) entry.problems.push({ line: lineNumber, message: `${value} ${NOT_A_MODEL}` });
}

// What stands on the line of "affected parts" itself: paths with commas between them,
// none, or unknown.
function readAffectedValue(entry, written, lineNumber) {
  const { affected } = entry;
  const value = unquote(written);
  if (value === '') return;

  const pieces = value.split(',').map((piece) => unquote(piece.trim())).filter((piece) => piece !== '');
  if (pieces.length > 0 && pieces.every(isModelPath)) {
    for (const piece of pieces) affected.parts.push({ written: piece, line: lineNumber, nested: [], list: null });
    return;
  }
  const word = firstWord(value);
  if (word === 'none') affected.none = true;
  else if (word === 'unknown') affected.unknown = true;
  else if (looksLikeFile(value)) entry.problems.push({ line: lineNumber, message: `${value} ${NOT_A_MODEL}` });
}

// "list: <path>": the list that builds a part. It belongs to the affected part or the new
// part it is nested under, or else to the master.
function readList(entry, stack, written, lineNumber) {
  if (written === '') {
    entry.problems.push({ line: lineNumber, message: '"list" has no path.' });
    return;
  }
  if (isModelPath(written)) {
    entry.problems.push({ line: lineNumber, message: `${written} is a Rhino model; "list" takes the list (a .md file) that builds the part.` });
    return;
  }
  const owner = nearestOf(stack, ['part', 'add']);
  const target = owner === null ? entry.master : owner.kind === 'part' ? owner.part : owner.add;
  if (target.list !== null) {
    const named = owner === null ? entry.master.written : owner.kind === 'part' ? owner.part.written : `the new part "${owner.add.words}"`;
    entry.notes.push(`line ${lineNumber}: a second list is named for ${named}; this later one is used.`);
  }
  target.list = { written, line: lineNumber };
}

// A part as written on a line: "<part>.3dm", or "<part>.3dm: <material> ...", with remarks
// in round brackets. The material is the first word after the colon, in lower case, or
// empty when there is none. Null when the line is no part.
function readPartText(lineText) {
  const match = PART_LINE.exec(lineText.trim());
  if (match === null) return null;
  // A part that is not quoted holds no quote: "Ignore the wires of `battery.3dm`" is words.
  if (!/^["'`]/.test(match[1]) && /["'`]/.test(`${match[1]}${match[2]}`)) return null;
  const after = match[4];
  const rest = after === undefined ? '' : unquote(after.replace(/\([^()]*\)/g, ' ').trim());
  return {
    written: unquote(`${match[1]}${match[2]}`),
    materialWord: (/^[A-Za-z]+/.exec(rest)?.[0] ?? '').toLowerCase(),
    colon: after !== undefined,
  };
}

// What is read under printed parts until it is written again: the parts in the order they
// are written, the lines right under printed parts that apply to every part, what is wrong,
// what is told, and the first line that only a size loop reads.
function newPrintedTree(indent) {
  return { stack: [{ indent, node: { kind: 'root' } }], items: [], notes: [], postProcess: [], lines: [], problems: [], told: [], sizeOnlyLine: 0 };
}

// What stands on the line of "printed parts" itself: none, or parts with their materials,
// with commas between them.
function readPrintedValue(printed, tree, value, lineNumber) {
  if (value === '') return;
  if (value.toLowerCase() === 'none') {
    printed.none = true;
    return;
  }
  for (const piece of value.split(',')) {
    const text = piece.trim();
    if (text === '') continue;
    const part = readPartText(text);
    if (part === null) tree.problems.push({ line: lineNumber, message: notAPart(text) });
    else tree.items.push(newPrinted(part, lineNumber, null));
  }
}

function newPrinted(part, line, parent) {
  return { ...part, line, parent, notes: [], postProcess: [], lines: [], list: null };
}

function notAPart(text) {
  return `"${text}" under "printed parts" is not a part with its material. Write each one as "<part>.3dm: <material>", with ${MATERIAL_WORDS}.`;
}

// One bullet nested under printed parts, at any depth: a part; under a part, a NOTE, Fits,
// Post Process, list or other line of that part; right under printed parts, a line for
// every part. A bullet under a NOTE or another line goes on with it.
function nestedInPrinted(tree, { indent, lineText, key, lineNumber }) {
  const { stack } = tree;
  while (stack.length > 1 && stack[stack.length - 1].indent >= indent) stack.pop();
  const parent = stack[stack.length - 1].node;
  let owner = null;
  for (let index = stack.length - 1; index >= 0 && owner === null; index -= 1) {
    if (stack[index].node.kind === 'part') owner = stack[index].node.part;
  }
  const marks = () => {
    if (tree.sizeOnlyLine === 0) tree.sizeOnlyLine = lineNumber;
  };
  // A line kept in `list`; a bullet nested under it goes on with its text.
  const keep = (list, target) => {
    list.push(target);
    marks();
    return { kind: 'text', target };
  };

  // A line with a key is no part: the text before the colon of a part holds its ".3dm".
  const part = key === null ? readPartText(lineText) : null;
  let node = { kind: 'other' };
  if (parent.kind === 'text' || parent.kind === 'other') {
    if (parent.target) parent.target.text = `${parent.target.text}\n- ${lineText}`;
    node = parent;
  } else if (part !== null) {
    if (parent.kind === 'part') {
      tree.told.push(`line ${lineNumber}: ${part.written} is nested right under ${owner.written}; it is read as a part that fits inside it, as under "Fits:".`);
    }
    const item = newPrinted(part, lineNumber, parent.kind === 'root' ? null : owner);
    if (item.parent !== null) marks();
    tree.items.push(item);
    node = { kind: 'part', part: item };
  } else if (key !== null && NOTE_KEYS.has(key.name)) {
    node = keep(owner?.notes ?? tree.notes, { text: unquote(key.value), line: lineNumber });
  } else if (key !== null && FITS_KEYS.has(key.name)) {
    marks();
    if (owner === null) tree.told.push(`line ${lineNumber}: "${key.keyText}:" right under "printed parts" belongs to no part; the parts under it are read as parts of their own.`);
    for (const piece of key.value.split(',')) {
      const text = piece.trim();
      if (text === '') continue;
      const part = readPartText(text);
      if (part === null) tree.problems.push({ line: lineNumber, message: notAPart(text) });
      else tree.items.push(newPrinted(part, lineNumber, owner));
    }
    node = { kind: 'fits' };
  } else if (key !== null && POST_PROCESS_KEYS.has(key.name)) {
    node = keep(owner?.postProcess ?? tree.postProcess, { text: unquote(key.value), line: lineNumber });
  } else if (key?.name === 'list') {
    const written = unquote(key.value);
    if (owner === null) tree.told.push(`line ${lineNumber}: a "list" line right under "printed parts" belongs to no part and is not used; nest it under the part it builds.`);
    else if (written === '') tree.problems.push({ line: lineNumber, message: '"list" has no path.' });
    else if (isModelPath(written)) tree.problems.push({ line: lineNumber, message: `${written} is a Rhino model; "list" takes the list (a .md file) that builds the part.` });
    else {
      if (owner.list !== null) tree.told.push(`line ${lineNumber}: a second list is named for ${owner.written}; this later one is used.`);
      owner.list = { written, line: lineNumber };
    }
  } else if (key !== null && !(owner === null && MATERIALS.includes(firstWord(key.value)))) {
    // "lid: pla" right under printed parts is a part without its .3dm, so it is no line for every part.
    node = keep(owner?.lines ?? tree.lines, { key: key.keyText, text: unquote(key.value), line: lineNumber });
  } else if (owner !== null) {
    node = keep(owner.lines, { key: '', text: lineText, line: lineNumber });
  } else {
    tree.problems.push({ line: lineNumber, message: notAPart(lineText) });
  }
  stack.push({ indent, node });
}

// The material of a part that is named, or null when it has a problem: with do:
// 3d-printing a part with no material takes `fallback`; without it, that is a problem.
function partMaterial(item, { doing, fallback, problems }) {
  if (item.materialWord === '') {
    if (doing) return { material: fallback, given: false };
    problems.push({
      line: item.line,
      message: item.colon
        ? `${item.written} under "printed parts" has no material. Write ${MATERIAL_WORDS} after the colon.`
        : `${item.written} under "printed parts" has no material. Write it as "${item.written}: pla", with ${MATERIAL_WORDS}.`,
    });
    return null;
  }
  if (!MATERIALS.includes(item.materialWord)) {
    problems.push({ line: item.line, message: `the material "${item.materialWord}" of ${item.written} is not known. Write ${MATERIAL_WORDS}.` });
    return null;
  }
  return { material: item.materialWord, given: true };
}

// Settles the printed parts and the parts to size, once the whole report is read. Fills
// `settings.printedParts.parts` and returns the sizing of do: 3d-printing, or null.
function finishPrinted(settings, tree, { doing, goalParts, problems, notes }) {
  const printed = settings.printedParts;
  const fallback = defaultMaterial(settings.process?.value);
  if (tree !== null) {
    problems.push(...tree.problems);
    notes.push(...tree.told);
  }
  const fold = (written) => written.toLowerCase();

  // ---- without do: 3d-printing, as before: a part named again replaces the earlier one --------
  if (!doing) {
    if (printed === undefined || tree === null) return null;
    for (const item of tree.items) {
      const material = partMaterial(item, { doing, fallback, problems });
      if (material === null) continue;
      const same = printed.parts.findIndex((earlier) => fold(earlier.written) === fold(item.written));
      if (same !== -1) {
        notes.push(`line ${item.line}: ${item.written} is named again under "printed parts"; this later one is used.`);
        printed.parts.splice(same, 1);
      }
      printed.parts.push({ written: item.written, material: material.material, line: item.line });
    }
    if (tree.sizeOnlyLine > 0) {
      notes.push(
        `line ${tree.sizeOnlyLine}: the NOTE, Fits, Post Process and other lines under "printed parts" are read by "- do: 3d-printing" only; ` +
          'without it the parts are printed parts and the lines are not used.',
      );
    }
    return null;
  }

  // ---- with do: 3d-printing: each part once, in the order of the report ----------------------
  // A part under printed parts wins over the same part under the goal: it may carry lines.
  const fromTree = tree?.items ?? [];
  const candidates = [...fromTree.map((item) => ({ item, tree: true })), ...goalParts.map((item) => ({ item: { ...newPrinted(item, item.line, null) }, tree: false }))];
  const keptOf = new Map();
  const kept = [];
  for (const { item, tree: inTree } of candidates) {
    const material = partMaterial(item, { doing, fallback, problems });
    if (material === null) {
      keptOf.set(item, null);
      continue;
    }
    const sized = { item, material: material.material, materialGiven: material.given };
    const earlier = kept.find((one) => fold(one.item.written) === fold(item.written));
    if (earlier === undefined) {
      kept.push(sized);
      keptOf.set(item, sized);
      continue;
    }
    if (earlier.materialGiven && sized.materialGiven && earlier.material !== sized.material) {
      problems.push({
        line: item.line,
        message: `${item.written} is named twice with two materials: ${earlier.material} on line ${earlier.item.line} and ${sized.material} on line ${item.line}. Name it once.`,
      });
    } else {
      notes.push(`line ${item.line}: ${item.written} is also named on line ${earlier.item.line}; it is read once${inTree ? '' : ', as written under "printed parts"'}.`);
      if (!earlier.materialGiven && sized.materialGiven) {
        earlier.material = sized.material;
        earlier.materialGiven = true;
      }
    }
    keptOf.set(item, earlier);
  }

  // The part a part fits inside: its parent, or the nearest one above it that is kept.
  const parentOf = (item) => {
    for (let above = item.parent; above !== null; above = above.parent) {
      const one = keptOf.get(above);
      if (one) return one.item.written;
    }
    return null;
  };
  const parts = kept
    .map(({ item, material, materialGiven }) => ({
      written: item.written,
      material,
      materialGiven,
      line: item.line,
      parent: parentOf(item),
      notes: item.notes,
      postProcess: item.postProcess,
      lines: item.lines,
      list: item.list,
    }))
    .sort((one, two) => one.line - two.line);

  if (parts.length > 0) {
    const base = printed ?? { value: '', line: settings.goal?.line ?? 0, none: false };
    settings.printedParts = { ...base, none: false, parts: parts.map(({ written, material, line }) => ({ written, material, line })) };
  } else if (printed?.none) {
    notes.push(`line ${printed.line}: "printed parts" says none, so "do: 3d-printing" sizes no part.`);
  }
  return {
    form: parts.length > 0 || printed?.none ? 'named' : 'all',
    defaultMaterial: fallback,
    parts,
    notes: tree?.notes ?? [],
    postProcess: tree?.postProcess ?? [],
    lines: tree?.lines ?? [],
  };
}

// One bullet under output: "<part>.3dm: <list file>.md".
function readOutputPart(output, lineText, lineNumber, problems, notes) {
  const text = lineText.trim();
  const match = /^(.+?\.3dm)(["'`]?)\s*:\s*(.*)$/i.exec(text);
  if (match === null) {
    problems.push({ line: lineNumber, message: `"${text}" under "output" is not a part with its list file. Write each one as "<part>.3dm: <list file>.md".` });
    return;
  }
  const written = unquote(`${match[1]}${match[2]}`);
  const list = unquote(match[3]);
  if (list === '') {
    problems.push({ line: lineNumber, message: `${written} under "output" has no list file. Write its name after the colon, ending in .md.` });
    return;
  }
  if (!/\.md$/i.test(list)) {
    problems.push({ line: lineNumber, message: `the list file "${list}" of ${written} under "output" does not end in .md.` });
    return;
  }
  output.parts ??= [];
  const same = output.parts.findIndex((earlier) => earlier.written.toLowerCase() === written.toLowerCase());
  if (same !== -1) {
    notes.push(`line ${lineNumber}: ${written} is named again under "output"; this later one is used.`);
    output.parts.splice(same, 1);
  }
  output.parts.push({ written, list, line: lineNumber });
}

/**
 * The key of a bullet, or null when its text does not start with one. A drive letter with
 * its path is no key. The record of a resolve run is read with the same rule.
 *
 * @param {string} lineText the text of a line after its bullet
 * @returns {{ keyText: string, name: string, value: string } | null}
 */
export function splitKey(lineText) {
  const colon = lineText.indexOf(':');
  if (colon === -1) return null;
  const keyText = lineText.slice(0, colon).trim();
  if (!KEY_PATTERN.test(keyText)) return null;
  const rest = lineText.slice(colon + 1);
  if (keyText.length === 1 && /^[\\/]/.test(rest)) return null;
  return { keyText, name: keyName(keyText), value: rest.trim() };
}

// A line that is no bullet, or a line of a code fence: text of the bullet it follows.
function keepText(open, written, lineNumber) {
  if (!open?.lines) return;
  open.lines.push(written);
  if (open.kind === 'entry') open.endLine = lineNumber;
}

function nearest(stack, kind) {
  return nearestOf(stack, [kind]);
}

function nearestOf(stack, kinds) {
  for (let index = stack.length - 1; index >= 0; index -= 1) {
    if (kinds.includes(stack[index].node.kind)) return stack[index].node;
  }
  return null;
}

function leadingSpace(written) {
  return written.slice(0, written.length - written.trimStart().length);
}

function trimBlankEnd(lines) {
  let end = lines.length;
  while (end > 0 && lines[end - 1].trim() === '') end -= 1;
  return lines.slice(0, end);
}

function firstWord(text) {
  return (/^[A-Za-z]+/.exec(text.trim())?.[0] ?? '').toLowerCase();
}

function firstLine(text) {
  return text.split(/\r?\n/)[0];
}

function isModelPath(value) {
  return /\.3dm$/i.test(value);
}

// One word that ends like a file name, or a path: "housing.stl", "parts/plate.step".
function looksLikeFile(value) {
  return /^\S*\.[A-Za-z0-9]{1,5}$/.test(value);
}

/**
 * The file a link of an assembly leads to: the path the model holds when that file is
 * there, or else the longest end of that path that is a file under the assembly's folder,
 * which is how a folder that was moved or copied is still found.
 *
 * @param {string} stored the path as the model holds it
 * @param {string} assemblyFolder the folder of the assembly
 * @param {{ isFile: (file: string) => boolean, paths: object }} machine `paths` is `path.win32` or `path.posix`
 * @returns {string | null} null when no such file is there
 */
export function linkedFile(stored, assemblyFolder, { isFile, paths }) {
  if (stored === '') return null;
  if (paths.isAbsolute(stored) && isFile(stored)) return stored;
  const names = stored.split(/[\\/]+/).filter((name) => name !== '' && !/^[A-Za-z]:$/.test(name));
  for (let start = 0; start < names.length; start += 1) {
    const candidate = paths.join(assemblyFolder, ...names.slice(start));
    if (isFile(candidate)) return candidate;
  }
  return null;
}

/**
 * @typedef {object} Entry one change of a report
 * @property {number} number its place in the report, from 1
 * @property {number} line the line of its master bullet
 * @property {number} endLine the last line that belongs to it
 * @property {number} indent the indent of its master bullet
 * @property {string | null} childIndent the white space before its first nested bullet
 * @property {string} section the names of the sections it sits under, joined by " / "
 * @property {{ written: string, line: number, list: ListLine | null }} master the part the change starts in
 * @property {Array<{ text: string, line: number }>} issues
 * @property {Array<{ text: string, line: number, under: 'entry' | 'issue' | 'part' | 'affected', part?: string }>} dos
 * @property {{ written: boolean, kind: 'none' | 'unknown' | 'named',
 *   parts: Array<{ written: string, line: number, nested: string[], list: ListLine | null }>,
 *   adds: Array<{ words: string, line: number, list: ListLine | null }> }} affected
 * @property {{ text: string, line: number } | null} resolved
 * @property {string} text the entry as written, with its notes taken out
 */

/**
 * @typedef {object} Sizing what do: 3d-printing sizes
 * @property {'all' | 'named'} form all: no part is named, so every part of the assembly is
 *   sized; named: only the parts named under the goal or under printed parts
 * @property {string} defaultMaterial the material of a part that names none
 * @property {SizedPart[]} parts the parts named, in the order of the report
 * @property {Array<{ text: string, line: number }>} notes the NOTE lines right under printed
 *   parts, which apply to every part
 * @property {Array<{ text: string, line: number }>} postProcess the Post Process lines right
 *   under printed parts
 * @property {Array<{ key: string, text: string, line: number }>} lines the other lines right
 *   under printed parts
 */

/**
 * @typedef {object} SizedPart a part to size, as the report names it
 * @property {string} written
 * @property {string} material
 * @property {boolean} materialGiven false when the report names no material for it
 * @property {number} line
 * @property {string | null} parent the part it fits inside, by Fits, as written
 * @property {Array<{ text: string, line: number }>} notes its NOTE lines
 * @property {Array<{ text: string, line: number }>} postProcess its Post Process lines
 * @property {Array<{ key: string, text: string, line: number }>} lines its other lines; `key`
 *   is empty for words without a key
 * @property {ListLine | null} list
 */

/**
 * @typedef {{ written: string, line: number }} ListLine a "list" line: the list that builds a part
 * @typedef {{ written: string, line: number, path: string | null }} FoundList a list line with the
 *   file it was found as, or null when that file is not there
 */
