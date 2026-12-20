// status: reset: what earlier runs wrote moves into .archive, and the report starts over.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { parseReport } from '../src/assemblyReport.mjs';
import { ARCHIVE_FOLDER_NAME, SCRIPT_MARKER, applyReset, hasMarker, lockedText, planReset, resetReportText, withStatus } from '../src/resolveArchive.mjs';
import { readRecords } from '../src/resolveNotes.mjs';
import { tempDir } from './helpers.mjs';

// The record of an earlier run: its lists went to `goes`, its entry wrote `lists`, and it may name a script.
function record(folder, stamp, { goes = 'lists', lists = [], script = '' } = {}) {
  const lines = ['# Resolution', '', `- report: assembly-report.md`, `- started: ${stamp.slice(0, 10)} 09:00`, `- lists go to: ${goes}`];
  if (script) lines.push(`- script: ${script}`);
  lines.push('', '## Entry 1: parts/mount.3dm', '', '- outcome: done', '- lists:', ...lists.map((name) => `  - ${name} (written), 12 lines, for parts/mount.3dm; a copy is entry-1.${path.basename(name)}`), '');
  const file = path.join(folder, 'resolved', stamp, 'resolution.md');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, lines.join('\n'));
}

function write(folder, name, text = 'text\n') {
  const file = path.join(folder, ...name.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
}

// A folder of path after two runs: two records, the lists they wrote, a script of each kind,
// the parts with a folder of frozen copies, and an archive that holds a mount.md already.
function earlierRuns(t) {
  const folder = tempDir(t);
  record(folder, '2026-01-10-080000', { lists: ['mount.md', 'housing.md'], script: 'rebuild.bat' });
  record(folder, '2026-01-12-170000', { lists: ['mount-1.md', 'sub/lid.md', 'gone.md'], script: 'tools/mine.sh' });
  write(folder, 'lists/mount.md');
  write(folder, 'lists/mount-1.md');
  write(folder, 'lists/housing.md');
  write(folder, 'lists/sub/lid.md');
  write(folder, 'lists/notes.md');
  write(folder, 'rebuild.bat', `@echo off\nREM assemblyReport - ${SCRIPT_MARKER} on 2026-01-10 from assembly-report.md\n`);
  write(folder, 'tools/mine.sh', '#!/bin/sh\necho my own script\n');
  write(folder, 'parts/mount.3dm');
  write(folder, 'parts/mount-kept/strain-relief.3dm');
  write(folder, 'assembly-report.md', '# Assembly Report\n');
  write(folder, `${ARCHIVE_FOLDER_NAME}/mount.md`, 'archived by hand\n');
  return folder;
}

const plan = (folder) =>
  planReset({ base: folder, report: path.join(folder, 'assembly-report.md'), records: readRecords(folder, { fs, paths: path }) }, { fs, platform: process.platform });
const relative = (folder, file) => path.relative(folder, file).split(path.sep).join('/');

test('a reset moves the records, the lists they name and a script with the marker into .archive, flat, and leaves everything else', (t) => {
  const folder = earlierRuns(t);
  const found = plan(folder);

  assert.deepEqual(
    found.moves.map((move) => [move.kind, relative(folder, move.from), relative(folder, move.to)]),
    [
      ['record', 'resolved/2026-01-10-080000', '.archive/resolved/2026-01-10-080000'],
      ['record', 'resolved/2026-01-12-170000', '.archive/resolved/2026-01-12-170000'],
      // .archive/mount.md is there already: the list keeps its name with -1, and the next with -2.
      ['list', 'lists/mount.md', '.archive/mount-1.md'],
      ['list', 'lists/housing.md', '.archive/housing.md'],
      ['script', 'rebuild.bat', '.archive/rebuild.bat'],
      ['list', 'lists/mount-1.md', '.archive/mount-1-1.md'],
      ['list', 'lists/sub/lid.md', '.archive/lid.md'],
    ],
  );
  assert.deepEqual(
    found.left.map((one) => [relative(folder, one.file), one.why]),
    [['tools/mine.sh', `it has no line that says "${SCRIPT_MARKER}", so it is taken as yours`]],
  );
  assert.deepEqual(found.locks, []);

  const made = applyReset(found, { fs });
  assert.equal(made.length, 7);
  for (const move of found.moves) {
    assert.equal(fs.existsSync(move.from), false, move.from);
    assert.equal(fs.existsSync(move.to), true, move.to);
  }
  // Nothing else moved: the part, its frozen copies, a list no record names, the person's script, the report.
  for (const name of ['parts/mount.3dm', 'parts/mount-kept/strain-relief.3dm', 'lists/notes.md', 'tools/mine.sh', 'assembly-report.md']) {
    assert.equal(fs.existsSync(path.join(folder, ...name.split('/'))), true, name);
  }
  assert.equal(fs.readFileSync(path.join(folder, ARCHIVE_FOLDER_NAME, 'mount.md'), 'utf8'), 'archived by hand\n');
  assert.deepEqual(fs.readdirSync(path.join(folder, 'resolved')), []);
  assert.deepEqual(readRecords(folder, { fs, paths: path }), []);

  // A second reset finds nothing more to move.
  assert.deepEqual(plan(folder).moves, []);
});

test('a lock file in a record folder or beside a list stops the reset before anything moves', (t) => {
  const folder = earlierRuns(t);
  write(folder, 'resolved/2026-01-12-170000/built/entry-1/try-1/mount.3dm.rhl', '');
  write(folder, 'lists/housing.md.rhl', '');
  const found = plan(folder);
  assert.deepEqual(found.locks.map((lock) => relative(folder, lock)).sort(), ['lists/housing.md.rhl', 'resolved/2026-01-12-170000/built/entry-1/try-1/mount.3dm.rhl']);
  assert.throws(() => applyReset(found, { fs }), (error) => error.message === lockedText(found.locks));
  assert.match(lockedText(found.locks), /^The reset cannot start: Rhino has files open that it would move \(a lock file is beside each\):\n {2}.*\n {2}.*\nClose them in Rhino first\. Nothing was moved\./);
  for (const move of found.moves) assert.equal(fs.existsSync(move.from), true, move.from);
});

test('lists outside the folder of path, models and frozen copies a record names are left where they are', (t) => {
  const folder = tempDir(t);
  const base = path.join(folder, 'model');
  record(base, '2026-01-10-080000', { goes: '..', lists: ['elsewhere.md', 'model/parts/mount.3dm', 'model/parts/mount-kept/notes.md'] });
  write(folder, 'elsewhere.md');
  write(base, 'parts/mount.3dm');
  write(base, 'parts/mount-kept/notes.md');
  const found = planReset({ base, report: path.join(base, 'assembly-report.md'), records: readRecords(base, { fs, paths: path }) }, { fs, platform: process.platform });
  assert.deepEqual(found.moves.map((move) => move.kind), ['record']);
  assert.deepEqual(
    found.left.map((one) => [relative(folder, one.file), one.why]),
    [
      ['elsewhere.md', 'it lies outside the folder of path'],
      ['model/parts/mount.3dm', 'it is a model or a frozen copy, which a part may still use'],
      ['model/parts/mount-kept/notes.md', 'it is a model or a frozen copy, which a part may still use'],
    ],
  );
});

test('the report after a reset: the resolved lines this tool wrote are taken out, a person\'s stay, and the status line says open', () => {
  const text = [
    '# Assembly Report',
    '',
    '- path: ../model',
    '* Status: reset',
    '- assembly: assembly.3dm',
    '',
    '- master: parts/mount.3dm',
    '  - issue: the wall is longer',
    '  - resolved: 2026-01-10 08:12, resolved/2026-01-10-080000/resolution.md, lists: mount.md',
    '- master: parts/housing.3dm',
    '  - issue: the corner blocks',
    '  - resolved: 2026-01-12 17:30, by hand, resolved/2026-01-12-170000/resolution.md',
    '- master: parts/lid.3dm',
    '  - resolved: by Jane Doe, with a file',
    '',
  ].join('\r\n');
  const after = resetReportText(text, parseReport(text));
  assert.equal(
    after,
    [
      '# Assembly Report',
      '',
      '- path: ../model',
      '* Status: open',
      '- assembly: assembly.3dm',
      '',
      '- master: parts/mount.3dm',
      '  - issue: the wall is longer',
      '- master: parts/housing.3dm',
      '  - issue: the corner blocks',
      '- master: parts/lid.3dm',
      '  - resolved: by Jane Doe, with a file',
      '',
    ].join('\r\n'),
  );
  const read = parseReport(after);
  assert.deepEqual(read.problems, []);
  assert.deepEqual(read.entries.map((entry) => entry.resolved?.text ?? null), [null, null, 'by Jane Doe, with a file']);
  assert.equal(read.settings.status.value, 'open');

  // The status line alone.
  assert.equal(withStatus('- assembly: a.3dm\n  - status: open\n', 2, 'resolved'), '- assembly: a.3dm\n  - status: resolved\n');
  assert.equal(withStatus('- (start over)=> status: reset\n', 1, 'open'), '- status: open\n');
  assert.equal(withStatus('- assembly: a.3dm\n', 5, 'open'), '- assembly: a.3dm\n');
});

test('a script holds the marker of this tool only in its first lines', (t) => {
  const folder = tempDir(t);
  assert.equal(hasMarker(write(folder, 'a.bat', `@echo off\nREM ${SCRIPT_MARKER}\n`), fs), true);
  assert.equal(hasMarker(write(folder, 'b.sh', `#!/bin/sh\n\n\n\n\n# ${SCRIPT_MARKER}\n`), fs), false);
  assert.equal(hasMarker(path.join(folder, 'gone.bat'), fs), false);
});
