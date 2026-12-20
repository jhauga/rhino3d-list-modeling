// What a person wrote in the record of an earlier resolve run, and what it means for the
// next run.
//
// A person writes notes under an entry of resolved/<stamp>/resolution.md: "retry: true",
// "user-resolved: true", "do: ...", "user-support: ...", a link to a history under
// "## User Resolved", pictures. The next run looks through the records of its report, the
// newest first, finds the last try of each entry that is not resolved, and decides from it
// whether the entry runs, waits until a person asks for a retry, runs again with the notes,
// or was resolved by hand.
//
// The lines are read with the rules of the report: a bullet is -, * or +, a tab counts as
// four spaces, keys ignore case, spaces, hyphens and underscores, and ()-> lines and HTML
// comments are notes for the person, which are not read.

import { splitKey } from './assemblyReport.mjs';
import { htmlComment, isNoteLine, keyName, splitLine, unquote } from './configFolder.mjs';
import { readResolveAnswer } from './resolveAnswer.mjs';
import { RECORD_FOLDER_NAME, RESOLUTION_FILE_NAME } from './resolveRecord.mjs';

/**
 * The lines the command writes under an entry of a record, by their key as it is compared:
 * those of a run that writes lists, and those of the earlier runs that ran scripts.
 */
const TOOL_KEYS = new Set([
  'section',
  'issue',
  'outcome',
  'tries',
  'aitool',
  'whattheaisaid',
  'startinglists',
  'lists',
  'checks',
  'fits',
  'frozencopies',
  'stepsleftforaperson',
  'picturesleftout',
  'built',
  'prompts',
  'answers',
  'notesused',
  'lasttry',
  // A record of a version that ran scripts and replaced parts.
  'whatthescriptsaid',
  'written',
  'placedintheassembly',
  'swappedintheassembly',
  'scripts',
]);

const RETRY_KEYS = new Set(['retry']);
const BY_HAND_KEYS = new Set(['userresolved', 'resolvedbyhand', 'donebyhand']);
const HISTORY_KEYS = new Set(['history', 'historyofresolve', 'how']);
const PICTURE_KEYS = new Set(['image', 'images', 'picture', 'pictures']);
const YES = new Set(['true', 'yes']);

/** The outcomes a search for the last try passes over: nothing was tried there. */
const PASSED_OVER = new Set(['waiting', 'skipped', 'not reached']);

/** The pictures a retry may send, and how many and how large. */
export const PICTURE_TYPES = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp']);
export const MOST_PICTURES = 8;
export const LARGEST_PICTURE = 5 * 1024 * 1024;

/** How many other entries a retry is told about when its notes name them. */
export const MOST_NAMED_ENTRIES = 2;

/** The heading under which a person keeps how they worked by hand. */
const USER_RESOLVED = 'userresolved';

// "-- ECHO img/loft.png --" in a command history marks where a picture was taken.
const ECHO = /^--\s*echo\s+(.+?)\s*--$/i;

// [text](target) and ![text](target).
const LINK = /!?\[([^\]]*)\]\(([^)\s]+)\)/g;

// ---- reading a record ---------------------------------------------------------------------------

/**
 * Reads one resolution.md.
 *
 * Under "## Entry N: <master>" the command writes its own lines (TOOL_KEYS): section,
 * issue, outcome, tries, ai tool, what the AI said, the starting lists, the lists, the
 * checks, the fits, frozen copies, steps left, pictures left out, built, prompts, answers,
 * notes used and last try; a record of an earlier version also has what the script said,
 * written, placed, swapped and scripts. Every other bullet
 * under the entry, at any depth, is a note, and so is every bullet nested under the outcome
 * line or under "notes used", where a retry carries the notes it used forward. A line
 * without a bullet that is indented under a note goes on with that note. "### Entry N, try
 * T: ..." sections are the command's.
 *
 * Under "## User Resolved", each heading is a history: everything until the next heading
 * of its level or higher, with its picture links and the "-- ECHO <path> --" marks of its
 * code blocks.
 *
 * @param {string} text
 * @returns {Resolution}
 */
