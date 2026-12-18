// What a resolve run keeps of itself: the names of its record, the marker of a resolved
// entry in the report, and the text of resolution.md.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseReport } from '../src/assemblyReport.mjs';
import { RECORD_FOLDER_NAME, RESOLUTION_FILE_NAME, addMarker, markerText, minuteText, recordStamp, resolutionText } from '../src/resolveRecord.mjs';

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
  assert.match(text, /^- model: the AI tool's own default\n- effort: the AI tool's own default\n- timeout: 600 seconds\n- repair rounds: 0\n- process: none\n\n## Entry 1: mount\.3dm\n\n- outcome: could not be done \(the part has no wall to move\)\n- tries: 1\n- ai tool: 1 call, 1 second\n$/m);
  assert.doesNotMatch(text, /rhino:|stopped early/);
});
