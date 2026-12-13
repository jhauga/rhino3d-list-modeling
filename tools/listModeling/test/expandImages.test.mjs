// An image written as a pattern (img/*.png) or as a folder (img/): which files it stands
// for, on the command line and in the image line of a prompt.md.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { helpText } from '../src/cli.mjs';
import { ToolError } from '../src/errors.mjs';
import { expandImages, looksLikePatternOrFolder } from '../src/expandImages.mjs';
import { classifyInputs } from '../src/inputs.mjs';
import { runTool, tempDir, writeSample } from './helpers.mjs';

const SUPPORTED = 'Supported: .png, .jpg, .jpeg, .gif, .webp, .svg, .pdf, .3dm, .obj, .stl, .step, .stp and .gcode.';
const TAKES = 'A pattern takes * and ? in the file name only, for example img/*.png.';

/**
 * A work folder with the folder `img` of the test table in it: two pictures, a PDF, a
 * text file, and what a pattern or a folder never gives: a name that starts with a dot,
 * a file the system keeps there, and a folder with a picture in it.
 */
function workFolder(t, { notes = true } = {}) {
  const work = tempDir(t);
  writeSample(work, 'img/b-side.png');
  writeSample(work, 'img/a-top.PNG');
  writeSample(work, 'img/plan.pdf');
  if (notes) writeSample(work, 'img/notes.txt', 'some notes');
  writeSample(work, 'img/.hidden.png');
  writeSample(work, 'img/Thumbs.db', 'what the system keeps here');
  writeSample(work, 'img/desktop.ini', '[.ShellClassInfo]');
  writeSample(work, 'img/old/c.png');
  return work;
}

const machine = { fs, homedir: os.homedir(), platform: process.platform };
const expand = (work, ...written) => expandImages(written.map((value) => ({ written: value, base: work })), machine);
const names = (result) => result.files.map((file) => path.basename(file));
const inImg = (work, ...files) => files.map((name) => path.join(work, 'img', name));

function wrongCall(action, message) {
  assert.throws(action, (error) => {
    assert.ok(error instanceof ToolError, String(error));
    assert.equal(error.exitCode, 2);
    assert.equal(error.message, message);
    return true;
  });
}

// ---- what a pattern gives ---------------------------------------------------------------

test('a pattern gives the files whose names fit, in the order of their names without regard to case', (t) => {
  const work = workFolder(t);

  const pictures = expand(work, 'img/*.png');
  assert.deepEqual(pictures.files, inImg(work, 'a-top.PNG', 'b-side.png'));
  assert.deepEqual(pictures.notes, []);
  assert.deepEqual(pictures.counts, ['img/*.png gave 2 files']);

  assert.deepEqual(expand(work, 'img/*.pdf').files, inImg(work, 'plan.pdf'));
  assert.deepEqual(expand(work, 'img/*.pdf').counts, ['img/*.pdf gave 1 file']);
  assert.deepEqual(names(expand(work, 'img/?-*.png')), ['a-top.PNG', 'b-side.png']);
  assert.deepEqual(names(expand(work, 'img/*.PNG')), ['a-top.PNG', 'b-side.png']);
  assert.deepEqual(names(expand(work, 'img/B*')), ['b-side.png']);
  assert.deepEqual(names(expand(work, 'img/pl?n.pdf')), ['plan.pdf']);
  assert.deepEqual(names(expand(work, 'img/*o*')), ['a-top.PNG', 'notes.txt']);
});

test('? stands for exactly one character and * also for none', (t) => {
  const work = tempDir(t);
  for (const name of ['plate.png', 'plate-1.png', 'plate-12.png', 'plate-a.png']) writeSample(work, name);

  assert.deepEqual(names(expand(work, 'plate-?.png')), ['plate-1.png', 'plate-a.png']);
  assert.deepEqual(names(expand(work, 'plate*.png')), ['plate-1.png', 'plate-12.png', 'plate-a.png', 'plate.png']);
  assert.deepEqual(names(expand(work, 'plate-??.png')), ['plate-12.png']);
  assert.deepEqual(names(expand(work, '*')), ['plate-1.png', 'plate-12.png', 'plate-a.png', 'plate.png']);
});

