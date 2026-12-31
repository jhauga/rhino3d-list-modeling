// A resolve run from start to end, with a stand-in for the AI tool and a stand-in for
// Rhino: the lists, their checks and repair rounds, the record, the marker in the report,
// the summary, the ways a run stops early, the settings, and the dry run.
//
// Every list an answer holds is read by the real parser (tools/listCheck), as in a real run.

import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { checkerPath } from '../src/check.mjs';
import { DEFAULTS, NO_TIME_LIMIT } from '../src/resolve.mjs';
import { parseResolution } from '../src/resolveNotes.mjs';
import { planEntry, settle } from '../src/resolveReport.mjs';
import { RESOLVE_GIVE_UP_CLOSING_LINE } from '../src/resolvePrompt.mjs';
import { parseCommandLine } from '../src/cli.mjs';
import { EXIT, ToolError } from '../src/errors.mjs';
import { findProgram, startProgram } from '../src/spawn.mjs';
import { SYSTEM, TOOL_DIR, readJson, runTool, runWithFake, tempDir, writeSample } from './helpers.mjs';

const FAKE_RHINO = path.join(TOOL_DIR, 'test', 'fakes', 'fake-rhino-resolve.mjs');
const STAMP = '2026-01-15-093000';
const NOW = () => new Date(2026, 0, 15, 9, 30, 0);

// The parser that reads every list: dotnet and the built checker.
const DOTNET = findProgram('dotnet', { env: process.env, platform: process.platform });
const withChecker = { skip: DOTNET !== null && fs.existsSync(checkerPath()) ? false : 'the checker is not built: dotnet build tools/listCheck/ListCheck.csproj -c Release' };
const dotnetOnly = (name) => (name === 'dotnet' ? DOTNET : null);

// A list of one box named after its part, in inches.
const LIST = (name, width = 1.03) => `# Document\n\n- units: in\n\n# Element: Boolean\n\n## ${name}\n\n- LayerName: Parts\n- width: ${width}\n- height: 1\n- depth: 1\n`;

// What the AI answers: the tags of the guide.
function answer({ part = 'parts/mount.3dm', said = ['Grew the mount by 0.015 inches on each side.'], list = LIST('mount'), fits = [], handSteps = [], more = [] } = {}) {
  const lines = ['Here are the lists.', '<said>', ...said.map((line) => `- ${line}`), '</said>', `<list part="${part}">`, list.trimEnd(), '</list>', ...more];
  if (fits.length > 0) lines.push('<fits>', ...fits.map((line) => `- ${line}`), '</fits>');
  if (handSteps.length > 0) lines.push('<hand_steps>', ...handSteps.map((line) => `- ${line}`), '</hand_steps>');
  return `${lines.join('\n')}\n`;
}
const GOOD = answer();
const HOUSING_GOOD = answer({ part: 'parts/housing.3dm', said: ['Added the corner blocks.'], list: LIST('housing') });
// A list the parser turns down: a width it cannot read.
const BROKEN = answer({ list: '# Element: Boolean\n\n## mount\n\n- width: wide\n- height: 1\n- depth: 1\n' });
const CANNOT = '<cannot>the entry asks for a command that opens a window</cannot>\n';

const MOUNT = ['- master: parts/mount.3dm', '  - issue: the wall is longer', '  - affected parts:', '    - housing.3dm'];
const HOUSING = ['', '## Housing', '', '- master: parts/housing.3dm', '  - issue: the corner blocks are missing'];

// A folder with an assembly, three parts and a report of the entries given.
function job(t, entries = MOUNT, settings = []) {
  const folder = tempDir(t);
  for (const file of ['assembly.3dm', 'parts/mount.3dm', 'parts/housing.3dm', 'parts/slideSwitch.3dm']) writeSample(folder, file);
  fs.writeFileSync(path.join(folder, 'assembly-report.md'), ['# Assembly Report', '', '- assembly: assembly.3dm', ...settings, '', ...entries, ''].join('\n'));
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
 * Runs `--resolve` on a job folder with both stand-ins and the real parser.
 *
 * @param {import('node:test').TestContext} t
 * @param {object} [options]
 * @param {string[]} [options.entries] the lines of the entries of the report
 * @param {string[]} [options.settings] setting lines of the report, after the assembly line
 * @param {string[]} [options.answers] what the AI answers, call after call; the last is repeated
 * @param {string} [options.answerNames] in place of `answers`: names of answers the stand-in knows, such as "exit"
 * @param {string} [options.words] how the stand-in Rhino answers, as _LIST_MODELING_FAKE_RHINO takes it
 * @param {string[]} [options.argv] more options for the command
 * @param {Record<string, string>} [options.env]
 * @param {string} [options.folder] a job folder that is there already
 * @param {string} [options.cwd] where the command is run; the job folder unless given
 * @param {object} [options.overrides] more parts of the machine of the run
 */
async function resolve(t, { entries, settings, answers = [GOOD], answerNames, words = '', argv = [], env = {}, folder = job(t, entries, settings), cwd, overrides = {} } = {}) {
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
    findProgram: dotnetOnly,
    cwd: cwd ?? folder,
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
    kinds: () => (fs.existsSync(rhinoRecord) ? readJson(rhinoRecord).requests.map((kept) => kept.request.kind) : []),
    // What the plain Rhino that shows the model at the end was started with, once it has started.
    plain: async (waitMs = 5000) => {
      const file = `${rhinoRecord}.plain.json`;
      for (let waited = 0; !fs.existsSync(file) && waited < waitMs; waited += 20) await new Promise((done) => setTimeout(done, 20));
      return fs.existsSync(file) ? readJson(file) : null;
    },
  };
}

// ---- a run that goes well ------------------------------------------------------------------------

