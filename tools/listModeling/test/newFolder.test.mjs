// --new: makes a config folder with an empty img folder and a prefilled prompt.md.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { helpText } from '../src/cli.mjs';
import { parsePromptFile } from '../src/configFolder.mjs';
import { IMAGE_FOLDER_NAME, promptFileText, titleOf } from '../src/newFolder.mjs';
import { runTool, tempDir, writeSample } from './helpers.mjs';

const PATH_NOTE =
  'Note: a relative path in the prompt.md is read from the new folder, not from the folder you are in. ' +
  'Put the files there, for example in img, or write full paths.\n';

const made = (folder, name) =>
  `Made ${folder}\n  img          put the pictures and drawings here\n  prompt.md    the settings of the run\nNext: listModeling --config "${name}"\n`;

const promptFile = (folder) => fs.readFileSync(path.join(folder, 'prompt.md'), 'utf8');

// A settings folder with an AI tool, a model and an effort saved in it.
async function savedSettings(t, argv = ['-a', 'claude', '-m', 'opus5.5', '-e', 'extra']) {
  const home = tempDir(t);
  const saved = await runTool(t, argv, { home });
  assert.equal(saved.code, 0, saved.err);
  return home;
}

// ---- the two examples of what a new folder holds -------------------------------------------

test('--new makes the folder, an empty img folder in it, and a prompt.md with every line empty', async (t) => {
  const work = tempDir(t);
  const result = await runTool(t, ['-n', 'bracket'], { cwd: work });
  const folder = path.join(work, 'bracket');

  assert.equal(result.code, 0, result.err);
  assert.equal(result.err, '');
  assert.equal(result.out, made(folder, 'bracket'));
  assert.deepEqual(fs.readdirSync(folder).sort(), ['img', 'prompt.md']);
  assert.deepEqual(fs.readdirSync(path.join(folder, 'img')), []);
  assert.equal(promptFile(folder), '# Bracket\n\n- ai-tool:\n- model:\n- effort:\n- timeout:\n- assemble: false\n- create-materials: false\n- image:\n- output:\n- prompt:\n');
  assert.equal(IMAGE_FOLDER_NAME, 'img');
});

test('with settings saved, a new prompt.md starts with the AI tool, the model and the effort', async (t) => {
  const home = await savedSettings(t);
  const work = tempDir(t);
  const result = await runTool(t, ['--new', 'bracket'], { cwd: work, home });

  assert.equal(result.code, 0, result.err);
  assert.equal(promptFile(path.join(work, 'bracket')), '# Bracket\n\n- ai-tool: claude\n- model: opus5.5\n- effort: extra\n- timeout:\n- assemble: false\n- create-materials: false\n- image:\n- output:\n- prompt:\n');
});

test('the options given with --new fill the prompt.md, in whatever order they come', async (t) => {
  const home = await savedSettings(t);
  const expected =
    '# Steel Bracket\n' +
    '\n' +
    '- ai-tool: claude\n' +
    '- model: opus5.5\n' +
    '- effort: extra\n' +
    '- timeout:\n' +
    '- assemble: false\n' +
    '- create-materials: false\n' +
    '- image:\n' +
    '  - "drawings/bracket-top.png"\n' +
    '  - "drawings/bracket-side.png"\n' +
    '- output: "bracket.md"\n' +
    '- prompt: "A steel bracket, 3 mm thick, with two 6 mm holes."\n';

  const orders = [
    ['-i', 'drawings/bracket-top.png', '-i', 'drawings/bracket-side.png', '-n', 'steel bracket', '-l', 'bracket.md', '-p', 'A steel bracket, 3 mm thick, with two 6 mm holes.'],
    ['-p', 'A steel bracket, 3 mm thick, with two 6 mm holes.', '--list-file', 'bracket.md', '--new', 'steel bracket', '--image', 'drawings/bracket-top.png', '--image', 'drawings/bracket-side.png'],
  ];
  for (const argv of orders) {
    const work = tempDir(t);
    const result = await runTool(t, argv, { cwd: work, home });
    const folder = path.join(work, 'steel bracket');

    assert.equal(result.code, 0, result.err);
    assert.equal(result.out, made(folder, 'steel bracket'));
    assert.equal(result.err, PATH_NOTE);
    assert.equal(promptFile(folder), expected);
    assert.deepEqual(fs.readdirSync(path.join(folder, 'img')), []);
  }
});

