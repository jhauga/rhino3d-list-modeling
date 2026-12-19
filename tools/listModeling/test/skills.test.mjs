// The two skills the List Modeling features are built on, .claude/skills/rhino3d-modeling and
// .claude/skills/3d-printing, give some of the same numbers. These tests read both skills'
// tables and the numbers of rhino3d-modeling's scripts/fit-calc.mjs, and fail on any value
// that must agree and does not:
//
// - ISO 273 clearance holes (fine, medium, coarse), tap drills, ISO 4032 nut across flats and
//   height, and ISO 4762 socket head diameter and height, M2 to M8;
// - the CNC Kitchen heat-set inserts both skills list (length, outer diameter, the maker's hole);
// - the inch screws of fit-calc.mjs: major diameter, close and free clearance, tap drill;
// - the pilot holes and the FDM fits that 3d-printing quotes from fit-calc.mjs, and its rule
//   that a machine screw's pilot is never under 0.8 x d.
//
// They also keep the ported skill in shape: every STL asset's box matches the asset table,
// every relative link resolves, no file names a reference the port removed, every text is plain
// ASCII, and the description fits the 1024 characters a skill may have.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

import { TOOL_DIR } from './helpers.mjs';

const SKILLS = path.resolve(TOOL_DIR, '..', '..', '.claude', 'skills');
const MODELING = path.join(SKILLS, 'rhino3d-modeling');
const PRINTING = path.join(SKILLS, '3d-printing');
const FIT_CALC = path.join(MODELING, 'scripts', 'fit-calc.mjs');
const PRINTING_FASTENERS = path.join(PRINTING, 'references', 'fasteners-and-threads.md');
const MODELING_FASTENERS = path.join(MODELING, 'references', 'fasteners.md');
const PLASTIC = path.join(PRINTING, 'references', 'plastic-part-design.md');

const present = [FIT_CALC, PRINTING_FASTENERS, MODELING_FASTENERS, PLASTIC].every((file) => fs.existsSync(file));
const needsSkills = { skip: present ? false : 'a skill file is missing' };
const fit = present ? await import(pathToFileURL(FIT_CALC).href) : null;
const read = (file) => fs.readFileSync(file, 'utf8');

// The files the port of 3d-printing removed. No file of the skill may name them.
const REMOVED = ['cad-software.md', 'printers-and-slicers.md', 'print-hosts.md', 'manufacturing-processes.md', 'check-gcode.py'];

// The rows of the first table whose header starts with the given cells, by their first cell.
// A cell "Same as above" takes the value of the row above it.
function table(text, file, ...firstCells) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(`| ${firstCells.join(' | ')} |`));
  assert.notEqual(start, -1, `${file} has no table that starts with ${firstCells.join(', ')}`);
  const rows = new Map();
  let above = null;
  for (const line of lines.slice(start + 2)) {
    if (!line.startsWith('|')) break;
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    const filled = cells.map((cell, i) => (cell === 'Same as above' && above ? above[i] : cell));
    rows.set(filled[0], filled);
    above = filled;
  }
  return rows;
}

// The first number of a cell, such as 0.1285 in "#30, 0.1285 in, 3.26 mm" when unit is "in".
function numberIn(cell, unit = '') {
  const match = unit ? cell.match(new RegExp(`(\\d+(?:\\.\\d+)?) ${unit}\\b`)) : cell.match(/\d+(?:\.\d+)?/);
  assert.ok(match, `no number${unit ? ` in ${unit}` : ''} in "${cell}"`);
  return Number(match[0].split(' ')[0]);
}

function rowOf(rows, key, file) {
  const row = rows.get(key);
  assert.ok(row, `${file} has no row ${key}`);
  return row;
}

const METRIC = ['M2', 'M2.5', 'M3', 'M4', 'M5', 'M6', 'M8'];

test('ISO 273 clearance holes and tap drills agree in both skills and fit-calc.mjs', needsSkills, () => {
  const printing = table(read(PRINTING_FASTENERS), 'fasteners-and-threads.md', 'Size', 'Pitch (mm)', 'Tap drill (mm)');
  const holes = table(read(MODELING_FASTENERS), 'fasteners.md', 'Thread', 'Fine (close)');
  const taps = table(read(MODELING_FASTENERS), 'fasteners.md', 'Thread', 'Pitch', 'Tap drill');
  for (const size of METRIC) {
    const p = rowOf(printing, size, 'fasteners-and-threads.md').slice(1).map(Number);
    const h = rowOf(holes, size, 'fasteners.md').slice(1).map(Number);
    const t = rowOf(taps, size, 'fasteners.md').slice(1).map(Number);
    const [fine, medium, coarse] = fit.METRIC[size].iso273;
    assert.deepEqual([p[2], p[3], p[4]], [fine, medium, coarse], `${size} clearance in 3d-printing`);
    assert.deepEqual(h, [fine, medium, coarse], `${size} clearance in rhino3d-modeling`);
    assert.equal(p[1], fit.METRIC[size].tap, `${size} tap drill in 3d-printing`);
    assert.equal(t[1], fit.METRIC[size].tap, `${size} tap drill in rhino3d-modeling`);
    assert.equal(p[0], t[0], `${size} pitch`);
  }
});

