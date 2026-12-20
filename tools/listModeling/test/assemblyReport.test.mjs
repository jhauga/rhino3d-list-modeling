// An assembly report: how its text is read, where its files are looked for, what a run may
// write, and the text of a new one.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import {
  MATERIALS,
  REPORT_FILE_NAME,
  checkWrites,
  findPaths,
  isInside,
  linesThatReadBackDifferently,
  linkedFile,
  parseReport,
  problemLines,
  reportFileText,
} from '../src/assemblyReport.mjs';
import { ToolError } from '../src/errors.mjs';
import { loadRhino3dm, readAssemblyLinks } from '../src/prepare/model3dm.mjs';
import { TOOL_DIR, makeAssembly, tempDir, writeSample } from './helpers.mjs';

// A report of six entries under two sections, with every kind of affected parts.
const SIX_ENTRIES = [
  '# Assembly Report',
  '',
  '- assembly: assembly.3dm',
  '',
  '## Mount',
  '',
  '- master: 3d-components/mount.3dm',
  '  - issue: outside walls length',
  '    - x-size: +0.015 each side',
  '    - z-size: +0.015 from arc',
  '  - affected parts:',
  '    - housing.3dm',
  '      - do: Extend corresponding walls, but do not modify inner parts that house electronic part circuit assemblies',
  '',
  '- master: 3d-components/mount.3dm',
  '  - issue: Method of mounting to wall surface has changed to use double sided VHB tape, and top most extrusion with hole no longer needed',
  '    - do: Remove top-most element with hole where surface is kept with flush fillet after removal',
  '  - affected parts:',
  '    - none',
  '',
  '## Housing',
  '',
  '- master: 3d-components/housing.3dm',
  '  - issue: hole threading',
  '    - do: make threaded holes for the screws that join the shells, as the 3d-printing skill gives them for this screw size',
  '  - affected parts:',
  '    - unknown (maybe none)',
  '',
  '- master: 3d-components/housing.3dm',
  '  - issue: Fastening current threaded `front` and `back` parts',
  '    - do: Add bottom corner rectangular element to `front` and `back` so that similar/duplicate thread holes match and can be used to join part',
  '',
  '- master: 3d-components/housing.3dm',
  '  - issue: deprecate use of button and use mini micro slide switch instead',
  '    - do: replace button component with mini micro slide switch component handling negative space to fit new component',
  '  - affected parts:',
  '    - add: new small circuit board',
  '    - circuitBoard.3dm',
  '      - do wire surface facing mini switch with mock wires',
  '',
  '- master: 3d-components/housing.3dm',
  '  - issue: circuit with esp32 and buck boost converter too close to lcd',
  '    - do: extend mount holes of circuit so as to give more gap for lcd',
  '  - affected parts:',
  '    - unknown',
  '',
].join('\n');

// A report with one setting line and the entries given, each as an array of lines.
const report = (...entries) => ['# Assembly Report', '', '- assembly: assembly.3dm', '', ...entries.flat()].join('\n');

// ---- reading the text --------------------------------------------------------------------------

test('the report of six entries reads as six entries, each with its section, master and affected parts', () => {
  const read = parseReport(SIX_ENTRIES);

  assert.equal(read.title, 'Assembly Report');
  assert.deepEqual(read.settings, { assembly: { value: 'assembly.3dm', line: 3 } });
  assert.deepEqual(read.notes, []);
  assert.deepEqual(read.problems, []);
  assert.deepEqual(read.context, []);
  assert.equal(read.entries.length, 6);

  const facts = read.entries.map((entry) => ({
    number: entry.number,
    section: entry.section,
    master: entry.master.written,
    kind: entry.affected.kind,
    written: entry.affected.written,
    parts: entry.affected.parts.map((part) => part.written),
    adds: entry.affected.adds.map((add) => add.words),
    dos: entry.dos.map((line) => line.under),
    resolved: entry.resolved,
  }));
  assert.deepEqual(facts, [
    { number: 1, section: 'Mount', master: '3d-components/mount.3dm', kind: 'named', written: true, parts: ['housing.3dm'], adds: [], dos: ['part'], resolved: null },
    { number: 2, section: 'Mount', master: '3d-components/mount.3dm', kind: 'none', written: true, parts: [], adds: [], dos: ['issue'], resolved: null },
    { number: 3, section: 'Housing', master: '3d-components/housing.3dm', kind: 'unknown', written: true, parts: [], adds: [], dos: ['issue'], resolved: null },
    { number: 4, section: 'Housing', master: '3d-components/housing.3dm', kind: 'none', written: false, parts: [], adds: [], dos: ['issue'], resolved: null },
    { number: 5, section: 'Housing', master: '3d-components/housing.3dm', kind: 'named', written: true, parts: ['circuitBoard.3dm'], adds: ['new small circuit board'], dos: ['issue'], resolved: null },
    { number: 6, section: 'Housing', master: '3d-components/housing.3dm', kind: 'unknown', written: true, parts: [], adds: [], dos: ['issue'], resolved: null },
  ]);

  const [first, , , , fifth] = read.entries;
  assert.deepEqual(first.issues, [{ text: 'outside walls length', line: 8 }]);
  assert.deepEqual(first.dos, [
    { text: 'Extend corresponding walls, but do not modify inner parts that house electronic part circuit assemblies', line: 13, under: 'part', part: 'housing.3dm' },
  ]);
  assert.deepEqual([first.line, first.endLine, first.indent, first.childIndent], [7, 13, 0, '  ']);
  // A line under a part that is no "do:" is kept with the part, as text.
  assert.deepEqual(fifth.affected.parts[0].nested, ['do wire surface facing mini switch with mock wires']);
  assert.equal(fifth.dos.length, 1);
});

test('the text of an entry is its lines as written, from the master to the line before the next entry', () => {
  const read = parseReport(SIX_ENTRIES);
  const lines = SIX_ENTRIES.split('\n');

  assert.equal(read.entries[0].text, lines.slice(6, 13).join('\n'));
  assert.equal(read.entries[1].text, lines.slice(14, 19).join('\n'));
  // The header of the next section is not part of the entry before it.
  assert.doesNotMatch(read.entries[1].text, /Housing/);
  assert.equal(read.entries[5].text, lines.slice(40, 45).join('\n'));
});

test('bullets may be -, * or +, and a tab counts as four spaces', () => {
  const read = parseReport(
    ['* assembly: assembly.3dm', '', '+ master: parts/mount.3dm', '\t* issue: the wall is longer', '\t\t+ do: move the wall', '\t* affected parts:', '\t\t- housing.3dm', ''].join('\n'),
  );
  assert.deepEqual(read.problems, []);
  assert.equal(read.settings.assembly.value, 'assembly.3dm');
  assert.equal(read.entries.length, 1);
  assert.deepEqual(read.entries[0].issues.map((issue) => issue.text), ['the wall is longer']);
  assert.deepEqual(read.entries[0].dos.map((line) => [line.text, line.under]), [['move the wall', 'issue']]);
  assert.deepEqual(read.entries[0].affected.parts.map((part) => part.written), ['housing.3dm']);
  assert.equal(read.entries[0].childIndent, '\t');
});

