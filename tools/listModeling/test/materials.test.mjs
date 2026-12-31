// Render materials: a run that is told `create-materials: true` in its prompt.md, or
// --create-materials on the command line, sends the text on materials and an example list
// that has them, says after the description that materials are wanted, and judges what the
// list declares and sets. Any other run says in one line that no material is wanted. No AI
// tool is asked: a run is a dry run, or is given the stand-in.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { checkListFile, checkerPath, judgeMaterials } from '../src/check.mjs';
import { helpText, parseCommandLine } from '../src/cli.mjs';
import { parsePromptFile } from '../src/configFolder.mjs';
import { EXIT, ToolError } from '../src/errors.mjs';
import { classifyInputs, stageInputs } from '../src/inputs.mjs';
import { promptFileText } from '../src/newFolder.mjs';
import {
  ASSEMBLY_EXAMPLE_FILE,
  CLOSING_LINE,
  EXAMPLE_FILES,
  FIT_TEXT_FILE,
  MADE_BY_LINES,
  MATERIALS_EXAMPLE_FILE,
  MATERIALS_LINES,
  MATERIALS_TEXT_FILE,
  buildPrompt,
  buildRepairPrompt,
  loadReference,
} from '../src/prompt.mjs';
import { resolveRequest } from '../src/resolve.mjs';
import { findProgram, startProgram } from '../src/spawn.mjs';
import { GOOD_LIST } from './fakes/answers.mjs';
import { TOOL_DIR, runTool, runWithFake, tempDir, writeSample } from './helpers.mjs';

const REPOSITORY = path.resolve(TOOL_DIR, '..', '..');
const MATERIALS_FILE = path.join(TOOL_DIR, 'prompts', MATERIALS_TEXT_FILE);
const DOTNET = findProgram('dotnet', { env: process.env, platform: process.platform });
const BUILD = `dotnet build "${path.join(REPOSITORY, 'tools', 'listCheck', 'ListCheck.csproj')}" -c Release`;
// A list is read with the real checker, which the test script builds first.
const withChecker = { skip: DOTNET !== null && fs.existsSync(checkerPath()) ? false : `the checker is not built: ${BUILD}` };
const dotnetOnPath = (name) => (name === 'dotnet' ? DOTNET : null);

const lines = (...text) => `${text.join('\n')}\n`;
const readPlain = (file) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const count = (text, part) => text.split(part).length - 1;

// A config folder: a prompt.md with the given lines, and the files named, each with the
// content given for it or with the sample of its extension.
function configFolder(t, promptLines, files = {}) {
  const folder = tempDir(t);
  for (const [name, content] of Object.entries(files)) writeSample(folder, name, content ?? undefined);
  writeSample(folder, 'prompt.md', lines('# Lamp Base', '', '- ai-tool: claude', ...promptLines));
  return folder;
}

// A request on a POSIX machine, with the AI tool named on the command line.
function resolve(argv, config) {
  return resolveRequest({
    flags: parseCommandLine(['-a', 'claude', ...argv]),
    config,
    configFile: config ? '/work/lamp/prompt.md' : undefined,
    configFolder: config ? '/work/lamp' : undefined,
    cwd: '/work',
    homedir: '/home/demo-user',
    platform: 'linux',
    findProgram: (name) => (name === 'claude' ? '/usr/bin/claude' : null),
  });
}
const PLAIN = { images: ['/work/lamp/img/lamp.png'], imagesWritten: ['img/lamp.png'] };

function usageFailure(action, message) {
  assert.throws(action, (error) => {
    assert.ok(error instanceof ToolError, `expected a ToolError, got ${error}`);
    assert.equal(error.exitCode, EXIT.usage);
    if (message !== undefined) assert.equal(error.message, message);
    return true;
  });
}

// One staged picture, for an AI tool that reads it itself.
function stageOne(t) {
  const file = writeSample(tempDir(t), 'top.png');
  return stageInputs(classifyInputs([file], { fs }), {
    fs,
    tmpdir: tempDir(t),
    findProgram: () => null,
    runProgram: () => ({ ok: false, message: 'no program should have been started' }),
    aiTool: 'claude',
    canReadPdf: true,
  });
}