test('nuts and socket heads agree in both skills and fit-calc.mjs', needsSkills, () => {
  const printing = table(read(PRINTING_FASTENERS), 'fasteners-and-threads.md', 'Size', 'Hex nut ISO 4032, across flats (mm)');
  const nuts = table(read(MODELING_FASTENERS), 'fasteners.md', 'Thread', 'Nut across flats');
  const heads = table(read(MODELING_FASTENERS), 'fasteners.md', 'Thread', 'Head diameter', 'Head height', 'Counterbore diameter');
  for (const size of METRIC) {
    const [af, nutHeight, headD, headH] = rowOf(printing, size, 'fasteners-and-threads.md').slice(1).map(Number);
    assert.deepEqual([af, nutHeight], fit.METRIC[size].nut, `${size} nut in 3d-printing`);
    assert.deepEqual([headD, headH], fit.METRIC[size].shcs, `${size} socket head in 3d-printing`);
    assert.deepEqual(rowOf(nuts, size, 'fasteners.md').slice(1, 3).map(Number), fit.METRIC[size].nut, `${size} nut in rhino3d-modeling`);
    assert.deepEqual(rowOf(heads, size, 'fasteners.md').slice(1, 3).map(Number), fit.METRIC[size].shcs, `${size} socket head in rhino3d-modeling`);
  }
});

test('the heat-set inserts both skills list have the same length, outer diameter and hole', needsSkills, () => {
  const printing = table(read(PRINTING_FASTENERS), 'fasteners-and-threads.md', 'Insert', 'Length L (mm)');
  const modeling = table(read(MODELING_FASTENERS), 'fasteners.md', 'Insert', 'Length', 'Outer diameter', 'Hole diameter');
  const listed = Object.values(fit.METRIC).filter((sizes) => sizes.insert).map((sizes) => sizes.insert);
  assert.ok(listed.length >= 4, 'fit-calc.mjs lists fewer inserts than expected');
  for (const insert of listed) {
    const p = rowOf(printing, insert.name, 'fasteners-and-threads.md').slice(1, 4).map(Number);
    const m = rowOf(modeling, insert.name, 'fasteners.md').slice(1, 4).map(Number);
    assert.deepEqual(p, [insert.length, insert.od, insert.hole], `${insert.name} in 3d-printing`);
    assert.deepEqual(m, [insert.length, insert.od, insert.hole], `${insert.name} in rhino3d-modeling`);
  }
  // 3d-printing quotes the hole fit-calc.mjs models for a printed M3 insert.
  const modelHole = fit.screwSizes('M3', 'fdm').heatSetInsert.modelHole;
  assert.match(read(path.join(PRINTING, 'SKILL.md')), new RegExp(`\`fit-calc\\.mjs\` models ${modelHole} for a printed hole`));
});

