// The answer of a resolve run and the checks of its lists, and where the lists go.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { FIT_KINDS, FIT_TOLERANCE_MM, judgeBuild, judgeCompare, judgePlace, readFit, readResolveAnswer } from '../src/resolveAnswer.mjs';
import { frozenCopyPath, listFileName, listsWritten, outputFolder } from '../src/resolveLists.mjs';
import { tempDir } from './helpers.mjs';

const MOUNT = '/job/parts/mount.3dm';
const HOUSING = '/job/parts/housing.3dm';
const ASSEMBLY = '/job/assembly.3dm';
const byName = { 'parts/mount.3dm': MOUNT, 'mount.3dm': MOUNT, 'parts/housing.3dm': HOUSING, 'housing.3dm': HOUSING, 'assembly.3dm': ASSEMBLY };
const allowed = {
  listFor: (written) => (written === 'parts/mount.3dm' || written === 'mount.3dm' ? MOUNT : written === 'assembly.3dm' ? ASSEMBLY : null),
  partFor: (written) => byName[written] ?? null,
  show: (file) => path.posix.basename(file),
};

const LIST = '# Document\n\n- units: mm\n\n# Element: Boolean\n\n## Plate\n\n- width: 10\n- height: 10\n- depth: 2\n';

// ---- reading the answer -----------------------------------------------------------------------

test('an answer is read tag by tag: said, the lists by part, fits, hand steps', () => {
  const read = readResolveAnswer(
    [
      'Here is what I did.',
      '<said>',
      '- Grew the "Mount Housing::shells::front-shell" walls by 0.4 mm a side.',
      '</said>',
      '<list part="parts/mount.3dm">',
      '```markdown',
      LIST.trimEnd(),
      '```',
      '</list>',
      '<fits>',
      '- housing.3dm in mount.3dm: slide, 0.2 mm a side, carried by mount.3dm',
      '- cover.3dm over mount.3dm: loose, 1 mm a side',
      '</fits>',
      '<hand_steps>',
      '1. Print the mount again.',
      '</hand_steps>',
    ].join('\n'),
    { ...allowed, partFor: (written) => (written === 'cover.3dm' ? '/job/cover.3dm' : byName[written] ?? null) },
  );
  assert.deepEqual(read.problems, []);
  assert.equal(read.cannot, null);
  assert.deepEqual(read.said, ['Grew the "Mount Housing::shells::front-shell" walls by 0.4 mm a side.']);
  assert.deepEqual(read.lists, [{ part: MOUNT, written: 'parts/mount.3dm', text: LIST }]);
  assert.deepEqual(read.fits.map((fit) => [fit.a, fit.b, fit.kind, fit.amountMm, fit.carrier]), [
    [HOUSING, MOUNT, 'slide', 0.2, MOUNT],
    ['/job/cover.3dm', MOUNT, 'loose', 1, null],
  ]);
  assert.deepEqual(read.handSteps, ['Print the mount again.']);
});

test('cannot wins over everything else, and gives its reason', () => {
  const read = readResolveAnswer('<said>\n- looked\n</said>\n<cannot>The part named is not in the folder.</cannot>\n<list part="nope.3dm">x</list>', allowed);
  assert.equal(read.cannot, 'The part named is not in the folder.');
  assert.deepEqual(read.problems, []);
  assert.deepEqual(read.lists, []);
});

test('the form of an answer: no tag, an unknown tag, a list for another part, two of one, not ASCII, an open tag', () => {
  assert.deepEqual(readResolveAnswer('I would change the walls.', allowed).problems, [
    'The answer holds none of the tags of the guide: write <said>, one <list part="..."> for each part you change, <fits> and <hand_steps>, or <cannot>.',
  ]);
  const wrong = readResolveAnswer(
    [
      '<notes>x</notes>',
      `<list part="parts/housing.3dm">${LIST}</list>`,
      `<list part="mount.3dm">${LIST}</list>`,
      `<list part="parts/mount.3dm">${LIST}</list>`,
      `<list part="assembly.3dm">- position: 0, 0\n- width: 10 \u2014 wide\n</list>`,
      '<list>x</list>',
      '<said>',
      '- the walls',
    ].join('\n'),
    allowed,
  );
  assert.deepEqual(wrong.problems, [
    'The answer holds a tag the guide does not name: <notes>. Use <said>, <list part="...">, <fits>, <hand_steps> or <cannot>.',
    'The answer opens <said> and never closes it with </said>.',
    'The answer holds a list for parts/housing.3dm, which this entry may not write. The lists you may write are named in the entry section.',
    'The answer holds two lists for mount.3dm. Give one whole list for each part.',
    'The list of assembly.3dm holds a character outside plain ASCII, U+2014, on its line 2. Lists are plain ASCII: hyphens, x and "in" or "mm".',
    'A <list> has no part="...": name the part it builds, as the parts section gives it.',
  ]);
  assert.deepEqual(wrong.lists.map((list) => list.part), [MOUNT, ASSEMBLY]);
});

