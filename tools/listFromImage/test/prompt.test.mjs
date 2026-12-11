import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { EXIT, ToolError } from '../src/errors.mjs';
import { classifyInputs, stageInputs } from '../src/inputs.mjs';
import { CLOSING_LINE, EXAMPLE_FILES, TOOL_DIR, buildPrompt, loadReference, referenceSections } from '../src/prompt.mjs';
import { SAMPLES, makePdf, runTool, stagingFolders, tempDir, writeSample } from './helpers.mjs';

const REPOSITORY = path.resolve(TOOL_DIR, '..', '..');
const readPlain = (file) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

const reference = loadReference({ fs });

// Stages sample files of the given names for an AI tool that reads PDF, with no converter.
function stageSamples(t, names, options = {}) {
  const folder = tempDir(t);
  const files = names.map((name) => (typeof name === 'string' ? writeSample(folder, name) : writeSample(folder, name[0], name[1])));
  const staging = stageInputs(classifyInputs(files, { fs }), {
    fs,
    tmpdir: tempDir(t),
    findProgram: () => null,
    runProgram: () => ({ ok: false, message: 'no program should have been started' }),
    aiTool: 'claude',
    canReadPdf: true,
    ...options,
  });
  return { folder, files, staging };
}

function count(text, part) {
  return text.split(part).length - 1;
}

// ---- the guide ----------------------------------------------------------------

test('the guide holds no em dash, no en dash and no other character outside plain ASCII', () => {
  const guide = fs.readFileSync(path.join(TOOL_DIR, 'prompts', 'guide.md'), 'utf8');
  const lines = guide.split('\n');
  lines.forEach((line, index) => {
    for (const character of line) {
      const code = character.codePointAt(0);
      const where = `prompts/guide.md line ${index + 1}`;
      assert.notEqual(code, 0x2014, `${where} holds an em dash`);
      assert.notEqual(code, 0x2013, `${where} holds an en dash`);
      assert.ok(code === 0x09 || (code >= 0x20 && code <= 0x7e), `${where} holds the character U+${code.toString(16).toUpperCase().padStart(4, '0')}`);
    }
  });
});

test('the guide is written for any object: it names no file, no folder and no person', () => {
  const guide = fs.readFileSync(path.join(TOOL_DIR, 'prompts', 'guide.md'), 'utf8');
  assert.doesNotMatch(guide, /[A-Za-z]:[\\/]/, 'the guide holds a path with a drive letter');
  assert.doesNotMatch(guide, /\.(png|jpe?g|gif|webp|svg|pdf|3dm)\b/i, 'the guide names a file');
  assert.doesNotMatch(guide, /\/(home|Users)\//, 'the guide holds a home folder');
});

test('every key, shape and action the guide names is in the syntax reference', () => {
  const guide = fs.readFileSync(path.join(TOOL_DIR, 'prompts', 'guide.md'), 'utf8');
  const named = [...guide.matchAll(/`([^`]+)`/g)].map((match) => match[1]);
  assert.ok(named.length > 15, 'the guide names hardly anything in backticks');

  for (const term of new Set(named)) {
    // A worked number, such as an arithmetic value, is an illustration and not a name.
    if (/^[(\d.]/.test(term)) continue;
    assert.ok(reference.syntax.includes(term), `the guide names \`${term}\`, which the syntax reference does not hold`);
  }
});

// ---- what every prompt holds ----------------------------------------------------

test('the reference is read from the repository the tool sits in', () => {
  assert.equal(reference.guide, readPlain(path.join(TOOL_DIR, 'prompts', 'guide.md')));
  assert.equal(reference.syntax, readPlain(path.join(REPOSITORY, 'docs', 'syntax.md')));
  assert.deepEqual(EXAMPLE_FILES, ['bracket.md', 'plate-with-feet.md', 'knob-and-spring.md']);
  assert.deepEqual(
    reference.examples,
    EXAMPLE_FILES.map((name) => ({ name, text: readPlain(path.join(REPOSITORY, 'examples', name)) })),
  );
  assert.ok(reference.syntax.length > 40000, 'the syntax reference is much shorter than it was');
});

