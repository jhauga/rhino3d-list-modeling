// The prompt of a resolve run: its sections and their order, the survey as text, how the
// views are named for each AI tool, and the prompt of a repair round.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { parseReport } from '../src/assemblyReport.mjs';
import { EXIT, ToolError } from '../src/errors.mjs';
import { FIT_TEXT_FILE } from '../src/prompt.mjs';
import {
  PROCEDURES_TEXT_FILE,
  RESOLVE_CLOSING_LINE,
  RESOLVE_GIVE_UP_CLOSING_LINE,
  RESOLVE_REPAIR_CLOSING_LINE,
  RESOLVE_TEXT_FILE,
  buildResolvePrompt,
  buildResolveRepairPrompt,
  loadResolveReference,
  shownPath,
} from '../src/resolvePrompt.mjs';
import { GUARD_WORDS, guardScript, takeScript } from '../src/script.mjs';
import { TOOL_DIR, tempDir, writeSample } from './helpers.mjs';

// The folder of the report of these tests, in the form of this machine's paths.
const JOB = path.resolve(path.sep, 'projects', 'desk-display');
const file = (...names) => path.join(JOB, ...names);
const STAGING = path.resolve(path.sep, 'tmp', 'list-modeling-resolve-views');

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

// What the script in Rhino answers to a survey of the mount and the housing.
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

// The parts of a prompt for one entry of the report above.
function partsFor(number, more = {}) {
  const report = parseReport(REPORT_TEXT);
  const entry = report.entries[number - 1];
  const master = file(...entry.master.written.split('/'));
  const named = entry.affected.parts.map((part) => ({ ...part, path: file('parts', part.written), place: "the master's folder" }));
  return {
    reference: { resolve: '# Resolve\n\nWrite one script.', procedures: '# Procedures\n\nTake the next way.', fit: '# Fits\n\nOne part keeps its size.' },
    reportFolder: JOB,
    report: { fileName: 'assembly-report.md', text: REPORT_TEXT },
    entry: { ...entry, masterPath: master, parts: named },
    total: report.entries.length,
    assemblyPath: file('assembly.3dm'),
    survey: survey(),
    changeable: [master, ...named.map((part) => part.path)],
    others: [file('parts', 'slideSwitch.3dm')],
    newPartFolder: file('parts'),
    files: 'open',
    done: [],
    process: 'none',
    ...more,
  };
}

const tags = (prompt) => [...prompt.matchAll(/^<([a-z_]+)[^>\n]*>$/gm)].map((match) => match[1]);
const section = (prompt, tag) => new RegExp(`^<${tag}[^>\\n]*>\\n([\\s\\S]*?)\\n</${tag}>$`, 'm').exec(prompt)?.[1];

// ---- the two texts ------------------------------------------------------------------------------

test('the three texts of a resolve prompt are read from the tool, whole and with plain line ends', (t) => {
  const reference = loadResolveReference({ fs });
  assert.equal(RESOLVE_TEXT_FILE, 'resolve.md');
  assert.equal(PROCEDURES_TEXT_FILE, 'procedures.md');
  assert.equal(reference.resolve, fs.readFileSync(path.join(TOOL_DIR, 'prompts', 'resolve.md'), 'utf8').replace(/\r\n/g, '\n').trimEnd());
  assert.equal(reference.procedures, fs.readFileSync(path.join(TOOL_DIR, 'prompts', 'procedures.md'), 'utf8').replace(/\r\n/g, '\n').trimEnd());
  assert.equal(reference.fit, fs.readFileSync(path.join(TOOL_DIR, 'prompts', FIT_TEXT_FILE), 'utf8').replace(/\r\n/g, '\n').trimEnd());

  const toolDir = tempDir(t);
  writeSample(toolDir, 'prompts/resolve.md', '\uFEFF# Resolve\r\n\r\nWrite one script.\r\n\r\n');
  assert.throws(
    () => loadResolveReference({ fs, toolDir }),
    (error) => error instanceof ToolError && error.exitCode === EXIT.failed && error.message.startsWith(`The text on the ways to change solids was not found: ${path.join(toolDir, 'prompts', 'procedures.md')}\n`),
  );
  writeSample(toolDir, 'prompts/procedures.md', '# Procedures\r\n\r\nTake the next way.\r\n');
  assert.throws(
    () => loadResolveReference({ fs, toolDir }),
    (error) => error instanceof ToolError && error.exitCode === EXIT.failed && error.message.startsWith(`The text on fits and fasteners was not found: ${path.join(toolDir, 'prompts', 'fit.md')}\n`),
  );
  writeSample(toolDir, 'prompts/fit.md', '# Fits\n');
  assert.deepEqual(loadResolveReference({ fs, toolDir }), { resolve: '# Resolve\n\nWrite one script.', procedures: '# Procedures\n\nTake the next way.', fit: '# Fits' });

  fs.rmSync(path.join(toolDir, 'prompts', 'resolve.md'));
  assert.throws(() => loadResolveReference({ fs, toolDir }), /^ToolError: The text that tells the AI how to write a script was not found: /);
});

