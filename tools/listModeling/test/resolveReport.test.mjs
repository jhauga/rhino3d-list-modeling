// --resolve: finding the report, and what is checked before anything is started.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { readReport } from '../src/resolveReport.mjs';
import { runTool, tempDir, writeSample } from './helpers.mjs';

const USAGE = 'Usage: listModeling --resolve [folder]\n';
const MAKE_ONE = 'Make one with: listModeling --assembly-report [folder]\n';

// A folder with an assembly, two parts and a report of the entries given.
function job(t, entries = ['- master: parts/mount.3dm', '  - issue: the wall is longer', '  - affected parts:', '    - housing.3dm'], files = []) {
  const folder = tempDir(t);
  for (const file of ['assembly.3dm', 'parts/mount.3dm', 'parts/housing.3dm', ...files]) writeSample(folder, file);
  fs.writeFileSync(path.join(folder, 'assembly-report.md'), ['# Assembly Report', '', '- assembly: assembly.3dm', '', ...entries, ''].join('\n'));
  return folder;
}

// The machine `readReport` reads with, as a run builds it.
const machine = (cwd) => ({ fs, cwd, homedir: cwd, platform: process.platform, stderr: { write() {} } });

// The assembly of these tests is the start of a model file and no more, so its links
// cannot be read, and each run says so in one note. The tests look at what else is said.
const LINKS_NOTE = 'the parts assembly.3dm links could not be read';
const notesOf = (read) => read.notes.filter((note) => !note.startsWith(LINKS_NOTE));
const said = (err) => err.split('\n').filter((line) => !line.startsWith(`Note: ${LINKS_NOTE}`)).join('\n');

// ---- finding the report -----------------------------------------------------------------------

test('--resolve reads the report of the folder it names, of the current folder, or the file it names', async (t) => {
  const folder = job(t);
  const file = path.join(folder, 'assembly-report.md');
  const elsewhere = tempDir(t);

  for (const [written, cwd] of [['', folder], ['.', folder], [folder, elsewhere], [file, elsewhere], ['assembly-report.md', folder]]) {
    const read = await readReport(written, machine(cwd));
    assert.equal(read.file, file, written);
    assert.equal(read.folder, folder, written);
    assert.equal(read.report.entries.length, 1, written);
    assert.equal(read.found.entries[0].masterPath, path.join(folder, 'parts', 'mount.3dm'), written);
    assert.equal(read.found.entries[0].parts[0].path, path.join(folder, 'parts', 'housing.3dm'), written);
    assert.equal(read.root, fs.realpathSync(folder), written);
    assert.deepEqual(read.problems, [], written);
    assert.equal(read.notes.length, 1, written);
    assert.ok(read.notes[0].startsWith(LINKS_NOTE), read.notes[0]);
  }
});

test('a report under another name is read when the file is named', async (t) => {
  const folder = job(t);
  fs.renameSync(path.join(folder, 'assembly-report.md'), path.join(folder, 'changes of may.md'));
  const read = await readReport(path.join(folder, 'changes of may.md'), machine(tempDir(t)));
  assert.equal(read.report.entries.length, 1);
  assert.equal(read.found.assembly.path, path.join(folder, 'assembly.3dm'));
});

test('without a report the call is wrong, and the message says how to make one', async (t) => {
  const work = tempDir(t);
  fs.mkdirSync(path.join(work, 'shelf'));
  writeSample(work, 'plate.png');

  const bare = await runTool(t, ['--resolve'], { cwd: work });
  assert.equal(bare.code, 2);
  assert.equal(bare.out, '');
  assert.equal(bare.err, `listModeling: --resolve needs a report: listModeling --resolve [folder]. This folder has no assembly-report.md.\n${MAKE_ONE}`);

  const empty = await runTool(t, ['--resolve', 'shelf'], { cwd: work });
  assert.equal(empty.code, 2);
  assert.equal(empty.err, `listModeling: The folder has no assembly-report.md: ${path.join(work, 'shelf')}\n${MAKE_ONE}`);

  const missing = await runTool(t, ['--resolve', 'gone'], { cwd: work });
  assert.equal(missing.code, 2);
  assert.equal(
    missing.err,
    `listModeling: The report was not found: ${path.join(work, 'gone')}\n--resolve takes a folder that holds an assembly-report.md, or the report file itself.\n`,
  );

  const picture = await runTool(t, ['--resolve', 'plate.png'], { cwd: work });
  assert.equal(picture.code, 2);
  assert.equal(picture.err, `listModeling: --resolve takes a folder that holds an assembly-report.md, or a .md file, and this is neither: ${path.join(work, 'plate.png')}\n`);
});

