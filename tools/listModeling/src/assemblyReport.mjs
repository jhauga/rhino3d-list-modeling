// An assembly report: the file assembly-report.md, a loose list of the changes an
// assembly needs. Each entry names the part a change starts in (master), what changed
// (issue), what to do (do) and the parts that must follow (affected parts).
//
// The command has to find little in it: the assembly, the master of each entry, its
// affected parts, and whether the entry is resolved. Everything else in an entry is
// passed on word for word. The lines are read by the rules of a prompt.md.

import path from 'node:path';

import { KEY_PATTERN, htmlComment, isNoteLine, keyName, splitLine, unquote } from './configFolder.mjs';
import { resolvePath } from './resolve.mjs';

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
]);

// The settings whose value keeps its case: a path, or words for the AI.
const CASE_KEPT = new Set(['assembly', 'output', 'goal']);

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
 *   process, output, goal, printed parts), the start of an entry (master), or a note of
 *   the report that is passed on. A setting written again replaces the earlier one, with
 *   a note. The values of assembly, output and goal keep their case; the others are read
 *   in lower case.
 * - goal may go on in the bullets nested under it; they are part of its text.
 * - printed parts takes "<part>.3dm: <material>" in the bullets nested under it, or on its
 *   own line with commas between them, or none. A material is one of `MATERIALS`.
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
 *     `printedParts` also has `parts`, an array of `{ written, material, line }`, and `none`
 *   context: Array<{ line: number, text: string }>,
 *   entries: Entry[],
 *   notes: string[],
 *   problems: Array<{ line: number, message: string }>,
 * }} `problems` holds what stops a run and can be told from the text alone, and only for
 *   entries that are not resolved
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
  // The lines that go on with the goal, and what is wrong under printed parts; each is
  // started again when its setting is written again.
  let goalLines = [];
  let printedProblems = [];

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
          printedProblems = [];
          open.printed = printed;
          readPrintedValue(printed, value, lineNumber, printedProblems, notes);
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
      open.goal.push(`${bullet} ${lineText}`);
    } else if (open.printed) {
      readPrintedPart(open.printed, lineText, lineNumber, printedProblems, notes);
    } else if (!open.noted) {
      notes.push(`line ${lineNumber}: nothing is read under "${open.keyText}"; what is nested here is skipped.`);
      open.noted = true;
    }
  });

  if (settings.goal !== undefined && goalLines.length > 0) {
    settings.goal.value = [settings.goal.value, ...goalLines].filter((piece) => piece !== '').join('\n');
  }
  if (settings.printedParts?.parts.length > 0) settings.printedParts.none = false;

  const problems = [...printedProblems];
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
    notes,
    problems,
  };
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
 * Looks for the files a report names.
 *
 * A path that is not complete is looked for in this order, and the first file that is
 * there wins: the folder of the report; the current folder; for an affected part, the
 * folder of the master and then the folder of the assembly; and for an affected part
 * written as a bare file name, the parts the assembly links, by file name, whatever the
 * case. A complete path is taken as it is. The paths of a resolved entry are not looked
 * for: a run skips it.
 *
 * The output folder and every list a report names are taken from the folder of the report.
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
 * @returns {{
 *   assembly: { written: string, line: number, path: string | null },
 *   output: { written: string, line: number, path: string | null },
 *   links: Array<{ block: string, file: string, path: string | null, placements?: object[] }> | null,
 *   read: object | null,
 *   entries: Array<Entry & { masterPath: string | null, masterList: FoundList | null,
 *     parts: Array<{ written: string, line: number, path: string | null, place: string, list: FoundList | null }>,
 *     adds: Array<{ words: string, line: number, list: FoundList | null }> }>,
 *   notes: string[],
 *   problems: Array<{ line: number, message: string }>,
 *   listProblems: Array<{ line: number, message: string }>,
 * }} `links` is null when the assembly's links were not read; the `path` of a link is
 *   the file it leads to, or null when that file is not there. `read` is what `linksOf`
 *   returned. The `path` of `output` is null when the report has no output line
 */
