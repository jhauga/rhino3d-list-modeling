// Assemble: a run whose files of `image` are the parts of an assembly. These tests cover
// the switch (--assemble, and `assemble`, `sketch` and `type` in a prompt.md) and the rules
// for the files. No AI tool is asked: a run is a dry run, or is given the stand-in.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import {
  ASSEMBLE_TYPES,
  LIST_PART_BYTES,
  checkParts,
  describeAssembly,
  gatherFiles,
  importNotes,
  isImportable,
  judgeImports,
  readAssemble,
  readType,
  resolveImports,
} from '../src/assemble.mjs';
import { checkerPath } from '../src/check.mjs';
import { parseCommandLine } from '../src/cli.mjs';
import { parsePromptFile, readConfigFolder } from '../src/configFolder.mjs';
import { EXIT, ToolError } from '../src/errors.mjs';
import { classifyInputs, stageInputs } from '../src/inputs.mjs';
import { describeModel } from '../src/prepare/model3dm.mjs';
import { ASSEMBLE_TEXTS, ASSEMBLY_EXAMPLE_FILE, CLOSING_LINE, EXAMPLE_FILES, buildPrompt, buildRepairPrompt, loadReference } from '../src/prompt.mjs';
import { resolveRequest } from '../src/resolve.mjs';
import { findProgram } from '../src/spawn.mjs';
import { GOOD_LIST, LIST_WITH_ERROR } from './fakes/answers.mjs';
import { SYSTEM, TOOL_DIR, runTool, runWithFake, tempDir, writeSample } from './helpers.mjs';

const REPOSITORY = path.resolve(TOOL_DIR, '..', '..');
const DOTNET = findProgram('dotnet', { env: process.env, platform: process.platform });
const BUILD = `dotnet build "${path.join(REPOSITORY, 'tools', 'listCheck', 'ListCheck.csproj')}" -c Release`;
// A part that is a list is read with the real checker, which the test script builds first.
const withChecker = { skip: DOTNET !== null && fs.existsSync(checkerPath()) ? false : `the checker is not built: ${BUILD}` };
const dotnetOnPath = (name) => (name === 'dotnet' ? DOTNET : null);

// Small files of each kind a part can be. The STEP file is the tracked fixture.
const STL = 'solid plate\n facet normal 0 0 1\n  outer loop\n   vertex 0 0 0\n   vertex 4 0 0\n   vertex 0 3 0\n  endloop\n endfacet\nendsolid plate\n';
const OBJ = 'o plate\nv 0 0 0\nv 4 0 0\nv 0 3 0\nf 1 2 3\n';
const STEP = fs.readFileSync(path.join(REPOSITORY, 'tests', 'fixtures', 'imports', 'box.step'), 'utf8');
const GCODE = 'G21\nG90\nG1 X10 Y10 F300\nG1 X20 Y10\n';

const NEEDS_A_MODEL =
  'Assemble needs at least one 3D model among the files of image: a Rhino model (.3dm), a mesh (.stl, .obj), ' +
  'a STEP file (.step, .stp) or a list (.md, .txt).';

const lines = (...text) => `${text.join('\n')}\n`;

/**
 * Makes a config folder: a prompt.md with the given lines, and the files named, each with
 * the content given for it or with the sample of its extension.
 */
function configFolder(t, promptLines, files = {}) {
  const folder = tempDir(t);
  for (const [name, content] of Object.entries(files)) writeSample(folder, name, content ?? undefined);
  writeSample(folder, 'prompt.md', lines('# Shelf', '', '- ai-tool: claude', ...promptLines));
  return folder;
}

function usageFailure(action, pattern) {
  assert.throws(action, (error) => {
    assert.ok(error instanceof ToolError, `expected a ToolError, got ${error}`);
    assert.equal(error.exitCode, EXIT.usage);
    if (typeof pattern === 'string') assert.equal(error.message, pattern);
    else assert.match(error.message, pattern);
    return true;
  });
}

// A request on a POSIX machine, with the AI tool named on the command line.
function resolve(argv, config) {
  return resolveRequest({
    flags: parseCommandLine(['-a', 'claude', ...argv]),
    config,
    configFile: config ? '/work/shelf/prompt.md' : undefined,
    configFolder: config ? '/work/shelf' : undefined,
    cwd: '/work',
    homedir: '/home/demo-user',
    platform: 'linux',
    findProgram: (name) => (name === 'claude' ? '/usr/bin/claude' : null),
  });
}

// ---- the three keys of a prompt.md ---------------------------------------------------------

test('a prompt.md reads assemble, sketch and type; a prompt.md without them has none of the three', () => {
  const read = parsePromptFile(lines('- Assemble: TRUE', '- type: Assembly', '- sketch: sketch/idea.png', '- image: parts/'));
  assert.deepEqual(read.notes, []);
  assert.deepEqual(read.values, { assemble: 'true', type: 'assembly', sketches: ['sketch/idea.png'], images: ['parts/'] });

  assert.deepEqual(parsePromptFile(lines('- image: plate.png')).values, { images: ['plate.png'] });
});

test('sketch takes paths the way image does: on its line, nested, quoted, and under the name sketches', () => {
  assert.deepEqual(parsePromptFile(lines('- sketch: idea.png')).values, { sketches: ['idea.png'] });
  assert.deepEqual(parsePromptFile(lines('- sketches: "front view.png", "side view.png"')).values, { sketches: ['front view.png', 'side view.png'] });
  assert.deepEqual(parsePromptFile(lines('- sketch:', '  - idea.png', '  - "sketch/*.jpg"', '  - sketch/')).values, {
    sketches: ['idea.png', 'sketch/*.jpg', 'sketch/'],
  });
  assert.deepEqual(parsePromptFile(lines('- sketch: idea.png', '  - more.png')).values, { sketches: ['idea.png', 'more.png'] });
  assert.deepEqual(parsePromptFile(lines('- sketch:')).values, { sketches: [] });
  // A line nested under sketch is a path, and gives no note.
  assert.deepEqual(parsePromptFile(lines('- sketch:', '  - idea.png')).notes, []);
});

test('the keys ignore case, spaces, hyphens and underscores, and a value loses its quotes', () => {
  assert.deepEqual(parsePromptFile(lines('- ASSEMBLE: "Yes"', '- Type: `both`')).values, { assemble: 'yes', type: 'both' });
  assert.deepEqual(parsePromptFile(lines('assemble: on', 'type: model')).values, { assemble: 'on', type: 'model' });
});

test('a config folder passes the lines of an assembly on, with the sketch paths made complete', (t) => {
  const folder = configFolder(t, ['- assemble: true', '- type: both', '- image: parts/plate.stl', '- sketch:', '  - sketch/idea.png', '  - "~/shared/idea.png"']);
  const machine = { fs, cwd: tempDir(t), homedir: path.join(folder, 'home'), platform: process.platform };
  const { config } = readConfigFolder(folder, machine);
  assert.equal(config.assemble, 'true');
  assert.equal(config.type, 'both');
  assert.deepEqual(config.sketchesWritten, ['sketch/idea.png', '~/shared/idea.png']);
  assert.deepEqual(config.sketches, [path.join(folder, 'sketch', 'idea.png'), path.join(folder, 'home', 'shared', 'idea.png')]);

  // Without the lines the config holds none of them.
  const plain = readConfigFolder(configFolder(t, ['- image: plate.png']), machine).config;
  for (const key of ['assemble', 'type', 'sketches', 'sketchesWritten']) assert.ok(!(key in plain), key);
});

// ---- on and off ----------------------------------------------------------------------------

test('assemble is on for true, yes and on, off for false, no and off, and off when nothing is written', () => {
  for (const word of ['true', 'yes', 'on']) assert.equal(readAssemble(word, 'in the prompt.md'), true, word);
  for (const word of ['false', 'no', 'off', '', undefined]) assert.equal(readAssemble(word, 'in the prompt.md'), false, String(word));
  usageFailure(() => readAssemble('maybe', 'in the prompt.md (shelf/prompt.md)'), 'assemble in the prompt.md (shelf/prompt.md) is "maybe". Write true or false.');
  usageFailure(() => readAssemble('1', 'in the prompt.md'), /Write true or false\.$/);
});

test('a request is an assembly with assemble: true in the prompt.md, in any case, or with --assemble', () => {
  const images = { images: ['/work/shelf/plate.stl'], imagesWritten: ['plate.stl'] };
  for (const word of ['true', 'yes', 'on']) {
    const request = resolve(['--config', 'shelf'], { ...images, assemble: word });
    assert.equal(request.assemble, true, word);
    assert.equal(request.type, 'model', word);
    assert.deepEqual(request.sketchSources, [], word);
  }
  // The values of a prompt.md are in lower case already: readConfigFolder gives them so.
  assert.equal(parsePromptFile('- assemble: TRUE').values.assemble, 'true');

  for (const word of ['false', 'no', 'off', undefined]) {
    const request = resolve(['--config', 'shelf'], { ...images, ...(word === undefined ? {} : { assemble: word }) });
    assert.ok(!('assemble' in request), String(word));
    assert.ok(!('type' in request), String(word));
    assert.ok(!('sketchSources' in request), String(word));
    assert.deepEqual(request.notes, [], String(word));
  }

  // The option wins over a prompt.md that says false, and stands in for a line that is not there.
  assert.equal(resolve(['--config', 'shelf', '--assemble'], { ...images, assemble: 'false' }).assemble, true);
  assert.equal(resolve(['--assemble', 'shelf'], images).assemble, true);
});

test('an assemble value that is none of the six words is a wrong call, with or without --assemble', () => {
  const config = { images: ['/work/shelf/plate.stl'], imagesWritten: ['plate.stl'], assemble: 'maybe' };
  const message = 'assemble in the prompt.md (/work/shelf/prompt.md) is "maybe". Write true or false.';
  usageFailure(() => resolve(['--config', 'shelf'], config), message);
  usageFailure(() => resolve(['--config', 'shelf', '--assemble'], config), message);
});

// ---- type and sketch -------------------------------------------------------------------------

