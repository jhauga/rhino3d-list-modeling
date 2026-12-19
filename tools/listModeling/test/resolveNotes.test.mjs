// Reading what a person wrote in the record of an earlier resolve run: the notes under an
// entry, the histories under "## User Resolved", which record holds an entry's last try,
// what the run does with the entry, and what a retry is told.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import {
  LARGEST_PICTURE,
  MOST_PICTURES,
  anchorOf,
  changedSince,
  fateOf,
  lastTry,
  parseResolution,
  readRecords,
  retryContext,
  whatNotesAsk,
} from '../src/resolveNotes.mjs';
import { tempDir, writeSample } from './helpers.mjs';

// A record as a person leaves it after adding notes (placeholder data).
const NOTED = [
  '# Resolution',
  '',
  '- report: assembly-report.md',
  '- started: 2026-01-15 09:30',
  '- ai-tool: claude',
  '- repair rounds: 2',
  '- process: fdm',
  '',
  '## Entry 1: parts/base.3dm',
  '',
  '- section: Base',
  '- issue: the walls are longer',
  '- outcome: done',
  '- tries: 1',
  '- what the script said:',
  '  - Moved the outside walls out by 0.5 mm.',
  '- written:',
  '  - parts/base.3dm, backup parts/.backup/base-01-15-26.3dm',
  '    - before: 1 object, 1 closed solid',
  '- prompts: entry-1.try-1.prompt.md',
  '- scripts: entry-1.py',
  '',
  '## Entry 2: parts/bracket.3dm',
  '',
  '- section: Bracket',
  '- issue: take the top tab off, keep the top face flush',
  '- outcome: could not be done (the tab sits too close to the end of the arch)',
  '  - retry: true',
  '  - do: split the top along the tab\'s fillets, take the tab\'s faces out, and close the opening',
  '    from the edges around it',
  '  - history: [tab off by hand](#tab-off-by-hand)',
  '  ()-> a line for the person, not read',
  '- tries: 2',
  '- prompts: entry-2.try-1.prompt.md, entry-2.try-2.prompt.md',
  '- scripts: entry-2.try-1.py, entry-2.py',
  '<!-- To try this entry again, add bullets under its outcome line:',
  '       - retry: true',
  '       - do: what to do differently -->',
  '',
  '### Entry 2, try 1: what went wrong',
  '',
  '```text',
  '- retry: true',
  'IndexError: list index out of range',
  '```',
  '',
  '## Entry 3: parts/base.3dm',
  '',
  '- section: Base',
  '- issue: screw holes for the lid',
  '- outcome: could not be done (no screw was found to take the size from)',
  '  - user-support: two M3 screws placed in base.3dm on the layer Screws, where the holes go',
  '  - retry: true',
  '  - note: make them as Entry 1 did the walls',
  '- tries: 1',
  '- scripts: entry-3.py',
  '',
  '## Entry 4: parts/base.3dm',
  '',
  '- section: Base',
  '- issue: move the cable notch 10 mm to the left',
  '- outcome: failed (the notch\'s faces could not be moved)',
  '  - user-resolved: true',
  '- tries: 3',
  '- scripts: entry-4.try-1.py, entry-4.try-2.py, entry-4.py',
  '',
  '## User Resolved',
  '',
  'How the person worked in Rhino.',
  '',
  '### Tab off by hand',
  '',
  '- [split.png](img/split.png)',
  '- [patched.png](img/patched.png)',
  '',
  '#### What the pictures show',
  '',
  'The split, then the patch.',
  '',
  '```text',
  'Command: DupEdge',
  'Command: _Split',
  '-- ECHO img/split.png --',
  'Command: EdgeSrf',
  '-- echo img/patched.png --',
  'Command: _Join',
  '2 surfaces or polysurfaces joined into one closed polysurface.',
  '```',
  '',
  '<!-- ## User Resolved: put a heading here for each way you worked in Rhino. -->',
  '',
].join('\n');

