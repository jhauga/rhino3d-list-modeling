// The run suite's check of `listModeling --run <list> --into <model>`: reads the rebuilt model and
// the copy kept before it with the tool's own reader, and says what is wrong, one line each.
// Exit code 0 when all is well, 1 when something is not.
//
// Usage: node check-into.mjs <model.3dm> <size of the model before, in bytes> <object name> <min x,y,z> <max x,y,z>
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const toolDir = path.resolve(import.meta.dirname, '..', '..', 'tools', 'listModeling');
const reading = await import(pathToFileURL(path.join(toolDir, 'src', 'prepare', 'model3dm.mjs')).href);
const rhino = await reading.loadRhino3dm({ toolDir, file: 'model.3dm' });

const [model, sizeBefore, name, low, high] = process.argv.slice(2);
const problems = [];
const near = (first, second) => Math.abs(first - second) <= 1e-6;

// One dated copy beside the model, the model as it was.
const backupRoot = path.join(path.dirname(model), '.backup');
let before = null;
const stamps = fs.existsSync(backupRoot) ? fs.readdirSync(backupRoot) : [];
if (stamps.length !== 1) problems.push(`there are ${stamps.length} dated folders in ${backupRoot}, not 1`);
else {
  if (!/^\d{4}-\d{2}-\d{2}-\d{6}$/.test(stamps[0])) problems.push(`the copy's folder is named ${stamps[0]}, not yyyy-mm-dd-hhmmss`);
  const copy = path.join(backupRoot, stamps[0], path.basename(model));
  if (!fs.existsSync(copy)) problems.push(`the copy is not there: ${copy}`);
  else if (fs.statSync(copy).size !== Number(sizeBefore)) problems.push(`the copy has ${fs.statSync(copy).size} bytes, the model had ${sizeBefore}`);
  else before = reading.readModel(fs.readFileSync(copy), rhino);
}

// The units and tolerance of the model before, and the object where the list puts it.
const read = reading.readModel(fs.readFileSync(model), rhino);
if (before !== null && read.units !== before.units) problems.push(`the model is in ${read.units}, and it was in ${before.units}`);
if (before !== null && !near(read.tolerance, before.tolerance)) problems.push(`the model's tolerance is ${read.tolerance}, and it was ${before.tolerance}`);
const shape = read.shapes.find((one) => one.name === name);
if (!shape) problems.push(`the model has no object named ${name}`);
else {
  const [wantedLow, wantedHigh] = [low, high].map((text) => text.split(',').map(Number));
  const { min, max } = shape.extents;
  if (!wantedLow.every((value, axis) => near(value, min[axis])) || !wantedHigh.every((value, axis) => near(value, max[axis]))) {
    problems.push(`${name} spans ${min.join(',')} to ${max.join(',')}, not ${low} to ${high}`);
  }
}
// The imported part is a block in the model.
if (read.others.other < 1) problems.push('the model holds no block: the Import of the list was not placed');

for (const problem of problems) console.log(problem);
process.exit(problems.length === 0 ? 0 : 1);