test('the text that tells the AI how to write a script: plain ASCII, short, and true to the guard and the context', () => {
  const text = fs.readFileSync(path.join(TOOL_DIR, 'prompts', 'resolve.md'), 'utf8');
  const lines = text.split(/\r?\n/);
  assert.ok(lines.length <= 150, `prompts/resolve.md has ${lines.length} lines`);
  lines.forEach((line, index) => {
    for (const letter of line) {
      const code = letter.codePointAt(0);
      assert.ok(code === 0x09 || (code >= 0x20 && code <= 0x7e), `prompts/resolve.md line ${index + 1} holds U+${code.toString(16).toUpperCase().padStart(4, '0')}`);
    }
  });

  // Everything the script in Rhino gives a script is named, and nothing it does not give.
  const driver = fs.readFileSync(path.join(TOOL_DIR, 'rhino', 'resolve_report.py'), 'utf8');
  const context = driver.slice(driver.indexOf('class Context(object):'), driver.indexOf('def script_trace('));
  const given = [...context.matchAll(/^ {4}def ([a-z][a-z_]*)\(self/gm)].map((match) => match[1]);
  assert.ok(given.length >= 15, 'the methods of the context were not found in the script that runs in Rhino');
  for (const name of given) assert.ok(text.includes(`context.${name}`), `prompts/resolve.md does not name context.${name}`);
  for (const [, name] of text.matchAll(/\bcontext\.([a-z][a-z_]*)/g)) assert.ok(given.includes(name), `prompts/resolve.md names context.${name}, which a script does not get`);

  // Its own example passes the guard, and the fences of the text hold no word the guard turns down.
  const blocks = text.split('\n\n').filter((block) => /^ {4}\S/.test(block) || /^ {6}\S/.test(block));
  assert.ok(blocks.length >= 4);
  for (const block of blocks) assert.deepEqual(guardScript(block), { ok: true }, block);
  assert.ok(GUARD_WORDS.includes('open('));
  assert.match(text, /Do not import os, subprocess/);
  assert.match(text, /fewer_solids=True/);
});

test('the procedures text: plain ASCII, short, the families of the modeling skill, and only calls a script gets', () => {
  const text = fs.readFileSync(path.join(TOOL_DIR, 'prompts', PROCEDURES_TEXT_FILE), 'utf8');
  const lines = text.split(/\r?\n/);
  assert.ok(lines.length <= 130, `prompts/procedures.md has ${lines.length} lines`);
  lines.forEach((line, index) => {
    for (const letter of line) {
      const code = letter.codePointAt(0);
      assert.ok(code === 0x09 || (code >= 0x20 && code <= 0x7e), `prompts/procedures.md line ${index + 1} holds U+${code.toString(16).toUpperCase().padStart(4, '0')}`);
    }
  });

  // Its families are the families of section 3 of the modeling skill's reference, in order.
  const families = [...text.matchAll(/^## (.+)$/gm)].map((match) => match[1]);
  assert.ok(families.length >= 8, 'prompts/procedures.md has fewer than eight families');
  const reference = path.resolve(TOOL_DIR, '..', '..', '.claude', 'skills', 'rhino3d-modeling', 'references', 'changing-solids.md');
  const skill = fs.readFileSync(reference, 'utf8');
  const third = skill.slice(skill.indexOf('\n## 3. '), skill.indexOf('\n## 4. '));
  assert.deepEqual(families, [...third.matchAll(/^### (.+)$/gm)].map((match) => match[1]));

  // Every call it names is one the script in Rhino gives.
  const driver = fs.readFileSync(path.join(TOOL_DIR, 'rhino', 'resolve_report.py'), 'utf8');
  const context = driver.slice(driver.indexOf('class Context(object):'), driver.indexOf('def script_trace('));
  const given = [...context.matchAll(/^ {4}def ([a-z][a-z_]*)\(self/gm)].map((match) => match[1]);
  const named = [...text.matchAll(/\bcontext\.([a-z][a-z_]*)/g)].map((match) => match[1]);
  assert.ok(named.includes('close_opening') && named.includes('thread') && named.includes('cannot'));
  for (const name of named) assert.ok(given.includes(name), `prompts/procedures.md names context.${name}, which a script does not get`);
});

// ---- the sections and their order ----------------------------------------------------------------

test('the sections of a prompt, each in a tag of its own, in their order', () => {
  const prompt = buildResolvePrompt(partsFor(1));
  assert.deepEqual(tags(prompt), ['resolve_guide', 'procedures', 'fit_guide', 'assembly', 'parts', 'views', 'report', 'entry']);
  assert.ok(prompt.endsWith(`</entry>\n\n${RESOLVE_CLOSING_LINE}\n`));
  assert.equal(RESOLVE_CLOSING_LINE, 'Answer with one Python code block that defines resolve(context), and nothing that has to be read for the script to work.');
  assert.equal(section(prompt, 'resolve_guide'), '# Resolve\n\nWrite one script.');
  assert.equal(section(prompt, 'procedures'), '# Procedures\n\nTake the next way.');
  assert.equal(section(prompt, 'fit_guide'), '# Fits\n\nOne part keeps its size.');
  assert.doesNotMatch(prompt, /\r/);
  assert.doesNotMatch(prompt, /[ \t]\n/, 'a line of the prompt ends in a space');
});

test('what a run has done already, and how the parts are made, come when there is something to say', () => {
  const plain = buildResolvePrompt(partsFor(2));
  assert.doesNotMatch(plain, /done_in_this_run|Made by/);

  const later = buildResolvePrompt(partsFor(2, { done: ['Entry 1 (parts/mount.3dm, "outside walls length"): Moved the outside walls out by 0.015 inches.'], process: 'resin' }));
  assert.deepEqual(tags(later), ['resolve_guide', 'procedures', 'fit_guide', 'assembly', 'parts', 'views', 'report', 'done_in_this_run', 'entry']);
  assert.equal(
    section(later, 'done_in_this_run'),
    'Done earlier in this run\n\nThe models above already hold these changes.\n\n- Entry 1 (parts/mount.3dm, "outside walls length"): Moved the outside walls out by 0.015 inches.',
  );
  assert.ok(later.endsWith(`</entry>\n\nMade by: resin printing\n\n${RESOLVE_CLOSING_LINE}\n`));
  assert.ok(buildResolvePrompt(partsFor(2, { process: 'fdm' })).includes('\n\nMade by: FDM printing\n\n'));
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
      'A script reaches it with context.assembly, and may always change it.',
      '',
      'It places 4 parts. A box is the box around a part where it sits, in the coordinates of the assembly. A placement is the first three rows of the transform that takes the coordinates of a part to those of the assembly.',
      '',
      '1. mount.3dm, layer "Assembly::Mount", name "Mount"',
      '   file: parts/mount.3dm (the master; a script may change it: context.master)',
      '   box: x -2.5977 to 2.5977, y -0.75 to 2.55043, z 0 to 4.64631  (size 5.1954 x 3.30043 x 4.64631)',
      '   placement: [1, 0, 0, 0] [0, 1, 0, 0] [0, 0, 1, 0]',
      '',
      '2. housing, layer "Default", no name',
      '   file: parts/housing.3dm (a script may change it: context.part("housing.3dm"))',
      '   box: x -2.4295 to 2.4295, y -0.617 to 0.617, z 0.308 to 3.74625  (size 4.859 x 1.234 x 3.43825)',
      '   placement: [1, 0, 0, 0] [0, 0, -1, -0.529004] [0, 1, 0, 1.006558]',
      '',
      '3. display.3dm, layer "Assembly::Display", name "Display"',
      '   file: bought/display.3dm (to read only: context.look("display.3dm"))',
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
      '   id: 11111111-2222-3333-4444-555555555555',
      '   box: x -1.9685 to 1.9685, y 0.05 to 0.113, z 1.78425 to 2.96535  (size 3.937 x 0.063 x 1.1811)',
      '   volume 0.292949, 6 faces',
    ].join('\n'),
  );
});

test('each part: how a script reaches it, its units, layers and objects, with round faces in words', () => {
  const text = section(buildResolvePrompt(partsFor(1)), 'parts');
  assert.equal(
    text,
    [
      'The parts of this entry',
      '',
      'Each part below is in its own coordinates and its own units. The numbers were measured in Rhino and are exact. A round face is a hole when the solid is around it, and an outside when the solid is inside it.',
      '',
      'Part 1: parts/mount.3dm (the master; a script may change it: context.master)',
      'Units: inches. Absolute tolerance: 0.001.',
      'Layers: "Mount::back-shell" (1), "Mount::screws" (1)',
      'Objects: 2, of which 2 are closed solids',
      '',
      '1. closed solid (brep), layer "Mount::back-shell", no name',
      '   id: 11111111-2222-3333-4444-555555555555',
      '   box: x -2.5977 to 2.5977, y 0.25429 to 1.53858, z 0 to 4.64631  (size 5.1954 x 1.28429 x 4.64631)',
      '   volume 3.678065, 50 faces',
      '   round faces: 2 hole faces of radius 0.05 along z; 10 outside faces of radius 0.133 along y',
      '',
      '2. closed solid (extrusion), layer "Mount::screws", name "Screw", hidden and locked',
      '   id: 11111111-2222-3333-4444-555555555555',
      '   box: x -2.5977 to 2.5977, y 0.25429 to 1.53858, z 0 to 4.64631  (size 5.1954 x 1.28429 x 4.64631)',
      '   volume 0.002',
      '   round faces: 1 outside face of radius 0.043 along (0.7071, 0.7071, 0)',
      '',
      'Part 2: parts/housing.3dm (a script may change it: context.part("housing.3dm"))',
      'Units: millimeters. Absolute tolerance: 0.01.',
      'Layers: "Housing" (75)',
      'Objects: 75, of which 1 is a closed solid; the 2 largest are listed',
      '',
      '1. closed solid (brep), layer "Housing", name "Front Shell"',
      '   id: 11111111-2222-3333-4444-555555555555',
      '   box: x -2.5977 to 2.5977, y 0.25429 to 1.53858, z 0 to 4.64631  (size 5.1954 x 1.28429 x 4.64631)',
      '   volume 3.678065, 50 faces',
      '   round faces: 2 hole faces of radius 0.05 along z; 10 outside faces of radius 0.133 along y',
      '',
      '2. curve, layer "Housing", no name',
      '   id: 99999999-2222-3333-4444-555555555555',
      '   box: x 0 to 1, y 0 to 0, z 0 to 0  (size 1 x 0 x 0)',
    ].join('\n'),
  );
});

test('a part that could not be measured, and an entry with no part measured, are said plainly', () => {
  const broken = partsFor(1);
  broken.survey.parts[file('parts', 'housing.3dm')] = { problem: 'Rhino did not open it' };
  assert.match(section(buildResolvePrompt(broken), 'parts'), /\nPart 2: parts\/housing\.3dm \(a script may change it: context\.part\("housing\.3dm"\)\)\n {2}It could not be measured: Rhino did not open it\.$/);

  const none = partsFor(1);
  none.survey.parts = {};
  assert.equal(section(buildResolvePrompt(none), 'parts'), 'The parts of this entry\n\nNo part was measured for this entry.');
});

// ---- the views ---------------------------------------------------------------------------------------

test('the views are named the way the AI tool takes files', () => {
  const open = section(buildResolvePrompt(partsFor(1, { files: 'open' })), 'views');
  assert.equal(
    open,
    [
      'Views',
      '',
      'The 6 pictures show the models as they are now, shaded.',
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
});

test('without views the prompt says to work from the numbers', () => {
  const parts = partsFor(1);
  parts.survey = survey({ views: false });
  assert.equal(section(buildResolvePrompt(parts), 'views'), 'Views\n\nNo picture of the models could be made. Work from the numbers above.');

  const one = partsFor(1);
  one.survey.views = [path.join(STAGING, 'assembly-top.png')];
  assert.match(section(buildResolvePrompt(one), 'views'), /^Views\n\nThe picture shows the models as they are now, shaded\.\nOpen the file named below with your file reading tool before you answer\.\n\n {2}File: .*assembly-top\.png \(the assembly, from the top\)$/);
});

// ---- the report and the entry ---------------------------------------------------------------------------

test('the whole report goes in as it is written, under its file name', () => {
  const prompt = buildResolvePrompt(partsFor(1, { report: { fileName: 'changes of may.md', text: `\uFEFF${REPORT_TEXT.replace(/\n/g, '\r\n')}\r\n\r\n` } }));
  assert.match(prompt, /^<report file="changes of may\.md">$/m);
  assert.equal(
    section(prompt, 'report'),
    `The whole report, for context\n\nOnly one entry of it is yours: the one after this report. The others are done in runs of their own.\n\n${REPORT_TEXT.trimEnd()}`,
  );
});

test('the entry: its number and section, its master, its affected parts as they were found, and its own words', () => {
  assert.equal(
    section(buildResolvePrompt(partsFor(1)), 'entry'),
    [
      'The entry to resolve',
      '',
      'Entry 1 of 4, in the section "Mount".',
      'Master: parts/mount.3dm (context.master)',
      'Affected parts: parts/housing.3dm (context.part("housing.3dm")).',
      'A new part is saved in parts/, beside the master.',
      'Other models beside the master, which context.look can read: slideSwitch.3dm.',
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

test('the kinds of affected parts: a new part, not known, none that is written, and none that is not', () => {
  const add = section(buildResolvePrompt(partsFor(2)), 'entry');
  assert.match(add, /\nEntry 2 of 4, in the section "Housing"\.\nMaster: parts\/housing\.3dm \(context\.master\)\nAffected parts: none\. Change the master only\.\nA new part: a small circuit board\. Make it with context\.new_part\(file_name\), and put it into the assembly with context\.place\.\n/);

  const unknown = section(buildResolvePrompt(partsFor(3, { changeable: [file('parts', 'housing.3dm'), file('parts', 'mount.3dm')], others: [] })), 'entry');
  assert.match(unknown, /\nAffected parts: not known\. Look through the parts of the assembly, and change the ones that must follow the master\.\nBeside the master you may change: parts\/mount\.3dm\.\nA new part is saved in parts\/, beside the master\.\n\nThe entry, word for word:/);
  const alone = section(buildResolvePrompt(partsFor(3)), 'entry');
  assert.match(alone, /\nBeside the master there is no part you may change\.\n/);

  const notWritten = section(buildResolvePrompt(partsFor(4)), 'entry');
  assert.match(notWritten, /\nAffected parts: none are written, which means none\. Change the master only\.\n/);
});

test('where a new part goes is said in words', () => {
  const place = (newPartFolder) => /\nA new part is saved (.*)\.\n/.exec(section(buildResolvePrompt(partsFor(1, { newPartFolder })), 'entry'))[1];
  assert.equal(place(file('parts')), 'in parts/, beside the master');
  assert.equal(place(file('printed', 'shells')), 'in printed/shells/, beside the master');
  assert.equal(place(JOB), 'in the folder of the report');
  assert.equal(place(undefined), 'beside the master');
  assert.equal(place(path.resolve(JOB, '..', 'elsewhere')), 'beside the master');
});

test('a model is named by its path from the folder of the report, and by its file name when it lies elsewhere', () => {
  assert.equal(shownPath(file('parts', 'mount.3dm'), JOB), 'parts/mount.3dm');
  assert.equal(shownPath(file('assembly.3dm'), JOB), 'assembly.3dm');
  assert.equal(shownPath(path.resolve(JOB, '..', 'library', 'switch.3dm'), JOB), 'switch.3dm');
  assert.equal(shownPath('C:\\Projects\\desk-display\\parts\\mount.3dm', 'C:\\Projects\\desk-display', 'win32'), 'parts/mount.3dm');
  assert.equal(shownPath('D:\\Library\\switch.3dm', 'C:\\Projects\\desk-display', 'win32'), 'switch.3dm');
  assert.equal(shownPath('/home/demo-user/desk-display/parts/mount.3dm', '/home/demo-user/desk-display', 'linux'), 'parts/mount.3dm');

  // No path of this machine is in a prompt but the place of the views.
  const prompt = buildResolvePrompt(partsFor(1, { files: 'attached' }));
  assert.doesNotMatch(prompt, new RegExp(JOB.replace(/[\\.]/g, '\\$&')));
});

// ---- the repair round ---------------------------------------------------------------------------------------

test('the prompt of a repair round: everything again, then the script with line numbers and what went wrong', () => {
  const script = 'def resolve(context):\n    doc = context.master\n    wall = walls[4]\n';
  const wrong = ['Traceback (most recent call last):\n  File "entry-1.py", line 3, in resolve\n    wall = walls[4]\nNameError: name \'walls\' is not defined\n', 'The script changed nothing and left no step for a person.'];
  const first = buildResolvePrompt(partsFor(1));
  const repair = buildResolveRepairPrompt({ ...partsFor(1), script, wrong });

  assert.ok(repair.startsWith(first.slice(0, first.length - RESOLVE_CLOSING_LINE.length - 1)), 'a repair prompt starts with everything the first prompt held');
  assert.deepEqual(tags(repair), ['resolve_guide', 'procedures', 'fit_guide', 'assembly', 'parts', 'views', 'report', 'entry', 'script_that_failed', 'what_went_wrong']);
  assert.equal(
    section(repair, 'script_that_failed'),
    'The script that failed\n\n' +
      'This script was written for the entry above. Each line starts with its line number and a bar. They are there to find a line by, and are not part of the script.\n\n' +
      '1 | def resolve(context):\n2 |     doc = context.master\n3 |     wall = walls[4]',
  );
  assert.equal(
    section(repair, 'what_went_wrong'),
    'What went wrong\n\n' +
      'Traceback (most recent call last):\n  File "entry-1.py", line 3, in resolve\n    wall = walls[4]\nNameError: name \'walls\' is not defined\n\n' +
      'The script changed nothing and left no step for a person.\n\n' +
      'Nothing was saved: the models are as the survey above shows them.',
  );
  assert.ok(repair.endsWith(`</what_went_wrong>\n\n${RESOLVE_REPAIR_CLOSING_LINE}\n`));
  assert.match(RESOLVE_REPAIR_CLOSING_LINE, /^Write the script again so that it runs and passes the checks\./);
  assert.doesNotMatch(repair, new RegExp(RESOLVE_CLOSING_LINE.replace(/[().]/g, '\\$&')));
});

test('the round after a script gave up: the script that gave up, why, and a request for another way', () => {
  const script = 'def resolve(context):\n    context.say("The tab stands 0.6665 above the arch.")\n    context.cannot("a box would leave a face on the arch")\n';
  const first = buildResolvePrompt(partsFor(1));
  const parts = { ...partsFor(1), script, wrong: ['The script gave up: a box would leave a face on the arch'] };
  const round = buildResolveRepairPrompt({ ...parts, gaveUp: { reason: 'a box would leave a face on the arch', said: ['The tab stands 0.6665 above the arch.'] } });

  assert.ok(round.startsWith(first.slice(0, first.length - RESOLVE_CLOSING_LINE.length - 1)), 'the round starts with everything the first prompt held');
  assert.deepEqual(tags(round), ['resolve_guide', 'procedures', 'fit_guide', 'assembly', 'parts', 'views', 'report', 'entry', 'script_that_failed', 'why_it_gave_up']);
  assert.match(section(round, 'script_that_failed'), /^The script that gave up\n\nThis script was written for the entry above\. /);
  assert.equal(
    section(round, 'why_it_gave_up'),
    'Why it gave up\n\n' +
      'It called context.cannot: a box would leave a face on the arch\n\n' +
      'What it said before it gave up:\n\n- The tab stands 0.6665 above the arch.\n\n' +
      'Nothing was saved: the models are as the survey above shows them.',
  );
  assert.ok(round.endsWith(`</why_it_gave_up>\n\n${RESOLVE_GIVE_UP_CLOSING_LINE}\n`));
  assert.doesNotMatch(round, /<what_went_wrong>/);
  assert.match(RESOLVE_GIVE_UP_CLOSING_LINE, /without the line numbers, and nothing that has to be read for the script to work\.$/);

  // A script that said nothing before it gave up, and gave no reason.
  const bare = buildResolveRepairPrompt({ ...parts, gaveUp: { reason: '', said: [] } });
  assert.match(section(bare, 'why_it_gave_up'), /^Why it gave up\n\nIt called context\.cannot: no reason given\n\nWhat it said before it gave up:\n\nNothing\.\n/);
});

test('a repair round after an answer without a script says so in place of the script', () => {
  const repair = buildResolveRepairPrompt({ ...partsFor(2, { process: 'fdm' }), script: null, wrong: ['The answer holds no Python code block that defines resolve(context).'] });
  assert.equal(section(repair, 'script_that_failed'), 'The answer before this one\n\nIt held no script that could be run.');
  assert.match(section(repair, 'what_went_wrong'), /^What went wrong\n\nThe answer holds no Python code block that defines resolve\(context\)\.\n\nNothing was saved/);
  // The line on how the parts are made stays where it was, before the script that failed.
  assert.ok(repair.indexOf('Made by: FDM printing') < repair.indexOf('<script_that_failed>'));
});

test('a script taken from an answer in the form the prompt asks for comes back whole', () => {
  const script = 'def resolve(context):\n    context.say("Moved the wall by 0.015 inches.")\n';
  assert.deepEqual(takeScript(`\`\`\`python\n${script}\`\`\`\n`), { script });
});