test('type is model when it is not written, and model, assembly or both when it is', () => {
  assert.deepEqual(ASSEMBLE_TYPES, ['model', 'assembly', 'both']);
  assert.equal(readType(undefined, 'in the prompt.md'), 'model');
  assert.equal(readType('', 'in the prompt.md'), 'model');
  for (const type of ASSEMBLE_TYPES) assert.equal(readType(type, 'in the prompt.md'), type);
  usageFailure(() => readType('part', 'in the prompt.md (shelf/prompt.md)'), 'type in the prompt.md (shelf/prompt.md) is "part". Write model, assembly or both.');

  const images = { images: ['/work/shelf/plate.stl'], imagesWritten: ['plate.stl'], assemble: 'true' };
  assert.equal(resolve(['-c', 'shelf'], images).type, 'model');
  for (const written of ['Model', 'ASSEMBLY', 'both']) {
    const type = parsePromptFile(`- type: ${written}`).values.type;
    assert.equal(resolve(['-c', 'shelf'], { ...images, type }).type, written.toLowerCase());
  }
  usageFailure(() => resolve(['-c', 'shelf'], { ...images, type: 'part' }), /^type in the prompt\.md \(\/work\/shelf\/prompt\.md\) is "part"\. Write model, assembly or both\.$/);
});

test('the sketches of an assembly start at the config folder, as its images do', () => {
  const request = resolve(['-c', 'shelf'], {
    images: ['/work/shelf/parts'],
    imagesWritten: ['parts/'],
    assemble: 'true',
    sketches: ['/work/shelf/sketch/idea.png', '/work/shelf/sketch'],
    sketchesWritten: ['sketch/idea.png', 'sketch/'],
  });
  assert.deepEqual(request.sketchSources, [
    { written: 'sketch/idea.png', base: '/work/shelf' },
    { written: 'sketch/', base: '/work/shelf' },
  ]);
  assert.deepEqual(request.imageSources, [{ written: 'parts/', base: '/work/shelf' }]);
});

test('sketch and type without assemble give one note each, and the request is the one of a run without them', () => {
  const plain = { images: ['/work/shelf/plate.png'], imagesWritten: ['plate.png'] };
  const withLines = { ...plain, type: 'assembly', sketches: ['/work/shelf/idea.png'], sketchesWritten: ['idea.png'] };

  const request = resolve(['-c', 'shelf'], withLines);
  assert.deepEqual(request.notes, [
    'sketch is used with assemble: true or --assemble only. It was skipped.',
    'type is used with assemble: true or --assemble only. It was skipped.',
  ]);
  assert.deepEqual({ ...request, notes: [] }, resolve(['-c', 'shelf'], plain));

  // The same with assemble: false written out. A type that would be wrong in an assembly is not looked at.
  assert.equal(resolve(['-c', 'shelf'], { ...withLines, assemble: 'false', type: 'part' }).notes.length, 2);
  // An empty line says nothing, so there is nothing to note.
  assert.deepEqual(resolve(['-c', 'shelf'], { ...plain, type: '', sketches: [], sketchesWritten: [] }).notes, []);
});

test('an assembly without a file under image is the wrong call of an assembly, not that of a missing image', () => {
  usageFailure(
    () => resolve(['-c', 'shelf'], { images: [], imagesWritten: [], assemble: 'true' }),
    `${NEEDS_A_MODEL} The prompt.md names no file under image (/work/shelf/prompt.md).`,
  );
  usageFailure(() => resolve(['-c', 'shelf'], { images: [], imagesWritten: [] }), /^No image was given: the prompt\.md names none/);
});

// ---- --assemble on the command line ----------------------------------------------------------

test('--assemble names the config folder, or stands alone: before another option, or as the last word', () => {
  assert.equal(parseCommandLine(['--assemble', 'shelf']).assemble, 'shelf');
  assert.equal(parseCommandLine(['--assemble=shelf']).assemble, 'shelf');
  assert.equal(parseCommandLine(['--assemble', ' my shelf ']).assemble, 'my shelf');
  assert.equal(parseCommandLine(['--assemble']).assemble, '');
  assert.equal(parseCommandLine(['--config', 'shelf', '--assemble']).assemble, '');
  assert.equal(parseCommandLine(['--assemble', '--config', 'shelf']).assemble, '');
  assert.equal(parseCommandLine(['--assemble', '-c', 'shelf']).config, 'shelf');
  assert.equal(parseCommandLine(['--assemble', '--dry-run']).dryRun, true);

  // A word that follows it is its folder, also when an image was meant.
  const taken = parseCommandLine(['--config', 'shelf', '--assemble', 'extra.stl']);
  assert.equal(taken.assemble, 'extra.stl');
  assert.deepEqual(taken.images, []);

  // Without the option the flags hold no assemble at all, and what follows "--" is an image.
  assert.ok(!('assemble' in parseCommandLine(['plate.png'])));
  assert.deepEqual(parseCommandLine(['plate.png', '--', '--assemble']).images, ['plate.png', '--assemble']);
});

test('every form of --assemble starts an assembly run of the folder', async (t) => {
  const folder = configFolder(t, ['- image: parts/plate.stl'], { 'parts/plate.stl': STL });
  const work = tempDir(t);
  const line = 'Assemble: 1 part (1 mesh), no sketch; type: model';

  for (const argv of [['--assemble', folder], ['--config', folder, '--assemble'], ['--assemble', '--config', folder], [`--assemble=${folder}`], ['--assemble', folder, '-c', folder]]) {
    const result = await runTool(t, [...argv, '--dry-run'], { cwd: work });
    assert.equal(result.code, 0, `${argv.join(' ')}: ${result.err}`);
    assert.equal(result.err, `Note: ${line}\n`, argv.join(' '));
    // The line stands before the prompt, right under the first line of the dry run.
    assert.ok(result.out.startsWith(`Dry run: nothing is sent and no AI tool is started.\n${line}\n\nThe prompt that would be sent (`), argv.join(' '));
    assert.ok(result.out.includes(`Config:   ${path.join(folder, 'prompt.md')}\n`), argv.join(' '));
  }
});

test('--assemble alone uses the current folder when it holds a prompt.md, and is a wrong call when it does not', async (t) => {
  const folder = configFolder(t, ['- image: plate.obj'], { 'plate.obj': OBJ });
  const here = await runTool(t, ['--assemble', '--dry-run'], { cwd: folder });
  assert.equal(here.code, 0, here.err);
  assert.equal(here.err, 'Note: Assemble: 1 part (1 mesh), no sketch; type: model\n');

  const empty = tempDir(t);
  for (const argv of [['--assemble'], ['--assemble', '--dry-run'], ['plate.stl', '--assemble']]) {
    const result = await runTool(t, argv, { cwd: empty, samples: [] });
    assert.equal(result.code, 2, argv.join(' '));
    assert.equal(result.out, '');
    assert.equal(result.err, 'listModeling: --assemble needs a config folder: listModeling --assemble <folder>. This folder has no prompt.md.\n');
  }
});

test('--config and --assemble that name two folders are a wrong call that says how --assemble reads its word', async (t) => {
  const first = configFolder(t, ['- image: plate.stl'], { 'plate.stl': STL });
  const second = configFolder(t, ['- image: plate.stl'], { 'plate.stl': STL });
  const result = await runTool(t, ['--config', first, '--assemble', second, '--dry-run']);
  assert.equal(result.code, 2);
  assert.equal(
    result.err,
    `listModeling: --config names "${first}" and --assemble names "${second}". ` +
      '--assemble takes the next word as its folder: write it last, or before another option.\n',
  );

  // A folder and the prompt.md in it are one config folder.
  const same = await runTool(t, ['--config', path.join(first, 'prompt.md'), '--assemble', first, '--dry-run']);
  assert.equal(same.code, 0, same.err);
});

test('--assemble names a folder that is none: the message names --assemble', async (t) => {
  const work = tempDir(t);
  writeSample(work, 'plate.stl', STL);
  const missing = await runTool(t, ['--assemble', 'not-here'], { cwd: work });
  assert.equal(missing.code, 2);
  assert.equal(missing.err, `listModeling: The config folder was not found: ${path.join(work, 'not-here')}\n`);

  const file = await runTool(t, ['--assemble', 'plate.stl'], { cwd: work });
  assert.equal(file.code, 2);
  assert.equal(file.err, `listModeling: --assemble takes a folder that holds a prompt.md, or a .md file, and this is neither: ${path.join(work, 'plate.stl')}\n`);
});

test('--assemble turns a prompt.md that says assemble: false into an assembly', async (t) => {
  const folder = configFolder(t, ['- assemble: false', '- type: assembly', '- image: plate.stl'], { 'plate.stl': STL });

  const off = await runTool(t, ['--config', folder, '--dry-run']);
  assert.equal(off.code, 0, off.err);
  assert.equal(off.err, 'Note: type is used with assemble: true or --assemble only. It was skipped.\n');
  assert.ok(!off.out.includes('Assemble:'));

  const on = await runTool(t, ['--config', folder, '--assemble', '--dry-run']);
  assert.equal(on.code, 0, on.err);
  assert.equal(on.err, 'Note: Assemble: 1 part (1 mesh), no sketch; type: assembly\n');
});

test('--run does not go with --assemble', async (t) => {
  const work = tempDir(t);
  writeSample(work, 'bracket.md', GOOD_LIST);
  const result = await runTool(t, ['--run', 'bracket.md', '--assemble'], { cwd: work });
  assert.equal(result.code, 2);
  assert.match(result.err, /^listModeling: --run does not go with --assemble\.\n/);
});

// ---- the parts ---------------------------------------------------------------------------------

test('an assembly of pictures only is the wrong call of an assembly, and says what was given', async (t) => {
  const two = configFolder(t, ['- assemble: true', '- image:', '  - top.png', '  - side.jpg'], { 'top.png': null, 'side.jpg': null });
  const result = await runTool(t, ['--config', two, '--dry-run']);
  assert.equal(result.code, 2);
  assert.equal(result.out, '');
  assert.equal(result.err, `listModeling: ${NEEDS_A_MODEL} The 2 files given are pictures.\n`);

  const one = configFolder(t, ['- assemble: true', '- image: drawing.svg'], { 'drawing.svg': null });
  assert.equal((await runTool(t, ['--config', one, '--dry-run'])).err, `listModeling: ${NEEDS_A_MODEL} The file given is an SVG drawing.\n`);
});

