import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import zlib from 'node:zlib';

import { EXIT, ToolError } from '../src/errors.mjs';
import { LIMITS, SUPPORTED_EXTENSIONS, classifyInputs, describeStaging, formatBytes, stageInputs } from '../src/inputs.mjs';
import { countPdfPages } from '../src/prepare/pdf.mjs';
import { findProgram, runProgramSync } from '../src/spawn.mjs';
import { SAMPLES, makePdf, runTool, stagingFolders, tempDir, writeSample } from './helpers.mjs';

const NO_PROGRAM = () => null;
const PNG_START = SAMPLES['.png'].subarray(0, 8);

function failure(action, exitCode, pattern) {
  assert.throws(action, (error) => {
    assert.ok(error instanceof ToolError, `expected a ToolError, got ${error?.stack ?? error}`);
    assert.equal(error.exitCode, exitCode);
    assert.match(error.message, pattern);
    return true;
  });
}

const usageFailure = (action, pattern) => failure(action, EXIT.usage, pattern);

// Makes the files in a new folder and tells what each one is.
function classify(t, names) {
  const folder = tempDir(t);
  const files = names.map((name) => writeSample(folder, name));
  return { folder, files, inputs: classifyInputs(files, { fs }) };
}

// Stages inputs into a temp folder of the test. Without options no converter is found.
function stage(t, inputs, options = {}) {
  const tmpdir = tempDir(t);
  const staging = stageInputs(inputs, {
    fs,
    tmpdir,
    findProgram: NO_PROGRAM,
    runProgram: () => ({ ok: false, message: 'no program should have been started' }),
    aiTool: 'claude',
    canReadPdf: true,
    ...options,
  });
  return { tmpdir, staging };
}

// A converter that is "on PATH" and writes the given files when it is started.
function fakeConverter(names, writes, result = { ok: true, message: '' }) {
  const calls = [];
  return {
    calls,
    findProgram: (name) => (names.includes(name) ? `/usr/bin/${name}` : null),
    runProgram: (program, args, options) => {
      calls.push({ program, args, cwd: options.cwd });
      for (const name of writes(program, args)) fs.writeFileSync(path.join(options.cwd, name), PNG_START);
      return result;
    },
  };
}

// ---- what each file is --------------------------------------------------------

