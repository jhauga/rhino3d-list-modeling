import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { parsePromptFile, readConfigFolder } from '../src/configFolder.mjs';
import { EXIT, ToolError } from '../src/errors.mjs';
import { TOOL_DIR, runTool, stagingFolders, tempDir, writeSample } from './helpers.mjs';

const lines = (...text) => text.join('\n');

function usageFailure(action, pattern) {
  assert.throws(action, (error) => {
    assert.ok(error instanceof ToolError, `expected a ToolError, got ${error}`);
    assert.equal(error.exitCode, EXIT.usage);
    assert.match(error.message, pattern);
    return true;
  });
}

// A file system that holds only the given files, for a platform other than the one the
// tests run on. Folders are the ones the files sit in.
function fakeFs(platform, files) {
  const fold = (name) => (platform === 'win32' ? name.toLowerCase() : name);
  const paths = platform === 'win32' ? path.win32 : path.posix;
  const texts = new Map(Object.entries(files).map(([name, text]) => [fold(name), text]));
  const folders = new Set();
  for (const name of texts.keys()) {
    for (let folder = paths.dirname(name); !folders.has(folder); folder = paths.dirname(folder)) {
      folders.add(folder);
    }
  }
  const missing = (name) => Object.assign(new Error(`ENOENT: no such file or directory, '${name}'`), { code: 'ENOENT' });
  return {
    statSync(name) {
      const key = fold(paths.normalize(name));
      if (texts.has(key)) return { isFile: () => true, isDirectory: () => false };
      if (folders.has(key)) return { isFile: () => false, isDirectory: () => true };
      throw missing(name);
    },
    readFileSync(name) {
      const key = fold(paths.normalize(name));
      if (!texts.has(key)) throw missing(name);
      return texts.get(key);
    },
  };
}

// ---- the text of a prompt.md ------------------------------------------------

const BRACKET = lines(
  '# Bracket',
  '',
  '- ai-tool: claude',
  '- model: opus5.5',
  '- effort: extra',
  '- image:',
  '  - "drawings/bracket-top.png"',
  '  - "drawings/bracket-side.png"',
  '- output: "lists/bracket.md"',
  '- prompt: "A steel bracket, 3 mm thick, with two 6 mm holes."',
  '',
);

const BRACKET_VALUES = {
  aiTool: 'claude',
  model: 'opus5.5',
  effort: 'extra',
  images: ['drawings/bracket-top.png', 'drawings/bracket-side.png'],
  output: 'lists/bracket.md',
  prompt: 'A steel bracket, 3 mm thick, with two 6 mm holes.',
};

test('a prompt.md with every key', () => {
  assert.deepEqual(parsePromptFile(BRACKET), { values: BRACKET_VALUES, notes: [] });
});

test('headers are optional and may be anywhere', () => {
  const without = BRACKET.replace('# Bracket\n\n', '');
  assert.deepEqual(parsePromptFile(without).values, BRACKET_VALUES);

  const more = BRACKET.replace('- image:', '## Drawings\n\n- image:').replace('- output', '###### Where it goes\n- output');
  assert.deepEqual(parsePromptFile(more), { values: BRACKET_VALUES, notes: [] });
});

test('all three bullet marks work, also mixed', () => {
  const text = lines(
    '* ai-tool: claude',
    '+ model: sonnet',
    '- effort: low',
    '* image:',
    '  + top.png',
    '  * side.png',
    '+ prompt: A knob.',
  );
  assert.deepEqual(parsePromptFile(text), {
    values: { aiTool: 'claude', model: 'sonnet', effort: 'low', images: ['top.png', 'side.png'], prompt: 'A knob.' },
    notes: [],
  });
});

test('keys ignore case, spaces, hyphens and underscores', () => {
  for (const key of ['ai-tool', 'AI-Tool', 'ai tool', 'aitool', 'AI_TOOL', 'Ai  Tool', 'a-i-t-o-o-l']) {
    assert.deepEqual(parsePromptFile(`- ${key}: codex`), { values: { aiTool: 'codex' }, notes: [] }, key);
  }
  const text = lines('- Model: sonnet', '- EFFORT: high', '- Images: plate.png', '- List-File: plate.md', '- PROMPT: A plate.');
  assert.deepEqual(parsePromptFile(text).values, {
    model: 'sonnet',
    effort: 'high',
    images: ['plate.png'],
    output: 'plate.md',
    prompt: 'A plate.',
  });
  assert.deepEqual(parsePromptFile('- list file: plate.md').values, { output: 'plate.md' });
  assert.deepEqual(parsePromptFile('- Output : plate.md').values, { output: 'plate.md' });
});

test('the AI tool, the model and the effort are lower cased; paths and the prompt keep their case', () => {
  const text = lines(
    '- ai-tool: Claude',
    '- model: "Opus5.5"',
    '- effort: EXTRA',
    '- image: Drawings/Plate-Top.PNG',
    '- output: Lists/Plate.md',
    '- prompt: A Plate For Acme Corp.',
  );
  assert.deepEqual(parsePromptFile(text).values, {
    aiTool: 'claude',
    model: 'opus5.5',
    effort: 'extra',
    images: ['Drawings/Plate-Top.PNG'],
    output: 'Lists/Plate.md',
    prompt: 'A Plate For Acme Corp.',
  });
});