// A small repository of its own: a guide, the two texts that are sent only sometimes, a
// syntax reference and the examples.
function sampleRepository(t) {
  const root = tempDir(t);
  const toolDir = path.join(root, 'tools', 'listModeling');
  writeSample(toolDir, 'prompts/guide.md', '# Guide\n\nWrite a list.\n');
  writeSample(toolDir, `prompts/${FIT_TEXT_FILE}`, '# Fits\n\nOne part keeps its size.\n');
  writeSample(toolDir, `prompts/${MATERIALS_TEXT_FILE}`, '# Materials\n\nDeclare them.\n');
  writeSample(root, 'docs/syntax.md', '# List Syntax\n\n- key: value\n');
  for (const name of [...EXAMPLE_FILES, MATERIALS_EXAMPLE_FILE]) writeSample(root, `examples/${name}`, `# Element: ${name}\n`);
  return { root, toolDir };
}

// The answers of the stand-in are lists a test writes itself.
function answers(t, ...texts) {
  const folder = tempDir(t);
  return texts.map((text, index) => `@${writeSample(folder, `answer-${index + 1}.md`, text)}`).join(',');
}

// ---- the line of a prompt.md ----------------------------------------------------------

test('a prompt.md reads create-materials under any spelling, and a prompt.md without the line has no such value', () => {
  for (const key of ['create-materials', 'createMaterials', 'Create Materials', 'create_materials', 'CREATE-MATERIALS']) {
    const read = parsePromptFile(lines(`- ${key}: TRUE`, '- image: lamp.png'));
    assert.deepEqual(read.notes, [], key);
    assert.deepEqual(read.values, { createMaterials: 'true', images: ['lamp.png'] }, key);
  }
  assert.deepEqual(parsePromptFile(lines('- image: lamp.png')).values, { images: ['lamp.png'] });
});

test('the line takes true, yes, false and no; without it, or with nothing after the colon, no material is wanted', () => {
  for (const [word, wanted] of [['true', true], ['yes', true], ['false', false], ['no', false]]) {
    const request = resolve(['-c', 'lamp'], { ...PLAIN, createMaterials: word });
    assert.equal(request.createMaterials, wanted, word);
    assert.equal(request.createMaterialsSource, 'config', word);
  }
  for (const config of [PLAIN, { ...PLAIN, createMaterials: '' }]) {
    const request = resolve(['-c', 'lamp'], config);
    assert.equal(request.createMaterials, false);
    assert.equal(request.createMaterialsSource, 'default');
  }
  const bare = resolve(['lamp.png']);
  assert.equal(bare.createMaterials, false);
  assert.equal(bare.createMaterialsSource, 'default');
});

test('a word the line cannot take is a wrong call that names the file and the two words', async (t) => {
  usageFailure(
    () => resolve(['-c', 'lamp'], { ...PLAIN, createMaterials: 'on' }),
    'create-materials in the prompt.md (/work/lamp/prompt.md) is "on". Write true or false.',
  );

  const folder = configFolder(t, ['- create-materials: maybe', '- image: lamp.png'], { 'lamp.png': null });
  const result = await runTool(t, ['--config', folder, '--dry-run']);
  assert.equal(result.code, 2);
  assert.equal(result.out, '');
  assert.equal(result.err, `listModeling: create-materials in the prompt.md (${path.join(folder, 'prompt.md')}) is "maybe". Write true or false.\n`);
});

// ---- the option --------------------------------------------------------------------------

test('--create-materials turns it on for one run, and wins over a prompt.md that says false', () => {
  assert.equal(parseCommandLine(['lamp.png', '--create-materials']).createMaterials, true);
  // A call without the option reads as it always did.
  assert.equal('createMaterials' in parseCommandLine(['lamp.png']), false);
  // It takes no value.
  usageFailure(() => parseCommandLine(['lamp.png', '--create-materials=true']));

  const onCommandLine = resolve(['lamp.png', '--create-materials']);
  assert.equal(onCommandLine.createMaterials, true);
  assert.equal(onCommandLine.createMaterialsSource, 'flag');

  const overFalse = resolve(['-c', 'lamp', '--create-materials'], { ...PLAIN, createMaterials: 'false' });
  assert.equal(overFalse.createMaterials, true);
  assert.equal(overFalse.createMaterialsSource, 'flag');

  // The line is read only when it is the one used, as the process line is.
  assert.equal(resolve(['-c', 'lamp', '--create-materials'], { ...PLAIN, createMaterials: 'maybe' }).createMaterials, true);
});

