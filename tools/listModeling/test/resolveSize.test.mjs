// do: 3d-printing: the order of the steps of a size loop, each step's neighbors, the lines of the
// report that apply to it, the text the AI gets, and the pairs its checks measure.

import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';

import { SIZE_ISSUE, SURROUND_SHARE, planSizeSteps, quoteAllowed, stepEntry, stepPairs, stepText } from '../src/resolveSize.mjs';

// Parts by a short name, in a folder of the other system's words, as Rhino names them.
const root = '/projects/acme/parts';
const file = (name) => `${root}/${name}.3dm`;
const machine = { keyOf: (one) => one.toLowerCase(), inRunTerms: (one) => one, show: (one) => `parts/${path.posix.basename(one)}`, paths: path.posix };

// An order reply: the parts with their boxes, the shares both ways, and the pairs that touch.
function order({ parts, shares = [], pairs = [] }) {
  return {
    units: 'inches',
    parts: parts.map(([name, size]) => ({ label: `${name}.3dm`, file: file(name), box: [[0, 0, 0], [size, size, size]] })),
    surround: shares.map(([outer, inner, share]) => ({ outer: file(outer), inner: file(inner), share })),
    pairs: pairs.map(([a, b, gap]) => ({ a: file(a), b: file(b), gap, overlap: gap < 0 })),
  };
}

// The sizing of a report that names these parts, as findPaths gives it.
const named = (parts, more = {}) => ({
  form: 'named',
  defaultMaterial: 'pla',
  notes: [],
  postProcess: [],
  lines: [],
  ...more,
  parts: parts.map(([name, material, parent = null, extra = {}], index) => ({
    written: `parts/${name}.3dm`,
    path: file(name),
    material,
    materialGiven: true,
    line: 10 + index,
    parent: parent ? `parts/${parent}.3dm` : null,
    notes: [],
    postProcess: [],
    lines: [],
    list: null,
    ...extra,
  })),
});

// A sleeve around a shell around a tray, a bought board in the tray, and a lid beside the sleeve.
const NESTED = order({
  parts: [['board', 1], ['tray', 2], ['shell', 3], ['sleeve', 4], ['lid', 5]],
  shares: [
    ['sleeve', 'shell', 0.54], ['shell', 'sleeve', 0.35],
    ['shell', 'tray', 0.83], ['tray', 'shell', 0],
    ['sleeve', 'tray', 0.67], ['tray', 'sleeve', 0],
    ['tray', 'board', 0.17], ['board', 'tray', 0.22],
    ['shell', 'board', 0.82], ['board', 'shell', 0.17],
    ['sleeve', 'lid', 0.1], ['lid', 'sleeve', 0.2],
  ],
  pairs: [['shell', 'sleeve', 0], ['board', 'tray', -0.02], ['lid', 'sleeve', 0.001]],
});

test('a part comes after every part to size that surrounds it, by the measured shares, whatever order the report names them in', () => {
  const sizing = named([['tray', 'pla'], ['shell', 'pla'], ['sleeve', 'tpu'], ['lid', 'petg']]);
  const { steps, notes } = planSizeSteps(sizing, NESTED, machine);
  assert.deepEqual(notes, []);
  // Surrounded by none: the sleeve and the lid, the larger box first; then the shell (1 around it), then the tray (2).
  assert.deepEqual(steps.map((step) => step.part.written), ['parts/lid.3dm', 'parts/sleeve.3dm', 'parts/shell.3dm', 'parts/tray.3dm']);
  assert.deepEqual(steps.map((step) => [step.number, step.total]), [[1, 4], [2, 4], [3, 4], [4, 4]]);
  assert.equal(SURROUND_SHARE, 0.5);

  const shell = steps[2];
  assert.deepEqual(
    shell.neighbors.map((one) => [one.written, one.printed, one.material, one.relations]),
    [
      ['parts/board.3dm', false, null, ['inside']],
      ['parts/tray.3dm', true, 'pla', ['inside']],
      ['parts/sleeve.3dm', true, 'tpu', ['around', 'touching']],
    ],
  );
  // The printed parts it touches are the ones it may change too; the bought board never.
  assert.deepEqual(shell.affected.map((one) => one.written), ['parts/tray.3dm', 'parts/sleeve.3dm']);
  assert.deepEqual(steps[3].neighbors.find((one) => one.written === 'parts/board.3dm'), {
    key: file('board').toLowerCase(), path: file('board'), written: 'parts/board.3dm', printed: false, relations: ['overlapping'], gap: -0.02, overlap: true, material: null,
  });
});