test('the inch screws of fit-calc.mjs agree with the inch tables of 3d-printing', needsSkills, () => {
  const text = read(PRINTING_FASTENERS);
  const drills = table(text, 'fasteners-and-threads.md', 'Thread', '75% tap drill');
  const majors = table(text, 'fasteners-and-threads.md', 'Size', 'Major diameter (in)');
  const modeling = table(read(MODELING_FASTENERS), 'fasteners.md', 'Screw', 'Major diameter', 'Close fit');
  for (const [name, [major, close, free, tap]] of Object.entries(fit.INCH)) {
    const thread = name.replace(/^#/, '');
    const row = rowOf(drills, thread, 'fasteners-and-threads.md');
    assert.deepEqual([numberIn(row[1], 'in'), numberIn(row[2], 'in'), numberIn(row[3], 'in')], [tap, close, free], `${name} drills`);
    const size = name.split('-')[0];
    assert.equal(numberIn(rowOf(majors, size, 'fasteners-and-threads.md')[1]), major, `${name} major diameter`);
    const key = [...modeling.keys()].find((k) => k.split(', ').includes(name));
    assert.ok(key, `fasteners.md has no inch row for ${name}`);
    assert.deepEqual(modeling.get(key).slice(1).map(Number), [major, close, free], `${name} in rhino3d-modeling`);
  }
});

test('3d-printing quotes the FDM pilot holes of fit-calc.mjs, and none is under 0.8 x d', needsSkills, () => {
  const text = read(PRINTING_FASTENERS);
  const bullet = text.split(/\r?\n/).find((line) => line.startsWith('- **The pilot hole.**'));
  assert.ok(bullet, 'fasteners-and-threads.md has no "The pilot hole" bullet');
  assert.match(bullet, /0\.8 x d/);
  const quoted = new Map([...bullet.matchAll(/\b(M\d+(?:\.\d+)?) (\d+(?:\.\d+)?) to (\d+(?:\.\d+)?)/g)].map((m) => [m[1], [Number(m[2]), Number(m[3])]]));
  const withPilot = METRIC.filter((size) => fit.METRIC[size].pilot);
  assert.deepEqual([...quoted.keys()], withPilot, 'the sizes quoted');
  for (const size of withPilot) {
    assert.deepEqual(quoted.get(size), fit.METRIC[size].pilot, `${size} pilot`);
    const d = Number(size.slice(1));
    assert.ok(fit.METRIC[size].pilot[0] >= 0.8 * d - 1e-9, `${size}: fit-calc.mjs starts under 0.8 x d`);
  }
  // The inch rule as fit-calc.mjs writes it: the tap drill plus 0.004 to 0.008 in.
  assert.match(bullet, /tap drill plus 0\.004 to 0\.008 in/);
  const inch = fit.screwSizes('#4-40');
  assert.deepEqual(inch.threadFormingPilot, [Math.round((inch.tapDrill + 0.004) * 1000) / 1000, Math.round((inch.tapDrill + 0.008) * 1000) / 1000]);
});

test('the FDM fits in 3d-printing are the fits of fit-calc.mjs', needsSkills, () => {
  const text = read(path.join(PRINTING, 'SKILL.md')).replace(/\s+/g, ' ');
  const names = { press: 'press', snug: 'snug', removable: 'removable', sliding: 'sliding', 'in-place': 'printed in place' };
  for (const [key, words] of Object.entries(names)) {
    const match = text.match(new RegExp(`${words} (\\d+(?:\\.\\d+)?)(?: to (\\d+(?:\\.\\d+)?))?`));
    assert.ok(match, `SKILL.md does not give the ${words} fit`);
    const [low, high] = fit.FITS.fdm[key];
    assert.equal(Number(match[1]), low, `${words} low`);
    assert.equal(Number(match[2] ?? match[1]), high, `${words} high`);
  }
});

// The box of a binary STL file, as [x, y, z] sizes.
function stlBox(file) {
  const data = fs.readFileSync(file);
  const count = data.readUInt32LE(80);
  assert.equal(data.length, 84 + 50 * count, `${path.basename(file)} is not a binary STL of ${count} facets`);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < count; i++) {
    for (let v = 0; v < 3; v++) {
      for (let axis = 0; axis < 3; axis++) {
        const value = data.readFloatLE(84 + 50 * i + 12 + 12 * v + 4 * axis);
        if (value < min[axis]) min[axis] = value;
        if (value > max[axis]) max[axis] = value;
      }
    }
  }
  return max.map((value, axis) => value - min[axis]);
}

test('every STL asset of 3d-printing has the box its table gives', needsSkills, () => {
  const rows = table(read(PLASTIC), 'plastic-part-design.md', 'File', 'What it shows', 'Main dimensions (mm)');
  const assets = fs.readdirSync(path.join(PRINTING, 'assets')).filter((name) => name.endsWith('.stl')).sort();
  assert.equal(assets.length, 15);
  assert.deepEqual([...rows.keys()].map((cell) => cell.replace(/`/g, '')).sort(), assets, 'the table lists every asset once');
  for (const [cell, cells] of rows) {
    const name = cell.replace(/`/g, '');
    const stated = cells[cells.length - 1].split(' x ').map(Number);
    const measured = stlBox(path.join(PRINTING, 'assets', name));
    stated.forEach((value, axis) => {
      assert.ok(Math.abs(value - measured[axis]) <= 0.05, `${name}: ${'xyz'[axis]} is ${measured[axis].toFixed(3)}, the table says ${value}`);
    });
  }
});

// Every text file of a skill folder.
function textFiles(folder) {
  const out = [];
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) out.push(...textFiles(full));
    else if (/\.(md|py|mjs|yaml)$/.test(entry.name)) out.push(full);
  }
  return out;
}

