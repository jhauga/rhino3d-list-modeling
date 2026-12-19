// A resolve run that reads the records of earlier runs: an entry whose last try could not be
// done waits, an entry a person resolved by hand is marked so, and an entry whose notes ask
// for a retry runs again with the earlier try, the notes, the history and its pictures, the
// entries the notes name, and what changed in the parts since. With a stand-in for the AI
// tool and a stand-in for Rhino.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { checkerPath } from '../src/check.mjs';
import { findProgram } from '../src/spawn.mjs';
import { TOOL_DIR, readJson, runWithFake, tempDir, writeSample } from './helpers.mjs';

const FAKE_RHINO = path.join(TOOL_DIR, 'test', 'fakes', 'fake-rhino-resolve.mjs');
const STAMP = '2026-01-15-093000';
const EARLIER = '2026-01-14-080000';
const EARLIER_RECORD = `resolved/${EARLIER}/resolution.md`;
const NOW = () => new Date(2026, 0, 15, 9, 30, 0);

// The parser that reads every list: dotnet and the built checker.
const DOTNET = findProgram('dotnet', { env: process.env, platform: process.platform });
const withChecker = { skip: DOTNET !== null && fs.existsSync(checkerPath()) ? false : 'the checker is not built: dotnet build tools/listCheck/ListCheck.csproj -c Release' };
const dotnetOnly = (name) => (name === 'dotnet' ? DOTNET : null);

// What the AI answers: the tags of the guide, with a list of one box named after its part.
const LIST = (name, width = 1) => ['# Document', '', '- units: in', '', '# Element: Boolean', '', `## ${name}`, '', '- LayerName: Parts', `- width: ${width}`, '- height: 1', '- depth: 1'].join('\n');
const answer = ({ part = 'parts/housing.3dm', name = 'housing', width = 1, said = 'Added the corner blocks.' } = {}) =>
  ['<said>', `- ${said}`, '</said>', `<list part="${part}">`, LIST(name, width), '</list>', ''].join('\n');
const GOOD = answer();
const MOUNT_GOOD = answer({ part: 'parts/mount.3dm', name: 'mount', said: 'Moved the wall out.' });

const MOUNT = ['## Mount', '', '- master: parts/mount.3dm', '  - issue: the wall is longer', '  - affected parts:', '    - none'];
const HOUSING = ['', '## Housing', '', '- master: parts/housing.3dm', '  - issue: the corner blocks are missing', '  - affected parts:', '    - none'];

// A folder with an assembly, two parts and a report of the entries given.
function job(t, entries) {
  const folder = tempDir(t);
  for (const file of ['assembly.3dm', 'parts/mount.3dm', 'parts/housing.3dm']) writeSample(folder, file);
  fs.writeFileSync(path.join(folder, 'assembly-report.md'), ['# Assembly Report', '', '- assembly: assembly.3dm', '', ...entries, ''].join('\n'));
  return folder;
}

// An earlier record of the folder, with the files given beside it.
function earlier(folder, text, files = {}) {
  writeSample(folder, EARLIER_RECORD, text);
  for (const [name, content] of Object.entries(files)) writeSample(folder, `resolved/${EARLIER}/${name}`, content);
}

const HEADER = '# Resolution\n\n- report: assembly-report.md\n- started: 2026-01-14 08:00\n- repair rounds: 2\n';
const section = (number, master, issue, outcome, more = []) => ['', `## Entry ${number}: ${master}`, '', `- issue: ${issue}`, `- outcome: ${outcome}`, ...more].join('\n');

async function resolve(t, { folder, answers = [GOOD], words = '', argv = [] }) {
  const answersFolder = tempDir(t);
  const names = answers.map((text, index) => {
    const file = path.join(answersFolder, `answer-${index + 1}.md`);
    fs.writeFileSync(file, text);
    return `@${file}`;
  });
  const rhinoRecord = path.join(tempDir(t), 'rhino.json');
  const result = await runWithFake(t, ['--resolve', folder, '-a', 'claude', '--close', ...argv], {
    check: true,
    findProgram: dotnetOnly,
    cwd: folder,
    samples: [],
    answer: names.join(','),
    env: { _LIST_MODELING_RHINO: FAKE_RHINO, _LIST_MODELING_FAKE_RHINO: words, _LIST_MODELING_FAKE_RHINO_RECORD: rhinoRecord },
    overrides: { pollMs: 10, closeWaitMs: 5000, now: NOW },
  });
  const record = path.join(folder, 'resolved', STAMP);
  return {
    ...result,
    record,
    resolution: () => fs.readFileSync(path.join(record, 'resolution.md'), 'utf8'),
    report: () => fs.readFileSync(path.join(folder, 'assembly-report.md'), 'utf8'),
    rhino: () => (fs.existsSync(rhinoRecord) ? readJson(rhinoRecord) : null),
  };
}

