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
 * @param {{ when: Date, stamp: string, handSteps?: boolean, byHand?: boolean }} mark `stamp`
 *   is the name of the record folder of the run, or for an entry a person resolved by hand,
 *   of the record where they said so
 * @returns {string}
 */
export function markerText({ when, stamp, handSteps = false, byHand = false }) {
  if (byHand) return `resolved: ${minuteText(when)}, by hand, ${RECORD_FOLDER_NAME}/${stamp}/${RESOLUTION_FILE_NAME}`;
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

  const histories = [];
  for (const entry of entries) {
    lines.push('', `## Entry ${entry.number}: ${entry.master}`, '');
    if (entry.section) lines.push(`- section: ${entry.section}`);
    for (const issue of entry.issues) lines.push(`- issue: ${issue}`);
    lines.push(`- outcome: ${entry.outcome}${entry.reason ? ` (${oneLine(entry.reason)})` : ''}`);
    if (entry.notesUsed) {
      // The notes a retry used, carried forward so that this record holds the ones to edit.
      // The retry line is not among them: another try needs its own.
      lines.push(`- notes used: from ${entry.notesUsed.from}`);
      for (const note of entry.notesUsed.notes) {
        const indent = '  '.repeat(note.depth + 1);
        const [first, ...more] = note.text.split('\n');
        lines.push(`${indent}- ${first}`, ...more.map((line) => `${indent}  ${line}`));
      }
      for (const history of entry.notesUsed.histories ?? []) {
        if (!histories.some((kept) => kept.heading === history.heading)) histories.push(history);
      }
    }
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
    list(lines, 'pictures left out', (entry.leftOut ?? []).map((left) => `${left.target} (${left.why})`));
    if (entry.prompts?.length > 0) lines.push(`- prompts: ${entry.prompts.join(', ')}`);
    if (entry.scripts?.length > 0) lines.push(`- scripts: ${entry.scripts.join(', ')}`);
    if (entry.outcome === 'could not be done' || entry.outcome === 'failed') lines.push(...RETRY_HELP);

    for (const failure of entry.failures ?? []) {
      const title = failure.gaveUp ? 'why it gave up' : 'what went wrong';
      lines.push('', `### Entry ${entry.number}, try ${failure.try}: ${title}`, '', '```text', ...failure.text.replace(/\s+$/, '').split(/\r?\n/), '```');
    }
  }

  // The histories the retries used, as the person wrote them; their pictures are copied
  // into img/ beside this file under the same names.
  if (histories.length > 0) {
    lines.push('', '## User Resolved');
    for (const history of histories) lines.push('', `${'#'.repeat(history.level)} ${history.heading}`, '', ...history.lines);
  }
  lines.push('', ...USER_RESOLVED_HELP);
  return `${lines.join('\n')}\n`;
}

/**
 * The comment under an entry that could not be done or failed: what a person can add for
 * another try. A comment is never read as a note.
 */
export const RETRY_HELP = [
  '<!-- To try this entry again, add bullets under its outcome line, then run',
  '     listModeling --resolve again:',
  '       - retry: true',
  '       - do: what to do differently',
  '       - user-support: what you added to the models to help, and where',
  '       - history: [a heading](#a-heading) under "## User Resolved" below,',
  "         with Rhino's command history and pictures",
  '     If you made the change yourself, add "- user-resolved: true" instead. -->',
];

/** The comment at the end of every record: how to write a history under "## User Resolved". */
export const USER_RESOLVED_HELP = [
  '<!-- ## User Resolved: put a heading here for each way you worked in Rhino,',
  '     with links to your pictures (kept in img/ beside this file) and Rhino\'s',
  '     command history (F2, then copy) in a code block. A line such as',
  '     "-- ECHO img/split.png --" in the history marks where a picture was',
  '     taken. Link the heading from a note: "- history: [heading](#heading)". -->',
];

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
 * @property {string} outcome done, done with hand steps, failed (every try ran and failed),
 *   could not be done (a script gave up), not done (a stop or an error ended it), skipped or
 *   not reached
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
 * @property {Array<{ try: number, text: string, gaveUp?: boolean }>} [failures] what went wrong
 *   in each try that failed, or why a script gave up
 * @property {{ from: string, notes: Array<{ depth: number, text: string }>, histories?: object[] }} [notesUsed]
 *   for a retry: the record its notes came from, the notes without the retry line, and the
 *   histories they linked, which go under "## User Resolved" of this record
 * @property {Array<{ target: string, why: string }>} [leftOut] pictures of the notes not sent
 */
