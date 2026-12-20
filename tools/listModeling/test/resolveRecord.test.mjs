// What a resolve run keeps of itself: the names of its record, the marker of a resolved
// entry in the report, and the text of resolution.md.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseReport } from '../src/assemblyReport.mjs';
import { parseResolution } from '../src/resolveNotes.mjs';
import {
  RECORD_FOLDER_NAME,
  RESOLUTION_FILE_NAME,
  LISTS_HELP,
  RETRY_HELP,
  USER_RESOLVED_HELP,
  addMarker,
  markerText,
  minuteText,
  recordStamp,
  resolutionText,
} from '../src/resolveRecord.mjs';

const WHEN = new Date(2026, 0, 15, 9, 30, 7);

test('the record of a run is named after the moment the run started', () => {
  assert.equal(RECORD_FOLDER_NAME, 'resolved');
  assert.equal(RESOLUTION_FILE_NAME, 'resolution.md');
  assert.equal(recordStamp(WHEN), '2026-01-15-093007');
  assert.equal(recordStamp(new Date(2026, 11, 31, 23, 59, 59)), '2026-12-31-235959');
  assert.equal(minuteText(WHEN), '2026-01-15 09:30');
  assert.equal(minuteText(new Date(2026, 9, 5, 0, 0, 0)), '2026-10-05 00:00');
});

test('the marker names the minute and the record, and says when steps are left for a person', () => {
  assert.equal(markerText({ when: WHEN, stamp: '2026-01-15-093007', handSteps: false }), 'resolved: 2026-01-15 09:30, resolved/2026-01-15-093007/resolution.md');
  assert.equal(
    markerText({ when: WHEN, stamp: '2026-01-15-093007', handSteps: true }),
    'resolved: 2026-01-15 09:30, resolved/2026-01-15-093007/resolution.md (hand steps left)',
  );
});

const REPORT = [
  '# Assembly Report',
  '',
  '- assembly: assembly.3dm',
  '',
  '- master: parts/mount.3dm',
  '  - issue: the wall is longer',
  '  - affected parts:',
  '    - housing.3dm',
  '      - do: extend the walls that meet the mount',
  '',
  '## Housing',
  '',
  '- master: parts/housing.3dm',
  '',
  '* master: parts/lid.3dm',
  '\t* issue: the lid is too tight',
  '',
].join('\n');

test('the marker becomes the last bullet under the master of its entry, as deep as the first bullet there', () => {
  const [first, second, third] = parseReport(REPORT).entries;
  const marker = markerText({ when: WHEN, stamp: '2026-01-15-093007', handSteps: false });

  const one = addMarker(REPORT, first, marker);
  assert.equal(one.split('\n')[9], `  - ${marker}`);
  assert.equal(one.split('\n').length, REPORT.split('\n').length + 1);
  assert.deepEqual(parseReport(one).entries.map((entry) => entry.resolved?.text ?? null), [marker.slice('resolved: '.length), null, null]);
  // The line is a bullet of the master, not of the part above it.
  assert.equal(parseReport(one).entries[0].affected.parts[0].nested.length, 1);

  // An entry without a bullet under it gets the marker two spaces in; a tab stays a tab.
  const two = addMarker(one, second, marker, 1);
  assert.equal(two.split('\n')[14], `  - ${marker}`);
  const three = addMarker(two, third, marker, 2);
  assert.equal(three.split('\n').at(-2), `\t- ${marker}`);
  assert.deepEqual(parseReport(three).entries.map((entry) => entry.resolved !== null), [true, true, true]);
  assert.deepEqual(parseReport(three).problems, []);

  // Everything else of the report is as it was.
  assert.equal(three.split('\n').filter((line) => !line.includes('resolved:')).join('\n'), REPORT);
});

test('the line ends and the byte order mark of a report stay as they are', () => {
  const windows = `﻿${REPORT.replace(/\n/g, '\r\n')}`;
  const [first] = parseReport(windows).entries;
  const marked = addMarker(windows, first, 'resolved: 2026-01-15 09:30, resolved/2026-01-15-093007/resolution.md');

  assert.ok(marked.startsWith('﻿# Assembly Report\r\n'));
  assert.equal(marked.split('\r\n').length, REPORT.split('\n').length + 1);
  assert.doesNotMatch(marked.replace(/\r\n/g, ''), /[\r\n]/);
  assert.equal(parseReport(marked).entries[0].resolved.line, 10);
});