test('--new saves nothing, calls nothing and looks up no file', async (t) => {
  const work = tempDir(t);
  // The pictures are not there, no AI tool is installed, and no settings are saved.
  const result = await runTool(t, ['top.png', '-i', 'side.png', '-a', 'codex', '-m', 'gpt5', '-e', 'low', '-n', 'plate'], { cwd: work });

  assert.equal(result.code, 0, result.err);
  assert.equal(fs.existsSync(result.settingsFile), false, 'the options given with --new are not saved');
  assert.deepEqual(fs.readdirSync(result.tmpdir), [], 'nothing is staged');
  assert.equal(
    promptFile(path.join(work, 'plate')),
    '# Plate\n\n- ai-tool: codex\n- model: gpt5\n- effort: low\n- timeout:\n- assemble: false\n- create-materials: false\n- image:\n  - "top.png"\n  - "side.png"\n- output:\n- prompt:\n',
  );
});

// ---- where the values come from ----------------------------------------------------------------

test('an option wins over the saved setting, and an empty one leaves its line empty', async (t) => {
  const home = await savedSettings(t);
  const work = tempDir(t);

  await runTool(t, ['-n', 'a', '-a', 'gemini', '-e', 'max'], { cwd: work, home });
  assert.match(promptFile(path.join(work, 'a')), /^- ai-tool: gemini\n- model: opus5\.5\n- effort: max\n/m);

  await runTool(t, ['-n', 'b', '--model=', '--effort='], { cwd: work, home });
  assert.match(promptFile(path.join(work, 'b')), /^- ai-tool: claude\n- model:\n- effort:\n/m);
});

test('an effort is written in its plain form, whether it is given or saved', async (t) => {
  const work = tempDir(t);
  for (const [index, spelling] of ['xhigh', 'X-High', 'extra high', 'extra'].entries()) {
    const result = await runTool(t, ['-n', `given-${index}`, '-e', spelling], { cwd: work });
    assert.equal(result.err, '', spelling);
    assert.match(promptFile(path.join(work, `given-${index}`)), /^- effort: extra$/m, spelling);
  }

  const home = await savedSettings(t, ['-e', 'xhigh']);
  await runTool(t, ['-n', 'saved'], { cwd: work, home });
  assert.match(promptFile(path.join(work, 'saved')), /^- effort: extra$/m);
});

test('--timeout fills the timeout line, as seconds or as none, and it reads back', async (t) => {
  const work = tempDir(t);
  for (const [name, given, written] of [['a', '1800', '1800'], ['b', ' 1.5 ', '1.5'], ['c', 'NONE', 'none'], ['d', 'none', 'none']]) {
    const result = await runTool(t, ['-n', name, '--timeout', given], { cwd: work });
    assert.equal(result.code, 0, result.err);
    assert.equal(result.err, '', given);
    const text = promptFile(path.join(work, name));
    assert.match(text, new RegExp(`^- effort:\\n- timeout: ${written.replace('.', '\\.')}\\n- assemble: false$`, 'm'), given);
    assert.equal(parsePromptFile(text).values.timeout, written, given);
  }
});

test('--process beside --new gives a warning, writes no process line, and the folder is made all the same', async (t) => {
  const work = tempDir(t);
  for (const [name, given] of [['a', 'fdm'], ['b', 'sla']]) {
    const result = await runTool(t, ['-n', name, '--process', given], { cwd: work });
    assert.equal(result.code, 0, result.err);
    assert.equal(
      result.err,
      'Warning: --process has no place in a new prompt.md and is left out. Add a line such as "- process: fdm" by hand when the parts must fit.\n',
      given,
    );
    const text = promptFile(path.join(work, name));
    assert.doesNotMatch(text, /process/, given);
    assert.equal('process' in parsePromptFile(text).values, false, given);
  }
});

