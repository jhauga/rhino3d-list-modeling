// Checks what a resolve run of the stand-in example left behind: the report with its
// markers, the record, the backups and the models themselves.
//
// Usage: node tests/resolve/check.mjs <built folder> [--calls <file>]
//
// <built folder> holds assembly.3dm, assembly-report.md and parts/, after
// `listModeling --resolve <built folder>` ran with the answers of
// tests/resolve/electronics/answers. --calls names the file the stand-in AI wrote its
// calls to. Each check prints one line, PASS, FAIL or SKIP. The exit code is 1 when a
// check failed.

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
const ENTRIES = 6;
const AI_CALLS = 7; // one for each entry, and one more for the try of entry 1 that fails

const args = process.argv.slice(2);
const callsAt = args.indexOf('--calls');
const callsFile = callsAt === -1 ? null : args[callsAt + 1];
const built = args.find((arg, index) => !arg.startsWith('--') && (callsAt === -1 || index !== callsAt + 1));
if (!built) {
  console.log('Usage: node tests/resolve/check.mjs <built folder> [--calls <file>]');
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

// ---- the report -------------------------------------------------------------------

const reportFile = path.join(built, 'assembly-report.md');
const report = fs.existsSync(reportFile) ? fs.readFileSync(reportFile, 'utf8') : '';
const markers = report.split(/\r?\n/).filter((line) => /^\s*-\s*resolved:/.test(line));
check(`the report has ${ENTRIES} lines "resolved"`, markers.length === ENTRIES, `it has ${markers.length}`);
const records = [...new Set(markers.map((line) => (line.match(/resolved\/[^/\s]+\/resolution\.md/) ?? [''])[0]))];
check('every marker names the record of one run', records.length === 1 && records[0] !== '', `found ${JSON.stringify(records)}`);
check(
  'only the marker of entry 3 says that hand steps are left',
  markers.length === ENTRIES && markers.every((line, index) => line.trimEnd().endsWith('(hand steps left)') === (index === 2)),
  markers.map((line) => line.trim()).join(' | '),
);

// ---- the record -------------------------------------------------------------------

const recordFile = records.length === 1 && records[0] !== '' ? records[0] : null;
const record = recordFile && exists(recordFile) ? fs.readFileSync(path.join(built, recordFile), 'utf8') : '';
check('the record is there', record !== '', String(recordFile));
const recordFolder = recordFile ? path.dirname(recordFile) : '';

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

// The entries of the record, each with its facts and the models it wrote.
const entries = new Map();
{
  let entry = null;
  let model = null;
  let list = null;
  for (const line of record.split(/\r?\n/)) {
    const heading = line.match(/^## Entry (\d+): (.+)$/);
    if (heading) {
      entry = { master: heading[2], facts: {}, written: new Map(), handSteps: [], placed: [], swapped: [], scripts: [] };
      entries.set(Number(heading[1]), entry);
      model = null;
      list = null;
      continue;
    }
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
    else if (item && list === 'placed in the assembly') entry.placed.push(item[1]);
    else if (item && list === 'swapped in the assembly') entry.swapped.push(item[1]);
    const state = line.match(/^ {4}- (before|after): (.+)$/);
    if (state && model) model[state[1]] = stateOf(state[2]);
  }
}

check(`the record has ${ENTRIES} entries`, entries.size === ENTRIES, `it has ${entries.size}`);
for (let number = 1; number <= ENTRIES; number += 1) {
  const entry = entries.get(number);
  if (!entry) continue;
  const outcome = number === 3 ? 'done with hand steps' : 'done';
  const tries = number === 1 ? '2' : '1';
  check(`entry ${number}: outcome "${outcome}" after ${tries} ${tries === '1' ? 'try' : 'tries'}`, entry.facts.outcome === outcome && entry.facts.tries === tries, `outcome "${entry.facts.outcome}", tries ${entry.facts.tries}`);
  const scripts = number === 1 ? ['entry-1.try-1.py', 'entry-1.py'] : [`entry-${number}.py`];
  check(`entry ${number}: the record keeps ${scripts.join(' and ')}`, scripts.every((name) => entry.scripts.includes(name) && exists(path.join(recordFolder, name))), `listed: ${entry.scripts.join(', ')}`);
  const missing = [...entry.written].filter(([, model]) => !model.isNew && (model.backup === null || !exists(model.backup))).map(([file]) => file);
  check(`entry ${number}: every replaced model has its backup`, entry.written.size > 0 && missing.length === 0, missing.length === 0 ? 'nothing was written' : `no backup of ${missing.join(', ')}`);
}
check('the record shows why the first try of entry 1 failed', /### Entry 1, try 1: what went wrong[\s\S]*IndexError/.test(record));
check('one hand step in all, in entry 3', [...entries.values()].reduce((sum, entry) => sum + entry.handSteps.length, 0) === 1 && entries.get(3)?.handSteps.length === 1);

// ---- the measured changes, from the record ----------------------------------------

const size = (state, axis) => (state?.box ? state.box[axis * 2 + 1] - state.box[axis * 2] : NaN);
function written(number, file) {
  return entries.get(number)?.written.get(file) ?? { before: null, after: null };
}
{
  const mount = written(1, 'parts/mount.3dm');
  const housing = written(1, 'parts/housing.3dm');
  check('entry 1: the mount is 0.030 wider in x', near(size(mount.after, 0) - size(mount.before, 0), WALL_GROWTH), `by ${shown(size(mount.after, 0) - size(mount.before, 0))}`);
  check('entry 1: the mount is 0.015 taller in z', near(size(mount.after, 2) - size(mount.before, 2), ARCH_GROWTH), `by ${shown(size(mount.after, 2) - size(mount.before, 2))}`);
  check('entry 1: the housing is 0.030 wider in x', near(size(housing.after, 0) - size(housing.before, 0), WALL_GROWTH), `by ${shown(size(housing.after, 0) - size(housing.before, 0))}`);
  check('entry 1: the housing keeps its depth and its height', near(size(housing.after, 1), size(housing.before, 1)) && near(size(housing.after, 2), size(housing.before, 2)));
}
{
  const mount = written(2, 'parts/mount.3dm');
  const lower = (mount.before?.box?.[5] ?? NaN) - (mount.after?.box?.[5] ?? NaN);
  check('entry 2: the top of the mount is lower by the height of the tab', near(lower, TAB_HEIGHT), `by ${shown(lower)}`);
  check('entry 2: the mount keeps its three closed solids', mount.after?.objects === 3 && mount.after?.solids === 3, `${mount.after?.solids} of ${mount.after?.objects}`);
}
{
  const housing = written(3, 'parts/housing.3dm');
  check('entry 3: the housing lost volume, and no solid', housing.after?.volume < housing.before?.volume && housing.after?.solids === housing.before?.solids, `${housing.before?.volume} to ${housing.after?.volume}`);
}
{
  const housing = written(4, 'parts/housing.3dm');
  check('entry 4: the housing gained volume, and keeps its solids closed', housing.after?.volume > housing.before?.volume && housing.after?.solids === housing.before?.solids, `${housing.before?.volume} to ${housing.after?.volume}`);
}
{
  const entry = entries.get(5);
  const board = written(5, 'parts/circuitBoard.3dm');
  const small = written(5, 'parts/smallCircuitBoard.3dm');
  check('entry 5: the switch was swapped in where the button was', entry?.swapped.length === 1 && /miniMicroSlideSwitch\.3dm where parts\/button\.3dm was/.test(entry.swapped[0]), entry?.swapped.join(' | '));
  check('entry 5: the new small circuit board was made and placed', small.isNew === true && small.after?.solids === 1 && entry?.placed.some((line) => line.includes('smallCircuitBoard.3dm')) && exists('parts/smallCircuitBoard.3dm'));
  check('entry 5: the circuit board has two more objects', board.after?.objects === (board.before?.objects ?? NaN) + 2, `${board.before?.objects} to ${board.after?.objects}`);
}

// ---- the calls of the stand-in AI -------------------------------------------------

if (callsFile === null) skip('the AI tool was asked 7 times', 'no --calls file was given');
else {
  let calls = null;
  try {
    calls = JSON.parse(fs.readFileSync(callsFile, 'utf8'));
  } catch {
    // A file that is not there or cannot be read leaves no calls to count.
  }
  check(`the AI tool was asked ${AI_CALLS} times`, Array.isArray(calls) && calls.length === AI_CALLS, Array.isArray(calls) ? `${calls.length} times` : `${callsFile} could not be read`);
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
const leftOver = filesUnder(built).filter((file) => /\.resolving\.3dm$|\.rhl$|\.part$/i.test(file));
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

  const housing = model3dm.readModel(read('parts/housing.3dm'), rhino);
  const standoffs = housing.shapes.filter((shape) => shape.layer.endsWith('standoffs'));
  const ends = standoffs.map((shape) => shape.extents.max[1]);
  check(`entry 6: the four standoffs end ${STANDOFF_GROWTH} further from the display, at y ${STANDOFF_END}`, standoffs.length === 4 && ends.every((end) => near(end, STANDOFF_END)), `ends at ${ends.map(shown).join(', ')}`);
  check('the housing holds six closed solids', housing.shapes.length === 6 && housing.shapes.every((shape) => shape.closed), `${housing.shapes.filter((shape) => shape.closed).length} of ${housing.shapes.length}`);

  const mount = model3dm.readModel(read('parts/mount.3dm'), rhino);
  const backup = model3dm.readModel(read(written(1, 'parts/mount.3dm').backup ?? 'parts/mount.3dm'), rhino);
  const now = boxOf(mount.shapes);
  const first = boxOf(backup.shapes);
  check('the mount as saved: 0.030 wider than its first backup, three closed solids', near(now[1] - now[0] - (first[1] - first[0]), WALL_GROWTH) && mount.shapes.length === 3 && mount.shapes.every((shape) => shape.closed), `x ${shown(first[1] - first[0])} to ${shown(now[1] - now[0])}`);
  check('the mount as saved: lower than its first backup by the tab, less the 0.015 it grew', near(first[5] - now[5], TAB_HEIGHT - ARCH_GROWTH), `by ${shown(first[5] - now[5])}`);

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
}

console.log(`resolve check: ${passed} passed, ${failed} failed${skipped === 0 ? '' : `, ${skipped} skipped`}`);
process.exit(failed === 0 ? 0 : 1);