test('a record with notes: the notes of each entry, word for word, and nothing the command wrote', () => {
  const read = parseResolution(NOTED);
  assert.equal(read.started, '2026-01-15 09:30');
  assert.equal(read.repairRounds, 2);
  assert.deepEqual(read.entries.map((entry) => [entry.number, entry.master, entry.outcome, entry.tries]), [
    [1, 'parts/base.3dm', 'done', 1],
    [2, 'parts/bracket.3dm', 'could not be done', 2],
    [3, 'parts/base.3dm', 'could not be done', 1],
    [4, 'parts/base.3dm', 'failed', 3],
  ]);
  const [first, second, third, fourth] = read.entries;
  assert.deepEqual(first.notes, []);
  assert.deepEqual(first.said, ['Moved the outside walls out by 0.5 mm.']);
  assert.deepEqual(first.issues, ['the walls are longer']);

  assert.equal(second.reason, 'the tab sits too close to the end of the arch');
  assert.deepEqual(second.scripts, ['entry-2.try-1.py', 'entry-2.py']);
  assert.deepEqual(
    second.notes.map((note) => [note.depth, note.key, note.text]),
    [
      [0, 'retry', 'retry: true'],
      [0, 'do', "do: split the top along the tab's fillets, take the tab's faces out, and close the opening\nfrom the edges around it"],
      [0, 'history', 'history: [tab off by hand](#tab-off-by-hand)'],
    ],
  );
  assert.deepEqual(third.notes.map((note) => note.key), ['usersupport', 'retry', 'note']);
  assert.deepEqual(fourth.notes.map((note) => [note.key, note.value]), [['userresolved', 'true']]);

  assert.deepEqual(whatNotesAsk(second), { retry: true, byHand: false, historyAnchors: ['tab-off-by-hand'], pictures: [] });
  assert.deepEqual(whatNotesAsk(fourth), { retry: false, byHand: true, historyAnchors: [], pictures: [] });
});

test('the histories under "## User Resolved": each heading, its pictures, and where the history marks them', () => {
  const { histories } = parseResolution(NOTED);
  assert.deepEqual(histories.map((history) => [history.level, history.heading, history.anchor]), [
    [3, 'Tab off by hand', 'tab-off-by-hand'],
    [4, 'What the pictures show', 'what-the-pictures-show'],
  ]);
  const [tab] = histories;
  assert.deepEqual(tab.links, [{ text: 'split.png', target: 'img/split.png' }, { text: 'patched.png', target: 'img/patched.png' }]);
  assert.deepEqual(tab.echoes, [{ target: 'img/split.png', after: '_Split' }, { target: 'img/patched.png', after: 'EdgeSrf' }]);
  // The level 4 heading and its code block belong to the history above it; the comment at the end does not.
  assert.ok(tab.lines.includes('#### What the pictures show'));
  assert.ok(tab.lines.includes('Command: EdgeSrf'));
  assert.ok(!tab.lines.some((line) => line.includes('<!--')));
  assert.equal(anchorOf('Wall Mounting Method'), 'wall-mounting-method');
  assert.equal(anchorOf('Tab off (by hand), v2!'), 'tab-off-by-hand-v2');
});

// A report folder with records in it, newest last in the list given.
function folderWith(t, records) {
  const folder = tempDir(t);
  for (const [stamp, text] of records) writeSample(folder, `resolved/${stamp}/resolution.md`, text);
  return folder;
}
const machine = (folder) => ({ reportFolder: folder, fs, paths: path });

// One entry of a record, in the shape the command writes it.
function section(number, master, issue, outcome, more = []) {
  return [`## Entry ${number}: ${master}`, '', `- issue: ${issue}`, `- outcome: ${outcome}`, ...more, ''].join('\n');
}
const header = (rounds = 2) => `# Resolution\n\n- started: 2026-01-15 09:30\n- repair rounds: ${rounds}\n\n`;