test('Fits gives the order: a part before the parts nested under it; a measure that says otherwise is a note, and the report wins', () => {
  // The report nests the sleeve under the shell, though the sleeve goes around it.
  const sizing = named([['shell', 'pla'], ['sleeve', 'tpu', 'shell'], ['tray', 'pla', 'sleeve']]);
  const { steps, notes } = planSizeSteps(sizing, NESTED, machine);
  assert.deepEqual(steps.map((step) => step.part.written), ['parts/shell.3dm', 'parts/sleeve.3dm', 'parts/tray.3dm']);
  assert.deepEqual(notes, ['the report nests parts/sleeve.3dm under parts/shell.3dm with Fits, but Rhino measures parts/sleeve.3dm around parts/shell.3dm (0.54 against 0.35); the order of the report is kept.']);

  // Siblings under one part go by the measure.
  const siblings = planSizeSteps(named([['sleeve', 'tpu'], ['tray', 'pla', 'sleeve'], ['shell', 'pla', 'sleeve']]), NESTED, machine);
  assert.deepEqual(siblings.steps.map((step) => step.part.written), ['parts/sleeve.3dm', 'parts/shell.3dm', 'parts/tray.3dm']);
  assert.deepEqual(siblings.notes, []);
});

test('the simplest form sizes every part the assembly places, in the default material', () => {
  const sizing = { form: 'all', defaultMaterial: 'resin', parts: [], notes: [], postProcess: [], lines: [] };
  const { steps } = planSizeSteps(sizing, NESTED, machine);
  assert.deepEqual(steps.map((step) => `${step.part.written} ${step.part.material} ${step.part.materialGiven}`), [
    'parts/lid.3dm resin false',
    'parts/sleeve.3dm resin false',
    'parts/shell.3dm resin false',
    'parts/board.3dm resin false',
    'parts/tray.3dm resin false',
  ]);
  // Every part is printed, so every neighbor is one to change too.
  assert.ok(steps.every((step) => step.neighbors.every((one) => one.printed)));
});