test('images without a flag come first, then the --image ones, as typed', async (t) => {
  const work = tempDir(t);
  const full = path.join(work, 'drawings', 'front view.png');
  const result = await runTool(t, ['-i', 'b side.png', 'a-top.PNG', '-n', 'plate', '-i', full], { cwd: work });

  assert.equal(result.code, 0, result.err);
  assert.equal(result.err, PATH_NOTE);
  assert.match(promptFile(path.join(work, 'plate')), new RegExp(`^- image:\\n  - "a-top\\.PNG"\\n  - "b side\\.png"\\n  - "${full.replace(/[\\.]/g, '\\$&')}"\\n- output:`, 'm'));
});

test('-o means the same as -l, and stdout leaves the output line empty', async (t) => {
  const work = tempDir(t);
  await runTool(t, ['-n', 'a', '-o', 'lists/plate.md'], { cwd: work });
  assert.match(promptFile(path.join(work, 'a')), /^- output: "lists\/plate\.md"$/m);

  await runTool(t, ['-n', 'b', '-l', 'plate.md', '-o', 'plate.md'], { cwd: work });
  assert.match(promptFile(path.join(work, 'b')), /^- output: "plate\.md"$/m);

  for (const [index, word] of ['stdout', 'STDOUT', ''].entries()) {
    const result = await runTool(t, ['-n', `c${index}`, `--list-file=${word}`], { cwd: work });
    assert.equal(result.err, '', word);
    assert.match(promptFile(path.join(work, `c${index}`)), /^- output:$/m, word);
  }
});

test('a prompt of several lines is written on the lines under its key, and reads back whole', async (t) => {
  const work = tempDir(t);
  const prompt = 'A steel bracket, 3 mm thick.\nTwo 6 mm holes.\n\nThe "long" side is 80 mm.';
  const result = await runTool(t, ['-n', 'bracket', '-p', prompt], { cwd: work });
  const text = promptFile(path.join(work, 'bracket'));

  assert.equal(result.err, '');
  assert.ok(text.endsWith('- prompt:\n  A steel bracket, 3 mm thick.\n  Two 6 mm holes.\n\n  The "long" side is 80 mm.\n'), text);
  assert.equal(parsePromptFile(text).values.prompt, prompt);
});

test('no line of a new prompt.md ends in a space, and the file ends with one newline', async (t) => {
  const work = tempDir(t);
  await runTool(t, ['-n', 'empty'], { cwd: work });
  await runTool(t, ['-n', 'full', 'top.png', '-a', 'claude', '-m', 'sonnet', '-e', 'low', '-l', 'plate.md', '-p', 'A plate. \nWith a hole.  '], { cwd: work });

  for (const name of ['empty', 'full']) {
    const text = promptFile(path.join(work, name));
    assert.doesNotMatch(text, /[ \t]\n/, name);
    assert.match(text, /[^\n]\n$/, name);
  }
});

test('what --new writes reads back as it was given', async (t) => {
  const work = tempDir(t);
  const result = await runTool(
    t,
    ['-n', 'plate', 'views/top view.png', '-i', 'img/*.png', '-a', 'copilot', '-m', 'Haiku', '-e', 'medium', '--timeout', '1800', '-l', 'lists/plate list.md', '-p', 'An "L-shaped" plate, 5 thick.'],
    { cwd: work },
  );
  const read = parsePromptFile(promptFile(path.join(work, 'plate')));

  assert.equal(result.code, 0, result.err);
  assert.deepEqual(read.notes, []);
  assert.deepEqual(read.values, {
    aiTool: 'copilot',
    model: 'haiku',
    effort: 'medium',
    timeout: '1800',
    assemble: 'false',
    createMaterials: 'false',
    images: ['views/top view.png', 'img/*.png'],
    output: 'lists/plate list.md',
    prompt: 'An "L-shaped" plate, 5 thick.',
  });
});

// ---- the title -----------------------------------------------------------------------------------

test('the title is the last part of the folder name as words', () => {
  for (const [name, title] of [
    ['bracket', 'Bracket'],
    ['steel bracket', 'Steel Bracket'],
    ['imageModel', 'Image Model'],
    ['bracket-top_view', 'Bracket Top View'],
    ['USB-hub', 'USB Hub'],
    ['bracket2', 'Bracket2'],
    ['  two   spaces  ', 'Two Spaces'],
    ['topViewOfPlate', 'Top View Of Plate'],
    ['---', '---'],
  ]) {
    assert.equal(titleOf(name), title, name);
  }
});

