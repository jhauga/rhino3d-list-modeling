// A report with entries only reads, asks and records as 0.0.0-alpha.3.5.1 did: the prompts, the
// answers kept, the record and the lists of a run are the same, byte for byte, as those the
// 3.5.1 tool wrote for the same run (test/fixtures/resolve-3-5-1, written by this file run in a
// copy of that version, with _LIST_MODELING_WRITE_FIXTURE naming the folder to write).
//
// Only what changes from one machine or one moment to the next is written alike: the folder of
// the run, and the seconds an AI call took. Two things later versions changed on purpose are
// written alike as well before a text is compared: the syntax reference inside a prompt, which
// grows with the syntax, and the one line of a prompt that asks for no render materials.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { checkerPath } from '../src/check.mjs';
import { MATERIALS_LINES } from '../src/prompt.mjs';
import { findProgram } from '../src/spawn.mjs';
import { TOOL_DIR, runWithFake, tempDir, writeSample } from './helpers.mjs';

const FIXTURE = path.join(TOOL_DIR, 'test', 'fixtures', 'resolve-3-5-1');
const FAKE_RHINO = path.join(TOOL_DIR, 'test', 'fakes', 'fake-rhino-resolve.mjs');
const NOW = () => new Date(2026, 0, 15, 9, 30, 0);
const STAMP = '2026-01-15-093000';

const DOTNET = findProgram('dotnet', { env: process.env, platform: process.platform });
const withChecker = { skip: DOTNET !== null && fs.existsSync(checkerPath()) ? false : 'the checker is not built: dotnet build tools/listCheck/ListCheck.csproj -c Release' };

const LIST = (name, width = 1.03) => `# Document\n\n- units: in\n\n# Element: Boolean\n\n## ${name}\n\n- LayerName: Parts\n- width: ${width}\n- height: 1\n- depth: 1\n`;
const answer = (part, said, list) => `Here are the lists.\n<said>\n- ${said}\n</said>\n<list part="${part}">\n${list.trimEnd()}\n</list>\n`;

const REPORT = [
  '# Assembly Report',
  '',
  '- assembly: assembly.3dm',
  '- goal: Every printed part fits the parts it touches.',
  '- printed parts:',
  '  - parts/mount.3dm: pla',
  '  - parts/housing.3dm: petg',
  '',
  '- master: parts/mount.3dm',
  '  - issue: the wall is longer',
  '  - affected parts:',
  '    - housing.3dm',
  '',
  '## Housing',
  '',
  '- master: parts/housing.3dm',
  '  - issue: the corner blocks are missing',
  '',
].join('\n');

// Everything the run wrote that a person or a later run reads, as text, with the folder of the
// run and the seconds of a call written alike.
function written(folder, tmpdir) {
  const found = {};
  const same = (text) =>
    text
      .split(folder).join('<folder>')
      .split(folder.replace(/\\/g, '/')).join('<folder>')
      .split(tmpdir).join('<tmp>')
      .split(tmpdir.replace(/\\/g, '/')).join('<tmp>')
      .replace(/list-modeling-resolve-views-[A-Za-z0-9]+/g, 'list-modeling-resolve-views-<n>')
      .replace(/\b\d+ seconds?\b/g, 'N seconds');
  const record = path.join(folder, 'resolved', STAMP);
  for (const name of fs.readdirSync(record).filter((one) => /\.(md|json)$/.test(one)).sort()) found[`record/${name}`] = same(fs.readFileSync(path.join(record, name), 'utf8'));
  found['assembly-report.md'] = same(fs.readFileSync(path.join(folder, 'assembly-report.md'), 'utf8'));
  for (const name of fs.readdirSync(folder).filter((one) => one.endsWith('.md') && one !== 'assembly-report.md').sort()) found[`lists/${name}`] = same(fs.readFileSync(path.join(folder, name), 'utf8'));
  return found;
}

// A text of this version or of the fixture, with the syntax reference of a prompt and the line
// that asks for no render materials written alike. Everything else stays as it is.
function alike(text) {
  return text
    .replace(/<syntax_reference>\n[\s\S]*?\n<\/syntax_reference>/g, '<syntax_reference>\n(the syntax reference)\n</syntax_reference>')
    .split(`\n\n${MATERIALS_LINES.none}\n`).join('\n');
}

test('a report with entries only gives the prompts, the record, the report and the lists that 3.5.1 gave, byte for byte', withChecker, async (t) => {
  const folder = tempDir(t);
  for (const file of ['assembly.3dm', 'parts/mount.3dm', 'parts/housing.3dm']) writeSample(folder, file);
  fs.writeFileSync(path.join(folder, 'assembly-report.md'), REPORT);
  // The mount at once; the housing after a list the parser turns down.
  const answers = [
    answer('parts/mount.3dm', 'Grew the mount by 0.015 inches on each side.', LIST('mount')),
    answer('parts/housing.3dm', 'Added the corner blocks.', '# Element: Boolean\n\n## housing\n\n- width: wide\n- height: 1\n- depth: 1\n'),
    answer('parts/housing.3dm', 'Added the corner blocks, with a width the parser reads.', LIST('housing')),
  ];
  const tmpdir = tempDir(t);
  const answersFolder = tempDir(t);
  const names = answers.map((text, index) => {
    const file = path.join(answersFolder, `answer-${index + 1}.md`);
    fs.writeFileSync(file, text);
    return `@${file}`;
  });
  const result = await runWithFake(t, ['--resolve', folder, '-a', 'claude'], {
    check: true,
    findProgram: (name) => (name === 'dotnet' ? DOTNET : null),
    cwd: folder,
    tmpdir,
    samples: [],
    answer: names.join(','),
    env: { _LIST_MODELING_RHINO: FAKE_RHINO, _LIST_MODELING_FAKE_RHINO: '', _LIST_MODELING_FAKE_RHINO_RECORD: path.join(tempDir(t), 'rhino.json'), _LIST_MODELING_FAKE_RHINO_LINGER: '1500' },
    overrides: { pollMs: 10, closeWaitMs: 5000, now: NOW },
  });
  assert.equal(result.code, 0, result.err);
  const found = written(folder, tmpdir);

  const target = process.env._LIST_MODELING_WRITE_FIXTURE;
  if (target) {
    fs.rmSync(target, { recursive: true, force: true });
    for (const [name, text] of Object.entries(found)) {
      fs.mkdirSync(path.dirname(path.join(target, name)), { recursive: true });
      fs.writeFileSync(path.join(target, name), text);
    }
    return;
  }

  const kept = {};
  const walk = (dir, prefix) => {
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      if (item.isDirectory()) walk(path.join(dir, item.name), `${prefix}${item.name}/`);
      else kept[`${prefix}${item.name}`] = fs.readFileSync(path.join(dir, item.name), 'utf8');
    }
  };
  walk(FIXTURE, '');
  assert.deepEqual(Object.keys(found).sort(), Object.keys(kept).sort());
  for (const name of Object.keys(kept)) assert.equal(alike(found[name]), alike(kept[name]), name);
});