test('--create-materials without an image is refused, and nothing is saved', async (t) => {
  const alone = await runTool(t, ['--create-materials']);
  assert.equal(alone.code, 2);
  assert.equal(alone.err, 'listModeling: No image was given, and --create-materials needs one.\n');

  const saving = await runTool(t, ['-a', 'claude', '--create-materials']);
  assert.equal(saving.code, 2);
  assert.equal(
    saving.err,
    'listModeling: No image was given, and --create-materials needs one. To save the AI tool, model or effort, give only -a, -m or -e.\n',
  );
  assert.equal(fs.existsSync(saving.settingsFile), false);
});

test('--run and --assembly-report do not go with --create-materials', async (t) => {
  const work = tempDir(t);
  writeSample(work, 'bracket.md', GOOD_LIST);

  const built = await runTool(t, ['--run', 'bracket.md', '--create-materials'], { cwd: work });
  assert.equal(built.code, 2);
  assert.ok(built.err.startsWith('listModeling: --run does not go with --create-materials.\n'), built.err);

  const report = await runTool(t, ['--assembly-report', '--create-materials'], { cwd: work });
  assert.equal(report.code, 2);
  assert.ok(report.err.startsWith('listModeling: --assembly-report does not go with --create-materials.\n'), report.err);
  assert.deepEqual(fs.readdirSync(work), ['bracket.md']);
});

test('the help names the option and the line of a prompt.md', () => {
  const text = helpText('1.2.3');
  assert.match(text, /^ {6}--create-materials {3}the list also makes render materials/m);
  assert.ok(text.includes('The line "create-materials: true" of a\nprompt.md says the same'));
});

// ---- the text and the example -----------------------------------------------------------

test('the materials text holds no long dash, no character outside plain ASCII and no path of a machine', () => {
  const text = fs.readFileSync(MATERIALS_FILE, 'utf8');
  text.split('\n').forEach((line, index) => {
    for (const character of line) {
      const code = character.codePointAt(0);
      assert.ok(
        code === 0x09 || code === 0x0d || (code >= 0x20 && code <= 0x7e),
        `prompts/${MATERIALS_TEXT_FILE} line ${index + 1} holds U+${code.toString(16).toUpperCase().padStart(4, '0')}`,
      );
    }
  });
  assert.doesNotMatch(text, /[A-Za-z]:[\\/]|\/(home|Users)\//, 'the materials text holds a path of a machine');
  // It tells the AI to name no file, and names none itself but the example it points at.
  assert.doesNotMatch(text, /\.rmtl/);
});

test('every key the materials text names is in the syntax reference, which has a "Materials" section', () => {
  const text = fs.readFileSync(MATERIALS_FILE, 'utf8');
  const { syntax } = loadReference({ fs });
  const named = [...text.matchAll(/`([^`]+)`/g)].map((match) => match[1]);
  assert.ok(named.length >= 5, 'the materials text names hardly anything in backticks');
  for (const term of new Set(named)) {
    assert.ok(syntax.includes(term), `the materials text names \`${term}\`, which the syntax reference does not hold`);
  }
  // The text sends the reader to that section by its name.
  assert.ok(text.includes('under "Materials"'));
  assert.match(syntax, /^## Materials$/m);
});