test('keys ignore case, spaces, hyphens and underscores', () => {
  for (const key of ['Affected Parts', 'affected_parts', 'AFFECTED-PART', 'affected', 'Affects']) {
    const read = parseReport(report(['- MASTER: parts/mount.3dm', '    - Issue: the wall is longer', '    - Do: move the wall', `    - ${key}:`, '        - housing.3dm']));
    assert.deepEqual(read.problems, [], key);
    assert.equal(read.entries.length, 1, key);
    assert.equal(read.entries[0].affected.kind, 'named', key);
    assert.deepEqual(read.entries[0].affected.parts.map((part) => part.written), ['housing.3dm'], key);
    assert.deepEqual(read.entries[0].dos.map((line) => line.text), ['move the wall'], key);
    assert.deepEqual(read.entries[0].issues.map((issue) => issue.text), ['the wall is longer'], key);
  }

  const settings = parseReport(['- AI Tool: Claude', '- Model: Opus5.5', '- EFFORT: Extra', '- Time_Out: NONE', '- process: FDM', '- Assembly: "Desk Display/Assembly.3dm"'].join('\n')).settings;
  assert.deepEqual(
    Object.fromEntries(Object.entries(settings).map(([name, setting]) => [name, setting.value])),
    { aiTool: 'claude', model: 'opus5.5', effort: 'extra', timeout: 'none', process: 'fdm', assembly: 'Desk Display/Assembly.3dm' },
  );
});

test('a value loses one pair of quotes, and a quoted path may hold spaces', () => {
  const read = parseReport(
    ['- assembly: "desk display/final assembly.3dm"', "- master: 'printed parts/top shell.3dm'", '  - affected parts:', '    - "printed parts/bottom shell.3dm"', '    - `lid.3dm`'].join('\n'),
  );
  assert.equal(read.settings.assembly.value, 'desk display/final assembly.3dm');
  assert.equal(read.entries[0].master.written, 'printed parts/top shell.3dm');
  assert.deepEqual(read.entries[0].affected.parts.map((part) => part.written), ['printed parts/bottom shell.3dm', 'lid.3dm']);
});

test('notes are skipped and are not part of the text of an entry', () => {
  const text = report([
    '()-> the first entry',
    '- master: parts/mount.3dm',
    '  ()=> a note under the master',
    '  - issue: the wall is longer',
    '  <!-- a comment on one line -->',
    '  - do: move the wall',
    '  <!--',
    '  - affected parts:',
    '    - lid.3dm',
    '  -->',
    '  - affected parts:',
    '    - (the name alone is enough)=> housing.3dm',
    '    - ()-> a note where a part could be',
  ]);
  const read = parseReport(text);
  const [entry] = read.entries;

  assert.deepEqual(read.problems, []);
  assert.deepEqual(entry.affected.parts.map((part) => part.written), ['housing.3dm']);
  assert.equal(
    entry.text,
    ['- master: parts/mount.3dm', '  - issue: the wall is longer', '  - do: move the wall', '  - affected parts:', '    - housing.3dm'].join('\n'),
  );
});

test('a note in round brackets before an arrow is dropped, on a setting and on a master too', () => {
  const read = parseReport(
    ['- (the path starts at the current folder)=> assembly: models/assembly.3dm', '- (the part that changed) -> master: parts/mount.3dm', '  - issue: the wall is longer'].join('\n'),
  );
  assert.deepEqual(read.problems, []);
  assert.equal(read.settings.assembly.value, 'models/assembly.3dm');
  assert.equal(read.entries[0].master.written, 'parts/mount.3dm');
  assert.equal(read.entries[0].text, '- master: parts/mount.3dm\n  - issue: the wall is longer');
});

test('a key the command does not know stays in the text, and a bullet at the outer level is passed on', () => {
  const read = parseReport(
    [
      '- assembly: assembly.3dm',
      '- units: inches',
      '  - every size below is in inches',
      '- A plain remark about the whole report.',
      '',
      '- master: parts/mount.3dm',
      '  - issue: the wall is longer',
      '    - x-size: +0.015 each side',
      '  - material: PETG',
      '  A line without a bullet.',
    ].join('\n'),
  );
  assert.deepEqual(read.notes, []);
  assert.deepEqual(read.context, [
    { line: 2, text: '- units: inches\n  - every size below is in inches' },
    { line: 4, text: '- A plain remark about the whole report.' },
  ]);
  assert.equal(read.entries.length, 1);
  assert.match(read.entries[0].text, /^ {4}- x-size: \+0\.015 each side$/m);
  assert.match(read.entries[0].text, /^ {2}- material: PETG$/m);
  assert.match(read.entries[0].text, /^ {2}A line without a bullet\.$/m);
  assert.equal(read.entries[0].endLine, 10);
});

test('a setting written again replaces the earlier one, with a note, and takes no lines under it', () => {
  const read = parseReport(['- model: sonnet', '- assembly: first.3dm', '  - a line under a setting', '  - and one more', '- Model: opus5.5', '- assembly: second.3dm'].join('\n'));
  assert.equal(read.settings.model.value, 'opus5.5');
  assert.deepEqual(read.settings.assembly, { value: 'second.3dm', line: 6 });
  assert.deepEqual(read.notes, [
    'line 3: nothing is read under "assembly"; what is nested here is skipped.',
    'line 5: "Model" is written again; this later one is used.',
    'line 6: "assembly" is written again; this later one is used.',
  ]);
});

test('sections: the first # header is the title, and an entry carries the sections it sits under', () => {
  const read = parseReport(
    [
      '- assembly: assembly.3dm',
      '- master: parts/base.3dm',
      '# Desk Display',
      '## Housing',
      '### Front shell',
      '- master: parts/front.3dm',
      '### Back shell',
      '- master: parts/back.3dm',
      '## Mount',
      '- master: parts/mount.3dm',
    ].join('\n'),
  );
  assert.equal(read.title, 'Desk Display');
  assert.deepEqual(read.entries.map((entry) => entry.section), ['', 'Housing / Front shell', 'Housing / Back shell', 'Mount']);
});

test('a code fence is text of the entry it sits in and is read for nothing', () => {
  const read = parseReport(
    report(['- master: parts/mount.3dm', '  - do: follow this sketch', '', '```', '- master: parts/not-an-entry.3dm', '  - affected parts: housing.3dm', '```', '', '- master: parts/lid.3dm']),
  );
  assert.equal(read.entries.length, 2);
  assert.deepEqual(read.entries.map((entry) => entry.master.written), ['parts/mount.3dm', 'parts/lid.3dm']);
  assert.equal(read.entries[0].affected.kind, 'none');
  assert.match(read.entries[0].text, /^- master: parts\/not-an-entry\.3dm$/m);
  assert.equal(read.entries[0].endLine, 11);
});

test('an entry ends at the next bullet at the outer level, whatever that bullet is', () => {
  const read = parseReport(
    ['- assembly: assembly.3dm', '- master: parts/mount.3dm', '  - issue: the wall is longer', '', '---', '', '- a remark between two entries', '  - with a line of its own', '- master: parts/lid.3dm'].join('\n'),
  );
  assert.equal(read.entries[0].text, '- master: parts/mount.3dm\n  - issue: the wall is longer');
  assert.deepEqual(read.entries.map((entry) => [entry.line, entry.endLine]), [[2, 3], [9, 9]]);
  assert.deepEqual(read.context, [{ line: 7, text: '- a remark between two entries\n  - with a line of its own' }]);
});