test('a path as the folder name makes the folders above it, and the title is its last part', async (t) => {
  const work = tempDir(t);
  const result = await runTool(t, ['-n', 'models/steel/imageModel'], { cwd: work });
  const folder = path.join(work, 'models', 'steel', 'imageModel');

  assert.equal(result.code, 0, result.err);
  assert.equal(result.out, made(folder, 'models/steel/imageModel'));
  assert.ok(promptFile(folder).startsWith('# Image Model\n\n'));

  // A full path works from any folder.
  const full = path.join(tempDir(t), 'jobs', 'bracket');
  const elsewhere = await runTool(t, ['--new', full], { cwd: work });
  assert.equal(elsewhere.code, 0, elsewhere.err);
  assert.ok(promptFile(full).startsWith('# Bracket\n\n'));
});

// ---- the wrong calls: nothing is made --------------------------------------------------------------

test('--new without a folder name shows the usage line', async (t) => {
  const usage = 'Usage: listModeling --new <folder-name> [options]\n';
  const cases = [
    [['--new'], `listModeling: --new needs a folder name.\n${usage}`],
    [['-n'], `listModeling: --new needs a folder name.\n${usage}`],
    [['--new='], `listModeling: --new needs a folder name.\n${usage}`],
    [['-n', '  '], `listModeling: --new needs a folder name.\n${usage}`],
    [['-n', '-i', 'top.png'], `listModeling: --new needs a folder name, and the next word is another option.\n${usage}`],
    [['top.png', '--new', '--dry-run'], `listModeling: --new needs a folder name, and the next word is another option.\n${usage}`],
  ];
  for (const [argv, message] of cases) {
    const work = tempDir(t);
    const result = await runTool(t, argv, { cwd: work });
    assert.equal(result.code, 2, argv.join(' '));
    assert.equal(result.out, '');
    assert.equal(result.err, message, argv.join(' '));
    assert.deepEqual(fs.readdirSync(work), [], 'nothing is made');
  }
});

test('--new given twice makes nothing', async (t) => {
  const work = tempDir(t);
  const result = await runTool(t, ['-n', 'a', '--new', 'b'], { cwd: work });

  assert.equal(result.code, 2);
  assert.equal(result.err, 'listModeling: --new is given 2 times. One call makes one folder.\nUsage: listModeling --new <folder-name> [options]\n');
  assert.deepEqual(fs.readdirSync(work), []);
});

test('a folder that exists is never written into', async (t) => {
  const work = tempDir(t);
  const folder = path.join(work, 'bracket');
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, 'prompt.md'), 'mine\n');

  const result = await runTool(t, ['-n', 'bracket', '-a', 'claude'], { cwd: work });
  assert.equal(result.code, 2);
  assert.equal(result.out, '');
  assert.equal(
    result.err,
    `listModeling: The folder exists already: ${folder}\n--new never writes into a folder that is there. Give another name, or remove the folder first.\n`,
  );
  assert.deepEqual(fs.readdirSync(folder), ['prompt.md']);
  assert.equal(promptFile(folder), 'mine\n');

  // An empty folder is a folder that is there too.
  fs.mkdirSync(path.join(work, 'empty'));
  const empty = await runTool(t, ['-n', 'empty'], { cwd: work });
  assert.equal(empty.code, 2);
  assert.deepEqual(fs.readdirSync(path.join(work, 'empty')), []);
});

test('a file of that name is a wrong call too', async (t) => {
  const work = tempDir(t);
  fs.writeFileSync(path.join(work, 'bracket'), 'a file');

  const result = await runTool(t, ['-n', 'bracket'], { cwd: work });
  assert.equal(result.code, 2);
  assert.equal(result.err, `listModeling: A file of that name exists already: ${path.join(work, 'bracket')}\n--new makes a folder, so the name has to be free.\n`);
  assert.equal(fs.readFileSync(path.join(work, 'bracket'), 'utf8'), 'a file');
});