test('a G-code file does not count as the 3D model of an assembly', async (t) => {
  const folder = configFolder(t, ['- assemble: true', '- image:', '  - top.png', '  - path.gcode', '  - sheet.pdf'], {
    'top.png': null,
    'path.gcode': GCODE,
    'sheet.pdf': null,
  });
  const result = await runTool(t, ['--config', folder, '--dry-run']);
  assert.equal(result.code, 2);
  assert.equal(result.err, `listModeling: ${NEEDS_A_MODEL} The 3 files given are a picture, a PDF document and a G-code file.\n`);
});

test('one mesh, or one STEP file, is enough for an assembly', async (t) => {
  const cases = [
    [{ 'plate.stl': STL, 'top.png': null }, ['plate.stl', 'top.png'], 'Assemble: 2 parts (1 mesh, 1 picture), no sketch; type: model'],
    [{ 'box.step': STEP }, ['box.step'], 'Assemble: 1 part (1 STEP file), no sketch; type: model'],
    [{ 'box.STP': STEP, 'plate.obj': OBJ, 'plate.stl': STL }, ['box.STP', 'plate.obj', 'plate.stl'], 'Assemble: 3 parts (2 meshes, 1 STEP file), no sketch; type: model'],
  ];
  for (const [files, images, line] of cases) {
    const folder = configFolder(t, ['- assemble: true', '- image:', ...images.map((name) => `  - ${name}`)], files);
    const result = await runTool(t, ['--config', folder, '--dry-run']);
    assert.equal(result.code, 0, `${images.join(', ')}: ${result.err}`);
    assert.equal(result.err, `Note: ${line}\n`);
  }
});

test('a list is a part of an assembly, and one list is enough', withChecker, async (t) => {
  const folder = configFolder(t, ['- assemble: true', '- type: assembly', '- image:', '  - bracket.md', '  - feet.txt', '  - top.png'], {
    'bracket.md': GOOD_LIST,
    'feet.txt': GOOD_LIST,
    'top.png': null,
  });
  const result = await runTool(t, ['--config', folder, '--dry-run'], { findProgram: dotnetOnPath, env: SYSTEM });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.err, 'Note: Assemble: 3 parts (2 lists, 1 picture), no sketch; type: assembly\n');
  // A list goes to the AI as its own text, and no file of it is staged.
  assert.ok(result.out.includes(`  1. ${path.join(folder, 'bracket.md')}\n     list, ${fs.statSync(path.join(folder, 'bracket.md')).size} bytes: sent as text\n`), result.out.slice(-1500));
  assert.ok(result.out.includes('## Holes\n'), 'the text of the list is in the prompt');
});

test('the images on the command line replace those of the prompt.md, and are the parts', async (t) => {
  const folder = configFolder(t, ['- assemble: true', '- image: top.png'], { 'top.png': null });
  const work = tempDir(t);
  writeSample(work, 'plate.stl', STL);
  const result = await runTool(t, ['--config', folder, 'plate.stl', '--dry-run'], { cwd: work });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.err, 'Note: Assemble: 1 part (1 mesh), no sketch; type: model\n');
  assert.ok(result.out.includes(`Inputs:\n  1. ${path.join(work, 'plate.stl')}\n`));
});

test('two parts with one file name are a wrong call that names both', async (t) => {
  const folder = configFolder(t, ['- assemble: true', '- image:', '  - parts/screw.stl', '  - spare/Screw.STL'], {
    'parts/screw.stl': STL,
    'spare/Screw.STL': STL,
  });
  const result = await runTool(t, ['--config', folder, '--dry-run']);
  assert.equal(result.code, 2);
  assert.equal(
    result.err,
    `listModeling: Two parts are named Screw.STL: ${path.join(folder, 'parts', 'screw.stl')} and ${path.join(folder, 'spare', 'Screw.STL')}. ` +
      'A part is known by its file name, so each name can be used once.\n',
  );

  // A sketch may share its name with a part: only parts are named in a list.
  const mixed = configFolder(t, ['- assemble: true', '- image: parts/plate.stl', '- sketch: sketch/plate.stl'], {
    'parts/plate.stl': STL,
    'sketch/plate.stl': STL,
  });
  assert.equal((await runTool(t, ['--config', mixed, '--dry-run'])).code, 0);
});

test('a list part with errors stops the call with exit code 3, before the AI is asked', withChecker, async (t) => {
  const folder = configFolder(t, ['- assemble: true', '- image:', '  - plate.stl', '  - bracket.md'], {
    'plate.stl': STL,
    'bracket.md': LIST_WITH_ERROR,
  });
  const result = await runWithFake(t, ['--config', folder], { check: true, findProgram: dotnetOnPath, samples: [] });
  assert.equal(result.code, 3);
  assert.equal(result.out, '');
  assert.equal(result.calls.length, 0, 'the AI was asked');
  assert.equal(
    result.err,
    'Note: Assemble: 2 parts (1 mesh, 1 list), no sketch; type: model\n' +
      'listModeling: The part bracket.md is not a valid list:\n' +
      "  error, line 12: Part 'Plate' is missing: width.\n" +
      "  error, line 16: Cannot read width 'wide'.\n",
  );

  // --no-check is about the answer. The parts are checked all the same.
  const unchecked = await runWithFake(t, ['--config', folder], { findProgram: dotnetOnPath, samples: [] });
  assert.equal(unchecked.code, 3);
  assert.equal(unchecked.calls.length, 0);
});

test('a text file that is no list is not a part: exit code 3', withChecker, async (t) => {
  const folder = configFolder(t, ['- assemble: true', '- image:', '  - plate.stl', '  - notes.txt'], {
    'plate.stl': STL,
    'notes.txt': 'Buy screws.\nMeasure the shelf.\n',
  });
  const result = await runWithFake(t, ['--config', folder], { check: true, findProgram: dotnetOnPath, samples: [] });
  assert.equal(result.code, 3);
  assert.equal(result.calls.length, 0);
  assert.ok(result.err.endsWith('listModeling: The part notes.txt is not a valid list: it holds no part.\n'), result.err);
});

test('a list part that imports a file that is missing is not a valid list either', withChecker, async (t) => {
  const folder = configFolder(t, ['- assemble: true', '- image: shelf.md'], {
    'shelf.md': '# Element: Boolean\n\n## Shelf\n\n- Import: parts/shelf.3dm\n',
  });
  const result = await runTool(t, ['--config', folder, '--dry-run'], { findProgram: dotnetOnPath, env: SYSTEM });
  assert.equal(result.code, 3);
  assert.ok(
    result.err.endsWith(
      'listModeling: The part shelf.md is not a valid list:\n' +
        `  error, line 5: Import: "${path.join(folder, 'parts', 'shelf.3dm')}" was not found.\n`,
    ),
    result.err,
  );
});

test('without the checker a list cannot be a part, and the message says how to build it', async (t) => {
  const folder = configFolder(t, ['- assemble: true', '- image: bracket.md'], { 'bracket.md': GOOD_LIST });
  const result = await runTool(t, ['--config', folder, '--dry-run']);
  assert.equal(result.code, 2);
  assert.equal(
    result.err,
    'Note: Assemble: 1 part (1 list), no sketch; type: model\n' +
      'listModeling: A list that is a part is read with the list checker before the AI is asked, and dotnet was not found on PATH.\n' +
      `Install the .NET SDK, then build the checker once with: ${BUILD}\n`,
  );
});

test('a list part may be 256 KB at most, and has to be text', (t) => {
  assert.equal(LIST_PART_BYTES, 256 * 1024);
  const folder = tempDir(t);
  const big = writeSample(folder, 'big.md', `${GOOD_LIST}${'<!-- padding -->\n'.repeat(20000)}`);
  usageFailure(() => classifyInputs([big], { fs, roles: ['part'] }), /big\.md is [\d.]+ KB\. A list that is a part may be 256 KB at most\.$/);

  const binary = writeSample(folder, 'binary.md', Buffer.from([0x23, 0x20, 0x00, 0x01, 0x02]));
  usageFailure(() => classifyInputs([binary], { fs, roles: ['part'] }), /binary\.md has the extension \.md, but it does not hold a list/);
});

test('outside an assembly a list is refused as before, and a .md is told where it belongs', async (t) => {
  const work = tempDir(t);
  const list = writeSample(work, 'bracket.md', GOOD_LIST);
  const supported = 'Supported: .png, .jpg, .jpeg, .gif, .webp, .svg, .pdf, .3dm, .obj, .stl, .step, .stp and .gcode.';

  const result = await runTool(t, ['bracket.md', '-a', 'claude', '--dry-run'], { cwd: work });
  assert.equal(result.code, 2);
  assert.equal(
    result.err,
    `listModeling: ${list} is a .md file, which is not supported.\n${supported}\n` +
      'A list is a part of an assembly. Set assemble: true, or use --assemble.\n',
  );

  // In an assembly an ending that is no part and no sketch names the lists among what can be given.
  const folder = configFolder(t, ['- assemble: true', '- image:', '  - plate.stl', '  - plan.dwg'], { 'plate.stl': STL, 'plan.dwg': 'a drawing' });
  const wrong = await runTool(t, ['--config', folder, '--dry-run']);
  assert.equal(wrong.code, 2);
  assert.equal(
    wrong.err,
    `listModeling: ${path.join(folder, 'plan.dwg')} is a .dwg file, which is not supported.\n` +
      'Supported: .png, .jpg, .jpeg, .gif, .webp, .svg, .pdf, .3dm, .obj, .stl, .step, .stp, .gcode, .md and .txt.\n',
  );
});

// ---- the prompt.md and the list file are never parts ----------------------------------------------

