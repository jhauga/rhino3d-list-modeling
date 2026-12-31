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
  checkOutputs,
  checkWrites,
  findBase,
  findPaths,
  isInside,
  linesThatReadBackDifferently,
  linkedFile,
  parseReport,
  problemLines,
  reportFileText,
  scriptPath,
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

// ---- the lines of a size loop: path, status, do, script, script-name and the parts to size ------------------

test('path, status, do, script and script-name are settings, read in any case and in each spelling', () => {
  const read = parseReport(
    [
      '# Assembly Report',
      '',
      '- Path: "C:\\Projects\\Acme Enclosure\\"',
      '- STATUS: Reset',
      '- do: 3D Printing',
      '- Script: yes',
      '- script_name: Rebuild.CMD',
      '- assembly: enclosure.3dm',
      '- goal: Fit 3d printed assembly',
    ].join('\n'),
  );
  assert.deepEqual(read.problems, []);
  assert.deepEqual(read.notes, []);
  assert.deepEqual(read.settings.path, { value: 'C:\\Projects\\Acme Enclosure\\', line: 3 });
  assert.deepEqual(read.settings.status, { value: 'reset', line: 4 });
  assert.deepEqual(read.settings.do, { value: '3d-printing', line: 5 });
  assert.deepEqual(read.settings.script, { value: 'true', line: 6, on: true });
  assert.deepEqual(read.settings.scriptName, { value: 'Rebuild.CMD', line: 7, kind: 'cmd' });

  const value = (line, name) => parseReport(`- assembly: a.3dm\n${line}\n- script: true\n`).settings[name];
  for (const word of ['3d-printing', '3d-print', '3dprinting', '3d printing', 'printing', '3D_Printing']) assert.equal(value(`- do: ${word}`, 'do').value, '3d-printing', word);
  for (const word of ['reset', 'Open', 'RESOLVED']) assert.equal(value(`- status: ${word}`, 'status').value, word.toLowerCase(), word);
  const script = (line) => parseReport(`- assembly: a.3dm\n${line}\n`).settings.script;
  assert.deepEqual(script('- script: false'), { value: 'false', line: 2, on: false });
  assert.deepEqual(script('- script: No'), { value: 'false', line: 2, on: false });
  assert.deepEqual(script('- script: TRUE'), { value: 'true', line: 2, on: true });
  assert.deepEqual(value('- script-name: rebuild', 'scriptName'), { value: 'rebuild', line: 2, kind: 'sh' });
  assert.deepEqual(value('- script-name: tools/rebuild.sh', 'scriptName'), { value: 'tools/rebuild.sh', line: 2, kind: 'sh' });
  assert.deepEqual(value('- script-name: "rebuild parts.bat"', 'scriptName'), { value: 'rebuild parts.bat', line: 2, kind: 'cmd' });

  // A report with none of these lines has none of them, and nothing to size.
  const plain = parseReport(report(['- master: parts/mount.3dm']));
  assert.deepEqual(Object.keys(plain.settings), ['assembly']);
  assert.equal(plain.sizing, null);
});

test('an unknown status, do, script or script-name is a problem, and script-name without script: true is a note', () => {
  const read = parseReport(
    ['- assembly: a.3dm', '- status: done', '- do: painting', '- script: maybe', '- script-name: rebuild.ps1', '- do:'].join('\n'),
  );
  assert.deepEqual(problemLines(read.problems), [
    'line 2: "status" takes reset, open or resolved, not "done".',
    'line 4: "script" takes true or false (also yes or no), not "maybe".',
    'line 5: "script-name" takes a name that ends in .bat, .cmd or .sh, or no ending, not "rebuild.ps1".',
    'line 6: "do" at the outer level of a report takes 3d-printing, not "". A "do" of an entry is nested under its master.',
  ]);
  assert.deepEqual(read.notes, ['line 6: "do" is written again; this later one is used.', 'line 5: "script-name" is used with "script: true" only.']);
  assert.equal(read.sizing, null);

  // The "do" of an entry is nested under its master and stays the entry's.
  const entry = parseReport(report(['- master: parts/mount.3dm', '  - do: take the tab off']));
  assert.deepEqual(entry.problems, []);
  assert.equal(entry.settings.do, undefined);
  assert.equal(entry.entries[0].dos[0].text, 'take the tab off');
});

test('the simplest form: do: 3d-printing and a goal, and no part named, sizes every part of the assembly', () => {
  const text = ['# Assembly Report', '', '- do: 3d-printing', '- script: true', '- ai-tool: claude', '- assembly: enclosure.3dm', '- process: fdm', '- goal: Fit 3d printed assembly'];
  const read = parseReport(text.join('\n'));
  assert.deepEqual(read.problems, []);
  assert.deepEqual(read.notes, []);
  assert.equal(read.settings.goal.value, 'Fit 3d printed assembly');
  assert.equal(read.settings.printedParts, undefined);
  assert.deepEqual(read.sizing, { form: 'all', defaultMaterial: 'pla', parts: [], notes: [], postProcess: [], lines: [] });

  // On resin, a part with no material is resin.
  assert.equal(parseReport([...text, '- process: resin'].join('\n')).sizing.defaultMaterial, 'resin');
});

