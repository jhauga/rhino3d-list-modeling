import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { checkFileName, checkList, checkListFile, checkerPath, countText, diagnosticLines, judgeMaterials, locateChecker, repairList } from '../src/check.mjs';
import { ToolError, runError } from '../src/errors.mjs';
import { classifyInputs, stageInputs } from '../src/inputs.mjs';
import { CLOSING_LINE, REPAIR_CLOSING_LINE, TOOL_DIR, buildRepairPrompt, loadReference, referenceSections } from '../src/prompt.mjs';
import { findProgram } from '../src/spawn.mjs';
import { FENCED_ANSWER, GOOD_LIST, LIST_WITH_ERROR, LIST_WITH_MORE_ERRORS, LIST_WITH_WARNING } from './fakes/answers.mjs';
import { runWithFake, tempDir, writeSample } from './helpers.mjs';

const REPOSITORY = path.resolve(TOOL_DIR, '..', '..');
const DOTNET = findProgram('dotnet', { env: process.env, platform: process.platform });
const DLL = checkerPath();
const BUILD = `dotnet build "${path.join(REPOSITORY, 'tools', 'listCheck', 'ListCheck.csproj')}" -c Release`;

// The tests that read a list with the real parser need the built checker. The test script
// of the repository builds it first.
const withChecker = { skip: DOTNET !== null && fs.existsSync(DLL) ? false : `the checker is not built: ${BUILD}` };
const dotnetOnPath = (name) => (name === 'dotnet' ? DOTNET : null);

function listCheck(args, input) {
  return spawnSync(DOTNET, [DLL, ...args], { encoding: 'utf8', input, cwd: REPOSITORY });
}

// What the real parser says about the fake's list with an error.
const ERROR_LINES = ["error, line 12: Part 'Plate' is missing: width.", "error, line 16: Cannot read width 'wide'."];

// ---- the checker program ----------------------------------------------------------

test('ListCheck: a good example list has no error and exit code 0', withChecker, () => {
  const result = listCheck([path.join('examples', 'bracket.md')]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), 'ListCheck: 0 errors, 0 warnings, 0 info lines.');
  assert.equal(result.stderr, '');
});

test('ListCheck: every example list of the repository reads without an error', withChecker, () => {
  const folder = path.join(REPOSITORY, 'examples');
  const lists = fs.readdirSync(folder).filter((name) => name.endsWith('.md'));
  assert.ok(lists.length >= 6);
  for (const name of lists) {
    const result = listCheck([path.join(folder, name)]);
    assert.equal(result.status, 0, `${name}: ${result.stdout}`);
    assert.match(result.stdout, /ListCheck: 0 errors, /, name);
  }
});

test('ListCheck: every list in the fit text reads with no error and no warning', withChecker, () => {
  const text = fs.readFileSync(path.join(TOOL_DIR, 'prompts', 'fit.md'), 'utf8').replace(/\r\n/g, '\n');
  const lists = [...text.matchAll(/^```markdown\n([\s\S]*?)^```$/gm)].map((match) => match[1]);
  assert.ok(lists.length >= 1, 'prompts/fit.md holds no list in a markdown fence');
  for (const [index, list] of lists.entries()) {
    const result = listCheck(['-'], list);
    assert.equal(result.status, 0, `list ${index + 1}: ${result.stdout}`);
    assert.equal(result.stdout.trim(), 'ListCheck: 0 errors, 0 warnings, 0 info lines.', `list ${index + 1}`);
  }
});

test('ListCheck: the malformed fixture gives its errors with their lines and exit code 1', withChecker, () => {
  const result = listCheck([path.join('tests', 'fixtures', 'malformed.md')]);
  assert.equal(result.status, 1);
  const lines = result.stdout.trim().split(/\r?\n/);

  // One line for each diagnostic, in the order of their lines, then the summary.
  assert.equal(lines.at(-1), 'ListCheck: 8 errors, 7 warnings, 1 info line.');
  const diagnostics = lines.slice(0, -1);
  assert.equal(diagnostics.length, 16);
  for (const line of diagnostics) assert.match(line, /^(error|warning|info) \d+: \S/);
  const numbers = diagnostics.map((line) => Number(line.split(' ')[1].replace(':', '')));
  assert.deepEqual(numbers, [...numbers].sort((a, b) => a - b));

  assert.deepEqual(
    diagnostics.filter((line) => line.startsWith('error ')).map((line) => Number(line.split(' ')[1].replace(':', ''))),
    [3, 11, 14, 31, 49, 63, 65, 73],
  );
  assert.ok(diagnostics.includes("error 3: Part 'Missing Depth' is missing: depth."));
  assert.ok(diagnostics.includes("error 14: Cannot read height 'tall'."));
  assert.ok(diagnostics.includes("warning 22: Unknown orientation 'sideways'; using top."));
  assert.ok(diagnostics.includes("info 29: Unknown property 'material' kept but not used."));
});

test('ListCheck --json prints the same as one JSON object', withChecker, () => {
  const result = listCheck(['--json', path.join('tests', 'fixtures', 'malformed.md')]);
  assert.equal(result.status, 1);
  const report = JSON.parse(result.stdout);
  assert.equal(report.errors, 8);
  assert.equal(report.warnings, 7);
  assert.equal(report.infos, 1);
  assert.equal(report.diagnostics.length, 16);
  assert.deepEqual(report.diagnostics[3], { level: 'error', line: 14, message: "Cannot read height 'tall'." });
  assert.deepEqual([...new Set(report.diagnostics.map((entry) => entry.level))].sort(), ['error', 'info', 'warning']);
});

test('ListCheck reads the list from standard input when the file is a dash', withChecker, () => {
  const good = listCheck(['-'], GOOD_LIST);
  assert.equal(good.status, 0);
  assert.equal(good.stdout.trim(), 'ListCheck: 0 errors, 0 warnings, 0 info lines.');

  const bad = listCheck(['--json', '-'], LIST_WITH_ERROR);
  assert.equal(bad.status, 1);
  assert.deepEqual(JSON.parse(bad.stdout), {
    file: null,
    errors: 2,
    warnings: 0,
    infos: 0,
    fileName: null,
    diagnostics: [
      { level: 'error', line: 12, message: "Part 'Plate' is missing: width." },
      { level: 'error', line: 16, message: "Cannot read width 'wide'." },
    ],
    elements: 1,
    parts: 2,
    imports: [],
    materials: [],
    materialUses: [],
  });
});

// ---- the files a list imports ---------------------------------------------------------

// A list with one import part for each path, on lines 5, 9, 13 and so on.
const importing = (...paths) => `# Element: Boolean\n${paths.map((file, index) => `\n## Part ${index + 1}\n\n- Import: ${file}\n`).join('')}`;

// A small list that builds one solid, for a list that is imported.
const SOLID_LIST = '# Element: Boolean\n\n## Block\n\n- height: 1\n- width: 2\n- depth: 3\n';

test('ListCheck --json counts elements and parts, and lists no import for a list without one', withChecker, () => {
  const report = JSON.parse(listCheck(['--json', '-'], GOOD_LIST).stdout);
  assert.equal(report.elements, 1);
  assert.equal(report.parts, 2);
  assert.deepEqual(report.imports, []);

  // Import parts and sequences are parts too. Text that is no list has none.
  const mixed = `${importing('"C:/parts/shelf.3dm"')}\n## Tidy\n\n- select: Part 1\n- actions: changeLayer\n- value: Wood\n\n# Element: Boolean\n\n## Block\n\n- height: 1\n- width: 2\n- depth: 3\n`;
  const counted = JSON.parse(listCheck(['--json', '-'], mixed).stdout);
  assert.equal(counted.elements, 2);
  assert.equal(counted.parts, 3);

  const prose = JSON.parse(listCheck(['--json', '-'], 'Buy screws.\nMeasure the shelf.\n').stdout);
  assert.equal(prose.elements, 0);
  assert.equal(prose.parts, 0);
});