test('a folder that cannot be made is a wrong call, and nothing half made is left', async (t) => {
  const work = tempDir(t);
  // A file where a folder above the new one would have to be.
  fs.writeFileSync(path.join(work, 'models'), 'a file');

  const result = await runTool(t, ['-n', 'models/bracket'], { cwd: work });
  assert.equal(result.code, 2);
  assert.equal(result.out, '');
  assert.ok(result.err.startsWith(`listModeling: The folder could not be made (${path.join(work, 'models', 'bracket')}): `), result.err);
  assert.deepEqual(fs.readdirSync(work), ['models']);

  // Writing the prompt.md fails after the folder is there: the folder is taken away again.
  const failing = { ...fs, writeFileSync: () => { throw new Error('the disk is full'); } };
  const half = await runTool(t, ['-n', 'plate'], { cwd: work, overrides: { fs: failing } });
  assert.equal(half.code, 2);
  assert.equal(half.err, `listModeling: The folder could not be made (${path.join(work, 'plate')}): the disk is full\n`);
  assert.equal(fs.existsSync(path.join(work, 'plate')), false);
});

test('an option the command does not know is a wrong call with --new as everywhere', async (t) => {
  const work = tempDir(t);
  const result = await runTool(t, ['-n', 'bracket', '--bogus'], { cwd: work });

  assert.equal(result.code, 2);
  assert.match(result.err, /^listModeling: Unknown option '--bogus'\./);
  assert.deepEqual(fs.readdirSync(work), []);
});

// ---- the warnings: the folder is still made, and the exit code is 0 -------------------------------------

test('an AI tool or an effort that is not known leaves its line empty, and a saved setting does not fill in', async (t) => {
  const home = await savedSettings(t);
  const work = tempDir(t);
  const result = await runTool(t, ['-n', 'bracket', '-a', 'chatbot', '-e', 'heroic'], { cwd: work, home });

  assert.equal(result.code, 0);
  assert.equal(
    result.err,
    'Warning: "chatbot" is not an AI tool the command knows, so the ai-tool line is left empty.\n' +
      'Warning: "heroic" is not an effort the command knows, so the effort line is left empty.\n',
  );
  assert.equal(result.out, made(path.join(work, 'bracket'), 'bracket'));
  assert.equal(promptFile(path.join(work, 'bracket')), '# Bracket\n\n- ai-tool:\n- model: opus5.5\n- effort:\n- timeout:\n- assemble: false\n- create-materials: false\n- image:\n- output:\n- prompt:\n');
});

test('an image that is not of a supported kind, or is empty, is left out with a warning', async (t) => {
  const work = tempDir(t);
  const result = await runTool(t, ['top.png', '-i', 'notes.txt', '-i', '  ', '-i', 'Plate.DXF', '-i', 'side.jpg', '-n', 'plate'], { cwd: work });

  assert.equal(result.code, 0);
  assert.equal(
    result.err,
    'Warning: notes.txt is a .txt file, which is not supported, so it is left out.\n' +
      'Warning: An image path is empty and is left out.\n' +
      'Warning: Plate.DXF is a .dxf file, which is not supported, so it is left out.\n' +
      PATH_NOTE,
  );
  assert.match(promptFile(path.join(work, 'plate')), /^- image:\n {2}- "top\.png"\n {2}- "side\.jpg"\n- output:$/m);
});

test('a pattern, a folder and a name without an ending are written as typed', async (t) => {
  const work = tempDir(t);
  const result = await runTool(t, ['-n', 'plate', '-i', 'img/*', '-i', 'img/*.txt', '-i', 'plate-?.png', '-i', 'img/', '-i', 'sheets', '-i', 'top.png'], { cwd: work });

  assert.equal(result.code, 0);
  assert.equal(result.err, PATH_NOTE);
  assert.match(
    promptFile(path.join(work, 'plate')),
    /^- image:\n {2}- "img\/\*"\n {2}- "img\/\*\.txt"\n {2}- "plate-\?\.png"\n {2}- "img\/"\n {2}- "sheets"\n {2}- "top\.png"\n- output:$/m,
  );
});

test('-l and -o that differ leave the output line empty, with a warning', async (t) => {
  const work = tempDir(t);
  const result = await runTool(t, ['-n', 'plate', '-l', 'plate.md', '-o', 'knob.md'], { cwd: work });

  assert.equal(result.code, 0);
  assert.equal(result.err, 'Warning: --list-file and --output mean the same and are given with different values, so the output line is left empty.\n');
  assert.match(promptFile(path.join(work, 'plate')), /^- output:$/m);
});