test('with do: 3d-printing, parts under the goal are parts to size, with a material or not and remarks in round brackets', () => {
  const read = parseReport(
    [
      '# Assembly Report',
      '',
      '- do: 3d-printing',
      '- assembly: enclosure.3dm',
      '- goal: Fit 3d printed assembly',
      '  - parts/base.3dm: petg',
      '  - parts/lid.3dm',
      '  - parts/knob.3dm: tpu (soft grip)',
      '  - "parts/side panel.3dm": PLA+ (the wide one)',
      '  - parts/foot.3dm (the left one): [filament]',
      '  - every part keeps its screws',
      '  - NOTE: keep `parts/lid.3dm` flush',
    ].join('\n'),
  );
  assert.deepEqual(read.problems, []);
  assert.deepEqual(read.notes, []);
  assert.equal(read.settings.goal.value, 'Fit 3d printed assembly\n- every part keeps its screws\n- NOTE: keep `parts/lid.3dm` flush');
  const bare = { parent: null, notes: [], postProcess: [], lines: [], list: null };
  assert.deepEqual(read.sizing.parts, [
    { written: 'parts/base.3dm', material: 'petg', materialGiven: true, line: 6, ...bare },
    { written: 'parts/lid.3dm', material: 'pla', materialGiven: false, line: 7, ...bare },
    { written: 'parts/knob.3dm', material: 'tpu', materialGiven: true, line: 8, ...bare },
    { written: 'parts/side panel.3dm', material: 'pla', materialGiven: true, line: 9, ...bare },
    { written: 'parts/foot.3dm', material: 'pla', materialGiven: false, line: 10, ...bare },
  ]);
  assert.equal(read.sizing.form, 'named');
  // The parts to size are the printed parts the entries are told of; the rest are bought.
  assert.deepEqual(read.settings.printedParts, {
    value: '',
    line: 5,
    none: false,
    parts: read.sizing.parts.map(({ written, material, line }) => ({ written, material, line })),
  });

  // Without do: 3d-printing they stay words of the goal, with a note.
  const words = parseReport(['- assembly: enclosure.3dm', '- goal: Fit 3d printed assembly', '  - parts/base.3dm: petg', '  - parts/lid.3dm'].join('\n'));
  assert.equal(words.settings.goal.value, 'Fit 3d printed assembly\n- parts/base.3dm: petg\n- parts/lid.3dm');
  assert.deepEqual(words.notes, ['line 3: the goal names parts; add "- do: 3d-printing" to size these parts. Without it they are words of the goal.']);
  assert.equal(words.sizing, null);
  assert.equal(words.settings.printedParts, undefined);
});

// The owner's kind of report, in placeholder words: a chain of parts nested by Fits, with notes and a post process line.
const NESTED = [
  '# Assembly Report',
  '',
  '- path: "C:\\Projects\\acme-enclosure"',
  '- status: reset',
  '- do: 3d-printing',
  '- output: "lists\\"',
  '- script: true',
  '- script-name: rebuild.bat',
  '- ai-tool: claude',
  '- model: opus5.5',
  '- effort: high',
  '- timeout: none',
  '- assembly: enclosure.3dm',
  '- process: fdm',
  '- goal: Every printed part fits the parts it touches once printed; bought parts keep their size.',
  '- printed parts:',
  '  - parts/sleeve.3dm: tpu',
  '    - NOTE: Ignore the cable of `parts/board.3dm`',
  '    - NOTE: Ignore screws, fasteners, or `thread` parts',
  '    - Fits:',
  '      - parts/shell.3dm: pla',
  '        - Fits:',
  '          - parts/tray.3dm: pla',
  '            - Post Process: holes for M3 heat-set inserts',
].join('\n');