const tags = (text) => [...text.matchAll(/^<([a-z_]+)[ >]/gm)].map((match) => match[1]);
const sectionOf = (text, tag) => new RegExp(`^<${tag}[^>\\n]*>\\n([\\s\\S]*?)\\n</${tag}>$`, 'm').exec(text)?.[1];

test('an entry whose last try could not be done waits; with nothing else to run, nothing starts and the exit code is 0', async (t) => {
  const folder = job(t, MOUNT);
  earlier(folder, HEADER + section(1, 'parts/mount.3dm', 'the wall is longer', 'could not be done (the wall has no room)', ['- tries: 1', '- scripts: entry-1.py']));
  const report = fs.readFileSync(path.join(folder, 'assembly-report.md'), 'utf8');

  const result = await resolve(t, { folder });
  assert.equal(result.code, 0, result.err);
  assert.match(
    result.err,
    /^Entry 1 waits: it could not be done in resolved\/2026-01-14-080000\/resolution\.md\. To try it again, add - retry: true under it there, with what to do differently\.\nNo entry is left to run: 1 waits for notes that ask for a retry\. Nothing was started\.\n$/m,
  );
  assert.equal(result.calls.length, 0);
  assert.equal(result.rhino(), null);
  assert.equal(fs.existsSync(result.record), false);
  assert.equal(result.report(), report);
});

test('an entry a person resolved by hand is marked so in the report, with no AI and no Rhino', async (t) => {
  const folder = job(t, [...MOUNT, ...HOUSING]);
  earlier(
    folder,
    HEADER +
      section(1, 'parts/mount.3dm', 'the wall is longer', 'failed (IndexError: list index out of range)\n  - user-resolved: true\n    - history: [walls by hand](#walls-by-hand)', ['- tries: 3', '- scripts: entry-1.py']) +
      section(2, 'parts/housing.3dm', 'the corner blocks are missing', 'could not be done (no room)', ['- tries: 1', '- scripts: entry-2.py']),
  );
  const result = await resolve(t, { folder });
  assert.equal(result.code, 0, result.err);
  assert.match(result.err, /\nEntry 1 was resolved by hand, as resolved\/2026-01-14-080000\/resolution\.md says\. It is marked resolved, and no AI is asked\.\n/);
  assert.match(result.err, /\nNo entry is left to run: 1 was marked resolved by hand, and 1 waits for notes that ask for a retry\. Nothing was started\.\n$/);
  assert.equal(result.calls.length, 0);
  assert.equal(result.rhino(), null);
  const lines = result.report().split('\n');
  assert.equal(lines[lines.indexOf('  - issue: the wall is longer') + 3], '  - resolved: 2026-01-15 09:30, by hand, resolved/2026-01-14-080000/resolution.md');
  assert.equal(lines.filter((line) => line.includes('resolved:')).length, 1);
});

test('a waiting entry beside one that runs: the record says it waits, and the run ends with 0', withChecker, async (t) => {
  const folder = job(t, [...MOUNT, ...HOUSING]);
  earlier(folder, HEADER + section(1, 'parts/mount.3dm', 'the wall is longer', 'could not be done (the wall has no room)', ['- tries: 1', '- scripts: entry-1.py']));
  const result = await resolve(t, { folder });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.calls.length, 1);
  assert.match(result.resolution(), /\n## Entry 1: parts\/mount\.3dm\n\n- section: Mount\n- issue: the wall is longer\n- outcome: waiting \(its last try, in resolved\/2026-01-14-080000\/resolution\.md, could not be done\)\n/);
  assert.match(result.err, /\nDone: 1 of 2 entries; 0 with steps left for a person; 0 not done\. 1 waits for notes that ask for a retry\. /);
});

