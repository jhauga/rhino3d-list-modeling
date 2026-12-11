import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { LAST_ANSWER_FILE, extractList, hasListShape, takeList } from '../src/answer.mjs';
import { EXIT, ToolError } from '../src/errors.mjs';
import { tempDir } from './helpers.mjs';

const lines = (...text) => text.join('\n');

const LIST = lines(
  '<!-- A plate with one hole. The thickness is an estimate. -->',
  '',
  '# Document',
  '',
  '- units: mm',
  '- layers:',
  '  - Plate: #808080',
  '',
  '# Element: BooleanDifference',
  '',
  '## Plate',
  '',
  '- LayerName: Plate',
  '- width: 120',
  '- height: 80',
  '- depth: 5',
  '',
  '## Hole',
  '',
  '- radius: 3',
  '- depth: through',
  '- actions: subtract',
  '',
);

// ---- the forms an answer comes in -------------------------------------------------

test('an answer that is the list and nothing else is taken as it is', () => {
  assert.equal(extractList(LIST), LIST);
});

test('an answer that is one fenced block loses the fence', () => {
  const body = LIST.trimEnd();
  assert.equal(extractList(`\`\`\`markdown\n${body}\n\`\`\``), LIST);
  assert.equal(extractList(`\`\`\`\n${body}\n\`\`\`\n`), LIST);
  assert.equal(extractList(`\n\n\`\`\`md\n${body}\n\`\`\`\n\n`), LIST);
  assert.equal(extractList(`~~~text\n${body}\n~~~`), LIST);
});

test('a longer fence may hold shorter fences, which stay in the list', () => {
  const inner = lines('# Element: Boolean', '', '## Plate', '', '```', '- width: 120', '```', '- height: 80');
  assert.equal(extractList(`\`\`\`\`markdown\n${inner}\n\`\`\`\``), `${inner}\n`);
});

test('a fence that is never closed runs to the end of the answer', () => {
  assert.equal(extractList(`\`\`\`markdown\n${LIST}`), LIST);
  assert.equal(extractList(`Here is the list.\n\n\`\`\`markdown\n${LIST}`), LIST);
});

test('among prose, the fenced block that is a list is taken', () => {
  const answer = lines('Here is the list for the plate:', '', '```markdown', LIST.trimEnd(), '```', '', 'I estimated the thickness. Let me know if it should change.');
  assert.equal(extractList(answer), LIST);
});

test('among several fenced blocks, the largest one that has the shape of a list is taken', () => {
  const small = lines('# Element: Boolean', '', '## Peg', '', '- radius: 2', '- depth: 4');
  const code = lines('const sizes = [120, 80, 5];', 'console.log(sizes);', '// a block that is much longer than either list, with no header and no property', `// ${'x'.repeat(LIST.length * 2)}`);
  const answer = lines('First a small part:', '', '```markdown', small, '```', '', 'Some code:', '', '```js', code, '```', '', 'And the full list:', '', '```markdown', LIST.trimEnd(), '```');
  assert.equal(extractList(answer), LIST);

  const smallFirst = lines('```markdown', LIST.trimEnd(), '```', '', 'and a smaller variant', '', '```markdown', small, '```');
  assert.equal(extractList(smallFirst), LIST);
});

test('fenced blocks that are not lists are passed over for a list written without a fence', () => {
  const answer = lines('The sizes, as I read them:', '', '```text', '120 by 80 by 5', '```', '', LIST.trimEnd());
  assert.equal(extractList(answer), LIST);
});

test('without a fence, the list starts at the first header, HTML comment or note line', () => {
  const body = LIST.trimEnd();
  assert.equal(extractList(lines('Here is the list.', '', body)), LIST);
  assert.equal(extractList(lines('Sure! I read the drawing as a flat plate.', 'It has one hole.', body)), LIST);

  const fromHeader = lines('# Element: Boolean', '', '## Peg', '', '- radius: 2');
  assert.equal(extractList(lines('A peg:', fromHeader)), `${fromHeader}\n`);

  const fromNote = lines('()-> NOTE: the depth is an estimate', '# Element: Boolean', '## Peg', '- radius: 2');
  assert.equal(extractList(lines('A peg:', '', fromNote)), `${fromNote}\n`);
});

test('what follows a list that has no fence stays with it', () => {
  const answer = lines(LIST.trimEnd(), '', 'The thickness is an estimate.');
  assert.equal(extractList(answer), `${answer}\n`);
});

// ---- line ends and the final newline ----------------------------------------------

test('the list has plain line ends, whatever the answer had', () => {
  const windows = LIST.replace(/\n/g, '\r\n');
  assert.equal(extractList(windows), LIST);
  assert.equal(extractList(`\`\`\`markdown\r\n${windows}\`\`\`\r\n`), LIST);
  assert.equal(extractList(LIST.replace(/\n/g, '\r')), LIST);
  assert.ok(!extractList(windows).includes('\r'));
});