test('timeout is a key of its own, read in lower case and passed on only when it is written', () => {
  assert.deepEqual(parsePromptFile(lines('- timeout: 1800', '- image: plate.png')), {
    values: { timeout: '1800', images: ['plate.png'] },
    notes: [],
  });
  assert.equal(parsePromptFile('- TimeOut: "None"').values.timeout, 'none');
  assert.equal(parsePromptFile('- timeout:').values.timeout, '');

  const machine = { cwd: '/work', homedir: '/home/demo-user', platform: 'linux' };
  const written = readConfigFolder('/work/plate', { ...machine, fs: fakeFs('linux', { '/work/plate/prompt.md': '- timeout: none\n' }) });
  assert.equal(written.config.timeout, 'none');
  const left = readConfigFolder('/work/plate', { ...machine, fs: fakeFs('linux', { '/work/plate/prompt.md': '- image: top.png\n' }) });
  assert.equal('timeout' in left.config, false);
});

test('process is a key of its own, read in lower case and passed on only when it is written', () => {
  assert.deepEqual(parsePromptFile(lines('- process: FDM', '- image: plate.png')), {
    values: { process: 'fdm', images: ['plate.png'] },
    notes: [],
  });
  assert.equal(parsePromptFile('- Process: "Resin"').values.process, 'resin');
  assert.equal(parsePromptFile('process: none').values.process, 'none', 'a known key counts without a bullet');
  // Read as written: whether it can be used is decided where the run is put together.
  assert.equal(parsePromptFile('- process: FDM printing').values.process, 'fdm printing');

  const machine = { cwd: '/work', homedir: '/home/demo-user', platform: 'linux' };
  const written = readConfigFolder('/work/plate', { ...machine, fs: fakeFs('linux', { '/work/plate/prompt.md': '- process: resin\n' }) });
  assert.equal(written.config.process, 'resin');
  assert.deepEqual(written.notes, []);
  const left = readConfigFolder('/work/plate', { ...machine, fs: fakeFs('linux', { '/work/plate/prompt.md': '- image: top.png\n' }) });
  assert.equal('process' in left.config, false);
});

test('a line without a bullet counts only when its key is a known one', () => {
  const text = lines(
    'model: sonnet',
    'Note: this line is prose and says nothing.',
    'Prompt: A plate.',
    'colour: red',
    'image:',
    '  top.png',
    '  - side.png',
  );
  assert.deepEqual(parsePromptFile(text), {
    values: { model: 'sonnet', prompt: 'A plate.', images: ['top.png', 'side.png'] },
    notes: [],
  });
});

test('a note that starts with ()-> or ()=> is skipped, nested or not', () => {
  const text = lines(
    '()-> NOTE: the headers are optional',
    '()=> NOTE: the saved AI tool is used when none is named here',
    '- ai-tool: claude',
    '  - ()-> NOTE: here we are using "claude"',
    '- image: plate.png',
    '  - ()-> NOTE: more views may follow',
    '  - side.png',
    '  ()=> NOTE: not a path either',
    '- prompt: A plate.',
    '  - ()-> NOTE: not part of the description',
    '  5 thick.',
    '- ()-> model: haiku',
    '- output: plate.md',
    '  - ()=> NOTE: test both a file and stdout',
  );
  assert.deepEqual(parsePromptFile(text), {
    values: { aiTool: 'claude', images: ['plate.png', 'side.png'], prompt: 'A plate.\n5 thick.', output: 'plate.md' },
    notes: [],
  });
});

test('an HTML comment is skipped, on one line or over several', () => {
  const text = lines(
    '<!-- model: haiku -->',
    '- model: sonnet',
    '<!--',
    '- model: opus',
    '- image: hidden.png',
    'the comment ends here -->',
    '- image:',
    '  - top.png',
    '  - <!-- - side.png -->',
    '  <!-- a comment',
    '  - back.png',
    '  that runs on -->',
    '  - front.png',
  );
  assert.deepEqual(parsePromptFile(text), {
    values: { model: 'sonnet', images: ['top.png', 'front.png'] },
    notes: [],
  });
});

test('a value loses one pair of wrapping quotes, of any of the three kinds', () => {
  assert.deepEqual(parsePromptFile('- prompt: "A plate."').values, { prompt: 'A plate.' });
  assert.deepEqual(parsePromptFile("- prompt: 'A plate.'").values, { prompt: 'A plate.' });
  assert.deepEqual(parsePromptFile('- prompt: `A plate.`').values, { prompt: 'A plate.' });
  assert.deepEqual(parsePromptFile('- model: "sonnet"').values, { model: 'sonnet' });
  assert.deepEqual(parsePromptFile("- output: 'lists/plate.md'").values, { output: 'lists/plate.md' });
  assert.deepEqual(parsePromptFile('- image: `plate.png`').values, { images: ['plate.png'] });
  // Only one pair, and only a pair of the same kind.
  assert.deepEqual(parsePromptFile(`- prompt: "'A plate.'"`).values, { prompt: "'A plate.'" });
  assert.deepEqual(parsePromptFile(`- prompt: "A plate.'`).values, { prompt: "A plate.'" });
});

test('a value that opens with a quote and never closes it loses the opening quote', () => {
  const text = '- Prompt: "A cover with a "u-shaped" notch, and a lid that ends up flush.';
  assert.deepEqual(parsePromptFile(text).values, {
    prompt: 'A cover with a "u-shaped" notch, and a lid that ends up flush.',
  });
  assert.deepEqual(parsePromptFile('- image: "plate.png').values, { images: ['plate.png'] });
  assert.deepEqual(parsePromptFile("- model: 'sonnet").values, { model: 'sonnet' });
});

test('quotes inside a value stay', () => {
  assert.deepEqual(parsePromptFile('- prompt: "A plate with an "L-shaped" slot."').values, {
    prompt: 'A plate with an "L-shaped" slot.',
  });
  assert.deepEqual(parsePromptFile(`- prompt: The part called "knob" isn't round.`).values, {
    prompt: `The part called "knob" isn't round.`,
  });
});

