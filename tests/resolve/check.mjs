// Checks what a resolve run of the stand-in example left behind: the report with its
// markers, the lists it wrote and their names, the record, and that no model changed.
//
// Usage:
//   node tests/resolve/check.mjs <built folder> --hash <file>
//       writes the hash of every model of the folder (outside resolved/) to <file>
//   node tests/resolve/check.mjs <built folder> --models <file> [--calls <file>] [--retry]
//       checks the run
//
// <built folder> holds assembly.3dm, assembly-report.md, parts/ and sketch/, after
// `listModeling --resolve <built folder>` ran there with the answers of
// tests/resolve/electronics/answers. --models names the hashes written before the run, and
// --calls the file the stand-in AI wrote its calls to. With --retry it checks the second
// run instead: after a person's notes were added to the first record
// (tests/resolve/add-notes.mjs), with the answers of tests/resolve/electronics/retry-answers.
// Each check prints one line, PASS or FAIL. The exit code is 1 when a check failed.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const valueOf = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : null);
const flagged = new Set(['--hash', '--models', '--calls'].flatMap((flag) => (args.includes(flag) ? [args.indexOf(flag) + 1] : [])));
const built = args.find((arg, index) => !arg.startsWith('--') && !flagged.has(index));
const retry = args.includes('--retry');
if (!built) {
  console.log('Usage: node tests/resolve/check.mjs <built folder> (--hash <file> | --models <file> [--calls <file>] [--retry])');
  process.exit(2);
}

// ---- the models of the folder -----------------------------------------------------------------

// Every .3dm of the folder outside the records, by its path from the folder, with its hash.
function modelHashes(folder) {
  const found = {};
  const walk = (dir, prefix) => {
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      const shown = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.isDirectory()) {
        if (shown !== 'resolved') walk(path.join(dir, item.name), shown);
      } else if (/\.3dm$/i.test(item.name)) {
        found[shown] = crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, item.name))).digest('hex');
      }
    }
  };
  walk(folder, '');
  return found;
}

if (args.includes('--hash')) {
  const hashes = modelHashes(built);
  fs.writeFileSync(valueOf('--hash'), JSON.stringify(hashes, null, 1));
  console.log(`hashed ${Object.keys(hashes).length} models`);
  process.exit(0);
}

// ---- what the runs should leave -----------------------------------------------------------------

// The first run: what came of each entry, after how many tries, and the lists it wrote. Entry 2
// gives up once and answers another way; entries 1 and 3 fail a check once; entry 4 fails the
// parser, then gives up twice, and waits for the retry.
const FIRST = {
  1: { outcome: 'done', tries: 2, lists: ['mount.md', 'housing.md'] },
  2: { outcome: 'done', tries: 2, lists: ['mount.md'] },
  3: { outcome: 'done with hand steps', tries: 2, lists: ['housing.md', 'mount.md'] },
  4: { outcome: 'could not be done', tries: 3, lists: [] },
  5: { outcome: 'done with hand steps', tries: 1, lists: ['housing.md', 'circuitBoard.md', 'smallCircuitBoard.md', 'assembly-1.md'] },
  6: { outcome: 'done', tries: 1, lists: ['housing.md', 'assembly-1.md'] },
  7: { outcome: 'done with hand steps', tries: 1, lists: ['cover.md', 'assembly-1.md'] },
};
// The folder holds assembly.md already (the list the stand-in assembly was built from), so
// the assembly list of the run takes the next name; one name for each part in a run.
const FIRST_LISTS = ['assembly-1.md', 'circuitBoard.md', 'cover.md', 'housing.md', 'mount.md', 'smallCircuitBoard.md'];
// One call for each try.
const AI_CALLS = Object.values(FIRST).reduce((sum, entry) => sum + entry.tries, 0);
// The second run asks the AI once: entry 4, which the notes ask to try again. housing.md is
// the first run's, so the list of the retry is housing-1.md.
const RETRY_CALLS = 1;
const RETRY_LISTS = [...FIRST_LISTS, 'housing-1.md'].sort();