test('a folder given as image leaves out the prompt.md and the file the list is written to', withChecker, async (t) => {
  const folder = configFolder(t, ['- assemble: true', '- image: ./', '- output: shelf-assembly.md'], {
    'plate.stl': STL,
    'bracket.md': GOOD_LIST,
    // What an earlier run wrote. It is no part of the assembly it describes.
    'shelf-assembly.md': LIST_WITH_ERROR,
  });
  const result = await runTool(t, ['--config', folder, '--dry-run'], { findProgram: dotnetOnPath, env: SYSTEM });
  assert.equal(result.code, 0, result.err);
  assert.equal(
    result.err,
    // A folder is named in a note without the slash at its end.
    'Note: . is a folder, so every file in it is used, as ./* would.\n' +
      'Note: shelf-assembly.md is the file the list is written to, so it is left out of the parts.\n' +
      'Note: Assemble: 2 parts (1 mesh, 1 list), no sketch; type: model\n',
  );
  assert.ok(!result.out.includes(path.join(folder, 'prompt.md') + '\n     '), 'the prompt.md is no input');
});

test('the prompt.md or the list file named as a part by its own path is a wrong call', async (t) => {
  const own = configFolder(t, ['- assemble: true', '- image:', '  - plate.stl', '  - prompt.md'], { 'plate.stl': STL });
  const first = await runTool(t, ['--config', own, '--dry-run']);
  assert.equal(first.code, 2);
  assert.equal(first.err, `listModeling: ${path.join(own, 'prompt.md')} cannot be a part of its own assembly.\n`);

  const output = configFolder(t, ['- assemble: true', '- image:', '  - plate.stl', '  - lists/shelf.md', '- output: lists/shelf.md'], {
    'plate.stl': STL,
    'lists/shelf.md': GOOD_LIST,
  });
  const second = await runTool(t, ['--config', output, '--dry-run']);
  assert.equal(second.code, 2);
  assert.equal(second.err, `listModeling: ${path.join(output, 'lists', 'shelf.md')} cannot be a part of its own assembly.\n`);
});

// ---- sketches ------------------------------------------------------------------------------------

test('sketch names files, patterns and folders, and they come after the parts', async (t) => {
  const folder = configFolder(
    t,
    ['- assemble: true', '- type: both', '- image: parts/plate.stl', '- sketch:', '  - idea.png', '  - "views/*.jpg"', '  - more/'],
    { 'parts/plate.stl': STL, 'idea.png': null, 'views/front.jpg': null, 'views/side.jpg': null, 'views/notes.txt': 'not a sketch', 'more/back.gif': null },
  );
  const result = await runTool(t, ['--config', folder, '--dry-run']);
  assert.equal(result.code, 0, result.err);
  assert.equal(
    result.err,
    'Note: more is a folder, so every file in it is used, as more/* would.\n' +
      'Note: Assemble: 1 part (1 mesh), 4 sketches; type: both\n',
  );
  const order = ['parts/plate.stl', 'idea.png', 'views/front.jpg', 'views/side.jpg', 'more/back.gif'].map((name) => path.join(folder, ...name.split('/')));
  order.forEach((file, index) => assert.ok(result.out.includes(`  ${index + 1}. ${file}\n`), `${index + 1}. ${file}`));

  const single = configFolder(t, ['- assemble: true', '- image: plate.stl', '- sketch: idea.png'], { 'plate.stl': STL, 'idea.png': null });
  assert.equal((await runTool(t, ['--config', single, '--dry-run'])).err, 'Note: Assemble: 1 part (1 mesh), 1 sketch; type: model\n');
});

test('a list is no sketch, and a file named in both is a part', async (t) => {
  const list = configFolder(t, ['- assemble: true', '- image: plate.stl', '- sketch: bracket.md'], { 'plate.stl': STL, 'bracket.md': GOOD_LIST });
  const refused = await runTool(t, ['--config', list, '--dry-run']);
  assert.equal(refused.code, 2);
  assert.equal(refused.err, 'listModeling: sketch names a list, bracket.md. A list is a part: name it under image.\n');

  const both = configFolder(t, ['- assemble: true', '- image:', '  - plate.stl', '  - top.png', '- sketch:', '  - top.png', '  - idea.png'], {
    'plate.stl': STL,
    'top.png': null,
    'idea.png': null,
  });
  const result = await runTool(t, ['--config', both, '--dry-run']);
  assert.equal(result.code, 0, result.err);
  assert.equal(
    result.err,
    'Note: top.png is named in image and in sketch. It is taken as a part.\n' +
      'Note: Assemble: 2 parts (1 mesh, 1 picture), 1 sketch; type: model\n',
  );
});

test('the limit of 20 files counts the parts and the sketches together', async (t) => {
  const files = { 'parts/plate.stl': STL };
  for (let index = 1; index <= 10; index += 1) files[`parts/view-${index}.png`] = null;
  for (let index = 1; index <= 10; index += 1) files[`sketch/idea-${index}.png`] = null;
  const folder = configFolder(t, ['- assemble: true', '- image: parts/', '- sketch: sketch/'], files);

  const result = await runTool(t, ['--config', folder, '--dry-run']);
  assert.equal(result.code, 2);
  assert.ok(
    result.err.endsWith('listModeling: Too many files: 21 were given, and one run takes 20 at most.\nparts gave 11 files; sketch gave 10 files.\n'),
    result.err,
  );

  fs.rmSync(path.join(folder, 'sketch', 'idea-10.png'));
  const twenty = await runTool(t, ['--config', folder, '--dry-run']);
  assert.equal(twenty.code, 0, twenty.err);
  assert.ok(twenty.err.endsWith('Note: Assemble: 11 parts (1 mesh, 10 pictures), 9 sketches; type: model\n'), twenty.err);
});

// ---- a run that is no assembly stays the run it was ----------------------------------------------

test('sketch and type in a prompt.md without assemble: two notes, and the dry run of a prompt.md without them', async (t) => {
  const plain = configFolder(t, ['- image: plate.png'], { 'plate.png': null });
  const withLines = configFolder(t, ['- image: plate.png', '- sketch: idea.png', '- type: assembly'], { 'plate.png': null, 'idea.png': null });

  const before = await runTool(t, ['--config', plain, '--dry-run']);
  const after = await runTool(t, ['--config', withLines, '--dry-run']);
  assert.equal(after.code, 0, after.err);
  assert.equal(
    after.err,
    'Note: sketch is used with assemble: true or --assemble only. It was skipped.\n' +
      'Note: type is used with assemble: true or --assemble only. It was skipped.\n',
  );
  assert.equal(before.err, '');
  // The same text, but for the two folders and the staging folder, which have names of their own.
  const neutral = (result, folder) => result.out.split(folder).join('<config>').split(result.tmpdir).join('<tmp>').replace(/list-modeling-[A-Za-z0-9]+/g, '<staging>');
  assert.equal(neutral(after, withLines), neutral(before, plain));
  assert.ok(!after.out.includes('idea.png'), 'the sketch is no input of a run that is no assembly');
});

// ---- --new ---------------------------------------------------------------------------------------

test('a new prompt.md holds assemble: false after effort and before image, and it reads back as off', async (t) => {
  const work = tempDir(t);
  const result = await runTool(t, ['--new', 'shelf', '-a', 'claude', '-e', 'medium'], { cwd: work });
  assert.equal(result.code, 0, result.err);
  const text = fs.readFileSync(path.join(work, 'shelf', 'prompt.md'), 'utf8');
  assert.equal(text, '# Shelf\n\n- ai-tool: claude\n- model:\n- effort: medium\n- timeout:\n- assemble: false\n- create-materials: false\n- image:\n- output:\n- prompt:\n');

  const read = parsePromptFile(text);
  assert.deepEqual(read.notes, []);
  assert.equal(read.values.assemble, 'false');
  assert.equal(readAssemble(read.values.assemble, 'in the prompt.md'), false);
  // The lines of an assembly are not written: they are added by hand.
  assert.ok(!('type' in read.values) && !('sketches' in read.values));
});

test('--assemble beside --new gives a warning, and the folder is made all the same', async (t) => {
  const work = tempDir(t);
  for (const [name, argv] of [['first', ['--new', 'first', '--assemble']], ['second', ['--assemble', '--new', 'second']]]) {
    const result = await runTool(t, argv, { cwd: work });
    assert.equal(result.code, 0, result.err);
    assert.equal(
      result.err,
      'Warning: --assemble has no place in a new prompt.md, which starts with assemble: false. Change the line by hand for an assembly.\n',
    );
    assert.match(fs.readFileSync(path.join(work, name, 'prompt.md'), 'utf8'), /^- assemble: false$/m);
  }
});

// ---- the rules, piece by piece --------------------------------------------------------------------

const input = (name, kind, role = 'part') => ({ name, path: `/work/shelf/${name}`, kind, extension: path.extname(name).toLowerCase(), role });

test('a Rhino model, a mesh, a STEP file and a list can be imported; a picture, a drawing, a PDF and G-code cannot', () => {
  for (const part of [input('shelf.3dm', 'model3dm'), input('screw.stl', 'mesh'), input('screw.obj', 'mesh'), input('case.step', 'digest'), input('case.stp', 'digest'), input('bracket.md', 'list'), input('feet.txt', 'list')]) {
    assert.equal(isImportable(part), true, part.name);
  }
  for (const part of [input('top.png', 'picture'), input('plan.svg', 'svg'), input('sheet.pdf', 'pdf'), input('path.gcode', 'digest')]) {
    assert.equal(isImportable(part), false, part.name);
  }
});

test('the parts are checked for a 3D model and for names that are used twice; sketches are not', () => {
  assert.doesNotThrow(() => checkParts([input('shelf.3dm', 'model3dm'), input('top.png', 'picture'), input('top.png', 'picture', 'sketch')]));
  usageFailure(() => checkParts([input('top.png', 'picture'), input('shelf.3dm', 'model3dm', 'sketch')]), `${NEEDS_A_MODEL} The file given is a picture.`);
  usageFailure(() => checkParts([]), `${NEEDS_A_MODEL} No file is left under image.`);
  usageFailure(
    () => checkParts([input('top.png', 'picture'), input('side.png', 'picture'), input('plan.svg', 'svg'), input('path.gcode', 'digest')]),
    `${NEEDS_A_MODEL} The 4 files given are 2 pictures, an SVG drawing and a G-code file.`,
  );
});