test('a fit line is read in mm or in, per side, with or without its carrier, and a wrong one says how to write it', () => {
  const fit = readFit('housing.3dm in mount.3dm: snug, .005 in each side, carried by mount.3dm.', allowed.partFor);
  assert.equal(fit.kind, 'snug');
  assert.ok(Math.abs(fit.amountMm - 0.127) < 1e-9);
  assert.equal(readFit('housing.3dm in mount.3dm: grip, 0.1', allowed.partFor).amountMm, 0.1);
  assert.match(readFit('housing.3dm fits mount.3dm', allowed.partFor).problem, /^The fit "housing.3dm fits mount.3dm" cannot be read\. Write it in the form "<part> in <part>: <kind>, <amount> mm a side, carried by <part>", with no other words, such as /);
  // A remark in parentheses is left out; the line keeps its words for the record.
  const remarked = readFit('housing.3dm in mount.3dm: slide, 0.008 in (0.2 mm) a side, carried by mount.3dm', allowed.partFor);
  assert.ok(Math.abs(remarked.amountMm - 0.2032) < 1e-9, JSON.stringify(remarked));
  assert.equal(remarked.line, 'housing.3dm in mount.3dm: slide, 0.008 in (0.2 mm) a side, carried by mount.3dm');
  const after = readFit('housing.3dm (its screws) in mount.3dm: grip, 0.1 mm a side (smaller inside than the mount), carried by mount.3dm', allowed.partFor);
  assert.equal(after.kind, 'grip');
  assert.equal(after.amountMm, 0.1);
  assert.equal(readFit('housing.3dm in mount.3dm: tight, 0.1 mm', allowed.partFor).problem, `The fit "housing.3dm in mount.3dm: tight, 0.1 mm" names the kind "tight"; write ${FIT_KINDS.join(', ')}.`);
  assert.equal(readFit('lid.3dm on mount.3dm: slide, 0.2 mm', allowed.partFor).problem, 'The fit "lid.3dm on mount.3dm: slide, 0.2 mm" names lid.3dm, which is no part of the assembly or of this entry, or the name of more than one: write the part by its path from the folder of the report, as the parts section does.');
});

// ---- the checks ------------------------------------------------------------------------------------

test('a build with errors, or one that builds nothing, is a problem', () => {
  assert.deepEqual(judgeBuild({ errors: [], objects: [{}] }, 'mount.3dm'), []);
  assert.deepEqual(judgeBuild({ errors: ["Part 'Plate' (line 9): could not build a closed solid."], objects: [] }, 'mount.3dm'), [
    "The list of mount.3dm does not build cleanly in Rhino: Part 'Plate' (line 9): could not build a closed solid.",
  ]);
  assert.deepEqual(judgeBuild({ errors: [], objects: [] }, 'mount.3dm'), ['The list of mount.3dm builds nothing in Rhino.']);

  // A part built many times over reports its error once for each build: it is said once.
  const pads = "Part 'Bottom Pads' (line 71): could not build a closed solid.";
  const plate = "Part 'Plate' (line 9): could not build a closed solid.";
  assert.deepEqual(judgeBuild({ errors: [pads, ...Array(47).fill(pads), plate], objects: [{}] }, 'board.3dm'), [
    `The list of board.3dm does not build cleanly in Rhino: ${pads} (48 times)`,
    `The list of board.3dm does not build cleanly in Rhino: ${plate}`,
  ]);
});