test('a report that is indented as a whole reads the same', () => {
  const indented = SIX_ENTRIES.split('\n').map((line) => (line === '' ? '' : `     ${line}`)).join('\n');
  const read = parseReport(indented);
  assert.deepEqual(read.problems, []);
  assert.equal(read.entries.length, 6);
  assert.deepEqual(read.entries.map((entry) => entry.affected.kind), ['named', 'none', 'unknown', 'none', 'named', 'unknown']);
  assert.equal(read.entries[0].indent, 5);
});

// ---- the affected parts ---------------------------------------------------------------------------

test('affected parts on the line of the key: paths with commas, none, or unknown', () => {
  const kinds = [
    ['housing.3dm', 'named', ['housing.3dm']],
    ['housing.3dm, "printed parts/lid.3dm"', 'named', ['housing.3dm', 'printed parts/lid.3dm']],
    ['none', 'none', []],
    ['None, the mount stands alone', 'none', []],
    ['unknown', 'unknown', []],
    ['Unknown (maybe none)', 'unknown', []],
    ['', 'none', []],
  ];
  for (const [value, kind, parts] of kinds) {
    const read = parseReport(report(['- master: parts/mount.3dm', `  - affected parts: ${value}`.trimEnd()]));
    assert.deepEqual(read.problems, [], value);
    assert.equal(read.entries[0].affected.kind, kind, value);
    assert.equal(read.entries[0].affected.written, true, value);
    assert.deepEqual(read.entries[0].affected.parts.map((part) => part.written), parts, value);
  }
});

test('under affected parts: a path, a path after a key, a path with a drive letter, a new part, and text', () => {
  const read = parseReport(
    report([
      '- master: parts/mount.3dm',
      '  - affected parts:',
      '    - housing.3dm',
      '    - part: lid.3dm',
      '    - C:\\Projects\\desk-display\\parts\\stand.3dm',
      '    - add: a cable clip',
      '    - Add: a second clip',
      '    - do: keep every wall 0.08 thick',
      '    - the front shell, when it is touched at all',
      '    - note: see housing.3dm for the wall',
    ]),
  );
  const [entry] = read.entries;
  assert.deepEqual(read.problems, []);
  assert.deepEqual(entry.affected.parts.map((part) => [part.written, part.line]), [
    ['housing.3dm', 7],
    ['lid.3dm', 8],
    ['C:\\Projects\\desk-display\\parts\\stand.3dm', 9],
  ]);
  assert.deepEqual(entry.affected.adds, [
    { words: 'a cable clip', line: 10, list: null },
    { words: 'a second clip', line: 11, list: null },
  ]);
  assert.deepEqual(entry.dos, [{ text: 'keep every wall 0.08 thick', line: 12, under: 'affected' }]);
  assert.equal(entry.affected.kind, 'named');
});

test('unknown beside named parts stays unknown, and none beside parts gives a note', () => {
  const both = parseReport(report(['- master: parts/mount.3dm', '  - affected parts:', '    - unknown', '    - housing.3dm']));
  assert.equal(both.entries[0].affected.kind, 'unknown');
  assert.deepEqual(both.entries[0].affected.parts.map((part) => part.written), ['housing.3dm']);
  assert.deepEqual(both.notes, []);

  const mixed = parseReport(report(['- master: parts/mount.3dm', '  - affected parts:', '    - none', '    - housing.3dm']));
  assert.equal(mixed.entries[0].affected.kind, 'named');
  assert.deepEqual(mixed.notes, ['line 5: the affected parts of this entry say none and name parts as well; the parts are used.']);
});

test('a part whose name starts with none or unknown is a part', () => {
  const read = parseReport(report(['- master: parts/mount.3dm', '  - affected parts:', '    - unknown-bracket.3dm', '    - none.3dm']));
  assert.equal(read.entries[0].affected.kind, 'named');
  assert.deepEqual(read.entries[0].affected.parts.map((part) => part.written), ['unknown-bracket.3dm', 'none.3dm']);
});

// ---- resolved entries ---------------------------------------------------------------------------------

test('an entry with a resolved line is resolved, and a report of such entries has no problem', () => {
  const read = parseReport(
    report(
      ['- master: parts/mount.3dm', '  - issue: the wall is longer', '  - resolved: 2026-01-15 09:30, resolved/2026-01-15-093000/resolution.md'],
      ['- master: parts/drawing.pdf', '  - resolved: 2026-01-15 09:31, resolved/2026-01-15-093000/resolution.md (hand steps left)'],
      ['- master: parts/lid.3dm'],
    ),
  );
  assert.deepEqual(read.entries.map((entry) => entry.resolved), [
    { text: '2026-01-15 09:30, resolved/2026-01-15-093000/resolution.md', line: 7 },
    { text: '2026-01-15 09:31, resolved/2026-01-15-093000/resolution.md (hand steps left)', line: 9 },
    null,
  ]);
  // The second entry names a file that is no model, and is skipped all the same.
  assert.deepEqual(read.problems, []);
});

// ---- what stops a run -----------------------------------------------------------------------------------

test('a report without an assembly, a master without a path, and a file that is no Rhino model are problems', () => {
  const read = parseReport(
    [
      '# Assembly Report',
      '',
      '- master:',
      '- master: parts/mount.stl',
      '- master: parts/lid.3dm',
      '  - affected parts:',
      '    - housing.step',
      '    - drawings/plate.pdf',
      '  - affected: bracket.obj',
    ].join('\n'),
  );
  assert.deepEqual(problemLines(read.problems), [
    'line 1: the report names no assembly. Add a line such as "- assembly: assembly.3dm".',
    'line 3: "master" has no path.',
    'line 4: parts/mount.stl is not a Rhino model (.3dm). A resolve run writes lists of Rhino models only.',
    'line 7: housing.step is not a Rhino model (.3dm). A resolve run writes lists of Rhino models only.',
    'line 8: drawings/plate.pdf is not a Rhino model (.3dm). A resolve run writes lists of Rhino models only.',
    'line 9: bracket.obj is not a Rhino model (.3dm). A resolve run writes lists of Rhino models only.',
  ]);

  assert.deepEqual(problemLines(parseReport('- assembly:\n').problems), ['line 1: the report names no assembly. Add a line such as "- assembly: assembly.3dm".']);
  assert.deepEqual(problemLines(parseReport('\n\n- assembly: assembly.stl\n').problems), ['line 3: assembly.stl is not a Rhino model (.3dm). A resolve run writes lists of Rhino models only.']);
  assert.deepEqual(problemLines([{ message: 'no line' }]), ['no line']);
});

test('a byte order mark and Windows line ends change nothing', () => {
  const read = parseReport(`\uFEFF${SIX_ENTRIES.split('\n').join('\r\n')}`);
  assert.deepEqual(read.problems, []);
  assert.equal(read.settings.assembly.line, 3);
  assert.equal(read.entries.length, 6);
  assert.doesNotMatch(read.entries[0].text, /\r/);
});

// ---- output, goal, printed parts and lists -----------------------------------------------------------------------

