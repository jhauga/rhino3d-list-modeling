import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

import { EXIT } from '../src/errors.mjs';
import { SUPPORTED_EXTENSIONS, classifyInputs, stageInputs } from '../src/inputs.mjs';
import { digestGcode, digestStep } from '../src/prepare/digest.mjs';
import { buildPrompt, loadReference } from '../src/prompt.mjs';
import { SAMPLES, runTool, tempDir, writeSample } from './helpers.mjs';

const lines = (...text) => text.join('\n');

// A small STEP file: a plate of 120 by 80 by 5 with a round hole of radius 3.
const STEP = lines(
  'ISO-10303-21;',
  'HEADER;',
  "FILE_DESCRIPTION(('a plate'),'2;1');",
  "FILE_NAME('plate.step','2026-01-01T00:00:00',('Jane Doe'),('Acme Corp'),'','','');",
  "FILE_SCHEMA(('AUTOMOTIVE_DESIGN'));",
  'ENDSEC;',
  'DATA;',
  '/* the product and its units */',
  "#1=PRODUCT('plate-1','Plate with a hole','',(#2));",
  '#5=(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.));',
  '#6=(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.));',
  "#10=CARTESIAN_POINT('',(0.,0.,0.));",
  "#11=CARTESIAN_POINT('',(120.,0.,0.));",
  "#12=CARTESIAN_POINT('',(120.,80.,5.));",
  "#13=CARTESIAN_POINT('corner',(0.,80.,5.E0));",
  "#14=CARTESIAN_POINT('',(60.,40.,-1.5E-1));",
  "#15=CARTESIAN_POINT('',(0.25,0.75));",
  "#20=AXIS2_PLACEMENT_3D('',#14,#30,#31);",
  "#21=CYLINDRICAL_SURFACE('',#20,3.);",
  "#22=CIRCLE('',#20,3.);",
  "#23=CIRCLE('',#20,3.0);",
  "#24=CIRCLE('',#20,12.5);",
  'ENDSEC;',
  'END-ISO-10303-21;',
  '',
);

test('a STEP file is digested to its product, its units, the box of its points and its radii', () => {
  assert.equal(
    digestStep(STEP, 'plate.step'),
    lines(
      'STEP file: plate.step',
      'Product: Plate with a hole',
      'Units: millimeters.',
      'Points: 5',
      'Box around all points: x 0 to 120, y 0 to 80, z -0.15 to 5  (size 120 x 80 x 5.15)',
      '  The box holds every point the file names: corners, centers and the control points of curved faces. The object is that large or a little smaller.',
      'Cylinder faces, by radius: 3 (once)',
      'Circles, by radius: 3 (2 times), 12.5 (once)',
      '  A round hole or a round post shows as one cylinder face or two, and as two circles or more.',
      '',
    ),
  );
});

test('the units of a STEP file are read from the record that defines its length unit', () => {
  const withUnit = (record) => digestStep(STEP.replace('#5=(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.));', record), 'a.step');
  assert.ok(withUnit("#5=(CONVERSION_BASED_UNIT('INCH',#7)LENGTH_UNIT()NAMED_UNIT(#8));").includes('\nUnits: inches.\n'));
  assert.ok(withUnit("#5=(CONVERSION_BASED_UNIT('FOOT',#7)LENGTH_UNIT()NAMED_UNIT(#8));").includes('\nUnits: feet.\n'));
  assert.ok(withUnit('#5=(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT($,.METRE.));').includes('\nUnits: meters.\n'));
  assert.ok(withUnit('#5=(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.CENTI.,.METRE.));').includes('\nUnits: centimeters.\n'));
  assert.ok(withUnit('').includes('\nUnits: the file does not say in a way that could be read.\n'));
});

test('a STEP file with an empty product name is named by its id, and one without points says so', () => {
  const named = digestStep("ISO-10303-21;\nDATA;\n#1=PRODUCT('bracket-7','','',(#2));\nENDSEC;\n", 'bracket.stp');
  assert.equal(
    named,
    lines('STEP file: bracket.stp', 'Product: bracket-7', 'Units: the file does not say in a way that could be read.', 'Points: none could be read, so the size is not known.', ''),
  );
  assert.ok(!digestStep('ISO-10303-21;\nDATA;\nENDSEC;\n', 'empty.step').includes('Product:'));
});