test('the last try of an entry is the newest record with the same master and first issue, whatever its number', (t) => {
  const folder = folderWith(t, [
    ['2026-01-14-080000', header() + section(1, 'parts/base.3dm', 'the walls are longer', 'could not be done (too thin)', ['- tries: 1', '- scripts: entry-1.py'])],
    ['2026-01-15-093000', header() + section(3, 'parts\\base.3dm', 'The  walls are LONGER', 'waiting (last try: resolved/2026-01-14-080000/resolution.md)')],
  ]);
  const records = readRecords(folder, { fs, paths: path });
  assert.deepEqual(records.map((record) => record.stamp), ['2026-01-15-093000', '2026-01-14-080000']);
  assert.equal(records[1].shown, 'resolved/2026-01-14-080000/resolution.md');

  // The newest record only says the entry waited, so the older one holds its last try.
  const found = lastTry({ master: 'parts/base.3dm', issue: 'the walls are longer' }, records);
  assert.equal(found.record.stamp, '2026-01-14-080000');
  assert.equal(found.section.number, 1);
  assert.equal(lastTry({ master: 'parts/lid.3dm', issue: 'the walls are longer' }, records), null);
  assert.equal(lastTry({ master: 'parts/base.3dm', issue: 'another issue' }, records), null);
  assert.deepEqual(readRecords(tempDir(t), { fs, paths: path }), []);
});

test('what a run does with an entry, by its last try and the notes under it', (t) => {
  const cases = [
    ['nothing tried', null, 'run'],
    ['stopped', section(1, 'a.3dm', 'x', 'not done (The run was stopped with Ctrl+C.)', ['- tries: 1', '- scripts: entry-1.py']), 'run'],
    ['stopped before a script', section(1, 'a.3dm', 'x', 'not done (claude did not answer within 30 minutes)', ['- tries: 1']), 'run'],
    ['could not be done', section(1, 'a.3dm', 'x', 'could not be done (no way fits)', ['- tries: 1', '- scripts: entry-1.py']), 'wait'],
    ['failed', section(1, 'a.3dm', 'x', 'failed (IndexError: list index out of range)', ['- tries: 3', '- scripts: entry-1.py']), 'wait'],
    ['an older not done whose tries all ran', section(1, 'a.3dm', 'x', 'not done (IndexError: list index out of range)', ['- tries: 3', '- scripts: entry-1.try-1.py, entry-1.py']), 'wait'],
    ['an older not done with tries left', section(1, 'a.3dm', 'x', 'not done (IndexError: list index out of range)', ['- tries: 2', '- scripts: entry-1.py']), 'run'],
    ['done before', section(1, 'a.3dm', 'x', 'done', ['- tries: 1', '- scripts: entry-1.py']), 'run'],
    ['a retry asked', section(1, 'a.3dm', 'x', 'could not be done (no way fits)\n  - retry: yes', ['- tries: 1', '- scripts: entry-1.py']), 'retry'],
    ['resolved by hand', section(1, 'a.3dm', 'x', 'failed (no way fits)\n  - Resolved By Hand: TRUE', ['- tries: 3', '- scripts: entry-1.py']), 'by-hand'],
    ['retry false', section(1, 'a.3dm', 'x', 'could not be done (no way fits)\n  - retry: false', ['- tries: 1', '- scripts: entry-1.py']), 'wait'],
  ];
  for (const [name, text, fate] of cases) {
    if (text === null) {
      assert.equal(fateOf(null).fate, fate, name);
      continue;
    }
    const records = readRecords(folderWith(t, [['2026-01-15-093000', header() + text]]), { fs, paths: path });
    const found = lastTry({ master: 'a.3dm', issue: 'x' }, records);
    assert.equal(fateOf(found).fate, fate, name);
  }
  // The outcome of an older not done whose tries all ran is failed.
  const old = readRecords(folderWith(t, [['2026-01-15-093000', header() + cases[5][1]]]), { fs, paths: path });
  assert.equal(fateOf(lastTry({ master: 'a.3dm', issue: 'x' }, old)).outcome, 'failed');

  // An entry that was not reached, or skipped, is passed over for an older record.
  const passed = readRecords(
    folderWith(t, [
      ['2026-01-14-080000', header() + cases[3][1]],
      ['2026-01-15-093000', header() + section(1, 'a.3dm', 'x', 'not reached')],
      ['2026-01-16-093000', header() + section(1, 'a.3dm', 'x', 'skipped (resolved before: 2026-01-13 10:00)')],
    ]),
    { fs, paths: path },
  );
  assert.equal(lastTry({ master: 'a.3dm', issue: 'x' }, passed).record.stamp, '2026-01-14-080000');
});