test('the line of an assembly run counts the parts by what they are, then the sketches, then the type', () => {
  const inputs = [input('shelf.3dm', 'model3dm'), input('screw.stl', 'mesh'), input('bracket.md', 'list'), input('idea.png', 'picture', 'sketch')];
  assert.equal(describeAssembly(inputs, 'assembly'), 'Assemble: 3 parts (1 Rhino model, 1 mesh, 1 list), 1 sketch; type: assembly');
  assert.equal(
    describeAssembly([input('shelf.3dm', 'model3dm'), input('rail.3dm', 'model3dm'), input('c.step', 'digest'), input('d.gcode', 'digest'), input('e.pdf', 'pdf')], 'both'),
    'Assemble: 5 parts (2 Rhino models, 1 STEP file, 1 PDF document, 1 G-code file), no sketch; type: both',
  );
});

test('gathering the files keeps the order, parts first, and tells what a pattern gave from what was named', () => {
  const origin = 'It is in the folder parts, which stands for every file in it.';
  const gathered = gatherFiles({
    parts: { files: ['/s/parts/a.stl', '/s/prompt.md', '/s/out.md', '/s/top.png'], origins: [origin, origin, origin, undefined], counts: ['parts gave 3 files'] },
    sketches: { files: ['/s/top.png', '/s/idea.png'], origins: [undefined, undefined], counts: [] },
    configFile: '/s/prompt.md',
    listFile: '/s/out.md',
    platform: 'linux',
  });
  assert.deepEqual(gathered, {
    files: ['/s/parts/a.stl', '/s/top.png', '/s/idea.png'],
    origins: [origin, undefined, undefined],
    roles: ['part', 'part', 'sketch'],
    counts: ['parts gave 3 files'],
    notes: ['out.md is the file the list is written to, so it is left out of the parts.', 'top.png is named in image and in sketch. It is taken as a part.'],
  });

  // On a system that does not tell letter case apart, PROMPT.MD is the prompt.md.
  const windows = { files: ['C:\\s\\PROMPT.MD'], origins: [origin], counts: [] };
  const none = { files: [], origins: [], counts: [] };
  assert.deepEqual(gatherFiles({ parts: windows, sketches: none, configFile: 'C:\\s\\prompt.md', listFile: null, platform: 'win32' }).files, []);
});

test('an input of an assembly carries its role, and one of any other run carries none', (t) => {
  const folder = tempDir(t);
  const files = [writeSample(folder, 'plate.stl', STL), writeSample(folder, 'bracket.md', GOOD_LIST), writeSample(folder, 'idea.png')];

  const inputs = classifyInputs(files, { fs, roles: ['part', 'part', 'sketch'] });
  assert.deepEqual(inputs.map((entry) => [entry.name, entry.kind, entry.role]), [['plate.stl', 'mesh', 'part'], ['bracket.md', 'list', 'part'], ['idea.png', 'picture', 'sketch']]);
  assert.deepEqual([inputs[1].label, inputs[1].article, inputs[1].extension], ['list', 'a', '.md']);

  const plain = classifyInputs([files[0], files[2]], { fs });
  assert.ok(plain.every((entry) => !('role' in entry)));

  // A list is staged as its text, with no file for the AI to open.
  const staging = stageInputs([inputs[1]], { fs, tmpdir: tempDir(t), findProgram: () => null, runProgram: () => ({ ok: false, message: '' }), aiTool: 'claude', canReadPdf: true });
  t.after(() => staging.cleanup());
  assert.equal(staging.inputs[0].text, GOOD_LIST);
  assert.deepEqual(staging.inputs[0].files, []);
});

// ==== what the AI is told =======================================================================

const PROMPTS = path.join(TOOL_DIR, 'prompts');
const TEXT_FILES = ['assemble.md', 'assemble-type-model.md', 'assemble-type-assembly.md', 'assemble-type-both.md', 'assemble-new-part.md', 'assemble-placing.md'];

// Stages files as the parts and sketches of an assembly run, the way a run does.
function stageAssembly(t, files, roles) {
  const folder = tempDir(t);
  const written = files.map((entry) => (typeof entry === 'string' ? writeSample(folder, entry) : writeSample(folder, entry[0], entry[1])));
  const staging = stageInputs(classifyInputs(written, { fs, roles }), {
    fs,
    tmpdir: tempDir(t),
    findProgram: () => null,
    runProgram: () => ({ ok: false, message: '' }),
    aiTool: 'claude',
    canReadPdf: true,
    whole: true,
  });
  t.after(() => staging.cleanup());
  return { folder, staging };
}

const count = (text, part) => text.split(part).length - 1;