test('output and goal keep their case, the goal goes on in what is nested under it, and printed parts are read with their materials', () => {
  const read = parseReport(
    [
      '# Assembly Report',
      '',
      '- assembly: assembly.3dm',
      '- Output: Lists/Round 2',
      '- goal: Every printed part fits the parts it touches.',
      '  - bought parts keep their true size',
      '    and nothing is mirrored',
      '- Printed Parts:',
      '  - parts/mount.3dm: PLA',
      '  - "parts/cover sleeve.3dm": tpu 95A',
      '  * parts/lid.3dm:petg',
      '',
      'Text after a blank line is not part of the goal.',
      '',
      '- master: parts/mount.3dm',
    ].join('\n'),
  );

  assert.deepEqual(read.problems, []);
  assert.deepEqual(read.notes, []);
  assert.deepEqual(read.settings.output, { value: 'Lists/Round 2', line: 4 });
  assert.deepEqual(read.settings.goal, { value: 'Every printed part fits the parts it touches.\n- bought parts keep their true size\nand nothing is mirrored', line: 5 });
  assert.deepEqual(read.settings.printedParts, {
    value: '',
    line: 8,
    none: false,
    parts: [
      { written: 'parts/mount.3dm', material: 'pla', line: 9 },
      { written: 'parts/cover sleeve.3dm', material: 'tpu', line: 10 },
      { written: 'parts/lid.3dm', material: 'petg', line: 11 },
    ],
  });
  assert.equal(read.entries.length, 1);
});

test('printed parts on its own line, none, a part named again, and lines that cannot be read', () => {
  const inline = parseReport('- assembly: a.3dm\n- printed parts: mount.3dm: pla, lid.3dm: ASA\n');
  assert.deepEqual(inline.problems, []);
  assert.deepEqual(inline.settings.printedParts.parts.map((part) => [part.written, part.material]), [['mount.3dm', 'pla'], ['lid.3dm', 'asa']]);

  const none = parseReport('- assembly: a.3dm\n- printed parts: none\n');
  assert.deepEqual([none.settings.printedParts.none, none.settings.printedParts.parts], [true, []]);

  const read = parseReport(
    [
      '- assembly: a.3dm',
      '- printed parts:',
      '  - mount.3dm: pla',
      '  - mount.3dm: petg',
      '  - lid.3dm: wood',
      '  - stand.3dm',
      '  - stand.3dm:',
      '  - drawing.pdf: pla',
      '  - every other part',
    ].join('\n'),
  );
  assert.deepEqual(read.settings.printedParts.parts, [{ written: 'mount.3dm', material: 'petg', line: 4 }]);
  assert.deepEqual(read.notes, ['line 4: mount.3dm is named again under "printed parts"; this later one is used.']);
  assert.deepEqual(problemLines(read.problems), [
    'line 5: the material "wood" of lid.3dm is not known. Write pla, petg, abs, asa, tpu, nylon or resin.',
    'line 6: stand.3dm under "printed parts" has no material. Write it as "stand.3dm: pla", with pla, petg, abs, asa, tpu, nylon or resin.',
    'line 7: stand.3dm under "printed parts" has no material. Write pla, petg, abs, asa, tpu, nylon or resin after the colon.',
    'line 8: "drawing.pdf: pla" under "printed parts" is not a part with its material. Write each one as "<part>.3dm: <material>", with pla, petg, abs, asa, tpu, nylon or resin.',
    'line 9: "every other part" under "printed parts" is not a part with its material. Write each one as "<part>.3dm: <material>", with pla, petg, abs, asa, tpu, nylon or resin.',
  ]);
  assert.deepEqual(MATERIALS, ['pla', 'petg', 'abs', 'asa', 'tpu', 'nylon', 'resin']);

  // Written again, printed parts starts over, and what was wrong the first time is gone.
  const again = parseReport('- assembly: a.3dm\n- printed parts:\n  - lid.3dm: wood\n- printed parts: lid.3dm: abs\n');
  assert.deepEqual(again.problems, []);
  assert.deepEqual(again.settings.printedParts.parts, [{ written: 'lid.3dm', material: 'abs', line: 4 }]);
  assert.deepEqual(again.notes, ['line 4: "printed parts" is written again; this later one is used.']);

  assert.deepEqual(problemLines(parseReport('- assembly: a.3dm\n- output: lists/mount.3dm\n').problems), [
    'line 2: "output" names a Rhino model (lists/mount.3dm); it takes the folder the lists of a run are written into.',
  ]);
});

test('a list line belongs to the affected part or the new part it is nested under, or else to the master', () => {
  const read = parseReport(
    report([
      '- master: parts/mount.3dm',
      '  - list: lists/mount-first.md',
      '  - issue: the wall is longer',
      '    - list: lists/mount.md',
      '  - affected parts:',
      '    - housing.3dm',
      '      - list: "lists/housing shell.md"',
      '    - add: parts/cover.3dm',
      '      - list: lists/cover.md',
      '    - list: lists/stray.md',
      '    - lid.3dm',
    ]),
  );
  const [entry] = read.entries;

  assert.deepEqual(read.problems, []);
  assert.deepEqual(entry.master, { written: 'parts/mount.3dm', line: 5, list: { written: 'lists/mount.md', line: 8 } });
  assert.deepEqual(entry.affected.parts.map((part) => [part.written, part.list]), [
    ['housing.3dm', { written: 'lists/housing shell.md', line: 11 }],
    ['lid.3dm', null],
  ]);
  assert.deepEqual(entry.affected.adds, [{ words: 'parts/cover.3dm', line: 12, list: { written: 'lists/cover.md', line: 13 } }]);
  assert.deepEqual(read.notes, [
    'line 8: a second list is named for parts/mount.3dm; this later one is used.',
    'line 14: a "list" line right under the affected parts belongs to no part and is not used; nest it under the part it builds.',
  ]);
  // The list lines stay in the text of the entry, which goes to the AI as written.
  assert.match(entry.text, /\n {6}- list: "lists\/housing shell\.md"\n/);

  const wrong = parseReport(report(['- master: parts/mount.3dm', '  - list:', '  - list: parts/mount.3dm']));
  assert.deepEqual(problemLines(wrong.problems), [
    'line 6: "list" has no path.',
    'line 7: parts/mount.3dm is a Rhino model; "list" takes the list (a .md file) that builds the part.',
  ]);
});

// ---- where the files are looked for -------------------------------------------------------------------------

// A folder "work" with a report folder "job" in it, and the models a case names.
function tree(t, files) {
  const work = tempDir(t);
  for (const file of files) writeSample(work, file);
  const job = path.join(work, 'job');
  fs.mkdirSync(job, { recursive: true });
  return { work, job, machine: { fs, reportFolder: job, cwd: work, homedir: os.homedir(), platform: process.platform } };
}

test('a path is looked for in the folder of the report first, then in the current folder', (t) => {
  const { work, job, machine } = tree(t, ['job/assembly.3dm', 'job/parts/mount.3dm', 'shared/housing.3dm']);
  const found = findPaths(parseReport(report(['- master: parts/mount.3dm'], ['- master: shared/housing.3dm'], ['- master: job/parts/mount.3dm'])), machine);

  assert.deepEqual(found.problems, []);
  assert.deepEqual(found.notes, []);
  assert.equal(found.assembly.path, path.join(job, 'assembly.3dm'));
  assert.deepEqual(found.entries.map((entry) => entry.masterPath), [
    path.join(job, 'parts', 'mount.3dm'),
    path.join(work, 'shared', 'housing.3dm'),
    path.join(work, 'job', 'parts', 'mount.3dm'),
  ]);
  assert.equal(found.links, null);
});