test('what a retry is told: the earlier script, the notes without the retry line, the history and its pictures', (t) => {
  const folder = folderWith(t, [['2026-01-15-093000', NOTED]]);
  writeSample(folder, 'resolved/2026-01-15-093000/entry-2.py', 'def resolve(context):\n    context.cannot("the tab sits too close to the end of the arch")\n');
  writeSample(folder, 'resolved/2026-01-15-093000/img/split.png', 'png');
  writeSample(folder, 'resolved/2026-01-15-093000/img/patched.png', 'png');
  const records = readRecords(folder, { fs, paths: path });
  const found = lastTry({ master: 'parts/bracket.3dm', issue: 'take the top tab off, keep the top face flush' }, records);
  assert.equal(fateOf(found).fate, 'retry');

  const told = retryContext(found, machine(folder));
  assert.equal(told.record, 'resolved/2026-01-15-093000/resolution.md');
  assert.equal(told.started, '2026-01-15 09:30');
  assert.equal(told.outcome, 'could not be done');
  assert.equal(told.reason, 'the tab sits too close to the end of the arch');
  assert.equal(told.scriptName, 'entry-2.py');
  assert.match(told.script, /context\.cannot/);
  assert.deepEqual(told.notes.map((note) => note.key), ['do', 'history']);
  assert.deepEqual(told.histories.map((history) => history.heading), ['Tab off by hand']);
  assert.deepEqual(
    told.pictures.map((picture) => [picture.name, path.basename(picture.source), picture.words]),
    [
      ['note-1.png', 'split.png', 'split.png, from "Tab off by hand"; taken after the command _Split'],
      ['note-2.png', 'patched.png', 'patched.png, from "Tab off by hand"; taken after the command EdgeSrf'],
    ],
  );
  assert.deepEqual(told.leftOut, []);
  assert.deepEqual(told.named, []);
  assert.equal(told.survey, null);
});

test('pictures: only PNG, JPEG, GIF and WebP inside the folder of the report, 5 MB each, 8 in all', (t) => {
  const pictures = Array.from({ length: 10 }, (_, index) => `img/p${index + 1}.png`);
  const notes = [
    `  - images: ${pictures.slice(0, 9).join(', ')}`,
    '  - image: [outside](../../../elsewhere/shot.png)',
    '  - picture: img/notes.txt',
    '  - picture: img/missing.png',
    '  - picture: img/huge.jpg',
    '  - retry: true',
  ];
  const folder = folderWith(t, [['2026-01-15-093000', header() + section(1, 'a.3dm', 'x', `could not be done (no way fits)\n${notes.join('\n')}`, ['- tries: 1'])]]);
  for (const picture of pictures) writeSample(folder, `resolved/2026-01-15-093000/${picture}`, 'png');
  writeSample(folder, 'resolved/2026-01-15-093000/img/notes.txt', 'text');
  fs.mkdirSync(path.join(path.dirname(folder), 'elsewhere'), { recursive: true });
  const huge = path.join(folder, 'resolved', '2026-01-15-093000', 'img', 'huge.jpg');
  fs.writeFileSync(huge, Buffer.alloc(LARGEST_PICTURE + 1));

  const told = retryContext(lastTry({ master: 'a.3dm', issue: 'x' }, readRecords(folder, { fs, paths: path })), machine(folder));
  assert.equal(told.pictures.length, MOST_PICTURES);
  assert.deepEqual(told.pictures.map((picture) => picture.name), ['note-1.png', 'note-2.png', 'note-3.png', 'note-4.png', 'note-5.png', 'note-6.png', 'note-7.png', 'note-8.png']);
  assert.deepEqual(told.leftOut, [
    { target: 'img/p9.png', why: 'a prompt takes at most 8 pictures' },
    { target: '../../../elsewhere/shot.png', why: 'it lies outside the folder of the report' },
    { target: 'img/notes.txt', why: 'it is no PNG, JPEG, GIF or WebP picture' },
    { target: 'img/missing.png', why: 'it was not found' },
    { target: 'img/huge.jpg', why: 'it is larger than 5 MB' },
  ]);
});