test('the texts for an assembly run are plain ASCII, and each type reads the texts of its row', () => {
  for (const name of TEXT_FILES) {
    const text = fs.readFileSync(path.join(PROMPTS, name), 'utf8');
    text.split('\n').forEach((line, index) => {
      for (const character of line) {
        const code = character.codePointAt(0);
        assert.ok(code === 0x09 || (code >= 0x20 && code <= 0x7e), `prompts/${name} line ${index + 1} holds the character U+${code.toString(16).toUpperCase().padStart(4, '0')}`);
      }
    });
    assert.doesNotMatch(text, /[A-Za-z]:[\\/]|\/(home|Users)\//, `prompts/${name} holds a path of a machine`);
  }
  assert.deepEqual(ASSEMBLE_TEXTS, {
    model: ['assemble.md', 'assemble-type-model.md', 'assemble-new-part.md'],
    assembly: ['assemble.md', 'assemble-type-assembly.md', 'assemble-placing.md'],
    both: ['assemble.md', 'assemble-type-both.md', 'assemble-new-part.md', 'assemble-placing.md'],
  });
  assert.deepEqual([...new Set(Object.values(ASSEMBLE_TEXTS).flat())].sort(), [...TEXT_FILES].sort());
});

test('the reference of an assembly run holds the texts of its type and no other, and the fourth example only where parts are placed', () => {
  const headings = {
    'assemble.md': '# Assemble\n',
    'assemble-type-model.md': '## What to write: the new part\n',
    'assemble-type-assembly.md': '## What to write: the assembly\n',
    'assemble-type-both.md': '## What to write: the new part and the assembly\n',
    'assemble-new-part.md': '## The new part\n',
    'assemble-placing.md': '## Placing the parts\n',
  };
  for (const type of ASSEMBLE_TYPES) {
    const reference = loadReference({ fs, assemble: type });
    const places = ASSEMBLE_TEXTS[type].map((name) => {
      assert.equal(count(reference.assemble, headings[name]), 1, `${type}: ${name}`);
      return reference.assemble.indexOf(headings[name]);
    });
    assert.deepEqual(places, [...places].sort((a, b) => a - b), `${type}: the texts are not in the order of their row`);
    for (const name of TEXT_FILES.filter((file) => !ASSEMBLE_TEXTS[type].includes(file))) {
      assert.equal(count(reference.assemble, headings[name]), 0, `${type} reads ${name}`);
    }
    assert.deepEqual(reference.examples.map((example) => example.name), type === 'model' ? EXAMPLE_FILES : [...EXAMPLE_FILES, ASSEMBLY_EXAMPLE_FILE], type);
  }

  // A run that is no assembly reads what it always read.
  const plain = loadReference({ fs });
  assert.ok(!('assemble' in plain));
  assert.deepEqual(plain.examples.map((example) => example.name), EXAMPLE_FILES);
  assert.equal(plain.guide, loadReference({ fs, assemble: 'both' }).guide);
});

test('the prompt of an assembly run: the guide, the texts of its type, the reference, the examples, the parts, the sketches, the description', (t) => {
  const { staging } = stageAssembly(t, [['plate.stl', STL], 'idea.png'], ['part', 'sketch']);
  for (const type of ASSEMBLE_TYPES) {
    const reference = loadReference({ fs, assemble: type });
    const prompt = buildPrompt({ reference, staging, description: 'A shelf on two brackets.' });

    const marks = ['<guide>\n', '<assemble_guide>\n# Assemble\n', '</assemble_guide>\n\n<syntax_reference>\n', ...reference.examples.map((example) => `<example_list file="${example.name}">\n`), '<parts>\nParts\n', '</parts>\n\n<sketches>\nSketches\n', '</sketches>\n\n<description_from_the_person>\n', CLOSING_LINE];
    const places = marks.map((mark) => {
      assert.equal(count(prompt, mark), 1, `${type}: not exactly once in the prompt: ${mark.trim()}`);
      return prompt.indexOf(mark);
    });
    assert.deepEqual(places, [...places].sort((a, b) => a - b), `${type}: the sections are not in order`);
    assert.equal(places[0], 0, 'the prompt starts with the guide');
    assert.ok(prompt.endsWith(`\n\n${CLOSING_LINE}\n`));

    // Nothing says that the files show one object.
    assert.ok(!prompt.includes('<inputs>'), type);
    assert.ok(!prompt.includes('show one object'), type);
    assert.equal(prompt.includes(`<example_list file="${ASSEMBLY_EXAMPLE_FILE}">`), type !== 'model', type);
  }
});

test('each part is named by its file name and marked as one that can or cannot be imported, with what is staged for it', (t) => {
  const { staging } = stageAssembly(
    t,
    [['plate.stl', STL], ['box.step', STEP], ['bracket.md', GOOD_LIST], 'top view.png', ['path.gcode', GCODE], 'idea.jpg'],
    ['part', 'part', 'part', 'part', 'part', 'sketch'],
  );
  const prompt = buildPrompt({ reference: loadReference({ fs, assemble: 'assembly' }), staging, description: '' });
  const file = (name) => `  File: ${path.join(staging.folder, name)}\n`;
  const can = (name) => `  This part can be imported. Its file name, which is what a list writes after Import, is ${name}\n`;

  assert.ok(
    prompt.includes(
      '<parts>\nParts\n\nThe 5 parts below are the parts of the assembly. Each is a different object: a part is never another view of another part. ' +
        'A sketch follows after the parts.\nOpen every file named below with your file reading tool before you answer.\n\nPart 1: "plate.stl", an STL mesh. ',
    ),
  );
  assert.ok(prompt.includes(`${can('plate.stl')}${file('input-1-view-top.png')}`));
  assert.ok(prompt.includes(`\nPart 2: "box.step", a STEP file. It is given as text only: a digest of the numbers in it follows below.`));
  assert.ok(prompt.includes(`${can('box.step')}\nPart 3: "bracket.md", a list. Its text follows below: what that list builds is the part. It is built in the units the list itself names.\n${can('bracket.md')}`));
  assert.ok(prompt.includes(`\nPart 4: "top view.png", a PNG picture.\n  This part cannot be imported.\n${file('input-4.png')}`));
  assert.ok(prompt.includes('\nPart 5: "path.gcode", a G-code file. '));
  assert.ok(prompt.includes('  This part cannot be imported.\n\nInventory of part 1, the STL mesh "plate.stl":\n<model_inventory>\nModel file: plate.stl\n'));
  assert.ok(prompt.includes('\nDigest of part 2, the STEP file "box.step":\n<file_digest>\nSTEP file: box.step\n'));
  assert.ok(prompt.includes(`\nText of part 3, the list "bracket.md":\n<list_part>\n${GOOD_LIST.trimEnd()}\n</list_part>\n`));
  assert.ok(prompt.includes('\nDigest of part 5, the G-code file "path.gcode":\n<file_digest>\n'));

  // The sketch comes after the parts, counted among the sketches, and is not marked.
  assert.ok(
    prompt.includes(
      '<sketches>\nSketches\n\nThe file below is a sketch. It shows the idea: how the parts might sit together, or what the thing to make might look like. ' +
        'A sketch is rough: where a size in it and a size of a part or of the description disagree, the sketch gives way.\n' +
        `Open the file named below with your file reading tool before you answer.\n\nSketch 1: "idea.jpg", a JPEG picture.\n${file('input-6.jpg')}</sketches>`,
    ),
  );
  // No path of the person's files, only names and the staging folder.
  assert.equal(count(prompt, 'This part can'), 5);
  assert.ok(!prompt.includes(path.dirname(staging.inputs[0].path)));
});

test('one part alone, and several sketches, are worded for what they are', (t) => {
  const { staging } = stageAssembly(t, [['plate.obj', OBJ], 'a.png', 'b.png'], ['part', 'sketch', 'sketch']);
  const prompt = buildPrompt({ reference: loadReference({ fs, assemble: 'model' }), staging, description: '', files: 'attached' });
  assert.ok(prompt.includes('<parts>\nParts\n\nThe part below is the one part of the assembly that was given. 2 sketches follow after the parts.\n'));
  assert.ok(prompt.includes('<sketches>\nSketches\n\nThe 2 files below are sketches. They show the idea: '));
  // For an AI tool that attaches the files, they are named without a path.
  assert.ok(prompt.includes('\nSketch 2: "b.png", a PNG picture.\n  File: input-3.png\n</sketches>'));
});

test('the inventory of a part starts with the box around the whole of it; a run that is no assembly has no such line', (t) => {
  const plate = fs.readFileSync(path.join(REPOSITORY, 'tests', 'listModeling', 'images', 'plate.stl'));
  const whole = 'Whole model: extents x 0 to 120, y 0 to 80, z 0 to 5  (size 120 x 80 x 5, center 60, 40, 2.5)';

  const { staging } = stageAssembly(t, [['plate.stl', plate]], ['part']);
  assert.ok(staging.inputs[0].text.startsWith(`Model file: plate.stl\nUnits: this kind of file does not say. Take them from the description; without one, judge them by the sizes.\n${whole}\nObjects: 1\n`), staging.inputs[0].text);

  // The same file as an input of a list from pictures.
  const folder = tempDir(t);
  const plain = stageInputs(classifyInputs([writeSample(folder, 'plate.stl', plate)], { fs }), {
    fs,
    tmpdir: tempDir(t),
    findProgram: () => null,
    runProgram: () => ({ ok: false, message: '' }),
    aiTool: 'claude',
    canReadPdf: true,
  });
  t.after(() => plain.cleanup());
  assert.ok(!plain.inputs[0].text.includes('Whole model'));
  assert.equal(plain.inputs[0].text, staging.inputs[0].text.replace(`${whole}\n`, ''));
});

test('the box around a Rhino model takes in every shape, and a shape that is hidden on a shown layer', () => {
  const shape = (name, min, max, extra = {}) => ({
    kind: 'brep', closed: true, layer: 'parts', color: [0, 0, 0], name, groups: [], faces: null, rounds: [], spheres: [], tori: [],
    extents: { min, max, about: false, loose: false, ...extra }, volume: null, mesh: null,
  });
  const model = (shapes, hiddenShown) => ({
    units: 'millimeters', tolerance: 0.01, layers: [{ path: 'parts', color: [0, 0, 0] }], others: { curves: 0, points: 0, annotations: 0, other: 0, hidden: (hiddenShown ?? []).length }, shapes, hiddenShown,
  });
  const lineOf = (text) => text.split('\n').filter((line) => line.startsWith('Whole model') || line.startsWith('  This box'));

  // Two shapes: the box goes around both, and its center is the point an Import line places.
  const two = model([shape('plate', [0, 0, 0], [120, 80, 5]), shape('post', [50, 30, 5], [70, 50, 45])], []);
  assert.deepEqual(lineOf(describeModel(two, 'shelf.3dm', { whole: true })), ['Whole model: extents x 0 to 120, y 0 to 80, z 0 to 45  (size 120 x 80 x 45, center 60, 40, 22.5)']);
  assert.deepEqual(lineOf(describeModel(two, 'shelf.3dm')), []);
  assert.deepEqual(lineOf(describeModel(two, 'shelf.3dm', { whole: false })), []);

  // Rhino links a shape that is hidden on a shown layer along with the rest, so it is in the box.
  const hidden = model([shape('plate', [0, 0, 0], [120, 80, 5])], [{ min: [-100, 0, 0], max: [-90, 10, 10] }]);
  assert.deepEqual(lineOf(describeModel(hidden, 'shelf.3dm', { whole: true })), [
    'Whole model: extents x -100 to 120, y 0 to 80, z 0 to 10  (size 220 x 80 x 10, center 10, 40, 5)',
    '  This box takes in one object that is hidden in the file, on a layer that is shown. It is not listed below, and it comes along when the file is imported.',
  ]);
  const twoHidden = model([shape('plate', [0, 0, 0], [1, 1, 1])], [{ min: [2, 0, 0], max: [3, 1, 1] }, { min: [4, 0, 0], max: [5, 1, 1] }]);
  assert.match(lineOf(describeModel(twoHidden, 'shelf.3dm', { whole: true }))[1], /^ {2}This box takes in 2 objects that are hidden in the file, on layers that are shown\./);

  // A round face that may reach further is said for the whole as it is for the shape; a model without a shape has no box.
  const round = model([shape('knob', [0, 0, 0], [2, 2, 2], { about: true })], []);
  assert.ok(lineOf(describeModel(round, 'shelf.3dm', { whole: true }))[0].endsWith(' A round face may reach a little further than these numbers.'));
  assert.deepEqual(lineOf(describeModel(model([], []), 'shelf.3dm', { whole: true })), []);
  // A mesh file has no hidden shapes at all.
  assert.equal(lineOf(describeModel(model([shape('m', [0, 0, 0], [1, 2, 3])], undefined), 'a.stl', { whole: true })).length, 1);
});

const withRhino3dm = { skip: fs.existsSync(path.join(TOOL_DIR, 'node_modules', 'rhino3dm')) ? false : 'the package rhino3dm is not installed' };

test('the three config folders of the tests dry run, each with its two parts, their boxes and the texts of its type', withRhino3dm, async (t) => {
  const texts = { model: ['## What to write: the new part\n', '## The new part\n'], assembly: ['## What to write: the assembly\n', '## Placing the parts\n'], both: ['## What to write: the new part and the assembly\n', '## The new part\n', '## Placing the parts\n'] };
  for (const type of ASSEMBLE_TYPES) {
    const folder = path.join(REPOSITORY, 'tests', 'listModeling', 'configFiles', `assemble-${type}`);
    const result = await runTool(t, ['--config', folder, '--dry-run']);
    assert.equal(result.code, 0, `${type}: ${result.err}`);
    assert.equal(result.err, `Note: Assemble: 2 parts (1 Rhino model, 1 mesh), no sketch; type: ${type}\n`);
    assert.ok(result.out.includes('\nPart 1: "plate.stl", an STL mesh. '), type);
    assert.ok(result.out.includes('\nPart 2: "hollow-cube.3dm", a Rhino model. '), type);
    assert.ok(result.out.includes('\nWhole model: extents x 0 to 120, y 0 to 80, z 0 to 5  (size 120 x 80 x 5, center 60, 40, 2.5)\n'), type);
    assert.ok(result.out.includes('\nWhole model: extents x -2.5 to 2.5, y -2.5 to 2.5, z 0 to 3  (size 5 x 5 x 3, center 0, 0, 1.5)\n'), type);
    for (const heading of texts[type]) assert.equal(count(result.out, heading), 1, `${type}: ${heading.trim()}`);
    assert.equal(count(result.out, '## What to write: '), 1, type);
    assert.ok(result.out.includes(`List:     ${path.join(REPOSITORY, 'tests', 'listModeling', 'outputFiles', `assemble-${type}-list.md`)}\n`), type);
    assert.ok(!fs.existsSync(path.join(folder, 'settings.json')));
  }
});

test('a run that is no assembly builds the prompt it always built: no assemble text, no parts, no box of the whole', async (t) => {
  const work = tempDir(t);
  writeSample(work, 'plate.stl', STL);
  const result = await runTool(t, ['plate.stl', '-a', 'claude', '--dry-run'], { cwd: work });
  assert.equal(result.code, 0, result.err);
  for (const absent of ['<assemble_guide>', '<parts>', '<sketches>', 'Whole model', 'Assemble:', `file="${ASSEMBLY_EXAMPLE_FILE}"`, 'This part can']) {
    assert.ok(!result.out.includes(absent), absent);
  }
  assert.ok(result.out.includes('<inputs>\nInputs\n\nThe input below shows the object to model.\n'));
});

// ==== the names the AI writes, and the paths in the list ========================================

const part = (file, kind) => ({ name: path.posix.basename(file.replace(/\\/g, '/')), path: file, kind, extension: path.posix.extname(file.replace(/\\/g, '/')).toLowerCase(), role: 'part' });
const entry = (line, written) => ({ line, header: 'Part', path: written, kind: null, resolved: null, found: null });

test('a file name after Import becomes the path of its part, relative to the folder of the list, with forward slashes', () => {
  const parts = [part('/work/shelf/parts/shelf.3dm', 'model3dm'), part('/work/shelf/parts/hardware/screw.stl', 'mesh'), part('/work/shelf/bracket.md', 'list')];
  const text = '# Element: Boolean\n\n## Shelf\n\n- Import: shelf.3dm\n\n## Screws\n\n* import:   "screw.stl"\n- positions: (1, 2), (3, 4)\n\n## Bracket\n\n- Import: `bracket.md`\n';
  const entries = [entry(5, 'shelf.3dm'), entry(9, 'screw.stl'), entry(14, 'bracket.md')];

  const beside = resolveImports(text, entries, parts, '/work/shelf', 'linux');
  assert.deepEqual(beside.errors, []);
  assert.deepEqual(beside.used, parts);
  assert.equal(
    beside.text,
    '# Element: Boolean\n\n## Shelf\n\n- Import: parts/shelf.3dm\n\n## Screws\n\n* import:   parts/hardware/screw.stl\n- positions: (1, 2), (3, 4)\n\n## Bracket\n\n- Import: bracket.md\n',
  );

  // From a folder of its own, the way leads up first.
  const below = resolveImports(text, entries, parts, '/work/shelf/lists/final', 'linux');
  assert.ok(below.text.includes('- Import: ../../parts/shelf.3dm\n'));
  assert.ok(below.text.includes('- Import: ../../bracket.md\n'));

  // On Windows the same, with forward slashes in what is written.
  const windows = [part('C:\\work\\shelf\\parts\\shelf.3dm', 'model3dm')];
  assert.ok(resolveImports('- Import: shelf.3dm\n', [entry(1, 'shelf.3dm')], windows, 'C:\\work\\shelf\\lists', 'win32').text.startsWith('- Import: ../parts/shelf.3dm\n'));
});

test('the full path is written when the list is on another drive, and when it goes to standard output', () => {
  const parts = [part('C:\\work\\shelf\\parts\\shelf.3dm', 'model3dm')];
  const entries = [entry(1, 'shelf.3dm')];
  assert.equal(resolveImports('- Import: shelf.3dm\n', entries, parts, 'D:\\lists', 'win32').text, '- Import: C:\\work\\shelf\\parts\\shelf.3dm\n');
  assert.equal(resolveImports('- Import: shelf.3dm\n', entries, parts, null, 'win32').text, '- Import: C:\\work\\shelf\\parts\\shelf.3dm\n');
  assert.equal(resolveImports('- Import: shelf.3dm\n', [entry(1, 'shelf.3dm')], [part('/work/shelf.3dm', 'model3dm')], null, 'linux').text, '- Import: /work/shelf.3dm\n');
});

test('a path with a space is written plain, and one with any other mark in double quotes', () => {
  const parts = [part('/work/my shelf (2)/top-shelf_v2.3dm', 'model3dm'), part('/work/parts #2/screw.stl', 'mesh'), part('/work/parts/a,b.obj', 'mesh')];
  const text = '- Import: top-shelf_v2.3dm\n- Import: screw.stl\n- Import: "a,b.obj"\n';
  const resolved = resolveImports(text, [entry(1, 'top-shelf_v2.3dm'), entry(2, 'screw.stl'), entry(3, 'a,b.obj')], parts, '/work', 'linux');
  assert.equal(resolved.text, '- Import: my shelf (2)/top-shelf_v2.3dm\n- Import: "parts #2/screw.stl"\n- Import: "parts/a,b.obj"\n');
});

test('a part is found by the last part of what was written, without regard to case', () => {
  const parts = [part('/work/shelf/parts/shelf.3dm', 'model3dm')];
  for (const written of ['parts/shelf.3dm', 'Shelf.3DM', 'C:\\somewhere\\else\\SHELF.3dm', './shelf.3dm']) {
    const resolved = resolveImports(`- Import: "${written}"\n`, [entry(1, written)], parts, '/work/shelf', 'linux');
    assert.deepEqual(resolved.errors, [], written);
    assert.equal(resolved.text, '- Import: parts/shelf.3dm\n', written);
  }
});

test('a name that is no part, and a part that cannot be imported, are errors on their lines, and those lines stay as written', () => {
  const parts = [part('/work/shelf/shelf.3dm', 'model3dm'), part('/work/shelf/bracket.md', 'list'), part('/work/shelf/top.png', 'picture'), part('/work/shelf/screw.stl', 'mesh')];
  const text = '- Import: shelf2.3dm\n- Import: top.png\n- Import: screw.stl\n';
  const resolved = resolveImports(text, [entry(1, 'shelf2.3dm'), entry(2, 'top.png'), entry(3, 'screw.stl')], parts, '/work/shelf', 'linux');
  assert.deepEqual(resolved.errors, [
    { line: 1, message: 'Import: "shelf2.3dm" is not one of the parts. The parts that can be imported: shelf.3dm, bracket.md, screw.stl.' },
    { line: 2, message: 'Import: "top.png" is a part that cannot be imported. The parts that can be imported: shelf.3dm, bracket.md, screw.stl.' },
  ]);
  assert.equal(resolved.text, '- Import: shelf2.3dm\n- Import: top.png\n- Import: screw.stl\n');
  assert.deepEqual(resolved.used.map((used) => used.name), ['screw.stl']);

  // An Import line on a header above reaches several parts: its line is judged and written once.
  const shared = resolveImports('- Import: nut.stl\n', [entry(1, 'nut.stl'), entry(1, 'nut.stl')], parts, '/work/shelf', 'linux');
  assert.equal(shared.errors.length, 1);
  const twice = resolveImports('## Screws\n- Import: screw.stl\n', [entry(2, 'screw.stl'), entry(2, 'screw.stl')], parts, '/work/shelf/lists', 'linux');
  assert.equal(twice.text, '## Screws\n- Import: ../screw.stl\n');
  assert.equal(twice.used.length, 1);
});

test('only the path of an import line changes: every other line, and Windows line ends, stay as they are', () => {
  const parts = [part('/work/shelf/parts/shelf.3dm', 'model3dm')];
  const text = '<!-- shelf.3dm is the shelf -->\r\n## Shelf of shelf.3dm\r\n- Import: shelf.3dm ()-> the shelf\r\n- position: 0, 0\r\n';
  const resolved = resolveImports(text, [entry(3, 'shelf.3dm')], parts, '/work/shelf', 'linux');
  assert.equal(resolved.text, '<!-- shelf.3dm is the shelf -->\r\n## Shelf of shelf.3dm\r\n- Import: parts/shelf.3dm ()-> the shelf\r\n- position: 0, 0\r\n');
});

test('the check of an assembly answer goes by the parts: what the checker says about a file on an import line is put aside', () => {
  const parts = [part('/work/shelf/shelf.3dm', 'model3dm')];
  const check = {
    ok: true,
    errors: [
      { line: 3, message: "Cannot read width 'wide'." },
      { line: 5, message: 'Import: "C:\\nowhere\\shelf.3dm" was not found.' },
      { line: 9, message: 'Import: "plan.dwg" is not a file that can be imported. Use .3dm, .stl, .obj, .step, .stp, .md or .txt.' },
    ],
    warnings: [{ line: 9, message: "Part 'Plan' imports a file. An import cannot cut or merge, so union is ignored and the file is placed as it is." }],
    infos: [{ line: 0, message: 'Relative Import paths were not checked: this list has no folder to start from.' }, { line: 2, message: "Unknown property 'material' kept but not used." }],
    fileName: null,
    elements: 1,
    parts: 3,
    imports: [entry(5, 'C:\\nowhere\\shelf.3dm'), entry(9, 'plan.dwg')],
  };
  const judged = judgeImports(check, 'text', parts, '/work/shelf', 'linux');
  assert.deepEqual(judged.errors, [
    { line: 3, message: "Cannot read width 'wide'." },
    { line: 9, message: 'Import: "plan.dwg" is not one of the parts. The parts that can be imported: shelf.3dm.' },
  ]);
  assert.deepEqual(judged.warnings, check.warnings);
  assert.deepEqual(judged.infos, [{ line: 2, message: "Unknown property 'material' kept but not used." }]);
  assert.deepEqual(judged.imports, check.imports);

  const broken = { ok: false, note: 'The list is not checked: the checker did not work (exit code 134).' };
  assert.equal(judgeImports(broken, 'text', parts, null), broken);
});

test('what an assembly run says about its imports depends on its type', () => {
  const parts = [part('/s/shelf.3dm', 'model3dm'), part('/s/screw.stl', 'mesh'), part('/s/top.png', 'picture')];
  assert.deepEqual(importNotes('assembly', parts, [parts[0]]), ['The list does not import screw.stl.']);
  assert.deepEqual(importNotes('both', parts, []), ['The list does not import shelf.3dm.', 'The list does not import screw.stl.']);
  assert.deepEqual(importNotes('both', parts, [parts[0], parts[1]]), []);
  assert.deepEqual(importNotes('model', parts, [parts[1]]), ['The list imports screw.stl, although type is model.']);
  assert.deepEqual(importNotes('model', parts, []), []);
});

// ---- a whole run, with the stand-in for the AI -------------------------------------------------

// A config folder of a shelf: a plate (a mesh), a bracket (a list) and a picture, under parts.
function shelfFolder(t, type, output = '- output: lists/shelf.md') {
  return configFolder(t, ['- assemble: true', `- type: ${type}`, '- image: parts/', output].filter(Boolean), {
    'parts/plate.stl': STL,
    'parts/bracket.md': GOOD_LIST,
    'parts/top.png': null,
  });
}

// The answers of the stand-in are lists a test writes itself.
function answers(t, ...texts) {
  const folder = tempDir(t);
  return texts.map((text, index) => `@${writeSample(folder, `answer-${index + 1}.md`, text)}`).join(',');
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
const NEW_PART = lines('# Element: Boolean', '', '## Frame', '', '- width: 6', '- height: 6', '- depth: .5');
const withParts = (list) => list.replace('- Import: plate.stl', '- Import: ../parts/plate.stl').replace('- Import: "bracket.md"', '- Import: ../parts/bracket.md');

test('an answer that imports by name is written with relative paths, and one call is made', withChecker, async (t) => {
  const folder = shelfFolder(t, 'assembly');
  const result = await runWithFake(t, ['--config', folder], { answer: answers(t, PLACED), check: true, findProgram: dotnetOnPath, samples: [] });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.calls.length, 1);
  assert.equal(result.out, '');
  assert.equal(fs.readFileSync(path.join(folder, 'lists', 'shelf.md'), 'utf8'), withParts(PLACED));
  assert.ok(result.err.includes('The checker found nothing wrong with the list.\n'), result.err);
  assert.ok(!result.err.includes('does not import'), result.err);
  // The AI was given file names, and no path of the person's.
  assert.ok(!result.calls[0].stdin.includes(folder));
  assert.ok(result.calls[0].stdin.includes('Its file name, which is what a list writes after Import, is plate.stl\n'));
});

test('a list that goes to standard output gets full paths', withChecker, async (t) => {
  const folder = shelfFolder(t, 'assembly', '');
  const result = await runWithFake(t, ['--config', folder], { answer: answers(t, PLACED), check: true, findProgram: dotnetOnPath, samples: [] });
  assert.equal(result.code, 0, result.err);
  assert.equal(
    result.out,
    PLACED.replace('- Import: plate.stl', `- Import: ${path.join(folder, 'parts', 'plate.stl')}`).replace('- Import: "bracket.md"', `- Import: ${path.join(folder, 'parts', 'bracket.md')}`),
  );
});

test('a name that is no part goes back to the AI with the names that can be imported, and the list it is sent holds names, not paths', withChecker, async (t) => {
  const folder = shelfFolder(t, 'assembly');
  const wrong = PLACED.replace('- Import: plate.stl', '- Import: plate2.stl');
  const result = await runWithFake(t, ['--config', folder], { answer: answers(t, wrong, PLACED), check: true, findProgram: dotnetOnPath, samples: [] });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.calls.length, 2);

  const error = 'error, line 11: Import: "plate2.stl" is not one of the parts. The parts that can be imported: bracket.md, plate.stl.';
  assert.ok(result.err.includes(`The checker found 1 error in the list:\n  ${error}\n`), result.err);
  const second = result.calls[1].stdin;
  assert.ok(second.includes(`${error}\n</parser_report>`), 'the repair round is told the names');
  assert.ok(second.includes('\n11 | - Import: plate2.stl\n'));
  assert.ok(second.includes('\n16 | - Import: "bracket.md"\n'), 'the list of the repair round holds the names as the AI wrote them');
  assert.ok(!second.includes('../parts/'), 'and no path');
  assert.ok(second.includes('<parts>\nParts\n'), 'with everything the first prompt held');
  assert.equal(fs.readFileSync(path.join(folder, 'lists', 'shelf.md'), 'utf8'), withParts(PLACED));
});

