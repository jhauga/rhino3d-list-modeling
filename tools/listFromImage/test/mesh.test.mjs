import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { EXIT, ToolError } from '../src/errors.mjs';
import { LIMITS, classifyInputs, stageInputs } from '../src/inputs.mjs';
import { isBinaryStl, readMeshFile, readObj, readStl } from '../src/prepare/mesh.mjs';
import { describeModel } from '../src/prepare/model3dm.mjs';
import { buildPrompt, loadReference } from '../src/prompt.mjs';
import { SAMPLES, TOOL_DIR, runTool, stagingFolders, tempDir, writeSample } from './helpers.mjs';

const IMAGES = path.resolve(TOOL_DIR, '..', '..', 'tests', 'listFromImage', 'images');
const lines = (...text) => text.join('\n');

// A box from (0, 0, 0) to the given corner: its corners, and its sides as four corners
// each, counted so that every side faces outward.
function box([x, y, z]) {
  const corners = [[0, 0, 0], [x, 0, 0], [x, y, 0], [0, y, 0], [0, 0, z], [x, 0, z], [x, y, z], [0, y, z]];
  const sides = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  const triangles = sides.flatMap(([a, b, c, d]) => [[a, b, c], [a, c, d]]);
  return { corners, sides, triangles };
}

function textStl(shape, name = 'box') {
  const out = [`solid ${name}`];
  for (const triangle of shape.triangles) {
    out.push('  facet normal 0 0 0', '    outer loop', ...triangle.map((corner) => `      vertex ${shape.corners[corner].join(' ')}`), '    endloop', '  endfacet');
  }
  out.push(`endsolid ${name}`, '');
  return out.join('\n');
}

function binaryStl(shape, header = 'made by a test') {
  const bytes = Buffer.alloc(84 + shape.triangles.length * 50);
  bytes.write(header, 0, 'latin1');
  bytes.writeUInt32LE(shape.triangles.length, 80);
  shape.triangles.forEach((triangle, index) => {
    triangle.forEach((corner, k) => shape.corners[corner].forEach((value, axis) => bytes.writeFloatLE(value, 84 + index * 50 + 12 + k * 12 + axis * 4)));
  });
  return bytes;
}

function textObj(shape, name = 'box') {
  return lines(`o ${name}`, ...shape.corners.map((corner) => `v ${corner.join(' ')}`), ...shape.sides.map((side) => `f ${side.map((corner) => corner + 1).join(' ')}`), '');
}

function fails(action, pattern) {
  assert.throws(action, (error) => {
    assert.match(error.message, pattern);
    return true;
  });
}

// ---- STL --------------------------------------------------------------------------------

test('a text STL is read into triangles that share no corners, with its name', () => {
  const [part] = readStl(Buffer.from(textStl(box([4, 2, 1]), 'small box')));
  assert.equal(part.name, 'small box');
  assert.equal(part.positions.length, 12 * 9);
  assert.deepEqual(part.indices, Array.from({ length: 36 }, (_, index) => index));
  assert.deepEqual(part.positions.slice(0, 9), [0, 0, 0, 0, 2, 0, 4, 2, 0]);
});

test('a text STL may be written in capitals, with tabs and with numbers in any form', () => {
  const text = lines('SOLID', 'FACET NORMAL 0 0 1', 'OUTER LOOP', '\tVERTEX 0 0 0', '\tVERTEX 1.5e1 0 0', '\tVERTEX 0 -2.50 +1E-1', 'ENDLOOP', 'ENDFACET', 'ENDSOLID');
  const [part] = readStl(Buffer.from(text));
  assert.equal(part.name, '');
  assert.deepEqual(part.positions, [0, 0, 0, 15, 0, 0, 0, -2.5, 0.1]);
});

test('a binary STL is told by its size and read the same', () => {
  const shape = box([4, 2, 1]);
  const bytes = binaryStl(shape);
  assert.equal(isBinaryStl(bytes), true);
  assert.equal(isBinaryStl(Buffer.from(textStl(shape))), false);
  assert.equal(isBinaryStl(bytes.subarray(0, bytes.length - 1)), false);

  const [part] = readStl(bytes);
  assert.deepEqual(part.positions, readStl(Buffer.from(textStl(shape)))[0].positions);
  assert.equal(part.name, '');

  // A binary file whose header happens to start with the word "solid" is binary all the same.
  assert.deepEqual(readStl(binaryStl(shape, 'solid made by a test'))[0].positions, part.positions);
});