test('what stands in a comment of a STEP file is not counted', () => {
  const text = "ISO-10303-21;\nDATA;\n/* #1=CARTESIAN_POINT('',(900.,900.,900.)); */\n#2=CARTESIAN_POINT('',(1.,2.,3.));\nENDSEC;\n";
  assert.ok(digestStep(text, 'a.step').includes('Points: 1\nBox around all points: x 1 to 1, y 2 to 2, z 3 to 3  (size 0 x 0 x 0)\n'));
});

// A small print: a square of 20 laid at two heights, with a move to the start and back.
const GCODE = lines(
  '; made by a slicer',
  'G21 ; millimeters',
  'G90',
  'M82',
  'M104 S200',
  'G28',
  'G92 E0',
  'G1 Z0.2 F3000',
  'G0 X10 Y10',
  'G1 X30 Y10 E1.0 F1500',
  'G1 X30 Y30 E2.0',
  'G1 X10 Y30 E3.0',
  'G1 X10 Y10 E4.0',
  'G1 E3.5 ; pull back',
  'G1 Z0.4',
  'G1 E4.0',
  'G1 X30 Y10 E5.0',
  'g1 x30 y30 e6.0',
  'G1 X10 Y30 E7.0 (a note in brackets)',
  'G1 X10 Y10 E8.0',
  'G0 X0 Y200 Z50',
  'M84',
  '',
);

test('a G-code file is digested to its units, the box of what it lays, and its layers', () => {
  assert.equal(
    digestGcode(GCODE, 'square.gcode'),
    lines(
      'G-code file: square.gcode',
      'Units: millimeters.',
      'Moves that lay material: 8',
      'Box around those moves: x 10 to 30, y 10 to 30, z 0.2 to 0.4  (size 20 x 20 x 0.2)',
      '  That is where the nozzle went while it laid material: the outer size of the print as it stands on the bed, with a skirt or brim if one was printed.',
      'Layers: 2, the first at z 0.2, most of them 0.2 apart',
      '',
    ),
  );
});

test('material that is fed as steps, and moves that are steps, are followed too', () => {
  const stepsOfFeed = lines('G21', 'G90', 'M83', 'G1 Z0.3', 'G0 X5 Y5', 'G1 X25 Y5 E0.8', 'G1 X25 Y25 E0.8', 'G1 E-0.5', 'G0 X100 Y100');
  assert.ok(digestGcode(stepsOfFeed, 'a.gcode').includes('Moves that lay material: 2\nBox around those moves: x 5 to 25, y 5 to 25, z 0.3 to 0.3  (size 20 x 20 x 0)\n'));
  assert.ok(digestGcode(stepsOfFeed, 'a.gcode').includes('Layers: 1, the first at z 0.3\n'));

  const stepsOfPlace = lines('G20', 'G91', 'M83', 'G1 X1 Y1', 'G1 X2 E0.1', 'G1 Y2 E0.1');
  const digest = digestGcode(stepsOfPlace, 'a.gcode');
  assert.ok(digest.includes('Units: inches.\n'));
  assert.ok(digest.includes('Box around those moves: x 1 to 3, y 1 to 3, z 0 to 0  (size 2 x 2 x 0)\n'));
});

test('a G-code file that lays no material gives the box of its working moves', () => {
  const milling = lines('G21 G90', 'G0 X0 Y0 Z5', 'G1 Z-1 F100', 'G1 X40', 'G1 Y20', 'G0 Z5', 'G0 X500 Y500');
  assert.equal(
    digestGcode(milling, 'pocket.gcode'),
    lines(
      'G-code file: pocket.gcode',
      'Units: millimeters.',
      'Working moves (no material is laid in this file): 3',
      'Box around those moves: x 0 to 40, y 0 to 20, z -1 to 5  (size 40 x 20 x 6)',
      '  That is where the tool went at working speed, which is the path of its tip and not the outline of the part.',
      '',
    ),
  );
});

test('a G-code file without a move says that its size is not known', () => {
  assert.equal(
    digestGcode('; nothing but settings\nM104 S200\nG28\n', 'empty.gcode'),
    lines('G-code file: empty.gcode', 'Units: not set in the file; millimeters is the usual.', 'Moves: none could be read, so the size is not known.', ''),
  );
});

// ---- as inputs ----------------------------------------------------------------------------