test('a file of that name in both places gives a note that says which one was taken', (t) => {
  const { work, job, machine } = tree(t, ['job/assembly.3dm', 'job/parts/mount.3dm', 'parts/mount.3dm']);
  const found = findPaths(parseReport(report(['- master: parts/mount.3dm'])), machine);

  assert.equal(found.entries[0].masterPath, path.join(job, 'parts', 'mount.3dm'));
  assert.deepEqual(found.notes, [`parts/mount.3dm was found in the folder of the report (${job}); the current folder (${work}) has a file of that name too.`]);

  // Run from the report's own folder, the two places are one, and nothing is noted.
  const same = findPaths(parseReport(report(['- master: parts/mount.3dm'])), { ...machine, cwd: job });
  assert.deepEqual(same.notes, []);
});

test('an affected part is also looked for in the folder of the master, then in the folder of the assembly', (t) => {
  const { job, machine } = tree(t, ['job/models/assembly.3dm', 'job/models/lid.3dm', 'job/parts/mount.3dm', 'job/parts/housing.3dm', 'job/stand.3dm']);
  const text = ['- assembly: models/assembly.3dm', '- master: parts/mount.3dm', '  - affected parts:', '    - housing.3dm', '    - lid.3dm', '    - stand.3dm', '    - parts/housing.3dm'].join('\n');
  const found = findPaths(parseReport(text), machine);

  assert.deepEqual(found.problems, []);
  assert.deepEqual(found.entries[0].parts.map((part) => [part.written, part.path, part.place]), [
    ['housing.3dm', path.join(job, 'parts', 'housing.3dm'), "the master's folder"],
    ['lid.3dm', path.join(job, 'models', 'lid.3dm'), "the assembly's folder"],
    ['stand.3dm', path.join(job, 'stand.3dm'), 'the folder of the report'],
    ['parts/housing.3dm', path.join(job, 'parts', 'housing.3dm'), 'the folder of the report'],
  ]);
});

test('a bare name that is nowhere else is looked for among the parts the assembly links, whatever the case', (t) => {
  const { work, job, machine } = tree(t, ['job/assembly.3dm', 'job/parts/mount.3dm', 'library/Slide Switch.3dm', 'library/board.3dm']);
  const asked = [];
  const linksOf = (assembly) => {
    asked.push(assembly);
    return {
      links: [
        { block: 'switch', file: path.join(work, 'library', 'Slide Switch.3dm') },
        { block: 'gone', file: path.join(work, 'library', 'removed.3dm') },
        { block: 'mount', file: path.join(job, 'parts', 'mount.3dm') },
      ],
    };
  };
  const text = report(['- master: parts/mount.3dm', '  - affected parts:', '    - slide switch.3dm', '    - removed.3dm', '    - library/board.3dm', '    - sub/board.3dm']);
  const found = findPaths(parseReport(text), { ...machine, linksOf });

  assert.deepEqual(asked, [path.join(job, 'assembly.3dm')]);
  assert.deepEqual(found.links.map((link) => [link.block, link.path]), [
    ['switch', path.join(work, 'library', 'Slide Switch.3dm')],
    ['gone', null],
    ['mount', path.join(job, 'parts', 'mount.3dm')],
  ]);
  assert.deepEqual(found.entries[0].parts.map((part) => [part.written, part.path, part.place]), [
    ['slide switch.3dm', path.join(work, 'library', 'Slide Switch.3dm'), 'the parts the assembly links'],
    ['removed.3dm', null, ''],
    ['library/board.3dm', path.join(work, 'library', 'board.3dm'), 'the current folder'],
    ['sub/board.3dm', null, ''],
  ]);
  // Only a bare name is looked for among the links.
  assert.deepEqual(problemLines(found.problems), [
    `line 8: removed.3dm was not found. It was looked for in ${job}, ${work}, ${path.join(job, 'parts')}, and among the parts the assembly links.`,
    `line 10: sub/board.3dm was not found. It was looked for in ${job}, ${work}, ${path.join(job, 'parts')}.`,
  ]);
});

test('a report reached through a link to another folder: a link the assembly keeps by the real path is named through the folder of the report', (t) => {
  const { work, machine } = tree(t, ['real/assembly.3dm', 'real/parts/mount.3dm', 'real/library/switch.3dm', 'outside/board.3dm']);
  const real = path.join(work, 'real');
  const linked = path.join(work, 'linked');
  fs.symlinkSync(real, linked, process.platform === 'win32' ? 'junction' : 'dir');
  // The assembly was linked in the real folder, so it names its parts there.
  const linksOf = () => ({
    links: [
      { block: 'mount', file: path.join(real, 'parts', 'mount.3dm') },
      { block: 'switch', file: path.join(real, 'library', 'switch.3dm') },
      { block: 'board', file: path.join(work, 'outside', 'board.3dm') },
    ],
  });
  const text = report(['- master: parts/mount.3dm', '  - affected parts:', '    - switch.3dm', '    - board.3dm']);
  const found = findPaths(parseReport(text), { ...machine, reportFolder: linked, linksOf });

  assert.deepEqual(found.problems, []);
  assert.deepEqual(found.links.map((link) => link.path), [
    path.join(linked, 'parts', 'mount.3dm'),
    path.join(linked, 'library', 'switch.3dm'),
    path.join(work, 'outside', 'board.3dm'),
  ]);
  assert.deepEqual(found.entries[0].parts.map((part) => part.path), [path.join(linked, 'library', 'switch.3dm'), path.join(work, 'outside', 'board.3dm')]);
});

test('files that are not there are problems with their lines and the places that were tried', (t) => {
  const { work, job, machine } = tree(t, ['job/parts/mount.3dm']);
  fs.mkdirSync(path.join(job, 'folder.3dm'));
  const found = findPaths(parseReport(report(['- master: parts/gone.3dm', '  - affected parts:', '    - housing.3dm'], ['- master: folder.3dm'])), machine);

  assert.equal(found.assembly.path, null);
  assert.deepEqual(found.entries.map((entry) => entry.masterPath), [null, null]);
  assert.deepEqual(problemLines(found.problems), [
    `line 3: assembly.3dm was not found. It was looked for in ${job}, ${work}.`,
    `line 5: parts/gone.3dm was not found. It was looked for in ${job}, ${work}.`,
    `line 7: housing.3dm was not found. It was looked for in ${job}, ${work}.`,
    `line 8: folder.3dm was not found. It was looked for in ${job}, ${work}.`,
  ]);
});

test('a complete path is taken as it is', (t) => {
  const { work, job, machine } = tree(t, ['job/assembly.3dm', 'elsewhere/mount.3dm']);
  const full = path.join(work, 'elsewhere', 'mount.3dm');
  const gone = path.join(work, 'elsewhere', 'gone.3dm');
  const found = findPaths(parseReport(report([`- master: ${full}`], [`- master: "${gone}"`])), machine);

  assert.equal(found.entries[0].masterPath, full);
  assert.deepEqual(problemLines(found.problems), [`line 6: ${gone} was not found. It was looked for in ${gone}.`]);
  assert.equal(found.assembly.path, path.join(job, 'assembly.3dm'));
});

