// Checks a list with ListCheck, the console program that reads it with the plugin's own
// parser, and sends a list with errors back to the AI for a corrected one.
//
// The parser sees what is written. What only Rhino can tell, such as a cut that fails or a
// cutter that reaches nothing, shows when the list is run in Rhino.

import path from 'node:path';

import { extractList } from './answer.mjs';
import { ToolError } from './errors.mjs';
import { TOOL_DIR } from './prompt.mjs';

// How long the checker may take. It reads one text and ends.
const CHECKER_TIMEOUT_MS = 60000;

/**
 * Where the built checker is, seen from the tool's folder.
 *
 * @param {string} [toolDir]
 */
export function checkerPath(toolDir = TOOL_DIR) {
  return path.resolve(toolDir, '..', 'listCheck', 'bin', 'Release', 'net8.0', 'ListCheck.dll');
}

/**
 * Finds what a check needs: `dotnet` on PATH and the built checker. The checker is never
 * built from here. When either is missing, the note says how to build it.
 *
 * @param {object} machine
 * @param {(name: string) => string | null} machine.findProgram
 * @param {{ statSync: Function }} machine.fs
 * @param {string} [machine.toolDir]
 * @param {string} [machine.checkerDll] the checker to use in place of the built one
 * @returns {{ ok: true, dotnet: string, dll: string } | { ok: false, note: string, reason: string, build: string }}
 *   without the checker: the note of a run that goes on unchecked, and its two halves (why
 *   there is no checker, and the command that builds it) for a job that cannot go on
 */
export function locateChecker({ findProgram, fs, toolDir = TOOL_DIR, checkerDll }) {
  const dll = checkerDll ?? checkerPath(toolDir);
  const project = path.resolve(toolDir, '..', 'listCheck', 'ListCheck.csproj');
  const build = `dotnet build "${project}" -c Release`;

  const dotnet = findProgram('dotnet');
  if (!dotnet) {
    return {
      ok: false,
      note: `The list is not checked: dotnet was not found on PATH. With the .NET SDK installed, build the checker once with: ${build}`,
      reason: 'dotnet was not found on PATH',
      build,
    };
  }
  let built = false;
  try {
    built = fs.statSync(dll).isFile();
  } catch {
    // Not built.
  }
  if (!built) {
    return {
      ok: false,
      note: `The list is not checked: the checker is not built. Build it once with: ${build}`,
      reason: 'the checker is not built',
      build,
    };
  }
  return { ok: true, dotnet, dll };
}

/**
 * Reads a list with the checker. The list is given as text.
 *
 * The checker also looks for the files the list imports. A relative import path starts at
 * `baseFolder`; without one the list has no folder, and its relative paths are not looked
 * for (the report then has an info line that says so).
 *
 * @param {string} list
 * @param {{ dotnet: string, dll: string }} checker the result of `locateChecker`
 * @param {object} machine
 * @param {Function} machine.startProgram
 * @param {Record<string, string | undefined>} machine.env
 * @param {string} machine.platform
 * @param {{ baseFolder?: string | null }} [options] where the relative import paths of the list start
 * @returns {Promise<ListCheckResult | { ok: false, note: string }>}
 */
export function checkList(list, checker, machine, { baseFolder = null } = {}) {
  const base = baseFolder === null || baseFolder === undefined || baseFolder === '' ? [] : ['--base', baseFolder];
  return askChecker([checker.dll, '--json', ...base, '-'], list, checker, machine);
}

/**
 * Reads a list with the checker. The list is a file, which the checker reads itself, so
 * the relative import paths of the list start at the folder of that file, and a list that
 * imports itself is found.
 *
 * @param {string} file the full path of the list file
 * @param {{ dotnet: string, dll: string }} checker the result of `locateChecker`
 * @param {object} machine as for `checkList`
 * @returns {Promise<ListCheckResult | { ok: false, note: string }>}
 */
export function checkListFile(file, checker, machine) {
  return askChecker([checker.dll, '--json', file], undefined, checker, machine);
}