test('an STL that holds no triangles, or half of one, is not read', () => {
  fails(() => readStl(Buffer.from('solid nothing\nendsolid nothing\n')), /^it holds no "vertex" line$/);
  fails(() => readStl(Buffer.from('solid x\nvertex 0 0 0\nvertex 1 0 0\nendsolid x\n')), /^its "vertex" lines do not come in threes$/);
});

// ---- OBJ --------------------------------------------------------------------------------

test('an OBJ is read from its v and f lines, and faces of four corners are cut into triangles', () => {
  const [part] = readObj(textObj(box([4, 2, 1]), 'small box'));
  assert.equal(part.name, 'small box');
  assert.equal(part.positions.length, 8 * 3);
  assert.equal(part.indices.length, 12 * 3);
  // The first side, 1 4 3 2, as the triangles 1 4 3 and 1 3 2.
  assert.deepEqual(part.indices.slice(0, 6), [0, 1, 2, 0, 2, 3]);
  assert.deepEqual(part.positions.slice(0, 12), [0, 0, 0, 0, 2, 0, 4, 2, 0, 4, 0, 0]);
});

test('an OBJ face may name texture and normal numbers, and count its corners from the end', () => {
  const text = lines(
    '# a triangle and a square',
    'mtllib parts.mtl',
    'v 0 0 0',
    'v 1 0 0',
    'v 1 1 0',
    'v 0 1 0 1.0',
    'vt 0 0',
    'vn 0 0 1',
    'usemtl steel',
    's off',
    'f 1/1/1 2/1/1 3/1/1',
    'f 1//1 3//1 4//1',
    'f -4 -3 -2 -1',
  );
  const [part] = readObj(text);
  assert.deepEqual(part.indices, [0, 1, 2, 0, 2, 3, 0, 1, 2, 0, 2, 3]);
  assert.deepEqual(part.positions, [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]);
});

test('each o or g line of an OBJ starts a part of its own, with the corners it uses', () => {
  const text = lines('o first', 'v 0 0 0', 'v 1 0 0', 'v 0 1 0', 'f 1 2 3', 'g second', 'v 5 5 5', 'v 6 5 5', 'v 5 6 5', 'f 4 5 6', 'f 6 5 4', 'o empty', '');
  const parts = readObj(text);
  assert.deepEqual(parts.map((part) => [part.name, part.indices.length / 3]), [['first', 1], ['second', 2], ['empty', 0]]);
  assert.deepEqual(parts[1].positions, [5, 5, 5, 6, 5, 5, 5, 6, 5]);
  assert.deepEqual(parts[1].indices, [0, 1, 2, 2, 1, 0]);
});

test('an OBJ face that names a corner that is not there is not read, and the line is named', () => {
  fails(() => readObj('v 0 0 0\nv 1 0 0\nf 1 2 3\n'), /^line 3 names a vertex that is not there: 3$/);
  fails(() => readObj('v 0 0 0\nf 1 0 1\n'), /^line 2 names a vertex that is not there: 0$/);
});

// ---- a mesh file as a model ---------------------------------------------------------------

test('a box is a closed mesh with its size and its volume, from every kind of file', () => {
  const shape = box([120, 80, 5]);
  for (const [bytes, extension, name] of [[Buffer.from(textStl(shape, 'plate')), '.stl', 'plate'], [binaryStl(shape), '.stl', ''], [Buffer.from(textObj(shape, 'plate')), '.obj', 'plate']]) {
    const model = readMeshFile(bytes, extension);
    assert.equal(model.units, null);
    assert.equal(model.tolerance, null);
    assert.deepEqual(model.layers, []);
    assert.equal(model.shapes.length, 1);

    const [mesh] = model.shapes;
    assert.equal(mesh.kind, 'mesh');
    assert.equal(mesh.closed, true);
    assert.equal(mesh.name, name);
    assert.equal(mesh.triangleCount, 12);
    assert.deepEqual(mesh.extents, { min: [0, 0, 0], max: [120, 80, 5], about: false, loose: false });
    assert.equal(mesh.volume, 48000);
    assert.equal(mesh.mesh.indices.length, 36);
  }
});