test('a prompt goes on over the lines nested or indented under it', () => {
  const text = lines(
    '- prompt: A steel bracket.',
    '  It is 3 mm thick.',
    '  - two 6 mm holes',
    '  * one slot, 20 long',
    '      The slot is centered.',
    '- model: sonnet',
  );
  assert.deepEqual(parsePromptFile(text).values, {
    prompt: 'A steel bracket.\nIt is 3 mm thick.\n- two 6 mm holes\n* one slot, 20 long\nThe slot is centered.',
    model: 'sonnet',
  });
});

test('a prompt may start on the line after its key', () => {
  const text = lines('- prompt:', '  A steel bracket.', '  It is 3 mm thick.');
  assert.deepEqual(parsePromptFile(text).values, { prompt: 'A steel bracket.\nIt is 3 mm thick.' });
});

test('a blank line inside a prompt is kept, one after it is not', () => {
  const text = lines('- prompt: A steel bracket.', '', '  It is 3 mm thick.', '', '', '- model: sonnet', '');
  assert.deepEqual(parsePromptFile(text).values, {
    prompt: 'A steel bracket.\n\nIt is 3 mm thick.',
    model: 'sonnet',
  });
});

test('the quotes around a prompt may open on one line and close on a later one', () => {
  const text = lines('- prompt: "A steel bracket,', '  3 mm thick, with an "L-shaped" slot."');
  assert.deepEqual(parsePromptFile(text).values, {
    prompt: 'A steel bracket,\n3 mm thick, with an "L-shaped" slot.',
  });
});

test('a line that is not indented ends the prompt', () => {
  const text = lines('- prompt: A plate.', 'This line is prose.', '  And so is this one.');
  assert.deepEqual(parsePromptFile(text).values, { prompt: 'A plate.' });
});

test('one image on the line of the key', () => {
  assert.deepEqual(parsePromptFile('- image: drawings/plate.png').values, { images: ['drawings/plate.png'] });
  assert.deepEqual(parsePromptFile('- image: "my drawings/plate top.png"').values, {
    images: ['my drawings/plate top.png'],
  });
});

test('images nested under the key, one on each line', () => {
  const text = lines(
    '- image:',
    '  - "drawings/plate top.png"',
    "  - 'drawings/plate-side.pdf'",
    '  - drawings/plate.svg',
    '',
    '  - "C:\\Projects\\sample\\sketches\\plate.3dm"',
    '  - D:/Projects/sample/sketches/plate.jpg',
    '  -',
    '  - ""',
  );
  assert.deepEqual(parsePromptFile(text), {
    values: {
      images: [
        'drawings/plate top.png',
        'drawings/plate-side.pdf',
        'drawings/plate.svg',
        'C:\\Projects\\sample\\sketches\\plate.3dm',
        'D:/Projects/sample/sketches/plate.jpg',
      ],
    },
    notes: [],
  });
});

test('an image on the line of the key and more nested under it', () => {
  const text = lines('- image: top.png', '  - side.png', '  - front.png');
  assert.deepEqual(parsePromptFile(text).values, { images: ['top.png', 'side.png', 'front.png'] });
});

test('a value of nothing but quoted names and commas is several images', () => {
  assert.deepEqual(parsePromptFile('- image: "a.png", "b.png"').values, { images: ['a.png', 'b.png'] });
  assert.deepEqual(parsePromptFile(`- image: "a b.png",'c.pdf' , \`d.svg\`,`).values, {
    images: ['a b.png', 'c.pdf', 'd.svg'],
  });
  const nested = lines('- images:', '  - "a.png", "b.png"', '  - c.png');
  assert.deepEqual(parsePromptFile(nested).values, { images: ['a.png', 'b.png', 'c.png'] });
});

test('any other comma belongs to the path', () => {
  assert.deepEqual(parsePromptFile('- image: a.png, b.png').values, { images: ['a.png, b.png'] });
  assert.deepEqual(parsePromptFile('- image: "plate, top view.png"').values, { images: ['plate, top view.png'] });
  assert.deepEqual(parsePromptFile('- image: "a.png", b.png').values, { images: ['a.png", b.png'] });
});

test('an image key with nothing under it names no image', () => {
  assert.deepEqual(parsePromptFile('- image:').values, { images: [] });
  assert.deepEqual(parsePromptFile('- image: ""').values, { images: [] });
});

test('output is kept as written; an empty one and stdout are left for the reader to decide', () => {
  assert.equal(parsePromptFile(BRACKET.replace(/- output: .*\n/, '')).values.output, undefined);
  assert.equal(parsePromptFile('- output:').values.output, '');
  assert.equal(parsePromptFile('- output: ""').values.output, '');
  assert.equal(parsePromptFile('- output: StdOut').values.output, 'StdOut');
});

test('an unknown key on a bullet gives one note with its line and is skipped', () => {
  const text = lines('# Plate', '', '- colour: red', '- model: sonnet', '- Made By: Jane Doe');
  assert.deepEqual(parsePromptFile(text), {
    values: { model: 'sonnet' },
    notes: [
      'line 3: the key "colour" is not known and is skipped.',
      'line 5: the key "Made By" is not known and is skipped.',
    ],
  });
});

test('a bullet whose text before the colon cannot be a key is not a property line', () => {
  const text = lines(
    '- just a remark',
    '- 3 mm: the thickness of the plate',
    '- "model": sonnet',
    '- C:\\Projects\\sample\\plate.png',
    '- a key that goes on for far too long to be one: sonnet',
    '- model: haiku',
  );
  assert.deepEqual(parsePromptFile(text), {
    values: { model: 'haiku' },
    notes: ['line 4: the key "C" is not known and is skipped.'],
  });
});

test('a key written twice: the later one wins, with a note', () => {
  const text = lines('- model: sonnet', '- image: a.png', '  - b.png', '- Model: opus5.5', '- images: c.png');
  assert.deepEqual(parsePromptFile(text), {
    values: { model: 'opus5.5', images: ['c.png'] },
    notes: [
      'line 4: "Model" is written again; this later one is used.',
      'line 5: "images" is written again; this later one is used.',
    ],
  });
});