// Starts the checker and reads its report.
async function askChecker(args, input, checker, { startProgram, env, platform }) {
  const result = await startProgram({
    program: checker.dotnet,
    args,
    ...(input === undefined ? {} : { input }),
    env,
    timeoutMs: CHECKER_TIMEOUT_MS,
    platform,
  });

  const broken = (why) => ({ ok: false, note: `The list is not checked: the checker did not work (${why}).` });
  if (result.error) return broken(result.error.message);
  if (result.timedOut) return broken('it did not finish in time');
  // 0 is a list without errors, 1 a list with errors. Anything else is the checker failing.
  if (result.status !== 0 && result.status !== 1) {
    const said = result.stderr.trim().split(/\r?\n/)[0] ?? '';
    return broken(said === '' ? `exit code ${result.status}` : said);
  }

  let report;
  try {
    report = JSON.parse(result.stdout);
  } catch {
    return broken('its report could not be read');
  }
  const diagnostics = Array.isArray(report?.diagnostics) ? report.diagnostics : [];
  const ofLevel = (level) =>
    diagnostics
      .filter((entry) => entry?.level === level)
      .map((entry) => ({ line: Number(entry.line) || 0, message: String(entry.message ?? '') }));
  const fileName = typeof report?.fileName === 'string' && report.fileName !== '' ? report.fileName : null;
  const count = (value) => (Number.isInteger(value) && value >= 0 ? value : null);
  const imports = (Array.isArray(report?.imports) ? report.imports : []).map((entry) => ({
    line: Number(entry?.line) || 0,
    header: String(entry?.header ?? ''),
    path: String(entry?.path ?? ''),
    kind: typeof entry?.kind === 'string' ? entry.kind : null,
    resolved: typeof entry?.resolved === 'string' ? entry.resolved : null,
    found: typeof entry?.found === 'boolean' ? entry.found : null,
  }));
  return {
    ok: true,
    errors: ofLevel('error'),
    warnings: ofLevel('warning'),
    infos: ofLevel('info'),
    fileName,
    elements: count(report?.elements),
    parts: count(report?.parts),
    imports,
  };
}

/**
 * Asks the checker what model a name stands for, by the rules of the FileName line of a
 * list: ".3dm" is added once, a folder in front is kept, and a name that cannot be a file
 * name is turned down with the reason. The rules live in the checker and nowhere else.
 *
 * @param {string} name the name as a person wrote it
 * @param {{ dotnet: string, dll: string }} checker the result of `locateChecker`
 * @param {object} machine
 * @param {Function} machine.startProgram
 * @param {Record<string, string | undefined>} machine.env
 * @param {string} machine.platform
 * @returns {Promise<{ ok: true, fileName: string } | { ok: false, problem: string } | { ok: false, broken: string }>}
 *   `problem` says why the name cannot be used; `broken` says that the checker did not work
 */
export async function checkFileName(name, checker, { startProgram, env, platform }) {
  const result = await startProgram({
    program: checker.dotnet,
    args: [checker.dll, '--file-name', name],
    env,
    timeoutMs: CHECKER_TIMEOUT_MS,
    platform,
  });

  if (result.error) return { ok: false, broken: result.error.message };
  if (result.timedOut) return { ok: false, broken: 'it did not finish in time' };
  let answer;
  try {
    answer = JSON.parse(result.stdout);
  } catch {
    const said = result.stderr.trim().split(/\r?\n/)[0] ?? '';
    return { ok: false, broken: said === '' ? `exit code ${result.status}` : said };
  }
  if (result.status === 0 && typeof answer?.fileName === 'string' && answer.fileName !== '') {
    return { ok: true, fileName: answer.fileName };
  }
  if (result.status === 1 && typeof answer?.problem === 'string') return { ok: false, problem: answer.problem };
  return { ok: false, broken: 'its answer could not be read' };
}

/**
 * The diagnostics of a check as lines, errors first: `error, line 16: Cannot read ...`.
 *
 * @param {{ errors: Diagnostic[], warnings: Diagnostic[], infos: Diagnostic[] }} check
 * @param {{ infos?: boolean }} [options] whether the info lines are wanted too
 * @returns {string[]}
 */
