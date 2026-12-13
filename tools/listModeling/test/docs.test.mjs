// The command's page in the documentation says what the command does. These tests fail
// when the two drift apart: an option that is not in the page's table, a table row for an
// option that does not exist, or a help text that leaves an option out.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { OPTION_NAMES, USAGE, helpText } from '../src/cli.mjs';
import { TOOL_DIR } from './helpers.mjs';

const PAGE = path.resolve(TOOL_DIR, '..', '..', 'docs', 'command-line.md');

// The text of one section of the page: from its heading to the next heading of that level.
function section(text, heading) {
  const start = text.indexOf(`\n${heading}\n`);
  assert.notEqual(start, -1, `the page has no section "${heading}"`);
  const level = heading.match(/^#+/)[0];
  const rest = text.slice(start + heading.length + 2);
  const end = rest.search(new RegExp(`^${level} `, 'm'));
  return end === -1 ? rest : rest.slice(0, end);
}

// The rows of the first table in a text, as their cells.
function tableRows(text) {
  return text
    .split(/\r?\n/)
    .filter((line) => line.startsWith('|'))
    .slice(2)
    .map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()));
}

test('every option of the command is in the option table of the page', () => {
  const options = section(fs.readFileSync(PAGE, 'utf8'), '## Options');
  const rows = tableRows(options);
  assert.ok(rows.length >= 10, 'the option table was not found');

  for (const { name, short } of OPTION_NAMES) {
    const row = rows.find((cells) => cells.join(' ').includes(`\`--${name}`));
    assert.ok(row, `the option table of docs/command-line.md does not name --${name}`);
    if (short) {
      assert.ok(row.join(' ').includes(`\`-${short}\``), `the row of --${name} does not name its short form -${short}`);
    }
  }
});

test('the option table names no option the command does not have', () => {
  const rows = tableRows(section(fs.readFileSync(PAGE, 'utf8'), '## Options'));
  const known = new Set(OPTION_NAMES.map(({ name }) => `--${name}`));
  const shorts = new Set(OPTION_NAMES.filter(({ short }) => short).map(({ short }) => `-${short}`));

  for (const [first] of rows) {
    for (const [, word] of first.matchAll(/`(--?[a-z][a-z-]*)/g)) {
      const ok = word.startsWith('--') ? known.has(word) : shorts.has(word);
      assert.ok(ok, `the option table names ${word}, which the command does not have`);
    }
  }
  // One row for each option, but for --output, which shares the row of --list-file.
  assert.equal(rows.length, OPTION_NAMES.length - 1);
});

test('the help names every option of the command', () => {
  const text = helpText('1.2.3');
  for (const { name, short } of OPTION_NAMES) {
    assert.ok(text.includes(`--${name}`), `the help does not name --${name}`);
    if (short) assert.ok(text.includes(`-${short}, --${name}`), `the help does not show -${short} beside --${name}`);
  }
});

test('the page shows the usage lines and the exit codes the command has', () => {
  const text = fs.readFileSync(PAGE, 'utf8');
  assert.ok(text.includes(`\`${USAGE.run}\``), 'the usage line of --run is not on the page');
  assert.ok(text.includes(`\`${USAGE.new}\``), 'the usage line of --new is not on the page');

  const codes = tableRows(section(text, '## Exit codes')).map(([code]) => code);
  assert.deepEqual(codes, ['`0`', '`1`', '`2`', '`3`']);
});

test('the page of the command holds no template syntax and no dash but the hyphen', () => {
  const text = fs.readFileSync(PAGE, 'utf8');
  assert.doesNotMatch(text, /\{\{|\{%/, 'a doubled brace would be read as a template by the site');
  // The two long dashes, by their numbers, so that this file holds none itself.
  const longDashes = new RegExp(`[${String.fromCharCode(0x2013, 0x2014)}]`);
  assert.doesNotMatch(text, longDashes, 'the page holds an en dash or an em dash');
});
