// The prompt of a resolve run: its sections and their order, the starting lists and what
// they build, the survey as text, how the views are named for each AI tool, and the
// prompts of a repair round and of the round after an answer gave up.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { parseReport } from '../src/assemblyReport.mjs';
import { EXIT, ToolError } from '../src/errors.mjs';
import { EXAMPLE_FILES, FIT_TEXT_FILE, MATERIALS_EXAMPLE_FILE, MATERIALS_LINES, MATERIALS_TEXT_FILE } from '../src/prompt.mjs';
import {
  FILLED_IN_BY_RHINO,
  IMPORT_PATH_RULE,
  PLACING_TEXT_FILE,
  RESOLVE_CLOSING_LINE,
  RESOLVE_GIVE_UP_CLOSING_LINE,
  RESOLVE_REPAIR_CLOSING_LINE,
  RESOLVE_TEXT_FILE,
  assemblyMayChange,
  buildResolvePrompt,
  buildResolveRepairPrompt,
  loadResolveReference,
  numberedLines,
  placingForResolve,
  shownPath,
} from '../src/resolvePrompt.mjs';
import { TOOL_DIR, tempDir, writeSample } from './helpers.mjs';

const REPOSITORY = path.resolve(TOOL_DIR, '..', '..');

// The folder of the report of these tests, in the form of this machine's paths.
const JOB = path.resolve(path.sep, 'projects', 'desk-display');
const file = (...names) => path.join(JOB, ...names);
const STAGING = path.resolve(path.sep, 'tmp', 'list-modeling-resolve-views');
const BOM = String.fromCharCode(0xfeff);

const REPORT_TEXT = [
  '# Assembly Report',
  '',
  '- assembly: assembly.3dm',
  '',
  '## Mount',
  '',
  '- master: parts/mount.3dm',
  '  - issue: outside walls length',
  '    - x-size: +0.015 each side',
  '  - affected parts:',
  '    - housing.3dm',
  '      - do: Extend the walls that meet the mount.',
  '',
  '## Housing',
  '',
  '- master: parts/housing.3dm',
  '  - issue: the button gives way to a slide switch',
  '  - affected parts:',
  '    - add: a small circuit board',
  '',
  '- master: parts/housing.3dm',
  '  - issue: the board sits too close to the display',
  '  - affected parts:',
  '    - unknown',
  '',
  '- master: parts/housing.3dm',
  '  - issue: the corner blocks are missing',
  '',
].join('\n');

const MOUNT_LIST = ['# Document', '', '- units: in', '', '# Element: Boolean', '', '## Back Shell', '', '- LayerName: Mount::back-shell', '- width: 5.1954', '- height: 1.28429', '- depth: 4.64631', ''].join('\n');

const solid = (name, layer, more = {}) => ({
  id: '11111111-2222-3333-4444-555555555555',
  layer,
  name,
  kind: 'brep',
  closed: true,
  box: [[-2.5977, 0.25429, 0], [2.5977, 1.538582, 4.64631]],
  volume: 3.678064543,
  faces: 50,
  rounds: [{ hole: true, radius: 0.05, axis: [0, 0, 1], faces: 2 }, { hole: false, radius: 0.133, axis: [0, 1, 0], faces: 10 }],
  ...more,
});

// What the script in Rhino answers to a survey of the mount and the housing, with what the
// starting list of the mount builds of it.
function survey({ views = true } = {}) {
  return {
    assembly: {
      units: 'inches',
      tolerance: 0.001,
      placements: [
        { block: 'mount.3dm', file: file('parts', 'mount.3dm'), linked: true, layer: 'Assembly::Mount', name: 'Mount', xform: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0]], box: [[-2.5977, -0.75, 0], [2.5977, 2.550431, 4.64631]] },
        { block: 'housing', file: file('parts', 'housing.3dm'), linked: true, layer: 'Default', name: '', xform: [[1, 0, 0, 0], [0, 0, -1, -0.529004433], [0, 1, 0, 1.006557976]], box: [[-2.4295, -0.617, 0.308], [2.4295, 0.617, 3.746252]] },
        { block: 'display.3dm', file: file('bought', 'display.3dm'), linked: true, layer: 'Assembly::Display', name: 'Display', xform: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 1.5]], box: null },
        { block: 'label', file: '', linked: false, layer: 'Assembly', name: '', xform: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0]], box: [[0, 0, 0], [1, 1, 0]] },
      ],
      objects: [solid('Motherboard', 'Assembly::Motherboard', { faces: 6, rounds: [], volume: 0.292949414, box: [[-1.9685, 0.05, 1.784252], [1.9685, 0.113, 2.965352]] })],
      list: '',
    },
    parts: {
      [file('parts', 'mount.3dm')]: {
        units: 'inches',
        tolerance: 0.001,
        layers: [{ path: 'Mount::back-shell', objects: 1 }, { path: 'Mount::screws', objects: 1 }],
        objects: [
          solid('', 'Mount::back-shell'),
          solid('Screw', 'Mount::screws', { kind: 'extrusion', hidden: true, locked: true, faces: undefined, volume: 0.002, rounds: [{ hole: false, radius: 0.043, axis: [0.7071, 0.7071, 0], faces: 1 }] }),
        ],
        count: 2,
        solids: 2,
        more: 0,
        coverage: {
          build: { errors: [], warnings: [], messages: [] },
          compare: {
            units: 'inches',
            counts: { same: 1, 'not built': 1 },
            objects: [
              { status: 'same', part: solid('', 'Mount::back-shell'), built: solid('Back Shell', 'Mount::back-shell'), extents: 0.0004, volumeChange: 0.00012, surface: 0.0006 },
              { status: 'not built', part: solid('Screw', 'Mount::screws', { box: [[0.1, 0.1, 0], [0.2, 0.2, 0.3]] }) },
            ],
          },
        },
      },
      [file('parts', 'housing.3dm')]: {
        units: 'millimeters',
        tolerance: 0.01,
        layers: [{ path: 'Housing', objects: 75 }],
        objects: [solid('Front Shell', 'Housing'), { id: '99999999-2222-3333-4444-555555555555', layer: 'Housing', name: '', kind: 'curve', closed: false, box: [[0, 0, 0], [1, 0, 0]] }],
        count: 75,
        solids: 1,
        more: 73,
      },
    },
    views: views ? ['assembly-perspective.png', 'assembly-top.png', 'assembly-front.png', 'assembly-right.png', 'master-perspective.png', 'master-front.png'].map((name) => path.join(STAGING, name)) : [],
    viewProblem: '',
  };
}

