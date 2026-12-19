// A resolve run from start to end, with a stand-in for the AI tool and a stand-in for
// Rhino: the tries, the record, the marker in the report, the summary, the ways a run
// stops early, the settings, and the dry run.

import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { DEFAULTS, NO_TIME_LIMIT } from '../src/resolve.mjs';
import { planEntry, settle } from '../src/resolveReport.mjs';
import { RESOLVE_GIVE_UP_CLOSING_LINE } from '../src/resolvePrompt.mjs';
import { parseCommandLine } from '../src/cli.mjs';
import { EXIT, ToolError } from '../src/errors.mjs';
import { startProgram } from '../src/spawn.mjs';
import { SYSTEM, TOOL_DIR, readJson, runTool, runWithFake, tempDir, writeSample } from './helpers.mjs';

const FAKE_RHINO = path.join(TOOL_DIR, 'test', 'fakes', 'fake-rhino-resolve.mjs');
const STAMP = '2026-01-15-093000';
const NOW = () => new Date(2026, 0, 15, 9, 30, 0);

// What the AI answers: a script inside a Python block, with words around it.
const answer = (script) => `Here is the script.\n\n\`\`\`python\n${script}\`\`\`\n\nIt changes the master only.\n`;
const GOOD = 'def resolve(context):\n    doc = context.master\n    context.say("Moved the outside walls out by 0.015 inches.")\n';
const BAD = 'def resolve(context):\n    doc = context.master\n    wall = walls[4]\n';

const MOUNT = ['- master: parts/mount.3dm', '  - issue: the wall is longer', '  - affected parts:', '    - housing.3dm'];
const HOUSING = ['', '## Housing', '', '- master: parts/housing.3dm', '  - issue: the corner blocks are missing'];

// A folder with an assembly, three parts and a report of the entries given.
function job(t, entries = MOUNT) {
  const folder = tempDir(t);
  for (const file of ['assembly.3dm', 'parts/mount.3dm', 'parts/housing.3dm', 'parts/slideSwitch.3dm']) writeSample(folder, file);
  fs.writeFileSync(path.join(folder, 'assembly-report.md'), ['# Assembly Report', '', '- assembly: assembly.3dm', '', ...entries, ''].join('\n'));
  return folder;
}