test('ListCheck looks for the files a list imports, from the folder of the list file', withChecker, (t) => {
  const folder = tempDir(t);
  const shelf = writeSample(folder, 'parts/shelf.3dm');
  const bracket = writeSample(folder, 'parts/bracket.md', SOLID_LIST);
  const list = writeSample(folder, 'shelf.md', importing('parts/shelf.3dm', 'parts/screw.stl', '"parts/bracket.md"', 'plan.dwg'));
  const missing = path.join(folder, 'parts', 'screw.stl');

  const result = listCheck(['--json', list]);
  assert.equal(result.status, 1, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.deepEqual(report.imports, [
    { line: 5, header: 'Part 1', path: 'parts/shelf.3dm', kind: 'model', resolved: shelf, found: true },
    { line: 9, header: 'Part 2', path: 'parts/screw.stl', kind: 'mesh', resolved: missing, found: false },
    { line: 13, header: 'Part 3', path: 'parts/bracket.md', kind: 'list', resolved: bracket, found: true },
    // An ending that cannot be imported is the parser's error, and the file is not looked for.
    { line: 17, header: 'Part 4', path: 'plan.dwg', kind: null, resolved: null, found: null },
  ]);
  assert.equal(report.errors, 2);
  assert.deepEqual(report.diagnostics, [
    { level: 'error', line: 9, message: `Import: "${missing}" was not found.` },
    { level: 'error', line: 17, message: 'Import: "plan.dwg" is not a file that can be imported. Use .3dm, .stl, .obj, .step, .stp, .md or .txt.' },
  ]);

  // Without --json: the same diagnostics as lines, and nothing else that is new.
  const text = listCheck([list]);
  assert.equal(text.status, 1);
  assert.deepEqual(text.stdout.trim().split(/\r?\n/), [
    `error 9: Import: "${missing}" was not found.`,
    'error 17: Import: "plan.dwg" is not a file that can be imported. Use .3dm, .stl, .obj, .step, .stp, .md or .txt.',
    'ListCheck: 2 errors, 0 warnings, 0 info lines.',
  ]);
});

test('ListCheck: a list on standard input has no folder, so its relative imports are not checked', withChecker, (t) => {
  const result = listCheck(['--json', '-'], importing('parts/shelf.3dm'));
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.errors, 0);
  assert.deepEqual(report.diagnostics, [
    { level: 'info', line: 0, message: 'Relative Import paths were not checked: this list has no folder to start from.' },
  ]);
  assert.deepEqual(report.imports, [{ line: 5, header: 'Part 1', path: 'parts/shelf.3dm', kind: 'model', resolved: null, found: null }]);

  // A full path needs no folder, and is looked for.
  const there = writeSample(tempDir(t), 'shelf.3dm');
  const full = JSON.parse(listCheck(['--json', '-'], importing(`"${there}"`, `"${there}.stl"`)).stdout);
  assert.deepEqual(full.imports.map((entry) => entry.found), [true, false]);
  assert.deepEqual(full.diagnostics, [{ level: 'error', line: 9, message: `Import: "${there}.stl" was not found.` }]);
});

test('ListCheck --base names the folder where relative import paths start', withChecker, (t) => {
  const folder = tempDir(t);
  const shelf = writeSample(folder, 'parts/shelf.3dm');
  const text = importing('parts/shelf.3dm');

  const onInput = listCheck(['--json', '--base', folder, '-'], text);
  assert.equal(onInput.status, 0, onInput.stderr);
  assert.deepEqual(JSON.parse(onInput.stdout).imports, [{ line: 5, header: 'Part 1', path: 'parts/shelf.3dm', kind: 'model', resolved: shelf, found: true }]);
  assert.deepEqual(JSON.parse(onInput.stdout).diagnostics, []);

  // --base wins over the folder of a list file, wherever it stands on the line.
  const elsewhere = writeSample(tempDir(t), 'shelf.md', text);
  assert.equal(listCheck([elsewhere]).status, 1);
  assert.equal(listCheck(['--base', folder, elsewhere]).status, 0);
  assert.equal(listCheck([elsewhere, '--base', folder]).status, 0);

  for (const args of [['--base'], ['x.md', '--base'], ['--base', ' ', 'x.md']]) {
    const wrong = listCheck(args);
    assert.equal(wrong.status, 2, args.join(' '));
    assert.match(wrong.stderr, /^ListCheck: --base needs a folder\./);
  }
  const twice = listCheck(['--base', folder, '--base', folder, 'x.md']);
  assert.equal(twice.status, 2);
  assert.match(twice.stderr, /^ListCheck: --base was given more than once\./);
});

test('ListCheck reads a list that is imported: its errors are one error on the line that imports it', withChecker, (t) => {
  const folder = tempDir(t);
  writeSample(folder, 'parts/bracket.md', '# Element: Boolean\n\n## Plate\n\n- height: tall\n- width: 2\n');
  writeSample(folder, 'parts/feet.md', importing('hardware/foot.stl'));
  writeSample(folder, 'notes.txt', 'Buy screws.\n');
  const list = writeSample(folder, 'shelf.md', importing('parts/bracket.md', 'parts/feet.md', 'notes.txt'));

  const result = listCheck([list]);
  assert.equal(result.status, 1);
  assert.deepEqual(result.stdout.trim().split(/\r?\n/), [
    'error 5: Import: "bracket.md" has 2 errors. The first, at line 3: Part \'Plate\' is missing: height, depth.',
    // A list that is imported starts its own relative paths at its own folder.
    `error 9: Import: "feet.md" has 1 error. The first, at line 5: Import: "${path.join(folder, 'parts', 'hardware', 'foot.stl')}" was not found.`,
    'error 13: Import: "notes.txt" holds no part, so it would build nothing.',
    'ListCheck: 3 errors, 0 warnings, 0 info lines.',
  ]);
});

test('ListCheck: a list that would import itself is an error with the chain of names', withChecker, (t) => {
  const folder = tempDir(t);
  const self = writeSample(folder, 'a.md', importing('a.md'));
  assert.deepEqual(listCheck([self]).stdout.trim().split(/\r?\n/), [
    'error 5: Import: "a.md" would import itself: a.md, a.md.',
    'ListCheck: 1 error, 0 warnings, 0 info lines.',
  ]);

  const first = writeSample(folder, 'b.md', importing('c.md'));
  writeSample(folder, 'c.md', importing('b.md'));
  const pair = listCheck([first]);
  assert.equal(pair.status, 1);
  assert.equal(
    pair.stdout.trim().split(/\r?\n/)[0],
    'error 5: Import: "c.md" has 1 error. The first, at line 5: Import: "b.md" would import itself: b.md, c.md, b.md.',
  );
});

test('the fixture of imports reads without a parser error, and names four files', withChecker, () => {
  const fixtures = path.join(REPOSITORY, 'tests', 'fixtures');
  const report = JSON.parse(listCheck(['--json', path.join('tests', 'fixtures', 'imports.md')]).stdout);
  assert.deepEqual(
    report.imports.map((entry) => [entry.header, entry.kind, entry.path]),
    [
      ['Plate', 'mesh', '../listModeling/images/plate.stl'],
      ['Feet', 'list', 'imports/feet.md'],
      ['Boxes', 'step', 'imports/box.step'],
      ['Back Wall', 'mesh', '../listModeling/images/plate.obj'],
    ],
  );
  assert.equal(report.imports[0].resolved, path.join(REPOSITORY, 'tests', 'listModeling', 'images', 'plate.stl'));
  assert.equal(report.imports[1].resolved, path.join(fixtures, 'imports', 'feet.md'));
  // The meshes and the list are tracked files. Every error left is about a file that is missing.
  for (const header of ['Plate', 'Feet', 'Back Wall']) {
    assert.equal(report.imports.find((entry) => entry.header === header).found, true, header);
  }
  for (const entry of report.diagnostics.filter((item) => item.level === 'error')) {
    assert.match(entry.message, /^Import: ".+" was not found\.$/);
  }
});