test('the files of a resolved entry are not looked for', (t) => {
  const { machine } = tree(t, ['job/assembly.3dm', 'job/parts/mount.3dm']);
  const found = findPaths(
    parseReport(report(['- master: parts/gone.3dm', '  - affected parts:', '    - housing.3dm', '  - resolved: 2026-01-15 09:30, resolved/2026-01-15-093000/resolution.md'], ['- master: parts/mount.3dm'])),
    machine,
  );
  assert.deepEqual(found.problems, []);
  assert.deepEqual(found.entries.map((entry) => [entry.masterPath === null, entry.parts.length]), [[true, 0], [false, 0]]);
});

test('links that cannot be read give a note, and the paths that are written are still found', (t) => {
  const { job, machine } = tree(t, ['job/assembly.3dm', 'job/parts/mount.3dm']);
  const linksOf = () => {
    throw new Error('the package is not installed.\nRun "npm install" first.');
  };
  const found = findPaths(parseReport(report(['- master: parts/mount.3dm', '  - affected parts:', '    - switch.3dm'])), { ...machine, linksOf });

  assert.equal(found.links, null);
  assert.deepEqual(found.notes, ['the parts assembly.3dm links could not be read: the package is not installed.']);
  assert.equal(found.entries[0].masterPath, path.join(job, 'parts', 'mount.3dm'));
  assert.equal(found.problems.length, 1);
  assert.doesNotMatch(found.problems[0].message, /among the parts/);
});

test('a link whose stored path is gone is found by the end of that path under the folder of the assembly', (t) => {
  const { job } = tree(t, ['job/assembly.3dm', 'job/parts/mount.3dm', 'job/lid.3dm']);
  const isFile = (file) => fs.existsSync(file) && fs.statSync(file).isFile();
  const machine = { isFile, paths: path };

  assert.equal(linkedFile(path.join(job, 'parts', 'mount.3dm'), job, machine), path.join(job, 'parts', 'mount.3dm'));
  assert.equal(linkedFile('/a/folder/that/moved/job/parts/mount.3dm', job, machine), path.join(job, 'parts', 'mount.3dm'));
  assert.equal(linkedFile('X:\\old\\place\\lid.3dm', job, machine), path.join(job, 'lid.3dm'));
  assert.equal(linkedFile('parts/mount.3dm', job, machine), path.join(job, 'parts', 'mount.3dm'));
  assert.equal(linkedFile('/a/folder/that/moved/switch.3dm', job, machine), null);
  assert.equal(linkedFile('', job, machine), null);
});

test('on a system other than Windows a backslash in a path of a report is read as a slash', () => {
  const files = new Set(['/home/demo-user/job/assembly.3dm', '/home/demo-user/job/parts/mount.3dm', '/home/demo-user/job/parts/housing.3dm']);
  const fake = {
    statSync: (file) => {
      if (!files.has(file)) throw Object.assign(new Error('not found'), { code: 'ENOENT' });
      return { isFile: () => true };
    },
    realpathSync: (file) => file,
  };
  const text = ['- assembly: assembly.3dm', '- master: parts\\mount.3dm', '  - affected parts:', '    - parts\\housing.3dm'].join('\n');
  const found = findPaths(parseReport(text), { fs: fake, reportFolder: '/home/demo-user/job', cwd: '/home/demo-user', homedir: '/home/demo-user', platform: 'linux' });

  assert.deepEqual(found.problems, []);
  assert.equal(found.entries[0].masterPath, '/home/demo-user/job/parts/mount.3dm');
  assert.equal(found.entries[0].parts[0].path, '/home/demo-user/job/parts/housing.3dm');
});

test('the output folder and the lists are taken from the folder of the report, and a list that is not there is kept apart', (t) => {
  const { work, job, machine } = tree(t, ['job/assembly.3dm', 'job/parts/mount.3dm', 'job/parts/housing.3dm']);
  writeSample(job, 'lists/mount.md', '# Mount\n');
  writeSample(work, 'lists/housing.md', '# Housing\n');
  const text = [
    '- assembly: assembly.3dm',
    '- output: lists/round 2',
    '- master: parts/mount.3dm',
    '  - list: lists/mount.md',
    '  - affected parts:',
    '    - housing.3dm',
    '      - list: ../lists/housing.md',
    '    - add: a cable clip',
    '      - list: lists/clip.md',
  ].join('\n');
  const found = findPaths(parseReport(text), machine);

  assert.deepEqual(found.problems, []);
  assert.deepEqual(found.output, { written: 'lists/round 2', line: 2, path: path.join(job, 'lists', 'round 2') });
  assert.deepEqual(found.notes, [`the output folder ${path.join(job, 'lists', 'round 2')} is not there yet; a run makes it.`]);
  const [entry] = found.entries;
  assert.deepEqual(entry.masterList, { written: 'lists/mount.md', line: 4, path: path.join(job, 'lists', 'mount.md') });
  assert.deepEqual(entry.parts[0].list, { written: '../lists/housing.md', line: 7, path: path.join(work, 'lists', 'housing.md') });
  assert.deepEqual(entry.adds, [{ words: 'a cable clip', line: 8, list: { written: 'lists/clip.md', line: 9, path: null } }]);
  assert.deepEqual(problemLines(found.listProblems), [`line 9: the list lists/clip.md was not found (${path.join(job, 'lists', 'clip.md')}).`]);

  // An output folder that is there is taken without a word; one that is a file is a problem.
  fs.mkdirSync(path.join(job, 'lists', 'round 2'));
  assert.deepEqual(findPaths(parseReport(text), machine).notes, []);
  writeSample(job, 'notes.md', 'words\n');
  const file = findPaths(parseReport(text.replace('lists/round 2', 'notes.md')), machine);
  assert.deepEqual(problemLines(file.problems), [`line 2: "output" names a file (${path.join(job, 'notes.md')}); it takes the folder the lists of a run are written into.`]);

  // Without an output line, the path of the output is null: the lists go into the current folder.
  assert.deepEqual(findPaths(parseReport(report(['- master: parts/mount.3dm'])), machine).output, { written: '', line: 0, path: null });
});

test('the lists of a resolved entry are not looked for', (t) => {
  const { machine } = tree(t, ['job/assembly.3dm', 'job/parts/mount.3dm']);
  const found = findPaths(parseReport(report(['- master: parts/mount.3dm', '  - list: lists/gone.md', '  - resolved: 2026-01-15 09:30, lists: mount.md'])), machine);
  assert.deepEqual(found.listProblems, []);
  assert.equal(found.entries[0].masterList, null);
});