test('every character but * and ? stands for itself, brackets and dots too', (t) => {
  const work = tempDir(t);
  for (const name of ['plate [1].png', 'plate 1.png', 'plate (a+b).png', 'plateXpng', 'plate.png']) writeSample(work, name, 'not looked at here');

  assert.deepEqual(names(expand(work, 'plate [1]*')), ['plate [1].png']);
  assert.deepEqual(names(expand(work, 'plate (a+b).*')), ['plate (a+b).png']);
  assert.deepEqual(names(expand(work, 'plate.*')), ['plate.png']);
  assert.deepEqual(names(expand(work, 'plate?png')), ['plate.png', 'plateXpng']);
});

test('a pattern or a folder never gives a dot name, a file of the system, or what is inside a folder', (t) => {
  const work = workFolder(t, { notes: false });

  for (const written of ['img/*', 'img/', 'img', path.join(work, 'img')]) {
    assert.deepEqual(names(expand(work, written)), ['a-top.PNG', 'b-side.png', 'plan.pdf'], written);
  }
  // Not even when the pattern spells such a name out. The file by its own path is taken.
  wrongCall(() => expand(work, 'img/.hidden*'), 'No file matches: img/.hidden*');
  wrongCall(() => expand(work, 'img/Thumbs.*'), 'No file matches: img/Thumbs.*');
  assert.deepEqual(names(expand(work, 'img/.hidden.png')), ['.hidden.png']);
});

test('a pattern that fits nothing, or looks in a folder that is not there, is a wrong call', (t) => {
  const work = workFolder(t);

  wrongCall(() => expand(work, 'img/*.jpg'), 'No file matches: img/*.jpg');
  wrongCall(() => expand(work, 'nothing/*.png'), 'No file matches: nothing/*.png');
  // A folder that fits the pattern is no file.
  wrongCall(() => expand(work, 'img/ol?'), 'No file matches: img/ol?');
});

test('a wildcard in a folder name, and **, are wrong calls that say what is supported', (t) => {
  const work = workFolder(t);

  wrongCall(() => expand(work, '*/a-top.PNG'), `A wildcard in a folder name is not supported: */a-top.PNG\n${TAKES}`);
  wrongCall(() => expand(work, 'im?/*.png'), `A wildcard in a folder name is not supported: im?/*.png\n${TAKES}`);
  wrongCall(() => expand(work, 'img/**'), `** is not supported in an image path: img/**\n${TAKES}`);
  wrongCall(() => expand(work, '**/*.png'), `** is not supported in an image path: **/*.png\n${TAKES}`);
});

// ---- a folder ------------------------------------------------------------------------------

test('a folder is every file in it, with a note, whether or not a slash ends it', (t) => {
  const work = workFolder(t, { notes: false });
  const all = inImg(work, 'a-top.PNG', 'b-side.png', 'plan.pdf');

  for (const written of ['img/', 'img', 'img//', './img']) {
    const result = expand(work, written);
    assert.deepEqual(result.files, all, written);
    assert.equal(result.notes.length, 1, written);
  }
  assert.deepEqual(expand(work, 'img/').notes, ['img is a folder, so every file in it is used, as img/* would.']);
  assert.deepEqual(expand(work, 'img').notes, ['img is a folder, so every file in it is used, as img/* would.']);
  assert.deepEqual(expand(work, 'img').counts, ['img gave 3 files']);
  // On Windows a backslash ends a folder as well, and the note is written with it.
  if (process.platform === 'win32') {
    assert.deepEqual(expand(work, 'img\\').files, all);
    assert.deepEqual(expand(work, 'img\\').notes, ['img is a folder, so every file in it is used, as img\\* would.']);
    assert.deepEqual(names(expand(work, 'img\\*.png')), ['a-top.PNG', 'b-side.png']);
  }

  // The full path of the folder, from any folder.
  const full = path.join(work, 'img');
  const elsewhere = expandImages([{ written: full, base: tempDir(t) }], machine);
  assert.deepEqual(elsewhere.files, all);
  const star = process.platform === 'win32' ? `${full}\\*` : `${full}/*`;
  assert.deepEqual(elsewhere.notes, [`${full} is a folder, so every file in it is used, as ${star} would.`]);
});