export function findPaths(report, { fs, reportFolder, cwd, homedir, platform, linksOf }) {
  const paths = platform === 'win32' ? path.win32 : path.posix;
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

  const first = [{ folder: reportFolder, words: 'the folder of the report' }];
  if (!sameFolder(reportFolder, cwd)) first.push({ folder: cwd, words: 'the current folder' });

  // The file a written path stands for, or null. `tried` lists where it was looked for.
  // A report written on Windows may hold backslashes; elsewhere they are read as slashes.
  const look = (asWritten, places) => {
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
    problems.push({
      line,
      message: `${written} was not found. It was looked for in ${tried.join(', ')}${among ? ', and among the parts the assembly links' : ''}.`,
    });
  };
  // A path that belongs to the report, not to a part: taken from the folder of the report.
  const fromReport = (asWritten) => resolvePath(platform === 'win32' ? asWritten : asWritten.replace(/\\/g, '/'), reportFolder, where);
  const findList = (list) => {
    if (list === null || list === undefined) return null;
    const full = fromReport(list.written);
    const found = { ...list, path: isFile(full) ? full : null };
    if (found.path === null) listProblems.push({ line: list.line, message: `the list ${list.written} was not found (${full}).` });
    return found;
  };

  // ---- the output folder ----------------------------------------------------------------
  const outputSetting = report.settings.output;
  const output = { written: outputSetting?.value ?? '', line: outputSetting?.line ?? 0, path: null };
  if (output.written !== '' && !isModelPath(output.written)) {
    output.path = fromReport(output.written);
    const kind = kindOf(output.path);
    if (kind === 'file') {
      problems.push({ line: output.line, message: `"output" names a file (${output.path}); it takes the folder the lists of a run are written into.` });
    } else if (kind === 'none') {
      notes.push(`the output folder ${output.path} is not there yet; a run makes it.`);
    }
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

  problems.sort((one, two) => one.line - two.line);
  listProblems.sort((one, two) => one.line - two.line);
  return { assembly, output, links, read, entries, notes, problems, listProblems };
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
 * @param {string} machine.reportFolder
 * @param {string} machine.platform
 * @returns {{ root: string, files: string[], problems: Array<{ message: string }> }} `root` is the
 *   real path of the folder a run may write in, and `files` the models that were checked
 */
export function checkWrites(found, { fs, reportFolder, platform }) {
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
          `${file} is outside the folder of the report (${reportFolder}), and a resolve run writes only inside it. ` +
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

// What stands on the line of "printed parts" itself: none, or parts with their materials,
// with commas between them.
function readPrintedValue(printed, value, lineNumber, problems, notes) {
  if (value === '') return;
  if (value.toLowerCase() === 'none') {
    printed.none = true;
    return;
  }
  for (const piece of value.split(',')) readPrintedPart(printed, piece, lineNumber, problems, notes);
}

// One printed part: "<part>.3dm: <material>". The material is the first word after the colon.
function readPrintedPart(printed, written, lineNumber, problems, notes) {
  const text = written.trim();
  if (text === '') return;
  const match = /^(.+?\.3dm)(["'`]?)\s*:\s*(.*)$/i.exec(text);
  if (match === null) {
    const alone = unquote(text);
    problems.push({
      line: lineNumber,
      message: isModelPath(alone)
        ? `${alone} under "printed parts" has no material. Write it as "${alone}: pla", with ${MATERIAL_WORDS}.`
        : `"${text}" under "printed parts" is not a part with its material. Write each one as "<part>.3dm: <material>", with ${MATERIAL_WORDS}.`,
    });
    return;
  }

  const part = unquote(`${match[1]}${match[2]}`);
  const word = (/^[A-Za-z]+/.exec(unquote(match[3]))?.[0] ?? '').toLowerCase();
  if (word === '') {
    problems.push({ line: lineNumber, message: `${part} under "printed parts" has no material. Write ${MATERIAL_WORDS} after the colon.` });
    return;
  }
  if (!MATERIALS.includes(word)) {
    problems.push({ line: lineNumber, message: `the material "${word}" of ${part} is not known. Write ${MATERIAL_WORDS}.` });
    return;
  }

  const same = printed.parts.findIndex((earlier) => earlier.written.toLowerCase() === part.toLowerCase());
  if (same !== -1) {
    notes.push(`line ${lineNumber}: ${part} is named again under "printed parts"; this later one is used.`);
    printed.parts.splice(same, 1);
  }
  printed.parts.push({ written: part, material: word, line: lineNumber });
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
 * @typedef {{ written: string, line: number }} ListLine a "list" line: the list that builds a part
 * @typedef {{ written: string, line: number, path: string | null }} FoundList a list line with the
 *   file it was found as, or null when that file is not there
 */