const REFERENCE = {
  resolve: '# Resolve\n\nWrite the lists.',
  syntax: '# Syntax\n\nOne line, one value.',
  examples: [{ name: 'bracket.md', text: '# Bracket' }],
  fit: '# Fits\n\nOne part keeps its size.',
  placing: '# Placing\n\nImport each part.',
};

// The parts of a prompt for one entry of the report above.
function partsFor(number, more = {}) {
  const report = parseReport(REPORT_TEXT);
  const entry = report.entries[number - 1];
  const master = file(...entry.master.written.split('/'));
  const named = entry.affected.parts.map((part) => ({ ...part, path: file('parts', part.written), place: "the master's folder" }));
  const changeable = [master, ...named.map((part) => part.path)];
  return {
    reference: REFERENCE,
    reportFolder: JOB,
    report: { fileName: 'assembly-report.md', text: REPORT_TEXT },
    entry: { ...entry, masterPath: master, parts: named },
    total: report.entries.length,
    assemblyPath: file('assembly.3dm'),
    survey: survey(),
    changeable,
    newPartFolder: file('parts'),
    starting: Object.fromEntries(changeable.map((part) => [part, part === file('parts', 'mount.3dm') ? { source: 'embedded', text: MOUNT_LIST } : { source: 'none', text: '' }])),
    files: 'open',
    done: [],
    process: 'none',
    ...more,
  };
}

const tags = (prompt) => [...prompt.matchAll(/^<([a-z_]+)[^>\n]*>$/gm)].map((match) => match[1]);
const section = (prompt, tag) => new RegExp(`^<${tag}[^>\\n]*>\\n([\\s\\S]*?)\\n</${tag}>$`, 'm').exec(prompt)?.[1];
const plainText = (text, name) => {
  text.split(/\r?\n/).forEach((line, index) => {
    for (const letter of line) {
      const code = letter.codePointAt(0);
      assert.ok(code === 0x09 || (code >= 0x20 && code <= 0x7e), `${name} line ${index + 1} holds U+${code.toString(16).toUpperCase().padStart(4, '0')}`);
    }
  });
};

// ---- the texts ----------------------------------------------------------------------------------

test('the texts of a resolve prompt are read from the tool and the repository, whole and with plain line ends', (t) => {
  const reference = loadResolveReference({ fs });
  const read = (...names) => fs.readFileSync(path.join(...names), 'utf8').replace(/\r\n/g, '\n').trimEnd();
  assert.equal(RESOLVE_TEXT_FILE, 'resolve.md');
  assert.equal(PLACING_TEXT_FILE, 'assemble-placing.md');
  assert.equal(reference.resolve, read(TOOL_DIR, 'prompts', 'resolve.md'));
  assert.equal(reference.syntax, read(REPOSITORY, 'docs', 'syntax.md'));
  assert.deepEqual(reference.examples.map((example) => example.name), [...EXAMPLE_FILES]);
  assert.equal(reference.examples[0].text, read(REPOSITORY, 'examples', EXAMPLE_FILES[0]));
  assert.equal(reference.fit, read(TOOL_DIR, 'prompts', FIT_TEXT_FILE));
  assert.equal(reference.placing, read(TOOL_DIR, 'prompts', PLACING_TEXT_FILE));

  // A copy of the tool without its texts says which one is missing.
  const toolDir = path.join(tempDir(t), 'tools', 'listModeling');
  assert.throws(
    () => loadResolveReference({ fs, toolDir }),
    (error) => error instanceof ToolError && error.exitCode === EXIT.failed && error.message.startsWith(`The text that tells the AI how to write the lists of an entry was not found: ${path.join(toolDir, 'prompts', 'resolve.md')}\n`),
  );
  writeSample(toolDir, 'prompts/resolve.md', `${BOM}# Resolve\r\n\r\nWrite the lists.\r\n\r\n`);
  assert.throws(() => loadResolveReference({ fs, toolDir }), /^ToolError: The syntax reference was not found: /);
});

test('the guide to writing lists: plain ASCII, short, the tags of the answer, and no script', () => {
  const text = fs.readFileSync(path.join(TOOL_DIR, 'prompts', 'resolve.md'), 'utf8');
  plainText(text, 'prompts/resolve.md');
  const lines = text.split(/\r?\n/);
  assert.ok(lines.length <= 150, `prompts/resolve.md has ${lines.length} lines`);
  for (const tag of ['<said>', '<list part="', '<fits>', '<hand_steps>', '<cannot>']) assert.ok(text.includes(tag), `prompts/resolve.md does not name ${tag}`);
  // It covers the starting list, frozen copies, threads and fits, and when to give up.
  for (const word of ['starting list', 'frozen copy', 'thread', 'grip', 'press', 'give up']) assert.ok(text.toLowerCase().includes(word), `prompts/resolve.md does not say "${word}"`);
  assert.doesNotMatch(text, /context\.|def resolve|Python/);
  assert.equal(fs.existsSync(path.join(TOOL_DIR, 'prompts', 'procedures.md')), false);
});

// ---- the sections and their order ----------------------------------------------------------------