test('the command gives the checker the folder of a list, and gets its imports back', withChecker, async (t) => {
  const machine = { startProgram: (await import('../src/spawn.mjs')).startProgram, env: process.env, platform: process.platform };
  const checker = { dotnet: DOTNET, dll: DLL };
  const folder = tempDir(t);
  const shelf = writeSample(folder, 'parts/shelf.3dm');
  const text = importing('parts/shelf.3dm', 'parts/screw.stl');
  const missing = path.join(folder, 'parts', 'screw.stl');

  // As text with a folder.
  const withFolder = await checkList(text, checker, machine, { baseFolder: folder });
  assert.equal(withFolder.ok, true);
  assert.deepEqual(withFolder.errors, [{ line: 9, message: `Import: "${missing}" was not found.` }]);
  assert.equal(withFolder.elements, 1);
  assert.equal(withFolder.parts, 2);
  assert.deepEqual(withFolder.imports, [
    { line: 5, header: 'Part 1', path: 'parts/shelf.3dm', kind: 'model', resolved: shelf, found: true },
    { line: 9, header: 'Part 2', path: 'parts/screw.stl', kind: 'mesh', resolved: missing, found: false },
  ]);

  // As text without one: nothing is looked for, and an info line says so.
  const without = await checkList(text, checker, machine);
  assert.deepEqual(without.errors, []);
  assert.deepEqual(without.infos, [{ line: 0, message: 'Relative Import paths were not checked: this list has no folder to start from.' }]);
  assert.deepEqual(without.imports.map((entry) => entry.found), [null, null]);

  // As a file, which the checker reads itself: the folder is the file's.
  const file = writeSample(folder, 'shelf.md', text);
  const asFile = await checkListFile(file, checker, machine);
  assert.deepEqual(asFile.errors, withFolder.errors);
  assert.deepEqual(asFile.imports, withFolder.imports);

  // A file that is no list has no part, and says so through its counts.
  const notes = await checkListFile(writeSample(folder, 'notes.txt', 'Buy screws.\n'), checker, machine);
  assert.equal(notes.ok, true);
  assert.equal(notes.parts, 0);
  assert.deepEqual(notes.errors, []);
});

// ---- the materials of a list ----------------------------------------------------------

// A list that declares three materials, one of them from a file, and sets materials on a
// layer, on a part and in a sequence. Chrome is set and not declared; Oak is never set.
const MATERIAL_LIST = [
  '# Document',
  '',
  '- units: mm',
  '- materials:',
  '  - Brushed Steel', // line 5
  '    - color: #b0b5b9',
  '    - metallic: 1',
  '  - Red ABS: #c0392b', // line 8
  '  - Oak: finishes/oak.rmtl', // line 9
  '',
  '# Element: Boolean',
  '',
  '- LayerName: Foot',
  '- LayerMaterial: Brushed Steel', // line 14
  '',
  '## Foot',
  '',
  '- shape: circle',
  '- radius: 40',
  '- depth: 12',
  '',
  '## Knob',
  '',
  '- shape: circle',
  '- radius: 8',
  '- depth: 10',
  '- set-material: Red ABS', // line 27
  '',
  '## Finish',
  '',
  '- select: Foot',
  '- set-material: Chrome', // line 32
  '',
].join('\n');

const MATERIAL_USES = [
  { line: 14, header: 'Foot', name: 'Brushed Steel', on: 'layer', declared: true },
  { line: 14, header: 'Knob', name: 'Brushed Steel', on: 'layer', declared: true },
  { line: 27, header: 'Knob', name: 'Red ABS', on: 'objects', declared: true },
  { line: 14, header: 'Finish', name: 'Brushed Steel', on: 'layer', declared: true },
  { line: 32, header: 'Finish', name: 'Chrome', on: 'objects', declared: false },
];
const NEVER_SET = "Material 'Oak' is declared and never set. The run makes it, and a saved model does not keep a material that nothing uses.";
const NOT_DECLARED = "Material 'Chrome' is not declared under 'materials' in the '# Document' block; it must be in the model when the list runs.";
const NOT_LOOKED_FOR = 'Relative material file paths were not checked: this list has no folder to start from.';

// The materials of MATERIAL_LIST as the checker reports them, with what it found for the file.
const materialEntries = (resolved, found) => [
  { line: 5, name: 'Brushed Steel', file: null, resolved: null, found: null },
  { line: 8, name: 'Red ABS', file: null, resolved: null, found: null },
  { line: 9, name: 'Oak', file: 'finishes/oak.rmtl', resolved, found },
];

test('ListCheck --json lists the materials a list declares and where it sets them', withChecker, (t) => {
  const folder = tempDir(t);
  // The checker looks for a material file and never opens it.
  const oak = writeSample(folder, 'finishes/oak.rmtl', '<xml></xml>');
  const list = writeSample(folder, 'lamp-base.md', MATERIAL_LIST);

  const result = listCheck(['--json', list]);
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.deepEqual(report.materials, materialEntries(oak, true));
  assert.deepEqual(report.materialUses, MATERIAL_USES);
  assert.deepEqual(report.diagnostics, [
    { level: 'info', line: 9, message: NEVER_SET },
    { level: 'info', line: 32, message: NOT_DECLARED },
  ]);

  // Without --json: the diagnostics as lines, and no word of the two fields.
  const text = listCheck([list]);
  assert.equal(text.status, 0);
  assert.deepEqual(text.stdout.trim().split(/\r?\n/), [`info 9: ${NEVER_SET}`, `info 32: ${NOT_DECLARED}`, 'ListCheck: 0 errors, 0 warnings, 2 info lines.']);
});

test('ListCheck: a material file that is missing is an error, with and without --base', withChecker, (t) => {
  const folder = tempDir(t);
  const list = writeSample(folder, 'lamp-base.md', MATERIAL_LIST);
  const missing = path.join(folder, 'finishes', 'oak.rmtl');
  const notFound = { level: 'error', line: 9, message: `Material 'Oak': "${missing}" was not found.` };

  // From the folder of the list file.
  const fromFile = listCheck(['--json', list]);
  assert.equal(fromFile.status, 1, fromFile.stderr);
  assert.deepEqual(JSON.parse(fromFile.stdout).materials, materialEntries(missing, false));
  assert.ok(JSON.parse(fromFile.stdout).diagnostics.some((entry) => entry.level === 'error' && entry.line === 9 && entry.message === notFound.message));
  assert.ok(listCheck([list]).stdout.includes(`error 9: Material 'Oak': "${missing}" was not found.`));

  // From the folder --base names, for a list on standard input.
  const fromBase = listCheck(['--json', '--base', folder, '-'], MATERIAL_LIST);
  assert.equal(fromBase.status, 1, fromBase.stderr);
  assert.deepEqual(JSON.parse(fromBase.stdout).materials, materialEntries(missing, false));

  // --base wins over the folder of the list file, and a file that is there is no error.
  const shop = tempDir(t);
  const oak = writeSample(shop, 'finishes/oak.rmtl', '<xml></xml>');
  const found = listCheck(['--json', '--base', shop, list]);
  assert.equal(found.status, 0, found.stderr);
  assert.deepEqual(JSON.parse(found.stdout).materials, materialEntries(oak, true));

  // A list on standard input with no folder: the file is not looked for, and one info line says so.
  const noFolder = listCheck(['--json', '-'], MATERIAL_LIST);
  assert.equal(noFolder.status, 0, noFolder.stderr);
  const report = JSON.parse(noFolder.stdout);
  assert.deepEqual(report.materials, materialEntries(null, null));
  assert.equal(report.errors, 0);
  assert.deepEqual(report.diagnostics[0], { level: 'info', line: 0, message: NOT_LOOKED_FOR });
});