test('an entry the notes name comes along with its script, at most two, never the entry itself', (t) => {
  const named = '  - do: as Entry 1 did, and Entry 4 and Entry 3 and entry 2 after it\n  - retry: true';
  const text = header()
    + section(1, 'a.3dm', 'walls', 'done', ['- what the script said:', '  - Moved the walls.', '- tries: 1', '- scripts: entry-1.py'])
    + section(2, 'a.3dm', 'x', `could not be done (no way fits)\n${named}`, ['- tries: 1', '- scripts: entry-2.py'])
    + section(4, 'b.3dm', 'y', 'done', ['- tries: 1', '- scripts: entry-4.py']);
  const folder = folderWith(t, [['2026-01-15-093000', text]]);
  writeSample(folder, 'resolved/2026-01-15-093000/entry-1.py', 'def resolve(context):\n    context.say("walls")\n');
  const told = retryContext(lastTry({ master: 'a.3dm', issue: 'x' }, readRecords(folder, { fs, paths: path })), machine(folder));
  // Entry 3 is not in the record, entry 2 is the entry itself.
  assert.deepEqual(told.named.map((entry) => [entry.number, entry.outcome, entry.scriptName]), [[1, 'done', 'entry-1.py'], [4, 'done', 'entry-4.py']]);
  assert.deepEqual(told.named[0].said, ['Moved the walls.']);
  assert.match(told.named[0].script, /context\.say\("walls"\)/);
  assert.equal(told.named[1].script, null);
});

test('the survey a try kept is read, and what changed in the parts since is found by object id', (t) => {
  const box = (z) => [[0, 0, 0], [1, 1, z]];
  const before = {
    'parts/base.3dm': { objects: [{ id: 'a', layer: 'Base', name: '', kind: 'brep', box: box(1), volume: 1 }, { id: 'b', layer: 'Base', name: 'lid', kind: 'brep', box: box(1), volume: 1 }] },
    'parts/lid.3dm': { objects: [{ id: 'c', layer: 'Lid', name: '', kind: 'brep', box: box(1), volume: 1 }] },
  };
  const now = {
    'parts/base.3dm': {
      objects: [
        { id: 'a', layer: 'Base', name: '', kind: 'brep', box: box(1.5), volume: 1.5 },
        { id: 's', layer: 'Screws', name: 'M3', kind: 'brep', box: box(0.2), volume: 0.01 },
      ],
    },
    'parts/lid.3dm': { objects: [{ id: 'c', layer: 'Lid', name: '', kind: 'brep', box: box(1), volume: 1 }] },
    'parts/new.3dm': { objects: [{ id: 'n', layer: 'New', name: '', kind: 'brep', box: box(1), volume: 1 }] },
  };
  const changes = changedSince(before, now);
  assert.deepEqual(changes.map((change) => change.part), ['parts/base.3dm']);
  const [base] = changes;
  assert.deepEqual(base.added.map((object) => object.id), ['s']);
  assert.deepEqual(base.changed.map((change) => [change.before.volume, change.now.volume]), [[1, 1.5]]);
  assert.deepEqual(base.gone.map((object) => object.id), ['b']);
  assert.deepEqual(changedSince(null, now), []);

  // The survey file of the last try, beside its prompt.
  const folder = folderWith(t, [['2026-01-15-093000', header() + section(2, 'a.3dm', 'x', 'failed (no way fits)\n  - retry: true', ['- tries: 3'])]]);
  writeSample(folder, 'resolved/2026-01-15-093000/entry-2.try-3.survey.json', JSON.stringify({ parts: before }));
  const told = retryContext(lastTry({ master: 'a.3dm', issue: 'x' }, readRecords(folder, { fs, paths: path })), machine(folder));
  assert.deepEqual(told.survey, { parts: before });
});