test('an option a prompt.md cannot hold is left out, one warning each', async (t) => {
  const work = tempDir(t);
  fs.writeFileSync(path.join(work, 'bracket.md'), '# Element: Boolean\n');
  const result = await runTool(
    t,
    ['--dry-run', '--repair-rounds', '2', '--no-check', '--timeout', '60', '--close', '--run', 'bracket.md', '--config', 'other', '-n', 'plate'],
    { cwd: work },
  );

  assert.equal(result.code, 0);
  assert.equal(
    result.err,
    ['--config', '--run', '--close', '--no-check', '--repair-rounds', '--dry-run'].map((option) => `Warning: ${option} has no place in a prompt.md and is left out.\n`).join(''),
  );
  assert.equal(result.out, made(path.join(work, 'plate'), 'plate'));
  // --timeout has a line of its own.
  assert.equal(promptFile(path.join(work, 'plate')), '# Plate\n\n- ai-tool:\n- model:\n- effort:\n- timeout: 60\n- assemble: false\n- create-materials: false\n- image:\n- output:\n- prompt:\n');
  assert.deepEqual(fs.readdirSync(work).sort(), ['bracket.md', 'plate'], 'no model is built and nothing else is made');
});

test('with --new no value of an option stops the call: a bad number is a warning like any other', async (t) => {
  const work = tempDir(t);
  const result = await runTool(t, ['-n', 'plate', '--timeout', 'soon', '--repair-rounds', '1.5', '-c', ''], { cwd: work });

  assert.equal(result.code, 0);
  assert.equal(
    result.err,
    'Warning: --timeout takes a number of seconds above 0, or none, not "soon". The timeout line is left empty.\n' +
      ['--config', '--repair-rounds'].map((option) => `Warning: ${option} has no place in a prompt.md and is left out.\n`).join(''),
  );
  assert.match(promptFile(path.join(work, 'plate')), /^- timeout:$/m);

  // Without --new the same values are the wrong calls they always were.
  const timeout = await runTool(t, ['top.png', '--timeout', 'soon'], { cwd: work });
  assert.equal(timeout.code, 2);
  assert.equal(timeout.err, 'listModeling: --timeout takes a number of seconds above 0, or none, not "soon".\n');
  const config = await runTool(t, ['-c', ''], { cwd: work });
  assert.equal(config.code, 2);
  assert.equal(config.err, 'listModeling: The --config folder is empty.\n');
  const both = await runTool(t, ['top.png', '-l', 'a.md', '-o', 'b.md'], { cwd: work });
  assert.equal(both.code, 2);
  assert.equal(both.err, 'listModeling: --list-file and --output mean the same. Give one of them.\n');
  const empty = await runTool(t, ['-i', ''], { cwd: work });
  assert.equal(empty.code, 2);
  assert.equal(empty.err, 'listModeling: An image path is empty.\n');
});

test('a value that would not read back as it was given gets a warning that names its line', async (t) => {
  const work = tempDir(t);
  // A prompt whose second line starts like a comment of a prompt.md is skipped when read.
  const result = await runTool(t, ['-n', 'plate', '-p', 'A plate.\n()-> not a comment, but it reads as one'], { cwd: work });

  assert.equal(result.code, 0);
  assert.equal(result.err, 'Warning: The prompt line of the prompt.md does not read back the way it was given. Look at it before you use the folder.\n');
  assert.ok(fs.statSync(path.join(work, 'plate', 'prompt.md')).isFile());

  // An image name that reads as two names: quoted names with a comma between them are several paths.
  const twoNames = await runTool(t, ['-n', 'knob', '-i', 'a", "b.png'], { cwd: work });
  assert.equal(twoNames.code, 0);
  assert.ok(
    twoNames.err.startsWith('Warning: The image line of the prompt.md does not read back the way it was given. Look at it before you use the folder.\n'),
    twoNames.err,
  );

  // One quote inside a name is no trouble: a value loses one pair of quotes around it and no more.
  const text = promptFileText('Plate', { aiTool: '', model: '', effort: '', images: ['a"b.png', 'c.png'], output: '', prompt: '' });
  assert.deepEqual(parsePromptFile(text).values.images, ['a"b.png', 'c.png']);
});