test('every entry done: the lists are written where the command runs, a marker names them, and the record says how', withChecker, async (t) => {
  const result = await resolve(t, { entries: [...MOUNT, ...HOUSING], answers: [GOOD, HOUSING_GOOD] });
  const { folder, record } = result;
  const resolutionFile = path.join(record, 'resolution.md');

  assert.equal(result.code, 0, result.err);
  assert.equal(result.out, `${resolutionFile}\n`);

  const said = result.err.split('\n').filter((line) => !line.startsWith('Note: ')).map((line) => line.replace(/answered after \d+ seconds?/, 'answered after 1 second'));
  assert.deepEqual(said.slice(0, 11), [
    `The record of the run, with every prompt and answer, is kept in ${record}`,
    `Starting Rhino (${FAKE_RHINO}). It reads the parts and builds the lists out of sight, so its window stays empty until the run ends.`,
    '',
    'Entry 1 of 2: parts/mount.3dm, "the wall is longer".',
    'Rhino measures the assembly and 2 parts, and builds the list each part starts from.',
    'Asking claude for the lists (try 1 of 4).',
    'claude answered after 1 second (fake-model-1-0, 2 turns, $0.0123).',
    `The lists passed every check: mount.md, written to ${folder}.`,
    '  Grew the mount by 0.015 inches on each side.',
    '',
    'Entry 2 of 2: parts/housing.3dm, "the corner blocks are missing".',
  ]);
  assert.equal(said.at(-2), `Done: 2 of 2 entries; 0 with steps left for a person; 0 not done. Lists written to ${folder}: mount.md, housing.md. The record is ${resolutionFile}`);

  // The lists, named after their parts, in the folder the command ran in.
  assert.equal(fs.readFileSync(path.join(folder, 'mount.md'), 'utf8'), LIST('mount'));
  assert.equal(fs.readFileSync(path.join(folder, 'housing.md'), 'utf8'), LIST('housing'));
  // No part was changed or backed up.
  assert.equal(fs.existsSync(path.join(folder, 'parts', '.backup')), false);

  assert.equal(
    result.report(),
    [
      '# Assembly Report',
      '',
      '- assembly: assembly.3dm',
      '',
      ...MOUNT,
      `  - resolved: 2026-01-15 09:30, resolved/${STAMP}/resolution.md, lists: mount.md`,
      ...HOUSING,
      `  - resolved: 2026-01-15 09:30, resolved/${STAMP}/resolution.md, lists: housing.md`,
      '',
    ].join('\n'),
  );

  const files = fs.readdirSync(record).sort();
  assert.deepEqual(files.filter((name) => !name.startsWith('built')), [
    'assembly-report.md',
    'entry-1.mount.md',
    'entry-1.try-1.answer.md',
    'entry-1.try-1.prompt.md',
    'entry-1.try-1.survey.json',
    'entry-2.housing.md',
    'entry-2.try-1.answer.md',
    'entry-2.try-1.prompt.md',
    'entry-2.try-1.survey.json',
    'resolution.md',
  ]);
  assert.ok(fs.existsSync(path.join(record, 'built', 'entry-1', 'try-1', 'mount.3dm')), 'the built model is kept in the record');
  const resolution = result.resolution();
  assert.match(resolution, /^# Resolution\n\n- report: assembly-report\.md\n- started: 2026-01-15 09:30\n- ai-tool: claude\n[\s\S]*- repair rounds: 3\n- process: none\n- rhino: 8\.0\.0-fake\n- lists go to: /);
  assert.match(resolution, /\n<!-- A list rebuilds a whole part\. To use one: open the part in Rhino, select\n/);
  assert.match(
    resolution,
    /\n## Entry 1: parts\/mount\.3dm\n\n- issue: the wall is longer\n- outcome: done\n- tries: 1\n- ai tool: 1 call, \d+ seconds?, \$0\.0123\n- what the AI said:\n {2}- Grew the mount by 0\.015 inches on each side\.\n- starting lists:\n {2}- parts\/mount\.3dm: the list the part carries, \d+ lines; it builds the part as it is\n {2}- parts\/housing\.3dm: the list the part carries, \d+ lines; it builds the part as it is\n- lists:\n {2}- mount\.md \(written\), 12 lines, for parts\/mount\.3dm; a copy is entry-1\.mount\.md\n- checks:\n {2}- form: passed\n {2}- ListCheck: passed\n {2}- build of parts\/mount\.3dm: 1 objects\n {2}- compare parts\/mount\.3dm with the part: 1 same\n {2}- placed together: no overlap\n- built: built\/entry-1\/\n- prompts: entry-1\.try-1\.prompt\.md\n- answers: entry-1\.try-1\.answer\.md\n/,
  );
});

test('what Rhino and the AI are given: the survey with the starting lists, the build, the comparison and the placing', withChecker, async (t) => {
  const result = await resolve(t, { entries: [...MOUNT, ...HOUSING], answers: [GOOD, HOUSING_GOOD] });
  const { folder } = result;
  assert.equal(result.code, 0, result.err);

  assert.deepEqual(result.kinds(), ['survey', 'build', 'compare', 'place', 'place', 'survey', 'build', 'compare', 'place', 'place', 'stop']);
  const requests = result.rhino().requests.map((kept) => kept.request);
  const [survey, build, compare, baseline, placed] = requests;
  assert.equal(survey.assembly, path.join(folder, 'assembly.3dm'));
  assert.deepEqual(survey.parts, [path.join(folder, 'parts', 'mount.3dm'), path.join(folder, 'parts', 'housing.3dm')]);
  assert.equal(survey.coverage, true);
  assert.equal(survey.coverageFolder, path.join(result.record, 'built', 'entry-1', 'coverage'));
  // A list is built from the folder of its part, where a pasted list starts its Import paths.
  assert.deepEqual(build.items, [{ name: 'mount.3dm', text: LIST('mount'), baseFolder: path.join(folder, 'parts'), out: path.join(result.record, 'built', 'entry-1', 'try-1', 'mount.3dm'), like: path.join(folder, 'parts', 'mount.3dm') }]);
  assert.deepEqual(compare.pairs, [{ part: path.join(folder, 'parts', 'mount.3dm'), built: build.items[0].out }]);
  assert.equal(baseline.baseline, true);
  assert.deepEqual(placed.swap, { [path.join(folder, 'parts', 'mount.3dm')]: build.items[0].out });
  assert.deepEqual(placed.measure, [path.join(folder, 'parts', 'mount.3dm')]);
  // The second entry's baseline places the list the first one wrote.
  assert.deepEqual(requests[8].swap, { [path.join(folder, 'parts', 'mount.3dm')]: build.items[0].out });
  // The Rhino of the run closes, and a plain Rhino opens the assembly with nothing but its path.
  assert.deepEqual(requests.at(-1), { kind: 'stop', close: true });
  assert.deepEqual((await result.plain()).argv, [path.join(folder, 'assembly.3dm')]);
  assert.match(result.err, /\nThe Rhino the run worked in was closed\. A new Rhino opens the assembly \(process id \d+\); no part was changed\.\n/);

  // The AI: one call for each entry, with the views and the lists it starts from.
  assert.equal(result.calls.length, 2);
  const [first, later] = result.calls;
  assert.deepEqual(first.files, ['assembly-front.png', 'assembly-perspective.png', 'assembly-right.png', 'assembly-top.png', 'master-front.png', 'master-perspective.png']);
  assert.match(first.stdin, /^<resolve_guide>\n# Resolve an assembly entry with lists\n/);
  assert.match(first.stdin, /\n<syntax_reference>\n# List Syntax\n/);
  assert.match(first.stdin, /\n<fit_guide>\n# Fits and fasteners\n/);
  assert.match(first.stdin, /\n<starting_lists>\nThe lists you start from\n[\s\S]*\nPart parts\/mount\.3dm\nUnits: inches\. Absolute tolerance: 0\.001\.\nStarting list: the list the part carries, \d+ lines:\n\n<starting_list part="parts\/mount\.3dm">\n# Document\n/);
  assert.match(first.stdin, /\n<coverage>\nWhat each starting list builds of its part\n[\s\S]*\nPart parts\/mount\.3dm\n- "Parts" "mount": built the same \(extents 0, volume 0%, surface 0\)\n/);
  assert.match(first.stdin, /\nLists you may write: parts\/mount\.3dm, parts\/housing\.3dm\.\n/);
  assert.doesNotMatch(first.stdin, /<placing_guide>/);
  assert.ok(first.stdin.endsWith('or <cannot>why</cannot>. Nothing outside the tags is read.\n'));
  // The second entry is told what the first wrote, and starts from that list.
  assert.match(later.stdin, /\n<done_in_this_run>\nDone earlier in this run\n\nThese entries wrote their lists; the lists above start from them\.\n\n- Entry 1 \(parts\/mount\.3dm, "the wall is longer"\): Grew the mount by 0\.015 inches on each side\. Lists: mount\.md\.\n/);
});

test('the report\'s output folder takes the lists, a taken name gets -1, and a part keeps its name for the run', withChecker, async (t) => {
  const folder = job(t, [...MOUNT, '', '- master: parts/mount.3dm', '  - issue: the slot is too narrow'], ['- output: lists']);
  fs.mkdirSync(path.join(folder, 'lists'));
  fs.writeFileSync(path.join(folder, 'lists', 'mount.md'), 'a list a person keeps\n');
  const second = answer({ said: ['Widened the slot of the mount.'], list: LIST('mount', 1.05) });
  const result = await resolve(t, { folder, answers: [GOOD, second], cwd: tempDir(t) });

  assert.equal(result.code, 0, result.err);
  assert.equal(fs.readFileSync(path.join(folder, 'lists', 'mount.md'), 'utf8'), 'a list a person keeps\n');
  // The second entry changes the same part: its list replaces the text under the same name.
  assert.equal(fs.readFileSync(path.join(folder, 'lists', 'mount-1.md'), 'utf8'), LIST('mount', 1.05));
  assert.deepEqual(fs.readdirSync(path.join(folder, 'lists')).sort(), ['mount-1.md', 'mount.md']);
  assert.match(result.report(), /\n {2}- resolved: 2026-01-15 09:30, resolved\/2026-01-15-093000\/resolution\.md, lists: mount-1\.md\n\n- master: parts\/mount\.3dm\n {2}- issue: the slot is too narrow\n {2}- resolved: [^\n]*, lists: mount-1\.md\n/);
  // The second entry starts from the list the first one wrote, and is compared with what it built.
  assert.match(result.calls[1].stdin, /\nStarting list: the list an earlier entry of this run wrote; the part is taken as it builds, 12 lines:\n/);
  const compares = result.rhino().requests.filter((kept) => kept.request.kind === 'compare').map((kept) => kept.request.pairs[0].part);
  assert.equal(compares[1], path.join(result.record, 'built', 'entry-1', 'try-1', 'mount.3dm'));
  assert.equal(result.calls[0].stdin.includes('lists: mount-1.md'), false);
});

test('--close closes Rhino when the last entry is done', withChecker, async (t) => {
  const result = await resolve(t, { argv: ['--close'] });
  assert.equal(result.code, 0, result.err);
  assert.deepEqual(result.rhino().requests.at(-1).request, { kind: 'stop', close: true });
  assert.equal(await result.plain(1000), null);
  assert.match(result.err, /\nRhino was closed\.\nDone: 1 of 1 entry; 0 with steps left for a person; 0 not done\. /);
  assert.equal(await until(() => !alive(result.rhino().pid)), true);
});

// ---- the checks, and the repair rounds --------------------------------------------------------------

test('a list the parser turns down goes back with its errors and the numbered answer, and Rhino builds nothing of it', withChecker, async (t) => {
  const result = await resolve(t, { answers: [BROKEN, GOOD] });
  assert.equal(result.code, 0, result.err);
  assert.match(result.err, /\nThe lists failed a check: The parser found 2 errors in the list of parts\/mount\.3dm:\nAsking claude for the lists \(try 2 of 4\)\.\n/);
  // The first try never reached Rhino.
  assert.deepEqual(result.kinds(), ['survey', 'build', 'compare', 'place', 'place', 'stop']);
  const repair = result.calls[1].stdin;
  assert.match(repair, /\n<answer_that_failed>\nThe answer that failed the checks\n\n[^\n]*\n\n 1 \| Here are the lists\.\n 2 \| <said>\n/);
  assert.match(repair, /\n<what_went_wrong>\nWhat went wrong\n\nThe parser found 2 errors in the list of parts\/mount\.3dm:\n- line \d+: Part 'mount' is missing: width\.\n- line \d+: Cannot read width 'wide'\.\n\nNo list was written/);
  assert.ok(repair.endsWith('Answer with every list of the entry again, whole, in the tags of the guide, and nothing outside them.\n'));
  assert.match(result.resolution(), /\n- checks:\n {2}- form: passed\n {2}- ListCheck: passed\n[\s\S]*\n### Entry 1, try 1: what went wrong\n\n```text\nThe parser found 2 errors in the list of parts\/mount\.3dm:\n- line \d+: Part 'mount' is missing: width\.\n- line \d+: Cannot read width 'wide'\.\n```\n/);
});

test('a comparison that finds an object changed and not named goes back with its numbers and views', withChecker, async (t) => {
  const named = answer({ said: ['Grew the mount by 0.015 inches on each side.', 'Widened the Wall too.'] });
  const result = await resolve(t, { answers: [GOOD, named], words: 'different,different' });
  assert.equal(result.code, 0, result.err);
  assert.deepEqual(result.kinds(), ['survey', 'build', 'compare', 'views', 'build', 'compare', 'place', 'place', 'stop']);
  const repair = result.calls[1].stdin;
  assert.match(repair, /\nIn the list of parts\/mount\.3dm, "Parts::Walls" "Wall" comes out different from the part, and <said> does not name it as changed: extents 0\.25 \(limit 0\.002\), volume -8\.8% \(limit 1%\), surface 0\.4 \(limit 0\.00394\), in inches\.\n/);
  // The views of the built part beside the part go with the repair round.
  assert.deepEqual(result.calls[1].files.filter((name) => name.includes('beside')), ['try-1-1-beside-front.png', 'try-1-1-beside-perspective.png']);
  assert.match(result.resolution(), /\n {2}- compare parts\/mount\.3dm with the part: 1 same, 1 different; changed on purpose: "Parts::Walls" "Wall"\n/);
});

test('an overlap a change makes, and a fit that does not measure what it declares, are failed checks', withChecker, async (t) => {
  const fitted = answer({ fits: ['housing.3dm in mount.3dm: slide, 0.2 mm a side, carried by mount.3dm'] });
  const result = await resolve(t, { answers: [GOOD, fitted, fitted], words: 'overlap,fit-off' });
  assert.equal(result.code, 0, result.err);
  assert.match(result.calls[1].stdin, /\nmount\.3dm and lcd\.3dm overlap by 0\.25 mm at \(0, 0, 1\), and did not before this change\. Make room, or declare a grip or press fit in <fits> when the overlap is meant\.\n/);
  assert.match(result.calls[2].stdin, /\nThe fit "housing\.3dm in mount\.3dm: slide, 0\.2 mm a side, carried by mount\.3dm" measures a gap of 0 mm at its narrowest \(at 0, 0, 0\); it declares a gap of 0\.2 mm, within 0\.05 mm\.\n/);
  assert.match(result.resolution(), /\n- fits:\n {2}- housing\.3dm in mount\.3dm: slide, 0\.2 mm a side, carried by mount\.3dm: measured 0\.2 mm\n/);
});

test('an entry whose lists never pass writes no list, the run goes on, and the exit code is 1', withChecker, async (t) => {
  const stepped = answer({ list: '# Element: Boolean\n\n## mount\n\n- width: wide\n- height: 1\n- depth: 1\n', handSteps: ['Press the inserts in.'] });
  const result = await resolve(t, { entries: [...MOUNT, ...HOUSING], answers: [BROKEN, BROKEN, BROKEN, stepped, HOUSING_GOOD] });
  assert.equal(result.code, 1);
  assert.match(result.err, new RegExp(`\\nEntry 1 failed after 4 tries\\. Its answers and what was built are in ${result.record.replace(/[\\.]/g, '\\$&')}\\n`));
  assert.match(result.err, /\nDone: 1 of 2 entries; 0 with steps left for a person; 1 not done\. Lists written to [^\n]*: housing\.md\. /);
  assert.equal(fs.existsSync(path.join(result.folder, 'mount.md')), false);
  assert.equal(result.report().split('\n').filter((line) => line.includes('resolved:')).length, 1);
  assert.match(result.resolution(), /\n- outcome: failed \(The parser found 2 errors in the list of parts\/mount\.3dm:\)\n- tries: 4\n[\s\S]*\n- lists:\n {2}- not written: the last try still failed its checks \(see "what went wrong" below\)\n/);
  // A step an answer leaves is a step only when its lists are written.
  assert.doesNotMatch(result.resolution().split('## Entry 2')[0], /steps left for a person/);
});

test('--repair-rounds 0 gives every entry one try', withChecker, async (t) => {
  const result = await resolve(t, { answers: [BROKEN], argv: ['--repair-rounds', '0'] });
  assert.equal(result.code, 1);
  assert.match(result.err, /\nAsking claude for the lists \(try 1 of 1\)\.\n/);
  assert.match(result.err, /\nEntry 1 failed after 1 try\. /);
  assert.equal(result.calls.length, 1);
});

test('an answer that gives up gets one more try, which asks for another way; a second one ends the entry', withChecker, async (t) => {
  const result = await resolve(t, { answers: [CANNOT, GOOD] });
  assert.equal(result.code, 0, result.err);
  assert.match(result.err, /\nThe answer gives up: the entry asks for a command that opens a window\. Asking once more for another way\.\n/);
  const again = result.calls[1].stdin;
  assert.match(again, /\n<answer_that_failed>\nThe answer that gave up\n/);
  assert.match(again, /\n<why_it_gave_up>\nWhy it gave up\n\nthe entry asks for a command that opens a window\n/);
  assert.ok(again.endsWith(`${RESOLVE_GIVE_UP_CLOSING_LINE}\n`));

  const twice = await resolve(t, { answers: [CANNOT, CANNOT] });
  assert.equal(twice.code, 1);
  assert.match(twice.err, /\nThe answer says the entry cannot be done: the entry asks for a command that opens a window\n/);
  assert.match(twice.resolution(), /\n- outcome: could not be done \(the entry asks for a command that opens a window\)\n- tries: 2\n/);
  assert.deepEqual(twice.kinds(), ['survey', 'stop']);

  const last = await resolve(t, { answers: [CANNOT], argv: ['--repair-rounds', '0'] });
  assert.match(last.resolution(), /\n- outcome: could not be done \(the entry asks for a command that opens a window\)\n- tries: 1\n/);
});

test('an answer in the wrong form is a failed try, and the answer is kept', withChecker, async (t) => {
  const result = await resolve(t, { answers: ['I would grow the walls.', GOOD] });
  assert.equal(result.code, 0, result.err);
  assert.match(result.calls[1].stdin, /\n<what_went_wrong>\nWhat went wrong\n\nThe answer holds none of the tags of the guide: /);
  assert.equal(fs.readFileSync(path.join(result.record, 'entry-1.try-1.answer.md'), 'utf8'), 'I would grow the walls.');
});

test('a step left for a person: the entry is done, and its marker says that steps are left', withChecker, async (t) => {
  const result = await resolve(t, { answers: [answer({ handSteps: ['Set 4 M3 heat-set inserts with a soldering iron.'] })] });
  assert.equal(result.code, 0, result.err);
  assert.match(result.err, /\n {2}A step left for a person: Set 4 M3 heat-set inserts with a soldering iron\.\n/);
  assert.match(result.report(), /\n {2}- resolved: 2026-01-15 09:30, resolved\/2026-01-15-093000\/resolution\.md, lists: mount\.md \(hand steps left\)\n/);
  assert.match(result.err, /\nDone: 1 of 1 entry; 1 with steps left for a person; 0 not done\. /);
});

test('a new part: its list is built and placed where it was drawn, and an assembly list places every part', withChecker, async (t) => {
  const entries = ['- master: parts/mount.3dm', '  - issue: a cable clip is needed', '  - affected parts:', '    - add: parts/clip.3dm', '    - assembly.3dm'];
  const assemblyList = `# Document\n\n- units: in\n\n# Element: Boolean\n\n## Mount\n\n- Import: parts/mount.3dm\n- position: 0, 0\n\n## Clip\n\n- Import: parts/clip.3dm\n- position: 3, 0\n`;
  const added = answer({
    part: 'parts/clip.3dm',
    said: ['Drew the clip.'],
    list: LIST('clip', 0.5),
    more: ['<list part="assembly.3dm">', assemblyList.trimEnd(), '</list>'],
  });
  const result = await resolve(t, { entries, answers: [added] });
  assert.equal(result.code, 0, result.err);
  assert.deepEqual(fs.readdirSync(result.folder).filter((name) => name.endsWith('.md')).sort(), ['assembly-report.md', 'assembly.md', 'clip.md']);
  assert.match(result.calls[0].stdin, /\n<placing_guide>\n/);
  assert.match(result.calls[0].stdin, /\nLists you may write: parts\/mount\.3dm, parts\/clip\.3dm, and the assembly, assembly\.3dm\.\n/);
  const requests = result.rhino().requests.map((kept) => kept.request);
  const build = requests.find((request) => request.kind === 'build');
  assert.deepEqual(build.items.map((item) => [item.name, item.like ?? item.units]), [['clip.3dm', 'inches'], ['assembly.3dm', path.join(result.folder, 'assembly.3dm')]]);
  // The clip has no model yet: ListCheck lets its import go, and the assembly list is built
  // and placed with the model built from the clip's list in its place, so it is not added again.
  const builtClip = path.join(result.record, 'built', 'entry-1', 'try-1', 'clip.3dm');
  const staged = assemblyList.replace('- Import: parts/clip.3dm', `- Import: "${builtClip}"`);
  assert.equal(build.items[1].text, staged);
  const placed = requests.filter((request) => request.kind === 'place').at(-1);
  assert.deepEqual(placed.add, []);
  assert.equal(placed.assemblyList.text, staged);
  assert.deepEqual(placed.measure, [builtClip]);
  assert.equal(fs.readFileSync(path.join(result.folder, 'assembly.md'), 'utf8'), assemblyList);
  // A new part is compared with nothing; the assembly list is compared with the assembly,
  // placement by placement. Rhino shows the assembly the new lists build.
  assert.deepEqual(
    requests.filter((request) => request.kind === 'compare').map((request) => request.pairs),
    [[{ part: path.join(result.folder, 'assembly.3dm'), built: path.join(result.record, 'built', 'entry-1', 'try-1', 'assembly.3dm') }]],
  );
  assert.deepEqual((await result.plain()).argv, [path.join(result.record, 'built', 'entry-1', 'try-1', 'assembly.3dm')]);
  assert.match(result.err, /\nThe Rhino the run worked in was closed\. A new Rhino opens a preview of the assembly as the new lists build it \(process id \d+\); no part was changed\.\n/);
  assert.match(result.report(), /, lists: clip\.md, assembly\.md \(hand steps left\)\n/);
  assert.match(result.resolution(), /\n {2}- Save a new model as parts\/clip\.3dm, run clip\.md in its Embedded List panel and save it, before the assembly list places it\.\n/);
});

test("an object a starting list does not build comes with a frozen copy, written beside its part, where the part's list finds it once pasted", withChecker, async (t) => {
  const keeps = `${LIST('mount').trimEnd()}\n\n## Strain Relief\n\n- Import: mount-kept/strain-relief.3dm\n- position: 1.4, 0.4\n- z-position: 0.488\n`;
  const result = await resolve(t, { words: 'survey-not-built', answers: [answer({ said: ['Grew the mount; "Parts" "Strain Relief" is its frozen copy.'], list: keeps })] });
  assert.equal(result.code, 0, result.err);
  const coverage = /\n<coverage>\n([\s\S]*?)\n<\/coverage>\n/.exec(result.calls[0].stdin)[1];
  assert.match(
    coverage,
    /\n- "Parts" "Strain Relief": not built, box x 1\.2 to 1\.6, y 0\.3 to 0\.5, z 0\.388 to 0\.588 {2}\(size 0\.4 x 0\.2 x 0\.2\)\n- its frozen copy, if you cannot rebuild "Parts" "Strain Relief": an Import of mount-kept\/strain-relief\.3dm \(written beside the part, so the path starts at the part's folder\), which lands where it is with "- position: 1\.4, 0\.4" and "- z-position: 0\.488", in a list of inches\n/,
  );
  assert.doesNotMatch(coverage, new RegExp(result.folder.replace(/[\\.]/g, '\\$&')));

  // The copy lands beside the part, not beside the list: a person pastes the list into the
  // part, whose folder its Import paths start at. ListCheck and the build start there too.
  const requests = result.rhino().requests.map((kept) => kept.request);
  const kept = path.join(result.folder, 'parts', 'mount-kept', 'strain-relief.3dm');
  assert.deepEqual(requests.find((request) => request.kind === 'freeze'), {
    kind: 'freeze',
    part: path.join(result.folder, 'parts', 'mount.3dm'),
    object: { name: 'Strain Relief', layer: 'Parts' },
    out: kept,
  });
  assert.equal(fs.existsSync(kept), true);
  assert.equal(fs.existsSync(path.join(result.folder, 'mount-kept')), false);
  assert.equal(requests.find((request) => request.kind === 'build').items[0].baseFolder, path.join(result.folder, 'parts'));
  assert.equal(fs.readFileSync(path.join(result.folder, 'mount.md'), 'utf8'), keeps);
  assert.match(result.resolution(), /\n- frozen copies:\n {2}- mount-kept\/strain-relief\.3dm: "Parts" "Strain Relief" of parts\/mount\.3dm, alone, where it is\n/);
});

test('a report reached through a link to another folder: the parts Rhino names by their real paths are named as the report names them', withChecker, async (t) => {
  const real = job(t);
  const linked = path.join(tempDir(t), 'linked-job');
  fs.symlinkSync(real, linked, process.platform === 'win32' ? 'junction' : 'dir');
  const result = await resolve(t, { folder: linked, env: { _LIST_MODELING_FAKE_RHINO_REAL_PATHS: '1' } });
  assert.equal(result.code, 0, result.err);
  const assembly = /\n<assembly>\n([\s\S]*?)\n<\/assembly>\n/.exec(result.calls[0].stdin)[1];
  // Not "mount.3dm (read only)": the part the entry changes, by its path from the report.
  assert.match(assembly, /\n {3}file: parts\/mount\.3dm \(you may write its list\); an Import writes it as parts\/mount\.3dm\n/);
  assert.match(assembly, /\n {3}file: parts\/housing\.3dm \(you may write its list\); an Import writes it as parts\/housing\.3dm\n/);
  assert.doesNotMatch(result.calls[0].stdin, new RegExp(real.replace(/[\\.]/g, '\\$&'), 'i'));
});

test('an Import that is not found goes back with the path the list must write for that file, from the folder of its model', withChecker, async (t) => {
  const entries = ['- master: parts/mount.3dm', '  - issue: the mount moves up', '  - affected parts:', '    - assembly.3dm'];
  const bare = `# Document\n\n- units: in\n\n# Element: Boolean\n\n## Mount\n\n- Import: mount.3dm\n- position: 0, 0\n`;
  const fixed = bare.replace('- Import: mount.3dm', '- Import: parts/mount.3dm');
  const first = answer({ part: 'assembly.3dm', said: ['Moved the mount up.'], list: bare });
  const second = answer({ part: 'assembly.3dm', said: ['Moved the mount up.'], list: fixed });
  const result = await resolve(t, { entries, answers: [first, second] });
  assert.equal(result.code, 0, result.err);
  assert.match(
    result.calls[1].stdin,
    /\n- line 9: Import: "[^"\n]*mount\.3dm" was not found\. The list of assembly\.3dm starts its Import paths at the folder of assembly\.3dm: write this file as parts\/mount\.3dm\.\n/,
  );
});

test('an assembly list is checked with the parts as their lists build them, and a later entry is placed with it, before and after', withChecker, async (t) => {
  const entries = [
    '- master: parts/mount.3dm', '  - issue: the mount moves up', '  - affected parts:', '    - assembly.3dm',
    '', '- master: parts/housing.3dm', '  - issue: the corner blocks are missing',
  ];
  const assemblyList = `# Document\n\n- units: in\n\n# Element: Boolean\n\n## Mount\n\n- Import: parts/mount.3dm\n- position: 0, 1\n\n## Housing\n\n- Import: parts/housing.3dm\n- position: 3, 0\n`;
  const moved = answer({ said: ['Grew the mount and moved it up in the assembly.'], more: ['<list part="assembly.3dm">', assemblyList.trimEnd(), '</list>'] });
  const result = await resolve(t, { entries, answers: [moved, HOUSING_GOOD] });
  assert.equal(result.code, 0, result.err);

  const places = result.rhino().requests.map((kept) => kept.request).filter((request) => request.kind === 'place');
  const mountBuilt = path.join(result.record, 'built', 'entry-1', 'try-1', 'mount.3dm');
  const housingBuilt = path.join(result.record, 'built', 'entry-2', 'try-1', 'housing.3dm');
  const withMount = assemblyList.replace('- Import: parts/mount.3dm', `- Import: "${mountBuilt}"`);
  // Entry 1: the assembly as it is, then its assembly list with the mount as its list builds it.
  // The list may move any part, so every part is measured, before and after.
  assert.deepEqual([places[0].baseline, places[0].assembly, places[0].measureAll], [true, path.join(result.folder, 'assembly.3dm'), true]);
  assert.equal(places[1].assemblyList.text, withMount);
  assert.deepEqual([places[1].measure, places[1].swap, places[1].measureAll], [[mountBuilt], {}, true]);
  // Entry 2: the assembly list of entry 1 is the assembly now, before and after its housing.
  assert.deepEqual([places[2].baseline, places[2].assemblyList.text, places[2].measure], [true, withMount, [path.join(result.folder, 'parts', 'housing.3dm')]]);
  assert.equal(places[3].assemblyList.text, withMount.replace('- Import: parts/housing.3dm', `- Import: "${housingBuilt}"`));
  assert.deepEqual([places[3].measure, places[3].measureAll], [[housingBuilt], undefined]);
  assert.equal(places[3].assemblyList.out, undefined);
  // The list that is written keeps the paths the AI wrote.
  assert.equal(fs.readFileSync(path.join(result.folder, 'assembly.md'), 'utf8'), assemblyList);
});

test('a new part named in words: the answer names its file, and its list is written and placed where it was drawn', withChecker, async (t) => {
  const entries = ['- master: parts/mount.3dm', '  - issue: a cable clip is needed', '  - affected parts:', '    - add: a cable clip'];
  const drawn = answer({ part: 'parts/cableClip.3dm', said: ['Drew a cable clip.'], list: LIST('cableClip', 0.5) });
  const result = await resolve(t, { entries, answers: [drawn] });
  assert.equal(result.code, 0, result.err);
  assert.match(result.calls[0].stdin, /\nA new part: a cable clip\. Give it a list of its own, with a new \.3dm file name of your choosing in the part of the list tag, and an assembly list that places it\.\n/);
  assert.equal(fs.readFileSync(path.join(result.folder, 'cableClip.md'), 'utf8'), `${LIST('cableClip', 0.5).trimEnd()}\n`);
  const requests = result.rhino().requests.map((kept) => kept.request);
  assert.deepEqual(requests.find((request) => request.kind === 'build').items.map((item) => [item.name, item.units]), [['cableClip.3dm', 'inches']]);
  assert.deepEqual(requests.filter((request) => request.kind === 'place').at(-1).add, [path.join(result.record, 'built', 'entry-1', 'try-1', 'cableClip.3dm')]);
  assert.match(result.resolution(), /\n {2}- cableClip\.md \(written\), \d+ lines, for parts\/cableClip\.3dm, a new part; a copy is entry-1\.cableClip\.md\n/);
});

test('an entry that is resolved is skipped with a note, and its marker stays where it is', withChecker, async (t) => {
  const marked = [...MOUNT, '  - resolved: 2026-01-10 08:00, resolved/2026-01-10-080000/resolution.md', ...HOUSING];
  const result = await resolve(t, { entries: marked, answers: [HOUSING_GOOD] });
  assert.equal(result.code, 0, result.err);
  assert.match(result.err, /Note: entry 1 \(line 5\) is resolved already and is skipped\.\n/);
  assert.match(result.resolution(), /\n## Entry 1: parts\/mount\.3dm\n\n- issue: the wall is longer\n- outcome: skipped \(resolved before: 2026-01-10 08:00, resolved\/2026-01-10-080000\/resolution\.md\)\n/);
  assert.match(result.report(), /\n {2}- resolved: 2026-01-10 08:00, resolved\/2026-01-10-080000\/resolution\.md\n\n## Housing\n/);
});

test('a report with every entry resolved starts nothing and ends with 0', withChecker, async (t) => {
  const folder = job(t, [...MOUNT, '  - resolved: 2026-01-10 08:00, resolved/2026-01-10-080000/resolution.md']);
  const result = await resolve(t, { folder });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.rhino(), null);
  assert.equal(result.calls.length, 0);
});

test('an entry whose affected parts are not known: Rhino is asked what the assembly links, and every linked part may get a list', withChecker, async (t) => {
  const result = await resolve(t, { entries: ['- master: parts/mount.3dm', '  - issue: the wall is longer', '  - affected parts:', '    - unknown'] });
  assert.equal(result.code, 0, result.err);
  const requests = result.rhino().requests.map((kept) => kept.request);
  assert.deepEqual(requests.slice(0, 2).map((request) => request.kind), ['survey', 'survey']);
  // First the assembly alone, then the parts with the views.
  assert.deepEqual([requests[0].parts, requests[0].coverage], [[], false]);
  assert.match(result.calls[0].stdin, /\nAffected parts: not known\. Look through the parts of the assembly, and change the ones that must follow the master\.\n/);
});

test('without the parser a resolve run stops before Rhino starts, and says how to build it', async (t) => {
  const folder = job(t);
  const result = await runWithFake(t, ['--resolve', folder, '-a', 'claude'], {
    check: true,
    findProgram: () => null,
    cwd: folder,
    samples: [],
    answer: '',
    env: { _LIST_MODELING_RHINO: FAKE_RHINO },
    overrides: { pollMs: 10, now: NOW },
  });
  assert.equal(result.code, EXIT.usage);
  assert.match(result.err, /listModeling: The lists cannot be checked: dotnet was not found on PATH\. With the \.NET SDK installed, build the checker once with: dotnet build [^\n]*\nA resolve run reads every list with the parser before Rhino builds it\.\n$/);
  assert.equal(fs.existsSync(path.join(folder, 'resolved')), false);
});

// ---- runs that stop early ---------------------------------------------------------------------------------
test('Rhino does not answer within the time limit: it is left open, and with --close it is stopped', async (t) => {
  const open = await resolve(t, { words: 'survey,no-reply', argv: ['--timeout', '2'] });
  const pid = open.rhino().pid;
  t.after(() => {
    if (alive(pid)) process.kill(pid);
  });
  assert.equal(open.code, 1);
  assert.match(open.err, new RegExp(`\\nlistModeling: Rhino did not answer within 2 seconds when it was asked to build the lists \\(process id ${pid}\\)\\.\\nIt is left open, so that you can see what it waits for\\. --timeout sets a longer time; none sets no limit\\.\\n$`));
  assert.equal(alive(pid), true);
  assert.match(open.resolution(), /\n- timeout: 2 seconds\n/);
  assert.match(open.resolution(), /\n- the run stopped early: Rhino did not answer within 2 seconds when it was asked to build the lists /);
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
  assert.match(result.err, /\nDone: 0 of 2 entries; 0 with steps left for a person; 2 not done\. .*\nlistModeling: Rhino ended before it answered, when it was asked to build the lists\.\n$/);
  assert.equal(result.calls.length, 1);
  const resolution = result.resolution();
  assert.match(resolution, /\n- the run stopped early: Rhino ended before it answered, when it was asked to build the lists\.\n/);
  assert.match(resolution, /\n- outcome: not done \(Rhino ended before it answered, when it was asked to build the lists\.\)\n/);
  assert.match(resolution, /\n## Entry 2: parts\/housing\.3dm\n\n- section: Housing\n- issue: the corner blocks are missing\n- outcome: not reached\n\n<!-- ## User Resolved: /);
});

test('the script in Rhino fails itself: the run stops with what it said, and Rhino is told to stop', async (t) => {
  const result = await resolve(t, { words: 'survey,driver-error', argv: ['--close'] });
  assert.equal(result.code, 1);
  assert.match(result.err, /\nlistModeling: The script in Rhino failed when it was asked to build the lists:\n {2}Traceback \(most recent call last\):\n {4}File "resolve_report\.py", line 1, in handle\n {2}RuntimeError: the stand-in was told to fail\n$/);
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
      'listModeling: claude is not signed in, so it cannot write the lists. Nothing was started.\n' +
        'Run claude auth login in a terminal to sign in, then start the run again.\n',
    ),
    result.err,
  );
  assert.doesNotMatch(result.err, /Starting Rhino/);
  assert.equal(result.rhino(), null);
  assert.equal(result.calls.length, 0);
  assert.equal(fs.existsSync(path.join(result.folder, 'resolved')), false);
});

test('Rhino is told in its command line which entry and which try the AI tool is writing the lists for', withChecker, async (t) => {
  const result = await resolve(t, { entries: [...MOUNT, ...HOUSING], answers: [BROKEN, GOOD, HOUSING_GOOD] });
  assert.equal(result.code, 0, result.err);
  const line = (entry, attempt) => `Entry ${entry} of 2: claude is writing the lists (try ${attempt} of 4). The terminal shows how long it has worked.`;
  assert.deepEqual(result.rhino().notes, [line(1, 1), line(1, 2), line(2, 1)]);
  // A note is no request of another kind, and uses up no word of the stand-in.
  assert.deepEqual(result.kinds(), ['survey', 'build', 'compare', 'place', 'place', 'survey', 'build', 'compare', 'place', 'place', 'stop']);
});

test('a note that Rhino does not take in time is let go, and the run goes on', async (t) => {
  const result = await resolve(t, { env: { _LIST_MODELING_FAKE_RHINO_NOTES: 'ignore' }, overrides: { noteWaitMs: 100 } });
  assert.equal(result.code, 0, result.err);
  // The note of the entry is let go.
  assert.equal(result.rhino().notes.length, 1);
  assert.deepEqual(result.rhino().requests.map((kept) => kept.request.kind), ['survey', 'build', 'compare', 'place', 'place', 'stop']);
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
    /\nAsking claude for the lists \(try 1 of 4\)\.\nclaude is still working \(1 second so far; no time limit is set\)\. Ctrl\+C stops the run\.\nclaude answered after /,
  );
});

test('while Rhino works on a long check, the run says so now and then, and what it was asked', async (t) => {
  const result = await resolve(t, { env: { _LIST_MODELING_FAKE_RHINO_SLOW: 'compare:1300' }, overrides: { waitNotes: { firstMs: [1000], everyMs: 600000 } } });
  assert.equal(result.code, 0, result.err);
  assert.match(result.err, /\nRhino is still working \(1 second so far, asked to compare the built parts with the parts; no time limit is set\)\. Ctrl\+C stops the run\.\n/);
  // Only the slow request gets a line.
  assert.equal(result.err.match(/Rhino is still working/g).length, 1);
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
    return readJson(rhinoRecord).requests.some((kept) => kept.request.kind === 'build');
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
    /listModeling: The run was stopped while Rhino was asked to build the lists \(process id \d+\)\.\nIt stays open: it finishes what it does, and then lets go of the run\.\n$/.test(result.err),
    result.err,
  );
  assert.match(result.resolution(), /\n- the run stopped early: The run was stopped while Rhino was asked to build the lists /);
  // Rhino, which was still at work, was not asked to stop: the mailbox was taken away.
  const kept = readJson(rhinoRecord);
  assert.deepEqual(kept.requests.map((request) => request.request.kind), ['survey', 'build']);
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
  assert.match(result.err, /\nThe Rhino the run worked in was closed\. A new Rhino opens the assembly \(process id \d+\); no part was changed\.\n/);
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

test('a resolve run has no time limit and three repair rounds unless something says otherwise', () => {
  const plain = settled(['--resolve', '-a', 'claude']);
  assert.deepEqual([plain.timeoutSeconds, plain.timeoutSource], [NO_TIME_LIMIT, 'default']);
  assert.deepEqual([plain.repairRounds, plain.repairRoundsSource], [3, 'default']);
  assert.equal(DEFAULTS.resolveRepairRounds, 3);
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
  assert.match(result.calls[0].stdin, /\n\nMade by: FDM printing\n\nMaterials: none\. Do not declare or set a material\.\n\nAnswer with the tags of the guide/);
  assert.match(result.resolution(), /\n- ai-tool: claude\n- model: sonnet\n- effort: medium\n- timeout: 600 seconds\n- repair rounds: 3\n- process: fdm\n- rhino: 8\.0\.0-fake\n- lists go to: the folder of the report\n/);
});

// ---- what an entry may touch -----------------------------------------------------------------------------------

test('what an entry may touch: its master and named parts, or every linked part when they are not known, and the lists an answer may write', (t) => {
  const folder = job(t);
  const outside = writeSample(tempDir(t), 'display.3dm');
  const file = (...names) => path.join(folder, ...names);
  const links = [{ path: file('parts', 'mount.3dm') }, { path: file('parts', 'housing.3dm') }, { path: file('parts', 'slideSwitch.3dm') }];
  const run = { read: { folder, root: fs.realpathSync(folder), found: { assembly: { path: file('assembly.3dm') }, links } }, io: { fs, platform: process.platform }, paths: path };
  const entry = (kind, parts = [], adds = []) => ({
    masterPath: file('parts', 'mount.3dm'),
    masterList: null,
    parts: parts.map((name) => ({ path: file('parts', name), list: null })),
    affected: { kind, adds: adds.map((words) => ({ words, line: 9, list: null })) },
  });

  const named = planEntry(entry('named', ['housing.3dm']), [], run);
  assert.deepEqual(named.surveyParts, [file('parts', 'mount.3dm'), file('parts', 'housing.3dm')]);
  assert.deepEqual(named.changeable, named.surveyParts);
  assert.equal(named.masterOutside, false);
  assert.equal(named.newPartFolder, file('parts'));
  assert.equal(named.reportLists.size, 0);
  // A list names its part by its path from the report, or by its file name when that is enough.
  assert.equal(named.listFor('parts/housing.3dm'), file('parts', 'housing.3dm'));
  assert.equal(named.listFor('HOUSING.3dm'), file('parts', 'housing.3dm'));
  // A part the entry may not change, and the assembly, which it does not change, get no list;
  // a fit may still name a part the assembly links.
  assert.equal(named.listFor('slideSwitch.3dm'), null);
  assert.equal(named.listFor('assembly.3dm'), null);
  assert.equal(named.partFor('slideSwitch.3dm'), file('parts', 'slideSwitch.3dm'));
  assert.equal(named.compareWith(file('parts', 'mount.3dm')), file('parts', 'mount.3dm'));

  // Not known: every part the assembly links that is there, wherever it is.
  const linked = [file('parts', 'housing.3dm'), file('parts', 'MOUNT.3DM'), outside, file('parts', 'gone.3dm')];
  const any = planEntry(entry('unknown'), linked, run);
  assert.deepEqual(any.surveyParts, [file('parts', 'mount.3dm'), file('parts', 'housing.3dm'), outside]);
  assert.deepEqual(any.changeable, any.surveyParts);
  assert.equal(any.listFor('assembly.3dm'), file('assembly.3dm'));

  const alone = planEntry(entry('none'), linked, run);
  assert.deepEqual(alone.surveyParts, [file('parts', 'mount.3dm')]);

  // A new part: it may get a list, it is compared with nothing, and the assembly may place it.
  const added = planEntry(entry('named', [], ['parts/clip.3dm']), [], run);
  assert.deepEqual(added.changeable, [file('parts', 'mount.3dm'), file('parts', 'clip.3dm')]);
  assert.equal(added.isNew(file('parts', 'clip.3dm')), true);
  assert.equal(added.compareWith(file('parts', 'clip.3dm')), null);
  assert.equal(added.listFor('assembly.3dm'), file('assembly.3dm'));

  // A new part named in words: the answer gives it a .3dm file inside the folder that is not
  // there yet, and the run takes it as new.
  const worded = planEntry(entry('named', [], ['a small circuit board']), [], run);
  assert.equal(worded.listFor('parts/board.3dm'), file('parts', 'board.3dm'));
  assert.equal(worded.isNew(file('parts', 'board.3dm')), true);
  assert.equal(worded.partFor('board.3dm'), file('parts', 'board.3dm'));
  assert.equal(worded.listFor('parts/slideSwitch.3dm'), null);
  assert.equal(worded.listFor('../elsewhere/board.3dm'), null);
  assert.equal(worded.listFor('parts/board.md'), null);
  assert.equal(named.listFor('parts/board.3dm'), null);

  // A master the assembly does not link: its new part is compared with the master it was drawn from.
  const loose = { ...run, read: { ...run.read, found: { ...run.read.found, links: links.slice(1) } } };
  const drawn = planEntry(entry('named', [], ['parts/clip.3dm']), [], loose);
  assert.equal(drawn.masterOutside, true);
  assert.equal(drawn.compareWith(file('parts', 'clip.3dm')), file('parts', 'mount.3dm'));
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
  // The checker is wherever this machine built it, or not built at all.
  const checker = /\nChecker: {2}([^\n]*)\n/.exec(result.out)?.[1];
  assert.match(checker, /(ListCheck\.dll, reads every list before Rhino builds it|^not ready: .* A real run stops before anything is started\. Build it with: .*)$/);
  const head = result.out.slice(0, result.out.indexOf('\nAsked:')).replace(checker, '<checker>');
  assert.equal(
    head,
    [
      'Dry run: Rhino is not started, no AI tool is asked and nothing is written.',
      '',
      `Report:   ${file('assembly-report.md')}`,
      `Folder:   ${folder}`,
      '          A run changes no part: it writes lists, its record and the resolved lines of the report.',
      `Assembly: ${file('assembly.3dm')}`,
      `Output:   ${folder} (the folder the command is run in: the report has no output line)`,
      '          Each list is named after its part, with -1, -2 and so on when the name is taken.',
      'Goal:     none written',
      'Printed:  not written: the AI decides which parts are bought, and a part a list changes counts as printed in PLA',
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
      '  lists:    housing.md (for parts/housing.3dm)',
      '            A list is written only when it passes every check; the assembly list only when parts move, are added or swapped.',
      '',
      'AI tool:  claude (from the command line)',
      'Model:    claude-opus-5-5 (from the command line)',
      "Effort:   the AI tool's own default",
      'Timeout:  none, no limit (the default of a resolve run), for each AI call and each wait on Rhino',
      'Repair:   3 rounds (the default of a resolve run): lists that fail a check go back to the AI that often; an answer that gave up, once, for another way',
      'Process:  none (the default of a resolve run)',
      'Fit text: yes, prompts/fit.md is sent with every entry',
      'Materials: no',
      'Checker:  <checker>',
      'Checks:   each list is built in Rhino, compared with the part it replaces, and placed among the other parts;',
      '          in a real run Rhino also builds the list each part starts from, which a dry run cannot',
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
  assert.match(result.out, /\n<\/resolve_guide>\n\n<syntax_reference>\n[\s\S]*\n<\/syntax_reference>\n\n<example_list file="[^"]+\.md">\n[\s\S]*\n<\/example_list>\n\n<fit_guide>\n# Fits and fasteners\n[\s\S]*\n## Threads\n/);
  assert.doesNotMatch(result.out, /<procedures>|<placing_guide>/);
  assert.match(
    result.out,
    /\n<starting_lists>\nThe lists you start from\n\n\(Rhino fills this in during a real run\)\n<\/starting_lists>\n\n<coverage>\nWhat each starting list builds of its part\n\n\(Rhino fills this in during a real run\)\n<\/coverage>\n\n<assembly>\nThe assembly\n\n\(Rhino fills this in during a real run\)\n<\/assembly>\n\n<parts>\nThe parts of this entry\n\n\(Rhino fills this in during a real run\)\n<\/parts>\n\n<views>\nViews\n\n\(Rhino fills this in during a real run\)\n<\/views>\n/,
  );
  assert.match(result.out, /\nEntry 2 of 2, in the section "Housing"\.\nMaster: parts\/housing\.3dm\n[\s\S]*\nLists you may write: parts\/housing\.3dm\.\n/);
  assert.ok(result.out.endsWith(`<cannot>why</cannot>. Nothing outside the tags is read.\n${'-'.repeat(72)}\n`));
});

test('a dry run on a report with problems lists them, shows what it can, and ends with 2', async (t) => {
  const folder = job(t, ['- master: parts/gone.3dm', '  - affected parts:', '    - lid.3dm', '    - add: a cable clip', '- master: parts/mount.3dm', '  - affected parts:', '    - unknown']);
  const result = await resolve(t, { folder, argv: ['--dry-run', '--timeout', '900', '--repair-rounds', '1'] });

  assert.equal(result.code, 2);
  assert.equal(result.calls.length, 0);
  assert.match(result.out, /\nEntry 1 \(line 5\): to do\n {2}master: {3}parts\/gone\.3dm \(not found\)\n {2}affected: lid\.3dm \(not found\)\n {12}a new part: a cable clip\n\n/);
  assert.match(
    result.out,
    /\nEntry 2 \(line 9\): to do\n {2}master: {3}parts\/mount\.3dm\n {2}affected: not known: the AI looks through every part of the assembly\n {2}lists: {4}mount\.md \(for parts\/mount\.3dm\)\n {12}assembly\.md \(for assembly\.3dm\)\n {12}and a list for any other part of the assembly the change reaches\n/,
  );
  assert.match(result.out, new RegExp(`\\n2 problems stop a real run before anything is started, with exit code 2:\\n {2}line 5: parts/gone\\.3dm was not found\\. It was looked for in ${folder.replace(/[\\.]/g, '\\$&')}\\.\\n {2}line 7: lid\\.3dm was not found\\. `));
  assert.match(result.out, /\nTimeout: {2}900 seconds \(from the command line\), for each AI call and each wait on Rhino\nRepair: {3}1 round \(from the command line\): /);
  // The prompt that is shown is the one of the first entry whose master was found.
  assert.match(result.out, /\nThe prompt of entry 2, the first one left to do /);
});

test('a dry run shows the output folder, the goal, the printed parts and the lists, and a list that is not there is a note', async (t) => {
  const folder = job(t, [
    '- output: lists',
    '- goal: Every printed part fits the parts it touches.',
    '  - bought parts keep their true size',
    '- printed parts:',
    '  - parts/mount.3dm: pla',
    '  - parts/housing.3dm: TPU',
    '',
    '- master: parts/mount.3dm',
    '  - list: lists/mount.md',
    '  - issue: the wall is longer',
    '  - affected parts:',
    '    - housing.3dm',
    '      - list: lists/housing.md',
    '    - add: a cable clip',
  ]);
  writeSample(folder, 'lists/mount.md', '# Mount\n');
  const before = listing(folder);
  const result = await resolve(t, { folder, argv: ['--dry-run'] });

  assert.equal(result.code, 0, result.err);
  assert.equal(result.calls.length, 0);
  assert.deepEqual(listing(folder), before);

  const file = (...names) => path.join(folder, ...names);
  const head = result.out.slice(result.out.indexOf('\nAssembly:') + 1, result.out.indexOf('\n  lists:'));
  assert.equal(
    head,
    [
      `Assembly: ${file('assembly.3dm')}`,
      `Output:   ${file('lists')} (from the report, line 5)`,
      '          Each list is named after its part, with -1, -2 and so on when the name is taken.',
      'Goal:     Every printed part fits the parts it touches.',
      '          - bought parts keep their true size',
      'Printed:  parts/mount.3dm: pla',
      '          parts/housing.3dm: tpu',
      '          Every other part is bought and keeps its true size.',
      '',
      'Entry 1 (line 12): to do',
      '  master:   parts/mount.3dm',
      '  list:     lists/mount.md',
      '  issue:    the wall is longer',
      "  affected: housing.3dm, found in the master's folder as parts/housing.3dm, list lists/housing.md (not found: a real run stops on it)",
      '            a new part: a cable clip',
    ].join('\n'),
  );
  assert.ok(
    result.err.includes(`Note: line 17: the list lists/housing.md was not found (${file('lists', 'housing.md')}). A real run stops on it.\n`),
    result.err,
  );
  assert.match(
    result.out,
    // lists/mount.md is the report's own list, so the one a run writes takes the next name.
    /\n {2}lists: {4}mount-1\.md \(for parts\/mount\.3dm\)\n {12}housing\.md \(for parts\/housing\.3dm\)\n {12}assembly\.md \(for assembly\.3dm\)\n {12}and a list for the new part \(a cable clip\), named after the \.3dm file the AI gives it\n/,
  );
});

test('a dry run says when printed parts is none', async (t) => {
  const folder = job(t, ['- printed parts: none', ...MOUNT]);
  const result = await resolve(t, { folder, argv: ['--dry-run'] });
  assert.equal(result.code, 0, result.err);
  assert.match(result.out, /\nGoal: {5}none written\nPrinted: {2}none: every part is bought and keeps its true size\n\n/);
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

// ---- status: reset, open and resolved ---------------------------------------------------------------

const EARLIER = '2026-01-10-080000';
// The entry of MOUNT as an earlier run left it: resolved, with the line this tool writes.
const MOUNT_RESOLVED = [...MOUNT, `  - resolved: 2026-01-10 08:00, resolved/${EARLIER}/resolution.md, lists: mount.md`];

// The record of an earlier run that wrote mount.md into the folder of the report.
function earlierRun(folder) {
  const file = path.join(folder, 'resolved', EARLIER, 'resolution.md');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(
    file,
    [
      '# Resolution', '', '- report: assembly-report.md', '- started: 2026-01-10 08:00', '- lists go to: the folder of the report', '',
      '## Entry 1: parts/mount.3dm', '', '- issue: the wall is longer', '- outcome: done', '- lists:',
      '  - mount.md (written), 12 lines, for parts/mount.3dm; a copy is entry-1.mount.md', '',
    ].join('\n'),
  );
  fs.writeFileSync(path.join(folder, 'mount.md'), 'the list of the earlier run\n');
}

test('status: reset moves what earlier runs wrote into .archive, takes the resolved lines out, runs every entry, and ends with status: resolved', withChecker, async (t) => {
  const folder = job(t, [...MOUNT_RESOLVED, ...HOUSING], ['- status: reset']);
  earlierRun(folder);
  const before = fs.readFileSync(path.join(folder, 'assembly-report.md'), 'utf8');
  const result = await resolve(t, { folder, answers: [GOOD, HOUSING_GOOD] });
  assert.equal(result.code, 0, result.err);

  // The earlier record and its list are in .archive; the list of this run takes the name again.
  assert.equal(fs.existsSync(path.join(folder, '.archive', 'resolved', EARLIER, 'resolution.md')), true);
  assert.equal(fs.readFileSync(path.join(folder, '.archive', 'mount.md'), 'utf8'), 'the list of the earlier run\n');
  assert.equal(fs.readFileSync(path.join(folder, 'mount.md'), 'utf8'), LIST('mount'));
  assert.deepEqual(fs.readdirSync(path.join(folder, 'resolved')), [STAMP]);
  assert.ok(result.err.includes(`status: reset: what earlier runs wrote moved into ${path.join(folder, '.archive')}. The report now says status: open.\n  resolved/${EARLIER} -> .archive/resolved/${EARLIER}\n  mount.md -> .archive/mount.md\n`), result.err);
  assert.ok(result.err.includes('The report now says status: resolved.\n'), result.err);

  // Both entries ran; each has the marker of this run, and the status line says resolved.
  const report = result.report();
  assert.equal(result.calls.length, 2);
  assert.doesNotMatch(report, new RegExp(EARLIER));
  assert.equal((report.match(new RegExp(`resolved/${STAMP}/resolution\\.md`, 'g')) ?? []).length, 2);
  assert.match(report, /\n- status: resolved\n/);

  // The record keeps the report as it was read, and says what moved.
  assert.equal(fs.readFileSync(path.join(result.record, 'assembly-report.md'), 'utf8'), before);
  assert.match(result.resolution(), new RegExp(`\\n- reset: moved into \\.archive what earlier runs wrote\\n {2}- resolved/${EARLIER} -> \\.archive/resolved/${EARLIER}\\n {2}- mount\\.md -> \\.archive/mount\\.md\\n`));
});

test('a dry run with status: reset says what would move, moves nothing, and shows the entries as the reset leaves them', async (t) => {
  const folder = job(t, [...MOUNT_RESOLVED, ...HOUSING], ['- status: reset']);
  earlierRun(folder);
  const before = listing(folder);
  const text = fs.readFileSync(path.join(folder, 'assembly-report.md'), 'utf8');
  const result = await resolve(t, { folder, argv: ['--dry-run'] });
  assert.equal(result.code, 0, result.err);
  assert.deepEqual(listing(folder), before);
  assert.equal(fs.readFileSync(path.join(folder, 'assembly-report.md'), 'utf8'), text);
  assert.match(
    result.out,
    new RegExp(
      '\\nStatus: {3}reset \\(from the report, line 4\\): a real run first moves what earlier runs wrote into \\.archive and starts over; the line becomes "status: open"\\n' +
        ` {10}It moves into \\.archive:\\n {12}resolved/${EARLIER} -> \\.archive/resolved/${EARLIER}\\n {12}mount\\.md -> \\.archive/mount\\.md\\n` +
        ' {10}The entries below are as the reset leaves them, without the resolved lines this tool wrote\\.\\n',
    ),
  );
  // The entry an earlier run resolved is to do again, and the list it gets is mount.md: the old one moves.
  assert.match(result.out, /\nEntry 1 \(line 6\): to do\n {2}master: {3}parts\/mount\.3dm\n/);
  assert.match(result.out, /\n {2}lists: {4}mount\.md \(for parts\/mount\.3dm\)\n/);
});

test('a lock file in what a reset would move stops the run before anything moves', async (t) => {
  const folder = job(t, MOUNT_RESOLVED, ['- status: reset']);
  earlierRun(folder);
  fs.writeFileSync(path.join(folder, 'resolved', EARLIER, 'preview.3dm.rhl'), '');
  const before = listing(folder);
  const result = await resolve(t, { folder });
  assert.equal(result.code, 2);
  assert.match(result.err, /The reset cannot start: Rhino has a file open that it would move \(a lock file is beside it\):\n.*preview\.3dm\.rhl\nClose them in Rhino first\. Nothing was moved\./);
  assert.deepEqual(listing(folder), before);
  assert.deepEqual(result.kinds(), []);

  // A dry run tells it as a problem.
  const dry = await resolve(t, { folder, argv: ['--dry-run'] });
  assert.equal(dry.code, 2);
  assert.match(dry.out, /\n {2}status: reset cannot start while Rhino has a file open that it would move: .*preview\.3dm\.rhl is there\.\n/);
});

test('status: resolved starts nothing, and a dry run says so', async (t) => {
  const folder = job(t, MOUNT, ['- status: resolved']);
  const result = await resolve(t, { folder });
  assert.equal(result.code, 0, result.err);
  assert.deepEqual(result.kinds(), []);
  assert.equal(result.calls.length, 0);
  assert.match(result.err, /The report says status: resolved \(line 4 of .*\)\. Nothing was started\. Write "- status: reset" there to start over, or "- status: open" to do what is left\.\n/);

  const dry = await resolve(t, { folder, argv: ['--dry-run'] });
  assert.equal(dry.code, 0, dry.err);
  assert.match(dry.out, /\nThe report says status: resolved: a real run starts nothing\.\n$/);
});

test('status: open becomes resolved only when every entry is done; a report without a status line gets none', withChecker, async (t) => {
  const failing = await resolve(t, { entries: [...MOUNT, ...HOUSING], settings: ['- status: open'], answers: [GOOD, CANNOT] });
  assert.equal(failing.code, 1);
  assert.match(failing.report(), /\n- status: open\n/);

  const allDone = await resolve(t, { entries: MOUNT, settings: ['- status: open'] });
  assert.equal(allDone.code, 0, allDone.err);
  assert.match(allDone.report(), /\n- status: resolved\n/);

  const none = await resolve(t, { entries: MOUNT });
  assert.equal(none.code, 0, none.err);
  assert.doesNotMatch(none.report(), /status:/);

  // Every entry resolved already: the line is set without a run.
  const folder = job(t, MOUNT_RESOLVED, ['- status: open']);
  earlierRun(folder);
  const already = await resolve(t, { folder });
  assert.equal(already.code, 0, already.err);
  assert.deepEqual(already.kinds(), []);
  assert.match(already.report(), /\n- status: resolved\n/);
});

// ---- the size loop of do: 3d-printing ------------------------------------------------------------

// A report that sizes the mount (TPU) and, nested in it, the housing (PLA); the switch is bought.
const SIZING = [
  '- do: 3d-printing',
  '- printed parts:',
  '  - parts/mount.3dm: tpu',
  '    - NOTE: ignore the wires of the switch',
  '    - Fits:',
  '      - parts/housing.3dm: pla',
  '        - Post Process: thread holes for 3d print',
];

// What Rhino's order request measures of the folder of `job`: the mount around the housing,
// the two touching, and the bought switch overlapping the housing.
function orderOf(t, folder, shares = [['mount', 'housing', 0.7], ['housing', 'mount', 0.2]]) {
  const real = (name) => fs.realpathSync(path.join(folder, 'parts', `${name}.3dm`));
  const file = path.join(tempDir(t), 'order.json');
  fs.writeFileSync(
    file,
    JSON.stringify({
      parts: ['mount', 'housing', 'slideSwitch'].map((name, index) => ({ label: `${name}.3dm`, file: real(name), objects: 1, box: [[0, 0, 0], [3 - index, 3 - index, 3 - index]] })),
      surround: shares.map(([outer, inner, share]) => ({ outer: real(outer), inner: real(inner), share })),
      pairs: [
        { a: real('mount'), b: real('housing'), gap: 0, overlap: false },
        { a: real('housing'), b: real('slideSwitch'), gap: -0.01, overlap: true },
      ],
    }),
  );
  return file;
}

test('do: 3d-printing: Rhino measures the order once, each part is one step from the outside in, and a leave-out must quote its note', withChecker, async (t) => {
  const folder = job(t, [], SIZING);
  const leave = (quote) => ['<leave_out>', `- parts/slideSwitch.3dm: Wires - "${quote}"`, '</leave_out>'];
  const result = await resolve(t, {
    folder,
    env: { _LIST_MODELING_FAKE_RHINO_ORDER: orderOf(t, folder) },
    answers: [
      answer({ part: 'parts/mount.3dm', said: ['The mount grips the housing by 0.1 mm a side; the mount carries the fit.'], list: LIST('mount') }),
      answer({ part: 'parts/housing.3dm', said: ['Made room for the switch.'], list: LIST('housing'), more: leave('ignore the screws') }),
      answer({ part: 'parts/housing.3dm', said: ['Made room for the switch; its wires are left out.'], list: LIST('housing'), more: leave('Ignore the WIRES of the switch') }),
    ],
  });
  assert.equal(result.code, 0, result.err);
  const part = (name) => path.join(folder, 'parts', `${name}.3dm`);

  // One order request, before the first step.
  const requests = result.rhino().requests.map((one) => one.request);
  assert.equal(requests.filter((request) => request.kind === 'order').length, 1);
  assert.deepEqual(requests.find((request) => request.kind === 'order').measure, [part('mount'), part('housing')]);
  assert.ok(result.err.includes('The order, from the outside in: 1. parts/mount.3dm (tpu), 2. parts/housing.3dm (pla)'), result.err);

  // The prompts: the size guide, the skill's files, the step, and what the step before did.
  assert.equal(result.calls.length, 3);
  const [first, second, repair] = result.calls.map((call) => call.stdin);
  assert.match(first, /\n<size_guide>\n# Size a printed part so the parts fit once printed\n/);
  assert.match(first, /\n<skill_files>\nThe files of the 3d-printing skill\n[\s\S]*3d-printing\.SKILL\.md \(SKILL\.md\)[\s\S]*3d-printing\.references\.fits-by-material\.md \(references\/fits-by-material\.md\)\n/);
  assert.match(first, /\n<step>\nThe step to do\n\nStep 1 of 2 of the size loop\.\nPart to size: parts\/mount\.3dm \(tpu\)\nPrinted parts it touches, which you may change too: parts\/housing\.3dm\.\n/);
  assert.doesNotMatch(first, /\n<entry>\n/);
  assert.match(second, /\nStep 2 of 2 of the size loop\.\nPart to size: parts\/housing\.3dm \(pla\)\n/);
  assert.match(second, /\nWhat the steps before this one did:\n- Step 1, parts\/mount\.3dm: The mount grips the housing by 0\.1 mm a side; the mount carries the fit\. \(lists of mount\.md\)\n/);
  assert.match(second, /\n- NOTE: ignore the wires of the switch \(from parts\/mount\.3dm\)\n/);
  assert.match(second, /\nPost process of this part, to do in its list:\n- thread holes for 3d print\n/);
  assert.match(repair, /A leave-out must quote the note that allows it, word for word\./);

  // The step's place checks measure only its pairs, with the wires left out of the switch.
  const places = requests.filter((request) => request.kind === 'place' && (request.leaveOut ?? []).length > 0);
  assert.equal(places.length, 2);
  for (const place of places) {
    assert.deepEqual(place.leaveOut, [{ part: part('slideSwitch'), objects: ['Wires'] }]);
    assert.deepEqual(new Set(place.pairs.map((pair) => pair.map((one) => path.basename(one)).join(' '))), new Set(['housing.3dm mount.3dm', 'housing.3dm slideSwitch.3dm']));
  }

  // The lists, and the record with its order, its steps and their times. No step adds a resolved line to the report.
  assert.equal(fs.readFileSync(path.join(folder, 'mount.md'), 'utf8'), LIST('mount'));
  assert.equal(fs.readFileSync(path.join(folder, 'housing.md'), 'utf8'), LIST('housing'));
  const record = result.resolution();
  assert.match(record, /\n- size order: 1\. parts\/mount\.3dm \(tpu\), 2\. parts\/housing\.3dm \(pla\)\n- surround shares \(outer around inner\):\n {2}- parts\/mount\.3dm around parts\/housing\.3dm: 0\.7\n {2}- parts\/housing\.3dm around parts\/mount\.3dm: 0\.2\n- time: Rhino worked \d+ seconds?, claude \d+ seconds?\n/);
  assert.match(record, /\n## Step 1: size parts\/mount\.3dm \(tpu\)\n\n- issue: size for printing\n- outcome: done\n/);
  assert.match(record, /\n## Step 2: size parts\/housing\.3dm \(pla\)\n\n- issue: size for printing\n- outcome: done\n- tries: 2\n/);
  // Each step lists its Rhino requests with their seconds, for the timing of a size loop.
  assert.match(
    record,
    /\n- time: Rhino \d+ seconds?, claude \d+ seconds?\n- rhino requests:\n {2}- measure the models and build their lists: \d+ seconds?\n {2}- build the lists: \d+ seconds?\n {2}- compare the built parts with the parts: \d+ seconds?\n {2}- place the parts as they are: \d+ seconds?\n {2}- place the built parts: \d+ seconds?\n- inside it:\n/,
  );
  assert.match(record, /\n- time: Rhino \d+ seconds?, claude \d+ seconds?\n- rhino requests:\n(?: {2}- [^\n]+: \d+ seconds?\n)+- around it:\n {2}- parts\/mount\.3dm \(tpu\)\n- touching it:\n {2}- parts\/mount\.3dm \(touching\)\n {2}- parts\/slideSwitch\.3dm \(overlapping\)\n- objects left out of the checks:\n {2}- parts\/slideSwitch\.3dm: Wires, as "Ignore the WIRES of the switch" allows\n/);
  assert.match(record, /\n### Step 2, try 1: what went wrong\n/);
  assert.doesNotMatch(result.report(), /resolved:/);
  assert.ok(result.err.includes('Done: 2 of 2 entries and steps;'), result.err);
  assert.match(result.err, /\nRhino worked \d+ seconds? on this step, claude \d+ seconds?\.\n/);

  // The record reads back with its steps, so a later run finds their last tries.
  const back = parseResolution(record);
  assert.deepEqual(back.entries.map((one) => [one.kind, one.number, one.master, one.issues[0], one.outcome, one.failures.length]), [
    ['step', 1, 'parts/mount.3dm', 'size for printing', 'done', 0],
    ['step', 2, 'parts/housing.3dm', 'size for printing', 'done', 1],
  ]);
});

const MOUNT_SIZED = answer({ part: 'parts/mount.3dm', said: ['Sized the mount.'], list: LIST('mount') });
const HOUSING_SIZED = answer({ part: 'parts/housing.3dm', said: ['Sized the housing.'], list: LIST('housing') });

test('a measured order that contradicts the report is a note in the terminal and the record, and the order of the report is kept', withChecker, async (t) => {
  const folder = job(t, [], SIZING);
  const result = await resolve(t, {
    folder,
    env: { _LIST_MODELING_FAKE_RHINO_ORDER: orderOf(t, folder, [['housing', 'mount', 0.7], ['mount', 'housing', 0.2]]) },
    answers: [MOUNT_SIZED, HOUSING_SIZED],
  });
  assert.equal(result.code, 0, result.err);
  const note =
    'the report nests parts/housing.3dm under parts/mount.3dm with Fits, but Rhino measures parts/housing.3dm around parts/mount.3dm (0.7 against 0.2); the order of the report is kept.';
  assert.ok(result.err.includes(`Note: ${note}\n`), result.err);
  assert.ok(result.err.includes('The order, from the outside in: 1. parts/mount.3dm (tpu), 2. parts/housing.3dm (pla)'), result.err);
  assert.ok(result.resolution().includes(`\n- size order: 1. parts/mount.3dm (tpu), 2. parts/housing.3dm (pla)\n  - ${note}\n`));
});

test('a step may change an outer part an earlier step sized: its list takes the place of the earlier one, and the checks place it as built', withChecker, async (t) => {
  const folder = job(t, [], SIZING);
  const both = answer({
    part: 'parts/housing.3dm',
    said: ['Sized the housing; the mount, not the housing, carries the fit, so the mount grew too.'],
    list: LIST('housing'),
    more: ['<list part="parts/mount.3dm">', LIST('mount', 1.05).trimEnd(), '</list>'],
  });
  const result = await resolve(t, { folder, env: { _LIST_MODELING_FAKE_RHINO_ORDER: orderOf(t, folder) }, answers: [MOUNT_SIZED, both] });
  assert.equal(result.code, 0, result.err);
  // One list for each part in a run: the mount's list of step 2 replaces that of step 1.
  assert.equal(fs.readFileSync(path.join(folder, 'mount.md'), 'utf8'), LIST('mount', 1.05));
  assert.equal(fs.readFileSync(path.join(folder, 'housing.md'), 'utf8'), LIST('housing'));
  const record = result.resolution();
  assert.match(record, /\n## Step 1: size parts\/mount\.3dm \(tpu\)[\s\S]*\n- lists:\n {2}- mount\.md \(written\)/);
  assert.match(record, /\n## Step 2: size parts\/housing\.3dm \(pla\)[\s\S]*\n- lists:\n {2}- housing\.md \(written\)[^\n]*\n {2}- mount\.md \(written\)/);
  // Step 2 places the mount as its own answer builds it, and measures it with its neighbors.
  const places = result.rhino().requests.map((one) => one.request).filter((request) => request.kind === 'place' && !request.baseline);
  const last = places.at(-1);
  assert.ok(Object.keys(last.swap).some((key) => path.basename(key) === 'mount.3dm' && last.swap[key].includes(`${path.sep}step-2${path.sep}`)), JSON.stringify(last.swap));
  assert.ok(last.pairs.some((pair) => pair.some((one) => path.basename(one) === 'mount.3dm')), JSON.stringify(last.pairs));
});

test('entries and steps in one report: the entries run first, and a step starts from the list an entry wrote', withChecker, async (t) => {
  const folder = job(t, MOUNT, ['- do: 3d-printing', '- printed parts:', '  - parts/mount.3dm: petg']);
  const result = await resolve(t, { folder, env: { _LIST_MODELING_FAKE_RHINO_ORDER: orderOf(t, folder) }, answers: [GOOD, MOUNT_SIZED] });
  assert.equal(result.code, 0, result.err);
  assert.ok(result.err.indexOf('Entry 1 of 1: parts/mount.3dm') < result.err.indexOf('Step 1 of 1: parts/mount.3dm'), result.err);
  assert.match(result.resolution(), /\n## Step 1: size parts\/mount\.3dm \(petg\)[\s\S]*\n- starting lists:\n {2}- parts\/mount\.3dm: the list mount\.md, which an earlier entry of this run wrote\n/);
  // The entry is marked in the report; the step is not.
  assert.equal((result.report().match(/resolved:/g) ?? []).length, 1);
  assert.ok(result.err.includes('Done: 2 of 2 entries and steps;'), result.err);
});

test('Ctrl+C during a step stops it, the steps after it are not reached, and the record is written', withChecker, async (t) => {
  const folder = job(t, [], SIZING);
  const signals = new EventEmitter();
  const rhinoRecord = path.join(tempDir(t), 'rhino-step.json');
  const running = resolve(t, {
    folder,
    words: 'ordered,survey,no-reply',
    env: { _LIST_MODELING_FAKE_RHINO_ORDER: orderOf(t, folder), _LIST_MODELING_FAKE_RHINO_RECORD: rhinoRecord },
    answers: [MOUNT_SIZED],
    overrides: { signals },
  });
  assert.ok(await until(entrySent(rhinoRecord), 10000), 'the step was never sent to Rhino');
  signals.emit('SIGINT');
  const result = await running;

  assert.equal(result.code, 1);
  assert.match(result.err, /\nStopping the run\. Ctrl\+C again ends the command at once\.\n/);
  const record = result.resolution();
  assert.match(record, /\n- the run stopped early: The run was stopped while Rhino was asked to build the lists /);
  assert.match(record, /\n## Step 1: size parts\/mount\.3dm \(tpu\)\n\n- issue: size for printing\n- outcome: not done /);
  assert.match(record, /\n## Step 2: size parts\/housing\.3dm \(pla\)\n\n- issue: size for printing\n- outcome: not reached\n/);
  assert.equal(SIGNALS.every((name) => signals.listenerCount(name) === 0), true);
});

test('a step that could not be done waits, and a retry line under it in the record runs it again with the notes', withChecker, async (t) => {
  const folder = job(t, [], SIZING);
  const order = orderOf(t, folder);
  const first = await resolve(t, { folder, env: { _LIST_MODELING_FAKE_RHINO_ORDER: order }, answers: [MOUNT_SIZED, CANNOT, CANNOT] });
  assert.equal(first.code, 1);
  assert.match(first.resolution(), /\n## Step 2: size parts\/housing\.3dm \(pla\)\n\n- issue: size for printing\n- outcome: could not be done /);

  // Without notes, a second run leaves the step waiting.
  const later = (day) => () => new Date(2026, 0, day, 9, 30, 0);
  const waiting = await resolve(t, { folder, env: { _LIST_MODELING_FAKE_RHINO_ORDER: order }, answers: [MOUNT_SIZED], overrides: { now: later(16) } });
  assert.equal(waiting.code, 0, waiting.err);
  assert.ok(waiting.err.includes(`Step 2 waits: it could not be done in resolved/${STAMP}/resolution.md.`), waiting.err);
  assert.equal(waiting.calls.length, 1);

  // A person asks for a retry under the step, with what to do differently.
  const recordFile = path.join(first.record, 'resolution.md');
  fs.writeFileSync(
    recordFile,
    fs.readFileSync(recordFile, 'utf8').replace(/(\n## Step 2: size parts\/housing\.3dm \(pla\)\n\n- issue: size for printing\n- outcome: could not be done[^\n]*\n)/, '$1- retry: true\n- make the walls 1.2 mm thinner where the switch sits\n'),
  );
  const retried = await resolve(t, { folder, env: { _LIST_MODELING_FAKE_RHINO_ORDER: order }, answers: [MOUNT_SIZED, HOUSING_SIZED], overrides: { now: later(17) } });
  assert.equal(retried.code, 0, retried.err);
  assert.ok(retried.err.includes(`Step 2 is tried again: resolved/${STAMP}/resolution.md asks for it.`), retried.err);
  assert.match(retried.calls[1].stdin, /- make the walls 1\.2 mm thinner where the switch sits/);
  assert.match(retried.calls[1].stdin, /\nStep 2 of 2 of the size loop\.\n/);
});

test('script: true writes a script that rebuilds each part from its list, the parts in the order of the size loop, and the record names it', withChecker, async (t) => {
  const folder = job(t, [], [...SIZING, '- script: true']);
  const result = await resolve(t, { folder, env: { _LIST_MODELING_FAKE_RHINO_ORDER: orderOf(t, folder) }, answers: [MOUNT_SIZED, HOUSING_SIZED] });
  assert.equal(result.code, 0, result.err);
  const windows = process.platform === 'win32';
  const name = windows ? 'assemblyReport.bat' : 'assemblyReport.sh';
  const script = fs.readFileSync(path.join(folder, name), 'utf8');
  assert.match(script, /written by listModeling --resolve on 2026-01-15 09:30 from assembly-report\.md/);
  const runs = script.split(/\r?\n/).filter((line) => line.includes('--run'));
  const sep = windows ? '\\' : '/';
  assert.deepEqual(
    runs.map((line) => /--run "([^"]+)" --into "([^"]+)"( --close)?/.exec(line).slice(1)),
    [
      ['mount.md', `parts${sep}mount.3dm`, ' --close'],
      ['housing.md', `parts${sep}housing.3dm`, undefined],
    ],
  );
  // Node starts the tool when listModeling is not on PATH.
  assert.match(runs[0], /node "[^"]*listModeling\.mjs" --run/);
  assert.match(result.resolution(), new RegExp(`\\n- script: ${name.replace('.', '\\.')}\\n`));
  assert.ok(result.err.includes(`The script ${path.join(folder, name)} rebuilds the 2 parts from their lists, each after a copy into .backup beside it. Run it with: `), result.err);

  // A run that writes no list writes no script.
  const none = job(t, [], [...SIZING, '- script: true']);
  const failed = await resolve(t, { folder: none, env: { _LIST_MODELING_FAKE_RHINO_ORDER: orderOf(t, none) }, answers: [CANNOT, CANNOT, CANNOT, CANNOT] });
  assert.equal(failed.code, 1);
  assert.equal(fs.existsSync(path.join(none, name)), false);
  assert.ok(failed.err.includes('Note: the report asks for a script, and no list was written, so no script was written.'), failed.err);
});

// ---- frozen copies written fresh -----------------------------------------------------------------

// The number the stand-in for Rhino gives an object of a part, as fake-rhino-resolve.mjs does.
function objectCrc(part, object) {
  let crc = 7;
  for (const char of `${fs.readFileSync(part, 'latin1')}|${object.name}|${object.layer.toLowerCase()}`) crc = (crc * 31 + char.charCodeAt(0)) % 2147483647;
  return crc || 1;
}

const STRAIN = { name: 'Strain Relief', layer: 'Parts' };
const keepsAs = (file) => `${LIST('mount').trimEnd()}\n\n## Strain Relief\n\n- Import: mount-kept/${file}\n- position: 1.4, 0.4\n- z-position: 0.488\n`;

test('a frozen copy that is there and still the same as its object is used as it is', withChecker, async (t) => {
  const folder = job(t);
  const kept = path.join(folder, 'parts', 'mount-kept', 'strain-relief.3dm');
  fs.mkdirSync(path.dirname(kept), { recursive: true });
  fs.writeFileSync(kept, `a frozen copy, crc ${objectCrc(path.join(folder, 'parts', 'mount.3dm'), STRAIN)}\n`);
  const before = fs.readFileSync(kept, 'utf8');

  const result = await resolve(t, { folder, words: 'survey-not-built', answers: [answer({ list: keepsAs('strain-relief.3dm') })] });
  assert.equal(result.code, 0, result.err);
  assert.match(result.calls[0].stdin, /an Import of mount-kept\/strain-relief\.3dm /);
  const requests = result.rhino().requests.map((one) => one.request);
  assert.deepEqual(requests.find((request) => request.kind === 'kept'), { kind: 'kept', part: path.join(folder, 'parts', 'mount.3dm'), objects: [STRAIN], files: [kept] });
  assert.equal(requests.some((request) => request.kind === 'freeze'), false);
  assert.equal(fs.readFileSync(kept, 'utf8'), before);
  assert.match(result.resolution(), /\n- frozen copies:\n {2}- mount-kept\/strain-relief\.3dm: "Parts" "Strain Relief" of parts\/mount\.3dm, there already and the same as the part's, used as it is\n/);
});

test('a frozen copy that is no longer the same keeps its name, and the copy of the part as it is now takes the next free -2 name', withChecker, async (t) => {
  const folder = job(t);
  const old = path.join(folder, 'parts', 'mount-kept', 'strain-relief.3dm');
  fs.mkdirSync(path.dirname(old), { recursive: true });
  fs.writeFileSync(old, 'a frozen copy, crc 1\n');

  const result = await resolve(t, { folder, words: 'survey-not-built', answers: [answer({ list: keepsAs('strain-relief-2.3dm') })] });
  assert.equal(result.code, 0, result.err);
  assert.match(result.calls[0].stdin, /an Import of mount-kept\/strain-relief-2\.3dm /);
  const fresh = path.join(folder, 'parts', 'mount-kept', 'strain-relief-2.3dm');
  const requests = result.rhino().requests.map((one) => one.request);
  assert.deepEqual(requests.find((request) => request.kind === 'freeze'), { kind: 'freeze', part: path.join(folder, 'parts', 'mount.3dm'), object: STRAIN, out: fresh });
  assert.equal(fs.readFileSync(old, 'utf8'), 'a frozen copy, crc 1\n');
  assert.equal(fs.existsSync(fresh), true);
  assert.match(result.resolution(), /\n {2}- mount-kept\/strain-relief-2\.3dm: "Parts" "Strain Relief" of parts\/mount\.3dm, alone, where it is\n/);
});

test('with a path line, a part outside the folder of path is offered no frozen copy', withChecker, async (t) => {
  const work = tempDir(t);
  const folder = job(t);
  fs.renameSync(path.join(folder, 'parts'), path.join(work, 'parts'));
  const file = path.join(folder, 'assembly-report.md');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('- master: parts/mount.3dm', `- master: ${path.join(work, 'parts', 'mount.3dm')}`).replace('    - housing.3dm', `    - ${path.join(work, 'parts', 'housing.3dm')}`).replace('- assembly: assembly.3dm', '- path: .\n- assembly: assembly.3dm'));
  const result = await resolve(t, { folder, words: 'survey-not-built' });
  assert.equal(result.code, 0, result.err);
  assert.doesNotMatch(result.calls[0].stdin, /its frozen copy, if you cannot rebuild/);
});

// ---- create-materials ------------------------------------------------------------------------------

// A list of one box that declares a render material and gives it to its layer.
const SHINY = (name) =>
  `# Document\n\n- units: in\n- materials:\n  - Brushed Steel\n    - color: #b0b5b9\n    - metallic: 1\n\n# Element: Boolean\n\n## ${name}\n\n- LayerName: Parts\n- LayerMaterial: Brushed Steel\n- width: 1.03\n- height: 1\n- depth: 1\n`;
// The same list without the tree: the material is set and not declared.
const NOT_DECLARED = (name) => SHINY(name).replace(/- materials:\n(?: {2,}.*\n)+/, '');
const WANTED_LINE = 'Materials: wanted. Declare them in the # Document block and set them, as the materials guide says.';
const NONE_LINE = 'Materials: none. Do not declare or set a material.';

// What the stand-in Rhino tells of the render materials of every part.
function materialsOf(t) {
  const file = path.join(tempDir(t), 'materials.json');
  fs.writeFileSync(
    file,
    JSON.stringify({
      list: [{ name: 'Brushed Steel', type: 'Physically Based', values: { color: '#b0b5b9', metallic: 1, roughness: 0.35 } }],
      layers: [{ path: 'Parts', material: 'Brushed Steel' }],
      objects: [],
    }),
  );
  return file;
}

test('a dry run says whether render materials are made and where that was set, and tells a word it cannot read', async (t) => {
  const off = await resolve(t, { argv: ['--dry-run'] });
  assert.equal(off.code, 0, off.err);
  assert.match(off.out, /\nFit text: yes, prompts\/fit\.md is sent with every entry\nMaterials: no\n/);
  assert.ok(off.out.includes(`\n\n${NONE_LINE}\n\nAnswer with the tags of the guide`));
  assert.doesNotMatch(off.out, /<materials_guide>/);

  const report = await resolve(t, { settings: ['- create-materials: true'], argv: ['--dry-run'] });
  assert.equal(report.code, 0, report.err);
  assert.match(report.out, /\nMaterials: yes, prompts\/materials\.md is sent with every entry \(from the report\)\n/);
  assert.match(report.out, /\n<materials_guide>\n# Materials\n/);
  assert.match(report.out, /\n<example_list file="lamp-base\.md">\n/);
  assert.ok(report.out.includes(`\n\n${WANTED_LINE}\n\nAnswer with the tags of the guide`));

  // The option turns it on for the run, whatever the report says.
  const option = await resolve(t, { settings: ['- create-materials: false'], argv: ['--dry-run', '--create-materials'] });
  assert.equal(option.code, 0, option.err);
  assert.match(option.out, /\nMaterials: yes, prompts\/materials\.md is sent with every entry \(from the command line\)\n/);
  const written = await resolve(t, { settings: ['- create-materials: no'], argv: ['--dry-run'] });
  assert.match(written.out, /\nMaterials: no\n/);

  const wrong = await resolve(t, { settings: ['- create-materials: maybe'], argv: ['--dry-run'] });
  assert.equal(wrong.code, EXIT.usage);
  assert.match(wrong.out, /\n {2}line 4: "create-materials" takes true or false \(also yes or no\), not "maybe"\.\n/);
  assert.match(wrong.out, /\nMaterials: no\n/);
  assert.deepEqual([off, report, option, written, wrong].map((one) => [one.calls.length, one.kinds().length]), [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0]]);
});

test('a run stops on a create-materials line it cannot read, before anything is started', async (t) => {
  const result = await resolve(t, { settings: ['- create-materials: maybe'] });
  assert.equal(result.code, EXIT.usage);
  assert.match(result.err, /line 4: "create-materials" takes true or false \(also yes or no\), not "maybe"\./);
  assert.equal(result.calls.length, 0);
  assert.deepEqual(result.kinds(), []);
});

test('create-materials: the survey asks for the materials of each part, the prompt tells them, and a list that sets a material it does not declare goes back', withChecker, async (t) => {
  const result = await resolve(t, {
    settings: ['- create-materials: true'],
    env: { _LIST_MODELING_FAKE_RHINO_MATERIALS: materialsOf(t) },
    answers: [answer({ list: NOT_DECLARED('mount') }), answer({ said: ['Grew the mount, in its brushed steel.'], list: SHINY('mount') })],
  });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.calls.length, 2);

  // Rhino is asked for the materials in the survey that measures the parts.
  const surveys = result.rhino().requests.map((one) => one.request).filter((request) => request.kind === 'survey');
  assert.deepEqual(surveys.map((request) => request.materials), [true]);

  const [first, repair] = result.calls.map((call) => call.stdin);
  assert.match(first, /\n<materials_guide>\n# Materials\n/);
  assert.match(first, /\n<example_list file="lamp-base\.md">\n/);
  assert.ok(first.indexOf('<fit_guide>') < first.indexOf('<materials_guide>') && first.indexOf('<materials_guide>') < first.indexOf('<report '));
  assert.match(first, /\nLayers: "Parts" \(1\)\nRender materials: 1, as the model has them now\.\n- "Brushed Steel": color #b0b5b9, metallic 1, roughness 0\.35\n- the layer "Parts" has "Brushed Steel"\nObjects: 1,/);
  assert.ok(first.endsWith(`\n\n${WANTED_LINE}\n\nAnswer with the tags of the guide: <said>, one <list part="..."> for each part you change, <fits> and <hand_steps>; or <cannot>why</cannot>. Nothing outside the tags is read.\n`));
  assert.equal(first.includes(NONE_LINE), false);

  // The repair round is told both findings, the one of the whole list without a line number.
  assert.match(
    repair,
    /\nThe parser found 2 errors in the list of parts\/mount\.3dm:\n- The list declares no material\. Declare each material under 'materials' in the '# Document' block, and set it with LayerMaterial or set-material\.\n- line \d+: Material 'Brushed Steel' is set and not declared\. Declare it under 'materials' in the '# Document' block\.\n/,
  );
  assert.ok(repair.includes(WANTED_LINE));

  // The list that passed is written with its materials, and the record keeps what Rhino told.
  assert.match(fs.readFileSync(path.join(result.folder, 'mount.md'), 'utf8'), /\n- materials:\n {2}- Brushed Steel\n/);
  const kept = readJson(path.join(result.record, 'entry-1.try-1.survey.json'));
  assert.equal(kept.parts['parts/mount.3dm'].materials.list[0].name, 'Brushed Steel');
});

test('without create-materials the survey asks for no materials and a list needs none; --create-materials asks for them in a run whose report does not', withChecker, async (t) => {
  const plain = await resolve(t);
  assert.equal(plain.code, 0, plain.err);
  assert.equal(plain.calls.length, 1);
  const asked = plain.rhino().requests.map((one) => one.request).filter((request) => request.kind === 'survey');
  assert.deepEqual(asked.map((request) => 'materials' in request), [false]);
  // The syntax reference names the example among the others; the list itself is not sent.
  assert.doesNotMatch(plain.calls[0].stdin, /Render materials|<materials_guide>|<example_list file="lamp-base\.md">/);
  assert.ok(plain.calls[0].stdin.includes(`\n\n${NONE_LINE}\n\nAnswer with the tags of the guide`));

  // The same report with the option: the list without a material now fails, and the next one passes.
  const option = await resolve(t, { argv: ['--create-materials'], answers: [GOOD, answer({ list: SHINY('mount') })] });
  assert.equal(option.code, 0, option.err);
  assert.equal(option.calls.length, 2);
  assert.deepEqual(option.rhino().requests.map((one) => one.request).filter((request) => request.kind === 'survey').map((request) => request.materials), [true]);
  // No file names the materials, so each part tells that it has none.
  assert.match(option.calls[0].stdin, /\nRender materials: none\.\n/);
  assert.match(option.calls[1].stdin, /\nThe parser found an error in the list of parts\/mount\.3dm:\n- The list declares no material\. /);
});

test('create-materials in a size loop: every step gets the text on render materials beside the size guide', withChecker, async (t) => {
  const folder = job(t, [], [...SIZING, '- create-materials: yes']);
  const result = await resolve(t, {
    folder,
    env: { _LIST_MODELING_FAKE_RHINO_ORDER: orderOf(t, folder), _LIST_MODELING_FAKE_RHINO_MATERIALS: materialsOf(t) },
    answers: [
      answer({ part: 'parts/mount.3dm', said: ['The mount grips the housing by 0.1 mm a side; the mount carries the fit.'], list: SHINY('mount') }),
      answer({ part: 'parts/housing.3dm', said: ['Made room for the switch.'], list: SHINY('housing') }),
    ],
  });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.calls.length, 2);
  for (const prompt of result.calls.map((call) => call.stdin)) {
    assert.ok(prompt.indexOf('<materials_guide>') > 0 && prompt.indexOf('<materials_guide>') < prompt.indexOf('<size_guide>'));
    assert.match(prompt, /\nRender materials: 1, as the model has them now\.\n/);
    assert.ok(prompt.includes(`\n\n${WANTED_LINE}\n\nAnswer with the tags of the guide`));
  }
  assert.match(fs.readFileSync(path.join(folder, 'housing.md'), 'utf8'), /\n- LayerMaterial: Brushed Steel\n/);
});