test('each extension, with the first bytes of its format, is told for what it is', (t) => {
  const names = ['a.png', 'b.jpg', 'c.jpeg', 'd.gif', 'e.webp', 'f.svg', 'g.pdf', 'h.3dm'];
  const { files, inputs } = classify(t, names);

  assert.deepEqual(
    inputs.map((input) => [input.number, input.name, input.extension, input.kind, input.label]),
    [
      [1, 'a.png', '.png', 'picture', 'PNG picture'],
      [2, 'b.jpg', '.jpg', 'picture', 'JPEG picture'],
      [3, 'c.jpeg', '.jpeg', 'picture', 'JPEG picture'],
      [4, 'd.gif', '.gif', 'picture', 'GIF picture'],
      [5, 'e.webp', '.webp', 'picture', 'WebP picture'],
      [6, 'f.svg', '.svg', 'svg', 'SVG drawing'],
      [7, 'g.pdf', '.pdf', 'pdf', 'PDF document'],
      [8, 'h.3dm', '.3dm', 'model3dm', 'Rhino model'],
    ],
  );
  inputs.forEach((input, index) => {
    assert.equal(input.path, files[index]);
    assert.equal(input.bytes, fs.statSync(files[index]).size);
  });
  assert.equal(inputs[6].pages, 1);
  assert.deepEqual(SUPPORTED_EXTENSIONS.slice(0, 8), ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.pdf', '.3dm']);
});

test('the extension is read without regard to case', (t) => {
  const { inputs } = classify(t, ['Plate.PNG', 'Plate.Jpg', 'PLATE.SVG', 'Plate.3DM']);
  assert.deepEqual(inputs.map((input) => input.extension), ['.png', '.jpg', '.svg', '.3dm']);
  assert.deepEqual(inputs.map((input) => input.name), ['Plate.PNG', 'Plate.Jpg', 'PLATE.SVG', 'Plate.3DM']);
});

test('an SVG may start with its tag, an XML line, a comment or a byte order mark', (t) => {
  const folder = tempDir(t);
  const starts = [
    '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
    '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg"></svg>',
    '<!-- a plate, top view -->\n<svg xmlns="http://www.w3.org/2000/svg"></svg>',
    '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n<svg></svg>',
    '\n\n   <svg xmlns="http://www.w3.org/2000/svg"></svg>',
    `${String.fromCharCode(0xfeff)}<svg xmlns="http://www.w3.org/2000/svg"></svg>`,
  ];
  const files = starts.map((text, index) => writeSample(folder, `plate-${index}.svg`, text));
  assert.deepEqual(classifyInputs(files, { fs }).map((input) => input.kind), starts.map(() => 'svg'));
});

test('a PDF header may sit a little way into the file', (t) => {
  const folder = tempDir(t);
  const file = writeSample(folder, 'plate.pdf', Buffer.concat([Buffer.from('\n\n  '), makePdf(1)]));
  assert.equal(classifyInputs([file], { fs })[0].kind, 'pdf');
});

test('a .png that is really a JPEG is a wrong call that names the file and what it is', (t) => {
  const folder = tempDir(t);
  const file = writeSample(folder, 'plate.png', SAMPLES['.jpg']);
  usageFailure(
    () => classifyInputs([file], { fs }),
    /plate\.png has the extension \.png, but it does not hold a PNG picture: it starts like a JPEG picture\.\nGive the file its true extension, or export it again\.$/,
  );
  assert.throws(() => classifyInputs([file], { fs }), (error) => error.message.startsWith(file));
});

test('every other mismatch of extension and content is caught too', (t) => {
  const folder = tempDir(t);
  const cases = [
    ['a.jpg', SAMPLES['.png'], /does not hold a JPEG picture: it starts like a PNG picture/],
    ['b.gif', SAMPLES['.webp'], /does not hold a GIF picture: it starts like a WebP picture/],
    ['c.webp', SAMPLES['.gif'], /does not hold a WebP picture: it starts like a GIF picture/],
    ['d.pdf', SAMPLES['.svg'], /does not hold a PDF document: it starts like an SVG drawing/],
    ['e.svg', SAMPLES['.pdf'], /does not hold an SVG drawing: it starts like a PDF document/],
    ['f.3dm', SAMPLES['.png'], /does not hold a Rhino model: it starts like a PNG picture/],
    ['g.png', SAMPLES['.3dm'], /does not hold a PNG picture: it starts like a Rhino model/],
    ['h.png', 'just some words', /does not hold a PNG picture\.\n/],
    ['i.svg', 'just some words', /does not hold an SVG drawing\.\n/],
    ['j.svg', '<html><body>a page</body></html>', /does not hold an SVG drawing\.\n/],
  ];
  for (const [name, content, pattern] of cases) {
    const file = writeSample(folder, name, content);
    usageFailure(() => classifyInputs([file], { fs }), pattern);
  }
});

test('an unsupported extension is a wrong call that lists what is supported', (t) => {
  const folder = tempDir(t);
  const supported = /\nSupported: \.png, \.jpg, \.jpeg, \.gif, \.webp, \.svg, \.pdf, \.3dm, \.obj, \.stl, \.step, \.stp and \.gcode\.$/;

  const bmp = writeSample(folder, 'plate.bmp', 'BM a bitmap');
  usageFailure(() => classifyInputs([bmp], { fs }), /plate\.bmp is a \.bmp file, which is not supported\./);
  usageFailure(() => classifyInputs([bmp], { fs }), supported);

  const text = writeSample(folder, 'plate.png.txt', SAMPLES['.png']);
  usageFailure(() => classifyInputs([text], { fs }), /is a \.txt file, which is not supported/);

  const bare = writeSample(folder, 'plate', SAMPLES['.png']);
  usageFailure(() => classifyInputs([bare], { fs }), /plate has no extension, which is not supported\./);
  usageFailure(() => classifyInputs([bare], { fs }), supported);
});

test('a missing file is a wrong call', (t) => {
  const folder = tempDir(t);
  const missing = path.join(folder, 'not-here.png');
  usageFailure(() => classifyInputs([missing], { fs }), /^The image was not found: .*not-here\.png$/);
  // Its folder is missing as well.
  usageFailure(() => classifyInputs([path.join(folder, 'no-folder', 'plate.png')], { fs }), /^The image was not found: /);
});

test('a folder is not a file to check: it stands for its files before the check', (t) => {
  // A run turns a folder into the files in it first (see expandImages.test.mjs), so the
  // check of the files never sees one. Given one all the same, it says what it is not.
  const folder = tempDir(t);
  usageFailure(() => classifyInputs([folder], { fs }), /^This is not a file: /);

  // Also when the folder is named like a picture.
  const named = path.join(folder, 'views.png');
  fs.mkdirSync(named);
  usageFailure(() => classifyInputs([named], { fs }), /^This is not a file: .*views\.png$/);
});

test('an empty file is a wrong call', (t) => {
  const file = writeSample(tempDir(t), 'plate.png', '');
  usageFailure(() => classifyInputs([file], { fs }), /^The file is empty: .*plate\.png$/);
});

test('the first wrong file stops the call, and the ones before it are not a problem', (t) => {
  const folder = tempDir(t);
  const good = writeSample(folder, 'plate.png');
  const bad = path.join(folder, 'missing.png');
  usageFailure(() => classifyInputs([good, bad, good], { fs }), /missing\.png/);
});

// ---- the limits ---------------------------------------------------------------

test('the limits are the ones the plan names', () => {
  assert.deepEqual(LIMITS, { files: 20, pictureBytes: 20 * 1024 * 1024, svgBytes: 256 * 1024, pdfPages: 20, modelBytes: 100 * 1024 * 1024 });
});

test('twenty files are taken, twenty one are a wrong call', (t) => {
  const folder = tempDir(t);
  const file = writeSample(folder, 'plate.png');

  assert.equal(classifyInputs(Array(20).fill(file), { fs }).length, 20);
  usageFailure(
    () => classifyInputs(Array(21).fill(file), { fs }),
    /^Too many files: 21 were given, and one run takes 20 at most\.$/,
  );
});

test('a picture or a PDF may be 20 MB and not a byte more', (t) => {
  const folder = tempDir(t);
  for (const name of ['plate.png', 'plate.jpg', 'plate.pdf']) {
    const file = writeSample(folder, name);

    fs.truncateSync(file, LIMITS.pictureBytes);
    assert.equal(classifyInputs([file], { fs })[0].bytes, LIMITS.pictureBytes);

    fs.truncateSync(file, LIMITS.pictureBytes + 1);
    usageFailure(() => classifyInputs([file], { fs }), /is 20 MB\. A picture or a PDF may be 20 MB at most\.$/);
  }
});

test('a far larger picture says its size', (t) => {
  const file = writeSample(tempDir(t), 'plate.png');
  fs.truncateSync(file, 31.5 * 1024 * 1024);
  usageFailure(() => classifyInputs([file], { fs }), /plate\.png is 31\.5 MB\. A picture or a PDF may be 20 MB at most\.$/);
});

test('SVG text may be 256 KB and not a byte more', (t) => {
  const folder = tempDir(t);
  const head = '<svg xmlns="http://www.w3.org/2000/svg"><!-- ';
  const tail = ' --></svg>';
  const fill = (size) => head + 'x'.repeat(size - head.length - tail.length) + tail;

  const fits = writeSample(folder, 'fits.svg', fill(LIMITS.svgBytes));
  assert.equal(classifyInputs([fits], { fs })[0].bytes, LIMITS.svgBytes);

  const over = writeSample(folder, 'over.svg', fill(LIMITS.svgBytes + 1));
  usageFailure(
    () => classifyInputs([over], { fs }),
    /over\.svg holds 256 KB of SVG text, and 256 KB is the most that is sent\.\nSimplify the drawing, or export it as PNG\.$/,
  );

  const large = writeSample(folder, 'large.svg', fill(400 * 1024));
  usageFailure(() => classifyInputs([large], { fs }), /large\.svg holds 400 KB of SVG text/);
});

test('a PDF may have 20 pages and not one more', (t) => {
  const folder = tempDir(t);
  const fits = writeSample(folder, 'fits.pdf', makePdf(20));
  assert.equal(classifyInputs([fits], { fs })[0].pages, 20);

  const over = writeSample(folder, 'over.pdf', makePdf(21));
  usageFailure(
    () => classifyInputs([over], { fs }),
    /over\.pdf has 21 pages, and 20 is the most\.\nSplit it, or export the pages that matter as PNG\.$/,
  );
});

test('the pages of a PDF are counted where they are written in the open', () => {
  assert.equal(countPdfPages(makePdf(1)), 1);
  assert.equal(countPdfPages(makePdf(7)), 7);
  // The node above the pages is not a page, with or without a space after "/Type".
  assert.equal(countPdfPages(Buffer.from('%PDF-1.4\n<</Type/Pages/Count 2>>\n<</Type/Page>>\n<< /Type /Page /Rotate 90 >>\n')), 2);
});

test('the pages of a PDF are counted inside compressed object streams', () => {
  const objects = '<< /Type /Pages /Count 3 >> << /Type /Page >> << /Type /Page >> << /Type /Page >>';
  const packed = zlib.deflateSync(Buffer.from(objects, 'latin1'));
  const pdf = Buffer.concat([
    Buffer.from(`%PDF-1.5\n1 0 obj\n<< /Type /ObjStm /N 4 /First 20 /Filter /FlateDecode /Length ${packed.length} >>\nstream\n`, 'latin1'),
    packed,
    Buffer.from('\nendstream\nendobj\n%%EOF\n', 'latin1'),
  ]);
  assert.equal(countPdfPages(pdf), 3);
});

test('a PDF that hides its pages gives no count, unless its start says one', (t) => {
  assert.equal(countPdfPages(Buffer.from('%PDF-1.7\n1 0 obj\n<< /Filter /Standard >>\nendobj\n%%EOF\n')), null);
  assert.equal(countPdfPages(Buffer.from('%PDF-1.7\n1 0 obj\n<< /Linearized 1 /L 1000 /N 12 /T 900 >>\nendobj\n')), 12);

  // A count that is not known does not stop the call.
  const file = writeSample(tempDir(t), 'sealed.pdf', '%PDF-1.7\n1 0 obj\n<< /Filter /Standard >>\nendobj\n%%EOF\n');
  assert.equal(classifyInputs([file], { fs })[0].pages, null);
});

// ---- staging ------------------------------------------------------------------

test('pictures and a readable PDF are copied into one new folder under plain names', (t) => {
  const names = ['bracket top (view 1).png', 'side & back.jpg', 'front.jpeg', 'detail.gif', 'photo.webp', 'sheet #2.pdf'];
  const { files, inputs } = classify(t, names);
  const { tmpdir, staging } = stage(t, inputs);

  assert.equal(path.dirname(staging.folder), tmpdir);
  assert.match(path.basename(staging.folder), /^list-modeling-/);
  assert.deepEqual(staging.notes, []);
  assert.deepEqual(
    staging.inputs.map((input) => input.files),
    [
      [{ name: 'input-1.png', what: 'the picture' }],
      [{ name: 'input-2.jpg', what: 'the picture' }],
      [{ name: 'input-3.jpeg', what: 'the picture' }],
      [{ name: 'input-4.gif', what: 'the picture' }],
      [{ name: 'input-5.webp', what: 'the picture' }],
      [{ name: 'input-6.pdf', what: 'the document' }],
    ],
  );
  assert.deepEqual(fs.readdirSync(staging.folder).sort(), ['input-1.png', 'input-2.jpg', 'input-3.jpeg', 'input-4.gif', 'input-5.webp', 'input-6.pdf']);

  // Each copy holds what its original holds, and the originals are still there.
  staging.inputs.forEach((input, index) => {
    const copy = fs.readFileSync(path.join(staging.folder, input.files[0].name));
    assert.deepEqual(copy, fs.readFileSync(files[index]));
    assert.equal(input.path, files[index]);
    assert.equal(input.text, undefined);
  });
});

test('an upper case extension is staged in lower case', (t) => {
  const { inputs } = classify(t, ['Plate.PNG']);
  const { staging } = stage(t, inputs);
  assert.deepEqual(fs.readdirSync(staging.folder), ['input-1.png']);
});

test('cleanup removes the staging folder and everything in it', (t) => {
  const { inputs } = classify(t, ['a.png', 'b.pdf']);
  const { tmpdir, staging } = stage(t, inputs);
  assert.equal(fs.existsSync(staging.folder), true);

  staging.cleanup();
  assert.equal(fs.existsSync(staging.folder), false);
  assert.deepEqual(fs.readdirSync(tmpdir), []);
  // A second call is no problem.
  staging.cleanup();
});

test('every run gets a staging folder of its own', (t) => {
  const { inputs } = classify(t, ['a.png']);
  const tmpdir = tempDir(t);
  const first = stage(t, inputs, { tmpdir }).staging;
  const second = stage(t, inputs, { tmpdir }).staging;
  assert.notEqual(first.folder, second.folder);
  assert.equal(stagingFolders(tmpdir).length, 2);
});

test('the text of an SVG is kept whole, without a byte order mark', (t) => {
  const folder = tempDir(t);
  const drawing = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80">',
    '  <!-- a plate of 120 by 80 with one hole -->',
    '  <rect x="0" y="0" width="120" height="80"/>',
    '  <circle cx="10" cy="10" r="3"/>',
    `  <text x="60" y="40">5 thick, ${'x'.repeat(200000)}</text>`,
    '</svg>',
    '',
  ].join('\r\n');
  const plain = writeSample(folder, 'plain.svg', drawing);
  const marked = writeSample(folder, 'marked.svg', String.fromCharCode(0xfeff) + drawing);

  const { staging } = stage(t, classifyInputs([plain, marked], { fs }));
  assert.equal(staging.inputs[0].text, drawing);
  assert.equal(staging.inputs[1].text, drawing);
});