test('nested printed parts: Fits gives each part the part it fits inside, and its NOTE and Post Process lines stay with it', () => {
  const read = parseReport(NESTED);
  assert.deepEqual(read.problems, []);
  assert.deepEqual(read.notes, []);
  assert.deepEqual(read.sizing, {
    form: 'named',
    defaultMaterial: 'pla',
    parts: [
      {
        written: 'parts/sleeve.3dm',
        material: 'tpu',
        materialGiven: true,
        line: 17,
        parent: null,
        notes: [
          { text: 'Ignore the cable of `parts/board.3dm`', line: 18 },
          { text: 'Ignore screws, fasteners, or `thread` parts', line: 19 },
        ],
        postProcess: [],
        lines: [],
        list: null,
      },
      { written: 'parts/shell.3dm', material: 'pla', materialGiven: true, line: 21, parent: 'parts/sleeve.3dm', notes: [], postProcess: [], lines: [], list: null },
      {
        written: 'parts/tray.3dm',
        material: 'pla',
        materialGiven: true,
        line: 23,
        parent: 'parts/shell.3dm',
        notes: [],
        postProcess: [{ text: 'holes for M3 heat-set inserts', line: 24 }],
        lines: [],
        list: null,
      },
    ],
    notes: [],
    postProcess: [],
    lines: [],
  });
  assert.deepEqual(read.settings.printedParts.parts, [
    { written: 'parts/sleeve.3dm', material: 'tpu', line: 17 },
    { written: 'parts/shell.3dm', material: 'pla', line: 21 },
    { written: 'parts/tray.3dm', material: 'pla', line: 23 },
  ]);
  assert.equal(read.settings.path.value, 'C:\\Projects\\acme-enclosure');
  assert.equal(read.settings.output.value, 'lists\\');
  assert.deepEqual(read.entries, []);
  assert.deepEqual(read.context, []);
});

test('under a printed part: a list, other lines, words, a NOTE that goes on in bullets, and lines right under printed parts for every part', () => {
  const read = parseReport(
    [
      '- assembly: enclosure.3dm',
      '- do: 3d-printing',
      '- printed parts:',
      '  - NOTE: every printed part is black',
      '  - Post Process: sand the faces that show',
      '  - layer height: 0.2 mm',
      '  - parts/shell.3dm',
      '    - list: lists/shell-start.md',
      '    - wall: at least 1.6 mm',
      '    - keep the lip as it is',
      '    - note: ignore',
      '      - the cable',
      '      - the screws',
      '    - parts/tray.3dm: petg',
      '  - Fits:',
      '    - parts/clip.3dm: nylon',
    ].join('\n'),
  );
  assert.deepEqual(problemLines(read.problems), []);
  assert.deepEqual(read.notes, [
    'line 14: parts/tray.3dm is nested right under parts/shell.3dm; it is read as a part that fits inside it, as under "Fits:".',
    'line 15: "Fits:" right under "printed parts" belongs to no part; the parts under it are read as parts of their own.',
  ]);
  const [shell, tray, clip] = read.sizing.parts;
  assert.deepEqual(shell, {
    written: 'parts/shell.3dm',
    material: 'pla',
    materialGiven: false,
    line: 7,
    parent: null,
    notes: [{ text: 'ignore\n- the cable\n- the screws', line: 11 }],
    postProcess: [],
    lines: [
      { key: 'wall', text: 'at least 1.6 mm', line: 9 },
      { key: '', text: 'keep the lip as it is', line: 10 },
    ],
    list: { written: 'lists/shell-start.md', line: 8 },
  });
  assert.equal(tray.parent, 'parts/shell.3dm');
  assert.equal(tray.material, 'petg');
  assert.equal(clip.parent, null);
  assert.deepEqual(read.sizing.notes, [{ text: 'every printed part is black', line: 4 }]);
  assert.deepEqual(read.sizing.postProcess, [{ text: 'sand the faces that show', line: 5 }]);
  assert.deepEqual(read.sizing.lines, [{ key: 'layer height', text: '0.2 mm', line: 6 }]);
});

test('with do: 3d-printing a part needs no material, a part named twice with two materials is a problem, and else it is read once', () => {
  const read = parseReport(
    [
      '- assembly: enclosure.3dm',
      '- do: 3d-printing',
      '- process: resin',
      '- goal: fit them',
      '  - parts/lid.3dm',
      '  - parts/base.3dm: asa',
      '- printed parts:',
      '  - parts/base.3dm: abs',
      '    - Fits:',
      '      - parts/knob.3dm',
      '  - parts/lid.3dm: petg',
      '    - NOTE: the lid is thin',
      '  - parts/stand.3dm:',
      '  - parts/foot.3dm: wood',
      '  - lid: pla',
      '  - parts/knob.3dm: resin',
    ].join('\n'),
  );
  assert.deepEqual(problemLines(read.problems), [
    'line 6: parts/base.3dm is named twice with two materials: abs on line 8 and asa on line 6. Name it once.',
    'line 14: the material "wood" of parts/foot.3dm is not known. Write pla, petg, abs, asa, tpu, nylon or resin.',
    'line 15: "lid: pla" under "printed parts" is not a part with its material. Write each one as "<part>.3dm: <material>", with pla, petg, abs, asa, tpu, nylon or resin.',
  ]);
  assert.deepEqual(read.notes, [
    'line 16: parts/knob.3dm is also named on line 10; it is read once.',
    'line 5: parts/lid.3dm is also named on line 11; it is read once, as written under "printed parts".',
  ]);
  assert.deepEqual(
    read.sizing.parts.map((part) => [part.written, part.material, part.materialGiven, part.line, part.parent, part.notes.length]),
    [
      ['parts/base.3dm', 'abs', true, 8, null, 0],
      ['parts/knob.3dm', 'resin', true, 10, 'parts/base.3dm', 0],
      ['parts/lid.3dm', 'petg', true, 11, null, 1],
      ['parts/stand.3dm', 'resin', false, 13, null, 0],
    ],
  );
});