test('a comparison: what <said> names may change; anything else different, missing or extra is a problem with its numbers', () => {
  const compared = {
    units: 'inches',
    limits: { extents: 0.002, volume: 0.01, surface: 0.003937 },
    objects: [
      { status: 'same', part: { layer: 'Mount::Slide', name: 'Slide' } },
      { status: 'different', part: { layer: 'Mount::shells::front-shell', name: 'Front Shell' }, extents: 0.0157, volumeChange: 0.031, surface: 0.0157 },
      { status: 'different', part: { layer: 'Mount::shells::back-shell', name: '' }, extents: 0.25, volumeChange: -0.088, surface: 0.4 },
      { status: 'not built', part: { layer: 'Screws', name: '2-56 screw', box: [[0, 0, 0], [0.1, 0.1, 0.25]] } },
      { status: 'extra', count: 4, built: { layer: 'Mount::Bosses', name: '', box: [[-1, -1, 0], [1, 1, 0.3]] } },
    ],
  };
  const judged = judgeCompare(compared, ['Grew the front shell walls (Front Shell) by 0.4 mm a side.'], 'mount.3dm');
  assert.deepEqual(judged.changed, ['"Mount::shells::front-shell" "Front Shell"']);
  assert.deepEqual(judged.problems, [
    'In the list of mount.3dm, "Mount::shells::back-shell" comes out different from the part, and <said> does not name it as changed: extents 0.25 (limit 0.002), volume -8.8% (limit 1%), surface 0.4 (limit 0.00394), in inches.',
    'The part mount.3dm has "Screws" "2-56 screw" (box 0, 0, 0 to 0.1, 0.1, 0.25), and the list does not build it. Build it, or import its frozen copy, and name it in <said>.',
    'The list of mount.3dm builds 4 objects "Mount::Bosses" (box -1, -1, 0 to 1, 1, 0.3), which the part does not have, and <said> does not name it.',
  ]);
  // Naming the layer's last level is naming the object.
  assert.equal(judgeCompare(compared, ['took the back-shell tab off', 'grew the Front Shell', 'added Bosses', 'redrew the 2-56 screw'], 'mount.3dm').problems.length, 0);
});

test('placing: a new or deeper overlap is a problem unless a grip or press fit declares it, and each fit is measured', () => {
  const fits = [
    { line: 'housing.3dm in mount.3dm: slide, 0.2 mm a side', a: HOUSING, b: MOUNT, kind: 'slide', amountMm: 0.2, carrier: MOUNT },
    { line: 'cover.3dm over mount.3dm: grip, 0.1 mm a side', a: '/job/cover.3dm', b: MOUNT, kind: 'grip', amountMm: 0.1, carrier: '/job/cover.3dm' },
  ];
  const before = { units: 'inches', tolerance: 0.001, overlaps: [{ a: 'housing.3dm', b: 'esp32.3dm', gap: -0.0372, overlap: true }] };
  const after = {
    units: 'inches',
    tolerance: 0.001,
    overlaps: [
      { a: 'housing.3dm', b: 'esp32.3dm', gap: -0.0372, overlap: true, at: [1, 0, 1] },
      { a: 'housing.3dm', b: 'lcd.3dm', gap: -0.01, overlap: true, at: [0, -0.3, 2] },
      { a: 'cover.3dm', b: 'mount.3dm', gap: -0.0039, overlap: true, at: [-2.6, -0.7, 2.9] },
    ],
    fits: [
      { line: fits[0].line, gap: 0.2 / 25.4 + 0.0005, at: [-2.28, -0.617, 2.88] },
      { line: fits[1].line, gap: -0.1 / 25.4, at: [-2.6, -0.7, 2.9] },
    ],
  };
  const judged = judgePlace(after, before, fits, (file) => path.posix.basename(file));
  assert.deepEqual(judged.problems, [
    'housing.3dm and lcd.3dm overlap by 0.254 mm at (0, -0.3, 2), and did not before this change. Make room, or declare a grip or press fit in <fits> when the overlap is meant.',
  ]);
  assert.deepEqual(judged.measured.map((fit) => [fit.kind, Math.round(fit.gapMm * 1000) / 1000, fit.met]), [['slide', 0.213, true], ['grip', -0.1, true]]);
  // Of the three overlaps, one was there before and one is a declared grip; the record says so.
  assert.deepEqual([judged.wereThere, judged.declared], [1, 1]);

  // An overlap that was there before is measured by points up to the margin apart: deeper by
  // less than the tolerance and half the margin is the same overlap; deeper by more is a problem.
  const margin = 1 / 25.4;
  const known = (gap) => judgePlace({ units: 'inches', tolerance: 0.001, margin, overlaps: [{ a: 'mount.3dm', b: 'batteryHolder.3dm', gap, overlap: true, at: [-2, 0.9, 3.4] }] }, { overlaps: [{ a: 'batteryHolder.3dm', b: 'mount.3dm', gap: -0.006 }] }, [], (file) => file).problems;
  assert.deepEqual(known(-0.0176), []);
  assert.deepEqual(known(-0.006 - 0.001 - margin / 2 + 0.0001), []);
  assert.match(known(-0.05)[0], /^mount\.3dm and batteryHolder\.3dm overlap by 1\.27 mm at \(-2, 0\.9, 3\.4\), deeper than the 0\.152 mm before this change\./);

  // A clearance that overlaps, a fit off by more than the tolerance, and one that was not measured.
  const off = judgePlace(
    { ...after, overlaps: [], fits: [{ line: fits[0].line, gap: -0.002, at: [0, 0, 0] }, { line: fits[1].line, gap: null }] },
    before,
    fits,
    (file) => path.posix.basename(file),
  );
  assert.deepEqual(off.problems, [
    'The fit "housing.3dm in mount.3dm: slide, 0.2 mm a side" measures an overlap of 0.051 mm at its narrowest (at 0, 0, 0); it declares a gap of 0.2 mm, within 0.05 mm.',
    'The fit "cover.3dm over mount.3dm: grip, 0.1 mm a side" could not be measured: cover.3dm and mount.3dm are not near each other where the assembly places them.',
  ]);
  assert.equal(FIT_TOLERANCE_MM, 0.05);
});