test('a list that places the parts says which part it does not import', withChecker, async (t) => {
  const onlyPlate = lines('# Element: Boolean', '', '## Plate', '', '- Import: plate.stl');
  for (const type of ['assembly', 'both']) {
    const folder = shelfFolder(t, type);
    const result = await runWithFake(t, ['--config', folder], { answer: answers(t, onlyPlate), check: true, findProgram: dotnetOnPath, samples: [] });
    assert.equal(result.code, 0, `${type}: ${result.err}`);
    assert.ok(result.err.includes('Note: The list does not import bracket.md.\n'), `${type}: ${result.err}`);
    assert.ok(!result.err.includes('does not import plate.stl'));
    assert.ok(!result.err.includes('does not import top.png'), 'a picture cannot be imported, so nothing is said about it');
    assert.equal(result.calls.length, 1, 'a part that is left out is a note, and starts no repair round');
  }
});

test('an Import in a list of a new part is kept and made to work, with a note', withChecker, async (t) => {
  const folder = shelfFolder(t, 'model');
  const list = `${NEW_PART}\n## Plate\n\n- Import: plate.stl\n`;
  const result = await runWithFake(t, ['--config', folder], { answer: answers(t, list), check: true, findProgram: dotnetOnPath, samples: [] });
  assert.equal(result.code, 0, result.err);
  assert.equal(fs.readFileSync(path.join(folder, 'lists', 'shelf.md'), 'utf8'), list.replace('- Import: plate.stl', '- Import: ../parts/plate.stl'));
  assert.ok(result.err.includes('Note: The list imports plate.stl, although type is model.\n'), result.err);

  // A list of a new part without an import says nothing about the parts.
  const plain = await runWithFake(t, ['--config', shelfFolder(t, 'model')], { answer: answers(t, NEW_PART), check: true, findProgram: dotnetOnPath, samples: [] });
  assert.equal(plain.code, 0, plain.err);
  assert.ok(!plain.err.includes('import'), plain.err);
});