test('without do: 3d-printing the printed parts read as before, and the lines under them are noted once', () => {
  const read = parseReport(
    ['- assembly: a.3dm', '- printed parts:', '  - parts/sleeve.3dm: tpu', '    - NOTE: ignore the cable', '    - Fits:', '      - parts/shell.3dm: pla', '  - parts/stand.3dm'].join('\n'),
  );
  assert.equal(read.sizing, null);
  assert.deepEqual(read.settings.printedParts.parts, [
    { written: 'parts/sleeve.3dm', material: 'tpu', line: 3 },
    { written: 'parts/shell.3dm', material: 'pla', line: 6 },
  ]);
  assert.deepEqual(problemLines(read.problems), [
    'line 7: parts/stand.3dm under "printed parts" has no material. Write it as "parts/stand.3dm: pla", with pla, petg, abs, asa, tpu, nylon or resin.',
  ]);
  assert.deepEqual(read.notes, [
    'line 4: the NOTE, Fits, Post Process and other lines under "printed parts" are read by "- do: 3d-printing" only; without it the parts are printed parts and the lines are not used.',
  ]);
});

test('printed parts: none with do: 3d-printing sizes nothing, with a note', () => {
  const read = parseReport('- assembly: a.3dm\n- do: 3d-printing\n- printed parts: none\n');
  assert.deepEqual(read.problems, []);
  assert.deepEqual(read.notes, ['line 3: "printed parts" says none, so "do: 3d-printing" sizes no part.']);
  assert.deepEqual([read.sizing.form, read.sizing.parts], ['named', []]);
});

