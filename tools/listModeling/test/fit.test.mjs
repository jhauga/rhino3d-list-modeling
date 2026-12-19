// The numbers of prompts/fit.md come from the modeling skill of the repository,
// .claude/skills/rhino3d-modeling/scripts/fit-calc.mjs. These tests fail on any number of
// the two tables of fit.md that differs from the skill's, so the two are changed together.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

import { FIT_TEXT_FILE } from '../src/prompt.mjs';
import { TOOL_DIR } from './helpers.mjs';

const SKILL_FOLDER = path.resolve(TOOL_DIR, '..', '..', '.claude', 'skills', 'rhino3d-modeling');
const SKILL_SCRIPT = path.join(SKILL_FOLDER, 'scripts', 'fit-calc.mjs');
const FIT_FILE = path.join(TOOL_DIR, 'prompts', FIT_TEXT_FILE);

// Read only when it is there, so that a missing skill is one clear failure below.
const skill = fs.existsSync(SKILL_SCRIPT) ? await import(pathToFileURL(SKILL_SCRIPT).href) : null;
const needsSkill = { skip: skill === null ? 'the modeling skill is missing' : false };

// The fits as fit.md names them, by the skill's keys.
const FIT_NAMES = { press: 'press', snug: 'snug', removable: 'removable', sliding: 'sliding', 'in-place': 'printed in place' };

// The rows of the table whose header starts with the given cells, as their cells.
function table(text, ...firstCells) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(`| ${firstCells.join(' | ')} |`));
  assert.notEqual(start, -1, `prompts/${FIT_TEXT_FILE} has no table that starts with ${firstCells.join(', ')}`);
  const rows = [];
  for (const line of lines.slice(start + 2)) {
    if (!line.startsWith('|')) break;
    rows.push(line.split('|').slice(1, -1).map((cell) => cell.trim()));
  }
  return { header: lines[start].split('|').slice(1, -1).map((cell) => cell.trim()), rows };
}

// The numbers in a cell, or 'none'.
function numbersOf(cell) {
  if (cell === 'none') return 'none';
  return (cell.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
}

// A range of the skill, as numbers: one number when both ends are the same.
const range = ([low, high]) => (low === high ? [low] : [low, high]);

// Compares one cell with what the skill says, and names the row and both values when they differ.
function sameCell(row, column, cell, expected) {
  const found = numbersOf(cell);
  assert.deepEqual(
    found,
    expected,
    `prompts/${FIT_TEXT_FILE}, row ${row}, column "${column}": fit.md says ${JSON.stringify(found)}, the skill says ${JSON.stringify(expected)}`,
  );
}

test('the modeling skill is in the repository', () => {
  assert.ok(
    fs.existsSync(SKILL_SCRIPT),
    `The modeling skill was not found: ${SKILL_SCRIPT}\n` +
      'The fit text for the AI takes its numbers from it. Copy the folder .claude/skills/rhino3d-modeling/ ' +
      'from a complete copy of the repository, where git tracks it.',
  );
});

test('the clearance table of fit.md is the skill\'s, fit by fit and process by process', needsSkill, () => {
  const text = fs.readFileSync(FIT_FILE, 'utf8');
  const { header, rows } = table(text, 'Fit', 'FDM, each side', 'Resin, each side');
  assert.deepEqual(
    rows.map(([name]) => name),
    Object.keys(skill.FITS.fdm).map((key) => FIT_NAMES[key]),
    'the fits of fit.md are not the fits of the skill, in its order',
  );
  for (const [name, fdm, resin] of rows) {
    const key = Object.keys(FIT_NAMES).find((entry) => FIT_NAMES[entry] === name);
    sameCell(name, header[1], fdm, range(skill.FITS.fdm[key]));
    sameCell(name, header[2], resin, range(skill.FITS.resin[key]));
  }
});

test('the fastener table of fit.md is the skill\'s, screw by screw, for FDM', needsSkill, () => {
  const text = fs.readFileSync(FIT_FILE, 'utf8');
  const { header, rows } = table(text, 'Thread', 'Clearance hole');
  assert.deepEqual(rows.map(([name]) => name), Object.keys(skill.METRIC), 'the threads of fit.md are not the metric screws of the skill');
  assert.equal(header.length, 6);

  for (const [name, clearance, pilot, nut, counterbore, insert] of rows) {
    const sizes = skill.screwSizes(name, 'fdm');
    sameCell(name, header[1], clearance, [sizes.clearance.printed]);
    sameCell(name, header[2], pilot, sizes.threadFormingPilot ? range(sizes.threadFormingPilot) : 'none');
    sameCell(name, header[3], nut, [sizes.nutTrap.pocketAcrossFlats, sizes.nutTrap.pocketDepth]);
    sameCell(name, header[4], counterbore, [sizes.counterbore.diameter, sizes.counterbore.depth]);
    const ins = sizes.heatSetInsert;
    sameCell(name, header[5], insert, ins ? [ins.modelHole, ins.depth, ins.bossSuggested] : 'none');
  }
});

test('the Threads section of fit.md gives the joint the 3d-printing skill gives', () => {
  const text = fs.readFileSync(FIT_FILE, 'utf8').replace(/\r\n/g, '\n');
  const start = text.indexOf('\n## Threads\n');
  assert.notEqual(start, -1, 'fit.md has no Threads section');
  const end = text.indexOf('\n## ', start + 1);
  const threads = text.slice(start, end === -1 ? undefined : end).replace(/\s+/g, ' ');
  assert.match(threads, /Without a "Made by" line, take the FDM rule and say so\./);
  assert.match(threads, /FDM: a modeled thread only from M5 or #10 up, best from M8 with the coarse pitch\./);
  assert.match(threads, /thread-forming pilot of the table above, or an insert hole or a nut pocket/);
  // The one number the table does not give is named with its source.
  assert.match(threads, /about 0\.8 x the screw's diameter, the figure of the 3d-printing skill for screws made for plastics/);
  assert.match(threads, /Resin: a modeled thread when the description asks for one/);
  assert.match(threads, /A screw already placed in a model gives the place, the axis and the size of its hole\. It stays where it is\./);
});

test('the materials table of fit.md is the table of the 3d-printing skill, row by row', () => {
  const skillFile = path.resolve(SKILL_FOLDER, '..', '3d-printing', 'references', 'fits-by-material.md');
  assert.ok(fs.existsSync(skillFile), `the 3d-printing skill has no fits-by-material.md: ${skillFile}`);
  const ours = table(fs.readFileSync(FIT_FILE, 'utf8'), 'Parts');
  const theirs = table(fs.readFileSync(skillFile, 'utf8'), 'Parts');
  assert.deepEqual(ours.header, theirs.header, 'the columns of the materials table differ');
  assert.deepEqual(ours.rows, theirs.rows, 'a row of the materials table differs between fit.md and fits-by-material.md');
  assert.ok(ours.rows.some(([parts]) => /TPU/.test(parts)), 'the materials table has no TPU row');
});

test('the hexagon divisor of fit.md is the square root of 3', () => {
  const text = fs.readFileSync(FIT_FILE, 'utf8').replace(/\s+/g, ' ');
  const divisors = [...text.matchAll(/divided by (\d+\.\d+)|\/ (\d+\.\d+)/g)].map((match) => Number(match[1] ?? match[2]));
  assert.ok(divisors.length > 0, 'fit.md gives no divisor for a hexagon');
  for (const divisor of divisors) assert.ok(Math.abs(divisor - Math.sqrt(3)) < 1e-7, `${divisor} is not sqrt(3) to 7 places`);
});