test('without a converter an SVG goes as text only, with a note', (t) => {
  const { inputs } = classify(t, ['plate.svg']);
  const { staging } = stage(t, inputs);

  assert.equal(staging.inputs[0].text, SAMPLES['.svg'].toString());
  assert.deepEqual(staging.inputs[0].files, []);
  assert.equal(staging.inputs[0].converter, undefined);
  assert.deepEqual(staging.notes, [
    'No converter was found (magick), so plate.svg goes to the AI as text only, without a picture of it.',
  ]);
  assert.deepEqual(fs.readdirSync(staging.folder), []);
});

test('with a converter an SVG also goes as a picture, made from plain names inside the staging folder', (t) => {
  const { files, inputs } = classify(t, ['a.png', 'my plate (top) & more.svg']);
  const converter = fakeConverter(['magick'], () => ['input-2.png']);
  const { staging } = stage(t, inputs, converter);

  assert.deepEqual(staging.notes, []);
  assert.equal(staging.inputs[1].text, SAMPLES['.svg'].toString());
  assert.deepEqual(staging.inputs[1].files, [{ name: 'input-2.png', what: 'the drawing as a picture' }]);
  assert.equal(staging.inputs[1].converter, 'magick');

  assert.deepEqual(converter.calls, [
    {
      program: '/usr/bin/magick',
      args: ['-background', 'white', '-density', '144', 'svg:input-2.svg', '-flatten', '-resize', '1600x1600>', 'png:input-2.png'],
      cwd: staging.folder,
    },
  ]);
  // Nothing of the person's own path reaches the converter's command line.
  assert.ok(!converter.calls[0].args.join(' ').includes(path.dirname(files[1])));
  // The copy of the source is gone again: the AI gets the source as text.
  assert.deepEqual(fs.readdirSync(staging.folder).sort(), ['input-1.png', 'input-2.png']);
});