// ---- where the lists go -----------------------------------------------------------------------------

test('a list is named after its part, takes -1, -2 when the name is taken, and keeps its name for the run', (t) => {
  const folder = tempDir(t);
  fs.writeFileSync(path.join(folder, 'mount.md'), 'taken');
  fs.writeFileSync(path.join(folder, 'mount-1.md'), 'taken too');
  const names = new Map();
  const machine = { folder, names, fs };
  assert.equal(listFileName(path.join(folder, 'parts', 'mount.3dm'), machine), 'mount-2.md');
  assert.equal(listFileName(path.join(folder, 'parts', 'housing.3dm'), machine), 'housing.md');
  assert.equal(listFileName(path.join(folder, 'assembly.3dm'), machine), 'assembly.md');
  // The same part again in this run, and another part of the same name in another folder.
  assert.equal(listFileName(path.join(folder, 'parts', 'mount.3dm'), machine), 'mount-2.md');
  assert.equal(listFileName(path.join(folder, 'old', 'mount.3dm'), machine), 'mount-3.md');

  assert.equal(outputFolder({ path: null }, '/work'), '/work');
  assert.equal(outputFolder({ path: '/job/lists' }, '/work'), '/job/lists');
  assert.deepEqual(frozenCopyPath('/job/parts/housing.3dm', { name: 'Front Shell', layer: 'Housing::front-shell' }, path.posix), {
    relative: 'housing-kept/front-shell.3dm',
    folder: 'housing-kept',
    file: 'front-shell.3dm',
  });
  assert.equal(frozenCopyPath('/job/parts/housing.3dm', { name: '', layer: 'Screw Maker - Housing::2-56 Panhead' }, path.posix).relative, 'housing-kept/2-56-panhead.3dm');

  // Two screws named alike, and two objects with no name on one layer, each get a file of their own.
  const taken = new Set();
  const screw = { name: 'Panhead Screw', layer: 'Housing::Screws' };
  assert.equal(frozenCopyPath('/job/parts/housing.3dm', screw, path.posix, taken).relative, 'housing-kept/panhead-screw.3dm');
  assert.equal(frozenCopyPath('/job/parts/housing.3dm', screw, path.posix, taken).relative, 'housing-kept/panhead-screw-2.3dm');
  assert.equal(frozenCopyPath('/job/parts/housing.3dm', { name: 'PANHEAD screw', layer: '' }, path.posix, taken).relative, 'housing-kept/panhead-screw-3.3dm');
  assert.equal(frozenCopyPath('/job/parts/housing.3dm', { name: '', layer: 'Default' }, path.posix, taken).relative, 'housing-kept/default.3dm');
  assert.equal(frozenCopyPath('/job/parts/housing.3dm', { name: '', layer: 'Default' }, path.posix, taken).relative, 'housing-kept/default-2.3dm');
});