test('a folder and the pattern that takes all of it give the same files', (t) => {
  const work = workFolder(t, { notes: false });
  assert.deepEqual(expand(work, 'img/').files, expand(work, 'img/*').files);
  assert.deepEqual(expand(work, 'img').files, expand(work, 'img/*').files);
});

test('a slash at the end of a name that is no folder is a wrong call', (t) => {
  const work = workFolder(t);

  wrongCall(() => expand(work, 'nothing/'), `The folder was not found: ${path.join(work, 'nothing')}`);
  // A file with a slash after it is no folder either.
  wrongCall(() => expand(work, 'img/plan.pdf/'), `The folder was not found: ${path.join(work, 'img', 'plan.pdf')}`);
});

test('a folder with no file to give is a wrong call', (t) => {
  const work = tempDir(t);
  fs.mkdirSync(path.join(work, 'empty'));
  wrongCall(() => expand(work, 'empty/'), 'The folder holds no files: empty');

  // Only what is never given: that is no file either.
  writeSample(work, 'kept/.hidden.png');
  writeSample(work, 'kept/Thumbs.db', 'x');
  writeSample(work, 'kept/more/c.png');
  wrongCall(() => expand(work, 'kept'), 'The folder holds no files: kept');
});

// ---- a file, and a file reached twice --------------------------------------------------------

test('a value that names a file is that file, also one that is not there', (t) => {
  const work = workFolder(t);

  const one = expand(work, 'img/a-top.PNG');
  assert.deepEqual(one, { files: inImg(work, 'a-top.PNG'), origins: [undefined], counts: [], notes: [] });

  // A path to nothing is passed on: the check of the files says that it was not found.
  const missing = expand(work, 'img/front.png');
  assert.deepEqual(missing.files, inImg(work, 'front.png'));
  wrongCall(() => classifyInputs(missing.files, { fs, origins: missing.origins }), `The image was not found: ${path.join(work, 'img', 'front.png')}`);
});

test('a file whose own name holds a wildcard wins over the pattern', () => {
  // Some systems allow * and ? in a file name and Windows does not, so the folder of this
  // test exists in memory only: /work holds the three files below.
  const inWork = ['plate*.png', 'plate-1.png', 'what?.png'];
  const memory = {
    statSync(file) {
      if (file === '/work') return { isDirectory: () => true, isFile: () => false };
      if (inWork.some((name) => file === `/work/${name}`)) return { isDirectory: () => false, isFile: () => true };
      throw Object.assign(new Error('not found'), { code: 'ENOENT' });
    },
    readdirSync: () => inWork.map((name) => ({ name, isFile: () => true, isSymbolicLink: () => false })),
  };
  const onLinux = (written) => expandImages([{ written, base: '/work' }], { fs: memory, homedir: '/home/demo-user', platform: 'linux' });

  assert.deepEqual(onLinux('plate*.png'), { files: ['/work/plate*.png'], origins: [undefined], counts: [], notes: [] });
  assert.deepEqual(onLinux('what?.png').files, ['/work/what?.png']);
  // A pattern that is no file's own name is a pattern as everywhere.
  assert.deepEqual(onLinux('plate-?.png').files, ['/work/plate-1.png']);
  assert.deepEqual(onLinux('*.png').files, ['/work/plate*.png', '/work/plate-1.png', '/work/what?.png']);
});

test('a file reached by its path and by a pattern is used once, at its first place, with a note', (t) => {
  const work = workFolder(t);
  const top = path.join(work, 'img', 'a-top.PNG');

  const pathFirst = expand(work, 'img/b-side.png', 'img/*.png');
  assert.deepEqual(names(pathFirst), ['b-side.png', 'a-top.PNG']);
  assert.deepEqual(pathFirst.notes, [`A file is reached more than once and is used once: ${path.join(work, 'img', 'b-side.png')}`]);

  const patternFirst = expand(work, 'img/*.png', 'img/a-top.PNG');
  assert.deepEqual(names(patternFirst), ['a-top.PNG', 'b-side.png']);
  assert.deepEqual(patternFirst.notes, [`A file is reached more than once and is used once: ${top}`]);

  // Two patterns that overlap: one note for each file, however often it is reached.
  const overlap = expand(work, 'img/a*', 'img/*.png', 'img/*top*');
  assert.deepEqual(names(overlap), ['a-top.PNG', 'b-side.png']);
  assert.deepEqual(overlap.notes, [`A file is reached more than once and is used once: ${top}`]);
});

