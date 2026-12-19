// Checks what a resolve run of the stand-in example left behind: the report with its
// markers, the record, the backups and the models themselves.
//
// Usage: node tests/resolve/check.mjs <built folder> [--calls <file>] [--retry]
//
// <built folder> holds assembly.3dm, assembly-report.md and parts/, after
// `listModeling --resolve <built folder>` ran with the answers of
// tests/resolve/electronics/answers. --calls names the file the stand-in AI wrote its
// calls to. With --retry it checks the second run instead: after a person's notes were
// added to the first record (tests/resolve/add-notes.mjs) and a screw was placed in the
// mount (tests/resolve/add-screw.py), with the answers of
// tests/resolve/electronics/retry-answers. Each check prints one line, PASS, FAIL or SKIP.
// The exit code is 1 when a check failed.

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const here = import.meta.dirname;
const toolDir = path.resolve(here, '..', '..', 'tools', 'listModeling');

// What the answers do, in inches. A measure may be off by WITHIN.
const WITHIN = 0.002;
const WALL_GROWTH = 0.03; // 0.015 on each side
const ARCH_GROWTH = 0.015;
const TAB_HEIGHT = 0.6665; // from the crown of the arch to the top of the tab
const STANDOFF_GROWTH = 0.05;
const STANDOFF_END = 0.1; // where the free end of a standoff is afterwards
const ENTRIES = 8;

// The first run: what came of each entry, after how many tries, with which scripts kept.
// Entry 2 gives up twice, entry 7 gives up for good, entry 8 gives up twice.
const FIRST = {
  1: { outcome: 'done', tries: 2 },
  2: { outcome: 'could not be done', tries: 2 },
  3: { outcome: 'done with hand steps', tries: 1 },
  4: { outcome: 'done', tries: 1 },
  5: { outcome: 'done', tries: 1 },
  6: { outcome: 'done', tries: 1 },
  7: { outcome: 'could not be done', tries: 1 },
  8: { outcome: 'could not be done', tries: 2 },
};
const MARKED = [1, 3, 4, 5, 6];
// One for each entry, one more for the try of entry 1 that fails, and one more after each
// first give-up of entries 2 and 8, which asks for another way.
const AI_CALLS = 11;
// The second run asks the AI once: entry 2, which the notes ask to try again.
const RETRY_CALLS = 1;

const args = process.argv.slice(2);
const callsAt = args.indexOf('--calls');
const callsFile = callsAt === -1 ? null : args[callsAt + 1];
const retry = args.includes('--retry');
const built = args.find((arg, index) => !arg.startsWith('--') && (callsAt === -1 || index !== callsAt + 1));
if (!built) {
  console.log('Usage: node tests/resolve/check.mjs <built folder> [--calls <file>] [--retry]');
  process.exit(2);
}

