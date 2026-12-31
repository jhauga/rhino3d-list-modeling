// --resolve: finding the report, and what is checked before anything is started.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { readReport } from '../src/resolveReport.mjs';
import { TOOL_DIR, runTool, tempDir, writeSample } from './helpers.mjs';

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
        'It takes a folder or a report file, and beside it only --ai-tool, --model, --effort, --timeout, --process, --create-materials, --repair-rounds, --close and --dry-run.\n' +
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

// ---- the lines of a size loop -------------------------------------------------------------------

// A folder with an assembly, three parts and a report of the lines given, after the assembly line.
function sizingJob(t, lines) {
  const folder = tempDir(t);
  for (const file of ['assembly.3dm', 'parts/sleeve.3dm', 'parts/shell.3dm', 'parts/tray.3dm']) writeSample(folder, file);
  fs.writeFileSync(path.join(folder, 'assembly-report.md'), ['# Assembly Report', '', '- assembly: assembly.3dm', ...lines, ''].join('\n'));
  return folder;
}

// The lines of a dry run from the one that starts with `from` to the one before `to`.
const slice = (out, from, to) => {
  const start = out.indexOf(`\n${from}`) + 1;
  return out.slice(start, out.indexOf(`\n${to}`, start));
};

test('a dry run of a report with the lines of a size loop shows the path, the status, the parts to size and the script', async (t) => {
  const folder = sizingJob(t, [
    '- status: reset',
    '- do: 3d-printing',
    '- output: lists',
    '- script: true',
    '- script-name: rebuild.bat',
    '- goal: Every printed part fits the parts it touches once printed.',
    '- printed parts:',
    '  - NOTE: every printed part is black',
    '  - parts/sleeve.3dm: tpu',
    '    - NOTE: Ignore the cable of `parts/board.3dm`',
    '    - Fits:',
    '      - parts/shell.3dm',
    '        - Fits:',
    '          - parts/tray.3dm: petg',
    '            - Post Process: holes for M3 heat-set inserts',
  ]);
  fs.appendFileSync(path.join(folder, 'assembly-report.md'), `- path: "${folder}"\n`);
  const before = fs.readdirSync(folder).sort();
  const result = await runTool(t, ['--resolve', '-a', 'claude', '--dry-run'], { cwd: folder });
  assert.equal(result.code, 0, result.err);
  assert.deepEqual(fs.readdirSync(folder).sort(), before);

  assert.equal(
    slice(result.out, 'Path:', 'Assembly:'),
    [
      `Path:     ${folder} (from the report, line 19)`,
      '          Every relative path of the report starts here, and a run writes only inside it.',
      'Status:   reset (from the report, line 4): a real run first moves what earlier runs wrote into .archive and starts over; the line becomes "status: open"',
      '          Nothing earlier runs wrote is there to move.',
      '          The entries below are as the reset leaves them, without the resolved lines this tool wrote.',
    ].join('\n'),
  );
  const bin = path.join(TOOL_DIR, 'bin', 'listModeling.mjs');
  assert.equal(
    slice(result.out, 'Do:', '\n'),
    [
      'Do:       3d-printing (from the report, line 5): the printed parts are sized to fit together once printed,',
      '          from the outside in, one step for each part, with the 3d-printing skill',
      'Sized:    parts/sleeve.3dm: tpu',
      '            NOTE: Ignore the cable of `parts/board.3dm` (for this part and the parts inside it)',
      '          parts/shell.3dm: pla (the default of fdm), fits inside parts/sleeve.3dm',
      '          parts/tray.3dm: petg, fits inside parts/shell.3dm',
      '            Post Process: holes for M3 heat-set inserts',
      '            Every part, NOTE: every printed part is black',
      '          Every other part is bought and keeps its true size.',
      `Script:   ${path.join(folder, 'rebuild.bat')} (from the report, line 8): a batch file for cmd`,
      `          that rebuilds each part from its list: node "${bin}" --run "<list>" --into "<part>"`,
      '          Each part is copied into a .backup folder beside it before it is replaced.',
      ...(process.platform === 'win32' ? [] : ['          It is written anyway, though this machine runs shell scripts.']),
    ].join('\n'),
  );
  assert.match(result.out, /\nProcess: {2}fdm \(the default with do: 3d-printing\)\n/);
  assert.doesNotMatch(result.out, /\nPrinted: /);
  // The steps and the most AI calls they can take: 3 steps, each 1 try and 3 repair rounds.
  assert.match(result.out, /\nA real run starts Rhino, measures once which part surrounds which, and then sizes the 3 printed parts in one step each,\n/);
  assert.match(result.out, /\nAI calls: at most 12 \(3 steps, each 1 try and 3 repair rounds\)\.\n/);
  const fewer = await runTool(t, ['--resolve', '-a', 'claude', '--dry-run', '--repair-rounds', '1'], { cwd: folder });
  assert.match(fewer.out, /\nAI calls: at most 6 \(3 steps, each 1 try and 1 repair round\)\.\n/);
});