let passed = 0;
let failed = 0;
function check(what, ok, detail = '') {
  if (ok) passed += 1;
  else failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}${ok || detail === '' ? '' : `: ${detail}`}`);
  return ok;
}
const exists = (file) => fs.existsSync(path.join(built, file));
const readText = (file) => {
  try {
    return fs.readFileSync(path.join(built, file), 'utf8').replace(/\r\n/g, '\n');
  } catch {
    return '';
  }
};

// ---- the records of the folder, oldest first --------------------------------------------------

const stamps = exists('resolved') ? fs.readdirSync(path.join(built, 'resolved'), { withFileTypes: true }).filter((item) => item.isDirectory()).map((item) => item.name).sort() : [];
const recordOf = (stamp) => (stamp ? `resolved/${stamp}/resolution.md` : null);
const firstStamp = stamps[0];
const lastStamp = stamps.at(-1);
const recordFile = recordOf(retry ? lastStamp : firstStamp);
const recordFolder = recordFile ? path.posix.dirname(recordFile) : '';
const record = recordFile ? readText(recordFile) : '';
check('the record is there', record !== '', String(recordFile));

// The entries of a record: the facts on one line each, and the items of the lists the command writes.
function entriesOf(text) {
  const found = new Map();
  let entry = null;
  let list = null;
  for (const line of text.split('\n')) {
    const heading = /^## Entry (\d+): (.+)$/.exec(line);
    if (heading) {
      entry = { master: heading[2], facts: {}, lists: {}, notes: [] };
      found.set(Number(heading[1]), entry);
      list = null;
      continue;
    }
    if (/^#/.test(line)) {
      entry = null;
      continue;
    }
    if (!entry) continue;
    const fact = /^- ([^:]+):\s*(.*)$/.exec(line);
    if (fact) {
      entry.facts[fact[1]] = fact[2];
      list = fact[2] === '' ? (entry.lists[fact[1]] = []) : null;
      if (fact[1] === 'outcome' || fact[1] === 'notes used') list = fact[1] === 'outcome' ? (entry.notes = []) : entry.notes;
      continue;
    }
    const item = /^ {2}- (.*)$/.exec(line);
    if (item && list) list.push(item[1]);
  }
  return found;
}
const entries = entriesOf(record);
const facts = (number) => entries.get(number)?.facts ?? {};
const items = (number, name) => entries.get(number)?.lists[name] ?? [];
const outcome = (number) => (facts(number).outcome ?? '').replace(/ \(.*$/, '');
const section = (number, title) => {
  const at = record.indexOf(`### Entry ${number}, try ${title}`);
  return at === -1 ? '' : record.slice(at, record.indexOf('```\n', record.indexOf('```text', at) + 7));
};

// ---- the report ---------------------------------------------------------------------------------

const report = readText('assembly-report.md');
const markers = report.split('\n').filter((line) => /^\s*-\s*resolved:/.test(line));
const markerOf = (number) => {
  const starts = [...report.matchAll(/^- master: /gm)].map((match) => match.index);
  const at = starts[number - 1];
  const end = starts[number] ?? report.length;
  return at === undefined ? null : (report.slice(at, end).split('\n').find((line) => /^\s*-\s*resolved:/.test(line)) ?? null);
};
const done = Object.entries(FIRST).filter(([, entry]) => entry.lists.length > 0).map(([number]) => Number(number));
if (!retry) {
  check(`the report has ${done.length} lines "resolved", and entry 4 none`, markers.length === done.length && markerOf(4) === null, `it has ${markers.length}`);
  for (const number of done) {
    const line = markerOf(number) ?? '';
    const wanted = `${recordOf(firstStamp)}, lists: ${FIRST[number].lists.join(', ')}${FIRST[number].outcome === 'done with hand steps' ? ' (hand steps left)' : ''}`;
    check(`entry ${number}: its marker names the record and its lists`, line.endsWith(wanted), `${line.trim()} (wanted ...${wanted})`);
  }
} else {
  check(`the report has ${done.length + 1} lines "resolved": entry 4 is marked now`, markers.length === done.length + 1, `it has ${markers.length}`);
  check('entry 4 is marked from the record of the second run, with its list', (markerOf(4) ?? '').endsWith(`${recordOf(lastStamp)}, lists: housing-1.md (hand steps left)`), (markerOf(4) ?? '').trim());
  check('the folder has the records of two runs', stamps.length === 2, stamps.join(', '));
}