test('a converter that fails, or makes nothing, leaves the SVG as text with a note', (t) => {
  const { inputs } = classify(t, ['plate.svg']);

  const failing = fakeConverter(['magick'], () => [], { ok: false, message: 'no decode delegate for this image format' });
  const failed = stage(t, inputs, failing).staging;
  assert.deepEqual(failed.inputs[0].files, []);
  assert.equal(failed.inputs[0].text, SAMPLES['.svg'].toString());
  assert.deepEqual(failed.notes, [
    'plate.svg could not be turned into a picture (magick: no decode delegate for this image format), so it goes to the AI as text only.',
  ]);
  assert.deepEqual(fs.readdirSync(failed.folder), []);

  const silent = fakeConverter(['magick'], () => []);
  const empty = stage(t, inputs, silent).staging;
  assert.deepEqual(empty.inputs[0].files, []);
  assert.deepEqual(empty.notes, [
    'plate.svg could not be turned into a picture (magick: it made no picture), so it goes to the AI as text only.',
  ]);
});

test('a PDF for an AI tool that reads PDF is copied, and no converter is started', (t) => {
  const { inputs } = classify(t, ['sheet.pdf']);
  const converter = fakeConverter(['pdftoppm', 'magick'], () => ['never.png']);
  const { staging } = stage(t, inputs, { ...converter, canReadPdf: true });

  assert.deepEqual(staging.inputs[0].files, [{ name: 'input-1.pdf', what: 'the document' }]);
  assert.equal(staging.inputs[0].pages, 1);
  assert.deepEqual(converter.calls, []);
});