test('the command gets the materials of a list back from the checker', withChecker, async (t) => {
  const machine = { startProgram: (await import('../src/spawn.mjs')).startProgram, env: process.env, platform: process.platform };
  const checker = { dotnet: DOTNET, dll: DLL };
  const folder = tempDir(t);
  const oak = writeSample(folder, 'finishes/oak.rmtl', '<xml></xml>');

  const check = await checkList(MATERIAL_LIST, checker, machine, { baseFolder: folder });
  assert.equal(check.ok, true);
  assert.deepEqual(check.materials, materialEntries(oak, true));
  assert.deepEqual(check.materialUses, MATERIAL_USES);
  assert.deepEqual(check.errors, []);

  // A list file is read the same way, from its own folder.
  const fromFile = await checkListFile(writeSample(folder, 'lamp-base.md', MATERIAL_LIST), checker, machine);
  assert.deepEqual(fromFile.materials, check.materials);
  assert.deepEqual(fromFile.materialUses, check.materialUses);
});

test('a report with half an entry for a material is read with plain values in the gaps', async () => {
  const report = {
    diagnostics: [],
    materials: [{ line: 5, name: 'Brushed Steel' }, { line: 9, name: 'Oak', file: 'oak.rmtl', resolved: '/work/oak.rmtl', found: true }],
    materialUses: [{ line: 14, header: 'Foot', name: 'Brushed Steel', on: 'layer', declared: true }, { line: 27 }],
  };
  const check = await checkList('# A list\n', CHECKER, fakeChecker({ stdout: JSON.stringify(report) }).machine);
  assert.deepEqual(check.materials, [
    { line: 5, name: 'Brushed Steel', file: null, resolved: null, found: null },
    { line: 9, name: 'Oak', file: 'oak.rmtl', resolved: '/work/oak.rmtl', found: true },
  ]);
  assert.deepEqual(check.materialUses, [
    { line: 14, header: 'Foot', name: 'Brushed Steel', on: 'layer', declared: true },
    { line: 27, header: '', name: '', on: 'objects', declared: false },
  ]);
});

test('a list that was asked for materials is judged: none declared, set and not declared, declared and never set', withChecker, async () => {
  const machine = { startProgram: (await import('../src/spawn.mjs')).startProgram, env: process.env, platform: process.platform };
  const checker = { dotnet: DOTNET, dll: DLL };
  const noMaterial = "The list declares no material. Declare each material under 'materials' in the '# Document' block, and set it with LayerMaterial or set-material.";

  // No material at all: one error that belongs to no line.
  const bare = judgeMaterials(await checkList(GOOD_LIST, checker, machine));
  assert.deepEqual(bare.errors, [{ line: 0, message: noMaterial }]);
  assert.deepEqual(bare.warnings, []);

  // Chrome is set and not declared: an error on its line. Oak is declared and never set:
  // a warning on its line. The checker's own info lines about the two are gone, and the
  // one about the file that was not looked for stays.
  const check = await checkList(MATERIAL_LIST, checker, machine);
  assert.deepEqual(check.infos.map((entry) => entry.message), [NOT_LOOKED_FOR, NEVER_SET, NOT_DECLARED]);
  const judged = judgeMaterials(check);
  assert.deepEqual(judged.errors, [{ line: 32, message: "Material 'Chrome' is set and not declared. Declare it under 'materials' in the '# Document' block." }]);
  assert.deepEqual(judged.warnings, [{ line: 9, message: "Material 'Oak' is declared and never set. Set it with LayerMaterial or set-material, or take it out." }]);
  assert.deepEqual(judged.infos, [{ line: 0, message: NOT_LOOKED_FOR }]);
  assert.deepEqual(judged.materials, check.materials);
  assert.deepEqual(judged.materialUses, check.materialUses);

  // A line on a container reaches two parts and is one error. Nothing is declared, so
  // the error of line 0 comes first.
  const shared = '# Element: Boolean\n\n- set-material: Chrome\n\n## Foot\n\n- height: 1\n- width: 2\n- depth: 3\n\n## Knob\n\n- height: 1\n- width: 2\n- depth: 3\n- x-position: 5\n';
  const both = judgeMaterials(await checkList(shared, checker, machine));
  assert.equal(both.materialUses.length, 2);
  assert.deepEqual(both.errors.map((entry) => entry.line), [0, 3]);

  // A list that is right comes back as the checker left it, whatever the case of a name.
  const right = MATERIAL_LIST.replace('  - Oak: finishes/oak.rmtl\n', '').replace('set-material: Chrome', 'set-material: red abs');
  const clean = await checkList(right, checker, machine);
  assert.deepEqual(judgeMaterials(clean), clean);
  assert.deepEqual(clean.errors, []);
  assert.deepEqual(clean.warnings, []);

  // The errors of the checker stay, in the order of their lines.
  const withError = judgeMaterials(await checkList(LIST_WITH_ERROR, checker, machine));
  assert.deepEqual(diagnosticLines(withError), [`error: ${noMaterial}`, ...ERROR_LINES]);

  // A list that only places parts owes no material: a placed part shows its own file's.
  // One part of its own beside them, and it does.
  const placed = await checkList(importing('parts/shelf.3dm', 'parts/bracket.3dm'), checker, machine);
  assert.deepEqual(judgeMaterials(placed), placed);
  const withOwnPart = judgeMaterials(await checkList(`${importing('parts/shelf.3dm')}\n## Spacer\n\n- height: 1\n- width: 2\n- depth: 3\n`, checker, machine));
  assert.deepEqual(withOwnPart.errors, [{ line: 0, message: noMaterial }]);

  // A check that did not work is not judged.
  const broken = { ok: false, note: 'The list is not checked: the checker did not work (exit code 134).' };
  assert.equal(judgeMaterials(broken), broken);
});

// ---- the name of the model ------------------------------------------------------------

// A list whose document block holds the given lines.
const listWithBlock = (...lines) => `# Document\n\n${lines.join('\n')}\n\n${GOOD_LIST}`;

test('ListCheck --json reports the model a list names, or null when it names none', withChecker, () => {
  const named = listCheck(['--json', '-'], listWithBlock('- units: mm', '- FileName: bracket'));
  assert.equal(named.status, 0, named.stderr);
  assert.match(named.stdout, /"fileName":"bracket\.3dm"/);
  assert.equal(JSON.parse(named.stdout).fileName, 'bracket.3dm');

  const none = listCheck(['--json', '-'], GOOD_LIST);
  assert.equal(none.status, 0);
  assert.equal(JSON.parse(none.stdout).fileName, null);

  // A later line wins, an empty value drops the name, and every spelling of the key is the key.
  const cases = [
    [['- FileName: bracket', '- file-name: plate.3dm'], 'plate.3dm'],
    [['- FileName: bracket', '- FileName:'], null],
    [['- file name: "steel bracket"'], 'steel bracket.3dm'],
    [['- FILE_NAME: models/bracket.v2'], 'models/bracket.v2.3dm'],
    [['- FileName: C:\\Projects\\sample\\bracket.3dm'], 'C:\\Projects\\sample\\bracket.3dm'],
  ];
  for (const [lines, expected] of cases) {
    const report = JSON.parse(listCheck(['--json', '-'], listWithBlock(...lines)).stdout);
    assert.equal(report.fileName, expected, lines.join(' / '));
    assert.equal(report.warnings, 0, lines.join(' / '));
  }
});

test('ListCheck --json: a name that cannot be a file name is a warning, and the list names no model', withChecker, () => {
  const result = listCheck(['--json', '-'], listWithBlock('- FileName: CON'));
  assert.equal(result.status, 0);
  const report = JSON.parse(result.stdout);
  assert.equal(report.fileName, null);
  assert.equal(report.errors, 0);
  assert.equal(report.warnings, 1);
  assert.deepEqual(report.diagnostics[0], {
    level: 'warning',
    line: 3,
    message: "Cannot use FileName 'CON': 'CON' is a device name of Windows; the line is not used.",
  });
});

test('ListCheck: a FileName line under a header is a warning that says where it belongs', withChecker, () => {
  const result = listCheck(['-'], '# Element: Boolean\n\n## Plate\n\n- FileName: bracket\n- height: 1\n- width: 2\n- depth: 3\n');
  assert.equal(result.status, 0);
  assert.deepEqual(result.stdout.trim().split(/\r?\n/), [
    "warning 5: 'FileName' names the model and belongs in the '# Document' block; under a header it is not used.",
    'ListCheck: 0 errors, 1 warning, 0 info lines.',
  ]);
});

