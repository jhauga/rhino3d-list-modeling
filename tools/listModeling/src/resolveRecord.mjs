// What a resolve run keeps of itself: the folder resolved/<date and time>/ beside the
// report, with resolution.md, a copy of the report as it was, every prompt and answer, a
// copy of each list it wrote, and the models it built to check them; and the line that
// marks an entry of the report as resolved.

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
export function markerText({ when, stamp, handSteps = false, byHand = false, lists = [] }) {
  if (byHand) return `resolved: ${minuteText(when)}, by hand, ${RECORD_FOLDER_NAME}/${stamp}/${RESOLUTION_FILE_NAME}`;
  const written = lists.length > 0 ? `, lists: ${lists.join(', ')}` : '';
  return `resolved: ${minuteText(when)}, ${RECORD_FOLDER_NAME}/${stamp}/${RESOLUTION_FILE_NAME}${written}${handSteps ? ' (hand steps left)' : ''}`;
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
 * @param {string} [run.rhino] the version of the Rhino that checked the lists
 * @param {string} [run.output] where the lists went, as the record names it
 * @param {string} [run.script] the script the run wrote, from the folder of path; a reset of a
 *   later run reads it here
 * @param {Array<{ from: string, to: string }> | null} [run.reset] what a reset moved before
 *   the run, from the folder of path; null when the report asked for no reset
 * @param {{ steps: string[], notes?: string[], shares?: Array<{ outer: string, inner: string, share: number }> } | null} [run.order]
 *   the order of a size loop, each step in words, with the notes on it and the surround shares
 *   Rhino measured; null for a run that sizes nothing
 * @param {string} [run.time] how long Rhino and the AI worked in the whole run, for a size loop
 * @param {string | null} [run.stopped] why the run ended before its last entry
 * @param {EntryRecord[]} run.entries one for each entry of the report, in its order, then one
 *   for each step of a size loop (`kind` "step", with its `material`, `time`, `around`,
 *   `inside`, `touching` and `leftOutOfChecks`)
 * @returns {string}
 */
export function resolutionText({ reportName, started, settings, rhino, output = '', script = '', reset = null, order = null, time = '', stopped = null, entries }) {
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
  if (output) lines.push(`- lists go to: ${output}`);
  if (script) lines.push(`- script: ${script}`);
  if (reset !== null) {
    lines.push(reset.length === 0 ? '- reset: nothing earlier runs wrote was there to move' : '- reset: moved into .archive what earlier runs wrote');
    for (const move of reset) lines.push(`  - ${move.from} -> ${move.to}`);
  }
  // A size loop: its order, the shares Rhino measured it by, and how long Rhino and the AI worked.
  if (order !== null) {
    lines.push(`- size order: ${order.steps.length === 0 ? 'no part to size' : order.steps.join(', ')}`);
    for (const note of order.notes ?? []) lines.push(`  - ${oneLine(note)}`);
    if ((order.shares ?? []).length > 0) {
      lines.push('- surround shares (outer around inner):');
      for (const share of order.shares) lines.push(`  - ${share.outer} around ${share.inner}: ${share.share}`);
    }
  }
  if (time) lines.push(`- time: ${time}`);
  if (stopped) lines.push(`- the run stopped early: ${oneLine(stopped)}`);
  lines.push('', ...LISTS_HELP);

  const histories = [];
  for (const entry of entries) {
    lines.push('', entry.kind === 'step' ? `## Step ${entry.number}: size ${entry.master} (${entry.material})` : `## Entry ${entry.number}: ${entry.master}`, '');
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
    // How long Rhino and the AI each worked on a step of a size loop.
    if (entry.time) lines.push(`- time: ${entry.time}`);
    list(lines, 'rhino requests', entry.rhinoRequests);
    list(lines, 'around it', entry.around);
    list(lines, 'inside it', entry.inside);
    list(lines, 'touching it', entry.touching);
    list(lines, 'objects left out of the checks', entry.leftOutOfChecks);
    list(lines, 'notes of the run', entry.notes);

    list(lines, 'what the AI said', entry.said);
    list(lines, 'starting lists', entry.starting);
    list(lines, 'lists', entry.lists);
    list(lines, 'checks', entry.checks);
    list(lines, 'fits', entry.fits);
    list(lines, 'frozen copies', entry.frozen);
    list(lines, 'steps left for a person', entry.handSteps);
    list(lines, 'pictures left out', (entry.leftOut ?? []).map((left) => `${left.target} (${left.why})`));
    if (entry.built) lines.push(`- built: ${entry.built}`);
    if (entry.prompts?.length > 0) lines.push(`- prompts: ${entry.prompts.join(', ')}`);
    if (entry.answers?.length > 0) lines.push(`- answers: ${entry.answers.join(', ')}`);
    if (entry.outcome === 'could not be done' || entry.outcome === 'failed') lines.push(...RETRY_HELP);

    for (const failure of entry.failures ?? []) {
      const title = failure.gaveUp ? 'why it gave up' : 'what went wrong';
      lines.push('', `### ${entry.kind === 'step' ? 'Step' : 'Entry'} ${entry.number}, try ${failure.try}: ${title}`, '', '```text', ...failure.text.replace(/\s+$/, '').split(/\r?\n/), '```');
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
/** How to use a list a run wrote, said once at the top of every record. */
export const LISTS_HELP = [
  '<!-- A list rebuilds a whole part. To use one: open the part in Rhino, select',
  '     everything and delete it, then paste the list into the Embedded List',
  '     panel and run it (or Import File to Embedded List). Its Import paths',
  '     start at the folder of the part, where its frozen copies lie, so build',
  '     it inside the part: Load List and "listModeling --run" start them at the',
  '     folder of the list file instead. A list of the assembly places every',
  '     part; build changed parts from their lists first. -->',
];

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