test('two plain paths to one file stay two inputs, as before', (t) => {
  const work = workFolder(t);
  const twice = expand(work, 'img/plan.pdf', 'img/plan.pdf');
  assert.deepEqual(names(twice), ['plan.pdf', 'plan.pdf']);
  assert.deepEqual(twice.notes, []);
});

// ---- every file must be of a supported kind ----------------------------------------------------

test('a file that a pattern gives is checked like any file, and the message names the pattern', (t) => {
  const work = workFolder(t);
  const notes = path.join(work, 'img', 'notes.txt');

  const all = expand(work, 'img/*');
  assert.deepEqual(names(all), ['a-top.PNG', 'b-side.png', 'notes.txt', 'plan.pdf']);
  wrongCall(
    () => classifyInputs(all.files, { fs, origins: all.origins, counts: all.counts }),
    `${notes} is a .txt file, which is not supported.\n${SUPPORTED}\n` +
      'It comes from the pattern img/*. To leave it out, narrow the pattern to the files you mean, for example img/*.png.',
  );

  const folder = expand(work, 'img/');
  wrongCall(
    () => classifyInputs(folder.files, { fs, origins: folder.origins, counts: folder.counts }),
    `${notes} is a .txt file, which is not supported.\n${SUPPORTED}\n` +
      'It is in the folder img, which stands for every file in it. To leave it out, name the files you mean with a pattern, for example img/*.png.',
  );
});

test('a file named by its own path keeps the message it always had', (t) => {
  const work = workFolder(t);
  const one = expand(work, 'img/notes.txt');
  wrongCall(
    () => classifyInputs(one.files, { fs, origins: one.origins }),
    `${path.join(work, 'img', 'notes.txt')} is a .txt file, which is not supported.\n${SUPPORTED}`,
  );
});

test('the first bytes of a file from a pattern are looked at too', (t) => {
  const work = tempDir(t);
  writeSample(work, 'img/a.png');
  writeSample(work, 'img/b.png', 'GIF89a the rest of a picture');

  const result = expand(work, 'img/*.png');
  assert.throws(
    () => classifyInputs(result.files, { fs, origins: result.origins }),
    (error) =>
      error.exitCode === 2 &&
      /b\.png has the extension \.png, but it does not hold a PNG picture: it starts like a GIF picture\.\nGive the file its true extension, or export it again\.\nIt comes from the pattern img\/\*\.png\. /.test(error.message),
  );
});

test('the limit of 20 files counts what the patterns give, and the message says how many each gave', (t) => {
  const work = tempDir(t);
  for (let index = 1; index <= 21; index += 1) writeSample(work, `views/view-${String(index).padStart(2, '0')}.png`);
  writeSample(work, 'top.png');

  const result = expand(work, 'views/*.png');
  assert.equal(result.files.length, 21);
  wrongCall(
    () => classifyInputs(result.files, { fs, origins: result.origins, counts: result.counts }),
    'Too many files: 21 were given, and one run takes 20 at most.\nviews/*.png gave 21 files.',
  );

  const mixed = expand(work, 'top.png', 'views/view-0?.png', 'views/');
  wrongCall(
    () => classifyInputs(mixed.files, { fs, origins: mixed.origins, counts: mixed.counts }),
    'Too many files: 22 were given, and one run takes 20 at most.\nviews/view-0?.png gave 9 files; views gave 21 files.',
  );

  // Twenty is fine.
  fs.rmSync(path.join(work, 'views', 'view-21.png'));
  assert.equal(classifyInputs(expand(work, 'views/*').files, { fs }).length, 20);
});

test('an empty image path is a wrong call', (t) => {
  const work = tempDir(t);
  wrongCall(() => expand(work, '  '), 'An image path is empty.');
});