test('the materials text and its example are read only when a run asks for materials', () => {
  const loaded = loadReference({ fs, materials: true });
  assert.equal(loaded.materials, readPlain(MATERIALS_FILE).replace(/\s+$/, ''));
  assert.ok(loaded.materials.startsWith('# Materials\n'));
  assert.deepEqual(loaded.examples.map((example) => example.name), [...EXAMPLE_FILES, MATERIALS_EXAMPLE_FILE]);
  assert.equal(loaded.examples.at(-1).text, readPlain(path.join(REPOSITORY, 'examples', MATERIALS_EXAMPLE_FILE)));
  // The text points at its example by name.
  assert.ok(loaded.materials.includes(MATERIALS_EXAMPLE_FILE));

  for (const plain of [loadReference({ fs }), loadReference({ fs, materials: false })]) {
    assert.equal('materials' in plain, false);
    assert.deepEqual(plain.examples.map((example) => example.name), EXAMPLE_FILES);
  }

  // In an assembly run that places parts, the example that imports comes first.
  assert.deepEqual(
    loadReference({ fs, assemble: 'both', materials: true }).examples.map((example) => example.name),
    [...EXAMPLE_FILES, ASSEMBLY_EXAMPLE_FILE, MATERIALS_EXAMPLE_FILE],
  );
});

test('a missing materials text is a clear exit 1 that names the file, and only a run that sends it needs it', (t) => {
  const { toolDir } = sampleRepository(t);
  const file = path.join(toolDir, 'prompts', MATERIALS_TEXT_FILE);
  fs.rmSync(file);
  assert.throws(
    () => loadReference({ fs, toolDir, materials: true }),
    (error) => {
      assert.ok(error instanceof ToolError);
      assert.equal(error.exitCode, EXIT.failed);
      assert.equal(
        error.message,
        `The text on render materials was not found: ${file}\n` +
          'listModeling reads it from the repository it is part of. Run the tool from a complete copy of the repository.',
      );
      return true;
    },
  );
  assert.doesNotThrow(() => loadReference({ fs, toolDir }));
});

test('the example list with materials passes the judge the AI is held to', withChecker, async () => {
  const machine = { startProgram, env: process.env, platform: process.platform };
  const check = await checkListFile(path.join(REPOSITORY, 'examples', MATERIALS_EXAMPLE_FILE), { dotnet: DOTNET, dll: checkerPath() }, machine);
  assert.equal(check.ok, true);
  assert.deepEqual([check.errors, check.warnings, check.infos], [[], [], []]);
  assert.deepEqual(check.materials.map((material) => material.name), ['Brushed Steel', 'Red ABS', 'Clear Lens']);
  // It shows both ways to set a material: on a layer, and on a part.
  assert.deepEqual([...new Set(check.materialUses.map((use) => use.on))].sort(), ['layer', 'objects']);
  assert.deepEqual(judgeMaterials(check), check);
});

// ---- the prompt ---------------------------------------------------------------------------

test('the two lines after the description are these, word for word', () => {
  assert.equal(MATERIALS_LINES.wanted, 'Materials: wanted. Declare them in the # Document block and set them, as the materials guide says.');
  assert.equal(MATERIALS_LINES.none, 'Materials: none. Do not declare or set a material.');
});