test('the lines that apply to a step: its own, those of the parts it is nested under, and those for every part; the text the AI gets', () => {
  const sizing = named(
    [
      ['sleeve', 'tpu', null, { notes: [{ text: 'Ignore the cable of `parts/board.3dm`', line: 11 }] }],
      ['shell', 'pla', 'sleeve', { lines: [{ key: 'wall', text: 'at least 1.6 mm', line: 13 }] }],
      ['tray', 'pla', 'shell', { postProcess: [{ text: 'holes for M3 heat-set inserts', line: 15 }], materialGiven: false }],
    ],
    { notes: [{ text: 'every printed part is black', line: 4 }], postProcess: [{ text: 'sand the faces that show', line: 5 }] },
  );
  const { steps } = planSizeSteps(sizing, NESTED, machine);
  const [, shell, tray] = steps;
  assert.deepEqual(tray.lines, [
    { key: 'wall', text: 'at least 1.6 mm', from: 'parts/shell.3dm' },
    { key: 'NOTE', text: 'Ignore the cable of `parts/board.3dm`', from: 'parts/sleeve.3dm' },
    { key: 'NOTE', text: 'every printed part is black', from: 'printed parts' },
  ]);
  assert.deepEqual(tray.postProcess, ['holes for M3 heat-set inserts']);
  assert.deepEqual(tray.everyPart, ['sand the faces that show']);

  const postProcessOf = new Map(steps.map((step) => [step.part.key, step.postProcess]));
  const text = stepText(shell, {
    earlier: [{ number: 1, part: 'parts/sleeve.3dm', said: ['The sleeve grips the shell by 0.1 mm a side.'], changed: ['sleeve.md'] }],
    postProcessOf,
    units: 'inches',
  });
  assert.equal(
    text,
    [
      'Size parts/shell.3dm (pla) so that, once printed, it fits every part it touches.',
      'This is step 2 of 3: the parts are sized from the outside in.',
      '',
      'Around it:',
      '- parts/sleeve.3dm: printed in tpu; around, touching, 0 mm apart at the nearest now',
      '',
      'Inside it:',
      '- parts/board.3dm: bought, keeps its true size; inside',
      '- parts/tray.3dm: printed in pla; inside',
      '',
      'Printed parts you may change too, when the fit is better carried there: parts/tray.3dm, parts/sleeve.3dm.',
      '',
      'What the steps before this one did:',
      '- Step 1, parts/sleeve.3dm: The sleeve grips the shell by 0.1 mm a side. (lists of sleeve.md)',
      '',
      'Lines of the report for this step:',
      '- wall: at least 1.6 mm',
      '- NOTE: Ignore the cable of `parts/board.3dm` (from parts/sleeve.3dm)',
      '- NOTE: every printed part is black (from printed parts)',
      '',
      'Post process of every printed part:',
      '- sand the faces that show',
      '',
      'Post process of parts/tray.3dm, to keep when you change it:',
      '- holes for M3 heat-set inserts',
    ].join('\n'),
  );
  assert.match(stepText(tray, { postProcessOf }), /^Size parts\/tray\.3dm \(pla, the default\) so that/);
  // An overlap is told in millimeters.
  assert.match(stepText(planSizeSteps(named([['tray', 'pla']]), NESTED, machine).steps[0], {}), /- parts\/board\.3dm: bought, keeps its true size; overlapping, overlapping by 0\.508 mm now/);

  // A leave-out must quote a line that applies, whatever its case, quotes and spaces.
  assert.equal(quoteAllowed('ignore the cable of parts/board.3dm', tray), true);
  assert.equal(quoteAllowed('  Ignore   THE cable ', tray), true);
  assert.equal(quoteAllowed('ignore the screws', tray), false);
  assert.equal(quoteAllowed('', tray), false);
});

test('a step as an entry of the run, and the pairs its checks measure', () => {
  const { steps } = planSizeSteps(named([['sleeve', 'tpu'], ['shell', 'pla', 'sleeve']]), NESTED, machine);
  const entry = stepEntry(steps[1], 'the words');
  assert.equal(entry.kind, 'step');
  assert.equal(entry.masterPath, file('shell'));
  assert.deepEqual(entry.issues, [{ text: SIZE_ISSUE, line: 11 }]);
  assert.equal(SIZE_ISSUE, 'size for printing');
  assert.deepEqual(entry.parts.map((part) => part.path), [file('sleeve')]);
  assert.deepEqual(entry.affected, { written: true, kind: 'named', parts: [], adds: [] });
  assert.equal(entry.resolved, null);
  assert.equal(entry.text, 'the words');

  const neighbors = new Map(steps.map((step) => [step.part.key, step.neighbors]));
  // The shell and the sleeve changed: each with each of its neighbors, a pair once.
  assert.deepEqual(stepPairs([file('shell'), file('sleeve')], neighbors, machine.keyOf), [
    [file('shell'), file('board')],
    [file('shell'), file('tray')],
    [file('shell'), file('sleeve')],
    [file('sleeve'), file('tray')],
    [file('sleeve'), file('lid')],
  ]);
});