test('a master the assembly does not hold is a problem, unless its entry adds a part or names the assembly', (t) => {
  const { job, machine } = tree(t, ['job/assembly.3dm', 'job/parts/mount.3dm', 'job/sketch/cover.3dm']);
  const linksOf = () => ({ links: [{ block: 'mount', file: path.join(job, 'parts', 'mount.3dm') }] });
  const text = report(
    ['- master: parts/mount.3dm'],
    ['- master: sketch/cover.3dm', '  - issue: add the cover'],
    ['- master: sketch/cover.3dm', '  - affected parts:', '    - add: parts/cover.3dm'],
    ['- master: sketch/cover.3dm', '  - affected parts:', '    - assembly.3dm'],
    ['- master: assembly.3dm'],
  );
  const found = findPaths(parseReport(text), { ...machine, linksOf });
  assert.deepEqual(problemLines(found.problems), [
    'line 6: sketch/cover.3dm is not a part of assembly.3dm, and this entry does not add it. Name the new part under its affected parts with "add:", or name assembly.3dm among them.',
  ]);

  // Without the links, nothing is known about what the assembly holds, and nothing is said.
  assert.deepEqual(findPaths(parseReport(text), machine).problems, []);

  // A copied folder whose assembly still links the files it was copied from: a link of
  // the same file name counts.
  const original = tree(t, ['library/Mount.3dm']).work;
  const copied = () => ({ links: [{ block: 'mount', file: path.join(original, 'library', 'Mount.3dm') }] });
  assert.deepEqual(findPaths(parseReport(report(['- master: parts/mount.3dm'])), { ...machine, linksOf: copied }).problems, []);
});

// ---- what a run may write ----------------------------------------------------------------------------------------

test('a run writes only inside the folder of the report', (t) => {
  const { work, job, machine } = tree(t, ['job/assembly.3dm', 'job/parts/mount.3dm', 'job/parts/housing.3dm', 'library/switch.3dm']);
  const outside = path.join(work, 'library', 'switch.3dm');

  const inside = findPaths(parseReport(report(['- master: parts/mount.3dm', '  - affected parts:', '    - housing.3dm'], ['- master: parts/mount.3dm'])), machine);
  const clean = checkWrites(inside, machine);
  assert.deepEqual(clean.problems, []);
  assert.equal(clean.root, fs.realpathSync(job));
  // Each file once, however often the report names it.
  assert.deepEqual(clean.files, [path.join(job, 'assembly.3dm'), path.join(job, 'parts', 'mount.3dm'), path.join(job, 'parts', 'housing.3dm')]);

  const leaving = findPaths(parseReport(report(['- master: library/switch.3dm'], ['- master: parts/mount.3dm', '  - affected parts:', `    - ${outside}`])), machine);
  assert.deepEqual(leaving.problems, []);
  assert.deepEqual(problemLines(checkWrites(leaving, machine).problems), [
    `${outside} is outside the folder of the report (${job}), and a resolve run writes only inside it. Put the report in a folder that holds every part it changes.`,
  ]);
});

test('an assembly outside the folder of the report stops a run as well', (t) => {
  const { work, job, machine } = tree(t, ['assembly.3dm', 'job/parts/mount.3dm']);
  const found = findPaths(parseReport(report(['- master: parts/mount.3dm'])), machine);
  assert.equal(found.assembly.path, path.join(work, 'assembly.3dm'));
  assert.deepEqual(problemLines(checkWrites(found, machine).problems), [
    `${path.join(work, 'assembly.3dm')} is outside the folder of the report (${job}), and a resolve run writes only inside it. Put the report in a folder that holds every part it changes.`,
  ]);
});

test('a part that lies outside through a link is outside', (t) => {
  const { work, job, machine } = tree(t, ['job/assembly.3dm', 'library/parts/mount.3dm']);
  const link = path.join(job, 'parts');
  try {
    // A junction on Windows, which needs no special right; a symbolic link elsewhere.
    fs.symlinkSync(path.join(work, 'library', 'parts'), link, 'junction');
  } catch (error) {
    t.skip(`this machine does not let the test make a link (${error.code})`);
    return;
  }
  const found = findPaths(parseReport(report(['- master: parts/mount.3dm'])), machine);

  assert.equal(found.entries[0].masterPath, path.join(job, 'parts', 'mount.3dm'));
  assert.deepEqual(problemLines(checkWrites(found, machine).problems), [
    `${path.join(job, 'parts', 'mount.3dm')} is outside the folder of the report (${job}), and a resolve run writes only inside it. Put the report in a folder that holds every part it changes.`,
  ]);
});

test('a model that Rhino has open, which shows by its lock file, stops a run', (t) => {
  const { job, machine } = tree(t, ['job/assembly.3dm', 'job/parts/mount.3dm', 'job/parts/housing.3dm']);
  const housing = path.join(job, 'parts', 'housing.3dm');
  const assembly = path.join(job, 'assembly.3dm');
  fs.writeFileSync(`${housing}.rhl`, '');
  fs.writeFileSync(`${assembly}.rhl`, '');
  const found = findPaths(parseReport(report(['- master: parts/mount.3dm', '  - affected parts:', '    - housing.3dm'])), machine);

  assert.deepEqual(problemLines(checkWrites(found, machine).problems), [
    `${assembly} is open in Rhino (${assembly}.rhl is beside it). Close it in Rhino first. A lock file left by a Rhino that was stopped can be removed.`,
    `${housing} is open in Rhino (${housing}.rhl is beside it). Close it in Rhino first. A lock file left by a Rhino that was stopped can be removed.`,
  ]);
});

test('what a resolved entry names is not checked', (t) => {
  const { work, machine } = tree(t, ['job/assembly.3dm', 'job/parts/mount.3dm', 'library/switch.3dm']);
  const text = report(
    [`- master: ${path.join(work, 'library', 'switch.3dm')}`, '  - resolved: 2026-01-15 09:30, resolved/2026-01-15-093000/resolution.md'],
    ['- master: parts/mount.3dm'],
  );
  const found = findPaths(parseReport(text), machine);
  assert.deepEqual(checkWrites(found, machine).problems, []);
});

test('inside a folder: a file in it or below it, never the folder itself or one beside it', () => {
  for (const paths of [path.posix, path.win32]) {
    const root = paths === path.win32 ? 'C:\\Projects\\job' : '/projects/job';
    assert.equal(isInside(paths.join(root, 'mount.3dm'), root, paths), true);
    assert.equal(isInside(paths.join(root, 'parts', 'mount.3dm'), root, paths), true);
    assert.equal(isInside(root, root, paths), false);
    assert.equal(isInside(paths.join(root, '..', 'job-2', 'mount.3dm'), root, paths), false);
    assert.equal(isInside(paths.join(root, '..', 'mount.3dm'), root, paths), false);
  }
  assert.equal(isInside('D:\\Projects\\job\\mount.3dm', 'C:\\Projects\\job', path.win32), false);
  assert.equal(isInside('C:\\projects\\JOB\\mount.3dm', 'C:\\Projects\\job', path.win32), true);
});

// ---- the text of a new report ------------------------------------------------------------------------------------

const HOW_TO =
  '()-> One entry for each change. "master" is the part the change starts in, "issue" what changed, "do" what to do, ' +
  'and "affected parts" the parts that must follow: a path, "add: <a new part>", "none", or "unknown" to let the AI ' +
  'look through the assembly. Other "key: value" lines are passed on as written. A path starts at this file\'s folder.';

const EXAMPLE = [
  '<!--',
  '## Example',
  '',
  '- master: 3d-components/mount.3dm',
  '  - issue: the outside walls are longer',
  '    - x-size: +0.015 each side',
  '  - do: extend the outside walls',
  '  - affected parts:',
  '    - housing.3dm',
  '      - do: extend the walls that meet the mount',
  '-->',
  '',
].join('\n');