test('resolution.md: the settings of the run, where the lists go, then what came of each entry', () => {
  const text = resolutionText({
    reportName: 'assembly-report.md',
    started: WHEN,
    settings: { aiTool: 'claude', model: 'claude-opus-5-5', effort: undefined, timeout: 'none, no limit', repairRounds: 3, process: 'fdm' },
    rhino: '8.38.26343.13001',
    output: 'lists',
    stopped: 'Rhino ended before it answered,\nwhen it was asked to build the lists.',
    entries: [
      {
        number: 1,
        master: 'parts/mount.3dm',
        section: 'Mount',
        issues: ['outside walls length'],
        outcome: 'done with hand steps',
        tries: 2,
        ai: { calls: 2, ms: 13400, costUsd: 0.0246 },
        said: ['Moved the outside walls out by 0.015 inches.'],
        starting: ['parts/mount.3dm: the list the part carries, 40 lines; 1 built differently'],
        lists: ['mount.md (written), 42 lines, for parts/mount.3dm; a copy is entry-1.mount.md'],
        checks: ['form: passed', 'ListCheck: passed', 'build of parts/mount.3dm: 4 objects', 'compare parts/mount.3dm with the part: 3 same, 1 different; changed on purpose: "Walls"', 'placed together: no overlap'],
        fits: ['housing.3dm in mount.3dm: slide, 0.2 mm a side, carried by mount.3dm: measured 0.2 mm'],
        frozen: ['mount-kept/logo.3dm: "Logo" of parts/mount.3dm, alone, where it is'],
        handSteps: ['Cut the threads by hand.'],
        built: 'built/entry-1/',
        prompts: ['entry-1.try-1.prompt.md', 'entry-1.try-2.prompt.md'],
        answers: ['entry-1.try-1.answer.md', 'entry-1.try-2.answer.md'],
        failures: [{ try: 1, text: 'The parser found an error in the list of parts/mount.3dm:\n- line 7: Cannot read width \'wide\'.\n' }],
      },
      { number: 2, master: 'parts/housing.3dm', section: '', issues: [], outcome: 'skipped', reason: 'resolved before: 2026-01-14 16:02, resolved/2026-01-14-160201/resolution.md', tries: 0 },
      { number: 3, master: 'parts/lid.3dm', section: 'Housing', issues: ['the lid is too tight', 'the lip is too thin'], outcome: 'not reached', tries: 0 },
    ],
  });

  assert.equal(
    text,
    [
      '# Resolution',
      '',
      '- report: assembly-report.md',
      '- started: 2026-01-15 09:30',
      '- ai-tool: claude',
      '- model: claude-opus-5-5',
      "- effort: the AI tool's own default",
      '- timeout: none, no limit',
      '- repair rounds: 3',
      '- process: fdm',
      '- rhino: 8.38.26343.13001',
      '- lists go to: lists',
      '- the run stopped early: Rhino ended before it answered, when it was asked to build the lists.',
      '',
      ...LISTS_HELP,
      '',
      '## Entry 1: parts/mount.3dm',
      '',
      '- section: Mount',
      '- issue: outside walls length',
      '- outcome: done with hand steps',
      '- tries: 2',
      '- ai tool: 2 calls, 13 seconds, $0.0246',
      '- what the AI said:',
      '  - Moved the outside walls out by 0.015 inches.',
      '- starting lists:',
      '  - parts/mount.3dm: the list the part carries, 40 lines; 1 built differently',
      '- lists:',
      '  - mount.md (written), 42 lines, for parts/mount.3dm; a copy is entry-1.mount.md',
      '- checks:',
      '  - form: passed',
      '  - ListCheck: passed',
      '  - build of parts/mount.3dm: 4 objects',
      '  - compare parts/mount.3dm with the part: 3 same, 1 different; changed on purpose: "Walls"',
      '  - placed together: no overlap',
      '- fits:',
      '  - housing.3dm in mount.3dm: slide, 0.2 mm a side, carried by mount.3dm: measured 0.2 mm',
      '- frozen copies:',
      '  - mount-kept/logo.3dm: "Logo" of parts/mount.3dm, alone, where it is',
      '- steps left for a person:',
      '  - Cut the threads by hand.',
      '- built: built/entry-1/',
      '- prompts: entry-1.try-1.prompt.md, entry-1.try-2.prompt.md',
      '- answers: entry-1.try-1.answer.md, entry-1.try-2.answer.md',
      '',
      '### Entry 1, try 1: what went wrong',
      '',
      '```text',
      'The parser found an error in the list of parts/mount.3dm:',
      "- line 7: Cannot read width 'wide'.",
      '```',
      '',
      '## Entry 2: parts/housing.3dm',
      '',
      '- outcome: skipped (resolved before: 2026-01-14 16:02, resolved/2026-01-14-160201/resolution.md)',
      '',
      '## Entry 3: parts/lid.3dm',
      '',
      '- section: Housing',
      '- issue: the lid is too tight',
      '- issue: the lip is too thin',
      '- outcome: not reached',
      '',
      ...USER_RESOLVED_HELP,
      '',
    ].join('\n'),
  );

  // What the command wrote reads back as its own lines, and as no notes.
  const read = parseResolution(text);
  assert.deepEqual(read.entries[0].notes, []);
  assert.deepEqual(read.entries[0].said, ['Moved the outside walls out by 0.015 inches.']);
  assert.deepEqual(read.entries[0].lists, ['mount.md (written), 42 lines, for parts/mount.3dm; a copy is entry-1.mount.md']);
  assert.equal(read.entries[0].checks.length, 5);
  assert.deepEqual(read.entries[0].answers, ['entry-1.try-1.answer.md', 'entry-1.try-2.answer.md']);
});