test('the prompt holds the guide, the whole syntax reference and the three examples, in that order', (t) => {
  const { staging } = stageSamples(t, ['top.png']);
  const prompt = buildPrompt({ reference, staging, description: 'A plate.' });

  const guide = `<guide>\n${reference.guide.trimEnd()}\n</guide>`;
  const syntax = `<syntax_reference>\n${reference.syntax.trimEnd()}\n</syntax_reference>`;
  const examples = reference.examples.map((example) => `<example_list file="${example.name}">\n${example.text.trimEnd()}\n</example_list>`);

  const places = [guide, syntax, ...examples, '<inputs>', '<description_from_the_person>', CLOSING_LINE].map((part) => {
    assert.equal(count(prompt, part), 1, `not exactly once in the prompt: ${part.slice(0, 60)}`);
    return prompt.indexOf(part);
  });
  assert.deepEqual(places, [...places].sort((a, b) => a - b), 'the parts are not in order');
  assert.equal(places[0], 0, 'the prompt does not start with the guide');
  assert.ok(prompt.endsWith(`\n\n${CLOSING_LINE}\n`), 'the prompt does not end with the closing line');
});

test('the parts that never change are the same in every prompt', (t) => {
  const first = buildPrompt({ reference, staging: stageSamples(t, ['a.png']).staging, description: 'A plate.' });
  const second = buildPrompt({ reference, staging: stageSamples(t, ['b.jpg', 'c.pdf']).staging, description: '' });
  const fixed = referenceSections(reference);
  assert.ok(first.startsWith(`${fixed}\n\n<inputs>\n`));
  assert.ok(second.startsWith(`${fixed}\n\n<inputs>\n`));
});

test('reference files with Windows line ends or a byte order mark come out plain', (t) => {
  const root = tempDir(t);
  const toolDir = path.join(root, 'tools', 'listFromImage');
  const mark = String.fromCharCode(0xfeff);
  writeSample(toolDir, 'prompts/guide.md', `${mark}# Guide\r\n\r\nWrite a list.\r\n`);
  writeSample(root, 'docs/syntax.md', '# List Syntax\r\n\r\n- key: value\r\n');
  for (const name of EXAMPLE_FILES) writeSample(root, `examples/${name}`, `# Element: Boolean\r\n\r\n## ${name}\r\n`);

  const loaded = loadReference({ fs, toolDir });
  assert.equal(loaded.guide, '# Guide\n\nWrite a list.\n');
  assert.equal(loaded.syntax, '# List Syntax\n\n- key: value\n');
  assert.deepEqual(loaded.examples.map((example) => example.text), EXAMPLE_FILES.map((name) => `# Element: Boolean\n\n## ${name}\n`));
});

test('a missing syntax reference, guide or example is a clear exit 1 that names the file', (t) => {
  const root = tempDir(t);
  const toolDir = path.join(root, 'tools', 'listFromImage');
  const fill = () => {
    writeSample(toolDir, 'prompts/guide.md', '# Guide\n');
    writeSample(root, 'docs/syntax.md', '# List Syntax\n');
    for (const name of EXAMPLE_FILES) writeSample(root, `examples/${name}`, '# Element: Boolean\n');
  };
  const fails = (file, what) => {
    fill();
    fs.rmSync(file);
    assert.throws(
      () => loadReference({ fs, toolDir }),
      (error) => {
        assert.ok(error instanceof ToolError);
        assert.equal(error.exitCode, EXIT.failed);
        assert.equal(
          error.message,
          `${what} was not found: ${file}\n` +
            'listFromImage reads it from the repository it is part of. Run the tool from a complete copy of the repository.',
        );
        return true;
      },
    );
  };

  fails(path.join(root, 'docs', 'syntax.md'), 'The syntax reference');
  fails(path.join(toolDir, 'prompts', 'guide.md'), 'The guide for the AI');
  fails(path.join(root, 'examples', 'plate-with-feet.md'), 'The example list plate-with-feet.md');
});

// ---- the inputs -----------------------------------------------------------------