test('ListCheck --file-name says what model a name stands for, and reads no list', withChecker, () => {
  const names = [
    ['bracket', 'bracket.3dm'],
    ['bracket.3dm', 'bracket.3dm'],
    ['bracket.3DM', 'bracket.3DM'],
    ['"steel bracket"', 'steel bracket.3dm'],
    ['steel bracket', 'steel bracket.3dm'],
    ['bracket.v2', 'bracket.v2.3dm'],
    ['bracket.stl', 'bracket.stl.3dm'],
    ['models/bracket', 'models/bracket.3dm'],
    ['C:\\Projects\\sample\\bracket.3dm', 'C:\\Projects\\sample\\bracket.3dm'],
  ];
  for (const [written, expected] of names) {
    const result = listCheck(['--file-name', written]);
    assert.equal(result.status, 0, written);
    assert.deepEqual(JSON.parse(result.stdout), { fileName: expected }, written);
    assert.equal(result.stderr, '');
  }
  assert.equal(listCheck(['--file-name', 'bracket']).stdout.trim(), '{"fileName":"bracket.3dm"}');
});

test('ListCheck --file-name gives the reason and exit code 1 for a name that cannot be a file name', withChecker, () => {
  const problems = [
    ['', 'it is empty'],
    ['.3dm', "nothing is left in front of '.3dm'"],
    ['models/', 'it names a folder and no file'],
    ['bracket?', "a file name cannot hold '?'"],
    ['CON', "'CON' is a device name of Windows"],
  ];
  for (const [written, expected] of problems) {
    const result = listCheck(['--file-name', written]);
    assert.equal(result.status, 1, written);
    assert.deepEqual(JSON.parse(result.stdout), { problem: expected }, written);
    assert.equal(result.stderr, '');
  }
});

test('ListCheck --file-name takes one name and nothing else', withChecker, () => {
  for (const args of [['--file-name'], ['--file-name', 'bracket', 'plate'], ['--json', '--file-name', 'bracket'], ['bracket.md', '--file-name', 'bracket']]) {
    const result = listCheck(args);
    assert.equal(result.status, 2, args.join(' '));
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /^ListCheck: --file-name takes one name and nothing else\./);
  }
});

test('ListCheck: a file that cannot be read, and a wrong call, are exit code 2', withChecker, () => {
  const missing = listCheck(['not-here.md']);
  assert.equal(missing.status, 2);
  assert.equal(missing.stdout, '');
  assert.match(missing.stderr, /^ListCheck: the list could not be read \(not-here\.md\): /);

  const none = listCheck([]);
  assert.equal(none.status, 2);
  assert.match(none.stderr, /^ListCheck: no file was given\./);

  const two = listCheck(['a.md', 'b.md']);
  assert.equal(two.status, 2);
  assert.match(two.stderr, /^ListCheck: more than one file was given\./);
});

test('the command reads the name of a list, and asks the checker about a typed name', withChecker, async () => {
  const machine = { startProgram: (await import('../src/spawn.mjs')).startProgram, env: process.env, platform: process.platform };
  const checker = { dotnet: DOTNET, dll: DLL };

  // The name a list gives comes with the check of the list.
  assert.equal((await checkList(listWithBlock('- FileName: "steel bracket"'), checker, machine)).fileName, 'steel bracket.3dm');
  assert.equal((await checkList(listWithBlock('- FileName: CON'), checker, machine)).fileName, null);
  assert.equal((await checkList(GOOD_LIST, checker, machine)).fileName, null);

  // A name from somewhere else is read by the same rules.
  assert.deepEqual(await checkFileName('bracket', checker, machine), { ok: true, fileName: 'bracket.3dm' });
  assert.deepEqual(await checkFileName('bracket.3dm', checker, machine), { ok: true, fileName: 'bracket.3dm' });
  assert.deepEqual(await checkFileName('models/steel bracket', checker, machine), { ok: true, fileName: 'models/steel bracket.3dm' });
  assert.deepEqual(await checkFileName('', checker, machine), { ok: false, problem: 'it is empty' });
  assert.deepEqual(await checkFileName('a|b', checker, machine), { ok: false, problem: "a file name cannot hold '|'" });
  assert.deepEqual(await checkFileName('NUL', checker, machine), { ok: false, problem: "'NUL' is a device name of Windows" });
});

test('a checker that does not answer a name is said to be broken, not taken for a bad name', async () => {
  const cases = [
    [{ error: new Error('spawn dotnet ENOENT') }, 'spawn dotnet ENOENT'],
    [{ status: null, stdout: '', stderr: '', timedOut: true }, 'it did not finish in time'],
    [{ status: 2, stdout: '', stderr: 'ListCheck: --file-name takes one name and nothing else.\nListCheck ...' }, 'ListCheck: --file-name takes one name and nothing else.'],
    [{ status: 134, stdout: '', stderr: '' }, 'exit code 134'],
    [{ status: 0, stdout: '{"other":1}', stderr: '' }, 'its answer could not be read'],
  ];
  for (const [result, broken] of cases) {
    const fake = fakeChecker({ stdout: '', stderr: '', ...result });
    assert.deepEqual(await checkFileName('bracket', CHECKER, fake.machine), { ok: false, broken });
    assert.deepEqual(fake.calls[0].args, [CHECKER.dll, '--file-name', 'bracket']);
  }
});

// ---- finding the checker ------------------------------------------------------------

test('the checker is the built ListCheck beside the tool', () => {
  assert.equal(checkerPath(), path.join(REPOSITORY, 'tools', 'listCheck', 'bin', 'Release', 'net8.0', 'ListCheck.dll'));
  assert.equal(checkerPath(path.join('C:', 'Projects', 'sample', 'tools', 'listModeling')), path.join('C:', 'Projects', 'sample', 'tools', 'listCheck', 'bin', 'Release', 'net8.0', 'ListCheck.dll'));
});

test('without dotnet, or without the build, there is no check, and the note names the build command', (t) => {
  const root = tempDir(t);
  const toolDir = path.join(root, 'tools', 'listModeling');
  const build = `dotnet build "${path.join(root, 'tools', 'listCheck', 'ListCheck.csproj')}" -c Release`;

  // The note is for a run that goes on unchecked. Its two halves are for a job that cannot
  // go on without the checker and words the message itself.
  assert.deepEqual(locateChecker({ findProgram: () => null, fs, toolDir }), {
    ok: false,
    note: `The list is not checked: dotnet was not found on PATH. With the .NET SDK installed, build the checker once with: ${build}`,
    reason: 'dotnet was not found on PATH',
    build,
  });

  const dotnet = (name) => (name === 'dotnet' ? '/usr/bin/dotnet' : null);
  assert.deepEqual(locateChecker({ findProgram: dotnet, fs, toolDir }), {
    ok: false,
    note: `The list is not checked: the checker is not built. Build it once with: ${build}`,
    reason: 'the checker is not built',
    build,
  });

  // A folder where the checker should be is no checker.
  fs.mkdirSync(checkerPath(toolDir), { recursive: true });
  assert.equal(locateChecker({ findProgram: dotnet, fs, toolDir }).ok, false);
  fs.rmdirSync(checkerPath(toolDir));

  const dll = writeSample(root, 'tools/listCheck/bin/Release/net8.0/ListCheck.dll', 'a build');
  assert.deepEqual(locateChecker({ findProgram: dotnet, fs, toolDir }), { ok: true, dotnet: '/usr/bin/dotnet', dll });

  const other = writeSample(root, 'elsewhere/Checker.dll', 'another build');
  assert.deepEqual(locateChecker({ findProgram: dotnet, fs, toolDir, checkerDll: other }), { ok: true, dotnet: '/usr/bin/dotnet', dll: other });
});

// ---- reading a list with the checker --------------------------------------------------