test('a record of a run that used the defaults of the AI tool says so, and one call is one call', () => {
  const text = resolutionText({
    reportName: 'changes of may.md',
    started: WHEN,
    settings: { aiTool: 'gemini', timeout: '600 seconds', repairRounds: 0, process: 'none' },
    entries: [{ number: 1, master: 'mount.3dm', issues: [], outcome: 'could not be done', reason: 'the part has no wall to move', tries: 1, ai: { calls: 1, ms: 400 } }],
  });
  assert.match(text, /^- model: the AI tool's own default\n- effort: the AI tool's own default\n- timeout: 600 seconds\n- repair rounds: 0\n- process: none\n\n<!-- A list rebuilds a whole part\.[\s\S]*?-->\n\n## Entry 1: mount\.3dm\n\n- outcome: could not be done \(the part has no wall to move\)\n- tries: 1\n- ai tool: 1 call, 1 second\n<!-- To try this entry again, /m);
  assert.ok(text.endsWith(`- ai tool: 1 call, 1 second\n${RETRY_HELP.join('\n')}\n\n${USER_RESOLVED_HELP.join('\n')}\n`));
  assert.doesNotMatch(text, /rhino:|stopped early/);
  assert.doesNotMatch(text, /- script:|- reset:/);
});

test('a record names the script the run wrote, and what a reset moved, so that a later reset finds them', () => {
  const base = { reportName: 'assembly-report.md', started: WHEN, settings: { aiTool: 'claude', timeout: 'none, no limit', repairRounds: 3, process: 'fdm' }, output: 'lists', entries: [] };
  const moved = resolutionText({
    ...base,
    script: 'rebuild.bat',
    reset: [
      { from: 'resolved/2026-01-10-080000', to: '.archive/resolved/2026-01-10-080000' },
      { from: 'lists/mount.md', to: '.archive/mount.md' },
    ],
  });
  assert.match(
    moved,
    /\n- lists go to: lists\n- script: rebuild\.bat\n- reset: moved into \.archive what earlier runs wrote\n {2}- resolved\/2026-01-10-080000 -> \.archive\/resolved\/2026-01-10-080000\n {2}- lists\/mount\.md -> \.archive\/mount\.md\n\n/,
  );
  assert.match(resolutionText({ ...base, reset: [] }), /\n- reset: nothing earlier runs wrote was there to move\n\n/);
  // The lines are read past as settings of the record: no entry, no note.
  assert.deepEqual(parseResolution(moved).entries, []);
});

test('a retry carries its notes forward without the retry line, with the histories it used; a failed entry gets the help', () => {
  const history = { heading: 'Tab off by hand', level: 3, lines: ['- [split.png](img/split.png)', '', '```text', 'Command: _Split', '-- ECHO img/split.png --', '```'] };
  const text = resolutionText({
    reportName: 'assembly-report.md',
    started: WHEN,
    settings: { aiTool: 'claude', timeout: 'none, no limit', repairRounds: 2, process: 'fdm' },
    entries: [
      {
        number: 2,
        master: 'parts/bracket.3dm',
        issues: ['take the top tab off'],
        outcome: 'failed',
        reason: 'IndexError: list index out of range',
        tries: 3,
        notesUsed: {
          from: 'resolved/2026-01-14-080000/resolution.md',
          notes: [
            { depth: 0, text: 'do: split the top along the fillets\nand close the opening' },
            { depth: 1, text: 'note: the arch is round' },
            { depth: 0, text: 'history: [tab off by hand](#tab-off-by-hand)' },
          ],
          histories: [history],
        },
        leftOut: [{ target: '../outside.png', why: 'it lies outside the folder of the report' }],
        answers: ['entry-2.try-1.answer.md', 'entry-2.try-2.answer.md', 'entry-2.try-3.answer.md'],
      },
      { number: 3, master: 'parts/base.3dm', issues: ['the notch'], outcome: 'waiting', reason: 'its last try, in resolved/2026-01-14-080000/resolution.md, could not be done', tries: 0 },
    ],
  });
  assert.match(
    text,
    /\n## Entry 2: parts\/bracket\.3dm\n\n- issue: take the top tab off\n- outcome: failed \(IndexError: list index out of range\)\n- notes used: from resolved\/2026-01-14-080000\/resolution\.md\n {2}- do: split the top along the fillets\n {4}and close the opening\n {4}- note: the arch is round\n {2}- history: \[tab off by hand\]\(#tab-off-by-hand\)\n- tries: 3\n- pictures left out:\n {2}- \.\.\/outside\.png \(it lies outside the folder of the report\)\n- answers: entry-2\.try-1\.answer\.md, entry-2\.try-2\.answer\.md, entry-2\.try-3\.answer\.md\n<!-- To try this entry again,/,
  );
  assert.doesNotMatch(text, /retry: true\n(?![\s\S]*-->)/);
  // A waiting entry gets no help: its notes are written in the record of its last try.
  assert.match(text, /\n## Entry 3: parts\/base\.3dm\n\n- issue: the notch\n- outcome: waiting \(its last try, in resolved\/2026-01-14-080000\/resolution\.md, could not be done\)\n\n## User Resolved\n\n### Tab off by hand\n\n- \[split\.png\]\(img\/split\.png\)\n/);
  assert.ok(text.endsWith(`-- ECHO img/split.png --\n\`\`\`\n\n${USER_RESOLVED_HELP.join('\n')}\n`));
});

test('what the command writes reads back as no notes; the lines a person adds do, and the help comments never', () => {
  const written = resolutionText({
    reportName: 'assembly-report.md',
    started: WHEN,
    settings: { aiTool: 'claude', timeout: 'none, no limit', repairRounds: 2, process: 'fdm' },
    entries: [
      {
        number: 1,
        master: 'parts/base.3dm',
        section: 'Base',
        issues: ['the walls are longer'],
        outcome: 'done',
        tries: 1,
        said: ['Moved the walls.'],
        starting: ['parts/base.3dm: the list the part carries, 12 lines; it builds the part as it is'],
        lists: ['base.md (written), 12 lines, for parts/base.3dm; a copy is entry-1.base.md'],
        checks: ['form: passed', 'ListCheck: passed'],
        fits: ['lid.3dm on base.3dm: snug, 0.15 mm a side, carried by lid.3dm: measured 0.15 mm'],
        handSteps: ['Check the fit.'],
        built: 'built/entry-1/',
        prompts: ['entry-1.try-1.prompt.md'],
        answers: ['entry-1.try-1.answer.md'],
      },
      { number: 2, master: 'parts/bracket.3dm', section: 'Bracket', issues: ['take the top tab off'], outcome: 'could not be done', reason: 'no way fits', tries: 2, answers: ['entry-2.try-1.answer.md', 'entry-2.try-2.answer.md'], failures: [{ try: 1, text: 'the box would leave a face on the arch', gaveUp: true }] },
      { number: 3, master: 'parts/base.3dm', issues: ['the notch'], outcome: 'failed', reason: 'The parser found an error in the list of parts/base.3dm:', tries: 4, lists: ['not written: the last try still failed its checks (see "what went wrong" below)'], answers: ['entry-3.try-4.answer.md'] },
    ],
  });
  const read = parseResolution(written);
  assert.deepEqual(read.entries.map((entry) => entry.notes.length), [0, 0, 0]);
  assert.deepEqual(read.entries[0].said, ['Moved the walls.']);
  assert.deepEqual(read.entries[0].handSteps, ['Check the fit.']);
  assert.deepEqual(read.histories, []);

  // A person adds notes under the outcome of entry 2 and a history at the end, as the help says.
  const lines = written.split('\n');
  const outcome = lines.indexOf('- outcome: could not be done (no way fits)');
  lines.splice(outcome + 1, 0, '  - retry: true', '  - do: take the faces out and close the opening', '    - history: [by hand](#by-hand)');
  lines.push('## User Resolved', '', '### By hand', '', '```text', 'Command: _Split', '-- ECHO img/a.png --', '```', '');
  const edited = parseResolution(lines.join('\n'));
  assert.deepEqual(edited.entries[1].notes.map((note) => [note.depth, note.text]), [
    [0, 'retry: true'],
    [0, 'do: take the faces out and close the opening'],
    [1, 'history: [by hand](#by-hand)'],
  ]);
  assert.deepEqual([edited.entries[0].notes.length, edited.entries[2].notes.length], [0, 0]);
  assert.deepEqual(edited.histories.map((history) => [history.heading, history.echoes]), [['By hand', [{ target: 'img/a.png', after: '_Split' }]]]);
});
