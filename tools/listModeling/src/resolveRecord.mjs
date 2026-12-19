// What a resolve run keeps of itself: the folder resolved/<date and time>/ beside the
// report, with resolution.md, a copy of the report as it was, and every prompt and
// script; and the line that marks an entry of the report as resolved.

/** The folder beside a report that holds the records of its runs. */
export const RECORD_FOLDER_NAME = 'resolved';

/** The file of a record that says what came of each entry. */
export const RESOLUTION_FILE_NAME = 'resolution.md';

const two = (value) => String(value).padStart(2, '0');

/**
 * The name of the record folder of a run: its start as year, month, day and time.
 *
 * @param {Date} date
 * @returns {string} for example 2026-01-15-093000
 */
export function recordStamp(date) {
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}-${two(date.getHours())}${two(date.getMinutes())}${two(date.getSeconds())}`;
}

/**
 * A moment to the minute, as it is written in a report and in a record.
 *
 * @param {Date} date
 * @returns {string} for example 2026-01-15 09:30
 */
export function minuteText(date) {
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

/**
 * The line that marks an entry as resolved, without its bullet.
 *
 * @param {{ when: Date, stamp: string, handSteps: boolean }} mark `stamp` is the name of
 *   the record folder of the run
 * @returns {string}
 */
export function markerText({ when, stamp, handSteps }) {
  return `resolved: ${minuteText(when)}, ${RECORD_FOLDER_NAME}/${stamp}/${RESOLUTION_FILE_NAME}${handSteps ? ' (hand steps left)' : ''}`;
}

/**
 * Adds the marker of an entry to the text of a report: one bullet after the last line of
 * the entry, as deep as the first bullet under its master, so that it is the last bullet
 * nested under the master. Nothing else of the text changes: not its line ends, not a
 * byte order mark.
 *
 * @param {string} text the report as it is on disk
 * @param {{ endLine: number, indent: number, childIndent: string | null }} entry as `parseReport` gives it
 * @param {string} marker the result of `markerText`
 * @param {number} [added] how many markers this run has put above the entry already
 * @returns {string}
 */
export function addMarker(text, entry, marker, added = 0) {
  const lineEnd = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const indent = entry.childIndent ?? `${' '.repeat(entry.indent)}  `;
  lines.splice(entry.endLine + added, 0, `${indent}- ${marker}`);
  return lines.join(lineEnd);
}

/**
 * The text of resolution.md.
 *
 * @param {object} run
 * @param {string} run.reportName the file name of the report
 * @param {Date} run.started
 * @param {{ aiTool: string, model?: string, effort?: string, timeout: string, repairRounds: number, process: string }} run.settings
 * @param {string} [run.rhino] the version of the Rhino that ran the scripts
 * @param {string | null} [run.stopped] why the run ended before its last entry
 * @param {EntryRecord[]} run.entries one for each entry of the report, in its order
 * @returns {string}
 */
export function resolutionText({ reportName, started, settings, rhino, stopped = null, entries }) {
  const lines = [
    '# Resolution',
    '',
    `- report: ${reportName}`,
    `- started: ${minuteText(started)}`,
    `- ai-tool: ${settings.aiTool}`,
    `- model: ${settings.model ?? "the AI tool's own default"}`,
    `- effort: ${settings.effort ?? "the AI tool's own default"}`,
    `- timeout: ${settings.timeout}`,
    `- repair rounds: ${settings.repairRounds}`,
    `- process: ${settings.process}`,
  ];
  if (rhino) lines.push(`- rhino: ${rhino}`);
  if (stopped) lines.push(`- the run stopped early: ${oneLine(stopped)}`);

  for (const entry of entries) {
    lines.push('', `## Entry ${entry.number}: ${entry.master}`, '');
    if (entry.section) lines.push(`- section: ${entry.section}`);
    for (const issue of entry.issues) lines.push(`- issue: ${issue}`);
    lines.push(`- outcome: ${entry.outcome}${entry.reason ? ` (${oneLine(entry.reason)})` : ''}`);
    if (entry.tries > 0) lines.push(`- tries: ${entry.tries}`);
    if (entry.ai?.calls > 0) lines.push(`- ai tool: ${aiText(entry.ai)}`);

    list(lines, 'what the script said', entry.said);
    list(lines, 'steps left for a person', entry.handSteps);
    if (entry.written?.length > 0) {
      lines.push('- written:');
      for (const file of entry.written) {
        lines.push(`  - ${file.path}${file.backup ? `, backup ${file.backup}` : ', a new part'}`);
        if (file.before) lines.push(`    - before: ${stateText(file.before)}`);
        if (file.after) lines.push(`    - after: ${stateText(file.after)}`);
      }
    }
    list(lines, 'placed in the assembly', entry.placed);
    list(lines, 'swapped in the assembly', entry.replaced);
    if (entry.prompts?.length > 0) lines.push(`- prompts: ${entry.prompts.join(', ')}`);
    if (entry.scripts?.length > 0) lines.push(`- scripts: ${entry.scripts.join(', ')}`);

    for (const failure of entry.failures ?? []) {
      lines.push('', `### Entry ${entry.number}, try ${failure.try}: what went wrong`, '', '```text', ...failure.text.replace(/\s+$/, '').split(/\r?\n/), '```');
    }
  }
  return `${lines.join('\n')}\n`;
}