test('the list ends with exactly one newline and starts at its first line', () => {
  const body = LIST.trimEnd();
  assert.equal(extractList(body), LIST);
  assert.equal(extractList(`${body}\n\n\n\n`), LIST);
  assert.equal(extractList(`${body}   \n \t \n`), LIST);
  assert.equal(extractList(`\n\n   \n${body}\n`), LIST);
  assert.equal(extractList(`\`\`\`markdown\n\n\n${body}\n\n\n\`\`\``), LIST);
});

test('a byte order mark at the start of the answer is dropped', () => {
  assert.equal(extractList(String.fromCharCode(0xfeff) + LIST), LIST);
});

test('blank lines and indentation inside the list are kept', () => {
  const list = lines('# Element: Boolean', '', '', '## Bracket', '', '- points:', '  - 0, 0', '  - 40, 0', '    - arc: 37, 17, 30, 20', '', '- depth: 5', '');
  assert.equal(extractList(list), list);
});

// ---- what is not a list -----------------------------------------------------------

test('a text has the shape of a list when it holds a header line and a key: value bullet', () => {
  assert.equal(hasListShape(LIST), true);
  assert.equal(hasListShape('# Element: Boolean\n- width: 10'), true);
  assert.equal(hasListShape('## Plate\n* width: 10'), true);
  assert.equal(hasListShape('### Plate\n  + width: 10'), true);

  assert.equal(hasListShape('# Element: Boolean\n\nA plate of 120 by 80.'), false);
  assert.equal(hasListShape('- width: 10\n- height: 6'), false);
  assert.equal(hasListShape('# Plate\n- just a remark'), false);
  assert.equal(hasListShape('# Plate\n- layers:'), false);
  assert.equal(hasListShape('#Plate\n- width: 10'), false);
  assert.equal(hasListShape('Plate\nwidth: 10'), false);
  assert.equal(hasListShape(''), false);
});

test('an answer that is prose holds no list', () => {
  assert.equal(extractList('I cannot read the picture. Could you send it again?'), null);
  assert.equal(extractList(''), null);
  assert.equal(extractList('   \n\n'), null);
  assert.equal(extractList('The plate is:\n- width: 120\n- height: 80'), null);
  assert.equal(extractList('# What I see\n\nA flat plate with one hole in it.'), null);
});

test('one fenced block that is not a list holds no list', () => {
  assert.equal(extractList('```text\n120 by 80 by 5\n```'), null);
  assert.equal(extractList('```\n```'), null);
});

// ---- failing a run ----------------------------------------------------------------

test('takeList gives the list of a good answer and writes no file', (t) => {
  const tmpdir = tempDir(t);
  assert.equal(takeList(`Here it is:\n\n\`\`\`markdown\n${LIST}\`\`\`\n`, { fs, tmpdir }), LIST);
  assert.deepEqual(fs.readdirSync(tmpdir), []);
});

test('an answer that is prose fails the run and is saved as it came', (t) => {
  const tmpdir = tempDir(t);
  const answer = 'I cannot open the file input-1.png.\r\nIs the path right?\r\n';
  const file = path.join(tmpdir, LAST_ANSWER_FILE);

  assert.throws(
    () => takeList(answer, { fs, tmpdir }),
    (error) => {
      assert.ok(error instanceof ToolError);
      assert.equal(error.exitCode, EXIT.failed);
      assert.equal(
        error.message,
        'The AI answered, but what it wrote is not a list: it holds no header line and no "key: value" line.\n' +
          `Its answer was saved to ${file}`,
      );
      return true;
    },
  );
  assert.equal(LAST_ANSWER_FILE, 'list-from-image-last-answer.txt');
  assert.equal(fs.readFileSync(file, 'utf8'), answer);
});

test('a later answer that is no list replaces the saved one', (t) => {
  const tmpdir = tempDir(t);
  assert.throws(() => takeList('first', { fs, tmpdir }));
  assert.throws(() => takeList('second', { fs, tmpdir }));
  assert.equal(fs.readFileSync(path.join(tmpdir, LAST_ANSWER_FILE), 'utf8'), 'second');
  assert.deepEqual(fs.readdirSync(tmpdir), [LAST_ANSWER_FILE]);
});

test('when the answer cannot be saved, the run still fails with exit 1 and says so', (t) => {
  const tmpdir = path.join(tempDir(t), 'not-here');
  assert.throws(
    () => takeList('no list', { fs, tmpdir }),
    (error) => {
      assert.equal(error.exitCode, EXIT.failed);
      assert.match(error.message, /is not a list: .*\nIts answer could not be saved to .*list-from-image-last-answer\.txt \(/);
      return true;
    },
  );
});