test('output and list-file are one key, so the later of the two wins', () => {
  const text = lines('- output: first.md', '- list-file: second.md');
  const result = parsePromptFile(text);
  assert.deepEqual(result.values, { output: 'second.md' });
  assert.equal(result.notes.length, 1);
});

test('lines nested under any other key are skipped with one note', () => {
  const text = lines('- model:', '  - sonnet', '  - haiku', '- output: plate.md', '  more text', '- effort: low');
  assert.deepEqual(parsePromptFile(text), {
    values: { model: '', output: 'plate.md', effort: 'low' },
    notes: [
      'line 2: only "image" and "prompt" take lines under them; what is nested here is skipped.',
      'line 5: only "image" and "prompt" take lines under them; what is nested here is skipped.',
    ],
  });
});

test('block quotes, rules and code fence lines are skipped; what a fence holds is read', () => {
  const text = lines(
    '---',
    'title: Plate',
    '---',
    '> - model: haiku',
    '> prompt: Not this one.',
    '***',
    '```text',
    '- model: sonnet',
    '- image: plate.png',
    '```',
    '~~~',
    '- effort: low',
    '~~~',
    '___',
  );
  assert.deepEqual(parsePromptFile(text), {
    values: { model: 'sonnet', images: ['plate.png'], effort: 'low' },
    notes: [],
  });
});

test('properties nested under a plain bullet are read', () => {
  const text = lines('- Settings', '  - ai-tool: claude', '  - model: sonnet', '- Files', '    - image: plate.png');
  assert.deepEqual(parsePromptFile(text).values, { aiTool: 'claude', model: 'sonnet', images: ['plate.png'] });
});

test('Windows line ends, a byte order mark and tabs are no problem', () => {
  const text = `\uFEFF# Plate\r\n\r\n- model: sonnet\r\n- image:\r\n\t- top.png\r\n\t- side.png\r\n- prompt: A plate.\r\n\tIt is 5 thick.\r\n`;
  assert.deepEqual(parsePromptFile(text), {
    values: { model: 'sonnet', images: ['top.png', 'side.png'], prompt: 'A plate.\nIt is 5 thick.' },
    notes: [],
  });
});

test('an empty file gives nothing', () => {
  assert.deepEqual(parsePromptFile(''), { values: {}, notes: [] });
  assert.deepEqual(parsePromptFile('# Only a header\n\nAnd a sentence.\n'), { values: {}, notes: [] });
});

// ---- the folder ---------------------------------------------------------------

const WINDOWS = { cwd: 'C:\\Work', homedir: 'C:\\Users\\demo-user', platform: 'win32' };
const POSIX = { cwd: '/work', homedir: '/home/demo-user', platform: 'linux' };

test('a relative path starts at the config folder, not at the current folder', () => {
  const posix = readConfigFolder('/jobs/bracket', {
    ...POSIX,
    fs: fakeFs('linux', { '/jobs/bracket/prompt.md': BRACKET }),
  });
  assert.equal(posix.file, '/jobs/bracket/prompt.md');
  assert.equal(posix.folder, '/jobs/bracket');
  assert.deepEqual(posix.notes, []);
  assert.deepEqual(posix.config, {
    aiTool: 'claude',
    model: 'opus5.5',
    effort: 'extra',
    images: ['/jobs/bracket/drawings/bracket-top.png', '/jobs/bracket/drawings/bracket-side.png'],
    imagesWritten: ['drawings/bracket-top.png', 'drawings/bracket-side.png'],
    output: '/jobs/bracket/lists/bracket.md',
    prompt: 'A steel bracket, 3 mm thick, with two 6 mm holes.',
  });

  const windows = readConfigFolder('D:\\Jobs\\Bracket', {
    ...WINDOWS,
    fs: fakeFs('win32', { 'D:\\Jobs\\Bracket\\prompt.md': BRACKET }),
  });
  assert.equal(windows.file, 'D:\\Jobs\\Bracket\\prompt.md');
  assert.deepEqual(windows.config.images, [
    'D:\\Jobs\\Bracket\\drawings\\bracket-top.png',
    'D:\\Jobs\\Bracket\\drawings\\bracket-side.png',
  ]);
  assert.equal(windows.config.output, 'D:\\Jobs\\Bracket\\lists\\bracket.md');
});

test('a path may climb out of the config folder', () => {
  const text = lines('- image: "../../images/plate.png"', '- output: "../../lists/plate.md"');
  const result = readConfigFolder('/project/tests/configs/plate', {
    ...POSIX,
    fs: fakeFs('linux', { '/project/tests/configs/plate/prompt.md': text }),
  });
  assert.deepEqual(result.config.images, ['/project/tests/images/plate.png']);
  assert.equal(result.config.output, '/project/tests/lists/plate.md');
});

test('a full path is used as it is, and a tilde is the home folder', () => {
  const posixText = lines('- image:', '  - /data/plate.png', '  - ~/sketches/plate.svg', '- output: ~/lists/plate.md');
  const posix = readConfigFolder('/jobs/plate', { ...POSIX, fs: fakeFs('linux', { '/jobs/plate/prompt.md': posixText }) });
  assert.deepEqual(posix.config.images, ['/data/plate.png', '/home/demo-user/sketches/plate.svg']);
  assert.equal(posix.config.output, '/home/demo-user/lists/plate.md');

  const windowsText = lines(
    '- image:',
    '  - "E:\\Scans\\plate.png"',
    '  - ~\\sketches\\plate.svg',
    '  - ~/sketches/plate.pdf',
    '- output: "E:\\Lists\\plate.md"',
  );
  const windows = readConfigFolder('D:\\Jobs\\Plate', {
    ...WINDOWS,
    fs: fakeFs('win32', { 'D:\\Jobs\\Plate\\prompt.md': windowsText }),
  });
  assert.deepEqual(windows.config.images, [
    'E:\\Scans\\plate.png',
    'C:\\Users\\demo-user\\sketches\\plate.svg',
    'C:\\Users\\demo-user\\sketches\\plate.pdf',
  ]);
  assert.equal(windows.config.output, 'E:\\Lists\\plate.md');
});