export function parseResolution(text) {
  const lines = (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text).split(/\r?\n/);
  const header = { started: null, repairRounds: null };
  const entries = [];
  const userLines = [];
  let entry = null;
  let mode = 'header'; // header, entry, tool-section, user, other
  let insideHtmlComment = false;
  let fence = null;
  let top = null; // the last bullet at the outer level of the entry: { tool: name } or { note: true }
  let entryIndent = null;
  let noteStack = [];
  let lastNote = null;
  // The "### Entry N, try T: what went wrong" section being read: the text of its first code block.
  let failure = null;

  lines.forEach((raw, index) => {
    const lineNumber = index + 1;
    if (mode === 'user') {
      // Everything under "## User Resolved" is kept as it is, until another level 2 or 1
      // heading; only an HTML comment outside a code block is left out.
      const trimmed = raw.trim();
      if (insideHtmlComment) {
        if (raw.includes('-->')) insideHtmlComment = false;
        return;
      }
      if (fence === null && trimmed.startsWith('<!--')) {
        insideHtmlComment = !trimmed.includes('-->', 4);
        return;
      }
      const heading = fence === null ? /^(#{1,2})\s+/.exec(trimmed) : null;
      if (!heading) {
        if (fence !== null) {
          if (trimmed.startsWith(fence)) fence = null;
        } else if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
          fence = trimmed.slice(0, 3);
        }
        userLines.push({ raw, lineNumber });
        return;
      }
      mode = 'other';
    }

    if (insideHtmlComment) {
      if (raw.includes('-->')) insideHtmlComment = false;
      return;
    }
    const split = splitLine(raw);
    const { trimmed, indent, bullet, lineText } = split;

    if (fence !== null) {
      if (trimmed.startsWith(fence)) {
        fence = null;
        if (failure) failure.closed = true;
      } else if (failure && !failure.closed) {
        failure.lines.push(raw);
      }
      return;
    }
    if (!bullet && (trimmed.startsWith('```') || trimmed.startsWith('~~~'))) {
      fence = trimmed.slice(0, 3);
      return;
    }
    if (trimmed === '') return;
    if (isNoteLine(lineText)) return;
    const comment = htmlComment(lineText);
    if (comment.opens) {
      if (comment.goesOn) insideHtmlComment = true;
      return;
    }

    if (!bullet) {
      const heading = /^(#{1,6})(?:\s+(.*))?$/.exec(trimmed);
      if (heading) {
        const level = heading[1].length;
        const name = (heading[2] ?? '').trim();
        failure = null;
        if (level === 2) {
          // "## Entry 2: <master>", or a step of a size loop: "## Step 1: size <part> (<material>)".
          const step = /^Step\s+(\d+)\s*:\s*size\s+(.+?)\s*\(([^()]*)\)\s*$/i.exec(name);
          const found = step ? [step[0], step[1], step[2]] : /^Entry\s+(\d+)\s*:\s*(.+)$/i.exec(name);
          if (found) {
            entry = newRecordEntry(Number(found[1]), found[2].trim(), lineNumber);
            if (step) {
              entry.kind = 'step';
              entry.material = step[3].trim();
            }
            entries.push(entry);
            mode = 'entry';
            top = null;
            entryIndent = null;
            noteStack = [];
            lastNote = null;
            return;
          }
          if (keyName(name) === USER_RESOLVED) {
            mode = 'user';
            entry = null;
            return;
          }
          mode = 'other';
          entry = null;
          return;
        }
        if (mode === 'entry' || mode === 'tool-section') {
          // "### Entry 2, try 1: what went wrong" and the like belong to the command. The
          // text of its code block is kept with the entry it names.
          const tried = level >= 3 ? /^(Entry|Step)\s+(\d+)\s*,\s*try\s+(\d+)\s*(?::\s*(.*))?$/i.exec(name) : null;
          if (tried) {
            mode = 'tool-section';
            const kind = tried[1].toLowerCase() === 'step' ? 'step' : 'entry';
            tried.splice(1, 1);
            const owner = entries.find((candidate) => candidate.number === Number(tried[1]) && (candidate.kind ?? 'entry') === kind);
            if (owner) {
              failure = { try: Number(tried[2]), title: (tried[3] ?? '').trim(), lines: [], closed: false };
              owner.failures.push(failure);
            }
          }
        }
        return;
      }
      // A line of text: it goes on with the note above it when it is indented under it.
      if (mode === 'entry' && lastNote !== null && indent > lastNote.indent) {
        lastNote.text = `${lastNote.text}\n${trimmed}`;
      }
      return;
    }

    if (mode === 'header') {
      const key = splitKey(lineText);
      if (key?.name === 'started') header.started = unquote(key.value);
      if (key?.name === 'repairrounds' && /^\d+$/.test(key.value.trim())) header.repairRounds = Number(key.value.trim());
      return;
    }
    if (mode !== 'entry') return;

    const key = splitKey(lineText);
    if (entryIndent === null || indent <= entryIndent) {
      // ---- a bullet at the outer level of the entry --------------------------------------
      entryIndent = entryIndent === null ? indent : entryIndent;
      if (key && TOOL_KEYS.has(key.name)) {
        top = { tool: key.name, indent };
        lastNote = null;
        noteStack = [];
        readToolLine(entry, key);
        return;
      }
      top = { note: true, indent };
      noteStack = [];
      lastNote = addNote(entry, noteStack, indent, lineText, key);
      return;
    }

    // ---- a bullet nested under the outer one ---------------------------------------------
    // The notes a person wrote under the outcome, and the notes a retry carried forward.
    if (top?.tool === 'outcome' || top?.tool === 'notesused' || top?.note) {
      lastNote = addNote(entry, noteStack, indent, lineText, key);
      return;
    }
    if (top?.tool) {
      // Bullets the command wrote: what the AI said, the lists, the checks, the steps left,
      // and so on. Only its own items are read; what is nested deeper is not.
      const depthOk = top.childIndent === undefined || indent <= top.childIndent;
      if (top.childIndent === undefined) top.childIndent = indent;
      if (!depthOk) return;
      if (top.tool === 'whattheaisaid' || top.tool === 'whatthescriptsaid') entry.said.push(lineText);
      else if (top.tool === 'stepsleftforaperson') entry.handSteps.push(lineText);
      else if (top.tool === 'lists') entry.lists.push(lineText);
      else if (top.tool === 'checks') entry.checks.push(lineText);
    }
  });

  for (const one of entries) one.failures = one.failures.map((kept) => ({ try: kept.try, title: kept.title, text: kept.lines.join('\n') }));
  return { ...header, entries, histories: readHistories(userLines) };
}

function newRecordEntry(number, master, line) {
  return {
    number,
    master,
    line,
    section: '',
    issues: [],
    outcome: '',
    reason: '',
    tries: 0,
    said: [],
    handSteps: [],
    lists: [],
    checks: [],
    prompts: [],
    answers: [],
    scripts: [],
    lastTry: '',
    notes: [],
    failures: [],
  };
}

function readToolLine(entry, key) {
  const value = key.value.trim();
  switch (key.name) {
    case 'section':
      entry.section = value;
      break;
    case 'issue':
      entry.issues.push(value);
      break;
    case 'outcome': {
      const open = value.indexOf(' (');
      entry.outcome = (open === -1 ? value : value.slice(0, open)).trim().toLowerCase();
      entry.reason = open === -1 ? '' : value.slice(open + 2).replace(/\)\s*$/, '').trim();
      break;
    }
    case 'tries':
      entry.tries = /^\d+$/.test(value) ? Number(value) : 0;
      break;
    case 'prompts':
    case 'answers':
    case 'scripts':
      entry[key.name] = value === '' ? [] : value.split(',').map((name) => name.trim()).filter(Boolean);
      break;
    case 'lasttry':
      entry.lastTry = value;
      break;
    default:
      break;
  }
}