export function diagnosticLines(check, { infos = false } = {}) {
  const lines = [];
  const add = (level, entries) => {
    for (const entry of entries) lines.push(`${level}${entry.line > 0 ? `, line ${entry.line}` : ''}: ${entry.message}`);
  };
  add('error', check.errors);
  add('warning', check.warnings);
  if (infos) add('info', check.infos);
  return lines;
}

/**
 * How many errors and warnings a check found, in words: "2 errors and 1 warning".
 *
 * @param {{ errors: Diagnostic[], warnings: Diagnostic[] }} check
 */
export function countText(check) {
  const errors = `${check.errors.length} ${check.errors.length === 1 ? 'error' : 'errors'}`;
  const warnings = `${check.warnings.length} ${check.warnings.length === 1 ? 'warning' : 'warnings'}`;
  if (check.warnings.length === 0) return errors;
  if (check.errors.length === 0) return warnings;
  return `${errors} and ${warnings}`;
}

/**
 * Sends a list with errors back to the AI, round after round, until it has none or the
 * rounds are used up. A corrected list replaces the one before it only when it has fewer
 * errors. Warnings alone never start a round.
 *
 * A round that fails (the AI tool fails, or answers with no list) leaves the list as it is.
 *
 * @param {object} job
 * @param {string} job.list
 * @param {{ errors: Diagnostic[], warnings: Diagnostic[], infos: Diagnostic[] }} job.check the check of that list
 * @param {number} job.rounds how many rounds may be made
 * @param {(list: string, check: object) => Promise<string>} job.ask asks the AI for a corrected list and returns its answer
 * @param {(list: string) => Promise<object>} job.checkAgain the result of `checkList` for a list
 * @param {(line: string) => void} job.say tells the person what happens
 * @returns {Promise<{ list: string, check: object, rounds: number }>} the best list, its check, and the rounds made
 */
export async function repairList({ list, check, rounds, ask, checkAgain, say }) {
  let best = { list, check };
  let made = 0;

  while (made < rounds && best.check.errors.length > 0) {
    made += 1;
    say(`Asking for a corrected list (repair round ${made} of ${rounds}).`);

    let answer;
    try {
      answer = await ask(best.list, best.check);
    } catch (error) {
      if (!(error instanceof ToolError)) throw error;
      say(`The repair round failed, so the list stays as it is. ${error.message}`);
      break;
    }

    const corrected = extractList(answer);
    if (corrected === null) {
      say('The answer of the repair round holds no list, so the list stays as it is.');
      continue;
    }
    const again = await checkAgain(corrected);
    if (!again.ok) {
      say(again.note);
      break;
    }
    if (again.errors.length < best.check.errors.length) {
      best = { list: corrected, check: again };
      say(again.errors.length === 0 && again.warnings.length === 0 ? 'The corrected list has no errors.' : `The corrected list has ${countText(again)}:`);
      for (const line of diagnosticLines(again)) say(`  ${line}`);
    } else {
      say(`The corrected list is not better (${countText(again)}), so the list before it is kept.`);
    }
  }
  return { ...best, rounds: made };
}

/**
 * @typedef {{ line: number, message: string }} Diagnostic
 *   line 0 means the diagnostic belongs to no line
 *
 * @typedef {{ line: number, header: string, path: string, kind: 'model' | 'mesh' | 'step' | 'list' | null,
 *   resolved: string | null, found: boolean | null }} ImportEntry
 *   one part of a list that imports a file: the line of its Import line, the name of its
 *   header, the path as written, the kind of file (null for an ending that cannot be
 *   imported), the full path (null when the path is relative and the list has no folder),
 *   and whether the file is there (null when it was not looked for)
 *
 * @typedef {{ ok: true, errors: Diagnostic[], warnings: Diagnostic[], infos: Diagnostic[], fileName: string | null,
 *   elements: number | null, parts: number | null, imports: ImportEntry[] }} ListCheckResult
 *   `fileName` is the model the list names in its document block, ending in ".3dm", or
 *   null. `elements` and `parts` say how many elements the list has and how many parts
 *   they hold, import parts and sequences counted; null from a checker that does not say
 */