test('a dry run of the simplest form sizes every part of the assembly, each in the material of the process', async (t) => {
  const folder = sizingJob(t, ['- do: 3d-printing', '- process: resin', '- goal: Fit 3d printed assembly']);
  const result = await runTool(t, ['--resolve', '-a', 'claude', '--dry-run'], { cwd: folder });
  assert.equal(result.code, 0, result.err);
  assert.match(
    result.out,
    /\nSized: {4}every part of assembly\.3dm, each in resin \(the default of resin\),\n {10}found and measured in Rhino during a real run\.\n {10}To leave out the parts that are bought, name the printed parts under goal: "- <part>\.3dm: <material>"\.\nScript: {3}none: the report has no script line\n/,
  );
  assert.match(result.out, new RegExp(`\\nPath: {5}${folder.replace(/[\\.]/g, '\\$&')} \\(the folder of the report\\)\\n`));
  assert.match(result.out, /\nStatus: {3}open \(the default\): a real run does what is left, and writes "status: resolved" once everything is done\n/);

  assert.match(result.out, /\nAI calls: at most 4 for each step \(1 try and 3 repair rounds\); Rhino finds how many parts there are\.\n/);

  // --process changes the material of a part that names none.
  const fdm = await runTool(t, ['--resolve', '-a', 'claude', '--dry-run', '--process', 'fdm'], { cwd: folder });
  assert.match(fdm.out, /\nSized: {4}every part of assembly\.3dm, each in pla \(the default of fdm\),\n/);
});

test('do: 3d-printing with process: none, written or given with --process, is a problem', async (t) => {
  const folder = sizingJob(t, ['- do: 3d-printing', '- process: none', '- goal: Fit 3d printed assembly']);
  const file = path.join(folder, 'assembly-report.md');
  const written = await runTool(t, ['--resolve', '-a', 'claude'], { cwd: folder });
  assert.equal(written.code, 2);
  assert.equal(
    said(written.err),
    `listModeling: The report has a problem (${file}):\n` +
      '  line 4: "do: 3d-printing" sizes the printed parts, and "process: none" (line 5) says no part is printed. Write process: fdm or resin.\n',
  );
  // --process fdm takes the place of the line, and the dry run is clean.
  const fixed = await runTool(t, ['--resolve', '-a', 'claude', '--dry-run', '--process', 'fdm'], { cwd: folder });
  assert.equal(fixed.code, 0, fixed.err);

  const other = sizingJob(t, ['- do: 3d-printing', '- goal: Fit 3d printed assembly']);
  const given = await runTool(t, ['--resolve', '-a', 'claude', '--dry-run', '--process', 'none'], { cwd: other });
  assert.equal(given.code, 2);
  assert.match(given.out, /\nA problem stops a real run before anything is started, with exit code 2:\n {2}line 4: "do: 3d-printing" sizes the printed parts, and --process none says no part is printed\. Use --process fdm or resin\.\n/);
});

test('a dry run says what each status does, and an unknown word is a problem', async (t) => {
  const resolved = await runTool(t, ['--resolve', '-a', 'claude', '--dry-run'], { cwd: sizingJob(t, ['- status: Resolved']) });
  assert.equal(resolved.code, 0, resolved.err);
  assert.match(resolved.out, /\nStatus: {3}resolved \(from the report, line 4\): a real run starts nothing\. Write "status: reset" to start over\.\n/);
  assert.match(resolved.out, /\nPrinted: {2}not written: .*\nDo: {7}nothing more: the report has no do line, so a run does its entries only\nScript: {3}none: the report has no script line\n/);

  const unknown = await runTool(t, ['--resolve', '-a', 'claude', '--dry-run'], { cwd: sizingJob(t, ['- status: done', '- do: painting', '- script: maybe']) });
  assert.equal(unknown.code, 2);
  assert.match(unknown.out, /\nStatus: {3}"done" is not known \(line 4\)\n/);
  assert.match(unknown.out, /\nDo: {7}"painting" is not known \(line 5\)\nScript: {3}none \("maybe" is not known\)\n/);
  assert.match(unknown.out, /\n3 problems stop a real run before anything is started, with exit code 2:\n {2}line 4: "status" takes reset, open or resolved, not "done"\.\n {2}line 5: "do" at the outer level/);
});

// ---- path ---------------------------------------------------------------------------------------------