test('on Windows both slashes work, in the paths and in the folder', () => {
  const text = lines('- image:', '  - drawings/views/top.png', '  - drawings\\views\\side.png', '  - E:/Scans/plate.png', '- output: lists/plate.md');
  const result = readConfigFolder('D:/Jobs/Plate', {
    ...WINDOWS,
    fs: fakeFs('win32', { 'D:\\Jobs\\Plate\\prompt.md': text }),
  });
  assert.equal(result.file, 'D:\\Jobs\\Plate\\prompt.md');
  assert.deepEqual(result.config.images, [
    'D:\\Jobs\\Plate\\drawings\\views\\top.png',
    'D:\\Jobs\\Plate\\drawings\\views\\side.png',
    'E:\\Scans\\plate.png',
  ]);
  assert.equal(result.config.output, 'D:\\Jobs\\Plate\\lists\\plate.md');
});

test('the config folder itself may be relative to the current folder, or start with a tilde', () => {
  const files = { '/work/jobs/plate/prompt.md': '- image: a.png', '/home/demo-user/jobs/plate/prompt.md': '- image: b.png' };
  const machine = { ...POSIX, fs: fakeFs('linux', files) };
  assert.deepEqual(readConfigFolder('jobs/plate', machine).config.images, ['/work/jobs/plate/a.png']);
  assert.deepEqual(readConfigFolder('./jobs/plate/', machine).config.images, ['/work/jobs/plate/a.png']);
  assert.deepEqual(readConfigFolder('~/jobs/plate', machine).config.images, ['/home/demo-user/jobs/plate/b.png']);
});

test('output left out, empty or stdout means standard output', () => {
  for (const line of ['', '- output:', '- output: ""', '- output: stdout', '- output: "StdOut"', '- output: STDOUT']) {
    const text = lines('- image: plate.png', line);
    const result = readConfigFolder('/jobs/plate', { ...POSIX, fs: fakeFs('linux', { '/jobs/plate/prompt.md': text }) });
    assert.equal(result.config.output, undefined, line);
  }
});

test('a prompt.md may leave everything but the image out', () => {
  const result = readConfigFolder('/jobs/plate', {
    ...POSIX,
    fs: fakeFs('linux', { '/jobs/plate/prompt.md': '- image: plate.png\n' }),
  });
  assert.deepEqual(result.config, {
    aiTool: undefined,
    model: undefined,
    effort: undefined,
    images: ['/jobs/plate/plate.png'],
    imagesWritten: ['plate.png'],
    output: undefined,
    prompt: undefined,
  });
});

test('a path that is itself a .md file is read as the prompt.md, and its folder is the base', () => {
  const machine = { ...POSIX, fs: fakeFs('linux', { '/jobs/plate/plate-job.MD': '- image: plate.png\n- output: plate.md' }) };
  const result = readConfigFolder('/jobs/plate/plate-job.MD', machine);
  assert.equal(result.file, '/jobs/plate/plate-job.MD');
  assert.equal(result.folder, '/jobs/plate');
  assert.deepEqual(result.config.images, ['/jobs/plate/plate.png']);
  assert.equal(result.config.output, '/jobs/plate/plate.md');
});

test('a folder without a prompt.md is a wrong call', () => {
  const machine = { ...POSIX, fs: fakeFs('linux', { '/jobs/plate/notes.md': '- image: plate.png' }) };
  usageFailure(() => readConfigFolder('/jobs/plate', machine), /^The config folder has no prompt\.md: \/jobs\/plate$/);
});

test('a config folder that is not there is a wrong call', () => {
  const machine = { ...POSIX, fs: fakeFs('linux', { '/jobs/plate/prompt.md': '' }) };
  usageFailure(() => readConfigFolder('/jobs/knob', machine), /^The config folder was not found: \/jobs\/knob$/);
  usageFailure(() => readConfigFolder('knob', machine), /^The config folder was not found: \/work\/knob$/);
});

test('a file that is not a .md file is a wrong call', () => {
  const machine = { ...POSIX, fs: fakeFs('linux', { '/jobs/plate/prompt.txt': '- image: plate.png' }) };
  usageFailure(
    () => readConfigFolder('/jobs/plate/prompt.txt', machine),
    /--config takes a folder that holds a prompt\.md, or a \.md file, and this is neither: \/jobs\/plate\/prompt\.txt/,
  );
});

test('notes name the file they are about', () => {
  const machine = { ...POSIX, fs: fakeFs('linux', { '/jobs/plate/prompt.md': '- image: plate.png\n- colour: red\n' }) };
  assert.deepEqual(readConfigFolder('/jobs/plate', machine).notes, [
    'prompt.md, line 2: the key "colour" is not known and is skipped.',
  ]);
});

test('on Windows the name of prompt.md is found in any case', () => {
  const result = readConfigFolder('D:\\Jobs\\Plate', {
    ...WINDOWS,
    fs: fakeFs('win32', { 'D:\\Jobs\\Plate\\Prompt.MD': '- image: plate.png' }),
  });
  assert.deepEqual(result.config.images, ['D:\\Jobs\\Plate\\plate.png']);
});