test('a run that asks for materials: the text after the fit text, the example after the others, the line after Made by', (t) => {
  const staging = stageOne(t);
  const loaded = loadReference({ fs, assemble: 'both', fit: true, materials: true });
  const prompt = buildPrompt({ reference: loaded, staging, description: 'A lamp base.', process: 'fdm' });

  const parts = [
    '<guide>\n',
    '<assemble_guide>\n',
    '<fit_guide>\n',
    `<materials_guide>\n${loaded.materials}\n</materials_guide>`,
    '<syntax_reference>\n',
    '<example_list file="bracket.md">',
    `<example_list file="${ASSEMBLY_EXAMPLE_FILE}">`,
    `<example_list file="${MATERIALS_EXAMPLE_FILE}">`,
    '<parts>\n',
    '<description_from_the_person>\n',
    'The sizes and facts in that description win over what a picture seems to show.',
    `\n\n${MADE_BY_LINES.fdm}\n\n${MATERIALS_LINES.wanted}\n\n${CLOSING_LINE}\n`,
  ];
  const places = parts.map((part) => {
    assert.equal(count(prompt, part), 1, `not exactly once in the prompt: ${part.slice(0, 60)}`);
    return prompt.indexOf(part);
  });
  assert.deepEqual(places, [...places].sort((a, b) => a - b), 'the parts are not in order');
  assert.ok(prompt.includes('</fit_guide>\n\n<materials_guide>\n'), 'the materials text does not follow the fit text');
  assert.ok(prompt.includes('</materials_guide>\n\n<syntax_reference>\n'), 'the syntax reference does not follow the materials text');
  assert.ok(!prompt.includes(MATERIALS_LINES.none));

  // Without a fit text and without a process, the text follows the guide and the line the rule.
  const bare = buildPrompt({ reference: loadReference({ fs, materials: true }), staging, description: 'A lamp base.' });
  assert.ok(bare.includes('</guide>\n\n<materials_guide>\n'));
  assert.ok(bare.endsWith(`win over what a picture seems to show.\n\n${MATERIALS_LINES.wanted}\n\n${CLOSING_LINE}\n`));
  // Without a description the line still follows.
  const silent = buildPrompt({ reference: loadReference({ fs, materials: true }), staging, description: '' });
  assert.ok(silent.endsWith(`Work from the inputs alone.\n</description_from_the_person>\n\n${MATERIALS_LINES.wanted}\n\n${CLOSING_LINE}\n`));
});

test('a run that asks for no material says so in one line, and nothing else is new', (t) => {
  const { toolDir } = sampleRepository(t);
  const staging = stageOne(t);
  const run = { description: 'A plate, 5 thick.', files: 'attached', staging };

  const off = buildPrompt({ ...run, reference: loadReference({ fs, toolDir }) });
  assert.equal(count(off, MATERIALS_LINES.none), 1);
  assert.ok(off.endsWith(`win over what a picture seems to show.\n\n${MATERIALS_LINES.none}\n\n${CLOSING_LINE}\n`));
  assert.ok(!off.includes('materials_guide'));
  assert.ok(!off.includes(MATERIALS_EXAMPLE_FILE));
  assert.ok(!off.includes('Declare them.'));

  // The run that asks is the same prompt with three things changed.
  const on = buildPrompt({ ...run, reference: loadReference({ fs, toolDir, materials: true }) });
  assert.equal(
    on,
    off
      .replace('</guide>\n\n', '</guide>\n\n<materials_guide>\n# Materials\n\nDeclare them.\n</materials_guide>\n\n')
      .replace(
        '</example_list>\n\n<inputs>',
        `</example_list>\n\n<example_list file="${MATERIALS_EXAMPLE_FILE}">\n# Element: ${MATERIALS_EXAMPLE_FILE}\n</example_list>\n\n<inputs>`,
      )
      .replace(MATERIALS_LINES.none, MATERIALS_LINES.wanted),
  );
});

test('the prompt of a repair round says the same about materials as the first prompt', (t) => {
  const staging = stageOne(t);
  for (const materials of [true, false]) {
    const repair = buildRepairPrompt({
      reference: loadReference({ fs, materials }),
      staging,
      description: 'A lamp base.',
      list: '# Element: Boolean\n',
      report: ['error: The list declares no material.'],
    });
    const line = materials ? MATERIALS_LINES.wanted : MATERIALS_LINES.none;
    assert.ok(repair.includes(`win over what a picture seems to show.\n\n${line}\n\n<list_to_correct>\n`), String(materials));
    assert.equal(repair.includes('<materials_guide>\n'), materials);
    assert.equal(repair.includes(`<example_list file="${MATERIALS_EXAMPLE_FILE}">`), materials);
    assert.equal(count(repair, MATERIALS_LINES.wanted) + count(repair, MATERIALS_LINES.none), 1);
  }
});

// ---- the dry run ----------------------------------------------------------------------------