// A report kept in notes/, whose path line leads through a link (a junction on Windows) to the
// folder of the model: notes/ and linked/ beside each other in a work folder.
function keptApart(t, lines = []) {
  const work = tempDir(t);
  const real = path.join(work, 'real');
  for (const file of ['assembly.3dm', 'parts/shell.3dm', 'parts/tray.3dm']) writeSample(real, file);
  const linked = path.join(work, 'linked');
  fs.symlinkSync(real, linked, process.platform === 'win32' ? 'junction' : 'dir');
  const notes = path.join(work, 'notes');
  fs.mkdirSync(notes);
  fs.writeFileSync(
    path.join(notes, 'assembly-report.md'),
    ['# Assembly Report', '', '- path: ../linked', '- assembly: assembly.3dm', ...lines, '- master: parts/shell.3dm', '  - affected parts:', '    - tray.3dm', ''].join('\n'),
  );
  return { work, real, linked, notes };
}

test('a report kept outside its path: every path starts at the folder of path, which is named through its link, and the run writes only there', async (t) => {
  const { work, real, linked, notes } = keptApart(t);
  const read = await readReport(notes, machine(work));

  assert.deepEqual(read.problems, []);
  assert.equal(read.folder, notes);
  assert.deepEqual([read.base.folder, read.base.line], [linked, 3]);
  assert.equal(read.found.assembly.path, path.join(linked, 'assembly.3dm'));
  assert.equal(read.found.entries[0].masterPath, path.join(linked, 'parts', 'shell.3dm'));
  assert.equal(read.found.entries[0].parts[0].path, path.join(linked, 'parts', 'tray.3dm'));
  // The run may write in the real folder behind the link.
  assert.equal(read.root, fs.realpathSync(real));

  // A dry run from a third folder: the lists and the record go to the folder of path.
  const result = await runTool(t, ['--resolve', notes, '-a', 'claude', '--dry-run'], { cwd: work });
  assert.equal(result.code, 0, result.err);
  assert.match(result.out, new RegExp(`\\nFolder: {3}${escaped(notes)}\\n`));
  assert.match(result.out, new RegExp(`\\nPath: {5}${escaped(linked)} \\(from the report, line 3\\)\\n {10}Every relative path of the report starts here, and a run writes only inside it\\.\\n`));
  assert.match(result.out, new RegExp(`\\nOutput: {3}${escaped(linked)} \\(the folder of path: the report has no output line\\)\\n`));
  assert.match(result.out, new RegExp(`\\nRecord: {3}${escaped(path.join(linked, 'resolved'))}${escaped(path.sep)}\\d{4}-\\d{2}-\\d{2}-\\d{6}${escaped(path.sep)}resolution\\.md\\n`));
  assert.match(result.out, /\n {2}master: {3}parts\/shell\.3dm\n {2}affected: tray\.3dm, found in the master's folder as parts\/tray\.3dm\n {2}lists: {4}shell\.md \(for parts\/shell\.3dm\)\n {12}tray\.md \(for parts\/tray\.3dm\)\n/);
});

test('a path that cannot be used is a problem, and the dry run says so and looks from the folder of the report', async (t) => {
  const { work, notes } = keptApart(t);
  const file = path.join(notes, 'assembly-report.md');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('- path: ../linked', '- path: ../gone'));

  const result = await runTool(t, ['--resolve', notes, '-a', 'claude', '--dry-run'], { cwd: work });
  assert.equal(result.code, 2);
  assert.match(result.out, new RegExp(`\\nPath: {5}${escaped(path.join(work, 'gone'))} \\(from the report, line 3\\): it cannot be used, as the problems below say\\n {10}Meanwhile the paths are looked for from the folder of the report\\.\\n`));
  assert.match(result.out, new RegExp(`\\n {2}line 3: the folder of "path" is not there: ${escaped(path.join(work, 'gone'))}\\.\\n`));

  const real = await runTool(t, ['--resolve', notes, '-a', 'claude'], { cwd: work });
  assert.equal(real.code, 2);
  assert.match(said(real.err), /^listModeling: The report has \d problems? \(/);
});

test('an output folder or a script outside the folder of path stops a run', async (t) => {
  const { work, notes } = keptApart(t, ['- output: ../notes/lists', '- script: true', '- script-name: ../rebuild.bat']);
  const result = await runTool(t, ['--resolve', notes, '-a', 'claude'], { cwd: work });
  assert.equal(result.code, 2);
  const linked = path.join(work, 'linked');
  assert.equal(
    result.err.split('\n').filter((line) => !line.startsWith('Note: ')).join('\n'),
    `listModeling: The report has 2 problems (${path.join(notes, 'assembly-report.md')}):\n` +
      `  line 5: the output folder ${path.join(work, 'notes', 'lists')} is outside the folder of path (${linked}), and a run writes only inside it.\n` +
      `  line 7: the script ${path.join(work, 'rebuild.bat')} is outside the folder of path (${linked}), and a run writes only inside it.\n`,
  );
});

// A path as a part of a regular expression.
function escaped(text) {
  return text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
}