const CHECKER = { dotnet: '/usr/bin/dotnet', dll: '/repo/tools/listCheck/bin/Release/net8.0/ListCheck.dll' };

function fakeChecker(result) {
  const calls = [];
  return {
    calls,
    machine: {
      env: { MARKER: 'yes' },
      platform: 'linux',
      startProgram: async (job) => {
        calls.push(job);
        return { status: 0, stdout: '', stderr: '', timedOut: false, interrupted: false, durationMs: 5, ...result };
      },
    },
  };
}

test('a list is given to the checker on standard input, and its report is sorted by level', async () => {
  const report = {
    file: null,
    errors: 1,
    warnings: 2,
    infos: 1,
    diagnostics: [
      { level: 'warning', line: 4, message: 'Unknown orientation.' },
      { level: 'info', line: 0, message: 'A property was kept but not used.' },
      { level: 'error', line: 16, message: "Cannot read width 'wide'." },
      { level: 'warning', line: 30, message: 'A cutter reaches nothing.' },
    ],
  };
  const fake = fakeChecker({ status: 1, stdout: `${JSON.stringify(report)}\n` });
  const check = await checkList('# A list\n', CHECKER, fake.machine);

  assert.deepEqual(check, {
    ok: true,
    errors: [{ line: 16, message: "Cannot read width 'wide'." }],
    warnings: [
      { line: 4, message: 'Unknown orientation.' },
      { line: 30, message: 'A cutter reaches nothing.' },
    ],
    infos: [{ line: 0, message: 'A property was kept but not used.' }],
    fileName: null,
    // A report that does not say how many elements and parts it read, and names no import
    // and no material.
    elements: null,
    parts: null,
    imports: [],
    materials: [],
    materialUses: [],
  });
  assert.equal(fake.calls.length, 1);
  assert.equal(fake.calls[0].program, CHECKER.dotnet);
  assert.deepEqual(fake.calls[0].args, [CHECKER.dll, '--json', '-']);
  assert.equal(fake.calls[0].input, '# A list\n');
  assert.deepEqual(fake.calls[0].env, { MARKER: 'yes' });
  assert.ok(fake.calls[0].timeoutMs > 0);
});

test('a checker that fails is not taken for a list without errors', async () => {
  const cases = [
    [{ status: 2, stderr: 'ListCheck: the list could not be read (-): broken pipe\nmore\n' }, 'ListCheck: the list could not be read (-): broken pipe'],
    [{ status: 134 }, 'exit code 134'],
    [{ status: 0, stdout: 'not json' }, 'its report could not be read'],
    [{ status: null, timedOut: true }, 'it did not finish in time'],
    [{ status: null, error: new Error('spawn dotnet ENOENT') }, 'spawn dotnet ENOENT'],
  ];
  for (const [result, why] of cases) {
    const check = await checkList('# A list\n', CHECKER, fakeChecker(result).machine);
    assert.deepEqual(check, { ok: false, note: `The list is not checked: the checker did not work (${why}).` });
  }
});

test('the real checker reads the lists of the fake as the tests expect', withChecker, async () => {
  const machine = { startProgram: (await import('../src/spawn.mjs')).startProgram, env: process.env, platform: process.platform };
  const checker = { dotnet: DOTNET, dll: DLL };

  const good = await checkList(GOOD_LIST, checker, machine);
  assert.deepEqual(good, { ok: true, errors: [], warnings: [], infos: [], fileName: null, elements: 1, parts: 2, imports: [], materials: [], materialUses: [] });

  const bad = await checkList(LIST_WITH_ERROR, checker, machine);
  assert.deepEqual(diagnosticLines(bad), ERROR_LINES);

  const worse = await checkList(LIST_WITH_MORE_ERRORS, checker, machine);
  assert.equal(worse.errors.length, 5);

  const warned = await checkList(LIST_WITH_WARNING, checker, machine);
  assert.deepEqual(diagnosticLines(warned), ["warning, line 15: Unknown orientation 'sideways'; using top."]);
});

test('diagnostics are written with their level and line, errors first', () => {
  const check = {
    errors: [{ line: 16, message: 'Cannot read width.' }, { line: 0, message: 'The list is empty.' }],
    warnings: [{ line: 4, message: 'Unknown orientation.' }],
    infos: [{ line: 9, message: 'A property was kept but not used.' }],
  };
  assert.deepEqual(diagnosticLines(check), ['error, line 16: Cannot read width.', 'error: The list is empty.', 'warning, line 4: Unknown orientation.']);
  assert.deepEqual(diagnosticLines(check, { infos: true }).at(-1), 'info, line 9: A property was kept but not used.');

  const counts = (errors, warnings) => countText({ errors: Array(errors).fill({}), warnings: Array(warnings).fill({}) });
  assert.equal(counts(1, 0), '1 error');
  assert.equal(counts(2, 0), '2 errors');
  assert.equal(counts(0, 1), '1 warning');
  assert.equal(counts(0, 3), '3 warnings');
  assert.equal(counts(2, 1), '2 errors and 1 warning');
  assert.equal(counts(1, 4), '1 error and 4 warnings');
  assert.equal(counts(0, 0), '0 errors');
});

// ---- the repair round, piece by piece ---------------------------------------------------

const errors = (count) => ({ ok: true, errors: Array.from({ length: count }, (_, index) => ({ line: index + 1, message: `error ${index + 1}` })), warnings: [], infos: [] });

// Runs repairList with answers given call after call, and a table of how many errors each list has.
async function repair({ list = 'first', check = errors(2), rounds = 1, answers = [], errorsOf = {} }) {
  const said = [];
  const asked = [];
  const result = await repairList({
    list,
    check,
    rounds,
    ask: async (current, currentCheck) => {
      asked.push({ list: current, errors: currentCheck.errors.length });
      const answer = answers[asked.length - 1];
      if (answer instanceof Error) throw answer;
      return answer;
    },
    checkAgain: async (candidate) => errorsOf[candidate] ?? errors(0),
    say: (line) => said.push(line),
  });
  return { ...result, said, asked };
}

const asList = (name) => `# Element: Boolean\n\n## ${name}\n\n- width: 1\n`;

test('a list without errors is not sent back, and neither is one with warnings only', async () => {
  const clean = await repair({ check: errors(0), rounds: 3 });
  assert.deepEqual(clean.asked, []);
  assert.equal(clean.list, 'first');
  assert.equal(clean.rounds, 0);

  const warned = await repair({ check: { ok: true, errors: [], warnings: [{ line: 1, message: 'a warning' }], infos: [] }, rounds: 3 });
  assert.deepEqual(warned.asked, []);
  assert.deepEqual(warned.said, []);
});

test('with zero rounds a list with errors stays as it is', async () => {
  const result = await repair({ rounds: 0 });
  assert.deepEqual(result.asked, []);
  assert.equal(result.list, 'first');
  assert.equal(result.check.errors.length, 2);
});

test('a corrected list with fewer errors replaces the list', async () => {
  const fixed = asList('Fixed');
  const result = await repair({ answers: [fixed] });
  assert.equal(result.list, fixed);
  assert.equal(result.check.errors.length, 0);
  assert.equal(result.rounds, 1);
  assert.deepEqual(result.asked, [{ list: 'first', errors: 2 }]);
  assert.deepEqual(result.said, ['Asking for a corrected list (repair round 1 of 1).', 'The corrected list has no errors.']);
});

test('a corrected list is taken out of an answer the way a first list is', async () => {
  const result = await repair({ answers: [FENCED_ANSWER] });
  assert.equal(result.list, GOOD_LIST);
});

test('a corrected list that is no better is dropped, and the earlier one is kept', async () => {
  const same = asList('Same');
  const worse = asList('Worse');
  for (const [answer, count, words] of [[same, 2, '2 errors'], [worse, 5, '5 errors']]) {
    const result = await repair({ answers: [answer], errorsOf: { [answer]: errors(count) } });
    assert.equal(result.list, 'first');
    assert.equal(result.check.errors.length, 2);
    assert.deepEqual(result.said, [
      'Asking for a corrected list (repair round 1 of 1).',
      `The corrected list is not better (${words}), so the list before it is kept.`,
    ]);
  }
});