test('the dry run says whether materials are wanted, and where that was said', async (t) => {
  const off = await runTool(t, ['lamp.png', '-a', 'claude', '--dry-run'], { samples: ['lamp.png'] });
  assert.equal(off.code, 0, off.err);
  assert.ok(off.out.includes('\nFit text: no\nMaterials: no\nDescription from the person:\n'), off.out.slice(-400));
  assert.ok(off.out.includes(`\n${MATERIALS_LINES.none}\n\n${CLOSING_LINE}\n`));
  assert.ok(!off.out.includes('<materials_guide>'));

  const on = await runTool(t, ['lamp.png', '-a', 'claude', '--create-materials', '--dry-run'], { samples: ['lamp.png'] });
  assert.equal(on.code, 0, on.err);
  assert.ok(on.out.includes('\nFit text: no\nMaterials: yes, prompts/materials.md is sent (from the command line)\nDescription from the person:\n'), on.out.slice(-400));
  assert.ok(on.out.includes('<materials_guide>\n# Materials\n'));
  assert.ok(on.out.includes(`<example_list file="${MATERIALS_EXAMPLE_FILE}">\n`));
  assert.ok(on.out.includes(`\n${MATERIALS_LINES.wanted}\n\n${CLOSING_LINE}\n`));

  const written = configFolder(t, ['- create-materials: yes', '- image: lamp.png'], { 'lamp.png': null });
  const fromFile = await runTool(t, ['--config', written, '--dry-run']);
  assert.equal(fromFile.code, 0, fromFile.err);
  assert.match(fromFile.out, /^Materials: yes, prompts\/materials\.md is sent \(from the prompt\.md\)$/m);

  const refused = configFolder(t, ['- create-materials: false', '- image: lamp.png'], { 'lamp.png': null });
  const offInFile = await runTool(t, ['--config', refused, '--dry-run']);
  assert.match(offInFile.out, /^Materials: no$/m);
  // The option wins over that line.
  const overFile = await runTool(t, ['--config', refused, '--create-materials', '--dry-run']);
  assert.match(overFile.out, /^Materials: yes, prompts\/materials\.md is sent \(from the command line\)$/m);
});

// ---- a whole run, with the stand-in for the AI ------------------------------------------

// The plate of the stand-in with its layer given a material the list does not declare, on
// line 15, and the same list with the material declared.
const SETS_UNDECLARED = GOOD_LIST.replace('- LayerName: Plate\n', '- LayerName: Plate\n- LayerMaterial: Brushed Steel\n');
const DECLARES_IT = SETS_UNDECLARED.replace(
  '  - Plate: #4682b4\n',
  '  - Plate: #4682b4\n- materials:\n  - Brushed Steel\n    - color: #4682b4\n    - metallic: 1\n    - roughness: 0.35\n',
);
const NO_MATERIAL = "error: The list declares no material. Declare each material under 'materials' in the '# Document' block, and set it with LayerMaterial or set-material.";
const NOT_DECLARED = "error, line 15: Material 'Brushed Steel' is set and not declared. Declare it under 'materials' in the '# Document' block.";

test('an answer that sets a material it does not declare goes back once, and the corrected list is written: exit 0', withChecker, async (t) => {
  const result = await runWithFake(t, ['plate.png', '-a', 'claude', '-p', 'A steel plate, 5 thick.', '--create-materials'], {
    answer: answers(t, SETS_UNDECLARED, DECLARES_IT),
    check: true,
    findProgram: dotnetOnPath,
  });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.out, DECLARES_IT);
  assert.equal(result.calls.length, 2);

  const told = result.err.split('\n').filter((line) => !/^claude answered after /.test(line));
  assert.deepEqual(told, [
    'Asking claude for the list. This can take several minutes.',
    'The checker found 2 errors in the list:',
    `  ${NO_MATERIAL}`,
    `  ${NOT_DECLARED}`,
    'Asking for a corrected list (repair round 1 of 1).',
    'The corrected list has no errors.',
    '',
  ]);

  // Both prompts ask for materials, and the second holds the list and what was found.
  const [first, second] = result.calls;
  for (const call of [first, second]) {
    assert.ok(call.stdin.includes('<materials_guide>\n# Materials\n'));
    assert.equal(count(call.stdin, MATERIALS_LINES.wanted), 1);
  }
  assert.ok(first.stdin.endsWith(`${MATERIALS_LINES.wanted}\n\n${CLOSING_LINE}\n`));
  assert.ok(second.stdin.includes('\n15 | - LayerMaterial: Brushed Steel\n'));
  assert.ok(second.stdin.includes(`${NO_MATERIAL}\n${NOT_DECLARED}\n</parser_report>`));
});