// A note: its text as written, its depth among the notes of its entry, and what its key means.
function addNote(entry, stack, indent, lineText, key) {
  while (stack.length > 0 && stack[stack.length - 1] >= indent) stack.pop();
  const note = { depth: stack.length, indent, text: lineText, key: key?.name ?? null, value: key ? unquote(key.value) : '' };
  stack.push(indent);
  entry.notes.push(note);
  return note;
}

// The headings under "## User Resolved", each with what lies under it until the next
// heading of its level or higher.
function readHistories(userLines) {
  const headings = [];
  let fence = null;
  userLines.forEach((line, position) => {
    const trimmed = line.raw.trim();
    if (fence !== null) {
      if (trimmed.startsWith(fence)) fence = null;
      return;
    }
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      fence = trimmed.slice(0, 3);
      return;
    }
    const heading = /^(#{3,6})\s+(.+)$/.exec(trimmed);
    if (heading) headings.push({ position, level: heading[1].length, heading: heading[2].trim() });
  });
  return headings.map((head, at) => {
    const next = headings.slice(at + 1).find((other) => other.level <= head.level);
    const body = userLines.slice(head.position + 1, next ? next.position : userLines.length).map((line) => line.raw);
    while (body.length > 0 && body[body.length - 1].trim() === '') body.pop();
    while (body.length > 0 && body[0].trim() === '') body.shift();
    return { heading: head.heading, level: head.level, anchor: anchorOf(head.heading), lines: body, ...picturesOf(body) };
  });
}