test('a mesh with a side missing, or with a side turned inside out, is open and has no volume', () => {
  const shape = box([4, 2, 1]);
  const withoutTop = { ...shape, triangles: shape.triangles.filter((_, index) => index !== 2 && index !== 3) };
  const open = readMeshFile(Buffer.from(textStl(withoutTop)), '.stl').shapes[0];
  assert.equal(open.closed, false);
  assert.equal(open.volume, null);
  assert.equal(open.triangleCount, 10);

  const turned = { ...shape, triangles: shape.triangles.map((triangle, index) => (index === 0 ? [triangle[0], triangle[2], triangle[1]] : triangle)) };
  assert.equal(readMeshFile(binaryStl(turned), '.stl').shapes[0].closed, false);
});

test('an OBJ with two objects gives two meshes; one without a face is left out', () => {
  const text = lines(textObj(box([4, 2, 1]), 'first'), 'o second', 'v 10 0 0', 'v 11 0 0', 'v 10 1 0', 'f 9 10 11', 'o nothing', '');
  const model = readMeshFile(Buffer.from(text), '.obj');
  assert.deepEqual(model.shapes.map((shape) => [shape.name, shape.closed, shape.triangleCount]), [['first', true, 12], ['second', false, 1]]);
});

test('a mesh file with no triangle, or with a coordinate that is no number, is not read', () => {
  fails(() => readMeshFile(Buffer.from('# nothing\nv 0 0 0\n'), '.obj'), /^it holds no triangle$/);
  fails(() => readMeshFile(Buffer.from('v 0 0 0\nv 1 zero 0\nv 0 1 0\nf 1 2 3\n'), '.obj'), /^one of its coordinates is not a number$/);
});

test('the inventory of a mesh file says that it has no units, and names no layer', () => {
  const shape = box([120, 80, 5]);
  assert.equal(
    describeModel(readMeshFile(Buffer.from(textStl(shape, 'plate')), '.stl'), 'plate.stl'),
    lines(
      'Model file: plate.stl',
      'Units: this kind of file does not say. Take them from the description; without one, judge them by the sizes.',
      'Objects: 1',
      '',
      '1. Closed mesh, name "plate"',
      '   extents: x 0 to 120, y 0 to 80, z 0 to 5  (size 120 x 80 x 5, center 60, 40, 2.5)',
      '   triangles: 12',
      '   volume: 48000',
      '',
    ),
  );

  const withoutTop = { ...shape, triangles: shape.triangles.slice(0, 2).concat(shape.triangles.slice(4)) };
  const open = describeModel(readMeshFile(binaryStl(withoutTop), '.stl'), 'tray.stl');
  assert.ok(open.includes('1. Open mesh, no name\n'));
  assert.ok(!open.includes('volume'));
});

// ---- a mesh file as an input ---------------------------------------------------------------

test('an .stl and an .obj are told for what they are', (t) => {
  const folder = tempDir(t);
  const shape = box([4, 2, 1]);
  const files = [
    writeSample(folder, 'text.stl', textStl(shape)),
    writeSample(folder, 'binary.STL', binaryStl(shape)),
    writeSample(folder, 'solid-in-header.stl', binaryStl(shape, 'solid of a kind')),
    writeSample(folder, 'box.obj', textObj(shape)),
    writeSample(folder, 'commented.obj', `# made by hand\n\n${textObj(shape)}`),
  ];
  assert.deepEqual(
    classifyInputs(files, { fs }).map((input) => [input.kind, input.label, input.article, input.extension]),
    [['mesh', 'STL mesh', 'an', '.stl'], ['mesh', 'STL mesh', 'an', '.stl'], ['mesh', 'STL mesh', 'an', '.stl'], ['mesh', 'OBJ mesh', 'an', '.obj'], ['mesh', 'OBJ mesh', 'an', '.obj']],
  );
});