test('output may name the list file of a part in the bullets nested under it', () => {
  const read = parseReport(
    [
      '- assembly: a.3dm',
      '- output: lists',
      '  - parts/panel.3dm: panel-start.md',
      '  - "parts/side panel.3dm": "side panel.md"',
      '  - parts/panel.3dm: panel-list.md',
      '  - parts/knob.3dm: knob.txt',
      '  - parts/lid.3dm:',
      '  - every other part',
    ].join('\n'),
  );
  assert.deepEqual(read.settings.output, {
    value: 'lists',
    line: 2,
    parts: [
      { written: 'parts/side panel.3dm', list: 'side panel.md', line: 4 },
      { written: 'parts/panel.3dm', list: 'panel-list.md', line: 5 },
    ],
  });
  assert.deepEqual(read.notes, ['line 5: parts/panel.3dm is named again under "output"; this later one is used.']);
  assert.deepEqual(problemLines(read.problems), [
    'line 6: the list file "knob.txt" of parts/knob.3dm under "output" does not end in .md.',
    'line 7: parts/lid.3dm under "output" has no list file. Write its name after the colon, ending in .md.',
    'line 8: "every other part" under "output" is not a part with its list file. Write each one as "<part>.3dm: <list file>.md".',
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

test('a part to size is looked for as a master is, and must be a part the assembly places', (t) => {
  const { work, job, machine } = tree(t, ['job/enclosure.3dm', 'job/parts/sleeve.3dm', 'job/parts/shell.3dm', 'job/parts/spare.3dm', 'job/parts/old.3dm', 'shared/tray.3dm']);
  const placed = [{ layer: 'Parts', name: '', xform: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0]] }];
  const linksOf = () => ({
    links: [
      { block: 'sleeve', file: path.join(job, 'parts', 'sleeve.3dm'), placements: placed },
      // Linked from a folder that was copied since: found by its name.
      { block: 'shell', file: path.join(work, 'elsewhere', 'parts', 'shell.3dm'), placements: placed },
      { block: 'tray', file: path.join(work, 'shared', 'tray.3dm'), placements: placed },
      { block: 'old', file: path.join(job, 'parts', 'old.3dm'), placements: [] },
    ],
  });
  const text = [
    '- assembly: enclosure.3dm',
    '- do: 3d-printing',
    '- printed parts:',
    '  - parts/sleeve.3dm: tpu',
    '    - list: lists/sleeve-start.md',
    '  - parts/shell.3dm: pla',
    '  - shared/tray.3dm: pla',
    '  - parts/spare.3dm: pla',
    '  - parts/old.3dm: pla',
    '  - parts/gone.3dm: pla',
  ].join('\n');
  const found = findPaths(parseReport(text), { ...machine, linksOf });

  assert.deepEqual(
    found.sizing.parts.map((part) => [part.written, part.path]),
    [
      ['parts/sleeve.3dm', path.join(job, 'parts', 'sleeve.3dm')],
      ['parts/shell.3dm', path.join(job, 'parts', 'shell.3dm')],
      ['shared/tray.3dm', path.join(work, 'shared', 'tray.3dm')],
      ['parts/spare.3dm', path.join(job, 'parts', 'spare.3dm')],
      ['parts/old.3dm', path.join(job, 'parts', 'old.3dm')],
      ['parts/gone.3dm', null],
    ],
  );
  assert.deepEqual(problemLines(found.problems), [
    'line 8: parts/spare.3dm is not one of the parts enclosure.3dm places, and only those are sized. Place it in the assembly, or take it out of the report.',
    'line 9: parts/old.3dm is not one of the parts enclosure.3dm places, and only those are sized. Place it in the assembly, or take it out of the report.',
    `line 10: parts/gone.3dm was not found. It was looked for in ${job}, ${work}.`,
  ]);
  assert.deepEqual(found.sizing.parts[0].list, { written: 'lists/sleeve-start.md', line: 5, path: null });
  assert.deepEqual(problemLines(found.listProblems), [`line 5: the list lists/sleeve-start.md was not found (${path.join(job, 'lists', 'sleeve-start.md')}).`]);

  // Without do: 3d-printing nothing is sized, and nothing more is looked for.
  assert.equal(findPaths(parseReport(text.replace('- do: 3d-printing\n', '')), { ...machine, linksOf }).sizing, null);
});

// ---- path: the folder every relative path starts from, by the rules of each system -----------------------

// A file system of another machine: the files given (and the folders that hold them), and links
// from one folder to another. Every path given is complete, in the words of `platform`.
function machineOf(platform, { files = [], folders = [], links = {}, homedir }) {
  const paths = platform === 'win32' ? path.win32 : path.posix;
  const key = (file) => (platform === 'linux' ? paths.resolve(file) : paths.resolve(file).toLowerCase());
  const real = (file) => {
    let full = paths.resolve(file);
    for (const [link, target] of Object.entries(links)) {
      const relative = paths.relative(link, full);
      if (relative === '' || (!relative.startsWith('..') && !paths.isAbsolute(relative))) full = paths.join(target, relative);
    }
    return full;
  };
  const fileSet = new Set(files.map((file) => key(real(file))));
  const folderSet = new Set();
  for (const start of [...files.map((file) => paths.dirname(real(file))), ...folders.map(real)]) {
    for (let folder = start; ; folder = paths.dirname(folder)) {
      folderSet.add(key(folder));
      if (paths.dirname(folder) === folder) break;
    }
  }
  const fake = {
    statSync(file) {
      const found = key(real(file));
      if (fileSet.has(found)) return { isFile: () => true, isDirectory: () => false };
      if (folderSet.has(found)) return { isFile: () => false, isDirectory: () => true };
      throw Object.assign(new Error(`ENOENT: ${file}`), { code: 'ENOENT' });
    },
    realpathSync(file) {
      fake.statSync(file);
      return real(file);
    },
    existsSync(file) {
      try {
        fake.statSync(file);
        return true;
      } catch {
        return false;
      }
    },
  };
  return { fs: fake, homedir, platform, paths };
}

test('path: complete, from the folder of the report, from the home folder, quoted, with a separator at the end, on Windows and elsewhere', () => {
  const windows = machineOf('win32', { folders: ['C:\\Projects\\acme-enclosure', 'C:\\Projects\\model', 'C:\\Users\\jane\\acme', '\\\\server\\share\\acme'], homedir: 'C:\\Users\\jane' });
  const linux = machineOf('linux', { folders: ['/home/jane/acme-enclosure', '/home/jane/model'], homedir: '/home/jane' });
  const base = (machine, reportFolder, written) => findBase(parseReport(`- assembly: a.3dm\n- path: ${written}\n`), { ...machine, reportFolder });

  for (const [written, folder] of [
    ['"C:\\Projects\\acme-enclosure"', 'C:\\Projects\\acme-enclosure'],
    ['"C:\\Projects\\acme-enclosure\\"', 'C:\\Projects\\acme-enclosure'],
    ['C:/Projects/acme-enclosure/', 'C:\\Projects\\acme-enclosure'],
    ['..\\model', 'C:\\Projects\\model'],
    ['~\\acme', 'C:\\Users\\jane\\acme'],
    ['~/acme', 'C:\\Users\\jane\\acme'],
    ['\\\\server\\share\\acme', '\\\\server\\share\\acme'],
  ]) {
    assert.deepEqual(base(windows, 'C:\\Projects\\notes', written), { folder, line: 2, wanted: null, problems: [] }, written);
  }
  for (const [written, folder] of [
    ['/home/jane/acme-enclosure', '/home/jane/acme-enclosure'],
    ["'/home/jane/acme-enclosure/'", '/home/jane/acme-enclosure'],
    ['~/acme-enclosure', '/home/jane/acme-enclosure'],
    ['../model', '/home/jane/model'],
    // A report written on Windows may part its folders with backslashes.
    ['..\\model', '/home/jane/model'],
  ]) {
    assert.deepEqual(base(linux, '/home/jane/notes', written), { folder, line: 2, wanted: null, problems: [] }, written);
  }

  // Without a path line, the folder of the report.
  assert.deepEqual(findBase(parseReport('- assembly: a.3dm\n'), { ...linux, reportFolder: '/home/jane/notes' }), { folder: '/home/jane/notes', line: 0, wanted: null, problems: [] });
});

test('a path written for the other system, a folder that is not there, a file and an empty path are problems, and the folder of the report stands in', () => {
  const linux = machineOf('linux', { files: ['/home/jane/acme/notes.txt'], folders: ['/home/jane/acme'], homedir: '/home/jane' });
  const mac = machineOf('darwin', { folders: ['/Users/jane/acme'], homedir: '/Users/jane' });
  const windows = machineOf('win32', { folders: ['C:\\Projects\\acme'], homedir: 'C:\\Users\\jane' });
  const problemOf = (machine, written, reportFolder) => {
    const found = findBase(parseReport(`- assembly: a.3dm\n- path: ${written}\n`), { ...machine, reportFolder });
    assert.equal(found.folder, reportFolder, written);
    assert.equal(found.line, 0, written);
    return problemLines(found.problems);
  };

  assert.deepEqual(problemOf(linux, '"C:\\Projects\\acme-enclosure"', '/home/jane/acme'), [
    'line 2: "path" (C:\\Projects\\acme-enclosure) is a Windows path (it starts with a drive letter or \\\\server), and this machine (Linux) reads paths by its own rules. Write a path of this machine.',
  ]);
  assert.deepEqual(problemOf(mac, '\\\\server\\share\\acme', '/Users/jane/acme'), [
    'line 2: "path" (\\\\server\\share\\acme) is a Windows path (it starts with a drive letter or \\\\server), and this machine (macOS) reads paths by its own rules. Write a path of this machine.',
  ]);
  assert.deepEqual(problemOf(linux, '../gone', '/home/jane/acme'), ['line 2: the folder of "path" is not there: /home/jane/gone.']);
  assert.deepEqual(problemOf(linux, 'notes.txt', '/home/jane/acme'), [
    'line 2: "path" names a file (/home/jane/acme/notes.txt); it takes the folder every relative path of the report starts from.',
  ]);
  assert.deepEqual(problemOf(linux, '""', '/home/jane/acme'), [
    'line 2: "path" has no folder. Write the folder every relative path of the report starts from, or take the line out.',
  ]);
  // On Windows a path of Linux or macOS is a path from the root of the drive: told as such when it is not there.
  assert.deepEqual(problemOf(windows, '/home/jane/acme-enclosure', 'C:\\Projects\\acme'), [
    'line 2: the folder of "path" is not there: C:\\home\\jane\\acme-enclosure. It reads like a path of Linux or macOS, and this machine (Windows) reads paths by its own rules.',
  ]);
  assert.equal(findBase(parseReport('- assembly: a.3dm\n- path: ../gone\n'), { ...linux, reportFolder: '/home/jane/acme' }).wanted, '/home/jane/gone');
});

test('with a path line every relative path is looked for in the folder of path only, on Windows and elsewhere', () => {
  const text = (pathLine) =>
    [
      '- assembly: enclosure.3dm',
      pathLine,
      '- output: lists',
      '- master: parts/shell.3dm',
      '  - list: lists/shell-start.md',
      '  - affected parts:',
      '    - tray.3dm',
      '- master: notes-only.3dm',
    ].join('\n');

  const linux = machineOf('linux', {
    files: ['/home/jane/acme/enclosure.3dm', '/home/jane/acme/parts/shell.3dm', '/home/jane/acme/parts/tray.3dm', '/home/jane/acme/lists/shell-start.md', '/home/jane/notes/notes-only.3dm', '/home/jane/notes/enclosure.3dm'],
    homedir: '/home/jane',
  });
  const report = parseReport(text('- path: ~/acme'));
  const base = findBase(report, { ...linux, reportFolder: '/home/jane/notes' });
  const found = findPaths(report, { ...linux, reportFolder: '/home/jane/notes', cwd: '/home/jane/notes', base });
  assert.equal(found.assembly.path, '/home/jane/acme/enclosure.3dm');
  assert.equal(found.output.path, '/home/jane/acme/lists');
  assert.deepEqual(found.entries.map((entry) => entry.masterPath), ['/home/jane/acme/parts/shell.3dm', null]);
  assert.equal(found.entries[0].masterList.path, '/home/jane/acme/lists/shell-start.md');
  assert.deepEqual(found.entries[0].parts.map((part) => [part.path, part.place]), [['/home/jane/acme/parts/tray.3dm', "the master's folder"]]);
  // The report's own folder and the current folder are no places any more.
  assert.deepEqual(problemLines(found.problems), ['line 8: notes-only.3dm was not found. It was looked for in /home/jane/acme.']);

  const windows = machineOf('win32', {
    files: ['C:\\Projects\\Acme\\enclosure.3dm', 'C:\\Projects\\Acme\\parts\\shell.3dm', 'C:\\Projects\\Acme\\parts\\tray.3dm', 'C:\\Projects\\Acme\\lists\\shell-start.md'],
    homedir: 'C:\\Users\\jane',
  });
  const winReport = parseReport(text('- path: "C:\\Projects\\Acme\\"'));
  const winBase = findBase(winReport, { ...windows, reportFolder: 'D:\\Notes' });
  const winFound = findPaths(winReport, { ...windows, reportFolder: 'D:\\Notes', cwd: 'D:\\Work', base: winBase });
  assert.equal(winFound.assembly.path, 'C:\\Projects\\Acme\\enclosure.3dm');
  assert.equal(winFound.entries[0].masterPath, 'C:\\Projects\\Acme\\parts\\shell.3dm');
  assert.deepEqual(problemLines(winFound.problems), ['line 8: notes-only.3dm was not found. It was looked for in C:\\Projects\\Acme.']);
});

test('a path of another system in a report is told as such, wherever it is written', () => {
  const linux = machineOf('linux', { files: ['/home/jane/acme/enclosure.3dm'], homedir: '/home/jane' });
  const report = parseReport(
    [
      '- assembly: enclosure.3dm',
      '- output: D:\\Lists',
      '- master: C:\\Projects\\acme\\parts\\shell.3dm',
      '  - list: C:\\Projects\\acme\\shell.md',
      '  - affected parts:',
      '    - \\\\server\\share\\tray.3dm',
    ].join('\n'),
  );
  const found = findPaths(report, { ...linux, reportFolder: '/home/jane/acme', cwd: '/home/jane/acme' });
  const foreign = 'is a Windows path (it starts with a drive letter or \\\\server), and this machine (Linux) reads paths by its own rules. Write a path of this machine.';
  assert.deepEqual(problemLines(found.problems), [
    `line 2: "output" (D:\\Lists) ${foreign}`,
    `line 3: C:\\Projects\\acme\\parts\\shell.3dm ${foreign}`,
    `line 6: \\\\server\\share\\tray.3dm ${foreign}`,
  ]);
  assert.deepEqual(problemLines(found.listProblems), [`line 4: the list C:\\Projects\\acme\\shell.md ${foreign}`]);

  // On Windows the same report reads, and a path of Linux that is not there is told as one.
  const windows = machineOf('win32', { files: ['C:\\Projects\\acme\\enclosure.3dm'], homedir: 'C:\\Users\\jane' });
  const posix = findPaths(parseReport('- assembly: enclosure.3dm\n- master: /home/jane/acme/parts/shell.3dm\n'), { ...windows, reportFolder: 'C:\\Projects\\acme', cwd: 'C:\\Projects\\acme' });
  assert.deepEqual(problemLines(posix.problems), [
    'line 2: /home/jane/acme/parts/shell.3dm was not found. It was looked for in C:\\home\\jane\\acme\\parts\\shell.3dm. It reads like a path of Linux or macOS, and this machine (Windows) reads paths by its own rules.',
  ]);
});

test('with a path line a run writes only inside the folder of path: the output folder, the named list files and the script', () => {
  const linux = machineOf('linux', {
    files: ['/home/jane/acme/enclosure.3dm', '/home/jane/acme/parts/panel.3dm', '/home/jane/real/acme/parts/lid.3dm'],
    folders: ['/home/jane/other'],
    // The folder of path is reached through a link, and its output folder is not there yet.
    links: { '/home/jane/acme': '/home/jane/real/acme' },
    homedir: '/home/jane',
  });
  const check = (lines, script = null) => {
    const report = parseReport(['- assembly: enclosure.3dm', '- path: ~/acme', ...lines].join('\n'));
    const base = findBase(report, { ...linux, reportFolder: '/home/jane/notes' });
    const found = findPaths(report, { ...linux, reportFolder: '/home/jane/notes', cwd: '/home/jane', base });
    return problemLines(checkOutputs(found, { fs: linux.fs, base, platform: 'linux', script: script ?? scriptPath(report, { base, homedir: '/home/jane', platform: 'linux' }) }));
  };

  assert.deepEqual(check(['- output: lists/round 2', '  - parts/panel.3dm: panel-list.md', '- script: true', '- script-name: tools/rebuild.sh']), []);
  assert.deepEqual(check(['- output: .']), []);
  assert.deepEqual(check(['- output: ../other', '  - parts/panel.3dm: ../other/panel.md', '- script: true', '- script-name: ../rebuild.sh']), [
    'line 3: the output folder /home/jane/other is outside the folder of path (/home/jane/acme), and a run writes only inside it.',
    'line 4: the list file /home/jane/other/panel.md is outside the folder of path (/home/jane/acme), and a run writes only inside it.',
    'line 6: the script /home/jane/rebuild.sh is outside the folder of path (/home/jane/acme), and a run writes only inside it.',
  ]);
  // The default name of the script lies in the folder of path.
  const report = parseReport('- assembly: enclosure.3dm\n- path: ~/acme\n- script: yes\n');
  const base = findBase(report, { ...linux, reportFolder: '/home/jane/notes' });
  assert.deepEqual(scriptPath(report, { base, homedir: '/home/jane', platform: 'linux' }), { file: '/home/jane/acme/assemblyReport.sh', name: 'assemblyReport.sh', kind: 'sh', line: 0, problem: null });
  assert.equal(scriptPath(report, { base, homedir: 'C:\\Users\\jane', platform: 'win32' }).name, 'assemblyReport.bat');
  assert.equal(scriptPath(parseReport('- assembly: a.3dm\n- script: no\n'), { base, homedir: '/home/jane', platform: 'linux' }), null);

  // Without a path line nothing is checked: the lists go where they went before.
  const plain = parseReport('- assembly: enclosure.3dm\n- output: ../other\n');
  const own = findBase(plain, { ...linux, reportFolder: '/home/jane/acme' });
  assert.deepEqual(checkOutputs(findPaths(plain, { ...linux, reportFolder: '/home/jane/acme', cwd: '/home/jane', base: own }), { fs: linux.fs, base: own, platform: 'linux' }), []);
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

// The notes on goal, printed parts, output, list, path, status, do, the parts to size and the
// script that follow it, each with a blank line after it.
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
  "()-> path: the folder every relative path of this file starts from, and the only folder a run writes in. Without it, that is this file's folder.",
  '',
  '()-> status: open, resolved or reset. reset moves what earlier runs wrote into .archive and starts over; a run writes open or resolved here.',
  '',
  '()-> do: 3d-printing sizes the printed parts so they fit together once printed, from the outside in, one step for each part, ' +
    'with the 3d-printing skill.',
  '',
  '()-> With do: 3d-printing, name no part to size every part of the assembly; nest "- <part>.3dm: <material>" bullets under goal ' +
    'to size only those; or nest them under printed parts, with "Fits:" over the parts that fit inside a part, and "NOTE:" and ' +
    '"Post Process:" lines under a part. A part with no material is PLA, or resin with process: resin.',
  '',
  '()-> script: true writes a script at path that rebuilds each part from its list, after a copy of each part is kept. ' +
    'script-name names it; without it, it is assemblyReport.bat on Windows and assemblyReport.sh elsewhere.',
  '',
  '()-> create-materials: true has the AI declare render materials in each list it writes and set them on its layers and parts. ' +
    'A render material is how a part looks in Rhino, not what it is printed from.',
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

// ---- create-materials ------------------------------------------------------------------------------

test('create-materials: the line reads true, yes, false and no, however its key is spelled, and any other word is a problem', () => {
  for (const key of ['create-materials', 'createMaterials', 'Create Materials', 'create_materials']) {
    const read = parseReport(`- assembly: a.3dm\n- ${key}: true\n`);
    assert.deepEqual(read.settings.createMaterials, { value: 'true', line: 2, on: true }, key);
    assert.deepEqual(read.problems, [], key);
  }
  for (const [word, on] of [['true', true], ['Yes', true], ['false', false], ['NO', false]]) {
    assert.equal(parseReport(`- assembly: a.3dm\n- create-materials: ${word}\n`).settings.createMaterials.on, on, word);
  }
  // Without the line nothing is set: a run then makes no material.
  assert.equal(parseReport('- assembly: a.3dm\n').settings.createMaterials, undefined);

  const wrong = parseReport('- assembly: a.3dm\n- create-materials: maybe\n');
  assert.deepEqual(wrong.problems, [{ line: 2, message: '"create-materials" takes true or false (also yes or no), not "maybe".' }]);
  assert.equal(wrong.settings.createMaterials.on, undefined);
});

test('a new report has a note on create-materials and no line that sets it', () => {
  const text = reportFileText({ aiTool: 'claude', assembly: 'assembly.3dm', parts: [] });
  assert.match(text, /\n\(\)-> create-materials: true has the AI declare render materials in each list it writes and set them on its layers and parts\. A render material is how a part looks in Rhino, not what it is printed from\.\n/);
  assert.doesNotMatch(text, /^- create-materials:/m);
  assert.equal(parseReport(text).settings.createMaterials, undefined);
});
