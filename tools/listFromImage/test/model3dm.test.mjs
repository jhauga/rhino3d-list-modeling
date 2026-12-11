import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import zlib from 'node:zlib';

import { EXIT, ToolError } from '../src/errors.mjs';
import { classifyInputs, stageInputs } from '../src/inputs.mjs';
import { MOST_OBJECTS, describeModel, loadRhino3dm, readModel } from '../src/prepare/model3dm.mjs';
import { BACKGROUND, VIEW_HEIGHT, VIEW_NAMES, VIEW_WIDTH, encodePng, renderViews } from '../src/prepare/render.mjs';
import { buildPrompt, loadReference } from '../src/prompt.mjs';
import { TOOL_DIR, runTool, stagingFolders, tempDir, writeSample } from './helpers.mjs';

const FIXTURES = path.join(TOOL_DIR, 'test', 'fixtures');
const SHAPES = path.join(FIXTURES, 'shapes.3dm');
const CUBE = path.resolve(TOOL_DIR, '..', '..', 'tests', 'listFromImage', 'images', 'hollow-cube.3dm');

// The package is an optional dependency. Without it the tests that read a model are skipped.
let rhino = null;
try {
  rhino = await loadRhino3dm({ toolDir: TOOL_DIR, file: SHAPES });
} catch (error) {
  if (!(error instanceof ToolError)) throw error;
}
const withRhino = { skip: rhino === null ? 'rhino3dm is not installed' : false };

const read = (file) => readModel(fs.readFileSync(file), rhino);
const near = (actual, expected, tolerance, what) => assert.ok(Math.abs(actual - expected) <= tolerance, `${what}: ${actual} is not within ${tolerance} of ${expected}`);

// ---- the package ----------------------------------------------------------------------

test('without the package a Rhino model is a wrong call that says how to get it', async () => {
  const missing = Object.assign(new Error("Cannot find package 'rhino3dm'"), { code: 'ERR_MODULE_NOT_FOUND' });
  await assert.rejects(
    () => loadRhino3dm({ importModule: async () => { throw missing; }, toolDir: path.join('C:', 'Projects', 'sample', 'tools', 'listFromImage'), file: 'bracket.3dm' }),
    (error) => {
      assert.ok(error instanceof ToolError);
      assert.equal(error.exitCode, EXIT.usage);
      assert.equal(
        error.message,
        'bracket.3dm is a Rhino model, and reading one needs the package rhino3dm, which is not installed.\n' +
          `Run "npm install" in ${path.join('C:', 'Projects', 'sample', 'tools', 'listFromImage')} and try again.`,
      );
      return true;
    },
  );
});

test('a Node.js older than the package needs is a wrong call that says which is needed', async () => {
  await assert.rejects(
    () => loadRhino3dm({ importModule: async () => assert.fail('the package must not be loaded'), nodeVersion: '20.11.1', toolDir: 'tools', file: 'bracket.3dm' }),
    (error) => error.exitCode === EXIT.usage && error.message === 'bracket.3dm is a Rhino model, and reading one needs Node.js 22 or later. This is Node.js 20.11.1.',
  );
});

test('an error of the package that is not "not installed" is passed on as it is', async () => {
  await assert.rejects(() => loadRhino3dm({ importModule: async () => { throw new RangeError('out of memory'); }, toolDir: 'tools', file: 'bracket.3dm' }), RangeError);
});

test('a .3dm without the package is exit 2 with the message, and nothing is staged', async (t) => {
  const result = await runTool(t, ['bracket.3dm', '-a', 'claude', '--dry-run'], {
    samples: ['bracket.3dm'],
    overrides: { importModule: async () => { throw Object.assign(new Error('not found'), { code: 'ERR_MODULE_NOT_FOUND' }); } },
  });
  assert.equal(result.code, 2);
  assert.equal(result.out, '');
  assert.match(result.err, /^listFromImage: .*bracket\.3dm is a Rhino model, and reading one needs the package rhino3dm, which is not installed\.\nRun "npm install" in .* and try again\.\n$/);
  assert.deepEqual(fs.readdirSync(result.tmpdir), []);
});