test('the sections of a prompt, each in a tag of its own, in their order', () => {
  const prompt = buildResolvePrompt(partsFor(1));
  assert.deepEqual(tags(prompt), [
    'resolve_guide', 'syntax_reference', 'example_list', 'fit_guide', 'report', 'goal', 'entry', 'starting_lists', 'starting_list', 'coverage', 'assembly', 'parts', 'views',
  ]);
  assert.ok(prompt.endsWith(`</views>\n\n${MATERIALS_LINES.none}\n\n${RESOLVE_CLOSING_LINE}\n`));
  assert.equal(RESOLVE_CLOSING_LINE, 'Answer with the tags of the guide: <said>, one <list part="..."> for each part you change, <fits> and <hand_steps>; or <cannot>why</cannot>. Nothing outside the tags is read.');
  assert.equal(section(prompt, 'resolve_guide'), '# Resolve\n\nWrite the lists.');
  assert.equal(section(prompt, 'syntax_reference'), '# Syntax\n\nOne line, one value.');
  assert.match(prompt, /^<example_list file="bracket\.md">\n# Bracket\n<\/example_list>$/m);
  assert.equal(section(prompt, 'fit_guide'), '# Fits\n\nOne part keeps its size.');
  assert.doesNotMatch(prompt, /\r/);
  assert.doesNotMatch(prompt, /[ \t]\n/, 'a line of the prompt ends in a space');
});

test('the text on placing parts comes when the assembly may change: a new part, parts not known, the assembly named, or a master it does not place', () => {
  const placing = (parts) => tags(buildResolvePrompt(parts)).includes('placing_guide');
  assert.equal(placing(partsFor(1)), false);
  assert.equal(placing(partsFor(2)), true);
  assert.equal(placing(partsFor(3)), true);
  assert.equal(placing(partsFor(4)), false);
  assert.equal(placing(partsFor(4, { masterOutside: true })), true);
  const named = partsFor(1);
  named.entry.parts = [...named.entry.parts, { written: 'assembly.3dm', path: file('assembly.3dm') }];
  assert.equal(assemblyMayChange(named), true);
  assert.deepEqual(tags(buildResolvePrompt(partsFor(2))).slice(3, 6), ['fit_guide', 'placing_guide', 'report']);
});

test('what a run has done already, and how the parts are made, come when there is something to say', () => {
  const plain = buildResolvePrompt(partsFor(2));
  assert.doesNotMatch(plain, /done_in_this_run|Made by/);

  const later = buildResolvePrompt(partsFor(2, { done: ['Entry 1 (parts/mount.3dm, "outside walls length"): mount.md, housing.md.'], process: 'resin' }));
  assert.deepEqual(tags(later).slice(-2), ['views', 'done_in_this_run']);
  assert.equal(
    section(later, 'done_in_this_run'),
    'Done earlier in this run\n\nThese entries wrote their lists; the lists above start from them.\n\n- Entry 1 (parts/mount.3dm, "outside walls length"): mount.md, housing.md.',
  );
  assert.ok(later.endsWith(`</done_in_this_run>\n\nMade by: resin printing\n\n${MATERIALS_LINES.none}\n\n${RESOLVE_CLOSING_LINE}\n`));
  assert.ok(buildResolvePrompt(partsFor(2, { process: 'fdm' })).includes('\n\nMade by: FDM printing\n\n'));
});

// ---- the report, its goal and the entry -----------------------------------------------------------

test('the whole report goes in as it is written, under its file name', () => {
  const prompt = buildResolvePrompt(partsFor(1, { report: { fileName: 'changes of may.md', text: `${BOM}${REPORT_TEXT.replace(/\n/g, '\r\n')}\r\n\r\n` } }));
  assert.match(prompt, /^<report file="changes of may\.md">$/m);
  assert.equal(
    section(prompt, 'report'),
    `The whole report, for context\n\nOnly one entry of it is yours: the one after this report. The others are done in steps of their own.\n\n${REPORT_TEXT.trimEnd()}`,
  );
});

test('the goal: none written, the goal with the printed parts, and printed parts that are none', () => {
  assert.equal(
    section(buildResolvePrompt(partsFor(1)), 'goal'),
    'The goal of the report\n\nThe report names no goal: the parts must still fit the parts they touch.\n\n' +
      'The report does not say which parts are printed. Decide it from their names and say so in <said>: a bought part keeps its true size; a part you change is taken as printed in PLA.',
  );
  const printed = { parts: [{ written: 'parts/mount.3dm', material: 'pla' }, { written: 'parts/housing.3dm', material: 'tpu' }], none: false };
  assert.equal(
    section(buildResolvePrompt(partsFor(1, { goal: 'Every printed part fits the parts it touches.\n- bought parts keep their true size', printed })), 'goal'),
    'The goal of the report\n\nEvery printed part fits the parts it touches.\n- bought parts keep their true size\n\n' +
      'Printed parts, with their material:\n- parts/mount.3dm: pla\n- parts/housing.3dm: tpu\nEvery other part is bought and keeps its true size.',
  );
  assert.match(section(buildResolvePrompt(partsFor(1, { printed: { parts: [], none: true } })), 'goal'), /\n\nNo part is printed: every part is bought and keeps its true size\.$/);
});

test('the entry: its number and section, its master, its affected parts, the lists it may write, and its own words', () => {
  assert.equal(
    section(buildResolvePrompt(partsFor(1)), 'entry'),
    [
      'The entry to resolve',
      '',
      'Entry 1 of 4, in the section "Mount".',
      'Master: parts/mount.3dm',
      'Affected parts: parts/housing.3dm.',
      'Lists you may write: parts/mount.3dm, parts/housing.3dm.',
      'A new part goes in parts/, beside the master.',
      IMPORT_PATH_RULE,
      '',
      'The entry, word for word:',
      '',
      '- master: parts/mount.3dm',
      '  - issue: outside walls length',
      '    - x-size: +0.015 each side',
      '  - affected parts:',
      '    - housing.3dm',
      '      - do: Extend the walls that meet the mount.',
    ].join('\n'),
  );
});

test('the kinds of affected parts: a new part, not known, none that is written, none that is not, and a master the assembly does not place', () => {
  const add = section(buildResolvePrompt(partsFor(2, { changeable: [file('parts', 'housing.3dm'), file('parts', 'board.3dm')] })), 'entry');
  assert.match(
    add,
    /\nMaster: parts\/housing\.3dm\nAffected parts: none\. Change the master only\.\nA new part: a small circuit board\. Give it a list of its own, with a new \.3dm file name of your choosing in the part of the list tag, and an assembly list that places it\.\nLists you may write: parts\/housing\.3dm, parts\/board\.3dm, and the assembly, assembly\.3dm\.\n/,
  );

  const unknown = section(buildResolvePrompt(partsFor(3, { changeable: [file('parts', 'housing.3dm'), file('parts', 'mount.3dm')] })), 'entry');
  assert.match(unknown, /\nAffected parts: not known\. Look through the parts of the assembly, and change the ones that must follow the master\.\nLists you may write: parts\/housing\.3dm, parts\/mount\.3dm, and the assembly, assembly\.3dm\.\n/);

  const notWritten = section(buildResolvePrompt(partsFor(4)), 'entry');
  assert.match(notWritten, /\nAffected parts: none are written, which means none\. Change the master only\.\nLists you may write: parts\/housing\.3dm\.\n/);

  const outside = section(buildResolvePrompt(partsFor(4, { masterOutside: true })), 'entry');
  assert.match(outside, /\nMaster: parts\/housing\.3dm\nThe assembly does not place the master yet: the entry adds it\.\n/);
});

test('where a new part goes is said in words', () => {
  const place = (newPartFolder) => /\nA new part goes (.*)\.\n/.exec(section(buildResolvePrompt(partsFor(1, { newPartFolder })), 'entry'))?.[1];
  assert.equal(place(file('parts')), 'in parts/, beside the master');
  assert.equal(place(file('printed', 'shells')), 'in printed/shells/, beside the master');
  assert.equal(place(JOB), 'in the folder of the report');
  assert.equal(place(path.resolve(JOB, '..', 'elsewhere')), 'beside the master');
  assert.equal(place(undefined), undefined);
});

// ---- the starting lists, the other lists and what they build ----------------------------------------

test('the starting lists: each part the answer may write, its units, where its list comes from, and the list whole', () => {
  const text = section(buildResolvePrompt(partsFor(1)), 'starting_lists');
  assert.equal(
    text,
    [
      'The lists you start from',
      '',
      'Each part you may change, with the list it starts from. Write each one again, whole, with the change.',
      '',
      'Part parts/mount.3dm',
      'Units: inches. Absolute tolerance: 0.001.',
      'Starting list: the list the part carries, 12 lines:',
      '',
      '<starting_list part="parts/mount.3dm">',
      MOUNT_LIST.trimEnd(),
      '</starting_list>',
      '',
      'Part parts/housing.3dm',
      'Units: millimeters. Absolute tolerance: 0.01.',
      'Starting list: none. Write the list from the numbers of the parts section and the views.',
    ].join('\n'),
  );

  const words = (source) => /\nStarting list: ([^,]*),/.exec(section(buildResolvePrompt(partsFor(1, { starting: { [file('parts', 'mount.3dm')]: { source, text: MOUNT_LIST } } })), 'starting_lists'))[1];
  assert.equal(words('report'), 'the list the report names on a "list:" line');
  assert.equal(words('earlier'), 'the list an earlier entry of this run wrote; the part is taken as it builds');

  // In a dry run Rhino has not read the parts, so there is no starting list to show.
  assert.equal(section(buildResolvePrompt(partsFor(1, { starting: null, survey: null })), 'starting_lists'), `The lists you start from\n\n${FILLED_IN_BY_RHINO}`);
});

test('the lists of the other parts are staged as files to open, not written into the prompt', () => {
  assert.equal(tags(buildResolvePrompt(partsFor(1))).includes('other_lists'), false);
  const otherLists = [{ file: path.join(STAGING, 'list-slideSwitch.md'), part: 'parts/slideSwitch.3dm' }];
  assert.equal(
    section(buildResolvePrompt(partsFor(1, { otherLists })), 'other_lists'),
    [
      'The lists of the other parts',
      '',
      'To read when a change reaches them, not to write again:',
      'Open the file named below with your file reading tool before you answer.',
      '',
      `  File: ${path.join(STAGING, 'list-slideSwitch.md')} (the list of parts/slideSwitch.3dm)`,
    ].join('\n'),
  );
});

test('the coverage: what each starting list builds of its part, object by object, and a frozen copy that is ready', () => {
  const frozen = { [file('parts', 'mount.3dm')]: [{ object: '"Mount::screws" "Screw"', path: 'mount-kept/screw.3dm', position: '0.15, 0.15', z: '0', units: 'inches' }] };
  const text = section(buildResolvePrompt(partsFor(1, { frozen })), 'coverage');
  assert.equal(
    text,
    [
      'What each starting list builds of its part',
      '',
      "Each list was built in Rhino, out of sight, and its objects matched with the part's by layer and name, then by place. Extents: how far the boxes are apart. Volume: the change from the part's. Surface: the largest distance between the two surfaces. In the part's units.",
      '',
      'Part parts/mount.3dm',
      '- "Mount::back-shell": built the same (extents 0.0004, volume 0.01%, surface 0.0006)',
      '- "Mount::screws" "Screw": not built, box x 0.1 to 0.2, y 0.1 to 0.2, z 0 to 0.3  (size 0.1 x 0.1 x 0.3)',
      `- its frozen copy, if you cannot rebuild "Mount::screws" "Screw": an Import of mount-kept/screw.3dm (written beside the part, so the path starts at the part's folder), which lands where it is with "- position: 0.15, 0.15" and "- z-position: 0", in a list of inches`,
      '',
      'Part parts/housing.3dm',
      'No starting list, so nothing was built.',
    ].join('\n'),
  );
  assert.equal(section(buildResolvePrompt(partsFor(1, { survey: null })), 'coverage'), `What each starting list builds of its part\n\n${FILLED_IN_BY_RHINO}`);
});

// ---- the survey as text -----------------------------------------------------------------------------

test('the assembly: its units, every placement with its file, box and transform, and what it keeps itself', () => {
  const text = section(buildResolvePrompt(partsFor(1)), 'assembly');
  assert.equal(
    text,
    [
      'The assembly',
      '',
      'File: assembly.3dm',
      'Units: inches. Absolute tolerance: 0.001.',
      '',
      'It places 4 parts. A box is the box around a part where it sits, in the coordinates of the assembly. A placement is the first three rows of the transform that takes the coordinates of a part to those of the assembly.',
      '',
      '1. mount.3dm, layer "Assembly::Mount", name "Mount"',
      '   file: parts/mount.3dm (you may write its list); an Import writes it as parts/mount.3dm',
      '   box: x -2.5977 to 2.5977, y -0.75 to 2.55043, z 0 to 4.64631  (size 5.1954 x 3.30043 x 4.64631)',
      '   placement: [1, 0, 0, 0] [0, 1, 0, 0] [0, 0, 1, 0]',
      '',
      '2. housing, layer "Default", no name',
      '   file: parts/housing.3dm (you may write its list); an Import writes it as parts/housing.3dm',
      '   box: x -2.4295 to 2.4295, y -0.617 to 0.617, z 0.308 to 3.74625  (size 4.859 x 1.234 x 3.43825)',
      '   placement: [1, 0, 0, 0] [0, 0, -1, -0.529004] [0, 1, 0, 1.006558]',
      '',
      '3. display.3dm, layer "Assembly::Display", name "Display"',
      '   file: bought/display.3dm (read only); an Import writes it as bought/display.3dm',
      '   placement: [1, 0, 0, 0] [0, 1, 0, 0] [0, 0, 1, 1.5]',
      '',
      '4. label, layer "Assembly", no name',
      '   a block kept inside the assembly, not a file',
      '   box: x 0 to 1, y 0 to 1, z 0 to 0  (size 1 x 1 x 0)',
      '   placement: [1, 0, 0, 0] [0, 1, 0, 0] [0, 0, 1, 0]',
      '',
      'One object is kept in the assembly itself:',
      '',
      '1. closed solid (brep), layer "Assembly::Motherboard", name "Motherboard"',
      '   box: x -1.9685 to 1.9685, y 0.05 to 0.113, z 1.78425 to 2.96535  (size 3.937 x 0.063 x 1.1811)',
      '   volume 0.292949, 6 faces',
    ].join('\n'),
  );

  const carries = partsFor(1);
  carries.survey.assembly.list = '# Document\n\n- units: in\n';
  assert.match(section(buildResolvePrompt(carries), 'assembly'), /\n\nThe assembly carries a list of 4 lines, the one an assembly list starts from\.$/);
});

test('each part: whether its list may be written, its units, layers and objects, with round faces in words', () => {
  const text = section(buildResolvePrompt(partsFor(1)), 'parts');
  assert.equal(
    text,
    [
      'The parts of this entry',
      '',
      'Each part below is in its own coordinates and its own units. The numbers were measured in Rhino and are exact. A round face is a hole when the solid is around it, and an outside when the solid is inside it.',
      '',
      'Part 1: parts/mount.3dm (you may write its list)',
      'Units: inches. Absolute tolerance: 0.001.',
      'Layers: "Mount::back-shell" (1), "Mount::screws" (1)',
      'Objects: 2, of which 2 are closed solids',
      '',
      '1. closed solid (brep), layer "Mount::back-shell", no name',
      '   box: x -2.5977 to 2.5977, y 0.25429 to 1.53858, z 0 to 4.64631  (size 5.1954 x 1.28429 x 4.64631)',
      '   volume 3.678065, 50 faces',
      '   round faces: 2 hole faces of radius 0.05 along z; 10 outside faces of radius 0.133 along y',
      '',
      '2. closed solid (extrusion), layer "Mount::screws", name "Screw", hidden and locked',
      '   box: x -2.5977 to 2.5977, y 0.25429 to 1.53858, z 0 to 4.64631  (size 5.1954 x 1.28429 x 4.64631)',
      '   volume 0.002',
      '   round faces: 1 outside face of radius 0.043 along (0.7071, 0.7071, 0)',
      '',
      'Part 2: parts/housing.3dm (you may write its list)',
      'Units: millimeters. Absolute tolerance: 0.01.',
      'Layers: "Housing" (75)',
      'Objects: 75, of which 1 is a closed solid; the 2 largest are listed',
      '',
      '1. closed solid (brep), layer "Housing", name "Front Shell"',
      '   box: x -2.5977 to 2.5977, y 0.25429 to 1.53858, z 0 to 4.64631  (size 5.1954 x 1.28429 x 4.64631)',
      '   volume 3.678065, 50 faces',
      '   round faces: 2 hole faces of radius 0.05 along z; 10 outside faces of radius 0.133 along y',
      '',
      '2. curve, layer "Housing", no name',
      '   box: x 0 to 1, y 0 to 0, z 0 to 0  (size 1 x 0 x 0)',
    ].join('\n'),
  );
});

test('a part that could not be measured, and an entry with no part measured, are said plainly', () => {
  const broken = partsFor(1);
  broken.survey.parts[file('parts', 'housing.3dm')] = { problem: 'Rhino did not open it' };
  assert.match(section(buildResolvePrompt(broken), 'parts'), /\nPart 2: parts\/housing\.3dm \(you may write its list\)\n {2}It could not be measured: Rhino did not open it\.$/);

  const none = partsFor(1);
  none.survey.parts = {};
  assert.equal(section(buildResolvePrompt(none), 'parts'), 'The parts of this entry\n\nNo part was measured for this entry.');
});

// ---- the views ---------------------------------------------------------------------------------------

test('the views are named the way the AI tool takes files, and a picture of a built part beside its part says so', () => {
  const open = section(buildResolvePrompt(partsFor(1, { files: 'open' })), 'views');
  assert.equal(
    open,
    [
      'Views',
      '',
      'The 6 pictures show the models, shaded.',
      'Open every file named below with your file reading tool before you answer.',
      '',
      `  File: ${path.join(STAGING, 'assembly-perspective.png')} (the assembly, in perspective)`,
      `  File: ${path.join(STAGING, 'assembly-top.png')} (the assembly, from the top)`,
      `  File: ${path.join(STAGING, 'assembly-front.png')} (the assembly, from the front)`,
      `  File: ${path.join(STAGING, 'assembly-right.png')} (the assembly, from the right)`,
      `  File: ${path.join(STAGING, 'master-perspective.png')} (the master alone, in perspective)`,
      `  File: ${path.join(STAGING, 'master-front.png')} (the master alone, from the front)`,
    ].join('\n'),
  );

  const attached = section(buildResolvePrompt(partsFor(1, { files: 'attached' })), 'views');
  assert.match(attached, /\nThe files are attached to this message\. Look at every one of them before you answer\.\n\n {2}File: assembly-perspective\.png \(the assembly, in perspective\)\n/);
  assert.doesNotMatch(attached, new RegExp(STAGING.replace(/[\\.]/g, '\\$&')));

  const atNames = section(buildResolvePrompt(partsFor(1, { files: 'at-names' })), 'views');
  assert.match(atNames, /\nEach file is given below by an @ name, which brings it into this message\./);
  assert.match(atNames, /\n {2}File: @master-front\.png \(the master alone, from the front\)$/);

  const beside = section(buildResolvePrompt(partsFor(1, { extraViews: [path.join(STAGING, 'try-1-1-beside-front.png')] })), 'views');
  assert.match(beside, /\n {2}File: .*try-1-1-beside-front\.png \(the part on the left, what the list built on the right\)$/);
});

test('without views the prompt says to work from the numbers', () => {
  const parts = partsFor(1);
  parts.survey = survey({ views: false });
  assert.equal(section(buildResolvePrompt(parts), 'views'), 'Views\n\nNo picture of the models could be made. Work from the numbers above.');

  const one = partsFor(1);
  one.survey.views = [path.join(STAGING, 'assembly-top.png')];
  assert.match(section(buildResolvePrompt(one), 'views'), /^Views\n\nThe picture shows the models, shaded\.\nOpen the file named below with your file reading tool before you answer\.\n\n {2}File: .*assembly-top\.png \(the assembly, from the top\)$/);
});

test('a model is named by its path from the folder of the report, and by its file name when it lies elsewhere', () => {
  assert.equal(shownPath(file('parts', 'mount.3dm'), JOB), 'parts/mount.3dm');
  assert.equal(shownPath(file('assembly.3dm'), JOB), 'assembly.3dm');
  assert.equal(shownPath(path.resolve(JOB, '..', 'library', 'switch.3dm'), JOB), 'switch.3dm');
  assert.equal(shownPath('C:\\Projects\\desk-display\\parts\\mount.3dm', 'C:\\Projects\\desk-display', 'win32'), 'parts/mount.3dm');
  assert.equal(shownPath('D:\\Library\\switch.3dm', 'C:\\Projects\\desk-display', 'win32'), 'switch.3dm');
  assert.equal(shownPath('/home/demo-user/desk-display/parts/mount.3dm', '/home/demo-user/desk-display', 'linux'), 'parts/mount.3dm');

  // No path of this machine is in a prompt but the place of the views and of staged lists.
  const prompt = buildResolvePrompt(partsFor(1, { files: 'attached' }));
  assert.doesNotMatch(prompt, new RegExp(JOB.replace(/[\\.]/g, '\\$&')));
});

// ---- the repair round ---------------------------------------------------------------------------------------

const ANSWER = ['<said>', '- Grew the walls.', '</said>', '<list part="parts/mount.3dm">', '# Document', '', '- width: wide', '</list>'].join('\n');

test('the prompt of a repair round: everything again, then the answer with line numbers and what went wrong', () => {
  const wrong = ["The parser found an error in the list of parts/mount.3dm:\n- line 3: Cannot read width 'wide'.", 'mount.3dm and lcd.3dm overlap by 0.25 mm at (0, 0, 1), and did not before this change.'];
  const first = buildResolvePrompt(partsFor(1));
  const repair = buildResolveRepairPrompt({ ...partsFor(1), answer: ANSWER, wrong });

  assert.ok(repair.startsWith(first.slice(0, first.length - RESOLVE_CLOSING_LINE.length - 1)), 'a repair prompt starts with everything the first prompt held');
  assert.deepEqual(tags(repair).slice(-3), ['views', 'answer_that_failed', 'what_went_wrong']);
  assert.equal(
    section(repair, 'answer_that_failed'),
    'The answer that failed the checks\n\n' +
      'Each line starts with its line number and a bar, to find a line by; they are not part of the answer. The line numbers of a list problem count from the first line of that list.\n\n' +
      '1 | <said>\n2 | - Grew the walls.\n3 | </said>\n4 | <list part="parts/mount.3dm">\n5 | # Document\n6 |\n7 | - width: wide\n8 | </list>',
  );
  assert.equal(
    section(repair, 'what_went_wrong'),
    "What went wrong\n\nThe parser found an error in the list of parts/mount.3dm:\n- line 3: Cannot read width 'wide'.\n\n" +
      'mount.3dm and lcd.3dm overlap by 0.25 mm at (0, 0, 1), and did not before this change.\n\n' +
      'No list was written: the parts are as the sections above show them.',
  );
  assert.ok(repair.endsWith(`</what_went_wrong>\n\n${RESOLVE_REPAIR_CLOSING_LINE}\n`));
  assert.match(RESOLVE_REPAIR_CLOSING_LINE, /^Write the lists again so that they pass the checks: keep what passed, and change what failed\. Answer with every list of the entry again, whole,/);
  assert.doesNotMatch(repair, new RegExp(RESOLVE_CLOSING_LINE.replace(/[().|]/g, '\\$&')));
});

test('the round after an answer gave up: the answer, why, and a request for another way', () => {
  const answer = '<said>\n- The tab stands 0.6665 above the arch.\n</said>\n<cannot>a box would leave a face on the arch</cannot>';
  const first = buildResolvePrompt(partsFor(1));
  const round = buildResolveRepairPrompt({ ...partsFor(1), answer, wrong: [], gaveUp: { reason: 'a box would leave a face on the arch', said: ['The tab stands 0.6665 above the arch.'] } });

  assert.ok(round.startsWith(first.slice(0, first.length - RESOLVE_CLOSING_LINE.length - 1)), 'the round starts with everything the first prompt held');
  assert.deepEqual(tags(round).slice(-2), ['answer_that_failed', 'why_it_gave_up']);
  assert.match(section(round, 'answer_that_failed'), /^The answer that gave up\n\n/);
  assert.equal(
    section(round, 'why_it_gave_up'),
    'Why it gave up\n\na box would leave a face on the arch\n\nWhat it said before it gave up:\n\n- The tab stands 0.6665 above the arch.\n\n' +
      'No list was written: the parts are as the sections above show them.',
  );
  assert.ok(round.endsWith(`</why_it_gave_up>\n\n${RESOLVE_GIVE_UP_CLOSING_LINE}\n`));
  assert.doesNotMatch(round, /<what_went_wrong>/);
  assert.match(RESOLVE_GIVE_UP_CLOSING_LINE, /^Take another way to make the change/);

  // An answer that said nothing before it gave up, and gave no reason.
  const bare = buildResolveRepairPrompt({ ...partsFor(1), answer: '<cannot></cannot>', wrong: [], gaveUp: { reason: '', said: [] } });
  assert.match(section(bare, 'why_it_gave_up'), /^Why it gave up\n\nno reason given\n\nWhat it said before it gave up:\n\nNothing\.\n/);
});

test('a repair round keeps the line on how the parts are made where it was, before the answer that failed', () => {
  const repair = buildResolveRepairPrompt({ ...partsFor(2, { process: 'fdm' }), answer: 'I would grow the walls.', wrong: ['The answer holds none of the tags of the guide.'] });
  assert.ok(repair.indexOf('Made by: FDM printing') < repair.indexOf('<answer_that_failed>'));
});

test('numbered lines: a number as wide as the last, a bar, and no space at the end of a line', () => {
  assert.equal(numberedLines('a\n\nb\n'), '1 | a\n2 |\n3 | b');
  assert.equal(numberedLines(Array.from({ length: 10 }, (_, index) => `line ${index + 1}`).join('\n')).split('\n')[0], ' 1 | line 1');
});

// ---- a retry ------------------------------------------------------------------------------------------------

const RETRY = {
  record: 'resolved/2026-01-14-080000/resolution.md',
  started: '2026-01-14 08:00',
  outcome: 'could not be done',
  reason: 'no room',
  said: [],
  checks: [],
  wrong: null,
  lists: [],
  script: null,
  scriptName: null,
  notes: [{ depth: 0, text: 'do: make room first' }],
  histories: [],
  missingHistories: [],
  pictureFiles: [],
  named: [],
  changes: null,
};

test('a retry is told the last try: its lists when the record has them, the script of an older version, or that neither is there', () => {
  const told = (retry) => section(buildResolvePrompt(partsFor(1, { retry: { ...RETRY, ...retry } })), 'earlier_try');
  assert.deepEqual(tags(buildResolvePrompt(partsFor(1, { retry: RETRY }))).slice(-4), ['views', 'earlier_try', 'person_notes', 'changed_since']);
  assert.match(told({}), /\nThis approach did not work\. Do not repeat it unless the notes say to\.\n\nIts lists are not in the record\.$/);

  const script = told({ script: 'def resolve(context):\n    context.cannot("no room")\n', scriptName: 'entry-1.py' });
  assert.match(script, /\n\nAn earlier script, entry-1\.py, from a version that edited parts, with a line number and a bar before each line:\n\n1 \| def resolve\(context\):\n2 \| {5}context\.cannot\("no room"\)$/);

  const lists = told({
    checks: ['form: passed'],
    wrong: { try: 2, title: 'why it gave up', text: 'no room' },
    lists: [{ part: 'parts/mount.3dm', name: 'entry-1.try-1.answer.md', text: `${MOUNT_LIST}\n` }],
    script: 'def resolve(context):\n    pass\n',
    scriptName: 'entry-1.py',
  });
  assert.ok(
    lists.endsWith(
      `\n\nWhat its checks said:\n- form: passed\n\nIts round 2, why it gave up:\n\nno room\n\nIts list of parts/mount.3dm (from entry-1.try-1.answer.md):\n\n<earlier_list part="parts/mount.3dm">\n${MOUNT_LIST.trimEnd()}\n</earlier_list>`,
    ),
    lists,
  );
  // A list wins over a script: a record holds one or the other, and the list is what a run writes now.
  assert.doesNotMatch(lists, /An earlier script/);
});

test('an Import path starts at the folder of the model its list is for: the entry says so, and the assembly section writes each part from the folder of the assembly', () => {
  // A list is pasted into its model, so where the lists are written plays no part.
  const prompt = buildResolvePrompt(partsFor(2));
  assert.match(section(prompt, 'entry'), new RegExp(`\\n${IMPORT_PATH_RULE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\n`));
  assert.match(
    section(prompt, 'entry'),
    /\nThe assembly lies in the folder of the report, so an Import of the assembly list writes a part, a new one too, by its path from the folder of the report\.\n/,
  );
  assert.match(section(prompt, 'assembly'), /\n {3}file: parts\/mount\.3dm \([a-z ]+\); an Import writes it as parts\/mount\.3dm\n/);

  // An assembly in a folder of its own: its list writes each part from there.
  const deeper = buildResolvePrompt(partsFor(2, { assemblyPath: file('assembly', 'assembly.3dm') }));
  assert.match(section(deeper, 'entry'), /\nThe assembly lies in assembly\/, so an Import of the assembly list writes a part, a new one too, by its path from the folder of the assembly\.\n/);
  assert.match(section(deeper, 'assembly'), /\n {3}file: parts\/mount\.3dm \([a-z ]+\); an Import writes it as \.\.\/parts\/mount\.3dm\n/);
  assert.match(section(deeper, 'assembly'), /\n {3}file: bought\/display\.3dm \(read only\); an Import writes it as \.\.\/bought\/display\.3dm\n/);

  // An entry that leaves the assembly alone is not told about the assembly list.
  assert.doesNotMatch(section(buildResolvePrompt(partsFor(1)), 'entry'), /The assembly lies/);
});

test("the placing guide of a resolve prompt names a part by the path the assembly section gives, not by its file name alone", () => {
  const assembleText = fs.readFileSync(path.join(TOOL_DIR, 'prompts', PLACING_TEXT_FILE), 'utf8');
  assert.match(assembleText, /No folder, and no file that is not a part\./);
  const resolveText = placingForResolve(assembleText);
  assert.doesNotMatch(resolveText, /No folder/);
  assert.match(resolveText, /\n- `Import: <path>`, the path the assembly section gives for the part\n {2}\("an Import writes it as"\), with its folders\. No file that is not a part\.\n/);
  // Only that rule changes.
  assert.equal(resolveText.split('\n').length, assembleText.split('\n').length);

  // A placing text whose rule has changed gets the resolve rule above it.
  assert.match(placingForResolve('# Placing\n\nImport each part.'), /^In this run, the rule for an Import line is:\n\n- `Import: <path>`/);
  assert.match(section(buildResolvePrompt(partsFor(2)), 'placing_guide'), /^In this run, the rule for an Import line is:/);
});

// ---- render materials --------------------------------------------------------------------------------

const WITH_MATERIALS = { ...REFERENCE, size: '# Size\n\nSize the part.', materials: '# Materials\n\nDeclare them.' };

// The first entry as a step of a size loop.
function stepFor(more = {}) {
  const parts = partsFor(1, more);
  return { ...parts, entry: { ...parts.entry, kind: 'step', step: { number: 1, total: 2, part: { material: 'pla' } }, text: 'Size the mount.' } };
}

test('the text on render materials and its example list are read only for a run that makes materials', () => {
  const opened = [];
  const watching = { readFileSync: (file, encoding) => (opened.push(path.basename(file)), fs.readFileSync(file, encoding)) };

  const plain = loadResolveReference({ fs: watching });
  assert.equal(plain.materials, undefined);
  assert.deepEqual(plain.examples.map((example) => example.name), EXAMPLE_FILES);
  assert.equal(opened.includes(MATERIALS_TEXT_FILE), false);
  assert.equal(opened.includes(MATERIALS_EXAMPLE_FILE), false);

  const wanted = loadResolveReference({ fs: watching, materials: true });
  assert.equal(wanted.materials, fs.readFileSync(path.join(TOOL_DIR, 'prompts', MATERIALS_TEXT_FILE), 'utf8').replace(/\r\n/g, '\n').trimEnd());
  assert.deepEqual(wanted.examples.map((example) => example.name), [...EXAMPLE_FILES, MATERIALS_EXAMPLE_FILE]);

  // A copy of the tool without the text stops a run that asks for it, and no other run.
  const without = { readFileSync: (file, encoding) => (path.basename(file) === MATERIALS_TEXT_FILE ? fs.readFileSync(path.join(TOOL_DIR, 'no-such-file'), encoding) : fs.readFileSync(file, encoding)) };
  assert.throws(() => loadResolveReference({ fs: without, materials: true }), (error) => error instanceof ToolError && error.exitCode === EXIT.failed && error.message.startsWith('The text on render materials was not found: '));
  assert.equal(loadResolveReference({ fs: without }).materials, undefined);
});

test('a run that makes render materials: the guide stands after the fit guide and the line that asks for them before the closing line, for an entry, a size step and a repair round', () => {
  const entry = buildResolvePrompt(partsFor(1, { reference: WITH_MATERIALS, process: 'fdm' }));
  assert.deepEqual(tags(entry).slice(0, 6), ['resolve_guide', 'syntax_reference', 'example_list', 'fit_guide', 'materials_guide', 'report']);
  assert.equal(section(entry, 'materials_guide'), '# Materials\n\nDeclare them.');
  assert.ok(entry.endsWith(`</views>\n\nMade by: FDM printing\n\n${MATERIALS_LINES.wanted}\n\n${RESOLVE_CLOSING_LINE}\n`));
  assert.equal(entry.includes(MATERIALS_LINES.none), false);

  const step = buildResolvePrompt(stepFor({ reference: WITH_MATERIALS }));
  assert.deepEqual(tags(step).slice(3, 8), ['fit_guide', 'materials_guide', 'size_guide', 'report', 'goal']);
  assert.ok(step.endsWith(`</views>\n\n${MATERIALS_LINES.wanted}\n\n${RESOLVE_CLOSING_LINE}\n`));

  const repair = buildResolveRepairPrompt({ ...partsFor(1, { reference: WITH_MATERIALS }), answer: ANSWER, wrong: ['The parser found an error.'] });
  assert.ok(repair.includes('<materials_guide>'));
  assert.ok(repair.indexOf(MATERIALS_LINES.wanted) < repair.indexOf('<answer_that_failed>'));
});

test('a run that makes no render materials asks for none in one line, in a size step and a repair round too, and sends no text on them', () => {
  const step = buildResolvePrompt(stepFor({ reference: { ...REFERENCE, size: '# Size' } }));
  assert.equal(tags(step).includes('materials_guide'), false);
  assert.ok(step.endsWith(`</views>\n\n${MATERIALS_LINES.none}\n\n${RESOLVE_CLOSING_LINE}\n`));

  const repair = buildResolveRepairPrompt({ ...partsFor(1), answer: ANSWER, wrong: ['The parser found an error.'] });
  assert.ok(repair.indexOf(MATERIALS_LINES.none) < repair.indexOf('<answer_that_failed>'));
  assert.equal(repair.includes(MATERIALS_LINES.wanted), false);
});

test('a list the answer starts from that has materials keeps them: the line that asks for none is left out', () => {
  const mount = file('parts', 'mount.3dm');
  const startingFrom = (text) => ({ starting: { [mount]: { source: 'embedded', text }, [file('parts', 'housing.3dm')]: { source: 'none', text: '' } } });
  const lists = [
    `${MOUNT_LIST}\n- LayerMaterial: Brushed Steel\n`,
    `${MOUNT_LIST}\n* set material: Brushed Steel\n`,
    `# Document\n\n- Materials:\n  - Brushed Steel\n\n${MOUNT_LIST}`,
    `${MOUNT_LIST}\n\n## Finish\n\n- select: Back Shell\n- actions: setMaterial\n- value: Brushed Steel\n`,
  ];
  for (const text of lists) {
    const prompt = buildResolvePrompt(partsFor(1, startingFrom(text)));
    assert.ok(prompt.endsWith(`</views>\n\n${RESOLVE_CLOSING_LINE}\n`), text);
    assert.equal(prompt.includes('Materials: '), false, text);
  }
  // A layer or a part that is only named after the word is no material line.
  const named = buildResolvePrompt(partsFor(1, startingFrom(`${MOUNT_LIST}\n- LayerName: Materials\n\n## Material Sample\n\n- width: 1\n`)));
  assert.ok(named.endsWith(`</views>\n\n${MATERIALS_LINES.none}\n\n${RESOLVE_CLOSING_LINE}\n`));
  // A run that makes materials asks for them whatever the lists hold.
  const wanted = buildResolvePrompt(partsFor(1, { reference: WITH_MATERIALS, ...startingFrom(lists[0]) }));
  assert.ok(wanted.endsWith(`</views>\n\n${MATERIALS_LINES.wanted}\n\n${RESOLVE_CLOSING_LINE}\n`));
});

test('the render materials of a part: each with its values or its type, the layers that have one, and the objects with one of their own', () => {
  const measured = survey();
  const mount = file('parts', 'mount.3dm');
  measured.parts[mount].materials = {
    list: [
      // The values come sorted by their key from Rhino; a list writes them in its own order.
      { name: 'Brushed Steel', type: 'Physically Based', values: { clearcoat: 0, color: '#b0b5b9', emission: '#000000', ior: 1.52, metallic: 1, opacity: 1, roughness: 0.35 } },
      { name: 'Old Paint', type: 'Paint' },
    ],
    layers: [{ path: 'Mount::back-shell', material: 'Brushed Steel' }],
    objects: [
      { layer: 'Mount::screws', name: 'Screw', material: 'Old Paint' },
      { layer: 'Mount::screws', name: 'Screw', material: 'Old Paint' },
      { layer: 'Mount::screws', name: '', material: 'Brushed Steel' },
    ],
  };
  measured.parts[file('parts', 'housing.3dm')].materials = { list: [], layers: [], objects: [] };
  const text = section(buildResolvePrompt(partsFor(1, { survey: measured })), 'parts');
  assert.ok(
    text.includes(
      [
        'Layers: "Mount::back-shell" (1), "Mount::screws" (1)',
        'Render materials: 2, as the model has them now.',
        '- "Brushed Steel": color #b0b5b9, metallic 1, roughness 0.35, opacity 1, ior 1.52, clearcoat 0, emission #000000',
        '- "Old Paint": Paint, with no values to copy',
        '- the layer "Mount::back-shell" has "Brushed Steel"',
        '- an object on "Mount::screws" named "Screw" has "Old Paint" of its own (2 times)',
        '- an object on "Mount::screws" has "Brushed Steel" of its own',
        'Objects: 2, of which 2 are closed solids',
      ].join('\n'),
    ),
    text,
  );
  assert.ok(text.includes('Layers: "Housing" (75)\nRender materials: none.\nObjects: 75, of which 1 is a closed solid'), text);
  // A survey that was not asked for the materials tells none, and the prompt says nothing of them.
  assert.equal(section(buildResolvePrompt(partsFor(1)), 'parts').includes('Render materials'), false);
});