// The pictures of a history: its links to files, and the files its code blocks mark.
function picturesOf(body) {
  const links = [];
  const echoes = [];
  let fence = null;
  let lastCommand = '';
  for (const raw of body) {
    const trimmed = raw.trim();
    if (fence === null && (trimmed.startsWith('```') || trimmed.startsWith('~~~'))) {
      fence = trimmed.slice(0, 3);
      continue;
    }
    if (fence !== null) {
      if (trimmed.startsWith(fence)) {
        fence = null;
        continue;
      }
      const echo = ECHO.exec(trimmed);
      if (echo) echoes.push({ target: echo[1].trim(), after: lastCommand });
      else if (/^command:/i.test(trimmed)) lastCommand = trimmed.replace(/^command:\s*/i, '');
      continue;
    }
    for (const match of trimmed.matchAll(LINK)) {
      if (isFileTarget(match[2])) links.push({ text: match[1].trim(), target: match[2] });
    }
  }
  return { links, echoes };
}

/**
 * The anchor GitHub gives a heading: lower case, without punctuation other than hyphens
 * and underscores, spaces as hyphens.
 *
 * @param {string} heading
 * @returns {string}
 */
export function anchorOf(heading) {
  return heading
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

function isFileTarget(target) {
  return !target.startsWith('#') && !/^[a-z][a-z0-9+.-]*:/i.test(target);
}

// ---- the records of a report -----------------------------------------------------------------

/**
 * The records of the earlier runs of a report, the newest first: every
 * resolved/<stamp>/resolution.md beside it that can be read. A folder name is a stamp
 * such as 2026-01-15-093000, so their order by name is their order in time.
 *
 * @param {string} reportFolder
 * @param {{ fs: object, paths: object }} machine
 * @returns {RecordFile[]}
 */
export function readRecords(reportFolder, { fs, paths }) {
  const folder = paths.join(reportFolder, RECORD_FOLDER_NAME);
  let names = [];
  try {
    names = fs.readdirSync(folder, { withFileTypes: true }).filter((item) => item.isDirectory()).map((item) => item.name);
  } catch {
    return [];
  }
  const records = [];
  for (const stamp of names.sort().reverse()) {
    const file = paths.join(folder, stamp, RESOLUTION_FILE_NAME);
    let text;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    records.push({ stamp, folder: paths.join(folder, stamp), file, shown: `${RECORD_FOLDER_NAME}/${stamp}/${RESOLUTION_FILE_NAME}`, text, read: parseResolution(text) });
  }
  return records;
}

// A master or an issue as they are compared: lower case, spaces collapsed, forward slashes.
const sameText = (first, second) => normal(first) === normal(second);
function normal(text) {
  return String(text ?? '').replace(/\\/g, '/').replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * The last try of an entry: the newest record with a section for the same master and the
 * same first issue whose outcome is not waiting, skipped or not reached. Entry numbers are
 * not used, because a report can change between runs.
 *
 * @param {{ master: string, issue: string }} entry the master as a record shows it, and the
 *   first issue of the entry
 * @param {RecordFile[]} records newest first
 * @returns {{ record: RecordFile, section: RecordEntry } | null}
 */
export function lastTry({ master, issue }, records) {
  for (const record of records) {
    const section = record.read.entries.find(
      (candidate) => sameText(candidate.master, master) && sameText(candidate.issues[0] ?? '', issue ?? '') && !PASSED_OVER.has(candidate.outcome),
    );
    if (section) return { record, section };
  }
  return null;
}

/**
 * What the notes of a section ask for.
 *
 * @param {RecordEntry} section
 * @returns {{ retry: boolean, byHand: boolean, historyAnchors: string[], pictures: string[] }}
 */
export function whatNotesAsk(section) {
  const asked = { retry: false, byHand: false, historyAnchors: [], pictures: [] };
  for (const note of section.notes) {
    const value = note.value.trim().toLowerCase();
    if (note.key && RETRY_KEYS.has(note.key) && YES.has(value)) asked.retry = true;
    else if (note.key && BY_HAND_KEYS.has(note.key) && YES.has(value)) asked.byHand = true;
    else if (note.key && HISTORY_KEYS.has(note.key)) {
      const links = [...note.value.matchAll(LINK)].filter((match) => match[2].startsWith('#'));
      for (const match of links) asked.historyAnchors.push(match[2].slice(1).toLowerCase());
      // A heading written out, or an anchor alone, names a history too.
      if (links.length === 0 && note.value.trim() !== '') asked.historyAnchors.push(anchorOf(note.value.trim().replace(/^#/, '')));
    } else if (note.key && PICTURE_KEYS.has(note.key)) {
      const linked = [...note.value.matchAll(LINK)].map((match) => match[2]).filter(isFileTarget);
      const plain = linked.length > 0 ? [] : note.value.split(',').map((item) => unquote(item)).filter(Boolean);
      asked.pictures.push(...linked, ...plain);
    }
  }
  return asked;
}

// The words of a stop or a failure of Rhino or the AI tool: an entry that ended so was not
// tried to the end.
const STOPPED = /^(the run was stopped|rhino did not|rhino ended|rhino could not|the script in rhino failed|what rhino wrote|the ai tool|[a-z]+ did not answer|[a-z]+ ended)/i;

/**
 * What a run does with an entry, from its last try and the notes under it:
 *
 * - run: never tried, not reached, or stopped before it was tried to the end;
 * - wait: it could not be done or failed, and no note asks for a retry;
 * - by-hand: a note says user-resolved: true; no AI is asked;
 * - retry: a note says retry: true; it runs with the notes.
 *
 * An older record's "not done" whose tries all ran (as many as its repair rounds allow,
 * with a script kept) counts as failed.
 *
 * @param {{ record: RecordFile, section: RecordEntry } | null} found the result of `lastTry`
 * @returns {{ fate: 'run' | 'wait' | 'by-hand' | 'retry', outcome: string }}
 */
export function fateOf(found) {
  if (found === null) return { fate: 'run', outcome: '' };
  const { record, section } = found;
  const asked = whatNotesAsk(section);
  let outcome = section.outcome;
  if (outcome === 'not done' && section.scripts.length > 0 && !STOPPED.test(section.reason)) {
    const most = record.read.repairRounds === null ? null : record.read.repairRounds + 1;
    if (most === null || section.tries >= most) outcome = 'failed';
  }
  if (asked.byHand) return { fate: 'by-hand', outcome };
  if (asked.retry) return { fate: 'retry', outcome };
  if (outcome === 'could not be done' || outcome === 'failed') return { fate: 'wait', outcome };
  return { fate: 'run', outcome };
}

// ---- what a retry is told ---------------------------------------------------------------------

/**
 * Everything a retried entry is told about its last try: the outcome, the lists and what
 * the checks found (or, from a version that ran scripts, the script), the notes word for
 * word, the histories they link, the pictures to open, the entries they name, and the
 * survey the try kept.
 *
 * Pictures are PNG, JPEG, GIF or WebP files inside the folder of the report, at most 5 MB
 * each and 8 in all; any other is left out, with a line that says why.
 *
 * @param {{ record: RecordFile, section: RecordEntry }} found
 * @param {{ reportFolder: string, fs: object, paths: object }} machine
 * @returns {RetryContext}
 */
export function retryContext(found, { reportFolder, fs, paths }) {
  const { record, section } = found;
  const asked = whatNotesAsk(section);
  const readText = (file) => {
    try {
      return fs.readFileSync(file, 'utf8');
    } catch {
      return null;
    }
  };

  // The lists of the last try, with what its checks found. A record of a version that ran
  // scripts has no lists: its script is shown, the one the record keeps for the entry, or
  // the last one it lists.
  const lists = listsOfTry(section, record, readText, paths);
  const last = section.failures.filter((kept) => kept.try === section.tries).at(-1) ?? section.failures.at(-1) ?? null;
  const scriptName = section.scripts.at(-1) ?? null;
  const script = scriptName ? readText(paths.join(record.folder, scriptName)) : null;

  // The histories the notes link, each once.
  const anchors = [...new Set(asked.historyAnchors)];
  const histories = anchors.map((anchor) => record.read.histories.find((history) => history.anchor === anchor)).filter(Boolean);
  const missingHistories = anchors.filter((anchor) => !record.read.histories.some((history) => history.anchor === anchor));

  // The pictures: those the notes name, then those of the histories, each once.
  const wanted = [];
  for (const target of asked.pictures) wanted.push({ target, words: 'named in the notes' });
  for (const history of histories) {
    for (const link of history.links) wanted.push({ target: link.target, words: `${link.text || link.target}, from "${history.heading}"` });
    for (const echo of history.echoes) {
      wanted.push({ target: echo.target, words: `from "${history.heading}"${echo.after ? `, taken after the command ${echo.after}` : ''}` });
    }
  }
  const pictures = [];
  const leftOut = [];
  const seen = new Set();
  for (const want of wanted) {
    const source = paths.resolve(record.folder, want.target);
    const key = source.toLowerCase();
    if (seen.has(key)) {
      // A later mention of the same picture adds where the history marks it.
      const kept = pictures.find((picture) => picture.source.toLowerCase() === key);
      if (kept && want.words.includes('taken after') && !kept.words.includes('taken after')) kept.words = `${kept.words}; ${want.words.replace(/^from "[^"]*", /, '')}`;
      continue;
    }
    seen.add(key);
    const extension = paths.extname(source).toLowerCase();
    const relative = paths.relative(reportFolder, source);
    let why = null;
    if (!PICTURE_TYPES.has(extension)) why = 'it is no PNG, JPEG, GIF or WebP picture';
    else if (relative === '' || relative.startsWith('..') || paths.isAbsolute(relative)) why = 'it lies outside the folder of the report';
    else {
      let size = null;
      try {
        size = fs.statSync(source).size;
      } catch {
        why = 'it was not found';
      }
      if (size !== null && size > LARGEST_PICTURE) why = 'it is larger than 5 MB';
    }
    if (why === null && pictures.length >= MOST_PICTURES) why = `a prompt takes at most ${MOST_PICTURES} pictures`;
    if (why !== null) {
      leftOut.push({ target: want.target, why });
      continue;
    }
    pictures.push({ source, name: `note-${pictures.length + 1}${extension}`, words: want.words });
  }

  // The entries the notes name ("Entry 1"), other than this one, at most two.
  const named = [];
  const noteText = section.notes.map((note) => note.text).join('\n');
  for (const match of noteText.matchAll(/\bentry\s+(\d+)\b/gi)) {
    const number = Number(match[1]);
    if (number === section.number || named.some((item) => item.number === number)) continue;
    const other = record.read.entries.find((candidate) => candidate.number === number);
    if (!other) continue;
    const otherScript = other.scripts.at(-1) ?? null;
    named.push({
      ...other,
      lists: listsOfTry(other, record, readText, paths),
      script: otherScript ? readText(paths.join(record.folder, otherScript)) : null,
      scriptName: otherScript,
    });
    if (named.length === MOST_NAMED_ENTRIES) break;
  }

  // The survey the last try kept, when the record has one.
  let survey = null;
  const surveyText = section.tries > 0 ? readText(paths.join(record.folder, `entry-${section.number}.try-${section.tries}.survey.json`)) : null;
  if (surveyText !== null) {
    try {
      survey = JSON.parse(surveyText);
    } catch {
      survey = null;
    }
  }

  return {
    record: record.shown,
    folder: record.folder,
    stamp: record.stamp,
    pictureTargets: wanted.map((want) => want.target),
    started: record.read.started,
    number: section.number,
    outcome: fateOf(found).outcome,
    reason: section.reason,
    said: section.said,
    lists,
    checks: section.checks,
    wrong: last && last.text.trim() ? { try: last.try, title: last.title, text: last.text } : null,
    script,
    scriptName,
    notes: section.notes.filter((note) => !(note.key && RETRY_KEYS.has(note.key))),
    histories,
    missingHistories,
    pictures,
    leftOut,
    named,
    survey,
  };
}

/**
 * The lists of the last try of an entry, from its record: those of its last answer that
 * holds lists (an answer that gave up holds none), or else the copies the record keeps of
 * the lists it wrote. Each list names its part as the answer wrote it.
 *
 * @returns {Array<{ part: string, name: string, text: string }>} `name` is the file it was read from
 */
function listsOfTry(section, record, readText, paths) {
  for (const name of [...(section.answers ?? [])].reverse()) {
    const text = readText(paths.join(record.folder, name));
    if (text === null) continue;
    const same = (written) => written;
    const taken = readResolveAnswer(text, { listFor: same, partFor: same, show: same });
    if (taken.lists.length > 0) return taken.lists.map((list) => ({ part: list.written, name, text: list.text }));
  }
  const copies = [];
  for (const line of section.lists ?? []) {
    const match = /\bfor (.+?)(?:, a new part)?; a copy is (\S+)$/.exec(line);
    if (!match) continue;
    const text = readText(paths.join(record.folder, match[2]));
    if (text !== null) copies.push({ part: match[1], name: match[2], text });
  }
  return copies;
}

/**
 * What changed in the parts since a try began: the objects that are new, changed or gone,
 * by their id. Both surveys give each part, by its path from the folder of the report, with
 * the objects Rhino listed for it.
 *
 * @param {Record<string, { objects: object[] }>} before the parts of the survey the last try kept
 * @param {Record<string, { objects: object[] }>} now the parts as this run measured them
 * @returns {Array<{ part: string, added: object[], changed: Array<{ before: object, now: object }>, gone: object[] }>}
 */
export function changedSince(before, now) {
  const out = [];
  for (const [part, current] of Object.entries(now ?? {})) {
    const earlier = before?.[part];
    if (!earlier || !Array.isArray(earlier.objects) || !Array.isArray(current?.objects)) continue;
    const old = new Map(earlier.objects.map((object) => [object.id, object]));
    const fresh = new Map(current.objects.map((object) => [object.id, object]));
    const added = current.objects.filter((object) => !old.has(object.id));
    const gone = earlier.objects.filter((object) => !fresh.has(object.id));
    const changed = current.objects
      .filter((object) => old.has(object.id) && differs(old.get(object.id), object))
      .map((object) => ({ before: old.get(object.id), now: object }));
    if (added.length + gone.length + changed.length > 0) out.push({ part, added, changed, gone });
  }
  return out;
}

function differs(first, second) {
  const near = (a, b) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b)) : a === b);
  if (first.layer !== second.layer || first.name !== second.name || first.kind !== second.kind) return true;
  if (!near(first.volume, second.volume)) return true;
  const box = (object) => (object.box ?? []).flat();
  const a = box(first);
  const b = box(second);
  return a.length !== b.length || a.some((value, index) => !near(value, b[index]));
}

/**
 * @typedef {object} RecordEntry one "## Entry N" of a record
 * @property {number} number
 * @property {string} master as the record shows it
 * @property {number} line
 * @property {string} section
 * @property {string[]} issues
 * @property {string} outcome in lower case, without its reason
 * @property {string} reason
 * @property {number} tries
 * @property {string[]} said
 * @property {string[]} handSteps
 * @property {string[]} lists the lines under "lists", as the command wrote them
 * @property {string[]} checks the lines under "checks"
 * @property {string[]} prompts
 * @property {string[]} answers
 * @property {string[]} scripts in a record of a version that ran scripts
 * @property {string} lastTry
 * @property {Array<{ depth: number, indent: number, text: string, key: string | null, value: string }>} notes
 * @property {Array<{ try: number, title: string, text: string }>} failures the text of each
 *   "### Entry N, try T: ..." section, from its code block
 *
 * @typedef {object} Resolution
 * @property {string | null} started
 * @property {number | null} repairRounds
 * @property {RecordEntry[]} entries
 * @property {Array<{ heading: string, level: number, anchor: string, lines: string[], links: object[], echoes: object[] }>} histories
 *
 * @typedef {object} RecordFile
 * @property {string} stamp
 * @property {string} folder
 * @property {string} file
 * @property {string} shown resolved/<stamp>/resolution.md
 * @property {string} text
 * @property {Resolution} read
 *
 * @typedef {object} RetryContext
 * @property {string} record
 * @property {string} folder the folder of the record of the last try
 * @property {string} stamp
 * @property {string[]} pictureTargets every picture the notes and histories name, as written
 * @property {string | null} started
 * @property {number} number
 * @property {string} outcome
 * @property {string} reason
 * @property {string[]} said
 * @property {Array<{ part: string, name: string, text: string }>} lists the lists of the last try
 * @property {string[]} checks what its checks said, as the record has it
 * @property {{ try: number, title: string, text: string } | null} wrong what went wrong in its last round
 * @property {string | null} script the script of a record of a version that ran scripts
 * @property {string | null} scriptName
 * @property {object[]} notes without the retry line
 * @property {object[]} histories
 * @property {string[]} missingHistories
 * @property {Array<{ source: string, name: string, words: string }>} pictures
 * @property {Array<{ target: string, why: string }>} leftOut
 * @property {object[]} named
 * @property {object | null} survey
 */