let passed = 0;
let failed = 0;
let skipped = 0;
function check(what, ok, detail = '') {
  if (ok) passed += 1;
  else failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}${ok || detail === '' ? '' : `: ${detail}`}`);
  return ok;
}
function skip(what, why) {
  skipped += 1;
  console.log(`SKIP  ${what}: ${why}`);
}
const near = (value, wanted) => typeof value === 'number' && Math.abs(value - wanted) <= WITHIN;
const shown = (value) => (typeof value === 'number' ? String(Number(value.toFixed(4))) : String(value));
const exists = (file) => fs.existsSync(path.join(built, file));
const readText = (file) => {
  try {
    return fs.readFileSync(path.join(built, file), 'utf8');
  } catch {
    return '';
  }
};

// ---- the records of the folder, oldest first ----------------------------------------

const stamps = fs.existsSync(path.join(built, 'resolved'))
  ? fs.readdirSync(path.join(built, 'resolved'), { withFileTypes: true }).filter((item) => item.isDirectory()).map((item) => item.name).sort()
  : [];
const recordOf = (stamp) => (stamp ? `resolved/${stamp}/resolution.md` : null);
const firstStamp = stamps[0];
const lastStamp = stamps.at(-1);
const recordFile = recordOf(retry ? lastStamp : firstStamp);
const recordFolder = recordFile ? path.dirname(recordFile) : '';
const record = recordFile ? readText(recordFile) : '';

// One state of a model, as the record writes it:
// "3 objects, 3 closed solids, box x -2.6 to 2.6, y -0.75 to 1.5, z 0 to 4.6, volume 8.9".
function stateOf(line) {
  const counts = line.match(/(\d+) objects?, (\d+) closed solids?/);
  const box = line.match(/box x (\S+) to (\S+), y (\S+) to (\S+), z (\S+) to ([^,\s]+)/);
  const volume = line.match(/volume (\S+)/);
  return {
    objects: counts ? Number(counts[1]) : null,
    solids: counts ? Number(counts[2]) : null,
    box: box ? box.slice(1, 7).map(Number) : null,
    volume: volume ? Number(volume[1]) : null,
  };
}

// The entries of a record, each with its facts and the models it wrote.
function entriesOf(text) {
  const found = new Map();
  let entry = null;
  let model = null;
  let list = null;
  for (const line of text.split(/\r?\n/)) {
    const heading = line.match(/^## Entry (\d+): (.+)$/);
    if (heading) {
      entry = { master: heading[2], facts: {}, written: new Map(), handSteps: [], placed: [], swapped: [], scripts: [], said: [], notes: [] };
      found.set(Number(heading[1]), entry);
      model = null;
      list = null;
      continue;
    }
    if (line.startsWith('## ')) entry = null;
    if (entry === null || line.startsWith('#')) continue;
    const fact = line.match(/^- ([^:]+):\s*(.*)$/);
    if (fact) {
      entry.facts[fact[1]] = fact[2];
      list = fact[1];
      model = null;
      if (fact[1] === 'scripts') entry.scripts = fact[2].split(',').map((name) => name.trim());
      continue;
    }
    const item = line.match(/^ {2}- (.+)$/);
    if (item && list === 'written') {
      const parts = item[1].match(/^(\S+), (?:backup (\S+)|a new part)$/);
      model = { backup: parts?.[2] ?? null, isNew: parts ? parts[2] === undefined : false, before: null, after: null };
      entry.written.set(parts ? parts[1] : item[1], model);
    } else if (item && list === 'steps left for a person') entry.handSteps.push(item[1]);
    else if (item && list === 'what the script said') entry.said.push(item[1]);
    else if (item && list === 'placed in the assembly') entry.placed.push(item[1]);
    else if (item && list === 'swapped in the assembly') entry.swapped.push(item[1]);
    else if (item && list === 'notes used') entry.notes.push(item[1]);
    const state = line.match(/^ {4}- (before|after): (.+)$/);
    if (state && model) model[state[1]] = stateOf(state[2]);
  }
  return found;
}
const entries = entriesOf(record);
const size = (state, axis) => (state?.box ? state.box[axis * 2 + 1] - state.box[axis * 2] : NaN);
const written = (number, file) => entries.get(number)?.written.get(file) ?? { before: null, after: null };

// ---- the report -------------------------------------------------------------------

const report = readText('assembly-report.md');
const markers = report.split(/\r?\n/).filter((line) => /^\s*-\s*resolved:/.test(line));

if (!retry) {
  check(`the report has ${MARKED.length} lines "resolved"`, markers.length === MARKED.length, `it has ${markers.length}`);
  const named = [...new Set(markers.map((line) => (line.match(/resolved\/[^/\s]+\/resolution\.md/) ?? [''])[0]))];
  check('every marker names the record of one run', named.length === 1 && named[0] === recordFile, `found ${JSON.stringify(named)}`);
  check(
    'only the marker of entry 3 says that hand steps are left',
    markers.length === MARKED.length && markers.every((line, index) => line.trimEnd().endsWith('(hand steps left)') === (MARKED[index] === 3)),
    markers.map((line) => line.trim()).join(' | '),
  );
} else {
  check(`the report has ${MARKED.length + 2} lines "resolved": entries 2 and 7 are marked now`, markers.length === MARKED.length + 2, `it has ${markers.length}`);
  check('entry 7 is marked resolved by hand, from the record where the person said so', markers.filter((line) => line.includes(`, by hand, ${recordOf(firstStamp)}`)).length === 1, markers.map((line) => line.trim()).join(' | '));
  check('entry 2 is marked from the record of the second run', markers.filter((line) => line.includes(recordOf(lastStamp)) && !line.includes('by hand')).length === 1);
  check('the folder has the records of two runs', stamps.length === 2, stamps.join(', '));
}
check('the record is there', record !== '', String(recordFile));

// ---- the record of the first run --------------------------------------------------

if (!retry) {
  check(`the record has ${ENTRIES} entries`, entries.size === ENTRIES, `it has ${entries.size}`);
  for (let number = 1; number <= ENTRIES; number += 1) {
    const entry = entries.get(number);
    if (!entry) continue;
    const { outcome, tries } = FIRST[number];
    check(
      `entry ${number}: outcome "${outcome}" after ${tries} ${tries === 1 ? 'try' : 'tries'}`,
      entry.facts.outcome?.replace(/ \(.*$/, '') === outcome && entry.facts.tries === String(tries),
      `outcome "${entry.facts.outcome}", tries ${entry.facts.tries}`,
    );
    const scripts = tries === 2 ? [`entry-${number}.try-1.py`, `entry-${number}.py`] : [`entry-${number}.py`];
    check(`entry ${number}: the record keeps ${scripts.join(' and ')}`, scripts.every((name) => entry.scripts.includes(name) && exists(path.join(recordFolder, name))), `listed: ${entry.scripts.join(', ')}`);
    if (outcome.startsWith('done')) {
      const missing = [...entry.written].filter(([, model]) => !model.isNew && (model.backup === null || !exists(model.backup))).map(([file]) => file);
      check(`entry ${number}: every replaced model has its backup`, entry.written.size > 0 && missing.length === 0, missing.length === 0 ? 'nothing was written' : `no backup of ${missing.join(', ')}`);
    }
  }
  check('the record shows why the first try of entry 1 failed', /### Entry 1, try 1: what went wrong[\s\S]*IndexError/.test(record));
  check('the record shows why the first try of entry 2 gave up', /### Entry 2, try 1: why it gave up[\s\S]*round arch/.test(record));
  const prompt = readText(path.join(recordFolder, 'entry-2.try-2.prompt.md'));
  check(
    'entry 2: the second try was asked for another way, with why the first gave up',
    prompt.includes('<procedures>') && prompt.includes('<why_it_gave_up>') && prompt.includes('Take another of the procedures for this kind of change') && !prompt.includes('<what_went_wrong>'),
  );
  check('entry 7 gave up for good, after one try', /\n- outcome: could not be done \(the front edge of the slide lies under the front shell/.test(record));
  check('one hand step in all, in entry 3', [...entries.values()].reduce((sum, entry) => sum + entry.handSteps.length, 0) === 1 && entries.get(3)?.handSteps.length === 1);
  const helps = record.split('<!-- To try this entry again').length - 1;
  check('the help comment stands under each entry that could not be done (2, 7 and 8), and at the end', helps === 3 && record.includes('<!-- ## User Resolved: put a heading here'), `${helps} under entries`);
  check('every try kept its survey', exists(path.join(recordFolder, 'entry-2.try-2.survey.json')) && exists(path.join(recordFolder, 'entry-8.try-1.survey.json')));

  // The measured changes, from the record.
  const mount = written(1, 'parts/mount.3dm');
  const housing = written(1, 'parts/housing.3dm');
  check('entry 1: the mount is 0.030 wider in x', near(size(mount.after, 0) - size(mount.before, 0), WALL_GROWTH), `by ${shown(size(mount.after, 0) - size(mount.before, 0))}`);
  check('entry 1: the mount is 0.015 taller in z', near(size(mount.after, 2) - size(mount.before, 2), ARCH_GROWTH), `by ${shown(size(mount.after, 2) - size(mount.before, 2))}`);
  check('entry 1: the housing is 0.030 wider in x', near(size(housing.after, 0) - size(housing.before, 0), WALL_GROWTH), `by ${shown(size(housing.after, 0) - size(housing.before, 0))}`);
  check('entry 1: the housing keeps its depth and its height', near(size(housing.after, 1), size(housing.before, 1)) && near(size(housing.after, 2), size(housing.before, 2)));
  {
    const after3 = written(3, 'parts/housing.3dm');
    check('entry 3: the housing lost volume, and no solid', after3.after?.volume < after3.before?.volume && after3.after?.solids === after3.before?.solids, `${after3.before?.volume} to ${after3.after?.volume}`);
    const after4 = written(4, 'parts/housing.3dm');
    check('entry 4: the housing gained volume, and keeps its solids closed', after4.after?.volume > after4.before?.volume && after4.after?.solids === after4.before?.solids, `${after4.before?.volume} to ${after4.after?.volume}`);
  }
  {
    const entry = entries.get(5);
    const board = written(5, 'parts/circuitBoard.3dm');
    const small = written(5, 'parts/smallCircuitBoard.3dm');
    check('entry 5: the switch was swapped in where the button was', entry?.swapped.length === 1 && /miniMicroSlideSwitch\.3dm where parts\/button\.3dm was/.test(entry.swapped[0]), entry?.swapped.join(' | '));
    check('entry 5: the new small circuit board was made and placed', small.isNew === true && small.after?.solids === 1 && entry?.placed.some((line) => line.includes('smallCircuitBoard.3dm')) && exists('parts/smallCircuitBoard.3dm'));
    check('entry 5: the circuit board has two more objects', board.after?.objects === (board.before?.objects ?? NaN) + 2, `${board.before?.objects} to ${board.after?.objects}`);
  }
}

// ---- the record of the second run -------------------------------------------------

if (retry) {
  const first = recordOf(firstStamp);
  const outcome = (number) => entries.get(number)?.facts.outcome ?? '';
  check('entries 1, 3, 4, 5 and 6 were skipped, resolved before', MARKED.every((number) => outcome(number).startsWith('skipped')), MARKED.map((number) => outcome(number)).join(' | '));
  check('entry 7 was done by hand, with no AI call', outcome(7) === `done by hand (as ${first} says)` && !entries.get(7)?.facts.tries, outcome(7));
  check('entry 8 waited: no note asked for a retry', outcome(8) === `waiting (its last try, in ${first}, could not be done)`, outcome(8));
  check('entry 2 was done in one try of the retry', outcome(2) === 'done' && entries.get(2)?.facts.tries === '1', `${outcome(2)}, tries ${entries.get(2)?.facts.tries}`);
  check(`entry 2 carries the notes it used, from ${first}`, entries.get(2)?.facts['notes used'] === `from ${first}` && entries.get(2)?.notes.some((line) => line.startsWith('do: take the faces of the tab out')), entries.get(2)?.notes.join(' | '));
  check('the notes carried forward have no retry line', !record.split('<!--')[0].includes('retry: true'));
  check('the history the notes link is in the new record, with its pictures beside it', /\n## User Resolved\n\n### Tab off by hand\n/.test(record) && exists(path.join(recordFolder, 'img', 'split.png')) && exists(path.join(recordFolder, 'img', 'patched.png')));
  check('the new record ends with its help comment', record.trimEnd().endsWith('Link the heading from a note: "- history: [heading](#heading)". -->'));
  check('entry 2: close_opening made the arch again', entries.get(2)?.said.some((line) => line.startsWith('close_opening:') && line.includes('made again')), entries.get(2)?.said.join(' | '));
  check('entry 2: the screw the person placed stays', entries.get(2)?.said.some((line) => line.includes('1 screw the person placed on the layer Screws stays')), entries.get(2)?.said.join(' | '));

  const prompt = readText(path.join(recordFolder, 'entry-2.try-1.prompt.md'));
  const section = (tag) => new RegExp(`\\n<${tag}>\\n([\\s\\S]*?)\\n</${tag}>`).exec(prompt)?.[1] ?? '';
  check('the retry prompt holds the earlier try with its script', /^The last try of this entry\n\nIt was made on .* \(resolved\/[^/]+\/resolution\.md\)\. Outcome: could not be done \(a wedge cut out of the arch/.test(section('earlier_try')) && section('earlier_try').includes('| def resolve(context):'));
  check('the retry prompt holds the notes and the history', /\n- do: take the faces of the tab out with the face of the arch it notches, and\n {2}close the shell/.test(section('person_notes')) && section('person_notes').includes('How the person worked by hand: "Tab off by hand"'));
  check('the retry prompt names the two pictures, copied beside the views', /note-1\.png \(split\.png, from "Tab off by hand"; taken after the command _Split\)/.test(section('person_notes')) && /note-2\.png \(patched\.png/.test(section('person_notes')));
  check('the retry prompt holds entry 1, which the notes name', /^Entry 1, which the notes name: parts\/mount\.3dm, "outside walls length"/.test(section('named_entries')));
  check('the retry prompt says the screw is new since the last try', /\nparts\/mount\.3dm:\n- new: [0-9a-f-]+, layer "Screws", name "2-56 screw", box /.test(section('changed_since')), section('changed_since').split('\n').slice(0, 4).join(' | '));

  const mount = written(2, 'parts/mount.3dm');
  const lower = (mount.before?.box?.[5] ?? NaN) - (mount.after?.box?.[5] ?? NaN);
  check('entry 2: the top of the mount is lower by the height of the tab', near(lower, TAB_HEIGHT), `by ${shown(lower)}`);
  check('entry 2: the mount keeps its four closed solids, the screw among them', mount.after?.objects === 4 && mount.after?.solids === 4, `${mount.after?.solids} of ${mount.after?.objects}`);
}

// ---- the calls of the stand-in AI -------------------------------------------------

const wanted = retry ? RETRY_CALLS : AI_CALLS;
if (callsFile === null) skip(`the AI tool was asked ${wanted} ${wanted === 1 ? 'time' : 'times'}`, 'no --calls file was given');
else {
  let calls = null;
  try {
    calls = JSON.parse(fs.readFileSync(callsFile, 'utf8'));
  } catch {
    // A file that is not there or cannot be read leaves no calls to count.
  }
  check(`the AI tool was asked ${wanted} ${wanted === 1 ? 'time' : 'times'}`, Array.isArray(calls) && calls.length === wanted, Array.isArray(calls) ? `${calls.length} times` : `${callsFile} could not be read`);
  if (retry && Array.isArray(calls) && calls.length > 0) {
    check('the AI tool found the two pictures of the notes beside the views', calls[0].files.includes('note-1.png') && calls[0].files.includes('note-2.png'), calls[0].files.join(', '));
  }
}

// ---- nothing left over ------------------------------------------------------------

function filesUnder(folder, found = []) {
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) filesUnder(full, found);
    else found.push(path.relative(built, full).split(path.sep).join('/'));
  }
  return found;
}
const leftOver = filesUnder(built).filter((file) => /\.resolving\.3dm$|\.rhl$|\.part$|\.part\.3dm$/i.test(file));
check('no half-written model and no lock file is left', leftOver.length === 0, leftOver.join(', '));

// ---- the models themselves --------------------------------------------------------

let rhino = null;
let model3dm = null;
try {
  model3dm = await import(pathToFileURL(path.join(toolDir, 'src', 'prepare', 'model3dm.mjs')).href);
  rhino = await model3dm.loadRhino3dm({ toolDir, file: 'assembly.3dm' });
} catch (error) {
  skip('the models read back', `rhino3dm could not be loaded (${String(error.message ?? error).split('\n')[0]})`);
}
if (rhino !== null) {
  const read = (file) => fs.readFileSync(path.join(built, file));
  const boxOf = (shapes) => {
    const box = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
    for (const shape of shapes) {
      if (!shape.extents) continue;
      for (let axis = 0; axis < 3; axis += 1) {
        box[axis * 2] = Math.min(box[axis * 2], shape.extents.min[axis]);
        box[axis * 2 + 1] = Math.max(box[axis * 2 + 1], shape.extents.max[axis]);
      }
    }
    return box;
  };
  // The first backup of the mount is the one entry 1 of the first run made.
  const firstBackup = entriesOf(readText(recordOf(firstStamp))).get(1)?.written.get('parts/mount.3dm')?.backup ?? 'parts/mount.3dm';
  const mount = model3dm.readModel(read('parts/mount.3dm'), rhino);
  const backup = model3dm.readModel(read(firstBackup), rhino);
  const shells = mount.shapes.filter((shape) => !shape.layer.endsWith('Screws'));
  const now = boxOf(shells);
  const first = boxOf(backup.shapes);
  check('the mount as saved: 0.030 wider than its first backup, three closed solids of its own', near(now[1] - now[0] - (first[1] - first[0]), WALL_GROWTH) && shells.length === 3 && shells.every((shape) => shape.closed), `x ${shown(first[1] - first[0])} to ${shown(now[1] - now[0])}`);

  if (!retry) {
    check('the mount as saved: still with its tab, 0.015 taller than its first backup', near(now[5] - first[5], ARCH_GROWTH), `by ${shown(now[5] - first[5])}`);

    const housing = model3dm.readModel(read('parts/housing.3dm'), rhino);
    const standoffs = housing.shapes.filter((shape) => shape.layer.endsWith('standoffs'));
    const ends = standoffs.map((shape) => shape.extents.max[1]);
    check(`entry 6: the four standoffs end ${STANDOFF_GROWTH} further from the display, at y ${STANDOFF_END}`, standoffs.length === 4 && ends.every((end) => near(end, STANDOFF_END)), `ends at ${ends.map(shown).join(', ')}`);
    check('the housing holds six closed solids', housing.shapes.length === 6 && housing.shapes.every((shape) => shape.closed), `${housing.shapes.filter((shape) => shape.closed).length} of ${housing.shapes.length}`);

    const board = model3dm.readModel(read('parts/circuitBoard.3dm'), rhino);
    check('the circuit board holds its board and two wires', board.shapes.length === 3 && board.shapes.filter((shape) => shape.layer.endsWith('wires')).length === 2, `${board.shapes.length} objects`);

    const links = model3dm.readAssemblyLinks(read('assembly.3dm'), rhino);
    const placements = (name) => links.links.filter((link) => path.basename(link.file.split('\\').join('/')).toLowerCase() === name.toLowerCase()).reduce((sum, link) => sum + link.placements.length, 0);
    const placement = (name) => links.links.find((link) => path.basename(link.file.split('\\').join('/')).toLowerCase() === name.toLowerCase())?.placements[0];
    check('the assembly holds no button', placements('button.3dm') === 0, `${placements('button.3dm')} placements`);
    check('the assembly holds one slide switch', placements('miniMicroSlideSwitch.3dm') === 1, `${placements('miniMicroSlideSwitch.3dm')} placements`);
    check('the assembly holds the new small circuit board once', placements('smallCircuitBoard.3dm') === 1, `${placements('smallCircuitBoard.3dm')} placements`);

    const before = model3dm.readAssemblyLinks(read(written(6, 'assembly.3dm').backup ?? 'assembly.3dm'), rhino);
    const was = (name) => before.links.find((link) => path.basename(link.file.split('\\').join('/')).toLowerCase() === name.toLowerCase())?.placements[0];
    for (const name of ['esp32.3dm', 'buckBoostConverter.3dm']) {
      const moved = (placement(name)?.xform[1][3] ?? NaN) - (was(name)?.xform[1][3] ?? NaN);
      check(`entry 6: ${name} moved ${STANDOFF_GROWTH} with the motherboard`, near(moved, STANDOFF_GROWTH), `by ${shown(moved)}`);
    }
    const still = (placement('lcd.3dm')?.xform[1][3] ?? NaN) - (was('lcd.3dm')?.xform[1][3] ?? NaN);
    check('entry 6: the display stayed where it was', near(still, 0), `moved ${shown(still)}`);
    const assembly = model3dm.readModel(read('assembly.3dm'), rhino);
    const motherboard = assembly.shapes.find((shape) => shape.name === 'Motherboard');
    check(`entry 6: the motherboard rests on the ends of the standoffs, at y ${STANDOFF_END}`, motherboard !== undefined && near(motherboard.extents.min[1], STANDOFF_END), `at y ${shown(motherboard?.extents.min[1])}`);
  } else {
    check('the mount as saved: lower than its first backup by the tab, less the 0.015 it grew', near(first[5] - now[5], TAB_HEIGHT - ARCH_GROWTH), `by ${shown(first[5] - now[5])}`);
    const screws = mount.shapes.filter((shape) => shape.layer.endsWith('Screws'));
    check('the mount as saved: the screw the person placed is still there', screws.length === 1 && screws[0].name === '2-56 screw', `${screws.length} on the layer Screws`);
  }
}

console.log(`resolve check${retry ? ' (retry)' : ''}: ${passed} passed, ${failed} failed${skipped === 0 ? '' : `, ${skipped} skipped`}`);
process.exit(failed === 0 ? 0 : 1);