test('a .step, a .stp and a .gcode are told for what they are', (t) => {
  const folder = tempDir(t);
  const files = [writeSample(folder, 'plate.step', STEP), writeSample(folder, 'plate.STP', `\n  ${STEP}`), writeSample(folder, 'square.gcode', GCODE)];
  assert.deepEqual(
    classifyInputs(files, { fs }).map((input) => [input.kind, input.label, input.extension]),
    [['digest', 'STEP file', '.step'], ['digest', 'STEP file', '.stp'], ['digest', 'G-code file', '.gcode']],
  );
});

test('a file that is not what its extension says is a wrong call', (t) => {
  const folder = tempDir(t);
  const usage = (file, pattern) => assert.throws(() => classifyInputs([file], { fs }), (error) => error.exitCode === EXIT.usage && pattern.test(error.message));
  usage(writeSample(folder, 'notes.step', 'just some words'), /does not hold a STEP file\.\n/);
  usage(writeSample(folder, 'picture.gcode', SAMPLES['.png']), /does not hold a G-code file: it starts like a PNG picture\.\n/);
  usage(writeSample(folder, 'plate.png', STEP), /does not hold a PNG picture: it starts like a STEP file\.\n/);
});

test('every supported extension is in the list a wrong extension is answered with', async (t) => {
  assert.deepEqual(SUPPORTED_EXTENSIONS, ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.pdf', '.3dm', '.obj', '.stl', '.step', '.stp', '.gcode']);
  const folder = tempDir(t);
  writeSample(folder, 'plate.dxf', '0\nSECTION\n');
  const unsupported = await runTool(t, ['plate.dxf', '-a', 'claude', '--dry-run'], { cwd: folder });
  assert.equal(unsupported.code, 2);
  assert.equal(unsupported.out, '');
  assert.match(
    unsupported.err,
    /plate\.dxf is a \.dxf file, which is not supported\.\nSupported: \.png, \.jpg, \.jpeg, \.gif, \.webp, \.svg, \.pdf, \.3dm, \.obj, \.stl, \.step, \.stp and \.gcode\.\n$/,
  );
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

test('a STEP or G-code file is staged as its digest alone: text, and no file', (t) => {
  const folder = tempDir(t);
  const step = stage(t, writeSample(folder, 'plate.step', STEP));
  assert.equal(step.inputs[0].text, digestStep(STEP, 'plate.step'));
  assert.deepEqual(step.inputs[0].files, []);
  assert.deepEqual(fs.readdirSync(step.folder), []);
  assert.deepEqual(step.notes, []);

  const gcode = stage(t, writeSample(folder, 'square.gcode', String.fromCharCode(0xfeff) + GCODE));
  assert.equal(gcode.inputs[0].text, digestGcode(GCODE, 'square.gcode'));
});

test('the prompt gives a digest under its own title and says there is no picture of it', (t) => {
  const staging = stage(t, writeSample(tempDir(t), 'plate.step', STEP));
  const prompt = buildPrompt({ reference: loadReference({ fs }), staging, description: 'A plate with one hole.' });
  const own = prompt.slice(prompt.indexOf('<inputs>'));

  assert.ok(
    own.includes(
      'Input 1: "plate.step", a STEP file. It is given as text only: a digest of the numbers in it follows below. ' +
        'There is no picture of it, so the shape has to come from the other inputs and from the description.\n',
    ),
  );
  assert.ok(own.includes('Digest of input 1, the STEP file "plate.step":\n<file_digest>\nSTEP file: plate.step\nProduct: Plate with a hole\n'));
  assert.ok(own.includes('\n</file_digest>\n</inputs>'));
  assert.ok(!own.includes('file reading tool'));
  assert.ok(!own.includes('  File: '));
});

test('a dry run of a digest shows it sent as text', async (t) => {
  const folder = tempDir(t);
  writeSample(folder, 'square.gcode', GCODE);
  const result = await runTool(t, ['square.gcode', '-a', 'claude', '--dry-run'], { cwd: folder });
  assert.equal(result.code, 0, result.err);
  assert.match(result.out, /\n {5}G-code file, \d+ bytes: sent as text\n/);
  assert.ok(result.out.includes('Digest of input 1, the G-code file "square.gcode":\n<file_digest>\nG-code file: square.gcode\n'));
});