test('a value shows as a pattern or a folder by a wildcard in it or a slash at its end', () => {
  for (const written of ['img/*', 'img/*.png', 'plate-?.jpg', 'img/', 'img\\', '*']) assert.equal(looksLikePatternOrFolder(written), true, written);
  for (const written of ['img/top.png', 'top.png', 'img', 'plate [1].png']) assert.equal(looksLikePatternOrFolder(written), false, written);
});

// ---- the command line and the prompt.md --------------------------------------------------------

// The files a dry run lists, as their names. They follow the line "Inputs:", below the prompt.
const listed = (out) =>
  [...out.slice(out.lastIndexOf('\nInputs:\n')).matchAll(/^ {2}\d+\. (.+)$/gm)].map((match) => path.basename(match[1]));

/**
 * Runs one image value twice through a dry run: once on the command line, with the work
 * folder as the current folder, and once as the image line of a prompt.md in the work
 * folder, called from another folder.
 */
async function bothWays(t, work, written) {
  const line = await runTool(t, ['-i', written, '-a', 'claude', '--dry-run'], { cwd: work });

  fs.writeFileSync(path.join(work, 'prompt.md'), `# Sample\n\n- ai-tool: claude\n- image: "${written}"\n`);
  const config = await runTool(t, ['--config', work, '--dry-run'], { cwd: tempDir(t) });
  return [line, config];
}

test('a pattern lists the same files on the command line and in a prompt.md', async (t) => {
  const work = workFolder(t);
  const cases = [
    ['img/*.png', ['a-top.PNG', 'b-side.png']],
    ['img/*.pdf', ['plan.pdf']],
    ['img/?-*.png', ['a-top.PNG', 'b-side.png']],
  ];
  for (const [written, expected] of cases) {
    for (const result of await bothWays(t, work, written)) {
      assert.equal(result.code, 0, `${written}: ${result.err}`);
      assert.deepEqual(listed(result.out), expected, written);
      assert.doesNotMatch(result.err, /is a folder/);
    }
  }
});

test('a folder lists every file in it both ways, after the note', async (t) => {
  const work = workFolder(t, { notes: false });
  const full = path.join(work, 'img');

  for (const written of ['img/', 'img', full]) {
    for (const result of await bothWays(t, work, written)) {
      assert.equal(result.code, 0, `${written}: ${result.err}`);
      assert.deepEqual(listed(result.out), ['a-top.PNG', 'b-side.png', 'plan.pdf'], written);
      assert.match(result.err, /^Note: .* is a folder, so every file in it is used, as .*\* would\.$/m);
    }
  }
  const [line] = await bothWays(t, work, 'img/');
  assert.ok(line.err.includes('Note: img is a folder, so every file in it is used, as img/* would.\n'), line.err);

  // The same files as the pattern that takes all of the folder.
  const [star] = await bothWays(t, work, 'img/*');
  assert.deepEqual(listed(star.out), listed(line.out));
});

test('one file of another kind stops the call both ways, naming the file and where it came from', async (t) => {
  const work = workFolder(t);
  const notes = path.join(work, 'img', 'notes.txt');

  for (const result of await bothWays(t, work, 'img/*')) {
    assert.equal(result.code, 2);
    assert.equal(result.out, '');
    assert.equal(
      result.err,
      `listModeling: ${notes} is a .txt file, which is not supported.\n${SUPPORTED}\n` +
        'It comes from the pattern img/*. To leave it out, narrow the pattern to the files you mean, for example img/*.png.\n',
    );
  }
  for (const written of ['img/', 'img']) {
    for (const result of await bothWays(t, work, written)) {
      assert.equal(result.code, 2, written);
      assert.ok(
        result.err.endsWith(
          `listModeling: ${notes} is a .txt file, which is not supported.\n${SUPPORTED}\n` +
            'It is in the folder img, which stands for every file in it. To leave it out, name the files you mean with a pattern, for example img/*.png.\n',
        ),
        result.err,
      );
    }
  }
});