// ---- what stops a run before it starts -------------------------------------------------------------

test('every problem of a report is listed at once, each with its line, and the exit code is 2', async (t) => {
  const folder = job(t, [
    '- master: parts/gone.3dm',
    '- master:',
    '- master: parts/mount.3dm',
    '  - affected parts:',
    '    - drawing.pdf',
    '    - lid.3dm',
  ]);
  // A part that is open in Rhino is no problem: a run changes no part.
  fs.writeFileSync(path.join(folder, 'parts', 'mount.3dm.rhl'), '');
  const file = path.join(folder, 'assembly-report.md');

  const result = await runTool(t, ['--resolve', folder], { cwd: folder });
  assert.equal(result.code, 2);
  assert.equal(result.out, '');
  assert.equal(
    said(result.err),
    `listModeling: The report has 4 problems (${file}):\n` +
      `  line 5: parts/gone.3dm was not found. It was looked for in ${folder}.\n` +
      '  line 6: "master" has no path.\n' +
      '  line 9: drawing.pdf is not a Rhino model (.3dm). A resolve run writes lists of Rhino models only.\n' +
      `  line 10: lid.3dm was not found. It was looked for in ${folder}, ${path.join(folder, 'parts')}.\n`,
  );
});

test('a list the report names that is not there stops a run, after the other problems', async (t) => {
  const folder = job(t, ['- master: parts/mount.3dm', '  - list: lists/mount.md', '  - issue: the wall is longer', '- master: parts/gone.3dm']);
  const file = path.join(folder, 'assembly-report.md');

  const result = await runTool(t, ['--resolve'], { cwd: folder });
  assert.equal(result.code, 2);
  assert.equal(
    said(result.err),
    `listModeling: The report has 2 problems (${file}):\n` +
      `  line 8: parts/gone.3dm was not found. It was looked for in ${folder}.\n` +
      `  line 6: the list lists/mount.md was not found (${path.join(folder, 'lists', 'mount.md')}).\n`,
  );

  // Read alone, the list is kept apart from the problems a dry run counts.
  const read = await readReport(folder, machine(folder));
  assert.deepEqual(read.listProblems, [`line 6: the list lists/mount.md was not found (${path.join(folder, 'lists', 'mount.md')}).`]);
  assert.equal(read.problems.length, 1);
});

test('a part outside the folder of the report stops nothing: its list goes to the output folder; one problem is told as one', async (t) => {
  const folder = job(t);
  const outside = writeSample(tempDir(t), 'switch.3dm');
  fs.appendFileSync(path.join(folder, 'assembly-report.md'), `- master: ${outside}\n`);
  const read = await readReport('', machine(folder));
  assert.deepEqual(read.problems, []);

  fs.appendFileSync(path.join(folder, 'assembly-report.md'), '- master: parts/gone.3dm\n');
  const result = await runTool(t, ['--resolve'], { cwd: folder });
  assert.equal(result.code, 2);
  assert.equal(
    said(result.err),
    `listModeling: The report has a problem (${path.join(folder, 'assembly-report.md')}):\n` +
      `  line 10: parts/gone.3dm was not found. It was looked for in ${folder}.\n`,
  );
});