// The note under the settings of a new report, on its process line.
const PROCESS_NOTE =
  '()-> process: fdm, resin or none, for how the parts are made. It sets the clearances and the joint that holds a screw: ' +
  'on fdm a thread under M5 becomes a pilot hole for a thread-forming screw.';

// The notes on goal, printed parts, output and list that follow it, each with a blank line after it.
const HINTS = [
  '()-> goal: what every change must keep true, given to the AI first with each entry, ' +
    'for example "- goal: every printed part fits the parts it touches once printed".',
  '',
  '()-> printed parts: the parts that are printed, each in a bullet nested under it as "<part>.3dm: <material>", ' +
    'with pla, petg, abs, asa, tpu, nylon or resin. A part not named is bought and keeps its true size.',
  '',
  "()-> output: the folder a run writes its lists into, from this file's folder. Without it the lists go into the folder " +
    'the command is run in. Each list is named after its part, with -1, -2 and so on when the name is taken.',
  '',
  '()-> list: nested under a master or an affected part, the list that builds that part, used in place of the list ' +
    'its model carries.',
  '',
];

test('a new report: the settings, the parts of the assembly as a note, and an example inside a comment', () => {
  const text = reportFileText({
    aiTool: 'claude',
    model: 'opus5.5',
    effort: 'extra',
    timeout: 'none',
    assembly: 'assembly.3dm',
    parts: ['3d-components/mount.3dm', '3d-components/housing.3dm'],
  });
  assert.equal(
    text,
    [
      '# Assembly Report',
      '',
      HOW_TO,
      '',
      '- ai-tool: claude',
      '- model: opus5.5',
      '- effort: extra',
      '- timeout: none',
      '- process: fdm',
      '- assembly: assembly.3dm',
      '',
      PROCESS_NOTE,
      '',
      ...HINTS,
      '()-> The parts of assembly.3dm: 3d-components/mount.3dm, 3d-components/housing.3dm',
      '',
      EXAMPLE,
    ].join('\n'),
  );
  assert.equal(REPORT_FILE_NAME, 'assembly-report.md');
});

test('a new report with nothing known: empty lines, a note on the assembly, and the time limit none', () => {
  const text = reportFileText({});
  assert.equal(
    text,
    [
      '# Assembly Report',
      '',
      HOW_TO,
      '',
      '- ai-tool:',
      '- model:',
      '- effort:',
      '- timeout: none',
      '- process: fdm',
      '- assembly:',
      '',
      PROCESS_NOTE,
      '',
      ...HINTS,
      '()-> No Rhino model was found in this folder. Write the assembly\'s model after "assembly:", for example assembly.3dm.',
      '',
      EXAMPLE,
    ].join('\n'),
  );
});

test('the note on the parts also counts the ones outside the folder', () => {
  const note = (values) => reportFileText({ assembly: 'assembly.3dm', ...values }).split('\n').find((line) => line.startsWith('()-> The parts'));
  assert.equal(note({ parts: [] }), undefined);
  assert.equal(note({ parts: ['mount.3dm'], partsElsewhere: 1 }), '()-> The parts of assembly.3dm: mount.3dm. One more lies outside this folder, where a run changes nothing');
  assert.equal(note({ parts: ['mount.3dm', 'lid.3dm'], partsElsewhere: 3 }), '()-> The parts of assembly.3dm: mount.3dm, lid.3dm. 3 more lie outside this folder, where a run changes nothing');
  assert.equal(note({ parts: [], partsElsewhere: 2 }), '()-> The parts of assembly.3dm: 2 more lie outside this folder, where a run changes nothing');
});

test('a new report reads back as it was meant: its settings, no entry, and no line that ends in a space', () => {
  const values = { aiTool: 'copilot', model: 'sonnet', effort: 'medium', timeout: '600', process: 'resin', assembly: 'desk display.3dm', parts: ['parts/mount.3dm'] };
  const text = reportFileText(values);
  const read = parseReport(text);

  assert.deepEqual(read.problems, []);
  assert.deepEqual(read.notes, []);
  assert.deepEqual(read.entries, []);
  assert.deepEqual(read.context, []);
  assert.deepEqual(
    Object.fromEntries(Object.entries(read.settings).map(([name, setting]) => [name, setting.value])),
    { aiTool: 'copilot', model: 'sonnet', effort: 'medium', timeout: '600', process: 'resin', assembly: 'desk display.3dm' },
  );
  assert.deepEqual(linesThatReadBackDifferently(text, values), []);
  assert.doesNotMatch(text, /[ \t]\n/);
  assert.match(text, /[^\n]\n$/);

  // A process line that reads back otherwise is named.
  assert.deepEqual(linesThatReadBackDifferently(reportFileText({ process: 'resin' }), { process: 'fdm' }), ['process']);
  assert.match(reportFileText({}), /\n- process: fdm\n/);

  // An empty report says so when it is read: it names no assembly yet.
  assert.deepEqual(linesThatReadBackDifferently(reportFileText({}), {}), []);
  assert.equal(parseReport(reportFileText({})).problems.length, 1);
});

test('a value that would not read back is told by its key', () => {
  const values = { model: '"quoted"', assembly: "'assembly.3dm'" };
  assert.deepEqual(linesThatReadBackDifferently(reportFileText(values), values), ['model', 'assembly']);
});

// ---- the links of an assembly, read from the model -----------------------------------------------------------------

// The package is an optional dependency. Without it the tests that read a model are skipped.
let rhino = null;
try {
  rhino = await loadRhino3dm({ toolDir: TOOL_DIR, file: 'assembly.3dm' });
} catch (error) {
  if (!(error instanceof ToolError)) throw error;
}
const withRhino = { skip: rhino === null ? 'rhino3dm is not installed' : false };

test('the links of an assembly: each linked block with its file and the places it is put at', withRhino, () => {
  const bytes = makeAssembly(
    rhino,
    [
      { block: 'mount.3dm', file: '/projects/desk-display/parts/mount.3dm', description: 'List Modeling import: parts/mount.3dm', layer: 'Mount', name: 'Mount' },
      { block: 'housing', file: '/projects/desk-display/parts/housing.3dm', layer: 'Housing', move: [0.5, -1.25, 2] },
    ],
    { embedded: 1, loose: 2 },
  );
  const read = readAssemblyLinks(bytes, rhino);

  assert.equal(read.units, 'inches');
  assert.equal(read.tolerance > 0, true);
  // A block that is not linked and an object that is no block are counted, not listed.
  assert.equal(read.others, 3);
  assert.deepEqual(read.links, [
    {
      block: 'mount.3dm',
      file: '/projects/desk-display/parts/mount.3dm',
      description: 'List Modeling import: parts/mount.3dm',
      placements: [{ layer: 'Mount', name: 'Mount', xform: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0]] }],
    },
    {
      block: 'housing',
      file: '/projects/desk-display/parts/housing.3dm',
      description: '',
      placements: [{ layer: 'Housing', name: '', xform: [[1, 0, 0, 0.5], [0, 1, 0, -1.25], [0, 0, 1, 2]] }],
    },
  ]);
});

test('a file that is no Rhino model cannot be read for links', withRhino, () => {
  assert.throws(() => readAssemblyLinks(Buffer.from('not a model'), rhino));
});
