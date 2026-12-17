// Tests of fit-calc.mjs: what it exports, that its M3 sizes are the ones SKILL.md
// states, and that it still prints when it is started.
//
//   node --test .claude/skills/rhino3d-modeling/scripts/fit-calc.test.mjs
//
// Name the file: with Node.js 24, a folder after --test is read as a file and fails.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { FITS, INCH, METRIC, screwSizes } from './fit-calc.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(HERE, 'fit-calc.mjs');
const SKILL = path.join(HERE, '..', 'SKILL.md');

const run = (...args) => execFileSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });

test('the script exports its tables and screwSizes', () => {
  assert.deepEqual(Object.keys(FITS), ['fdm', 'resin']);
  for (const fits of Object.values(FITS)) {
    assert.deepEqual(Object.keys(fits), ['press', 'snug', 'removable', 'sliding', 'in-place']);
    for (const [low, high, suggested] of Object.values(fits)) {
      assert.ok(low <= suggested && suggested <= high, 'a suggested clearance lies outside its range');
    }
  }
  assert.deepEqual(Object.keys(METRIC), ['M2', 'M2.5', 'M3', 'M4', 'M5', 'M6', 'M8']);
  assert.deepEqual(Object.keys(INCH), ['#4-40', '#6-32', '#8-32', '#10-24', '#10-32', '1/4-20']);
  assert.equal(typeof screwSizes, 'function');
});

test('screwSizes returns what screw <name> --json prints, for every screw and both processes', () => {
  for (const name of Object.keys(METRIC)) {
    for (const how of ['fdm', 'resin']) {
      assert.deepEqual(screwSizes(name, how), JSON.parse(run('screw', name, '--process', how, '--json')), `${name} ${how}`);
    }
  }
  for (const name of Object.keys(INCH)) {
    assert.deepEqual(screwSizes(name), JSON.parse(run('screw', name, '--json')), name);
  }
  assert.deepEqual(screwSizes('m3'), screwSizes('M3', 'FDM'));
});

test('screwSizes returns for M3 the numbers of the M3 line of SKILL.md', () => {
  const text = readFileSync(SKILL, 'utf8').replace(/\s+/g, ' ');
  const start = text.indexOf('M3 at a glance');
  assert.notEqual(start, -1, 'SKILL.md has no "M3 at a glance" line');
  const line = text.slice(start, text.indexOf('.', text.indexOf('boss', start)) + 1);

  const m3 = screwSizes('M3');
  const insert = m3.heatSetInsert;
  // The skill rounds a countersink to 0.1 mm, as references/fasteners.md does (7.12 is 7.1).
  const countersink = Math.round(m3.countersink.topDiameter * 10) / 10;
  const expected = [
    `clearance ${m3.clearance.printed}`,
    `tap ${m3.tapDrill}`,
    `thread-forming pilot ${m3.threadFormingPilot[0]} to ${m3.threadFormingPilot[1]}`,
    `nut pocket ${m3.nutTrap.pocketAcrossFlats} across flats (hexagon radius ${m3.nutTrap.hexagonRadius}) x ${m3.nutTrap.pocketDepth} deep`,
    `counterbore ${m3.counterbore.diameter} x ${m3.counterbore.depth}`,
    `countersink ${countersink}`,
    `${insert.name} heat-set insert hole ${insert.modelHole} and ${insert.depth} deep in an ${insert.bossSuggested} mm boss`,
  ];
  for (const part of expected) assert.ok(line.includes(part), `the M3 line of SKILL.md does not say "${part}": ${line}`);
});

test('hex 5.7 gives a radius of 3.291', () => {
  assert.equal(JSON.parse(run('hex', '5.7', '--json')).radius, 3.291);
  assert.match(run('hex', '5.7'), /radius through the corners 3\.291,/);
});

test('the hexagon radius of every metric nut pocket is its across flats / sqrt(3)', () => {
  for (const name of Object.keys(METRIC)) {
    const { pocketAcrossFlats, hexagonRadius } = screwSizes(name).nutTrap;
    assert.ok(Math.abs(hexagonRadius - pocketAcrossFlats / Math.sqrt(3)) <= 0.001, `${name}: ${hexagonRadius}`);
  }
});

test('screwSizes turns down a screw or a process the tables do not hold', () => {
  assert.throws(() => screwSizes('M7'), { name: 'RangeError', message: /unknown screw "M7"/ });
  assert.throws(() => screwSizes('M3', 'sla'), { name: 'RangeError', message: /unknown process "sla"; use fdm or resin/ });
  assert.equal(screwSizes('#6-32', 'sla').units, 'in', 'an inch screw has no process to check');
});

test('importing the script prints nothing; starting it prints', () => {
  const imported = execFileSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(pathToFileURL(SCRIPT).href)});`], {
    encoding: 'utf8',
  });
  assert.equal(imported, '');
  assert.match(run('screw', 'M3'), /^M3 in a FDM printed part \(mm\)\./);
});