test('the wrong calls of a pattern are exit 2 both ways', async (t) => {
  const work = workFolder(t);
  fs.mkdirSync(path.join(work, 'empty'));
  const cases = [
    ['img/*.jpg', 'listModeling: No file matches: img/*.jpg\n'],
    ['*/a-top.PNG', `listModeling: A wildcard in a folder name is not supported: */a-top.PNG\n${TAKES}\n`],
    ['img/**', `listModeling: ** is not supported in an image path: img/**\n${TAKES}\n`],
    ['nothing/', `listModeling: The folder was not found: ${path.join(work, 'nothing')}\n`],
    ['empty/', 'listModeling: The folder holds no files: empty\n'],
  ];
  for (const [written, message] of cases) {
    for (const result of await bothWays(t, work, written)) {
      assert.equal(result.code, 2, written);
      assert.equal(result.out, '');
      assert.equal(result.err, message, written);
    }
  }
});

test('a file given by its path and by a pattern is listed once, with the note, both ways', async (t) => {
  const work = workFolder(t);
  const top = path.join(work, 'img', 'a-top.PNG');

  const line = await runTool(t, ['img/a-top.PNG', '-i', 'img/*.png', '-a', 'claude', '--dry-run'], { cwd: work });
  assert.equal(line.code, 0, line.err);
  assert.deepEqual(listed(line.out), ['a-top.PNG', 'b-side.png']);
  assert.ok(line.err.includes(`Note: A file is reached more than once and is used once: ${top}\n`), line.err);

  fs.writeFileSync(path.join(work, 'prompt.md'), '- ai-tool: claude\n- image:\n  - "img/a-top.PNG"\n  - img/*.png\n');
  const config = await runTool(t, ['--config', work, '--dry-run'], { cwd: tempDir(t) });
  assert.equal(config.code, 0, config.err);
  assert.deepEqual(listed(config.out), ['a-top.PNG', 'b-side.png']);
  assert.ok(config.err.includes(`Note: A file is reached more than once and is used once: ${top}\n`), config.err);
});

test('a pattern that gives 21 files is the limit of 20 both ways, with the count it gave', async (t) => {
  const work = tempDir(t);
  for (let index = 1; index <= 21; index += 1) writeSample(work, `views/view-${String(index).padStart(2, '0')}.png`);

  for (const result of await bothWays(t, work, 'views/*.png')) {
    assert.equal(result.code, 2);
    assert.equal(result.err, 'listModeling: Too many files: 21 were given, and one run takes 20 at most.\nviews/*.png gave 21 files.\n');
  }
});

test('the nested image lines of a prompt.md take a pattern and a folder, and start at the config folder', async (t) => {
  const work = workFolder(t, { notes: false });
  writeSample(work, 'sheets/sheet-b.pdf');
  writeSample(work, 'sheets/sheet-a.pdf');
  fs.writeFileSync(path.join(work, 'prompt.md'), '# Sample\n\n- ai-tool: claude\n- image:\n  - img/*.png\n  - sheets/\n');

  const result = await runTool(t, ['--config', work, '--dry-run'], { cwd: tempDir(t) });
  assert.equal(result.code, 0, result.err);
  assert.deepEqual(listed(result.out), ['a-top.PNG', 'b-side.png', 'sheet-a.pdf', 'sheet-b.pdf']);
  assert.ok(result.err.includes('Note: sheets is a folder, so every file in it is used, as sheets/* would.\n'), result.err);
});

test('images on the command line still take the place of those in the prompt.md, patterns too', async (t) => {
  const work = workFolder(t, { notes: false });
  fs.writeFileSync(path.join(work, 'prompt.md'), '- ai-tool: claude\n- image: img/*.png\n');
  const elsewhere = tempDir(t);
  writeSample(elsewhere, 'other/x.pdf');

  const result = await runTool(t, ['--config', work, '-i', 'other/', '--dry-run'], { cwd: elsewhere });
  assert.equal(result.code, 0, result.err);
  assert.deepEqual(listed(result.out), ['x.pdf']);
});

test('the help says what an image may be, with a pattern as an example', () => {
  const text = helpText('1.2.3');
  assert.match(text, /^ {2}-i, --image <path> {7}a picture, drawing or model file, a pattern such as img\/\*\.png,\n {27}or a folder of such files; may be repeated$/m);
  assert.match(text, /^ {2}listModeling -i "img\/\*\.png" -l bracket\.md /m);
});