// ---- the model of the test images -------------------------------------------------------

test('the cube model: inches, tolerance 0.001, one closed solid of 43 faces on its layer', withRhino, () => {
  const model = read(CUBE);
  assert.equal(model.units, 'inches');
  assert.equal(model.tolerance, 0.001);
  assert.deepEqual(model.others, { curves: 0, points: 0, annotations: 0, other: 0, hidden: 0 });
  assert.equal(model.shapes.length, 1);

  const [solid] = model.shapes;
  assert.equal(solid.kind, 'brep');
  assert.equal(solid.closed, true);
  assert.equal(solid.name, '');
  assert.equal(solid.layer, model.layers[0].path);
  assert.equal(model.layers.length, 1);
  assert.equal(solid.faces.total, 43);
  assert.deepEqual(solid.faces, { total: 43, plane: 11, cylinder: 20, sphere: 0, cone: 0, torus: 4, other: 8 });
  assert.equal(solid.rounds.length, 20);
});

test('the cube model: the extents are those of its display meshes, which the test reads itself', withRhino, () => {
  // Read here with the package alone, apart from the reader.
  const doc = rhino.File3dm.fromByteArray(new Uint8Array(fs.readFileSync(CUBE)));
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (const entry of doc.objects) {
    const brep = entry.geometry;
    for (let index = 0; index < brep.faces.count; index += 1) {
      const vertices = brep.faces.get(index).getMesh(rhino.MeshType.Any).vertices.toFloatArray();
      for (let k = 0; k < vertices.length; k += 1) {
        low[k % 3] = Math.min(low[k % 3], vertices[k]);
        high[k % 3] = Math.max(high[k % 3], vertices[k]);
      }
    }
  }
  doc.delete();
  assert.deepEqual([low, high], [[-2.5, -2.5, 0], [2.5, 2.5, 3]]);

  const { extents } = read(CUBE).shapes[0];
  for (let axis = 0; axis < 3; axis += 1) {
    near(extents.min[axis], low[axis], 1e-6, `the lowest ${'xyz'[axis]}`);
    near(extents.max[axis], high[axis], 1e-6, `the highest ${'xyz'[axis]}`);
  }
  assert.equal(extents.about, false);
  assert.equal(extents.loose, false);
});