test('a PDF for an AI tool that reads none becomes one picture a page, with pdftoppm first', (t) => {
  const folder = tempDir(t);
  const file = writeSample(folder, 'two sheets.pdf', makePdf(2));
  const inputs = classifyInputs([writeSample(folder, 'a.png'), file], { fs });

  // pdftoppm pads its page numbers with zeros.
  const converter = fakeConverter(['pdftoppm', 'magick'], () => ['input-2-page-01.png', 'input-2-page-02.png']);
  const { staging } = stage(t, inputs, { ...converter, aiTool: 'codex', canReadPdf: false });

  assert.deepEqual(converter.calls, [
    {
      program: '/usr/bin/pdftoppm',
      args: ['-png', '-r', '110', '-f', '1', '-l', '21', 'input-2.pdf', 'input-2-page'],
      cwd: staging.folder,
    },
  ]);
  assert.deepEqual(staging.inputs[1].files, [
    { name: 'input-2-page-1.png', what: 'page 1 of the document as a picture' },
    { name: 'input-2-page-2.png', what: 'page 2 of the document as a picture' },
  ]);
  assert.equal(staging.inputs[1].pages, 2);
  assert.equal(staging.inputs[1].converter, 'pdftoppm');
  // The PDF itself is not left for an AI tool that cannot read it.
  assert.deepEqual(fs.readdirSync(staging.folder).sort(), ['input-1.png', 'input-2-page-1.png', 'input-2-page-2.png']);
});