// ---- the lists ------------------------------------------------------------------------------------

const listsNow = fs.readdirSync(built).filter((name) => name.endsWith('.md') && name !== 'assembly-report.md' && name !== 'assembly.md').sort();
const wantedLists = retry ? RETRY_LISTS : FIRST_LISTS;
check(`the lists written beside the report are ${wantedLists.join(', ')}`, JSON.stringify(listsNow) === JSON.stringify(wantedLists), listsNow.join(', '));
check('assembly.md, the list the stand-in assembly was built from, is as it was', readText('assembly.md') === fs.readFileSync(path.join(import.meta.dirname, 'electronics', 'assembly.md'), 'utf8').replace(/\r\n/g, '\n'));
// Each list is the copy the record keeps of it, from the last entry of the run that wrote it.
const copies = new Map();
for (const [number, entry] of entries) {
  for (const line of entry.lists.lists ?? []) {
    const written = /^(\S+) \(written\), \d+ lines, for (\S+)(?:, a new part)?; a copy is (\S+)$/.exec(line);
    if (written) copies.set(written[1], { number, copy: written[3] });
  }
}
for (const [name, { number, copy }] of copies) {
  check(`${name} is the copy the record keeps of it (entry ${number})`, readText(name) !== '' && readText(name) === readText(`${recordFolder}/${copy}`));
}
const plainAscii = (text) => [...text].every((letter) => letter === '\n' || letter === '\t' || (letter >= ' ' && letter <= '~'));
check('every list written is plain ASCII', listsNow.every((name) => plainAscii(readText(name))));

// ---- no model changed ---------------------------------------------------------------------------

const modelsFile = valueOf('--models');
if (modelsFile) {
  const before = JSON.parse(fs.readFileSync(modelsFile, 'utf8'));
  const after = modelHashes(built);
  const changed = Object.keys({ ...before, ...after }).filter((name) => before[name] !== after[name]);
  check(`no model of the folder changed (${Object.keys(before).length} hashed before the run)`, Object.keys(before).length > 0 && changed.length === 0, changed.join(', '));
}

// ---- the record of the first run ----------------------------------------------------------------