test('on this machine a real folder is read', { skip: process.platform !== 'win32' && 'the name is tried in another case, which only Windows allows' }, (t) => {
  const folder = path.join(tempDir(t), 'plate job');
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, 'PROMPT.md'), '- image: plate.png\n- output: lists/plate.md\n');

  const result = readConfigFolder(folder, { fs, cwd: os.tmpdir(), homedir: os.homedir(), platform: process.platform });
  assert.deepEqual(result.config.images, [path.join(folder, 'plate.png')]);
  assert.equal(result.config.output, path.join(folder, 'lists', 'plate.md'));
});

// ---- the folders of the test suite --------------------------------------------

const CONFIG_FILES = path.resolve(TOOL_DIR, '..', '..', 'tests', 'listModeling', 'configFiles');
const TEST_IMAGES = path.resolve(CONFIG_FILES, '..', 'images');
const TEST_OUTPUT = path.resolve(CONFIG_FILES, '..', 'outputFiles');

function readTestFolder(name) {
  return readConfigFolder(path.join(CONFIG_FILES, name), {
    fs,
    cwd: os.tmpdir(),
    homedir: os.homedir(),
    platform: process.platform,
  });
}

function assertTestFolder(result, { aiTool, model, effort, extensions }) {
  assert.deepEqual(result.notes, []);
  assert.equal(result.config.aiTool, aiTool);
  assert.equal(result.config.model, model);
  assert.equal(result.config.effort, effort);
  assert.deepEqual(result.config.images.map((image) => path.extname(image)), extensions);
  for (const image of result.config.images) {
    assert.equal(path.dirname(image), TEST_IMAGES);
    assert.ok(fs.existsSync(image), `the image is missing: ${image}`);
  }
  assert.equal(path.dirname(result.config.output), TEST_OUTPUT);
  assert.match(path.basename(result.config.output), /-list\.md$/);
}

test('the config folder of the real test reads as it should', () => {
  const result = readTestFolder('ideation');
  assertTestFolder(result, { aiTool: 'claude', model: 'opus5.5', effort: 'extra', extensions: ['.png'] });

  // The description is one long quoted line that holds quotes of its own. It must come
  // out letter for letter, without the pair that wraps it.
  const source = fs.readFileSync(result.file, 'utf8');
  const line = source.split(/\r?\n/).find((candidate) => candidate.startsWith('- prompt: "'));
  const written = line.slice('- prompt: "'.length, line.lastIndexOf('"'));
  assert.equal(result.config.prompt, written);
  assert.ok(written.length > 200);
  assert.ok(written.includes('"'), 'the quotes inside the description are gone');
});

test('the config folders with several views of one model read as they should', () => {
  const cube = readTestFolder('hollow-cube');
  assertTestFolder(cube, { aiTool: 'claude', model: 'sonnet', effort: 'medium', extensions: ['.png', '.3dm'] });
  assert.equal(cube.config.prompt, undefined);

  const views = readTestFolder('progress');
  assertTestFolder(views, { aiTool: 'claude', model: 'sonnet', effort: 'medium', extensions: ['.png', '.png', '.png'] });
  assert.equal(new Set(views.config.images).size, 3);
});

// The package that reads Rhino models is an optional dependency.
async function rhino3dmIsInstalled() {
  try {
    await import('rhino3dm');
    return true;
  } catch {
    return false;
  }
}

async function assertDryRunOfTestFolder(t, name, stagedFiles) {
  const expected = readTestFolder(name);
  const result = await runTool(t, ['--config', path.join(CONFIG_FILES, name), '--dry-run']);
  assert.equal(result.code, 0, result.err);
  assert.equal(result.err, '');
  assert.ok(result.out.includes(`Config:   ${expected.file}\n`));
  assert.ok(result.out.includes(`AI tool:  ${expected.config.aiTool} (from the prompt.md)\n`));
  assert.ok(result.out.includes(`Model:    ${expected.config.model} (from the prompt.md)\n`));
  assert.ok(result.out.includes(`Effort:   ${expected.config.effort} (from the prompt.md)\n`));
  expected.config.images.forEach((image, index) => {
    assert.ok(result.out.includes(`  ${index + 1}. ${image}\n`), image);
  });
  assert.ok(result.out.includes(`List:     ${expected.config.output}\n`));

  // Every image is staged under a plain name, and the folder is kept for the dry run.
  const [staging] = stagingFolders(result.tmpdir);
  assert.ok(result.out.includes(`Staging folder, kept for this dry run: ${staging}\n`));
  assert.equal(fs.readdirSync(staging).length, stagedFiles ?? expected.config.images.length);
}

test('--config with --dry-run prints what the test folders of pictures resolve to', async (t) => {
  await assertDryRunOfTestFolder(t, 'ideation');
  await assertDryRunOfTestFolder(t, 'progress');
});

test('--config with --dry-run prints what the test folder with a Rhino model resolves to', { skip: (await rhino3dmIsInstalled()) ? false : 'rhino3dm is not installed' }, async (t) => {
  // A picture, and a model that becomes four views.
  await assertDryRunOfTestFolder(t, 'hollow-cube', 5);
});

// ---- the config folder in a run -----------------------------------------------

function makeConfigFolder(t, text, samples = []) {
  const folder = tempDir(t);
  fs.writeFileSync(path.join(folder, 'prompt.md'), text);
  for (const name of samples) writeSample(folder, name);
  return folder;
}

const BRACKET_DRAWINGS = ['drawings/bracket-top.png', 'drawings/bracket-side.png'];