test('rounds go on until the errors are gone or the rounds are used up', async () => {
  const better = asList('Better');
  const best = asList('Best');
  const gone = await repair({ rounds: 5, answers: [better, best], errorsOf: { [better]: errors(1) } });
  assert.equal(gone.list, best);
  assert.equal(gone.rounds, 2);
  // The second round was asked about the list of the first one.
  assert.deepEqual(gone.asked, [{ list: 'first', errors: 2 }, { list: better, errors: 1 }]);
  assert.deepEqual(gone.said, [
    'Asking for a corrected list (repair round 1 of 5).',
    'The corrected list has 1 error:',
    '  error, line 1: error 1',
    'Asking for a corrected list (repair round 2 of 5).',
    'The corrected list has no errors.',
  ]);

  const usedUp = await repair({ rounds: 2, answers: [better, better], errorsOf: { [better]: errors(1) } });
  assert.equal(usedUp.list, better);
  assert.equal(usedUp.check.errors.length, 1);
  assert.equal(usedUp.rounds, 2);
});

test('an answer of a repair round that holds no list leaves the list as it is, and the next round still runs', async () => {
  const fixed = asList('Fixed');
  const result = await repair({ rounds: 2, answers: ['I cannot do that.', fixed] });
  assert.equal(result.list, fixed);
  assert.equal(result.said[1], 'The answer of the repair round holds no list, so the list stays as it is.');
  assert.equal(result.asked.length, 2);
});

test('a repair round that fails leaves the list as it is and ends the rounds', async () => {
  const result = await repair({ rounds: 3, answers: [runError('claude failed: it ended with exit code 3')] });
  assert.equal(result.list, 'first');
  assert.equal(result.asked.length, 1);
  assert.deepEqual(result.said, [
    'Asking for a corrected list (repair round 1 of 3).',
    'The repair round failed, so the list stays as it is. claude failed: it ended with exit code 3',
  ]);

  // An error that is nobody's message is not swallowed.
  await assert.rejects(() => repair({ answers: [new TypeError('a bug')] }), TypeError);
  assert.ok(runError('x') instanceof ToolError);
});

test('when the checker stops working during the rounds, the list is kept and the rounds end', async () => {
  const fixed = asList('Fixed');
  const result = await repair({ rounds: 3, answers: [fixed], errorsOf: { [fixed]: { ok: false, note: 'The list is not checked: the checker did not work (exit code 134).' } } });
  assert.equal(result.list, 'first');
  assert.equal(result.said.at(-1), 'The list is not checked: the checker did not work (exit code 134).');
  assert.equal(result.asked.length, 1);
});

// ---- the prompt of a repair round ------------------------------------------------------

test('the repair prompt holds everything the first prompt held, the list with line numbers and the report', (t) => {
  const reference = loadReference({ fs });
  const folder = tempDir(t);
  const staging = stageInputs(classifyInputs([writeSample(folder, 'top.png')], { fs }), {
    fs,
    tmpdir: tempDir(t),
    findProgram: () => null,
    runProgram: () => ({ ok: false, message: '' }),
    aiTool: 'claude',
    canReadPdf: true,
  });
  const prompt = buildRepairPrompt({ reference, staging, description: 'A plate, 5 thick.', list: LIST_WITH_ERROR, report: ERROR_LINES });

  assert.ok(prompt.startsWith(`${referenceSections(reference)}\n\n<inputs>\nInputs\n`));
  assert.ok(prompt.includes(`Input 1: "top.png", a PNG picture.\n  File: ${path.join(staging.folder, 'input-1.png')}\n`));
  assert.ok(prompt.includes('Description from the person\n\nA plate, 5 thick.\n</description_from_the_person>'));

  // The list, each line behind its number. Lines are numbered as the checker counts them.
  assert.ok(prompt.includes('<list_to_correct>\nList to correct\n\nThis list was written for the inputs above. Each line starts with its line number and a bar.'));
  assert.ok(prompt.includes('\n 1 | <!-- A plate with four holes.'));
  assert.ok(prompt.includes('\n 2 |\n 3 | # Document\n'));
  assert.ok(prompt.includes('\n12 | ## Plate\n'));
  assert.ok(prompt.includes('\n16 | - width: wide\n'));
  assert.ok(prompt.includes('\n27 | - actions: subtract\n</list_to_correct>'));

  assert.ok(prompt.includes(`<parser_report>\nWhat the parser of List Modeling reports about that list\n\n${ERROR_LINES.join('\n')}\n</parser_report>`));
  assert.ok(prompt.endsWith(`\n\n${REPAIR_CLOSING_LINE}\n`));
  assert.ok(!prompt.endsWith(`${CLOSING_LINE}\n`));
  assert.match(REPAIR_CLOSING_LINE, /Return the whole corrected list, without the line numbers, and nothing else/);
});

test('line numbers are set in a column as wide as the last one', () => {
  const reference = { guide: 'g', syntax: 's', examples: [] };
  const staging = { folder: 'staging', inputs: [] };
  const list = Array.from({ length: 120 }, (_, index) => `- key: ${index + 1}`).join('\r\n');
  const prompt = buildRepairPrompt({ reference, staging, description: '', list, report: ['error, line 7: bad'] });
  assert.ok(prompt.includes('\n  1 | - key: 1\n  2 | - key: 2\n'));
  assert.ok(prompt.includes('\n 99 | - key: 99\n100 | - key: 100\n'));
  assert.ok(prompt.includes('\n120 | - key: 120\n</list_to_correct>'));
  assert.ok(!prompt.includes('\r'));
});

// ---- checking and repairing in a run ---------------------------------------------------

test('a good list is checked and written, with one call to the AI', withChecker, async (t) => {
  const result = await runWithFake(t, ['plate.png', '-a', 'claude'], { check: true, findProgram: dotnetOnPath });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.out, GOOD_LIST);
  assert.equal(result.calls.length, 1);
  assert.ok(result.err.endsWith('The checker found nothing wrong with the list.\n'), result.err);
});

test('a first answer with an error and a second one without it: exit 0 and two calls', withChecker, async (t) => {
  const result = await runWithFake(t, ['plate.png', '-a', 'claude', '-p', 'A plate, 5 thick.'], {
    answer: 'list-with-error,list',
    check: true,
    findProgram: dotnetOnPath,
  });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.out, GOOD_LIST);
  assert.equal(result.calls.length, 2);

  // What the person is told.
  const told = result.err.split('\n').filter((line) => !/^claude answered after /.test(line));
  assert.deepEqual(told, [
    'Asking claude for the list. This can take several minutes.',
    'The checker found 2 errors in the list:',
    ...ERROR_LINES.map((line) => `  ${line}`),
    'Asking for a corrected list (repair round 1 of 1).',
    'The corrected list has no errors.',
    '',
  ]);

  // The second call started fresh: the same arguments and folder, and a prompt that holds
  // all of the first one plus the list and the report.
  const [first, second] = result.calls;
  assert.deepEqual(second.args, first.args);
  assert.equal(second.cwd, first.cwd);
  assert.deepEqual(second.files, ['input-1.png']);
  assert.ok(first.stdin.endsWith(`${CLOSING_LINE}\n`));
  assert.ok(!first.stdin.includes('<list_to_correct>'));
  assert.ok(second.stdin.startsWith(first.stdin.slice(0, first.stdin.indexOf('The sizes and facts in that description'))));
  assert.ok(second.stdin.includes('\n16 | - width: wide\n'));
  assert.ok(second.stdin.includes(`${ERROR_LINES.join('\n')}\n</parser_report>`));
  assert.ok(second.stdin.endsWith(`${REPAIR_CLOSING_LINE}\n`));
});