test('a mesh extension on a file of another kind is a wrong call, and a mesh is never guessed at', (t) => {
  const folder = tempDir(t);
  const usage = (file, pattern) =>
    assert.throws(() => classifyInputs([file], { fs }), (error) => error instanceof ToolError && error.exitCode === EXIT.usage && pattern.test(error.message));

  usage(writeSample(folder, 'picture.stl', SAMPLES['.png']), /does not hold an STL mesh: it starts like a PNG picture\.\n/);
  usage(writeSample(folder, 'notes.stl', 'just some words'), /does not hold an STL mesh\.\n/);
  usage(writeSample(folder, 'picture.obj', SAMPLES['.jpg']), /does not hold an OBJ mesh: it starts like a JPEG picture\.\n/);
  usage(writeSample(folder, 'notes.obj', 'just some words'), /does not hold an OBJ mesh\.\n/);
  // Text that would pass for an OBJ is not offered as what a picture "really" is.
  usage(writeSample(folder, 'box.png', textObj(box([1, 1, 1]))), /does not hold a PNG picture\.\n/);
});

test('a model, mesh, STEP or G-code file may be 100 MB and not a byte more', (t) => {
  // Long enough that the start of the file is all text; what follows is only there for its size.
  const file = writeSample(tempDir(t), 'huge.stl', textStl(box([1, 1, 1])) + ' '.repeat(5000));
  assert.equal(LIMITS.modelBytes, 100 * 1024 * 1024);
  fs.truncateSync(file, LIMITS.modelBytes);
  assert.equal(classifyInputs([file], { fs })[0].bytes, LIMITS.modelBytes);
  fs.truncateSync(file, LIMITS.modelBytes + 1);
  assert.throws(() => classifyInputs([file], { fs }), (error) => error.exitCode === EXIT.usage && /huge\.stl is 100 MB\. An STL mesh may be 100 MB at most\.$/.test(error.message));
});

function stage(t, file) {
  return stageInputs(classifyInputs([file], { fs }), {
    fs,
    tmpdir: tempDir(t),
    findProgram: () => null,
    runProgram: () => ({ ok: false, message: '' }),
    aiTool: 'claude',
    canReadPdf: true,
  });
}

test('the mesh files of the test images are staged as an inventory and four views', (t) => {
  for (const name of ['plate.stl', 'plate.obj']) {
    const staging = stage(t, path.join(IMAGES, name));
    const [input] = staging.inputs;
    assert.deepEqual(staging.notes, []);
    assert.deepEqual(input.files.map((file) => file.name), ['input-1-view-top.png', 'input-1-view-front.png', 'input-1-view-right.png', 'input-1-view-perspective.png']);
    assert.deepEqual(fs.readdirSync(staging.folder).sort(), input.files.map((file) => file.name).sort());
    assert.ok(input.text.includes('1. Closed mesh, name "plate"\n   extents: x 0 to 120, y 0 to 80, z 0 to 5  (size 120 x 80 x 5, center 60, 40, 2.5)\n   triangles: 12\n   volume: 48000\n'));
  }
});

test('the prompt gives the inventory of a mesh file under its own title', (t) => {
  const staging = stage(t, path.join(IMAGES, 'plate.stl'));
  const prompt = buildPrompt({ reference: loadReference({ fs }), staging, description: 'Sizes in millimeters.' });
  assert.ok(
    prompt.includes(
      'Input 1: "plate.stl", an STL mesh. Its inventory follows below as text. The numbers in it are measured from the model itself and are exact unless a line says otherwise. ' +
        'The files are pictures drawn from the model: from the top, the front and the right, and in perspective from the front right above.\n',
    ),
  );
  assert.ok(prompt.includes('Inventory of input 1, the STL mesh "plate.stl":\n<model_inventory>\nModel file: plate.stl\nUnits: this kind of file does not say.'));
});

test('a mesh file that cannot be read is a wrong call that says why', (t) => {
  const file = writeSample(tempDir(t), 'broken.obj', 'v 0 0 0\nv 1 0 0\nf 1 2 3\n');
  assert.throws(() => stage(t, file), (error) => error.exitCode === EXIT.usage && error.message === `${file} could not be read as an OBJ mesh: line 3 names a vertex that is not there: 3`);
});

test('a dry run of a mesh file shows it sent as text and four pictures', async (t) => {
  const result = await runTool(t, [path.join(IMAGES, 'plate.obj'), '-a', 'claude', '--dry-run']);
  assert.equal(result.code, 0, result.err);
  assert.equal(result.err, '');
  assert.match(result.out, /\n {5}OBJ mesh, \d+ bytes: sent as text, and as 4 pictures, input-1-view-top\.png to input-1-view-perspective\.png\n/);
  assert.equal(fs.readdirSync(stagingFolders(result.tmpdir)[0]).length, 4);
});