const SIGNALS = ['SIGINT', 'SIGTERM'];
const listing = (folder) => fs.readdirSync(folder, { recursive: true }).map((name) => name.split(path.sep).join('/')).sort();
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const until = async (check, limitMs = 5000) => {
  const deadline = Date.now() + limitMs;
  while (!check()) {
    if (Date.now() >= deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  return true;
};

/**
 * Runs `--resolve` on a job folder with both stand-ins.
 *
 * @param {import('node:test').TestContext} t
 * @param {object} [options]
 * @param {string[]} [options.entries] the lines of the entries of the report
 * @param {string[]} [options.answers] what the AI answers, call after call; the last is repeated
 * @param {string} [options.answerNames] in place of `answers`: the names of answers the stand-in
 *   for the AI knows by itself, such as "exit"
 * @param {string} [options.words] how the stand-in Rhino answers, as _LIST_MODELING_FAKE_RHINO takes it
 * @param {string[]} [options.argv] more options for the command
 * @param {Record<string, string>} [options.env]
 * @param {string} [options.folder] a job folder that is there already
 * @param {object} [options.overrides] more parts of the machine of the run
 */
async function resolve(t, { entries, answers = [answer(GOOD)], answerNames, words = '', argv = [], env = {}, folder = job(t, entries), overrides = {} } = {}) {
  const answersFolder = tempDir(t);
  const names = answers.map((text, index) => {
    const file = path.join(answersFolder, `answer-${index + 1}.md`);
    fs.writeFileSync(file, text);
    return `@${file}`;
  });
  const rhinoRecord = path.join(tempDir(t), 'rhino.json');
  const result = await runWithFake(t, ['--resolve', folder, '-a', 'claude', ...argv], {
    // Nothing is added to the line: --no-check belongs to another job.
    check: true,
    cwd: folder,
    samples: [],
    answer: answerNames ?? names.join(','),
    env: {
      _LIST_MODELING_RHINO: FAKE_RHINO,
      _LIST_MODELING_FAKE_RHINO: words,
      _LIST_MODELING_FAKE_RHINO_RECORD: rhinoRecord,
      // Without --close the stand-in stays "open" for a moment, as Rhino would.
      _LIST_MODELING_FAKE_RHINO_LINGER: '1500',
      ...env,
    },
    overrides: { pollMs: 10, closeWaitMs: 5000, now: NOW, ...overrides },
  });
  const record = path.join(folder, 'resolved', STAMP);
  return {
    ...result,
    folder,
    record,
    resolution: () => fs.readFileSync(path.join(record, 'resolution.md'), 'utf8'),
    report: () => fs.readFileSync(path.join(folder, 'assembly-report.md'), 'utf8'),
    rhino: () => (fs.existsSync(rhinoRecord) ? readJson(rhinoRecord) : null),
  };
}

// ---- a run that goes well ------------------------------------------------------------------------

test('every entry done: exit 0, a marker under each entry, the record, and the summary', async (t) => {
  const result = await resolve(t, { entries: [...MOUNT, ...HOUSING] });
  const { folder, record } = result;
  const resolutionFile = path.join(record, 'resolution.md');

  assert.equal(result.code, 0, result.err);
  assert.equal(result.out, `${resolutionFile}\n`);

  // What is said, in order.
  const lines = result.err.split('\n');
  const expected = [
    `The record of the run, with every prompt and script, is kept in ${record}`,
    `Starting Rhino (${FAKE_RHINO}). It works on the parts out of sight, so its window stays empty until the run ends.`,
    '',
    'Entry 1 of 2: parts/mount.3dm, "the wall is longer".',
    'Rhino measures the assembly and 2 parts.',
    'Asking claude for a script (try 1 of 3).',
    'claude answered after 1 second (fake-model-1-0, 2 turns, $0.0123).',
    'Rhino ran the script: done.',
    '  Moved the outside walls of mount.3dm out by 0.015 inches.',
    `Replaced ${path.join(folder, 'parts', 'mount.3dm')} (backup: ${path.join(folder, 'parts', '.backup', 'mount-01-15-26.3dm')}).`,
    `Replaced ${path.join(folder, 'parts', 'housing.3dm')} (backup: ${path.join(folder, 'parts', '.backup', 'housing-01-15-26.3dm')}).`,
    `Replaced ${path.join(folder, 'assembly.3dm')} (backup: ${path.join(folder, '.backup', 'assembly-01-15-26.3dm')}).`,
    '',
    'Entry 2 of 2: parts/housing.3dm, "the corner blocks are missing".',
    'Rhino measures the assembly and 1 part.',
  ];
  const said = lines.filter((line) => !line.startsWith('Note: ')).map((line) => line.replace(/answered after \d+ seconds?/, 'answered after 1 second'));
  assert.deepEqual(said.slice(0, expected.length), expected);
  assert.equal(said.at(-3), `Rhino stays open with the assembly (process id ${result.rhino().pid}).`);
  assert.equal(said.at(-2), `Done: 2 of 2 entries; 0 with steps left for a person; 0 not done. The record is ${resolutionFile}`);

  // The marker of each entry is the last bullet under its master.
  assert.equal(
    result.report(),
    [
      '# Assembly Report',
      '',
      '- assembly: assembly.3dm',
      '',
      ...MOUNT,
      `  - resolved: 2026-01-15 09:30, resolved/${STAMP}/resolution.md`,
      ...HOUSING,
      `  - resolved: 2026-01-15 09:30, resolved/${STAMP}/resolution.md`,
      '',
    ].join('\n'),
  );

  // The record: the report as it was, each prompt and script, and what came of each entry.
  assert.deepEqual(fs.readdirSync(record).sort(), [
    'assembly-report.md',
    'entry-1.py',
    'entry-1.try-1.prompt.md',
    'entry-1.try-1.survey.json',
    'entry-2.py',
    'entry-2.try-1.prompt.md',
    'entry-2.try-1.survey.json',
    'resolution.md',
  ]);
  assert.equal(fs.readFileSync(path.join(record, 'assembly-report.md'), 'utf8'), ['# Assembly Report', '', '- assembly: assembly.3dm', '', ...MOUNT, ...HOUSING, ''].join('\n'));
  assert.equal(fs.readFileSync(path.join(record, 'entry-1.py'), 'utf8'), GOOD);
  const resolution = result.resolution();
  assert.match(resolution, /^# Resolution\n\n- report: assembly-report\.md\n- started: 2026-01-15 09:30\n- ai-tool: claude\n- model: the AI tool's own default\n- effort: the AI tool's own default\n- timeout: none, no limit\n- repair rounds: 2\n- process: none\n- rhino: 8\.0\.0-fake\n/);
  assert.match(
    resolution,
    /\n## Entry 1: parts\/mount\.3dm\n\n- issue: the wall is longer\n- outcome: done\n- tries: 1\n- ai tool: 1 call, \d+ seconds?, \$0\.0123\n- what the script said:\n {2}- Moved the outside walls of mount\.3dm out by 0\.015 inches\.\n- written:\n {2}- parts\/mount\.3dm, backup parts\/\.backup\/mount-01-15-26\.3dm\n {4}- before: 1 object, 1 closed solid, box x 0 to 1, y 0 to 1, z 0 to 1, volume 1\n {4}- after: 1 object, 1 closed solid, box x 0 to 1\.03, y 0 to 1, z 0 to 1\.015, volume 1\.045\n {2}- parts\/housing\.3dm, backup parts\/\.backup\/housing-01-15-26\.3dm\n/,
  );
  assert.match(resolution, /\n## Entry 2: parts\/housing\.3dm\n\n- section: Housing\n- issue: the corner blocks are missing\n- outcome: done\n- tries: 1\n/);
  assert.match(resolution, /\n- prompts: entry-2\.try-1\.prompt\.md\n- scripts: entry-2\.py\n\n<!-- ## User Resolved: /);
});

test('what Rhino and the AI are given: the survey, the views, the script and the parts that may change', async (t) => {
  const result = await resolve(t, { entries: [...MOUNT, ...HOUSING] });
  const { folder } = result;
  assert.equal(result.code, 0, result.err);

  const requests = result.rhino().requests;
  assert.deepEqual(requests.map((kept) => kept.request.kind), ['survey', 'entry', 'survey', 'entry', 'stop']);

  const [survey, entry, , second, stop] = requests.map((kept) => kept.request);
  assert.equal(survey.assembly, path.join(folder, 'assembly.3dm'));
  assert.deepEqual(survey.parts, [path.join(folder, 'parts', 'mount.3dm'), path.join(folder, 'parts', 'housing.3dm')]);
  assert.equal(survey.views.master, path.join(folder, 'parts', 'mount.3dm'));

  assert.equal(path.basename(entry.script), 'entry-1.py');
  assert.equal(requests[1].scriptText, GOOD);
  assert.deepEqual(
    { entry: entry.entry, assembly: entry.assembly, master: entry.master, parts: entry.parts, mayChange: entry.mayChange, newPartFolder: entry.newPartFolder },
    {
      entry: 1,
      assembly: path.join(folder, 'assembly.3dm'),
      master: path.join(folder, 'parts', 'mount.3dm'),
      parts: [
        { name: 'mount.3dm', path: path.join(folder, 'parts', 'mount.3dm'), mayChange: true },
        { name: 'housing.3dm', path: path.join(folder, 'parts', 'housing.3dm'), mayChange: true },
      ],
      mayChange: 'named',
      newPartFolder: path.join(folder, 'parts'),
    },
  );
  assert.deepEqual(second.parts, [{ name: 'housing.3dm', path: path.join(folder, 'parts', 'housing.3dm'), mayChange: true }]);
  assert.deepEqual(stop, { kind: 'stop', close: false, open: path.join(folder, 'assembly.3dm') });

  // The session: the folder a run may write in, the record, and the date of its backups.
  assert.equal(result.rhino().session.root, fs.realpathSync(folder));
  assert.equal(result.rhino().session.record, path.join(folder, 'resolved', STAMP));
  assert.equal(result.rhino().session.stamp, '01-15-26');

  // The AI: one call for each entry, started in a folder that holds the six views.
  assert.equal(result.calls.length, 2);
  const [first, later] = result.calls;
  assert.deepEqual(first.files, ['assembly-front.png', 'assembly-perspective.png', 'assembly-right.png', 'assembly-top.png', 'master-front.png', 'master-perspective.png']);
  assert.notEqual(first.cwd, later.cwd);
  assert.equal(fs.existsSync(first.cwd), false, 'the folder of the views is removed when its entry is over');
  assert.match(first.stdin, /^<resolve_guide>\n# Resolve an assembly entry\n/);
  assert.match(first.stdin, /\n<fit_guide>\n# Fits and fasteners\n/);
  assert.match(first.stdin, /\n<assembly>\nThe assembly\n\nFile: assembly\.3dm\n/);
  assert.match(first.stdin, /\nPart 1: parts\/mount\.3dm \(the master; a script may change it: context\.master\)\n/);
  assert.match(first.stdin, new RegExp(`\\n {2}File: ${path.join(first.cwd, 'assembly-perspective.png').replace(/[\\.]/g, '\\$&')} \\(the assembly, in perspective\\)\\n`));
  assert.match(first.stdin, /\n<entry>\nThe entry to resolve\n\nEntry 1 of 2\.\nMaster: parts\/mount\.3dm \(context\.master\)\nAffected parts: parts\/housing\.3dm \(context\.part\("housing\.3dm"\)\)\.\nA new part is saved in parts\/, beside the master\.\nOther models beside the master, which context\.look can read: slideSwitch\.3dm\.\n/);
  assert.doesNotMatch(first.stdin, /done_in_this_run/);
  assert.ok(first.stdin.endsWith('Answer with one Python code block that defines resolve(context), and nothing that has to be read for the script to work.\n'));

  // The second entry is told what the first one did.
  assert.match(later.stdin, /\n<done_in_this_run>\nDone earlier in this run\n\nThe models above already hold these changes\.\n\n- Entry 1 \(parts\/mount\.3dm, "the wall is longer"\): Moved the outside walls of mount\.3dm out by 0\.015 inches\.\n<\/done_in_this_run>\n/);
  assert.match(later.stdin, /\nEntry 2 of 2, in the section "Housing"\.\nMaster: parts\/housing\.3dm \(context\.master\)\nAffected parts: none are written, which means none\. Change the master only\.\n/);
  // The report in both prompts is the report as it was when the run started.
  assert.doesNotMatch(later.stdin, /resolved:/);
});

test('--close closes Rhino when the last entry is done', async (t) => {
  const result = await resolve(t, { argv: ['--close'] });
  assert.equal(result.code, 0, result.err);
  assert.deepEqual(result.rhino().requests.at(-1).request, { kind: 'stop', close: true, open: path.join(result.folder, 'assembly.3dm') });
  assert.match(result.err, /\nRhino was closed\.\nDone: 1 of 1 entry; 0 with steps left for a person; 0 not done\. /);
  assert.equal(await until(() => !alive(result.rhino().pid)), true);
});

// ---- tries -----------------------------------------------------------------------------------------

test('a script that fails goes back to the AI with its line numbers and what went wrong, and the next one is run', async (t) => {
  const result = await resolve(t, { answers: [answer(BAD), answer(GOOD)], words: 'survey,failed,done' });
  assert.equal(result.code, 0, result.err);
  assert.match(result.err, /\nAsking claude for a script \(try 1 of 3\)\.\n.*\nRhino ran the script: it failed\. IndexError: list index out of range\nAsking claude for a script \(try 2 of 3\)\.\n.*\nRhino ran the script: done\.\n/);

  // One survey serves both tries: a failed try has changed nothing.
  assert.deepEqual(result.rhino().requests.map((kept) => kept.request.kind), ['survey', 'entry', 'entry', 'stop']);
  assert.equal(result.calls.length, 2);
  const repair = result.calls[1].stdin;
  assert.ok(repair.startsWith(result.calls[0].stdin.slice(0, result.calls[0].stdin.indexOf('\n\nAnswer with one Python code block'))));
  assert.match(repair, /\n<script_that_failed>\nThe script that failed\n\n.*\n\n1 \| def resolve\(context\):\n2 \| {5}doc = context\.master\n3 \| {5}wall = walls\[4\]\n<\/script_that_failed>\n/);
  assert.match(repair, /\n<what_went_wrong>\nWhat went wrong\n\nTraceback \(most recent call last\):\n {2}File "entry-1\.py", line 3, in resolve\n {4}wall = walls\[4\]\nIndexError: list index out of range\n\nNothing was saved: the models are as the survey above shows them\.\n<\/what_went_wrong>\n/);
  assert.ok(repair.endsWith('and nothing that has to be read for the script to work.\n'));
  assert.match(repair, /\nWrite the script again so that it runs and passes the checks\./);

  // Both scripts are kept: the one that failed under the number of its try.
  assert.deepEqual(fs.readdirSync(result.record).sort(), [
    'assembly-report.md',
    'entry-1.py',
    'entry-1.try-1.prompt.md',
    'entry-1.try-1.py',
    'entry-1.try-1.survey.json',
    'entry-1.try-2.prompt.md',
    'entry-1.try-2.survey.json',
    'resolution.md',
  ]);
  assert.equal(fs.readFileSync(path.join(result.record, 'entry-1.try-1.py'), 'utf8'), BAD);
  assert.equal(fs.readFileSync(path.join(result.record, 'entry-1.py'), 'utf8'), GOOD);
  const resolution = result.resolution();
  assert.match(resolution, /\n- outcome: done\n- tries: 2\n- ai tool: 2 calls, /);
  assert.match(resolution, /\n- prompts: entry-1\.try-1\.prompt\.md, entry-1\.try-2\.prompt\.md\n- scripts: entry-1\.try-1\.py, entry-1\.py\n\n### Entry 1, try 1: what went wrong\n\n```text\nTraceback \(most recent call last\):\n {2}File "entry-1\.py", line 3, in resolve\n {4}wall = walls\[4\]\nIndexError: list index out of range\n```\n\n<!-- ## User Resolved: /);
  assert.match(result.report(), /\n {2}- resolved: 2026-01-15 09:30, /);
});

test('an entry that never works is left as it was, the run goes on, and the exit code is 1', async (t) => {
  const result = await resolve(t, { entries: [...MOUNT, ...HOUSING], answers: [answer(BAD), answer(BAD), answer(BAD), answer(GOOD)], words: 'survey,failed,failed,failed,survey,done' });
  assert.equal(result.code, 1);
  assert.equal(result.out, `${path.join(result.record, 'resolution.md')}\n`);
  assert.match(result.err, new RegExp(`\\nEntry 1 failed after 3 tries\\. Its scripts are in ${result.record.replace(/[\\.]/g, '\\$&')}\\n`));
  assert.match(result.err, /\nDone: 1 of 2 entries; 0 with steps left for a person; 1 not done\. /);
  assert.equal(result.calls.length, 4);

  // The first entry has no marker; the second one, which was done, has.
  const report = result.report().split('\n');
  assert.deepEqual(report.filter((line) => line.includes('resolved:')).length, 1);
  assert.equal(report.at(-2), `  - resolved: 2026-01-15 09:30, resolved/${STAMP}/resolution.md`);
  assert.deepEqual(fs.readdirSync(result.record).sort(), [
    'assembly-report.md',
    'entry-1.py',
    'entry-1.try-1.prompt.md',
    'entry-1.try-1.py',
    'entry-1.try-1.survey.json',
    'entry-1.try-2.prompt.md',
    'entry-1.try-2.py',
    'entry-1.try-2.survey.json',
    'entry-1.try-3.prompt.md',
    'entry-1.try-3.survey.json',
    'entry-2.py',
    'entry-2.try-1.prompt.md',
    'entry-2.try-1.survey.json',
    'resolution.md',
  ]);
  assert.match(result.resolution(), /\n## Entry 1: parts\/mount\.3dm\n\n- issue: the wall is longer\n- outcome: failed \(IndexError: list index out of range\)\n- tries: 3\n/);
  // Nothing of the first entry was written by Rhino.
  assert.equal(fs.existsSync(path.join(result.folder, 'parts', '.backup', 'mount-01-15-26.3dm')), false);
});

test('--repair-rounds 0 gives every entry one try', async (t) => {
  const result = await resolve(t, { answers: [answer(BAD)], words: 'survey,failed', argv: ['--repair-rounds', '0'] });
  assert.equal(result.code, 1);
  assert.match(result.err, /\nAsking claude for a script \(try 1 of 1\)\.\n/);
  assert.match(result.err, /\nEntry 1 failed after 1 try\. /);
  assert.equal(result.calls.length, 1);
  assert.deepEqual(fs.readdirSync(result.record).sort(), ['assembly-report.md', 'entry-1.py', 'entry-1.try-1.prompt.md', 'entry-1.try-1.survey.json', 'resolution.md']);
});

test('a script that gives up gets one more try, which asks for another way', async (t) => {
  const result = await resolve(t, { answers: [answer(GOOD), answer(GOOD)], words: 'survey,cannot,done' });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.calls.length, 2);
  assert.match(
    result.err,
    /\nRhino ran the script, which gave up: the entry asks for a command that opens a window\. Asking once more for a script that takes another way\.\nAsking claude for a script \(try 2 of 3\)\.\n/,
  );

  // The second prompt says why the first script gave up and asks for another procedure.
  const second = result.calls[1].stdin;
  assert.match(second, /\n<script_that_failed>\nThe script that gave up\n\n/);
  assert.match(
    second,
    /\n<why_it_gave_up>\nWhy it gave up\n\nIt called context\.cannot: the entry asks for a command that opens a window\n\nWhat it said before it gave up:\n\n- Looked at mount\.3dm\.\n\nNothing was saved: the models are as the survey above shows them\.\n<\/why_it_gave_up>\n/,
  );
  assert.doesNotMatch(second, /<what_went_wrong>/);
  assert.ok(second.endsWith(`\n\n${RESOLVE_GIVE_UP_CLOSING_LINE}\n`));
  assert.match(RESOLVE_GIVE_UP_CLOSING_LINE, /^Take another of the procedures for this kind of change; do not repeat the approach of the script above\. Give up only when no procedure fits, and say which you tried\. /);

  // The record says the entry was done in its second try, and why the first gave up.
  assert.match(result.resolution(), /\n- outcome: done\n- tries: 2\n/);
  assert.match(result.resolution(), /\n### Entry 1, try 1: why it gave up\n\n```text\nthe entry asks for a command that opens a window\n```\n/);
  assert.doesNotMatch(result.resolution(), /what went wrong/);
});

test('a second give-up ends the entry, and so does a first one that says nothing can work', async (t) => {
  const twice = await resolve(t, { answers: [answer(GOOD), answer(GOOD)], words: 'survey,cannot,cannot' });
  assert.equal(twice.code, 1);
  assert.equal(twice.calls.length, 2);
  assert.match(twice.err, /\nRhino ran the script, which says the entry cannot be done: the entry asks for a command that opens a window\n/);
  assert.match(twice.err, /\nDone: 0 of 1 entry; 0 with steps left for a person; 1 not done\. /);
  assert.match(twice.resolution(), /\n- outcome: could not be done \(the entry asks for a command that opens a window\)\n- tries: 2\n/);
  assert.doesNotMatch(twice.report(), /resolved:/);

  const final = await resolve(t, { words: 'survey,cannot-final' });
  assert.equal(final.code, 1);
  assert.equal(final.calls.length, 1);
  assert.match(final.err, /\nRhino ran the script, which says the entry cannot be done: the part the entry names is not in the folder\n/);
  assert.match(final.resolution(), /\n- outcome: could not be done \(the part the entry names is not in the folder\)\n- tries: 1\n/);
});

test('with no repair round left, a script that gives up ends the entry', async (t) => {
  const result = await resolve(t, { words: 'survey,cannot', argv: ['--repair-rounds', '0'] });
  assert.equal(result.code, 1);
  assert.equal(result.calls.length, 1);
  assert.match(result.resolution(), /\n- outcome: could not be done \(the entry asks for a command that opens a window\)\n- tries: 1\n/);
});

test('a script the guard turns down is not run, and the AI is told the word', async (t) => {
  const reaching = 'import os\n\ndef resolve(context):\n    os.remove("mount.3dm")\n';
  const result = await resolve(t, { answers: [answer(reaching), answer(GOOD)], words: 'survey,done' });
  assert.equal(result.code, 0, result.err);
  assert.match(result.err, /\nThe script was not run: it holds "import os" on line 1, which a resolve script may not use\.\nAsking claude for a script \(try 2 of 3\)\.\n/);

  // Rhino was given the second script only.
  const entries = result.rhino().requests.filter((kept) => kept.request.kind === 'entry');
  assert.equal(entries.length, 1);
  assert.equal(entries[0].scriptText, GOOD);
  assert.match(result.calls[1].stdin, /\n<what_went_wrong>\nWhat went wrong\n\nThe script was not run: it holds "import os" on line 1, which a resolve script may not use\.\n/);
  // The script that was turned down is kept all the same.
  assert.equal(fs.readFileSync(path.join(result.record, 'entry-1.try-1.py'), 'utf8'), reaching);
});

test('an answer without a script is a failed try, and the answer is kept', async (t) => {
  const result = await resolve(t, { answers: ['I would need to see the part first.', answer(GOOD)], words: 'survey,done' });
  assert.equal(result.code, 0, result.err);
  assert.match(result.err, /\nThe answer held no script\. It is kept as entry-1\.try-1\.answer\.md\.\n/);
  assert.equal(fs.readFileSync(path.join(result.record, 'entry-1.try-1.answer.md'), 'utf8'), 'I would need to see the part first.');
  assert.match(result.calls[1].stdin, /\n<script_that_failed>\nThe answer before this one\n\nIt held no script that could be run\.\n<\/script_that_failed>\n\n<what_went_wrong>\nWhat went wrong\n\nThe answer holds no Python code block that defines resolve\(context\)\.\n/);
  assert.match(result.resolution(), /\n- scripts: entry-1\.try-1\.answer\.md, entry-1\.py\n/);
});

test('a step left for a person: the entry is done, and its marker says that steps are left', async (t) => {
  const result = await resolve(t, { words: 'survey,done-hand-step' });
  assert.equal(result.code, 0, result.err);
  assert.match(result.err, /\n {2}A step left for a person: Cut the threads by hand: the command that makes them opens a window\.\n/);
  assert.match(result.err, /\nDone: 1 of 1 entry; 1 with steps left for a person; 0 not done\. /);
  assert.match(result.report(), new RegExp(`\\n {2}- resolved: 2026-01-15 09:30, resolved/${STAMP}/resolution\\.md \\(hand steps left\\)\\n$`));
  assert.match(result.resolution(), /\n- outcome: done with hand steps\n- tries: 1\n.*\n- what the script said:\n.*\n- steps left for a person:\n {2}- Cut the threads by hand: the command that makes them opens a window\.\n/);
});

// ---- entries that are resolved already ----------------------------------------------------------------

test('an entry that is resolved is skipped with a note, and its marker stays where it is', async (t) => {
  const resolved = [...MOUNT, '  - resolved: 2026-01-10 08:00, resolved/2026-01-10-080000/resolution.md'];
  const result = await resolve(t, { entries: [...resolved, ...HOUSING] });
  assert.equal(result.code, 0, result.err);
  assert.match(result.err, /^Note: .*\nNote: entry 1 \(line 5\) is resolved already and is skipped\.\n|^Note: entry 1 \(line 5\) is resolved already and is skipped\.\n/);
  assert.match(result.err, /\nEntry 2 of 2: parts\/housing\.3dm, "the corner blocks are missing"\.\n/);
  assert.match(result.err, /\nDone: 1 of 1 entry; 0 with steps left for a person; 0 not done\. 1 was resolved before and skipped\. /);
  assert.equal(result.calls.length, 1);

  const report = result.report().split('\n');
  assert.equal(report[8], '  - resolved: 2026-01-10 08:00, resolved/2026-01-10-080000/resolution.md');
  assert.equal(report.at(-2), `  - resolved: 2026-01-15 09:30, resolved/${STAMP}/resolution.md`);
  assert.match(result.resolution(), /\n## Entry 1: parts\/mount\.3dm\n\n- issue: the wall is longer\n- outcome: skipped \(resolved before: 2026-01-10 08:00, resolved\/2026-01-10-080000\/resolution\.md\)\n\n## Entry 2: /);
  assert.deepEqual(fs.readdirSync(result.record).sort(), ['assembly-report.md', 'entry-2.py', 'entry-2.try-1.prompt.md', 'entry-2.try-1.survey.json', 'resolution.md']);
});

test('a report with every entry resolved starts nothing and ends with 0', async (t) => {
  const result = await resolve(t, { entries: [...MOUNT, '  - resolved: 2026-01-10 08:00, resolved/2026-01-10-080000/resolution.md'] });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.out, '');
  assert.match(result.err, /\nEvery entry of the report is resolved already \(.*assembly-report\.md\)\. Nothing was started\.\n$/);
  assert.equal(result.rhino(), null);
  assert.equal(result.calls.length, 0);
  assert.equal(fs.existsSync(path.join(result.folder, 'resolved')), false);
});

test('an entry whose affected parts are not known: Rhino is asked what the assembly links, and the script may change any of it', async (t) => {
  const result = await resolve(t, { entries: ['- master: parts/mount.3dm', '  - issue: the threads are missing', '  - affected parts:', '    - unknown (maybe none)'] });
  assert.equal(result.code, 0, result.err);
  const requests = result.rhino().requests.map((kept) => kept.request);
  assert.deepEqual(requests.map((request) => request.kind), ['survey', 'survey', 'entry', 'stop']);
  // First the assembly alone, then the parts with the views.
  assert.deepEqual([requests[0].parts, requests[0].views], [[], undefined]);
  assert.deepEqual(requests[1].parts, [path.join(result.folder, 'parts', 'mount.3dm')]);
  assert.equal(requests[2].mayChange, 'any');
  assert.match(result.calls[0].stdin, /\nAffected parts: not known\. Look through the parts of the assembly, and change the ones that must follow the master\.\nBeside the master there is no part you may change\.\n/);
});

// ---- runs that stop early ---------------------------------------------------------------------------------

test('Rhino does not answer within the time limit: it is left open, and with --close it is stopped', async (t) => {
  const open = await resolve(t, { words: 'survey,no-reply', argv: ['--timeout', '2'] });
  const pid = open.rhino().pid;
  t.after(() => {
    if (alive(pid)) process.kill(pid);
  });
  assert.equal(open.code, 1);
  assert.match(open.err, new RegExp(`\\nlistModeling: Rhino did not answer within 2 seconds when it was asked to run the script \\(process id ${pid}\\)\\.\\nIt is left open, so that you can see what it waits for\\. --timeout sets a longer time; none sets no limit\\.\\n$`));
  assert.equal(alive(pid), true);
  assert.match(open.resolution(), /\n- timeout: 2 seconds\n/);
  assert.match(open.resolution(), /\n- the run stopped early: Rhino did not answer within 2 seconds when it was asked to run the script /);
  assert.match(open.resolution(), /\n- outcome: not done \(Rhino did not answer within 2 seconds /);
  assert.doesNotMatch(open.report(), /resolved:/);

  const closed = await resolve(t, { words: 'survey,no-reply', argv: ['--timeout', '2', '--close'] });
  assert.equal(closed.code, 1);
  assert.match(closed.err, /\nIt was stopped, as --close asks\. --timeout sets a longer time; none sets no limit\.\n$/);
  assert.equal(await until(() => !alive(closed.rhino().pid)), true);
});

test('Rhino ends in the middle of a run: the run stops, and the entries after it are not reached', async (t) => {
  const result = await resolve(t, { entries: [...MOUNT, ...HOUSING], words: 'survey,end' });
  assert.equal(result.code, 1);
  assert.match(result.err, /\nDone: 0 of 2 entries; 0 with steps left for a person; 2 not done\. .*\nlistModeling: Rhino ended before it answered, when it was asked to run the script\.\n$/);
  assert.equal(result.calls.length, 1);
  const resolution = result.resolution();
  assert.match(resolution, /\n- the run stopped early: Rhino ended before it answered, when it was asked to run the script\.\n/);
  assert.match(resolution, /\n- outcome: not done \(Rhino ended before it answered, when it was asked to run the script\.\)\n/);
  assert.match(resolution, /\n## Entry 2: parts\/housing\.3dm\n\n- section: Housing\n- issue: the corner blocks are missing\n- outcome: not reached\n\n<!-- ## User Resolved: /);
});

test('the script in Rhino fails itself: the run stops with what it said, and Rhino is told to stop', async (t) => {
  const result = await resolve(t, { words: 'survey,driver-error', argv: ['--close'] });
  assert.equal(result.code, 1);
  assert.match(result.err, /\nlistModeling: The script in Rhino failed when it was asked to run the script:\n {2}Traceback \(most recent call last\):\n {4}File "resolve_report\.py", line 1, in handle\n {2}RuntimeError: the stand-in was told to fail\n$/);
  assert.equal(result.rhino().requests.at(-1).request.kind, 'stop');
});

test('Rhino that never gets ready, and Rhino that cannot be found', async (t) => {
  const never = await resolve(t, { words: 'not-ready', argv: ['--timeout', '1', '--close'] });
  assert.equal(never.code, 1);
  assert.match(never.err, /\nlistModeling: Rhino did not get ready within 1 second \(process id \d+\)\.\nIt was stopped, as --close asks\.\n$/);
  assert.equal(never.calls.length, 0);

  const folder = job(t);
  const missing = path.join(folder, 'no-such-rhino.exe');
  const gone = await resolve(t, { folder, env: { _LIST_MODELING_RHINO: missing } });
  assert.equal(gone.code, 2);
  assert.ok(gone.err.endsWith(`listModeling: _LIST_MODELING_RHINO names a program that was not found: ${missing}\n`), gone.err);
  // Nothing was started and nothing was written.
  assert.equal(gone.calls.length, 0);
  assert.deepEqual(listing(folder), ['assembly-report.md', 'assembly.3dm', 'parts', 'parts/housing.3dm', 'parts/mount.3dm', 'parts/slideSwitch.3dm']);
});

test('the AI tool that is not installed is a wrong call, before Rhino is started', async (t) => {
  const folder = job(t);
  const rhinoRecord = path.join(tempDir(t), 'rhino.json');
  const result = await runTool(t, ['--resolve', folder, '-a', 'claude'], {
    cwd: folder,
    env: { ...SYSTEM, _LIST_MODELING_RHINO: FAKE_RHINO, _LIST_MODELING_FAKE_RHINO_RECORD: rhinoRecord },
  });
  assert.equal(result.code, 2);
  assert.ok(result.err.endsWith('listModeling: The AI tool claude was not found on PATH.\nInstall it, choose another one with --ai-tool, or name its program with _LIST_MODELING_BIN_CLAUDE.\n'), result.err);
  assert.equal(fs.existsSync(rhinoRecord), false);
  assert.equal(fs.existsSync(path.join(folder, 'resolved')), false);

  // With no tool chosen and none installed, the message names them all.
  const none = await runTool(t, ['--resolve', folder], { cwd: folder, env: { ...SYSTEM, _LIST_MODELING_RHINO: FAKE_RHINO } });
  assert.equal(none.code, 2);
  assert.match(none.err, /listModeling: No AI command line tool was found\. Install one of claude, codex, copilot, gemini, or name the one to use with --ai-tool\.\n/);
});

test('the AI tool fails in the middle of a run: the run stops, Rhino is told to stop, and the record says why', async (t) => {
  // With the answer "exit" the stand-in for the AI ends with an error code.
  const result = await resolve(t, { entries: [...MOUNT, ...HOUSING], answerNames: 'exit', argv: ['--close'] });
  assert.equal(result.code, 1);
  assert.match(result.err, /\nlistModeling: claude failed: it ended with exit code \d+/);
  assert.deepEqual(result.rhino().requests.map((kept) => kept.request.kind), ['survey', 'stop']);
  assert.match(result.resolution(), /\n- the run stopped early: claude failed: it ended with exit code /);
  assert.match(result.resolution(), /\n## Entry 2: parts\/housing\.3dm\n\n- section: Housing\n- issue: the corner blocks are missing\n- outcome: not reached\n\n<!-- ## User Resolved: /);
});

// ---- what a person sees while the run works --------------------------------------------------------------

test('an AI tool that is not signed in stops the run before Rhino starts, and nothing is written', async (t) => {
  const result = await resolve(t, { env: { _LIST_MODELING_FAKE_SIGNED_IN: 'no' } });
  assert.equal(result.code, 1);
  assert.equal(result.out, '');
  assert.ok(
    result.err.endsWith(
      'listModeling: claude is not signed in, so it cannot write the scripts. Nothing was started.\n' +
        'Run claude auth login in a terminal to sign in, then start the run again.\n',
    ),
    result.err,
  );
  assert.doesNotMatch(result.err, /Starting Rhino/);
  assert.equal(result.rhino(), null);
  assert.equal(result.calls.length, 0);
  assert.equal(fs.existsSync(path.join(result.folder, 'resolved')), false);
});

test('Rhino is told in its command line which entry and which try the AI tool is writing a script for', async (t) => {
  const result = await resolve(t, { entries: [...MOUNT, ...HOUSING], answers: [answer(BAD), answer(GOOD)], words: 'survey,failed,done,survey,done' });
  assert.equal(result.code, 0, result.err);
  const line = (entry, attempt) => `Entry ${entry} of 2: claude is writing a script (try ${attempt} of 3). The terminal shows how long it has worked.`;
  assert.deepEqual(result.rhino().notes, [line(1, 1), line(1, 2), line(2, 1)]);
  // A note is no request of the survey or entry kind, and uses up no word of the stand-in.
  assert.deepEqual(result.rhino().requests.map((kept) => kept.request.kind), ['survey', 'entry', 'entry', 'survey', 'entry', 'stop']);
});

test('a note that Rhino does not take in time is let go, and the run goes on', async (t) => {
  const result = await resolve(t, { env: { _LIST_MODELING_FAKE_RHINO_NOTES: 'ignore' }, overrides: { noteWaitMs: 100 } });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.rhino().notes.length, 1);
  assert.deepEqual(result.rhino().requests.map((kept) => kept.request.kind), ['survey', 'entry', 'stop']);
  assert.match(result.resolution(), /\n- outcome: done\n/);
});

test('while the AI tool works, the run says so now and then', async (t) => {
  const slow = async (job) => {
    await new Promise((resolve) => setTimeout(resolve, 1300));
    return startProgram(job);
  };
  const result = await resolve(t, { overrides: { startProgram: slow, waitNotes: { firstMs: [1000], everyMs: 600000 } } });
  assert.equal(result.code, 0, result.err);
  assert.match(
    result.err,
    /\nAsking claude for a script \(try 1 of 3\)\.\nclaude is still working \(1 second so far; no time limit is set\)\. Ctrl\+C stops the run\.\nclaude answered after /,
  );
});

test('the prompt is kept in the record before the AI tool is asked, so a call that never ends still leaves it', async (t) => {
  const result = await resolve(t, { answerNames: 'exit' });
  assert.equal(result.code, 1);
  assert.equal(result.calls.length, 1);
  assert.equal(fs.readFileSync(path.join(result.record, 'entry-1.try-1.prompt.md'), 'utf8'), result.calls[0].stdin);
  assert.match(result.resolution(), /\n- prompts: entry-1\.try-1\.prompt\.md\n/);
});

// ---- Ctrl+C ----------------------------------------------------------------------------------------------------

// Whether the stand-in Rhino has been sent an entry. Its record can be read in the moment it
// is written, so a record that cannot be read counts as not yet.
const entrySent = (rhinoRecord) => () => {
  try {
    return readJson(rhinoRecord).requests.some((kept) => kept.request.kind === 'entry');
  } catch {
    return false;
  }
};

test('Ctrl+C while Rhino works ends the wait, lets Rhino go, and still writes the record', async (t) => {
  const signals = new EventEmitter();
  const rhinoRecord = path.join(tempDir(t), 'rhino-stopped.json');
  const running = resolve(t, { words: 'survey,no-reply', env: { _LIST_MODELING_FAKE_RHINO_RECORD: rhinoRecord }, overrides: { signals } });
  assert.ok(await until(entrySent(rhinoRecord), 10000), 'the entry was never sent to Rhino');
  signals.emit('SIGINT');
  const result = await running;

  assert.equal(result.code, 1);
  assert.match(result.err, /\nStopping the run\. Ctrl\+C again ends the command at once\.\n/);
  assert.ok(
    /listModeling: The run was stopped while Rhino was asked to run the script \(process id \d+\)\.\nIt stays open: it finishes what it does, and then lets go of the run\.\n$/.test(result.err),
    result.err,
  );
  assert.match(result.resolution(), /\n- the run stopped early: The run was stopped while Rhino was asked to run the script /);
  // Rhino, which was still at work, was not asked to stop: the mailbox was taken away.
  const kept = readJson(rhinoRecord);
  assert.deepEqual(kept.requests.map((request) => request.request.kind), ['survey', 'entry']);
  assert.equal(fs.existsSync(kept.mailbox), false);
  assert.equal(SIGNALS.every((name) => signals.listenerCount(name) === 0), true);
});

test('Ctrl+C while the AI tool works stops it, Rhino is asked to show the assembly, and the record is written', async (t) => {
  const signals = new EventEmitter();
  // Stands in for the start of the AI tool, which stops the tool on Ctrl+C and says so.
  const stoppable = async (job) => {
    if (job.args[0] === 'auth') return startProgram(job);
    setTimeout(() => signals.emit('SIGINT'), 50);
    return new Promise((resolve) => {
      signals.once('SIGINT', () => resolve({ status: null, stdout: '', stderr: '', timedOut: false, interrupted: true, durationMs: 50 }));
    });
  };
  const result = await resolve(t, { entries: [...MOUNT, ...HOUSING], overrides: { signals, startProgram: stoppable } });

  assert.equal(result.code, 1);
  assert.match(result.err, /\nStopping the run\. Ctrl\+C again ends the command at once\.\n/);
  assert.match(result.err, /\nRhino stays open with the assembly \(process id \d+\)\.\n/);
  assert.ok(result.err.endsWith('listModeling: The run was stopped while claude was working.\n'), result.err);
  const resolution = result.resolution();
  assert.match(resolution, /\n- the run stopped early: The run was stopped while claude was working\.\n/);
  assert.match(resolution, /\n## Entry 2: parts\/housing\.3dm\n\n- section: Housing\n- issue: the corner blocks are missing\n- outcome: not reached\n/);
  assert.deepEqual(result.rhino().requests.map((kept) => kept.request.kind), ['survey', 'stop']);
  assert.doesNotMatch(result.report(), /resolved:/);
});

test('a second Ctrl+C ends the command at once', async (t) => {
  const signals = new EventEmitter();
  const exits = [];
  const rhinoRecord = path.join(tempDir(t), 'rhino-twice.json');
  const running = resolve(t, {
    words: 'survey,no-reply',
    env: { _LIST_MODELING_FAKE_RHINO_RECORD: rhinoRecord },
    overrides: { signals, exit: (code) => exits.push(code) },
  });
  assert.ok(await until(entrySent(rhinoRecord), 10000), 'the entry was never sent to Rhino');
  signals.emit('SIGINT');
  signals.emit('SIGINT');
  await running;
  assert.deepEqual(exits, [EXIT.failed]);
  assert.equal(fs.existsSync(readJson(rhinoRecord).mailbox), false);
});

// ---- the settings ------------------------------------------------------------------------------------------

const settled = (argv, report = {}, saved = {}) =>
  settle({ flags: parseCommandLine(argv), report, saved: { settings: saved, file: 'settings.json' }, reportFile: 'assembly-report.md', findProgram: (name) => (name === 'codex' ? '/usr/bin/codex' : null) });

test('a resolve run has no time limit and two repair rounds unless something says otherwise', () => {
  const plain = settled(['--resolve', '-a', 'claude']);
  assert.deepEqual([plain.timeoutSeconds, plain.timeoutSource], [NO_TIME_LIMIT, 'default']);
  assert.deepEqual([plain.repairRounds, plain.repairRoundsSource], [2, 'default']);
  assert.equal(DEFAULTS.resolveRepairRounds, 2);
  assert.deepEqual([plain.process, plain.processSource], ['none', 'default']);
  assert.deepEqual(plain.model, { value: undefined, source: 'default' });
  assert.deepEqual(plain.notes, []);
});

test('value by value: the command line, then the report, then the saved settings', () => {
  const line = (value) => ({ value, line: 3 });
  const report = { aiTool: line('copilot'), model: line('sonnet'), effort: line('x-high'), timeout: line('600'), process: line('resin') };
  const saved = { aiTool: 'gemini', model: 'opus5.5', effort: 'low' };

  const fromReport = settled(['--resolve'], report, saved);
  assert.deepEqual(
    [fromReport.aiTool, fromReport.model, fromReport.effort, fromReport.timeoutSeconds, fromReport.timeoutSource, fromReport.process, fromReport.processSource],
    [{ value: 'copilot', source: 'report' }, { value: 'sonnet', source: 'report' }, { value: 'extra', source: 'report' }, 600, 'report', 'resin', 'report'],
  );

  const fromLine = settled(['--resolve', '-a', 'claude', '--model=', '-e', 'max', '--timeout', 'none', '--process', 'fdm', '--repair-rounds', '5'], report, saved);
  assert.deepEqual(
    [fromLine.aiTool, fromLine.model, fromLine.effort, fromLine.timeoutSeconds, fromLine.timeoutSource, fromLine.process, fromLine.repairRounds, fromLine.repairRoundsSource],
    [{ value: 'claude', source: 'flag' }, { value: undefined, source: 'flag' }, { value: 'max', source: 'flag' }, NO_TIME_LIMIT, 'flag', 'fdm', 5, 'flag'],
  );

  const fromSaved = settled(['--resolve'], {}, saved);
  assert.deepEqual([fromSaved.aiTool, fromSaved.model, fromSaved.effort], [{ value: 'gemini', source: 'saved' }, { value: 'opus5.5', source: 'saved' }, { value: 'low', source: 'saved' }]);

  // With nothing chosen anywhere, the first AI tool that is installed is used, with a note.
  const found = settled(['--resolve']);
  assert.deepEqual(found.aiTool, { value: 'codex', source: 'default' });
  assert.deepEqual(found.notes, ['No AI tool is chosen, so the first one found is used: codex.']);
});

test('a setting of the report that cannot be used is a wrong call that names the report', () => {
  const line = (value) => ({ value, line: 3 });
  const wrong = (report, pattern) =>
    assert.throws(
      () => settled(['--resolve', '-a', 'claude'], report),
      (error) => error instanceof ToolError && error.exitCode === EXIT.usage && pattern.test(error.message),
    );
  wrong({ timeout: line('soon') }, /^The timeout "soon" in the report \(assembly-report\.md\) cannot be used\. Write a number of seconds above 0, or none\.$/);
  wrong({ process: line('sla') }, /^The process "sla" in the report \(assembly-report\.md\) cannot be used\. Write fdm, resin or none\.$/);
  wrong({ effort: line('heroic') }, /^Unknown effort "heroic" in the report \(assembly-report\.md\)\./);
  assert.throws(() => settled(['--resolve'], { aiTool: line('hal') }), /^ToolError: Unknown AI tool "hal" in the report \(assembly-report\.md\)\./);
});

test('the settings of the report reach the run: the AI tool is told the model, and the record names them', async (t) => {
  const entries = ['- model: Sonnet', '- effort: medium', '- timeout: 600', '- process: fdm', '', ...MOUNT];
  const folder = job(t, []);
  fs.writeFileSync(path.join(folder, 'assembly-report.md'), ['# Assembly Report', '', '- assembly: assembly.3dm', ...entries, ''].join('\n'));
  const result = await resolve(t, { folder, argv: ['--close'] });

  assert.equal(result.code, 0, result.err);
  const args = result.calls[0].args;
  assert.deepEqual(args.slice(args.indexOf('--model'), args.indexOf('--model') + 4), ['--model', 'sonnet', '--effort', 'medium']);
  assert.match(result.calls[0].stdin, /<\/entry>\n\nMade by: FDM printing\n\nAnswer with one Python code block/);
  assert.match(result.resolution(), /\n- ai-tool: claude\n- model: sonnet\n- effort: medium\n- timeout: 600 seconds\n- repair rounds: 2\n- process: fdm\n/);
});

// ---- what an entry may touch -----------------------------------------------------------------------------------

test('what an entry may touch: its master and named parts, or every linked part inside the folder when they are not known', (t) => {
  const folder = job(t);
  const outside = writeSample(tempDir(t), 'display.3dm');
  const file = (...names) => path.join(folder, ...names);
  const run = { read: { root: fs.realpathSync(folder), found: { assembly: { path: file('assembly.3dm') } } }, io: { fs, platform: process.platform }, paths: path };
  const entry = (kind, parts = []) => ({ masterPath: file('parts', 'mount.3dm'), parts: parts.map((name) => ({ path: file('parts', name) })), affected: { kind } });

  const named = planEntry(entry('named', ['housing.3dm']), [], run);
  assert.deepEqual(named, {
    surveyParts: [file('parts', 'mount.3dm'), file('parts', 'housing.3dm')],
    changeable: [file('parts', 'mount.3dm'), file('parts', 'housing.3dm')],
    others: [file('parts', 'slideSwitch.3dm')],
    newPartFolder: file('parts'),
    mayChange: 'named',
    requestParts: [
      { name: 'mount.3dm', path: file('parts', 'mount.3dm'), mayChange: true },
      { name: 'housing.3dm', path: file('parts', 'housing.3dm'), mayChange: true },
    ],
  });

  // Not known: what the assembly links. A part outside the folder is measured and may not change.
  const linked = [file('parts', 'housing.3dm'), file('parts', 'MOUNT.3DM'), outside, file('parts', 'gone.3dm')];
  const any = planEntry(entry('unknown'), linked, run);
  assert.equal(any.mayChange, 'any');
  assert.deepEqual(any.surveyParts, [file('parts', 'mount.3dm'), file('parts', 'housing.3dm'), outside]);
  assert.deepEqual(any.changeable, [file('parts', 'mount.3dm'), file('parts', 'housing.3dm')]);
  assert.deepEqual(any.requestParts.at(-1), { name: 'display.3dm', path: outside, mayChange: false });

  const alone = planEntry(entry('none'), linked, run);
  assert.deepEqual(alone.surveyParts, [file('parts', 'mount.3dm')]);
  assert.deepEqual(alone.others, [file('parts', 'housing.3dm'), file('parts', 'slideSwitch.3dm')]);
});

// ---- the dry run ---------------------------------------------------------------------------------------------------

test('--dry-run starts nothing, asks nothing and writes nothing, and shows what a run would do', async (t) => {
  const folder = job(t, [...MOUNT, '  - resolved: 2026-01-10 08:00, resolved/2026-01-10-080000/resolution.md', ...HOUSING]);
  const before = listing(folder);
  const result = await resolve(t, { folder, argv: ['--dry-run', '-m', 'opus5.5', '--close'] });

  assert.equal(result.code, 0, result.err);
  assert.equal(result.rhino(), null);
  assert.equal(result.calls.length, 0);
  assert.deepEqual(listing(folder), before);

  const file = (...names) => path.join(folder, ...names);
  const head = result.out.slice(0, result.out.indexOf('\nAsked:'));
  assert.equal(
    head,
    [
      'Dry run: Rhino is not started, no AI tool is asked and nothing is written.',
      '',
      `Report:   ${file('assembly-report.md')}`,
      `Folder:   ${folder}`,
      '          A run writes only inside this folder.',
      `Assembly: ${file('assembly.3dm')}`,
      '',
      'Entry 1 (line 5): resolved already, skipped',
      '  master:   parts/mount.3dm',
      '  issue:    the wall is longer',
      '  resolved: 2026-01-10 08:00, resolved/2026-01-10-080000/resolution.md',
      '',
      'Entry 2 (line 13), section "Housing": to do',
      '  master:   parts/housing.3dm',
      '  issue:    the corner blocks are missing',
      '  affected: none (not written)',
      '  could be replaced, each after a backup:',
      '    parts/housing.3dm  (backup: parts/.backup/housing-01-15-26.3dm)',
      '    assembly.3dm  (backup: .backup/assembly-01-15-26.3dm)',
      '',
      'AI tool:  claude (from the command line)',
      'Model:    claude-opus-5-5 (from the command line)',
      "Effort:   the AI tool's own default",
      'Timeout:  none, no limit (the default of a resolve run), for each AI call and each wait on Rhino',
      'Repair:   2 rounds (the default of a resolve run): a script that failed goes back to the AI that often; one that gave up, once, for another way',
      'Process:  none (the default of a resolve run)',
      'Solids:   yes, prompts/procedures.md, the ways to change solids, is sent with every entry',
      'Fit text: yes, prompts/fit.md is sent with every entry',
      `Rhino:    ${FAKE_RHINO} (named by _LIST_MODELING_RHINO)`,
      `Command:  "${process.execPath}" "${FAKE_RHINO}" ${process.platform === 'win32' ? '/nosplash /netcore /runscript="-_RunPythonScript ""' : '-nosplash -runscript=-_RunPythonScript "'}${path.join(TOOL_DIR, 'rhino', 'resolve_report.py')}${process.platform === 'win32' ? '"""' : '"'}`,
      '          The script finds its folder of requests through _LIST_MODELING_RESOLVE_SESSION.',
      'Close:    Rhino is closed when the last entry is done',
      `Record:   ${file('resolved', STAMP, 'resolution.md')}`,
      `          A real run names the folder after the moment it starts; ${STAMP} is now.`,
      '',
    ].join('\n'),
  );

  // The prompt of the first entry that is left, with a mark where Rhino would fill in.
  assert.match(result.out, /\nAsked: {4}.* -p --tools Read --output-format stream-json --verbose --no-session-persistence --safe-mode --model claude-opus-5-5\n {10}It gets the prompt on standard input, once for each try of each entry\.\n\nThe prompt of entry 2, the first one left to do \(\d+ characters before Rhino fills in\):\n-{72}\n<resolve_guide>\n/);
  assert.match(result.out, /\n<\/resolve_guide>\n\n<procedures>\n# Procedures for changing solids\n\n[\s\S]*\n<\/procedures>\n\n<fit_guide>\n# Fits and fasteners\n[\s\S]*\n## Threads\n/);
  assert.match(result.out, /\n<assembly>\nThe assembly\n\n\(Rhino fills this in during a real run\)\n<\/assembly>\n\n<parts>\nThe parts of this entry\n\n\(Rhino fills this in during a real run\)\n<\/parts>\n\n<views>\nViews\n\n\(Rhino fills this in during a real run\)\n<\/views>\n/);
  assert.match(result.out, /\nEntry 2 of 2, in the section "Housing"\.\nMaster: parts\/housing\.3dm \(context\.master\)\n/);
  assert.ok(result.out.endsWith(`and nothing that has to be read for the script to work.\n${'-'.repeat(72)}\n`));
});

test('a dry run on a report with problems lists them, shows what it can, and ends with 2', async (t) => {
  const folder = job(t, ['- master: parts/gone.3dm', '  - affected parts:', '    - lid.3dm', '    - add: a cable clip', '- master: parts/mount.3dm', '  - affected parts:', '    - unknown']);
  const result = await resolve(t, { folder, argv: ['--dry-run', '--timeout', '900', '--repair-rounds', '1'] });

  assert.equal(result.code, 2);
  assert.equal(result.calls.length, 0);
  assert.match(result.out, /\nEntry 1 \(line 5\): to do\n {2}master: {3}parts\/gone\.3dm \(not found\)\n {2}affected: lid\.3dm \(not found\)\n {12}a new part: a cable clip\n {2}could be replaced, each after a backup:\n {4}assembly\.3dm {2}\(backup: \.backup\/assembly-01-15-26\.3dm\)\n/);
  assert.match(result.out, /\nEntry 2 \(line 9\): to do\n {2}master: {3}parts\/mount\.3dm\n {2}affected: not known: the AI looks through every part of the assembly\n {2}could be replaced, each after a backup:\n {4}parts\/mount\.3dm .*\n {4}assembly\.3dm .*\n {4}and any other part of the assembly that lies inside the folder\n/);
  assert.match(result.out, new RegExp(`\\n2 problems stop a real run before anything is started, with exit code 2:\\n {2}line 5: parts/gone\\.3dm was not found\\. It was looked for in ${folder.replace(/[\\.]/g, '\\$&')}\\.\\n {2}line 7: lid\\.3dm was not found\\. `));
  assert.match(result.out, /\nTimeout: {2}900 seconds \(from the command line\), for each AI call and each wait on Rhino\nRepair: {3}1 round \(from the command line\): /);
  // The prompt that is shown is the one of the first entry whose master was found.
  assert.match(result.out, /\nThe prompt of entry 2, the first one left to do /);
});

test('a dry run where the AI tool or Rhino is missing says so and still ends with 0', async (t) => {
  const folder = job(t);
  const result = await runTool(t, ['--resolve', folder, '-a', 'claude', '--dry-run'], {
    cwd: folder,
    env: { ...SYSTEM, _LIST_MODELING_RHINO: path.join(folder, 'no-such-rhino.exe') },
  });
  assert.equal(result.code, 0, result.err);
  assert.match(result.out, /\nAI tool: {2}claude \(from the command line\)\n {10}claude was not found on PATH: a real run would stop before Rhino is started\.\n/);
  assert.match(result.out, /\nRhino: {4}not found: a real run stops before anything is started\.\n {10}_LIST_MODELING_RHINO names a program that was not found: /);
  assert.match(result.out, /\nAsked: {4}claude -p --tools Read /);
});