test('a try that was stopped runs again as before, with no notes', withChecker, async (t) => {
  const folder = job(t, MOUNT);
  earlier(folder, HEADER + section(1, 'parts/mount.3dm', 'the wall is longer', 'not done (The run was stopped with Ctrl+C.)', ['- tries: 1', '- scripts: entry-1.py']));
  const result = await resolve(t, { folder, answers: [MOUNT_GOOD] });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.calls.length, 1);
  assert.doesNotMatch(result.calls[0].stdin, /<earlier_try>|<person_notes>/);
});

// A record whose entry 2 asks for a retry, with a history, its pictures and the survey of its try.
function retryRecord(folder) {
  const notes = [
    '  - retry: true',
    '  - do: add the blocks as Entry 1 did the wall, and look at the pictures',
    '    of the screws first',
    '  - history: [blocks by hand](#blocks-by-hand)',
    '  - image: ../../../outside.png',
  ].join('\n');
  const text =
    HEADER +
    section(1, 'parts/mount.3dm', 'the wall is longer', 'done', ['- tries: 1', '- what the script said:', '  - Moved the wall out by 0.5 mm.', '- scripts: entry-1.py']) +
    section(2, 'parts/housing.3dm', 'the corner blocks are missing', `could not be done (no room for the blocks)\n${notes}`, ['- tries: 1', '- scripts: entry-2.py']) +
    '\n\n## User Resolved\n\n### Blocks by hand\n\n- [corner.png](img/corner.png)\n\n```text\nCommand: _Box\n-- ECHO img/corner.png --\nCommand: _BooleanUnion\n-- ECHO img/joined.png --\n```\n';
  const before = {
    parts: {
      'parts/housing.3dm': { objects: [{ id: '00000000-0000-0000-0000-000000000001', layer: 'Parts', name: 'housing', kind: 'brep', box: [[0, 0, 0], [1, 1, 0.5]], volume: 0.5 }] },
    },
  };
  earlier(folder, text, {
    'entry-1.py': 'def resolve(context):\n    context.say("Moved the wall out by 0.5 mm.")\n',
    'entry-2.py': 'def resolve(context):\n    context.cannot("no room for the blocks")\n',
    'entry-2.try-1.survey.json': JSON.stringify(before),
    'img/corner.png': 'png',
    'img/joined.png': 'png',
  });
}