test('each staged file is named once, by its path in the staging folder', (t) => {
  const { staging } = stageSamples(t, ['top view.png', 'side.jpg', 'sheet.pdf', 'detail.gif']);
  const prompt = buildPrompt({ reference, staging, description: '' });

  const staged = fs.readdirSync(staging.folder);
  assert.equal(staged.length, 4);
  for (const name of staged) {
    assert.equal(count(prompt, path.join(staging.folder, name)), 1, name);
    assert.equal(count(prompt, name), 1, name);
  }
  assert.ok(prompt.includes(`Input 1: "top view.png", a PNG picture.\n  File: ${path.join(staging.folder, 'input-1.png')}\n`));
  assert.ok(prompt.includes(`Input 2: "side.jpg", a JPEG picture.\n  File: ${path.join(staging.folder, 'input-2.jpg')}\n`));
  assert.ok(prompt.includes(`Input 3: "sheet.pdf", a PDF document of 1 page.\n  File: ${path.join(staging.folder, 'input-3.pdf')}\n`));
  assert.ok(prompt.includes(`Input 4: "detail.gif", a GIF picture.\n  File: ${path.join(staging.folder, 'input-4.gif')}\n`));
});

test('the prompt holds no path outside the staging folder', (t) => {
  const { folder, staging } = stageSamples(t, ['top.png', 'plate.svg', 'sheet.pdf']);
  const prompt = buildPrompt({ reference, staging, description: 'A plate.' });

  // Nothing of where the person keeps the files, only their names.
  assert.ok(!prompt.includes(folder), 'the folder of the originals is in the prompt');
  assert.ok(!prompt.includes(path.basename(folder)));

  // Every full path in the run's own parts starts at the staging folder.
  const own = prompt.slice(prompt.indexOf('<inputs>'));
  const fullPaths = own.match(/(?:[A-Za-z]:\\|\/(?:tmp|var|home|Users)\/)[^\s"<]*/g) ?? [];
  assert.ok(fullPaths.length >= 2);
  for (const found of fullPaths) assert.ok(found.startsWith(staging.folder), found);
});

test('several inputs are said to be one object; one input is not counted', (t) => {
  const one = buildPrompt({ reference, staging: stageSamples(t, ['top.png']).staging, description: '' });
  assert.ok(one.includes('<inputs>\nInputs\n\nThe input below shows the object to model.\nOpen the file named below with your file reading tool before you answer.\n\nInput 1: '));

  const three = buildPrompt({ reference, staging: stageSamples(t, ['a.png', 'b.png', 'c.png']).staging, description: '' });
  assert.ok(
    three.includes(
      '<inputs>\nInputs\n\nThe 3 inputs below show one object, from different sides or in different forms. They are never different objects.\n' +
        'Open every file named below with your file reading tool before you answer.\n\nInput 1: ',
    ),
  );
});

test('the source of an SVG is in the prompt whole, under its own title', (t) => {
  const drawing = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80">\r\n  <rect width="120" height="80"/>\r\n  <text>5 thick &amp; flat</text>\r\n</svg>\r\n';
  const { staging } = stageSamples(t, ['top.png', ['plate.svg', drawing]]);
  const prompt = buildPrompt({ reference, staging, description: '' });

  assert.ok(prompt.includes('Input 2: "plate.svg", an SVG drawing. It is given as text only: its source follows below, and the numbers in it are exact.\n'));
  assert.ok(
    prompt.includes(
      'Source of input 2, the SVG drawing "plate.svg":\n<svg_source>\n' +
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80">\n  <rect width="120" height="80"/>\n  <text>5 thick &amp; flat</text>\n</svg>\n' +
        '</svg_source>\n</inputs>',
    ),
  );
  // Only the picture has a file to open.
  assert.equal(count(prompt.slice(prompt.indexOf('<inputs>')), '  File: '), 1);
});

test('an SVG with a picture of it names the picture and still gives the source', (t) => {
  const { staging } = stageSamples(t, ['plate.svg'], {
    findProgram: (name) => (name === 'magick' ? '/usr/bin/magick' : null),
    runProgram: (program, args, options) => {
      fs.writeFileSync(path.join(options.cwd, 'input-1.png'), SAMPLES['.png']);
      return { ok: true, message: '' };
    },
  });
  const prompt = buildPrompt({ reference, staging, description: '' });
  assert.ok(
    prompt.includes(
      'Input 1: "plate.svg", an SVG drawing. Its source follows below as text, and the numbers in it are exact. The file is the same drawing as a picture.\n' +
        `  File: ${path.join(staging.folder, 'input-1.png')}\n`,
    ),
  );
  assert.ok(prompt.includes('Source of input 1, the SVG drawing "plate.svg":\n<svg_source>\n<svg '));
});

test('an input that is text only gives no instruction to open a file', (t) => {
  const { staging } = stageSamples(t, ['plate.svg']);
  const prompt = buildPrompt({ reference, staging, description: '' });
  const own = prompt.slice(prompt.indexOf('<inputs>'));
  assert.ok(!own.includes('file reading tool'));
  assert.ok(!own.includes('  File: '));
});

test('a PDF says how many pages it has, and a longer one that every page is to be read', (t) => {
  const { staging } = stageSamples(t, [['one.pdf', makePdf(1)], ['many.pdf', makePdf(14)]]);
  const prompt = buildPrompt({ reference, staging, description: '' });
  assert.ok(prompt.includes('Input 1: "one.pdf", a PDF document of 1 page.\n  File: '));
  assert.ok(
    prompt.includes(
      'Input 2: "many.pdf", a PDF document of 14 pages. Read every page; if your tool takes a range of pages, read range after range until you have them all.\n  File: ',
    ),
  );
});

test('a PDF given as pictures names one file for each page', (t) => {
  const { staging } = stageSamples(t, [['sheets.pdf', makePdf(2)]], {
    aiTool: 'codex',
    canReadPdf: false,
    findProgram: (name) => (name === 'pdftoppm' ? '/usr/bin/pdftoppm' : null),
    runProgram: (program, args, options) => {
      for (const name of ['input-1-page-1.png', 'input-1-page-2.png']) fs.writeFileSync(path.join(options.cwd, name), SAMPLES['.png']);
      return { ok: true, message: '' };
    },
  });
  const prompt = buildPrompt({ reference, staging, description: '' });
  assert.ok(
    prompt.includes(
      'Input 1: "sheets.pdf", a PDF document of 2 pages, given here as one picture for each page.\n' +
        `  File: ${path.join(staging.folder, 'input-1-page-1.png')}\n` +
        `  File: ${path.join(staging.folder, 'input-1-page-2.png')}\n`,
    ),
  );
});

test('for an AI tool that attaches the files, they are named without a path', (t) => {
  const { staging } = stageSamples(t, ['top.png', 'side.png']);
  const prompt = buildPrompt({ reference, staging, description: '', files: 'attached' });

  assert.ok(prompt.includes('The files are attached to this message. Look at every one of them before you answer.\n'));
  assert.ok(prompt.includes('Input 1: "top.png", a PNG picture.\n  File: input-1.png\n'));
  assert.ok(prompt.includes('Input 2: "side.png", a PNG picture.\n  File: input-2.png\n'));
  assert.ok(!prompt.includes(staging.folder));
  assert.ok(!prompt.includes('file reading tool'));

  const single = buildPrompt({ reference, staging: stageSamples(t, ['top.png']).staging, description: '', files: 'attached' });
  assert.ok(single.includes('The file is attached to this message. Look at it before you answer.\n'));
});

test('a file name with a quote or a line break in it is put on one line', () => {
  const staging = {
    folder: path.join('staging', 'folder'),
    inputs: [{ number: 1, name: 'plate "A"\nrevised.png', kind: 'picture', label: 'PNG picture', article: 'a', files: [{ name: 'input-1.png', what: 'the picture' }] }],
  };
  const prompt = buildPrompt({ reference, staging, description: '' });
  assert.ok(prompt.includes('Input 1: "plate A revised.png", a PNG picture.\n'));
});

// ---- the description --------------------------------------------------------------

test('the description of the person is in the prompt word for word, with the rule that it wins', (t) => {
  const description = 'A steel bracket, 3 mm thick, with an "L-shaped" slot.\n  - two holes of 6 mm, 10 from the edge\n\nIt isn\'t symmetric: the long leg is 40, the short one 25.5.';
  const { staging } = stageSamples(t, ['top.png']);
  const prompt = buildPrompt({ reference, staging, description });

  assert.ok(
    prompt.endsWith(
      `<description_from_the_person>\nDescription from the person\n\n${description}\n</description_from_the_person>\n\n` +
        'The sizes and facts in that description win over what a picture seems to show.\n\n' +
        `${CLOSING_LINE}\n`,
    ),
  );
  assert.equal(count(prompt, description), 1);
});

test('without a description the prompt says so and leaves the rule out', (t) => {
  const { staging } = stageSamples(t, ['top.png']);
  for (const description of ['', '   \n  ']) {
    const prompt = buildPrompt({ reference, staging, description });
    assert.ok(
      prompt.endsWith(
        '<description_from_the_person>\nDescription from the person\n\nThe person gave no description. Work from the inputs alone.\n</description_from_the_person>\n\n' +
          `${CLOSING_LINE}\n`,
      ),
    );
    assert.ok(!prompt.includes('win over what a picture seems to show'));
  }
});

test('a description with Windows line ends is sent with plain ones', (t) => {
  const { staging } = stageSamples(t, ['top.png']);
  const prompt = buildPrompt({ reference, staging, description: 'A plate.\r\n5 thick.\r\n' });
  assert.ok(prompt.includes('Description from the person\n\nA plate.\n5 thick.\n</description_from_the_person>'));
  assert.ok(!prompt.includes('\r'));
});

// ---- the prompt in a run ------------------------------------------------------------

test('a dry run prints the prompt before the facts of the run', async (t) => {
  const result = await runTool(t, ['top.png', 'plate.svg', '-a', 'claude', '-p', 'A plate, 5 thick.', '--dry-run'], {
    samples: ['top.png', 'plate.svg'],
  });
  assert.equal(result.code, 0, result.err);

  const [staging] = stagingFolders(result.tmpdir);
  const rule = '-'.repeat(72);
  const start = result.out.indexOf(`${rule}\n`);
  const end = result.out.lastIndexOf(`\n${rule}\n`);
  assert.ok(start > 0 && end > start, 'the prompt is not set between two rules');

  const prompt = `${result.out.slice(start + rule.length + 1, end)}\n`;
  assert.equal(
    result.out.slice(0, start),
    `Dry run: nothing is sent and no AI tool is started.\n\nThe prompt that would be sent (${prompt.length} characters):\n`,
  );
  assert.ok(prompt.startsWith('<guide>\n# Writing a List Modeling list\n'));
  assert.ok(prompt.includes(reference.syntax.trimEnd()));
  assert.ok(prompt.includes(`Input 1: "top.png", a PNG picture.\n  File: ${path.join(staging, 'input-1.png')}\n`));
  assert.ok(prompt.includes('Source of input 2, the SVG drawing "plate.svg":\n<svg_source>\n'));
  assert.ok(prompt.includes('Description from the person\n\nA plate, 5 thick.\n</description_from_the_person>'));
  assert.ok(prompt.endsWith(`${CLOSING_LINE}\n`));

  // The short facts come after the prompt, so they are what is left in view.
  assert.ok(result.out.slice(end).startsWith(`\n${rule}\n\nAI tool:  claude (from the command line)\n`));
  assert.ok(result.out.endsWith('Description from the person:\n  A plate, 5 thick.\n'));
});

test('a run stops with exit 1 when the syntax reference is missing, and stages nothing', async (t) => {
  const root = tempDir(t);
  const toolDir = path.join(root, 'tools', 'listFromImage');
  writeSample(toolDir, 'prompts/guide.md', '# Guide\n');

  const result = await runTool(t, ['top.png', '-a', 'claude', '--dry-run'], { samples: ['top.png'], overrides: { toolDir } });
  assert.equal(result.code, 1);
  assert.equal(result.out, '');
  assert.equal(
    result.err,
    `listFromImage: The syntax reference was not found: ${path.join(root, 'docs', 'syntax.md')}\n` +
      'listFromImage reads it from the repository it is part of. Run the tool from a complete copy of the repository.\n',
  );
  assert.deepEqual(fs.readdirSync(result.tmpdir), []);
});