function list(lines, title, items) {
  if (!items || items.length === 0) return;
  lines.push(`- ${title}:`);
  for (const item of items) lines.push(`  - ${oneLine(item)}`);
}

function oneLine(text) {
  return String(text).replace(/\s*\r?\n\s*/g, ' ').trim();
}

// "2 calls, 14 seconds, $0.0246": what the AI tool reported of itself, added up.
function aiText({ calls, ms, costUsd }) {
  const seconds = Math.max(1, Math.round(ms / 1000));
  const facts = [calls === 1 ? '1 call' : `${calls} calls`, `${seconds} ${seconds === 1 ? 'second' : 'seconds'}`];
  if (typeof costUsd === 'number') facts.push(`$${costUsd.toFixed(4)}`);
  return facts.join(', ');
}

const AXES = ['x', 'y', 'z'];

// "4 objects, 4 closed solids, box x -2.5977 to 2.5977, ..., volume 8.60464"
function stateText(state) {
  const facts = [state.objects === 1 ? '1 object' : `${state.objects} objects`, state.solids === 1 ? '1 closed solid' : `${state.solids} closed solids`];
  if (state.box) facts.push(`box ${AXES.map((axis, index) => `${axis} ${number(state.box[0][index])} to ${number(state.box[1][index])}`).join(', ')}`);
  if (typeof state.volume === 'number') facts.push(`volume ${number(state.volume)}`);
  return facts.join(', ');
}

function number(value) {
  const rounded = Number(Number(value).toFixed(5));
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

/**
 * @typedef {object} EntryRecord what came of one entry
 * @property {number} number
 * @property {string} master the master as it is shown: its path from the folder of the report
 * @property {string} [section]
 * @property {string[]} issues
 * @property {string} outcome done, done with hand steps, not done, could not be done,
 *   skipped or not reached
 * @property {string} [reason]
 * @property {number} tries
 * @property {{ calls: number, ms: number, costUsd?: number }} [ai]
 * @property {string[]} [said]
 * @property {string[]} [handSteps]
 * @property {Array<{ path: string, backup: string, before?: object, after?: object }>} [written]
 * @property {string[]} [placed]
 * @property {string[]} [replaced]
 * @property {string[]} [prompts] the files of the record that hold the prompts, kept before each was sent
 * @property {string[]} [scripts] the files of the record that hold the scripts
 * @property {Array<{ try: number, text: string }>} [failures]
 */