test('an entry whose notes ask for a retry runs with the earlier try, the notes, the history and pictures, the entry named, and what changed', withChecker, async (t) => {
  const folder = job(t, [...MOUNT, '  - resolved: 2026-01-14 08:10, resolved/2026-01-14-080000/resolution.md', ...HOUSING]);
  retryRecord(folder);
  const result = await resolve(t, { folder });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.calls.length, 1);
  assert.match(result.err, /\nEntry 2 is tried again: resolved\/2026-01-14-080000\/resolution\.md asks for it\.\n/);
  assert.match(result.err, /\nNote: a picture of the notes is not sent: \.\.\/\.\.\/\.\.\/outside\.png \(it lies outside the folder of the report\)\.\n/);
  assert.match(result.err, /\nEntry 2 is tried again with the notes in resolved\/2026-01-14-080000\/resolution\.md, and 2 pictures\.\n/);

  const prompt = result.calls[0].stdin;
  assert.deepEqual(tags(prompt).slice(-5), ['views', 'earlier_try', 'person_notes', 'named_entries', 'changed_since']);
  assert.equal(
    sectionOf(prompt, 'earlier_try'),
    [
      'The last try of this entry',
      '',
      'It was made on 2026-01-14 08:00 (resolved/2026-01-14-080000/resolution.md). Outcome: could not be done (no room for the blocks).',
      'It said nothing.',
      'This approach did not work. Do not repeat it unless the notes say to.',
      '',
      'An earlier script, entry-2.py, from a version that edited parts, with a line number and a bar before each line:',
      '',
      '1 | def resolve(context):',
      '2 |     context.cannot("no room for the blocks")',
    ].join('\n'),
  );
  const notes = sectionOf(prompt, 'person_notes');
  assert.match(notes, /^Notes a person wrote after the last try\n\nA person wrote these notes after the last try\. Follow what they ask\. A way a person describes is one way among others: use it when the parts are like theirs, and choose another when it fits better\.\n\n/);
  assert.match(notes, /\n- do: add the blocks as Entry 1 did the wall, and look at the pictures\n {2}of the screws first\n- history: \[blocks by hand\]\(#blocks-by-hand\)\n- image: \.\.\/\.\.\/\.\.\/outside\.png\n/);
  assert.doesNotMatch(notes, /retry: true/);
  assert.match(notes, /\nHow the person worked by hand: "Blocks by hand"\n\n- \[corner\.png\]\(img\/corner\.png\)\n\n```text\nCommand: _Box\n/);
  assert.match(notes, /\nPictures the person took \(2\), which show how the models looked then:\nOpen every file named below with your file reading tool before you answer\.\n\n/);
  assert.match(notes, /\n {2}File: .*note-1\.png \(corner\.png, from "Blocks by hand"; taken after the command _Box\)\n {2}File: .*note-2\.png \(from "Blocks by hand", taken after the command _BooleanUnion\)$/);
  // The pictures lie beside the views when the AI tool is asked.
  assert.ok(result.calls[0].files.includes('note-1.png') && result.calls[0].files.includes('note-2.png'), result.calls[0].files.join(', '));

  assert.match(sectionOf(prompt, 'named_entries'), /^Entry 1, which the notes name: parts\/mount\.3dm, "the wall is longer"\n\nOutcome: done\.\nWhat it said:\n- Moved the wall out by 0\.5 mm\.\n\nAn earlier script, entry-1\.py, from a version that edited parts:\n/);
  assert.equal(
    sectionOf(prompt, 'changed_since'),
    'What changed in the parts since the last try began\n\nparts/housing.3dm:\n' +
      '- changed: 00000000-0000-0000-0000-000000000001, layer "Parts", name "housing", box before x 0 to 1, y 0 to 1, z 0 to 0.5  (size 1 x 1 x 0.5) and now x 0 to 1, y 0 to 1, z 0 to 1  (size 1 x 1 x 1)',
  );
  assert.match(result.resolution(), /\n## Entry 2: parts\/housing\.3dm\n\n- section: Housing\n- issue: the corner blocks are missing\n- outcome: done\n/);

  // The new record carries the notes forward, without the retry line, with the history and
  // its pictures, and says which picture was left out.
  const written = result.resolution();
  assert.match(
    written,
    /\n- outcome: done\n- notes used: from resolved\/2026-01-14-080000\/resolution\.md\n {2}- do: add the blocks as Entry 1 did the wall, and look at the pictures\n {4}of the screws first\n {2}- history: \[blocks by hand\]\(#blocks-by-hand\)\n {2}- image: \.\.\/\.\.\/\.\.\/outside\.png\n- tries: 1\n/,
  );
  assert.match(written, /\n- pictures left out:\n {2}- \.\.\/\.\.\/\.\.\/outside\.png \(it lies outside the folder of the report\)\n/);
  assert.equal(written.split('<!--')[0].includes('retry: true'), false);
  assert.match(written, /\n## User Resolved\n\n### Blocks by hand\n\n- \[corner\.png\]\(img\/corner\.png\)\n/);
  assert.equal(fs.readFileSync(path.join(result.record, 'img', 'corner.png'), 'utf8'), 'png');
  assert.equal(fs.readFileSync(path.join(result.record, 'img', 'joined.png'), 'utf8'), 'png');

  // The survey of the try names the parts by their path from the folder of the report, and
  // holds no path of this machine.
  const surveyText = fs.readFileSync(path.join(result.record, 'entry-2.try-1.survey.json'), 'utf8');
  assert.deepEqual(Object.keys(JSON.parse(surveyText).parts), ['parts/housing.3dm']);
  assert.equal(surveyText.includes(folder), false);
  assert.equal(surveyText.includes(folder.split(path.sep).join('/')), false);
  assert.doesNotMatch(surveyText, /[A-Za-z]:[\\/]/);

  // Read back, the new record gives the entry its carried notes, and no retry: it was done.
  const { lastTry, fateOf, readRecords } = await import('../src/resolveNotes.mjs');
  const records = readRecords(folder, { fs, paths: path });
  assert.equal(records[0].stamp, STAMP);
  const found = lastTry({ master: 'parts/housing.3dm', issue: 'the corner blocks are missing' }, records);
  assert.equal(found.record.stamp, STAMP);
  assert.deepEqual(found.section.notes.map((note) => note.key), ['do', 'history', 'image']);
  assert.equal(fateOf(found).fate, 'run');
  assert.deepEqual(found.record.read.histories.map((history) => history.heading), ['Blocks by hand']);
});

test('a dry run says what the records ask of each entry, and shows the notes in the prompt', async (t) => {
  const folder = job(t, [...MOUNT, ...HOUSING]);
  retryRecord(folder);
  const before = fs.readdirSync(folder, { recursive: true }).sort();
  const result = await resolve(t, { folder, argv: ['--dry-run'] });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.calls.length, 0);
  assert.deepEqual(fs.readdirSync(folder, { recursive: true }).sort(), before);
  // Entry 1 was done in the earlier run but is not marked resolved, so it runs again; entry 2 is retried.
  assert.match(result.out, /\nEntry 1 \(line \d+\), section "Mount": to do\n {2}master: {3}parts\/mount\.3dm\n {2}issue: {4}the wall is longer\n {2}last try: resolved\/2026-01-14-080000\/resolution\.md, entry 1: done\n/);
  assert.match(result.out, /\nEntry 2 \(line \d+\), section "Housing": to do again, with the notes of its last try\n/);
  // The prompt shown is that of entry 1, the first to run; a run of entry 2 alone shows its notes.
  assert.match(result.out, /The prompt of entry 1, the first one left to do/);

  const alone = job(t, [...MOUNT, '  - resolved: 2026-01-14 08:10, resolved/2026-01-14-080000/resolution.md', ...HOUSING]);
  retryRecord(alone);
  const shown = await resolve(t, { folder: alone, argv: ['--dry-run'] });
  assert.equal(shown.code, 0, shown.err);
  assert.match(shown.out, /The prompt of entry 2, the first one left to do/);
  assert.match(shown.out, /\n<person_notes>\nNotes a person wrote after the last try\n/);
  assert.match(shown.out, /\n {2}File: resolved\/2026-01-14-080000\/img\/corner\.png \(corner\.png, from "Blocks by hand"; taken after the command _Box\)\n/);
  assert.match(shown.out, /\n<changed_since>\nWhat changed in the parts since the last try began\n\n\(Rhino fills this in during a real run\)\n<\/changed_since>\n/);
});

test('a record whose entries all wait or were done by hand shows that in a dry run too', async (t) => {
  const folder = job(t, MOUNT);
  earlier(folder, HEADER + section(1, 'parts/mount.3dm', 'the wall is longer', 'failed (IndexError: list index out of range)', ['- tries: 3', '- scripts: entry-1.py']));
  const result = await resolve(t, { folder, argv: ['--dry-run'] });
  assert.equal(result.code, 0, result.err);
  assert.match(result.out, /\nEntry 1 \(line \d+\), section "Mount": waits until its notes ask for a retry\n/);
  assert.match(result.out, /\nEvery entry that is left waits for notes or was resolved by hand: a real run marks those and starts nothing\.\n/);
});

test('the record a run writes reads back with no notes, and the entry waits until a person adds a retry line', withChecker, async (t) => {
  const folder = job(t, MOUNT);
  const bad = answer({ part: 'parts/mount.3dm', name: 'mount', width: 'wide' });
  const result = await resolve(t, { folder, answers: [bad, bad, bad, bad] });
  assert.equal(result.code, 1);
  const written = result.resolution();
  assert.match(written, /\n- outcome: failed \(/);
  // The help under the failed entry, and at the end of the file.
  assert.match(written, /\n<!-- To try this entry again, add bullets under its outcome line, then run\n/);
  assert.match(written, /\n<!-- ## User Resolved: put a heading here for each way you worked in Rhino,\n/);

  const { lastTry, fateOf, readRecords } = await import('../src/resolveNotes.mjs');
  const where = { master: 'parts/mount.3dm', issue: 'the wall is longer' };
  const before = lastTry(where, readRecords(folder, { fs, paths: path }));
  assert.deepEqual(before.section.notes, []);
  assert.equal(fateOf(before).fate, 'wait');

  // A person adds a retry line under the outcome, as the help says.
  const file = path.join(result.record, 'resolution.md');
  fs.writeFileSync(file, written.replace(/(\n- outcome: failed \([^\n]*\)\n)/, '$1  - retry: true\n  - do: find the walls by their layer\n'));
  const after = lastTry(where, readRecords(folder, { fs, paths: path }));
  assert.deepEqual(after.section.notes.map((note) => note.text), ['retry: true', 'do: find the walls by their layer']);
  assert.equal(fateOf(after).fate, 'retry');
});

// A record of a run that wrote lists: entry 1 wrote the list of the mount, and entry 2 failed
// its checks in every round; a person asks for a retry of entry 2.
function listRetryRecord(folder) {
  const text =
    HEADER +
    section(1, 'parts/mount.3dm', 'the wall is longer', 'done', [
      '- tries: 1',
      '- what the AI said:',
      '  - Moved the wall out.',
      '- lists:',
      '  - mount.md (written), 12 lines, for parts/mount.3dm; a copy is entry-1.mount.md',
      '- answers: entry-1.try-1.answer.md',
    ]) +
    section(2, 'parts/housing.3dm', 'the corner blocks are missing', 'failed (The parser found an error in the list of parts/housing.3dm:)\n  - retry: true\n  - do: start from the list Entry 1 wrote, and keep the width a number', [
      '- tries: 3',
      '- lists:',
      '  - not written: the last try still failed its checks (see "what went wrong" below)',
      '- checks:',
      '  - form: passed',
      '  - ListCheck: 1 list with errors',
      '- answers: entry-2.try-1.answer.md, entry-2.try-2.answer.md, entry-2.try-3.answer.md',
    ]) +
    '\n\n### Entry 2, try 3: what went wrong\n\n```text\nThe parser found an error in the list of parts/housing.3dm:\n- line 10: Cannot read width \'wide\'.\n```\n';
  const wide = answer({ width: 'wide' });
  earlier(folder, text, { 'entry-1.try-1.answer.md': MOUNT_GOOD, 'entry-2.try-1.answer.md': wide, 'entry-2.try-2.answer.md': wide, 'entry-2.try-3.answer.md': wide });
}

test('a retry after a run that wrote lists is told the lists of the last try, what its checks said and its last round, and the lists of an entry it names', withChecker, async (t) => {
  const folder = job(t, [...MOUNT, '  - resolved: 2026-01-14 08:10, resolved/2026-01-14-080000/resolution.md', ...HOUSING]);
  listRetryRecord(folder);
  const result = await resolve(t, { folder });
  assert.equal(result.code, 0, result.err);
  assert.match(result.err, /\nEntry 2 is tried again: resolved\/2026-01-14-080000\/resolution\.md asks for it\.\n/);

  const prompt = result.calls[0].stdin;
  assert.equal(
    sectionOf(prompt, 'earlier_try'),
    [
      'The last try of this entry',
      '',
      'It was made on 2026-01-14 08:00 (resolved/2026-01-14-080000/resolution.md). Outcome: failed (The parser found an error in the list of parts/housing.3dm:).',
      'It said nothing.',
      'This approach did not work. Do not repeat it unless the notes say to.',
      '',
      'What its checks said:',
      '- form: passed',
      '- ListCheck: 1 list with errors',
      '',
      'Its round 3, what went wrong:',
      '',
      'The parser found an error in the list of parts/housing.3dm:',
      "- line 10: Cannot read width 'wide'.",
      '',
      'Its list of parts/housing.3dm (from entry-2.try-3.answer.md):',
      '',
      '<earlier_list part="parts/housing.3dm">',
      LIST('housing', 'wide'),
      '</earlier_list>',
    ].join('\n'),
  );
  assert.equal(
    sectionOf(prompt, 'named_entries'),
    [
      'Entry 1, which the notes name: parts/mount.3dm, "the wall is longer"',
      '',
      'Outcome: done.',
      'What it said:',
      '- Moved the wall out.',
      '',
      'Its list of parts/mount.3dm (from entry-1.try-1.answer.md):',
      '',
      '<earlier_list part="parts/mount.3dm">',
      LIST('mount'),
      '</earlier_list>',
    ].join('\n'),
  );
  assert.doesNotMatch(prompt, /An earlier script/);
  assert.match(result.resolution(), /\n## Entry 2: parts\/housing\.3dm\n\n- section: Housing\n- issue: the corner blocks are missing\n- outcome: done\n- notes used: from resolved\/2026-01-14-080000\/resolution\.md\n {2}- do: start from the list Entry 1 wrote, and keep the width a number\n/);
});
