// No text of the repository names the thread plug-in that resolve runs once used: a run
// refuses every command of a plug-in that does not ship with Rhino, by a general test, and
// threads follow the 3d-printing skill. This test reads the documentation, the AI texts,
// the code of the tool and of the driver inside Rhino, the tests, the resolve example and
// the two skills. The changelog and the plans in .claude/prompts are history: not read.
//
// The name is put together here from its parts, so this file does not hold it either.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { TOOL_DIR } from './helpers.mjs';

const REPOSITORY = path.resolve(TOOL_DIR, '..', '..');
const NAME = new RegExp(['bolt', 'gen'].join(''), 'i');

// Folders and files to read, from the root of the repository.
const PLACES = [
  'README.md',
  'docs',
  'tools/listModeling/prompts',
  'tools/listModeling/src',
  'tools/listModeling/rhino',
  'tools/listModeling/test',
  'tests/resolve',
  '.claude/skills/3d-printing',
  '.claude/skills/rhino3d-modeling',
];

// Folders git ignores, which hold models and prompts made on this machine.
const SKIPPED = new Set(['built', 'ported', 'node_modules', '_site', '__pycache__']);
const TEXT = /\.(md|mjs|js|cjs|py|json|ya?ml|ps1|txt|html|css|scss)$/i;

function textFiles(place, found = []) {
  const full = path.join(REPOSITORY, place);
  if (!fs.existsSync(full)) return found;
  if (fs.statSync(full).isFile()) {
    if (TEXT.test(full)) found.push(full);
    return found;
  }
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIPPED.has(entry.name)) textFiles(path.join(place, entry.name), found);
    } else if (TEXT.test(entry.name)) {
      found.push(path.join(full, entry.name));
    }
  }
  return found;
}

test('no text of the repository names the thread plug-in resolve runs once used', () => {
  const files = PLACES.flatMap((place) => textFiles(place));
  assert.ok(files.length > 100, `only ${files.length} files were read`);
  const naming = [];
  for (const file of files) {
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    lines.forEach((line, index) => {
      if (NAME.test(line)) naming.push(`${path.relative(REPOSITORY, file).split(path.sep).join('/')}:${index + 1}`);
    });
  }
  assert.deepEqual(naming, [], `these lines name the plug-in:\n${naming.join('\n')}`);
});