// ---- the note about paths -------------------------------------------------------------------------------

test('the note about relative paths comes only when one was given', async (t) => {
  const work = tempDir(t);
  const full = path.join(work, 'drawings', 'top.png');

  const none = await runTool(t, ['-n', 'a', '-a', 'claude', '-p', 'A plate.'], { cwd: work });
  assert.equal(none.err, '');
  const absolute = await runTool(t, ['-n', 'b', '-i', full, '-l', path.join(work, 'lists', 'plate.md')], { cwd: work });
  assert.equal(absolute.err, '');
  const home = await runTool(t, ['-n', 'c', '-i', '~/drawings/top.png'], { cwd: work });
  assert.equal(home.err, '');

  const image = await runTool(t, ['-n', 'd', '-i', 'top.png'], { cwd: work });
  assert.equal(image.err, PATH_NOTE);
  const output = await runTool(t, ['-n', 'e', '-l', 'plate.md'], { cwd: work });
  assert.equal(output.err, PATH_NOTE);
  const both = await runTool(t, ['-n', 'f', '-i', 'top.png', '-i', full, '-l', 'plate.md'], { cwd: work });
  assert.equal(both.err, PATH_NOTE, 'the note is printed once');
});

// ---- the folder is ready for --config ---------------------------------------------------------------------

test('a new folder runs with --config once a picture is in its img folder and the image line says img/', async (t) => {
  const work = tempDir(t);
  const created = await runTool(t, ['-n', 'bracket', '-a', 'claude', '-p', 'A steel bracket.'], { cwd: work });
  assert.equal(created.code, 0, created.err);
  const folder = path.join(work, 'bracket');

  // As made, the folder names no image yet, and --config says so.
  const before = await runTool(t, ['--config', 'bracket', '--dry-run'], { cwd: work });
  assert.equal(before.code, 2);
  assert.match(before.err, /^listModeling: No image was given: the prompt\.md names none /);

  writeSample(folder, 'img/b-side.png');
  writeSample(folder, 'img/a-top.png');
  const file = path.join(folder, 'prompt.md');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('- image:\n', '- image: img/\n'));

  const result = await runTool(t, ['--config', 'bracket', '--dry-run'], { cwd: work });
  assert.equal(result.code, 0, result.err);
  assert.ok(result.err.includes('Note: img is a folder, so every file in it is used, as img/* would.\n'), result.err);
  const listed = [...result.out.slice(result.out.lastIndexOf('\nInputs:\n')).matchAll(/^ {2}\d+\. (.+)$/gm)].map((match) => path.basename(match[1]));
  assert.deepEqual(listed, ['a-top.png', 'b-side.png']);
  assert.match(result.out, /^AI tool: {2}claude \(from the prompt\.md\)$/m);
  assert.match(result.out, /^Description from the person:\n {2}A steel bracket\.$/m);
});

test('a folder made with a pattern as its image runs once the pictures are there', async (t) => {
  const work = tempDir(t);
  await runTool(t, ['-n', 'plate', '-a', 'claude', '-i', 'img/*.png'], { cwd: work });
  const folder = path.join(work, 'plate');
  writeSample(folder, 'img/top.png');
  writeSample(folder, 'img/notes.txt', 'not a picture, and not matched');

  const result = await runTool(t, ['--config', folder, '--dry-run'], { cwd: tempDir(t) });
  assert.equal(result.code, 0, result.err);
  assert.match(result.out, /^ {2}1\. .*top\.png$/m);
});

// ---- the help -------------------------------------------------------------------------------------------

test('the help names --new, its usage line, an example and what it makes', () => {
  const text = helpText('1.2.3');
  assert.match(text, /^ {7}listModeling --new <folder-name> \[options\]$/m);
  assert.match(text, /^ {2}-n, --new <folder-name> {2}make a config folder: an empty img folder and a prefilled prompt\.md$/m);
  assert.match(text, /^ {2}listModeling --new bracket /m);
  assert.match(text, /^--new makes the folder, an empty folder img in it for the pictures, and a prompt\.md\.$/m);
  assert.match(text, /A folder\nthat exists is never written into\./);
  assert.doesNotMatch(text, /[^\x0A\x20-\x7E]/, 'the help holds a character outside plain ASCII');
});