test('magick is used when pdftoppm is not there, and its pages are numbered from 1 too', (t) => {
  const file = writeSample(tempDir(t), 'sheets.pdf', makePdf(3));
  const inputs = classifyInputs([file], { fs });

  // magick numbers from 0.
  const converter = fakeConverter(['magick'], () => ['input-1-page-0.png', 'input-1-page-1.png', 'input-1-page-2.png']);
  const { staging } = stage(t, inputs, { ...converter, aiTool: 'codex', canReadPdf: false });

  assert.deepEqual(converter.calls.map((call) => [call.program, call.args]), [
    [
      '/usr/bin/magick',
      ['-density', '110', 'pdf:input-1.pdf[0-20]', '-background', 'white', '-alpha', 'remove', '-alpha', 'off', 'png:input-1-page-%d.png'],
    ],
  ]);
  assert.deepEqual(staging.inputs[0].files.map((entry) => entry.name), ['input-1-page-1.png', 'input-1-page-2.png', 'input-1-page-3.png']);
  assert.equal(staging.inputs[0].converter, 'magick');
  assert.deepEqual(fs.readdirSync(staging.folder).sort(), ['input-1-page-1.png', 'input-1-page-2.png', 'input-1-page-3.png']);
});

test('when pdftoppm fails, magick is tried', (t) => {
  const { inputs } = classify(t, ['sheet.pdf']);
  const calls = [];
  const { staging } = stage(t, inputs, {
    aiTool: 'codex',
    canReadPdf: false,
    findProgram: (name) => `/usr/bin/${name}`,
    runProgram: (program, args, options) => {
      calls.push(path.basename(program));
      if (program.endsWith('pdftoppm')) return { ok: false, message: 'Syntax Error: broken' };
      fs.writeFileSync(path.join(options.cwd, 'input-1-page-0.png'), PNG_START);
      return { ok: true, message: '' };
    },
  });
  assert.deepEqual(calls, ['pdftoppm', 'magick']);
  assert.deepEqual(staging.inputs[0].files.map((entry) => entry.name), ['input-1-page-1.png']);
  assert.equal(staging.inputs[0].converter, 'magick');
});

test('a PDF for an AI tool that reads none, with no converter, is a wrong call that says what to do', (t) => {
  const { files, inputs } = classify(t, ['sheet.pdf']);
  const tmpdir = tempDir(t);
  usageFailure(
    () => stage(t, inputs, { tmpdir, aiTool: 'codex', canReadPdf: false }),
    /sheet\.pdf is a PDF\. The AI tool codex cannot read one, and no converter was found \(pdftoppm or magick\)\.\nExport the page as PNG and give that file\.$/,
  );
  assert.throws(() => stage(t, inputs, { tmpdir, aiTool: 'codex', canReadPdf: false }), (error) => error.message.startsWith(files[0]));
  // Nothing is left behind.
  assert.deepEqual(fs.readdirSync(tmpdir), []);
});

test('converters that all fail give a wrong call with the reason of each', (t) => {
  const { inputs } = classify(t, ['sheet.pdf']);
  const tmpdir = tempDir(t);
  const options = {
    tmpdir,
    aiTool: 'codex',
    canReadPdf: false,
    findProgram: (name) => `/usr/bin/${name}`,
    runProgram: (program) =>
      program.endsWith('pdftoppm')
        ? { ok: false, message: 'Syntax Error: broken' }
        : { ok: false, message: 'magick.exe: FailedToExecuteCommand `"gswin64c.exe" -q -dQUIET`' },
  };
  usageFailure(
    () => stage(t, inputs, options),
    /it could not be turned into pictures \(pdftoppm: Syntax Error: broken; magick: it needs Ghostscript to read a PDF, and Ghostscript was not found\)\.\nExport the page as PNG and give that file\.$/,
  );
  assert.deepEqual(fs.readdirSync(tmpdir), []);
});

