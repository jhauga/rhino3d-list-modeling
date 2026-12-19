// What a resolve run keeps of itself: the names of its record, the marker of a resolved
// entry in the report, and the text of resolution.md.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseReport } from '../src/assemblyReport.mjs';
import { parseResolution } from '../src/resolveNotes.mjs';
import {
  RECORD_FOLDER_NAME,
  RESOLUTION_FILE_NAME,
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

test('resolution.md: the settings of the run, then what came of each entry', () => {
  const text = resolutionText({
    reportName: 'assembly-report.md',
    started: WHEN,
    settings: { aiTool: 'claude', model: 'claude-opus-5-5', effort: undefined, timeout: 'none, no limit', repairRounds: 2, process: 'fdm' },
    rhino: '8.38.26343.13001',
    stopped: 'Rhino ended before it answered,\nwhen it was asked to run the script.',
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
        handSteps: ['Cut the threads by hand.'],
        written: [
          {
            path: 'parts/mount.3dm',
            backup: 'parts/.backup/mount-01-15-26.3dm',
            before: { objects: 4, solids: 4, box: [[-2.5977, -0.75, 0], [2.5977, 2.550431, 4.64631]], volume: 8.604640469, units: 'inches' },
            after: { objects: 4, solids: 4, box: [[-2.6127, -0.75, 0], [2.6127, 2.550431, 4.66131]], volume: 8.654085672, units: 'inches' },
          },
          { path: 'parts/smallBoard.3dm', backup: '', after: { objects: 1, solids: 1, box: null, volume: null, units: 'inches' } },
        ],
        placed: ['parts/smallBoard.3dm on the layer Assembly::Small Board'],
        replaced: ['parts/slideSwitch.3dm where parts/button.3dm was, 1 placement'],
        scripts: ['entry-1.try-1.py', 'entry-1.py'],
        failures: [{ try: 1, text: 'Traceback (most recent call last):\n  File "entry-1.py", line 3, in resolve\nNameError: name \'walls\' is not defined\n' }],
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
      '- repair rounds: 2',
      '- process: fdm',
      '- rhino: 8.38.26343.13001',
      '- the run stopped early: Rhino ended before it answered, when it was asked to run the script.',
      '',
      '## Entry 1: parts/mount.3dm',
      '',
      '- section: Mount',
      '- issue: outside walls length',
      '- outcome: done with hand steps',
      '- tries: 2',
      '- ai tool: 2 calls, 13 seconds, $0.0246',
      '- what the script said:',
      '  - Moved the outside walls out by 0.015 inches.',
      '- steps left for a person:',
      '  - Cut the threads by hand.',
      '- written:',
      '  - parts/mount.3dm, backup parts/.backup/mount-01-15-26.3dm',
      '    - before: 4 objects, 4 closed solids, box x -2.5977 to 2.5977, y -0.75 to 2.55043, z 0 to 4.64631, volume 8.60464',
      '    - after: 4 objects, 4 closed solids, box x -2.6127 to 2.6127, y -0.75 to 2.55043, z 0 to 4.66131, volume 8.65409',
      '  - parts/smallBoard.3dm, a new part',
      '    - after: 1 object, 1 closed solid',
      '- placed in the assembly:',
      '  - parts/smallBoard.3dm on the layer Assembly::Small Board',
      '- swapped in the assembly:',
      '  - parts/slideSwitch.3dm where parts/button.3dm was, 1 placement',
      '- scripts: entry-1.try-1.py, entry-1.py',
      '',
      '### Entry 1, try 1: what went wrong',
      '',
      '```text',
      'Traceback (most recent call last):',
      '  File "entry-1.py", line 3, in resolve',
      "NameError: name 'walls' is not defined",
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
});

test('a record of a run that used the defaults of the AI tool says so, and one call is one call', () => {
  const text = resolutionText({
    reportName: 'changes of may.md',
    started: WHEN,
    settings: { aiTool: 'gemini', timeout: '600 seconds', repairRounds: 0, process: 'none' },
    entries: [{ number: 1, master: 'mount.3dm', issues: [], outcome: 'could not be done', reason: 'the part has no wall to move', tries: 1, ai: { calls: 1, ms: 400 } }],
  });
  assert.match(text, /^- model: the AI tool's own default\n- effort: the AI tool's own default\n- timeout: 600 seconds\n- repair rounds: 0\n- process: none\n\n## Entry 1: mount\.3dm\n\n- outcome: could not be done \(the part has no wall to move\)\n- tries: 1\n- ai tool: 1 call, 1 second\n<!-- To try this entry again, /m);
  assert.ok(text.endsWith(`- ai tool: 1 call, 1 second\n${RETRY_HELP.join('\n')}\n\n${USER_RESOLVED_HELP.join('\n')}\n`));
  assert.doesNotMatch(text, /rhino:|stopped early/);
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
        scripts: ['entry-2.try-1.py', 'entry-2.try-2.py', 'entry-2.py'],
      },
      { number: 3, master: 'parts/base.3dm', issues: ['the notch'], outcome: 'waiting', reason: 'its last try, in resolved/2026-01-14-080000/resolution.md, could not be done', tries: 0 },
    ],
  });
  assert.match(
    text,
    /\n## Entry 2: parts\/bracket\.3dm\n\n- issue: take the top tab off\n- outcome: failed \(IndexError: list index out of range\)\n- notes used: from resolved\/2026-01-14-080000\/resolution\.md\n {2}- do: split the top along the fillets\n {4}and close the opening\n {4}- note: the arch is round\n {2}- history: \[tab off by hand\]\(#tab-off-by-hand\)\n- tries: 3\n- pictures left out:\n {2}- \.\.\/outside\.png \(it lies outside the folder of the report\)\n- scripts: entry-2\.try-1\.py, entry-2\.try-2\.py, entry-2\.py\n<!-- To try this entry again,/,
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
      { number: 1, master: 'parts/base.3dm', section: 'Base', issues: ['the walls are longer'], outcome: 'done', tries: 1, said: ['Moved the walls.'], handSteps: ['Check the fit.'], written: [{ path: 'parts/base.3dm', backup: 'parts/.backup/base-01-15-26.3dm', before: { objects: 1, solids: 1 }, after: { objects: 1, solids: 1 } }], prompts: ['entry-1.try-1.prompt.md'], scripts: ['entry-1.py'] },
      { number: 2, master: 'parts/bracket.3dm', section: 'Bracket', issues: ['take the top tab off'], outcome: 'could not be done', reason: 'no way fits', tries: 2, scripts: ['entry-2.try-1.py', 'entry-2.py'], failures: [{ try: 1, text: 'the box would leave a face on the arch', gaveUp: true }] },
      { number: 3, master: 'parts/base.3dm', issues: ['the notch'], outcome: 'failed', reason: 'IndexError: list index out of range', tries: 3, scripts: ['entry-3.py'] },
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