if (!retry) {
  check('the record has 7 entries', entries.size === 7, `it has ${entries.size}`);
  for (const [number, wanted] of Object.entries(FIRST)) {
    check(`entry ${number}: ${wanted.outcome}, after ${wanted.tries} ${wanted.tries === 1 ? 'try' : 'tries'}`, outcome(Number(number)) === wanted.outcome && facts(Number(number)).tries === String(wanted.tries), `${facts(Number(number)).outcome}, tries ${facts(Number(number)).tries}`);
    const answers = (facts(Number(number)).answers ?? '').split(', ').filter(Boolean);
    check(`entry ${number}: the record keeps its ${wanted.tries} answers and prompts`, answers.length === wanted.tries && answers.every((name) => exists(`${recordFolder}/${name}`) && exists(`${recordFolder}/${name.replace('.answer.md', '.prompt.md')}`)), answers.join(', '));
  }
  // What the starting lists build of the parts.
  check('the coverage: the mount from its list:, the housing from the list it carries, which does not build the Strain Relief',
    items(1, 'starting lists').includes('parts/mount.3dm: the list the report names, 102 lines; it builds the part as it is') &&
      items(1, 'starting lists').includes('parts/housing.3dm: the list the part carries, 189 lines; 1 not built'),
    items(1, 'starting lists').join(' | '));
  const firstPrompt = readText(`${recordFolder}/entry-1.try-1.prompt.md`);
  check("the prompt offers a frozen copy of the Strain Relief, by its path from the part's folder",
    firstPrompt.includes('- "Housing::back-shell" "Strain Relief": not built, box x 1.2 to 1.6, y 0.3 to 0.5, z 0.388 to 0.588') &&
      firstPrompt.includes("an Import of housing-kept/strain-relief.3dm (written beside the part, so the path starts at the part's folder), which lands where it is with" +
        ' "- position: 1.4, 0.4" and "- z-position: 0.488", in a list of inches'));
  check('the prompt holds the goal, the printed parts and the syntax reference',
    firstPrompt.includes('Printed parts, with their material:\n- parts/housing.3dm: pla\n- parts/mount.3dm: pla\n- parts/cover.3dm: tpu') && firstPrompt.includes('<syntax_reference>') && firstPrompt.includes('<fit_guide>'));
  check('entry 2: the mount starts from the list entry 1 wrote', items(2, 'starting lists').includes('parts/mount.3dm: the list mount.md, which an earlier entry of this run wrote'), items(2, 'starting lists').join(' | '));

  // What went wrong, round by round.
  check('entry 1, try 1: the parser found the width that is no number', /Cannot read width 'wide'\./.test(section(1, '1: what went wrong')));
  check('entry 2, try 1: it gave up, and the next round asked for another way', /the tab cannot be told apart/.test(section(2, '1: why it gave up')) && readText(`${recordFolder}/entry-2.try-2.prompt.md`).includes('<why_it_gave_up>'));
  check('entry 3, try 1: the comparison found the Strain Relief missing', /"Housing::back-shell" "Strain Relief".*the list does not build it/.test(section(3, '1: what went wrong')), section(3, '1: what went wrong').split('\n').slice(3, 5).join(' | '));
  check('entry 3, try 2: the repair prompt shows the answer that failed, with line numbers', /<answer_that_failed>[\s\S]* 1 \| <said>/.test(readText(`${recordFolder}/entry-3.try-2.prompt.md`)));
  check('entry 4, try 1: the parser did not know the thread M2.2', /Thread 'M2\.2'/.test(section(4, '1: what went wrong')));

  // The checks of the entries that passed.
  const checks = (number) => items(number, 'checks');
  check('entry 1: both lists built, and the shells changed on purpose', checks(1).some((line) => line.startsWith('compare parts/mount.3dm with the part: 2 different, 1 same; changed on purpose:')) && checks(1).some((line) => line.startsWith('compare parts/housing.3dm with the part:')), checks(1).join(' | '));
  check('entry 3: the threaded screws are built, with the bosses and inserts', checks(3).some((line) => /^build of parts\/housing\.3dm: (\d+) objects$/.test(line) && Number(/(\d+) objects/.exec(line)[1]) >= 11), checks(3).join(' | '));
  check('entry 5: the new small circuit board is built and compared with nothing, and the assembly list with the assembly', checks(5).some((line) => line.startsWith('build of parts/smallCircuitBoard.3dm: 1 objects')) && checks(5).some((line) => line.startsWith('compare assembly.3dm with the part:')) && !checks(5).some((line) => line.startsWith('compare parts/smallCircuitBoard.3dm')), checks(5).join(' | '));
  check('entry 5: a step left to build the new part before the assembly list places it', items(5, 'steps left for a person').some((line) => line.startsWith('Save a new model as parts/smallCircuitBoard.3dm, run smallCircuitBoard.md in its Embedded List panel and save it')), items(5, 'steps left for a person').join(' | '));
  check('entry 6: the assembly list is compared with the one entry 5 wrote', checks(6).some((line) => line.startsWith('compare assembly.3dm with the list an earlier entry wrote:')), checks(6).join(' | '));
  const fit = items(7, 'fits').find((line) => line.startsWith('parts/cover.3dm over parts/mount.3dm: grip, 0.1 mm a side, carried by parts/cover.3dm: measured '));
  const measured = fit ? Number(/measured (-?[\d.]+) mm/.exec(fit)[1]) : NaN;
  check('entry 7: the grip fit of the cover measures an overlap of 0.1 mm, within 0.05', Math.abs(measured + 0.1) <= 0.05, fit ?? items(7, 'fits').join(' | '));
  check('entry 7: the cover is compared with the cover it was drawn from', checks(7).some((line) => line.startsWith('compare parts/cover.3dm with the part it is drawn from, sketch/cover.3dm:')), checks(7).join(' | '));
  check('the help comment stands under entry 4, which could not be done, and at the end', record.split('<!-- To try this entry again').length - 1 === 1 && record.includes('<!-- ## User Resolved: put a heading here'));
}

// ---- the record of the second run ---------------------------------------------------------------