test('a PDF whose pages are only known after converting is still held to 20 pages', (t) => {
  const file = writeSample(tempDir(t), 'sealed.pdf', '%PDF-1.7\n1 0 obj\n<< /Filter /Standard >>\nendobj\n%%EOF\n');
  const inputs = classifyInputs([file], { fs });
  const pages = (count) => Array.from({ length: count }, (_, index) => `input-1-page-${String(index + 1).padStart(2, '0')}.png`);

  const fits = stage(t, inputs, { ...fakeConverter(['pdftoppm'], () => pages(20)), aiTool: 'codex', canReadPdf: false }).staging;
  assert.equal(fits.inputs[0].files.length, 20);
  assert.equal(fits.inputs[0].files[19].name, 'input-1-page-20.png');
  assert.equal(fits.inputs[0].pages, 20);

  const tmpdir = tempDir(t);
  usageFailure(
    () => stage(t, inputs, { ...fakeConverter(['pdftoppm'], () => pages(21)), tmpdir, aiTool: 'codex', canReadPdf: false }),
    /sealed\.pdf has more than 20 pages, and 20 is the most\.\nSplit it, or export the pages that matter as PNG\.$/,
  );
  assert.deepEqual(fs.readdirSync(tmpdir), []);
});

test('the staged inputs are described for the dry run', (t) => {
  const folder = tempDir(t);
  const files = [writeSample(folder, 'top.png'), writeSample(folder, 'plate.svg'), writeSample(folder, 'sheets.pdf', makePdf(2)), writeSample(folder, 'more.pdf', makePdf(3))];
  const inputs = classifyInputs(files, { fs });

  const withPdf = stage(t, inputs, fakeConverter(['magick'], () => ['input-2.png'])).staging;
  assert.deepEqual(describeStaging(withPdf), [
    'Inputs:',
    `  1. ${files[0]}`,
    `     PNG picture, ${formatBytes(SAMPLES['.png'].length)}: sent as input-1.png`,
    `  2. ${files[1]}`,
    `     SVG drawing, ${formatBytes(SAMPLES['.svg'].length)}: sent as text, and as the picture input-2.png (made with magick)`,
    `  3. ${files[2]}`,
    `     PDF document, 2 pages, ${formatBytes(makePdf(2).length)}: sent as input-3.pdf`,
    `  4. ${files[3]}`,
    `     PDF document, 3 pages, ${formatBytes(makePdf(3).length)}: sent as input-4.pdf`,
    `Staging folder, kept for this dry run: ${withPdf.folder}`,
  ]);

  const pages = (program, args) => {
    const number = args[args.length - 2].match(/input-(\d)/)[1];
    return number === '3' ? ['input-3-page-1.png', 'input-3-page-2.png'] : ['input-4-page-1.png', 'input-4-page-2.png', 'input-4-page-3.png'];
  };
  const withoutPdf = stage(t, [inputs[1], inputs[2], inputs[3]], {
    aiTool: 'codex',
    canReadPdf: false,
    findProgram: (name) => (name === 'pdftoppm' ? '/usr/bin/pdftoppm' : null),
    runProgram: (program, args, options) => {
      for (const name of pages(program, args)) fs.writeFileSync(path.join(options.cwd, name), PNG_START);
      return { ok: true, message: '' };
    },
  }).staging;
  assert.deepEqual(describeStaging(withoutPdf).slice(1, 7), [
    `  2. ${files[1]}`,
    `     SVG drawing, ${formatBytes(SAMPLES['.svg'].length)}: sent as text`,
    `  3. ${files[2]}`,
    `     PDF document, 2 pages, ${formatBytes(makePdf(2).length)}: sent as 2 pictures, input-3-page-1.png to input-3-page-2.png (made with pdftoppm)`,
    `  4. ${files[3]}`,
    `     PDF document, 3 pages, ${formatBytes(makePdf(3).length)}: sent as 3 pictures, input-4-page-1.png to input-4-page-3.png (made with pdftoppm)`,
  ]);
});

test('sizes are written the way a person would say them', () => {
  assert.equal(formatBytes(0), '0 bytes');
  assert.equal(formatBytes(1023), '1023 bytes');
  assert.equal(formatBytes(1024), '1 KB');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(formatBytes(256 * 1024), '256 KB');
  assert.equal(formatBytes(1024 * 1024), '1 MB');
  assert.equal(formatBytes(20 * 1024 * 1024), '20 MB');
  assert.equal(formatBytes(2.25 * 1024 * 1024), '2.3 MB');
});

// ---- real converters ------------------------------------------------------------

const realMagick = findProgram('magick', { env: process.env, platform: process.platform });