test('flags on the command line win over the values of the prompt.md', async (t) => {
  const folder = makeConfigFolder(t, BRACKET, BRACKET_DRAWINGS);
  const work = tempDir(t);

  const plain = await runTool(t, ['--config', folder, '--dry-run'], { cwd: work });
  assert.equal(plain.code, 0, plain.err);
  assert.match(plain.out, /^AI tool: {2}claude \(from the prompt\.md\)$/m);
  assert.ok(plain.out.includes(`  1. ${path.join(folder, 'drawings', 'bracket-top.png')}\n`));
  assert.ok(plain.out.includes(`  2. ${path.join(folder, 'drawings', 'bracket-side.png')}\n`));
  assert.ok(plain.out.includes(`List:     ${path.join(folder, 'lists', 'bracket.md')}\n`));
  assert.ok(plain.out.endsWith('Description from the person:\n  A steel bracket, 3 mm thick, with two 6 mm holes.\n'));

  const flagged = await runTool(
    t,
    ['-c', folder, '-a', 'copilot', '-m', 'haiku', '-e', 'low', '-i', 'other.png', '-l', 'mine.md', '-p', 'A knob.', '--dry-run'],
    { cwd: work, samples: ['other.png'] },
  );
  assert.equal(flagged.code, 0, flagged.err);
  assert.match(flagged.out, /^AI tool: {2}copilot \(from the command line\)$/m);
  assert.match(flagged.out, /^Model: {4}haiku \(from the command line\)$/m);
  assert.match(flagged.out, /^Effort: {3}low \(from the command line\)$/m);
  assert.ok(flagged.out.includes(`Inputs:\n  1. ${path.join(work, 'other.png')}\n`));
  assert.ok(!flagged.out.includes('  2. '), 'the images of the prompt.md were not replaced');
  assert.ok(flagged.out.includes(`List:     ${path.join(work, 'mine.md')}\n`));
  assert.ok(flagged.out.endsWith('Description from the person:\n  A knob.\n'));
});

test('one flag replaces one value; the rest still comes from the prompt.md', async (t) => {
  const folder = makeConfigFolder(t, BRACKET, BRACKET_DRAWINGS);
  const result = await runTool(t, ['--config', folder, '-e', 'high', '-l', 'stdout', '--dry-run']);
  assert.equal(result.code, 0, result.err);
  assert.match(result.out, /^AI tool: {2}claude \(from the prompt\.md\)$/m);
  assert.match(result.out, /^Model: {4}opus5\.5 \(from the prompt\.md\)$/m);
  assert.match(result.out, /^Effort: {3}high \(from the command line\)$/m);
  assert.match(result.out, /^List: {5}standard output$/m);
});

test('what the prompt.md leaves out comes from the saved settings', async (t) => {
  const home = tempDir(t);
  await runTool(t, ['-a', 'codex', '-m', 'saved-model', '-e', 'max'], { home });
  const folder = makeConfigFolder(t, lines('- model: sonnet', '- image: plate.png'), ['plate.png']);

  const result = await runTool(t, ['--config', folder, '--dry-run'], { home });
  assert.equal(result.code, 0, result.err);
  assert.match(result.out, /^AI tool: {2}codex \(from the saved settings\)$/m);
  assert.match(result.out, /^Model: {4}sonnet \(from the prompt\.md\)$/m);
  assert.match(result.out, /^Effort: {3}max \(from the saved settings\)$/m);
  assert.match(result.out, /^List: {5}standard output$/m);
  assert.match(result.out, /^Description from the person:\n {2}\(none\)\n$/m);
});

test('the notes of a prompt.md go to standard error and the run goes on', async (t) => {
  const folder = makeConfigFolder(t, lines('- ai-tool: claude', '- colour: red', '- image: plate.png', '- image: knob.png'), ['knob.png']);
  const result = await runTool(t, ['--config', folder, '--dry-run']);
  assert.equal(result.code, 0, result.err);
  assert.equal(
    result.err,
    'Note: prompt.md, line 2: the key "colour" is not known and is skipped.\n' +
      'Note: prompt.md, line 4: "image" is written again; this later one is used.\n',
  );
  assert.ok(result.out.includes(`Inputs:\n  1. ${path.join(folder, 'knob.png')}\n`));
  assert.ok(!result.out.includes('  2. '), 'the earlier image line was not replaced');
});

test('a bad word in a prompt.md stops the run and names the file', async (t) => {
  const folder = makeConfigFolder(t, lines('- ai-tool: claude', '- effort: silly', '- image: plate.png'));
  const result = await runTool(t, ['--config', folder, '--dry-run']);
  assert.equal(result.code, 2);
  assert.equal(result.out, '');
  assert.ok(result.err.includes(`Unknown effort "silly" in the prompt.md (${path.join(folder, 'prompt.md')}).`), result.err);
});

test('the timeout line of a prompt.md sets how long the AI call may take: seconds, or none for no limit', async (t) => {
  for (const [line, shown] of [
    ['- timeout: 1800', '1800 seconds'],
    ['- Timeout: "1800"', '1800 seconds'],
    ['- timeout: none', 'none, no limit'],
    ['- time-out: NONE', 'none, no limit'],
  ]) {
    const folder = makeConfigFolder(t, lines('- ai-tool: claude', line, '- image: plate.png'), ['plate.png']);
    const result = await runTool(t, ['--config', folder, '--dry-run']);
    assert.equal(result.code, 0, result.err);
    assert.ok(result.out.includes(`\nTimeout:  ${shown} (from the prompt.md)\n`), `${line}\n${result.out}`);
  }

  // Left out or empty, the default is used. --timeout wins over the line.
  const empty = makeConfigFolder(t, lines('- ai-tool: claude', '- timeout:', '- image: plate.png'), ['plate.png']);
  const byDefault = await runTool(t, ['--config', empty, '--dry-run']);
  assert.ok(byDefault.out.includes('\nTimeout:  900 seconds (the default)\n'), byDefault.out);
  const none = makeConfigFolder(t, lines('- ai-tool: claude', '- timeout: none', '- image: plate.png'), ['plate.png']);
  const flag = await runTool(t, ['--config', none, '--timeout', '60', '--dry-run']);
  assert.ok(flag.out.includes('\nTimeout:  60 seconds (from the command line)\n'), flag.out);
});