test('a second answer that is worse keeps the first list and gives exit 3', withChecker, async (t) => {
  const result = await runWithFake(t, ['plate.png', '-a', 'claude'], {
    answer: 'list-with-error,list-with-more-errors',
    check: true,
    findProgram: dotnetOnPath,
  });
  assert.equal(result.code, 3);
  assert.equal(result.out, LIST_WITH_ERROR);
  assert.equal(result.calls.length, 2);
  assert.ok(
    result.err.endsWith(
      'The corrected list is not better (5 errors), so the list before it is kept.\n' +
        'The list still has 2 errors. It is written as it is, and the exit code is 3.\n',
    ),
    result.err,
  );
});

test('--repair-rounds 0 writes a list with errors as it is: one call, exit 3', withChecker, async (t) => {
  const result = await runWithFake(t, ['plate.png', '-a', 'claude', '--repair-rounds', '0'], {
    answer: 'list-with-error,list',
    check: true,
    findProgram: dotnetOnPath,
  });
  assert.equal(result.code, 3);
  assert.equal(result.out, LIST_WITH_ERROR);
  assert.equal(result.calls.length, 1);
  assert.ok(!result.err.includes('Asking for a corrected list'));
  assert.ok(result.err.endsWith('The list still has 2 errors. It is written as it is, and the exit code is 3.\n'));
});

test('--repair-rounds 2 goes back to the AI twice when the first correction still has errors', withChecker, async (t) => {
  const result = await runWithFake(t, ['plate.png', '-a', 'claude', '--repair-rounds', '2'], {
    answer: 'list-with-more-errors,list-with-error,list',
    check: true,
    findProgram: dotnetOnPath,
  });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.out, GOOD_LIST);
  assert.equal(result.calls.length, 3);
  assert.ok(result.err.includes('The checker found 5 errors in the list:\n'));
  assert.ok(result.err.includes('Asking for a corrected list (repair round 1 of 2).\n'));
  assert.ok(result.err.includes('The corrected list has 2 errors:\n'));
  assert.ok(result.err.includes('Asking for a corrected list (repair round 2 of 2).\n'));
  // The second round was given the list of the first round, not the first list.
  assert.ok(result.calls[2].stdin.includes('\n17 | - height: 80\n'));
  assert.ok(result.calls[1].stdin.includes('\n17 | - height: tall\n'));
});

test('--no-check writes whatever list came back, with one call and no word about a check', async (t) => {
  const result = await runWithFake(t, ['plate.png', '-a', 'claude'], { answer: 'list-with-error,list', findProgram: dotnetOnPath });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.out, LIST_WITH_ERROR);
  assert.equal(result.calls.length, 1);
  assert.ok(!/check/i.test(result.err), result.err);
});

test('warnings alone are shown and never cause a repair round', withChecker, async (t) => {
  const result = await runWithFake(t, ['plate.png', '-a', 'claude'], { answer: 'list-with-warning,list', check: true, findProgram: dotnetOnPath });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.out, LIST_WITH_WARNING);
  assert.equal(result.calls.length, 1);
  assert.ok(result.err.endsWith("The checker found 1 warning in the list:\n  warning, line 15: Unknown orientation 'sideways'; using top.\n"), result.err);
});

test('a list with errors is still written to the list file, and the exit code is 3', withChecker, async (t) => {
  const work = tempDir(t);
  const result = await runWithFake(t, ['plate.png', '-a', 'claude', '-l', 'plate.md', '--repair-rounds', '0'], {
    answer: 'list-with-error',
    check: true,
    findProgram: dotnetOnPath,
    cwd: work,
  });
  assert.equal(result.code, 3);
  assert.equal(result.out, '');
  assert.equal(fs.readFileSync(path.join(work, 'plate.md'), 'utf8'), LIST_WITH_ERROR);
  assert.ok(result.err.endsWith(`The list was written to ${path.join(work, 'plate.md')}\n`));
});

test('a list that goes to a file is checked from the folder of that file: a missing import is an error the repair round sees', withChecker, async (t) => {
  const work = tempDir(t);
  const answers = tempDir(t);
  const first = writeSample(answers, 'first.md', `${GOOD_LIST}\n## Screws\n\n- Import: parts/screw.stl\n`);
  const missing = path.join(work, 'lists', 'parts', 'screw.stl');

  const result = await runWithFake(t, ['plate.png', '-a', 'claude', '-l', 'lists/plate.md'], {
    answer: `@${first},list`,
    check: true,
    findProgram: dotnetOnPath,
    cwd: work,
  });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.calls.length, 2);
  assert.ok(result.err.includes(`The checker found 1 error in the list:\n  error, line 31: Import: "${missing}" was not found.\n`), result.err);
  assert.ok(result.calls[1].stdin.includes(`error, line 31: Import: "${missing}" was not found.\n</parser_report>`));
  assert.equal(fs.readFileSync(path.join(work, 'lists', 'plate.md'), 'utf8'), GOOD_LIST);
});

test('a list that goes to standard output has no folder: its relative imports are not looked for', withChecker, async (t) => {
  const answers = tempDir(t);
  const list = `${GOOD_LIST}\n## Screws\n\n- Import: parts/screw.stl\n`;
  const first = writeSample(answers, 'first.md', list);

  const result = await runWithFake(t, ['plate.png', '-a', 'claude'], { answer: `@${first},list`, check: true, findProgram: dotnetOnPath });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.out, list);
  assert.equal(result.calls.length, 1);
  assert.ok(result.err.endsWith('The checker found nothing wrong with the list.\n'), result.err);
});

test('a repair round that answers with no list, or fails, keeps the first list and gives exit 3', withChecker, async (t) => {
  const prose = await runWithFake(t, ['plate.png', '-a', 'claude'], { answer: 'list-with-error,prose', check: true, findProgram: dotnetOnPath });
  assert.equal(prose.code, 3);
  assert.equal(prose.out, LIST_WITH_ERROR);
  assert.ok(prose.err.includes('The answer of the repair round holds no list, so the list stays as it is.\n'));

  const failed = await runWithFake(t, ['plate.png', '-a', 'claude'], { answer: 'list-with-error,exit', check: true, findProgram: dotnetOnPath });
  assert.equal(failed.code, 3);
  assert.equal(failed.out, LIST_WITH_ERROR);
  assert.ok(failed.err.includes('The repair round failed, so the list stays as it is. claude failed: it ended with exit code 3\n'));
  assert.equal(failed.calls.length, 2);
});

test('without dotnet the list is not checked: one note with the build command, exit 0', async (t) => {
  const result = await runWithFake(t, ['plate.png', '-a', 'claude'], { answer: 'list-with-error,list', check: true });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.out, LIST_WITH_ERROR);
  assert.equal(result.calls.length, 1);
  assert.ok(
    result.err.endsWith(`Note: The list is not checked: dotnet was not found on PATH. With the .NET SDK installed, build the checker once with: ${BUILD}\n`),
    result.err,
  );
});

test('without the build the list is not checked: one note with the build command, exit 0', async (t) => {
  const result = await runWithFake(t, ['plate.png', '-a', 'claude'], {
    answer: 'list-with-error,list',
    check: true,
    findProgram: (name) => (name === 'dotnet' ? '/usr/bin/dotnet' : null),
    overrides: { checkerDll: path.join(tempDir(t), 'ListCheck.dll') },
  });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.out, LIST_WITH_ERROR);
  assert.equal(result.calls.length, 1);
  assert.ok(result.err.endsWith(`Note: The list is not checked: the checker is not built. Build it once with: ${BUILD}\n`), result.err);
});

test('a checker that does not work is said so, and the list is written unchecked', { skip: DOTNET === null && 'dotnet is not on PATH' }, async (t) => {
  // A file that is no program in the place of the checker.
  const broken = writeSample(tempDir(t), 'ListCheck.dll', 'not a program');
  const result = await runWithFake(t, ['plate.png', '-a', 'claude'], {
    answer: 'list-with-error',
    check: true,
    findProgram: dotnetOnPath,
    overrides: { checkerDll: broken },
  });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.out, LIST_WITH_ERROR);
  assert.match(result.err, /Note: The list is not checked: the checker did not work \(.+\)\.\n$/);
});