test('without the setting the same answer is written as it is, and --no-check judges nothing', withChecker, async (t) => {
  // The parser only notes a material that is not declared: the model may hold it.
  const plain = await runWithFake(t, ['plate.png', '-a', 'claude'], { answer: answers(t, SETS_UNDECLARED), check: true, findProgram: dotnetOnPath });
  assert.equal(plain.code, 0, plain.err);
  assert.equal(plain.out, SETS_UNDECLARED);
  assert.equal(plain.calls.length, 1);
  assert.ok(plain.err.includes('The checker found nothing wrong with the list.\n'), plain.err);
  assert.equal(count(plain.calls[0].stdin, MATERIALS_LINES.none), 1);

  const unchecked = await runWithFake(t, ['plate.png', '-a', 'claude', '--create-materials'], { answer: answers(t, SETS_UNDECLARED) });
  assert.equal(unchecked.code, 0, unchecked.err);
  assert.equal(unchecked.out, SETS_UNDECLARED);
  assert.equal(unchecked.calls.length, 1);
  assert.ok(!unchecked.err.includes('checker'), unchecked.err);
});

test('a list with a material that is declared and never set is written with a warning, and no repair round', withChecker, async (t) => {
  const unused = DECLARES_IT.replace('- LayerMaterial: Brushed Steel\n', '');
  const result = await runWithFake(t, ['plate.png', '-a', 'claude', '--create-materials'], { answer: answers(t, unused), check: true, findProgram: dotnetOnPath });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.calls.length, 1);
  assert.ok(
    result.err.includes(
      'The checker found 1 warning in the list:\n' +
        "  warning, line 10: Material 'Brushed Steel' is declared and never set. Set it with LayerMaterial or set-material, or take it out.\n",
    ),
    result.err,
  );
});

// ---- an assembly run --------------------------------------------------------------------------

const STL = 'solid plate\n facet normal 0 0 1\n  outer loop\n   vertex 0 0 0\n   vertex 4 0 0\n   vertex 0 3 0\n  endloop\n endfacet\nendsolid plate\n';

// A config folder of a shelf that asks for materials: a plate (a mesh) and a bracket (a list).
function shelfFolder(t, type) {
  return configFolder(t, ['- assemble: true', `- type: ${type}`, '- create-materials: true', '- image: parts/', '- output: lists/shelf.md'], {
    'parts/plate.stl': STL,
    'parts/bracket.md': GOOD_LIST,
  });
}

const PLACED = lines(
  '<!-- A plate with a bracket on it. -->',
  '',
  '# Document',
  '',
  '- units: mm',
  '',
  '# Element: Boolean',
  '',
  '## Plate',
  '',
  '- Import: plate.stl',
  '- position: 0, 0',
  '',
  '## Bracket',
  '',
  '- Import: "bracket.md"',
  '- position: 0, 0',
  '- z-position: 10',
);
// The same with a part of the list's own, without a material and with one.
const WITH_FRAME = `${PLACED}\n# Element: Boolean\n\n## Frame\n\n- LayerName: Frame\n- width: 6\n- height: 6\n- depth: .5\n`;
const WITH_OAK_FRAME = WITH_FRAME.replace('- units: mm\n', '- units: mm\n- materials:\n  - Oak\n    - color: #b08d57\n    - roughness: 0.7\n').replace(
  '- LayerName: Frame\n',
  '- LayerName: Frame\n- LayerMaterial: Oak\n',
);
const withParts = (list) => list.replace('- Import: plate.stl', '- Import: ../parts/plate.stl').replace('- Import: "bracket.md"', '- Import: ../parts/bracket.md');