test('the cube model: the inventory gives its size, its faces and the radii of its rounded edges', withRhino, () => {
  const text = describeModel(read(CUBE), 'block.3dm');
  const lines = text.split('\n');

  assert.deepEqual(lines.slice(0, 4), ['Model file: block.3dm', 'Units: inches. Absolute tolerance: 0.001.', `Layers: ${lines[2].slice('Layers: '.length)}`, 'Objects: 1']);
  assert.match(lines[2], /^Layers: \S+ \(#0000ff\)$/);
  assert.match(lines[5], /^1\. Closed solid \(brep\), layer "[^"]+", no name$/);
  assert.equal(lines[6], '   extents: x -2.5 to 2.5, y -2.5 to 2.5, z 0 to 3  (size 5 x 5 x 3, center 0, 0, 1.5)');
  assert.equal(lines[7], '   faces: 43 (11 planes, 20 cylinders, 4 tori, 8 other)');

  // The outside corners, the cavity's corners and the rims, each with its radius and with the
  // place where its two faces would meet without the rounding: the corners of the block
  // at 2.5, those of the cavity at 1.5. The axis of a rounding is not what a list needs.
  assert.ok(lines.includes('   4 rounded edges, radius 0.25, along z, z 0.5 to 2.875, the two faces of each meeting at (x, y) (2.5, -2.5), (-2.5, -2.5), (2.5, 2.5), (-2.5, 2.5)'));
  assert.ok(lines.includes('   4 rounded inside corners, radius 0.2, along z, z 0.25 to 2.9, the two faces of each meeting at (x, y) (1.5, -1.5), (-1.5, -1.5), (1.5, 1.5), (-1.5, 1.5)'));
  assert.ok(lines.includes('   2 rounded edges, radius 0.5, along x, x -2.25 to 2.25, the two faces of each meeting at (y, z) (-2.5, 0), (2.5, 0)'));
  assert.ok(lines.includes('   2 rounded edges, radius 0.1, along y, y -1.3 to 1.3, the two faces of each meeting at (x, z) (1.5, 3), (-1.5, 3)'));
  assert.ok(lines.includes('   4 torus faces: ring radius 0.29985, tube radius 0.10001'));
  assert.match(lines.at(-2), /^ {3}volume, from the display mesh, up to about 2 percent low on round parts: 49\.\d+$/);
  assert.ok(text.endsWith('\n') && !text.endsWith('\n\n'));
  assert.doesNotMatch(text, /[^\x0A\x20-\x7E]/);
});

// ---- the model with one of everything ---------------------------------------------------

const TRUTH = JSON.parse(fs.readFileSync(path.join(FIXTURES, 'shapes.json'), 'utf8'));
const truthOf = (name) => TRUTH.objects.find((entry) => entry.name === name);

test('only what a person would see is listed: hidden objects and hidden layers are left out', withRhino, () => {
  const model = read(SHAPES);
  assert.deepEqual(model.shapes.map((shape) => shape.name).sort(), ['box-extrusion', 'cone', 'cylinder-extrusion', 'mesh-box', 'nested-box', 'sheet', 'sphere', 'torus']);
  // A hidden object, one on a hidden layer, and one on a visible child of a hidden layer.
  assert.deepEqual(model.others, { curves: 1, points: 1, annotations: 1, other: 0, hidden: 3 });
  // Only the layers that hold something listed, with their full paths.
  assert.deepEqual(model.layers, [{ path: 'parts', color: [255, 0, 0] }, { path: 'parts::inner', color: [0, 128, 0] }]);
  assert.equal(model.units, 'inches');
  // The same rule as Rhino's own: what it calls visible is what is listed.
  assert.deepEqual(TRUTH.layers.filter((layer) => !layer.is_visible).map((layer) => layer.path), ['stock', 'stock::child']);
});

test('each object is told for what it is: solid or open, brep, extrusion or mesh, with its layer, name and group', withRhino, () => {
  const byName = Object.fromEntries(read(SHAPES).shapes.map((shape) => [shape.name, shape]));
  const facts = (name) => [byName[name].kind, byName[name].closed, byName[name].layer, byName[name].groups];

  assert.deepEqual(facts('box-extrusion'), ['extrusion', true, 'parts', []]);
  assert.deepEqual(facts('cylinder-extrusion'), ['extrusion', true, 'parts', []]);
  assert.deepEqual(facts('sphere'), ['brep', true, 'parts', ['pair']]);
  assert.deepEqual(facts('cone'), ['brep', true, 'parts', ['pair']]);
  assert.deepEqual(facts('torus'), ['brep', true, 'parts', []]);
  assert.deepEqual(facts('mesh-box'), ['mesh', true, 'parts', []]);
  assert.deepEqual(facts('nested-box'), ['brep', true, 'parts::inner', []]);
  assert.deepEqual(facts('sheet'), ['brep', false, 'parts', []]);

  assert.deepEqual(byName['box-extrusion'].faces, { total: 6, plane: 6, cylinder: 0, sphere: 0, cone: 0, torus: 0, other: 0 });
  assert.deepEqual(byName['cylinder-extrusion'].faces, { total: 3, plane: 2, cylinder: 1, sphere: 0, cone: 0, torus: 0, other: 0 });
  assert.equal(byName.sphere.faces.sphere, 1);
  assert.equal(byName.cone.faces.cone, 1);
  assert.equal(byName.torus.faces.torus, 1);
  assert.equal(byName['mesh-box'].faces, null);
  assert.equal(byName['mesh-box'].triangleCount, 12);
});

test('the extents of every object are the ones Rhino gives, round faces included', withRhino, () => {
  for (const shape of read(SHAPES).shapes) {
    const truth = truthOf(shape.name);
    for (let axis = 0; axis < 3; axis += 1) {
      near(shape.extents.min[axis], truth.min[axis], 1e-6, `${shape.name}, lowest ${'xyz'[axis]}`);
      near(shape.extents.max[axis], truth.max[axis], 1e-6, `${shape.name}, highest ${'xyz'[axis]}`);
    }
    // A cone has no rule here, so its numbers stand as measured; they are right all the same.
    assert.equal(shape.extents.loose, false, shape.name);
  }
});

test('the volume of a closed object is close to the one Rhino gives, and an open one has none', withRhino, () => {
  const byName = Object.fromEntries(read(SHAPES).shapes.map((shape) => [shape.name, shape]));
  for (const name of ['box-extrusion', 'nested-box', 'mesh-box']) near(byName[name].volume, truthOf(name).volume, 1e-6, name);
  for (const name of ['cylinder-extrusion', 'sphere', 'cone', 'torus']) {
    const low = truthOf(name).volume * 0.975;
    assert.ok(byName[name].volume > low && byName[name].volume <= truthOf(name).volume + 1e-9, `${name}: ${byName[name].volume} against ${truthOf(name).volume}`);
  }
  assert.equal(byName.sheet.volume, null);
});

test('round faces are given with what they are, their radius and their place', withRhino, () => {
  const text = describeModel(read(SHAPES), 'shapes.3dm');
  assert.ok(text.includes('   1 cylinder, radius 1, along z, z 0 to 3, axis at (x, y) (8, 0)\n'));
  assert.ok(text.includes('   sphere face: radius 1, center 0, 6, 1\n'));
  assert.ok(text.includes('   torus face: ring radius 1.5, tube radius 0.5\n'));
});

test('the inventory lists the largest object first and counts what it does not list', withRhino, () => {
  const lines = describeModel(read(SHAPES), 'shapes.3dm').split('\n');
  assert.deepEqual(lines.slice(0, 6), [
    'Model file: shapes.3dm',
    'Units: inches. Absolute tolerance: 0.01.',
    'Layers: parts (#ff0000), parts::inner (#008000)',
    'Objects: 8',
    'Not listed: 1 curve, 1 point, 1 annotation.',
    'Left out: 3 hidden objects or ones on a hidden layer.',
  ]);
  const heads = lines.filter((line) => /^\d+\. /.test(line));
  assert.equal(heads.length, 8);
  assert.equal(heads[0], '1. Closed solid (brep), layer "parts", name "torus"');
  assert.ok(heads.includes('4. Closed solid (brep), layer "parts", name "sphere", in the group "pair"'));
  assert.ok(heads.includes('7. Closed solid (brep), layer "parts::inner", name "nested-box"'));
  assert.equal(heads[7], '8. Open surface (brep), layer "parts", name "sheet"');
  assert.ok(lines.includes('   extents: x 7 to 9, y -1 to 1, z 0 to 3  (size 2 x 2 x 3, center 8, 0, 1.5)'));
  assert.ok(lines.includes('   triangles: 12'));
  assert.ok(lines.includes('   volume: 1'));
  assert.ok(lines.includes('   volume, from the display mesh: 8'));
});

test('past sixty objects the largest are listed and a line says so', () => {
  const shape = (index) => ({
    kind: 'mesh', closed: true, layer: 'parts', color: [0, 0, 0], name: `box-${index}`, groups: [], faces: null, rounds: [], spheres: [], tori: [],
    triangleCount: 12, volume: index ** 3, mesh: null, extents: { min: [0, 0, 0], max: [index, index, index], about: false, loose: false },
  });
  const model = { units: 'millimeters', tolerance: 0.01, layers: [{ path: 'parts', color: [0, 0, 0] }], others: { curves: 0, points: 0, annotations: 0, other: 2, hidden: 1 }, shapes: Array.from({ length: 75 }, (_, index) => shape(index + 1)) };
  const lines = describeModel(model, 'many.3dm').split('\n');

  assert.equal(MOST_OBJECTS, 60);
  assert.equal(lines[3], 'Objects: 75, of which the 60 largest are listed');
  assert.equal(lines[4], 'Not listed: 2 objects of another kind.');
  assert.equal(lines[5], 'Left out: 1 hidden object or one on a hidden layer.');
  const heads = lines.filter((line) => /^\d+\. /.test(line));
  assert.equal(heads.length, 60);
  assert.equal(heads[0], '1. Closed mesh, layer "parts", name "box-75"');
  assert.equal(heads[59], '60. Closed mesh, layer "parts", name "box-16"');
});

test('numbers are rounded to five decimals and written without trailing zeros; loose and near numbers are marked', () => {
  const base = { kind: 'brep', closed: false, layer: 'parts', color: [0, 0, 0], name: '', groups: [], faces: { total: 1, plane: 0, cylinder: 0, sphere: 0, cone: 1, torus: 0, other: 0 }, rounds: [], spheres: [], tori: [], volume: null, mesh: null };
  const model = (extents) => ({ units: null, tolerance: 0.001, layers: [], others: { curves: 0, points: 0, annotations: 0, other: 0, hidden: 0 }, shapes: [{ ...base, extents }] });

  const exact = describeModel(model({ min: [-1.0000004, 0.1234567, -0], max: [2.5, 0.2, 3.00000001], about: false, loose: false }), 'a.3dm');
  assert.ok(exact.includes('Units: not set in the file. Absolute tolerance: 0.001.\n'));
  assert.ok(exact.includes('   extents: x -1 to 2.5, y 0.12346 to 0.2, z 0 to 3  (size 3.5 x 0.07654 x 3, center 0.75, 0.16173, 1.5)\n'));

  const about = describeModel(model({ min: [0, 0, 0], max: [1, 1, 1], about: true, loose: false }), 'a.3dm');
  assert.ok(about.includes('center 0.5, 0.5, 0.5) A round face may reach a little further than these numbers.\n'));
  const loose = describeModel(model({ min: [0, 0, 0], max: [1, 1, 1], about: true, loose: true }), 'a.3dm');
  assert.ok(loose.includes('center 0.5, 0.5, 0.5) These numbers are loose: the file holds no display mesh for this object.\n'));
});

// ---- the views --------------------------------------------------------------------------

// A box from (0, 0, 0) to the given corner, as twelve triangles.
function boxMesh(size, color) {
  const [x, y, z] = size;
  const positions = [0, 0, 0, x, 0, 0, x, y, 0, 0, y, 0, 0, 0, z, x, 0, z, x, y, z, 0, y, z];
  const indices = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
  return { positions, indices, color };
}

// Reads a PNG back into its pixels with nothing but zlib.
function decodePng(png) {
  assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const chunks = [];
  for (let offset = 8; offset < png.length;) {
    const length = png.readUInt32BE(offset);
    chunks.push({ type: png.toString('ascii', offset + 4, offset + 8), data: png.subarray(offset + 8, offset + 8 + length), crc: png.readUInt32BE(offset + 8 + length) });
    offset += 12 + length;
  }
  assert.deepEqual(chunks.map((entry) => entry.type), ['IHDR', 'IDAT', 'IEND']);
  for (const entry of chunks) assert.equal(entry.crc, zlib.crc32(Buffer.concat([Buffer.from(entry.type, 'ascii'), entry.data])), `the check sum of ${entry.type}`);

  const header = chunks[0].data;
  const width = header.readUInt32BE(0);
  const height = header.readUInt32BE(4);
  assert.deepEqual([...header.subarray(8)], [8, 2, 0, 0, 0]);

  const raw = zlib.inflateSync(chunks[1].data);
  assert.equal(raw.length, (width * 3 + 1) * height);
  const rgb = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    assert.equal(raw[y * (width * 3 + 1)], 0, 'a row with a filter');
    raw.copy(rgb, y * width * 3, y * (width * 3 + 1) + 1, (y + 1) * (width * 3 + 1));
  }
  return { width, height, rgb };
}

const pixel = (view, x, y) => [...view.rgb.subarray((y * view.width + x) * 3, (y * view.width + x) * 3 + 3)];

test('a PNG has the signature, the size asked for, and decodes back to the same pixels', () => {
  const width = 7;
  const height = 5;
  const rgb = Buffer.alloc(width * height * 3);
  for (let index = 0; index < rgb.length; index += 1) rgb[index] = (index * 37 + 11) % 256;

  const png = encodePng(width, height, rgb);
  const decoded = decodePng(png);
  assert.equal(decoded.width, width);
  assert.equal(decoded.height, height);
  assert.deepEqual(decoded.rgb, rgb);

  assert.throws(() => encodePng(width, height, rgb.subarray(3)), /needs 105 bytes, not 102/);
});

test('four views are drawn, each 900 pixels wide, each a PNG of its own pixels', () => {
  const views = renderViews([boxMesh([4, 2, 1], [200, 40, 40])]);
  assert.deepEqual(views.map((view) => view.name), ['top', 'front', 'right', 'perspective']);
  assert.deepEqual(VIEW_NAMES, ['top', 'front', 'right', 'perspective']);
  assert.equal(VIEW_WIDTH, 900);
  for (const view of views) {
    assert.equal(view.width, 900);
    assert.equal(view.height, VIEW_HEIGHT);
    const decoded = decodePng(view.png);
    assert.equal(decoded.width, 900);
    assert.equal(decoded.height, VIEW_HEIGHT);
    assert.deepEqual(decoded.rgb, view.rgb);
  }
});

test('a view of a box has the color of the box at its center and the background in a corner', () => {
  const views = renderViews([boxMesh([4, 2, 1], [200, 40, 40])], { width: 300, height: 225 });
  for (const view of views) {
    const [red, green, blue] = pixel(view, 150, 112);
    assert.ok(red > green + 40 && red > blue + 40, `${view.name}: the center is ${red}, ${green}, ${blue}`);
    // The lower right corner has neither the model nor a label.
    assert.deepEqual(pixel(view, 297, 222), [...BACKGROUND], view.name);
  }
});

test('each view looks from its own side: the box shows its other sides', () => {
  // 4 long in x, 2 deep in y, 1 high in z.
  const views = Object.fromEntries(renderViews([boxMesh([4, 2, 1], [200, 40, 40])], { width: 400, height: 300 }).map((view) => [view.name, view]));
  const isBox = (view, x, y) => pixel(view, x, y)[0] > pixel(view, x, y)[2] + 40;
  const span = (view, across) => {
    let count = 0;
    for (let step = 0; step < (across ? view.width : view.height); step += 1) if (across ? isBox(view, step, 150) : isBox(view, 200, step)) count += 1;
    return count;
  };
  const ratio = (view) => span(view, true) / span(view, false);

  near(ratio(views.top), 4 / 2, 0.1, 'top: x against y');
  near(ratio(views.front), 4 / 1, 0.2, 'front: x against z');
  near(ratio(views.right), 2 / 1, 0.1, 'right: y against z');
});

test('a color too dark or too light to show its shading is drawn in a neutral gray', () => {
  for (const color of [[0, 0, 0], [255, 255, 255]]) {
    const [view] = renderViews([boxMesh([1, 1, 1], color)], { width: 200, height: 150 });
    const [red, green, blue] = pixel(view, 100, 75);
    assert.ok(red > 90 && red < 215 && Math.abs(red - green) < 30 && blue >= red, `${color}: drawn as ${red}, ${green}, ${blue}`);
  }
});

test('with nothing to draw there are no views', () => {
  assert.deepEqual(renderViews([]), []);
  assert.deepEqual(renderViews([{ positions: [], indices: [], color: [0, 0, 0] }]), []);
});

// ---- a model as an input ----------------------------------------------------------------

function stageModel(t, file) {
  const inputs = classifyInputs([file], { fs });
  const staging = stageInputs(inputs, {
    fs,
    tmpdir: tempDir(t),
    findProgram: () => null,
    runProgram: () => ({ ok: false, message: '' }),
    aiTool: 'claude',
    canReadPdf: true,
    rhino,
  });
  return staging;
}

test('a model is staged as its inventory and four views', withRhino, (t) => {
  const staging = stageModel(t, SHAPES);
  const [input] = staging.inputs;

  assert.deepEqual(staging.notes, []);
  assert.equal(input.text, describeModel(read(SHAPES), 'shapes.3dm'));
  assert.deepEqual(input.files, [
    { name: 'input-1-view-top.png', what: 'the model seen from the top' },
    { name: 'input-1-view-front.png', what: 'the model seen from the front' },
    { name: 'input-1-view-right.png', what: 'the model seen from the right' },
    { name: 'input-1-view-perspective.png', what: 'the model seen from the front right above, in perspective' },
  ]);
  // The model itself is not staged: the AI could not read it.
  assert.deepEqual(fs.readdirSync(staging.folder).sort(), input.files.map((file) => file.name).sort());
  for (const file of input.files) {
    const decoded = decodePng(fs.readFileSync(path.join(staging.folder, file.name)));
    assert.equal(decoded.width, 900);
  }
});

test('the prompt gives the inventory under its own title and names the four views', withRhino, (t) => {
  const staging = stageModel(t, SHAPES);
  const prompt = buildPrompt({ reference: loadReference({ fs }), staging, description: '' });

  assert.ok(
    prompt.includes(
      'Input 1: "shapes.3dm", a Rhino model. Its inventory follows below as text. The numbers in it are measured from the model itself and are exact unless a line says otherwise. ' +
        'The files are pictures drawn from the model: from the top, the front and the right, and in perspective from the front right above.\n' +
        `  File: ${path.join(staging.folder, 'input-1-view-top.png')}\n`,
    ),
  );
  assert.ok(prompt.includes(`Inventory of input 1, the Rhino model "shapes.3dm":\n<model_inventory>\nModel file: shapes.3dm\nUnits: inches. Absolute tolerance: 0.01.\n`));
  assert.ok(prompt.includes('\n</model_inventory>\n</inputs>'));
});

test('a file that is not a model, behind the first bytes of one, is a wrong call', withRhino, (t) => {
  const file = writeSample(tempDir(t), 'broken.3dm');
  const tmpdir = tempDir(t);
  assert.throws(
    () => stageInputs(classifyInputs([file], { fs }), { fs, tmpdir, findProgram: () => null, runProgram: () => ({ ok: false, message: '' }), aiTool: 'claude', canReadPdf: true, rhino }),
    (error) => error.exitCode === EXIT.usage && error.message.startsWith(`${file} could not be read as a Rhino model: `),
  );
  assert.deepEqual(fs.readdirSync(tmpdir), []);
});

test('a dry run of a model shows it sent as text and four pictures', withRhino, async (t) => {
  const result = await runTool(t, [SHAPES, '-a', 'claude', '--dry-run']);
  assert.equal(result.code, 0, result.err);
  assert.equal(result.err, '');
  assert.match(result.out, /\n {5}Rhino model, [\d.]+ KB: sent as text, and as 4 pictures, input-1-view-top\.png to input-1-view-perspective\.png\n/);
  const [staging] = stagingFolders(result.tmpdir);
  assert.equal(fs.readdirSync(staging).length, 4);
});