test('3d-printing: links resolve, removed files are not named, and every text is plain ASCII', needsSkills, () => {
  for (const file of textFiles(PRINTING)) {
    const text = read(file);
    const name = path.relative(PRINTING, file);
    for (const removed of REMOVED) assert.ok(!text.includes(removed), `${name} names the removed ${removed}`);
    const bad = [...text].findIndex((ch) => ch.charCodeAt(0) > 126 || (ch.charCodeAt(0) < 32 && !'\n\r\t'.includes(ch)));
    assert.equal(bad, -1, `${name} has a character outside plain ASCII at ${bad}`);
    if (!file.endsWith('.md')) continue;
    for (const match of text.matchAll(/\]\(([^)\s#]+)(?:#[^)]*)?\)/g)) {
      if (/^[a-z]+:/i.test(match[1])) continue;
      assert.ok(fs.existsSync(path.resolve(path.dirname(file), match[1])), `${name} links to ${match[1]}, which is missing`);
    }
  }
  assert.deepEqual(fs.readdirSync(path.join(PRINTING, 'references')).sort(),
    ['fasteners-and-threads.md', 'fits-by-material.md', 'glossary.md', 'plastic-part-design.md', 'rhino.md']);
  assert.deepEqual(fs.readdirSync(path.join(PRINTING, 'scripts')).sort(), ['check-stl.py', 'rhino-thread.py']);
});

// The text between the "thread" marker lines of a Python file.
function threadFunction(file) {
  const text = read(file).replace(/\r\n/g, '\n');
  const match = text.match(/^# --- thread: begin ---\n([\s\S]*?)^# --- thread: end ---$/m);
  assert.ok(match, `${path.basename(file)} has no thread function between the marker lines`);
  return match[1];
}

test('the thread line of the plugin follows the thread of the 3d-printing skill, profile and steps', needsSkills, () => {
  const skill = threadFunction(path.join(PRINTING, 'scripts', 'rhino-thread.py'));
  assert.match(skill, /^def iso_thread\(start, end, diameter, pitch, inside=False, clearance=0\.0, tolerance=0\.001\):$/m);
  const plugin = read(path.resolve(TOOL_DIR, '..', '..', 'src', 'ListModeling', 'Core', 'Runtime', 'ThreadBuilder.cs'));
  assert.match(plugin, /scripts\/rhino-thread\.py, iso_thread/, 'ThreadBuilder.cs does not name the script it follows');

  // The ISO profile: depth 5/8 H, the crest flat, the ridge sunk into the core, its flanks.
  for (const [script, port] of [
    [/0\.625 \* 0\.8660254037844386 \* pitch/, /0\.625 \* 0\.8660254037844386/],
    [/crest_half = pitch \/ 16\.0/, /crestHalf = pitch \/ 16;/],
    [/sink = 0\.1 \* pitch/, /sink = 0\.1 \* pitch;/],
    [/root_half = 0\.375 \* pitch \+ sink \* tan30/, /rootHalf = 0\.375 \* pitch \+ sink \* tan30;/],
    [/turns = int\(math\.ceil\(length \/ pitch\)\) \+ 4/, /turns = \(int\)Math\.Ceiling\(length \/ pitch\) \+ 4;/],
    [/z0 = -2\.0 \* pitch/, /z0 = -2 \* pitch;/],
  ]) {
    assert.match(skill, script, `the skill's iso_thread has no ${script}`);
    assert.match(plugin, port, `ThreadBuilder.cs does not follow ${script}`);
  }
  // The steps: sweep along the helix with a roadlike frame, cap, join the core, cut to length.
  for (const step of ['SetRoadlikeUpDirection', 'CapPlanarHoles', 'CreateBooleanUnion', 'CreateBooleanIntersection', 'PlaneToPlane']) {
    assert.ok(skill.includes(step), `the skill's iso_thread does not use ${step}`);
    assert.ok(plugin.includes(step), `ThreadBuilder.cs does not use ${step}`);
  }
});

test('3d-printing: the name and the description of the skill', needsSkills, () => {
  const text = read(path.join(PRINTING, 'SKILL.md'));
  const front = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  assert.ok(front, 'SKILL.md has no front matter');
  assert.match(front[1], /^name: 3d-printing$/m);
  const description = front[1].match(/^description: '((?:[^']|'')*)'$/m);
  assert.ok(description, 'the description is one single-quoted line');
  const value = description[1].replace(/''/g, "'");
  assert.ok(value.length <= 1024, `the description has ${value.length} characters`);
  for (const word of ['Rhino 8', 'List Modeling', 'rhino3d-modeling', 'FDM', 'resin', 'insert', 'thread', 'STL', '3MF', 'resolve']) {
    assert.ok(value.includes(word), `the description does not name ${word}`);
  }
});