test('a frozen copy takes the first name that fits: no file there, or a file that is still the same as its object', () => {
  const screw = { name: 'Panhead Screw', layer: 'Housing::Screws' };
  // strain-relief.3dm is there and the same: it is used. panhead-screw.3dm is there and differs: the copy takes -2.
  const there = new Map([
    ['housing-kept/panhead-screw.3dm', false],
    ['housing-kept/panhead-screw-2.3dm', false],
    ['housing-kept/strain-relief.3dm', true],
  ]);
  const fits = (relative) => there.get(relative) ?? true;
  const taken = new Set();
  assert.equal(frozenCopyPath('/job/parts/housing.3dm', screw, path.posix, taken, fits).relative, 'housing-kept/panhead-screw-3.3dm');
  assert.equal(frozenCopyPath('/job/parts/housing.3dm', { name: 'Strain Relief', layer: 'Housing' }, path.posix, taken, fits).relative, 'housing-kept/strain-relief.3dm');
  // A second object of the same name is not given the name of the first.
  assert.equal(frozenCopyPath('/job/parts/housing.3dm', screw, path.posix, taken, fits).relative, 'housing-kept/panhead-screw-4.3dm');
});

test('without an output line the lists go to the folder of path, or to the folder of the call when the report has no path line', () => {
  assert.equal(outputFolder({ path: null }, '/work', { folder: '/projects/acme', line: 3 }), '/projects/acme');
  assert.equal(outputFolder({ path: null }, '/work', { folder: '/projects/acme', line: 0 }), '/work');
  assert.equal(outputFolder({ path: '/projects/acme/lists' }, '/work', { folder: '/projects/acme', line: 3 }), '/projects/acme/lists');
  assert.equal(outputFolder({ path: null }, 'C:\\Work', { folder: 'C:\\Projects\\Acme', line: 2 }), 'C:\\Projects\\Acme');
});

test('a list file the output line names is used, replaced only when this tool wrote it, and else the list takes the next free -1 name', (t) => {
  const folder = tempDir(t);
  const lists = path.join(folder, 'lists');
  fs.mkdirSync(lists);
  fs.writeFileSync(path.join(folder, 'panel-start.md'), 'a list a person wrote');
  fs.writeFileSync(path.join(folder, 'panel-start-1.md'), 'another one');
  fs.writeFileSync(path.join(lists, 'lid.md'), 'written by an earlier run');
  const part = (name) => path.join(folder, 'parts', `${name}.3dm`);
  const named = [
    { path: part('panel'), listPath: path.join(folder, 'panel-start.md') },
    { path: part('lid'), listPath: path.join(lists, 'lid.md') },
    { path: part('knob'), listPath: path.join(lists, 'sub', 'knob grip.md') },
    { path: null, listPath: path.join(lists, 'gone.md') },
  ];
  const written = new Set([path.join(lists, 'lid.md').toLowerCase()]);
  const machine = { folder: lists, names: new Map(), fs, named, written };

  // A name is a path from the output folder, with forward slashes.
  assert.equal(listFileName(part('panel'), machine), '../panel-start-2.md');
  assert.equal(listFileName(part('lid'), machine), 'lid.md');
  assert.equal(listFileName(part('knob'), machine), 'sub/knob grip.md');
  assert.equal(listFileName(part('base'), machine), 'base.md');
  // A part keeps its name for the run.
  assert.equal(listFileName(part('panel'), machine), '../panel-start-2.md');

  // Without the record that says so, the list file of the lid is a person's and keeps its name.
  assert.equal(listFileName(part('lid'), { ...machine, names: new Map(), written: new Set() }), 'lid-1.md');

  // On the other system's rules, from a folder that is not there.
  const posix = listFileName('/projects/acme/parts/tray.3dm', {
    folder: '/projects/acme/lists',
    names: new Map(),
    fs: { existsSync: () => false },
    paths: path.posix,
    named: [{ path: '/projects/acme/parts/tray.3dm', listPath: '/projects/acme/tray-list.md' }],
  });
  assert.equal(posix, '../tray-list.md');
});

test('the list files earlier runs wrote are read from their records, in the folder each record says the lists went to', () => {
  const record = (goes, lists) => ({ text: `# Resolution\n\n- lists go to: ${goes}\n`, read: { entries: [{ lists }] } });
  const records = [
    record('lists', ['mount.md (written), 12 lines, for parts/mount.3dm; a copy is entry-1.mount.md', 'not written: the last try still failed its checks']),
    record('the folder of path', ['../elsewhere/lid.md (written), 3 lines, for parts/lid.3dm; a copy is entry-2.lid.md']),
    record('the folder of the report', ['base.md (written), 3 lines, for parts/base.3dm; a copy is entry-1.base.md']),
    { text: '# Resolution\n', read: { entries: [{ lists: ['old.md (written)'] }] } },
  ];
  assert.deepEqual([...listsWritten(records, { base: '/projects/acme', paths: path.posix })], [
    '/projects/acme/lists/mount.md',
    '/projects/elsewhere/lid.md',
    '/projects/acme/base.md',
  ]);
});