test('an assembly run that only places parts owes no material, and still sends the text', withChecker, async (t) => {
  const folder = shelfFolder(t, 'assembly');
  const result = await runWithFake(t, ['--config', folder], { answer: answers(t, PLACED), check: true, findProgram: dotnetOnPath, samples: [] });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.calls.length, 1);
  assert.ok(result.err.includes('The checker found nothing wrong with the list.\n'), result.err);
  assert.equal(fs.readFileSync(path.join(folder, 'lists', 'shelf.md'), 'utf8'), withParts(PLACED));

  const prompt = result.calls[0].stdin;
  assert.ok(prompt.includes('<materials_guide>\n# Materials\n'));
  assert.ok(prompt.indexOf(`<example_list file="${ASSEMBLY_EXAMPLE_FILE}">`) < prompt.indexOf(`<example_list file="${MATERIALS_EXAMPLE_FILE}">`));
  assert.ok(prompt.endsWith(`${MATERIALS_LINES.wanted}\n\n${CLOSING_LINE}\n`));
});

test('an assembly run with a part of its own: the part needs a material, and the imports still get their paths', withChecker, async (t) => {
  const folder = shelfFolder(t, 'both');
  const result = await runWithFake(t, ['--config', folder], {
    answer: answers(t, WITH_FRAME, WITH_OAK_FRAME),
    check: true,
    findProgram: dotnetOnPath,
    samples: [],
  });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.calls.length, 2);
  assert.ok(result.err.includes(`The checker found 1 error in the list:\n  ${NO_MATERIAL}\n`), result.err);
  assert.ok(result.err.includes('The corrected list has no errors.\n'), result.err);
  assert.equal(fs.readFileSync(path.join(folder, 'lists', 'shelf.md'), 'utf8'), withParts(WITH_OAK_FRAME));
  // The repair round got the list as the AI wrote it, with the names of the parts.
  assert.ok(result.calls[1].stdin.includes('| - Import: plate.stl\n'));
});

// ---- --new ------------------------------------------------------------------------------------

test('--new writes create-materials: false after assemble, and true when the option is given with it', async (t) => {
  const work = tempDir(t);
  const off = await runTool(t, ['--new', 'lamp'], { cwd: work });
  assert.equal(off.code, 0, off.err);
  assert.equal(off.err, '');
  const offText = fs.readFileSync(path.join(work, 'lamp', 'prompt.md'), 'utf8');
  assert.equal(offText, '# Lamp\n\n- ai-tool:\n- model:\n- effort:\n- timeout:\n- assemble: false\n- create-materials: false\n- image:\n- output:\n- prompt:\n');
  assert.equal(parsePromptFile(offText).values.createMaterials, 'false');

  for (const [name, argv] of [['first', ['--new', 'first', '--create-materials']], ['second', ['--create-materials', '--new', 'second']]]) {
    const on = await runTool(t, argv, { cwd: work });
    assert.equal(on.code, 0, on.err);
    assert.equal(on.err, '', name);
    const text = fs.readFileSync(path.join(work, name, 'prompt.md'), 'utf8');
    assert.match(text, /^- assemble: false\n- create-materials: true\n- image:$/m, name);
    const read = parsePromptFile(text);
    assert.deepEqual(read.notes, []);
    assert.equal(read.values.createMaterials, 'true');
  }

  assert.equal(
    promptFileText('Lamp', { aiTool: '', model: '', effort: '', images: [], output: '', prompt: '', createMaterials: true }),
    '# Lamp\n\n- ai-tool:\n- model:\n- effort:\n- timeout:\n- assemble: false\n- create-materials: true\n- image:\n- output:\n- prompt:\n',
  );
});

test('a folder made with --new --create-materials runs with materials once a picture is there', async (t) => {
  const work = tempDir(t);
  const made = await runTool(t, ['--new', 'lamp', '-a', 'claude', '-i', 'img/', '--create-materials'], { cwd: work });
  assert.equal(made.code, 0, made.err);
  writeSample(path.join(work, 'lamp'), 'img/top.png');

  const result = await runTool(t, ['--config', 'lamp', '--dry-run'], { cwd: work });
  assert.equal(result.code, 0, result.err);
  assert.match(result.out, /^Materials: yes, prompts\/materials\.md is sent \(from the prompt\.md\)$/m);
});