if (retry) {
  const first = recordOf(firstStamp);
  check('entries 1, 2, 3, 5, 6 and 7 were skipped, resolved before', done.every((number) => outcome(number) === 'skipped'), done.map((number) => outcome(number)).join(' | '));
  check('entry 4 was done in one try of the retry', outcome(4) === 'done with hand steps' && facts(4).tries === '1', `${facts(4).outcome}, tries ${facts(4).tries}`);
  check(`entry 4 carries the notes it used, from ${first}`, facts(4)['notes used'] === `from ${first}` && entries.get(4)?.notes.some((line) => line.startsWith('do: start from the housing as it is')), (entries.get(4)?.notes ?? []).join(' | '));
  check('the notes carried forward have no retry line', !record.split('<!--')[0].includes('retry: true'));
  check('the history the notes link is in the new record, with its pictures beside it', /\n## User Resolved\n\n### Corner blocks by hand\n/.test(record) && exists(`${recordFolder}/img/split.png`) && exists(`${recordFolder}/img/patched.png`));
  check('housing-1.md is written, and housing.md of the first run is as it was', readText('housing-1.md') !== '' && readText('housing.md') === readText(`resolved/${firstStamp}/entry-6.housing.md`));
  const prompt = readText(`${recordFolder}/entry-4.try-1.prompt.md`);
  const part = (tag) => {
    const match = new RegExp(`\\n<${tag}>\\n([\\s\\S]*?)\\n</${tag}>\\n`).exec(prompt);
    return match ? match[1] : '';
  };
  check('the retry prompt holds the last try: its list, what its checks said, and its last round',
    part('earlier_try').includes('Its list of parts/housing.3dm (from entry-4.try-1.answer.md):') && part('earlier_try').includes('What its checks said:') && part('earlier_try').includes('why it gave up:'));
  check('the retry prompt holds the notes and the history', part('person_notes').includes('- do: start from the housing as it is') && part('person_notes').includes('How the person worked by hand: "Corner blocks by hand"'));
  check('the retry prompt names the two pictures, copied beside the views', /note-1\.png \(split\.png, from "Corner blocks by hand"/.test(part('person_notes')) && /note-2\.png \(patched\.png/.test(part('person_notes')));
  check('the retry prompt holds entry 3, which the notes name, with its lists', part('named_entries').startsWith('Entry 3, which the notes name: parts/housing.3dm') && part('named_entries').includes('<earlier_list part="parts/housing.3dm">'));
}

// ---- the calls of the stand-in AI -----------------------------------------------------------------

const callsFile = valueOf('--calls');
if (callsFile) {
  const wanted = retry ? RETRY_CALLS : AI_CALLS;
  let calls = null;
  try {
    calls = JSON.parse(fs.readFileSync(callsFile, 'utf8'));
  } catch {
    calls = null;
  }
  check(`the AI tool was asked ${wanted} ${wanted === 1 ? 'time' : 'times'}`, Array.isArray(calls) && calls.length === wanted, Array.isArray(calls) ? `${calls.length} times` : `${callsFile} could not be read`);
  if (retry && Array.isArray(calls) && calls.length > 0) {
    check('the AI tool found the two pictures of the notes beside the views', calls[0].files.includes('note-1.png') && calls[0].files.includes('note-2.png'), calls[0].files.join(', '));
  }
}

// ---- nothing left over ----------------------------------------------------------------------------

function filesUnder(folder, found = []) {
  for (const item of fs.readdirSync(folder, { withFileTypes: true })) {
    const full = path.join(folder, item.name);
    if (item.isDirectory()) filesUnder(full, found);
    else found.push(full);
  }
  return found;
}
const leftOver = filesUnder(built).filter((file) => /\.rhl$|\.part$|\.part\.3dm$|\.3dmbak$/i.test(file));
check('no lock, half-written or backup file is left in the folder', leftOver.length === 0, leftOver.map((file) => path.relative(built, file)).join(', '));
// A frozen copy would lie beside its part, in parts/.
check('no -kept folder was written: every object was built again', !filesUnder(built).some((file) => path.dirname(file).endsWith('-kept')));

console.log(`${retry ? 'retry' : 'first run'}: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