test('a resolved entry is skipped with a note, and what it names stops nothing', async (t) => {
  const folder = job(t, [
    '- master: parts/gone.3dm',
    '  - resolved: 2026-01-15 09:30, resolved/2026-01-15-093000/resolution.md',
    '- master: parts/mount.3dm',
  ]);
  const read = await readReport('', machine(folder));
  assert.deepEqual(notesOf(read), ['entry 1 (line 5) is resolved already and is skipped.']);
  assert.deepEqual(read.problems, []);
  assert.deepEqual(read.found.entries.map((entry) => entry.masterPath), [null, path.join(folder, 'parts', 'mount.3dm')]);
});

test('a report with every entry resolved has nothing in the way, even a model that is open', async (t) => {
  const folder = job(t, ['- master: parts/mount.3dm', '  - resolved: 2026-01-15 09:30, resolved/2026-01-15-093000/resolution.md']);
  fs.writeFileSync(path.join(folder, 'assembly.3dm.rhl'), '');
  const read = await readReport('', machine(folder));
  assert.equal(read.found.entries.filter((entry) => entry.resolved === null).length, 0);
  assert.deepEqual(read.problems, []);
  assert.deepEqual(notesOf(read), ['entry 1 (line 5) is resolved already and is skipped.']);
});

test('the notes of the report name the file they are about', async (t) => {
  const folder = job(t, ['- model: sonnet', '- model: opus5.5', '- master: parts/mount.3dm']);
  const read = await readReport('', machine(folder));
  assert.deepEqual(notesOf(read), ['assembly-report.md, line 6: "model" is written again; this later one is used.']);
});

// ---- what goes with it -------------------------------------------------------------------------------

test('options of other jobs are refused by name before the report is looked for', async (t) => {
  const cases = [
    [['plate.png'], 'an image'],
    [['a.png', 'b.png'], 'images'],
    [['--config', 'shelf'], '--config'],
    [['--assemble'], '--assemble'],
    [['-l', 'plate.md', '-p', 'A plate.', '--no-check'], '--list-file, --prompt and --no-check'],
  ];
  for (const [given, named] of cases) {
    // The option stands last, so that no word after it is taken as its folder.
    const result = await runTool(t, [...given, '--resolve'], { cwd: tempDir(t) });
    assert.equal(result.code, 2, given.join(' '));
    assert.equal(
      result.err,
      `listModeling: --resolve does not go with ${named}.\n` +
        'It takes a folder or a report file, and beside it only --ai-tool, --model, --effort, --timeout, --process, --repair-rounds, --close and --dry-run.\n' +
        USAGE,
      given.join(' '),
    );
  }
});

test('--run and --assembly-report come first and refuse --resolve, and --new wins over it', async (t) => {
  const work = tempDir(t);
  const withRun = await runTool(t, ['--run', 'bracket.md', '--resolve'], { cwd: work });
  assert.equal(withRun.code, 2);
  assert.match(withRun.err, /^listModeling: --run does not go with --resolve\.\n/);

  const withReport = await runTool(t, ['--assembly-report', '--resolve'], { cwd: work });
  assert.equal(withReport.code, 2);
  assert.match(withReport.err, /^listModeling: --assembly-report does not go with --resolve\.\n/);

  const withNew = await runTool(t, ['--resolve', '--new', 'shelf'], { cwd: work });
  assert.equal(withNew.code, 0, withNew.err);
  assert.equal(withNew.err, 'Warning: --resolve has no place in a prompt.md and is left out.\n');
  assert.deepEqual(fs.readdirSync(work), ['shelf']);
});

test('the options that go with --resolve are taken: the report is read, not refused', async (t) => {
  const folder = job(t, ['- master: parts/gone.3dm']);
  const result = await runTool(
    t,
    ['--resolve', folder, '-a', 'claude', '-m', 'sonnet', '-e', 'medium', '--timeout', '600', '--process', 'fdm', '--repair-rounds', '3', '--close'],
    { cwd: folder },
  );
  assert.equal(result.code, 2);
  assert.match(said(result.err), /^listModeling: The report has a problem \(.*assembly-report\.md\):\n {2}line 5: parts\/gone\.3dm was not found\./);
});