test('the process line of a prompt.md says how the parts are made; --process wins over it', async (t) => {
  for (const [line, shown, fit] of [
    ['- process: fdm', 'fdm', 'yes'],
    ['- Process: "RESIN"', 'resin', 'yes'],
    ['- process: none', 'none', 'no'],
  ]) {
    const folder = makeConfigFolder(t, lines('- ai-tool: claude', line, '- image: plate.png'), ['plate.png']);
    const result = await runTool(t, ['--config', folder, '--dry-run']);
    assert.equal(result.code, 0, result.err);
    assert.ok(result.out.includes(`\nProcess:  ${shown} (from the prompt.md)\n`), `${line}\n${result.out}`);
    assert.match(result.out, new RegExp(`^Fit text: ${fit}`, 'm'), line);
  }

  // Left out, the run names none. --process wins over the line.
  const plain = makeConfigFolder(t, lines('- ai-tool: claude', '- image: plate.png'), ['plate.png']);
  const byDefault = await runTool(t, ['--config', plain, '--dry-run']);
  assert.ok(byDefault.out.includes('\nProcess:  none (the default)\nFit text: no\n'), byDefault.out);
  const resin = makeConfigFolder(t, lines('- ai-tool: claude', '- process: resin', '- image: plate.png'), ['plate.png']);
  const flag = await runTool(t, ['--config', resin, '--process', 'none', '--dry-run']);
  assert.ok(flag.out.includes('\nProcess:  none (from the command line)\nFit text: no\n'), flag.out);
});

test('a process line that is not fdm, resin or none stops the run and names the file', async (t) => {
  for (const word of ['FDM printing', 'fff', 'sla', 'printed']) {
    const folder = makeConfigFolder(t, lines('- ai-tool: claude', `- process: ${word}`, '- image: plate.png'), ['plate.png']);
    const result = await runTool(t, ['--config', folder, '--dry-run']);
    assert.equal(result.code, 2, word);
    assert.equal(result.out, '');
    assert.ok(
      result.err.includes(`The process "${word.toLowerCase()}" in the prompt.md (${path.join(folder, 'prompt.md')}) cannot be used. Write fdm, resin or none.`),
      result.err,
    );
  }
});

test('a timeout line that is not seconds or none stops the run and names the file', async (t) => {
  for (const word of ['soon', '0', '-5', 'no limit']) {
    const folder = makeConfigFolder(t, lines('- ai-tool: claude', `- timeout: ${word}`, '- image: plate.png'), ['plate.png']);
    const result = await runTool(t, ['--config', folder, '--dry-run']);
    assert.equal(result.code, 2, word);
    assert.equal(result.out, '');
    assert.ok(
      result.err.includes(
        `The timeout "${word}" in the prompt.md (${path.join(folder, 'prompt.md')}) cannot be used. Write a number of seconds above 0, or none.`,
      ),
      result.err,
    );
  }
});

test('a prompt.md without an image needs one on the command line', async (t) => {
  const folder = makeConfigFolder(t, lines('- ai-tool: claude', '- prompt: A plate.'));

  const none = await runTool(t, ['--config', folder, '--dry-run']);
  assert.equal(none.code, 2);
  assert.ok(
    none.err.includes(`No image was given: the prompt.md names none (${path.join(folder, 'prompt.md')}), and none is on the command line.`),
    none.err,
  );

  const work = tempDir(t);
  const given = await runTool(t, ['--config', folder, 'plate.png', '--dry-run'], { cwd: work, samples: ['plate.png'] });
  assert.equal(given.code, 0, given.err);
  assert.ok(given.out.includes(`  1. ${path.join(work, 'plate.png')}\n`));
  assert.ok(given.out.endsWith('Description from the person:\n  A plate.\n'));
});

test('a config folder that is not there, or holds no prompt.md, is exit 2', async (t) => {
  const empty = tempDir(t);
  const missing = path.join(empty, 'not-here');

  const first = await runTool(t, ['--config', missing]);
  assert.equal(first.code, 2);
  assert.equal(first.err, `listModeling: The config folder was not found: ${missing}\n`);

  const second = await runTool(t, ['--config', empty, '--dry-run']);
  assert.equal(second.code, 2);
  assert.equal(second.err, `listModeling: The config folder has no prompt.md: ${empty}\n`);
  assert.equal(second.out, '');
});

test('a .md file may be given to --config directly', async (t) => {
  const folder = tempDir(t);
  const file = path.join(folder, 'plate job.md');
  fs.writeFileSync(file, lines('- ai-tool: gemini', '- image: plate.png', '- output: plate.md'));
  writeSample(folder, 'plate.png');

  const result = await runTool(t, ['--config', file, '--dry-run']);
  assert.equal(result.code, 0, result.err);
  assert.ok(result.out.includes(`Config:   ${file}\n`));
  assert.ok(result.out.includes(`  1. ${path.join(folder, 'plate.png')}\n`));
  assert.ok(result.out.includes(`List:     ${path.join(folder, 'plate.md')}\n`));
});

test('a prompt of several lines is shown line by line in the dry run', async (t) => {
  const folder = makeConfigFolder(t, lines('- ai-tool: claude', '- image: plate.png', '- prompt: A plate.', '  - 5 thick', '  - four holes'), ['plate.png']);
  const result = await runTool(t, ['--config', folder, '--dry-run']);
  assert.equal(result.code, 0, result.err);
  assert.ok(result.out.endsWith('Description from the person:\n  A plate.\n  - 5 thick\n  - four holes\n'));
});