test('a real SVG becomes a real PNG with the magick of this machine', { skip: realMagick ? false : 'magick is not on PATH' }, (t) => {
  const drawing = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80" fill="#336699"/></svg>';
  const file = writeSample(tempDir(t), 'plate & more.svg', drawing);
  const { staging } = stage(t, classifyInputs([file], { fs }), {
    findProgram: (name) => findProgram(name, { env: process.env, platform: process.platform }),
    runProgram: runProgramSync,
  });

  assert.deepEqual(staging.notes, []);
  assert.deepEqual(staging.inputs[0].files, [{ name: 'input-1.png', what: 'the drawing as a picture' }]);
  const picture = fs.readFileSync(path.join(staging.folder, 'input-1.png'));
  assert.deepEqual(picture.subarray(0, 8), PNG_START);
  assert.deepEqual(fs.readdirSync(staging.folder), ['input-1.png']);
});

// ---- inputs in a run ------------------------------------------------------------

test('a dry run stages the inputs, says how each is sent and keeps the folder', async (t) => {
  const result = await runTool(t, ['top.png', 'sheet.pdf', '-i', 'plate.svg', '-a', 'claude', '--dry-run'], {
    samples: ['top.png', 'sheet.pdf', 'plate.svg'],
  });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.err, 'Note: No converter was found (magick), so plate.svg goes to the AI as text only, without a picture of it.\n');

  const [staging] = stagingFolders(result.tmpdir);
  assert.ok(result.out.includes(`  1. ${path.join(result.cwd, 'top.png')}\n     PNG picture, `));
  assert.ok(result.out.includes(': sent as input-1.png\n'));
  assert.ok(result.out.includes('PDF document, 1 page, '));
  assert.ok(result.out.includes(': sent as input-2.pdf\n'));
  assert.ok(result.out.includes(`  3. ${path.join(result.cwd, 'plate.svg')}\n     SVG drawing, `));
  assert.ok(result.out.includes(': sent as text\n'));
  assert.ok(result.out.includes(`Staging folder, kept for this dry run: ${staging}\n`));
  assert.deepEqual(fs.readdirSync(staging).sort(), ['input-1.png', 'input-2.pdf']);
});

test('a run that is not a dry run removes its staging folder when it ends', async (t) => {
  const result = await runTool(t, ['top.png', '-a', 'claude'], { samples: ['top.png'] });
  assert.notEqual(result.code, 0);
  assert.deepEqual(fs.readdirSync(result.tmpdir), []);
});

test('a wrong input is exit 2 with nothing on standard output and nothing staged', async (t) => {
  const cases = [
    [['missing.png'], [], /^listModeling: The image was not found: .*missing\.png\n$/],
    [['plate.bmp'], [], /^listModeling: The image was not found/],
    [['notes.txt'], ['notes.txt'], /notes\.txt is a \.txt file, which is not supported\.\nSupported: /],
    [['top.png', 'really-a-gif.png'], ['top.png'], /really-a-gif\.png has the extension \.png, but it does not hold a PNG picture: it starts like a GIF picture/],
    // A folder stands for the files in it, and this one has none.
    [['.'], [], /^listModeling: The folder holds no files: \.\n$/],
  ];
  for (const [argv, samples, pattern] of cases) {
    const cwd = tempDir(t);
    for (const name of samples) writeSample(cwd, name, name.endsWith('.txt') ? 'some notes' : undefined);
    if (argv.includes('really-a-gif.png')) writeSample(cwd, 'really-a-gif.png', SAMPLES['.gif']);

    const result = await runTool(t, [...argv, '-a', 'claude', '--dry-run'], { cwd });
    assert.equal(result.code, 2, argv.join(' '));
    assert.equal(result.out, '');
    assert.match(result.err, pattern);
    assert.deepEqual(fs.readdirSync(result.tmpdir), []);
  }
});

test('too many files is exit 2', async (t) => {
  const argv = Array.from({ length: 21 }, () => 'top.png');
  const result = await runTool(t, [...argv, '-a', 'claude', '--dry-run'], { samples: ['top.png'] });
  assert.equal(result.code, 2);
  assert.equal(result.err, 'listModeling: Too many files: 21 were given, and one run takes 20 at most.\n');
});

test('a PDF goes as it is to claude, and needs a converter for an AI tool that reads none', async (t) => {
  const claude = await runTool(t, ['sheet.pdf', '-a', 'claude', '--dry-run'], { samples: ['sheet.pdf'] });
  assert.equal(claude.code, 0, claude.err);
  assert.ok(claude.out.includes(': sent as input-1.pdf\n'));

  const codex = await runTool(t, ['sheet.pdf', '-a', 'codex', '--dry-run'], { samples: ['sheet.pdf'] });
  assert.equal(codex.code, 2);
  assert.equal(codex.out, '');
  assert.match(codex.err, /sheet\.pdf is a PDF\. The AI tool codex cannot read one, and no converter was found \(pdftoppm or magick\)\./);
  assert.deepEqual(fs.readdirSync(codex.tmpdir), []);
});