test('a list that does both keeps the elements of its new part as they are, and gets its paths', withChecker, async (t) => {
  const folder = shelfFolder(t, 'both');
  const list = `${NEW_PART}\n${PLACED.slice(PLACED.indexOf('# Element: Boolean'))}`;
  const result = await runWithFake(t, ['--config', folder], { answer: answers(t, list), check: true, findProgram: dotnetOnPath, samples: [] });
  assert.equal(result.code, 0, result.err);
  const written = fs.readFileSync(path.join(folder, 'lists', 'shelf.md'), 'utf8');
  assert.equal(written, withParts(list));
  assert.ok(written.startsWith(`${NEW_PART}\n`), 'the new part is untouched');
  assert.ok(!result.err.includes('Note: The list'), result.err);
  // The run read the fourth example, and the texts for a new part and for placing.
  assert.ok(result.calls[0].stdin.includes('<example_list file="assembly.md">'));
  assert.ok(result.calls[0].stdin.includes('## The new part\n') && result.calls[0].stdin.includes('## Placing the parts\n'));
});

test('--no-check leaves the answer unchecked and still writes the paths; without the checker a note says they are not written', async (t) => {
  if (!withChecker.skip) {
    const folder = shelfFolder(t, 'assembly');
    const wrong = PLACED.replace('- Import: plate.stl', '- Import: plate2.stl');
    const result = await runWithFake(t, ['--config', folder], { answer: answers(t, wrong), findProgram: dotnetOnPath, samples: [] });
    assert.equal(result.code, 0, result.err);
    assert.equal(result.calls.length, 1);
    assert.equal(fs.readFileSync(path.join(folder, 'lists', 'shelf.md'), 'utf8'), wrong.replace('- Import: "bracket.md"', '- Import: ../parts/bracket.md'));
    assert.ok(
      result.err.includes(
        'Note: line 11: Import: "plate2.stl" is not one of the parts. The parts that can be imported: bracket.md, plate.stl. The line is left as it is.\n' +
          'Note: The list does not import plate.stl.\n',
      ),
      result.err,
    );
    assert.ok(!result.err.includes('The checker found'), result.err);
  }

  // No checker at all: the parts here are a mesh and a picture, so the run itself needs none.
  const folder = configFolder(t, ['- assemble: true', '- type: assembly', '- image: parts/', '- output: lists/shelf.md'], { 'parts/plate.stl': STL, 'parts/top.png': null });
  const list = lines('# Element: Boolean', '', '## Plate', '', '- Import: plate.stl');
  for (const check of [true, false]) {
    const result = await runWithFake(t, ['--config', folder], { answer: answers(t, list), check, samples: [] });
    assert.equal(result.code, 0, result.err);
    assert.equal(fs.readFileSync(path.join(folder, 'lists', 'shelf.md'), 'utf8'), list);
    assert.ok(
      result.err.includes('Note: the names after Import are not turned into paths, which needs the checker. The list imports nothing until they are.\n'),
      result.err,
    );
  }
});

test('the dry run of an assembly says what it works with and asks no AI', async (t) => {
  const folder = configFolder(t, ['- assemble: true', '- type: both', '- image: parts/', '- sketch: idea.png'], { 'parts/plate.stl': STL, 'idea.png': null });
  const result = await runWithFake(t, ['--config', folder, '--dry-run'], { check: true, samples: [] });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.calls.length, 0);
  assert.ok(result.out.startsWith('Dry run: nothing is sent and no AI tool is started.\nAssemble: 1 part (1 mesh), 1 sketch; type: both\n\nThe prompt that would be sent ('));
  assert.ok(result.out.includes('<assemble_guide>\n# Assemble\n'));
});

test('the prompt of a repair round of an assembly run holds the parts again, and the texts of its type', (t) => {
  const { staging } = stageAssembly(t, [['plate.stl', STL]], ['part']);
  const reference = loadReference({ fs, assemble: 'assembly' });
  const prompt = buildRepairPrompt({ reference, staging, description: '', list: PLACED, report: ['error, line 11: Import: "plate2.stl" is not one of the parts.'] });
  assert.ok(prompt.startsWith(buildPrompt({ reference, staging, description: '' }).slice(0, -(`${CLOSING_LINE}\n`.length))));
  assert.ok(prompt.includes('<list_to_correct>'));
  assert.ok(prompt.includes('<parts>\nParts\n'));
});
