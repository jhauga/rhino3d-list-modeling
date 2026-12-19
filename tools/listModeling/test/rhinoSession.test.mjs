// The talk with Rhino in a resolve run: starting it, the mailbox, requests and replies,
// and stopping. No Rhino is started here; a stand-in speaks the mailbox.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { SESSION_VARIABLE, resolveDriverPath } from '../src/rhino.mjs';
import { PLUGIN_ID, VIEW_SIZE, backupStamp, sessionCommand, startSession } from '../src/rhinoSession.mjs';
import { SYSTEM, TOOL_DIR, readJson, tempDir, writeSample } from './helpers.mjs';

const FAKE = path.join(TOOL_DIR, 'test', 'fakes', 'fake-rhino-resolve.mjs');
const DRIVER = path.join(TOOL_DIR, 'rhino', 'resolve_report.py');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Waits until something is true, for a limited time.
async function until(check, limitMs = 5000) {
  const deadline = Date.now() + limitMs;
  while (!check()) {
    if (Date.now() >= deadline) return false;
    await sleep(10);
  }
  return true;
}

/**
 * Starts a talk with the stand-in. The mailbox is made in a temp folder of the test, and
 * the stand-in is stopped when the test ends, whatever the test did.
 *
 * @param {import('node:test').TestContext} t
 * @param {string} [words] how the stand-in answers, as _LIST_MODELING_FAKE_RHINO takes it
 * @param {{ linger?: number, timeoutMs?: number, program?: string }} [options]
 */
async function talk(t, words = '', { linger, timeoutMs = 10000, program = FAKE } = {}) {
  const tmpdir = tempDir(t);
  const recordFile = path.join(tempDir(t), 'record.json');
  const root = tempDir(t);
  const io = {
    fs,
    platform: process.platform,
    tmpdir,
    env: {
      ...SYSTEM,
      _LIST_MODELING_FAKE_RHINO: words,
      _LIST_MODELING_FAKE_RHINO_RECORD: recordFile,
      ...(linger ? { _LIST_MODELING_FAKE_RHINO_LINGER: String(linger) } : {}),
    },
    pollMs: 10,
    closeWaitMs: 5000,
  };
  const session = await startSession({ program, root, record: path.join(root, 'resolved', '2026-01-15-093000'), stamp: '01-15-26', timeoutMs }, io);
  t.after(() => session.kill());
  return { session, root, tmpdir, record: () => readJson(recordFile) };
}

// A folder with an assembly, a master and a part, and an entry request about them.
function job(root, { script = 'def resolve(context):\n    pass\n', mayChange = 'named' } = {}) {
  const assembly = writeSample(root, 'assembly.3dm');
  const master = writeSample(root, 'parts/mount.3dm');
  const housing = writeSample(root, 'parts/housing.3dm');
  const lid = writeSample(root, 'parts/lid.3dm');
  const scriptFile = path.join(root, 'entry-1.py');
  fs.writeFileSync(scriptFile, script);
  const request = {
    kind: 'entry',
    entry: 1,
    script: scriptFile,
    assembly,
    master,
    parts: [
      { name: 'mount.3dm', path: master, mayChange: true },
      { name: 'housing.3dm', path: housing, mayChange: true },
      { name: 'lid.3dm', path: lid, mayChange: false },
    ],
    mayChange,
    newPartFolder: path.dirname(master),
  };
  return { assembly, master, housing, lid, scriptFile, request };
}

// ---- the names ----------------------------------------------------------------------------

test('the names of a resolve talk start as every name of the command does', () => {
  assert.equal(SESSION_VARIABLE, '_LIST_MODELING_RESOLVE_SESSION');
  assert.equal(resolveDriverPath(), DRIVER);
  assert.equal(resolveDriverPath(path.join('C:', 'Projects', 'sample')), path.join('C:', 'Projects', 'sample', 'rhino', 'resolve_report.py'));
  assert.deepEqual([...VIEW_SIZE], [800, 450]);
  assert.match(PLUGIN_ID, /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
});

test('the date in the name of a backup is month, day and a year of two digits', () => {
  assert.equal(backupStamp(new Date(2026, 0, 5)), '01-05-26');
  assert.equal(backupStamp(new Date(2026, 11, 31)), '12-31-26');
  assert.equal(backupStamp(new Date(2009, 9, 10)), '10-10-09');
  assert.equal(backupStamp(new Date(2100, 1, 28)), '02-28-00');
});

test('Rhino is started as for --run, with the script of a resolve run', () => {
  const toolDir = path.join('C:', 'Projects', 'sample');
  const driver = path.join(toolDir, 'rhino', 'resolve_report.py');

  const windows = sessionCommand('C:\\Program Files\\Rhino 8\\System\\Rhino.exe', { toolDir, platform: 'win32' });
  assert.deepEqual(windows.args, ['/nosplash', '/netcore', `/runscript="-_RunPythonScript ""${driver}"""`]);
  assert.equal(windows.verbatim, true);

  const standIn = sessionCommand(FAKE, { toolDir, platform: 'win32' });
  assert.equal(standIn.file, process.execPath);
  assert.equal(standIn.args[0], FAKE);

  // Without a tool folder, the script is the one of this tool.
  assert.ok(sessionCommand(FAKE, { platform: 'win32' }).line.includes(`""${DRIVER}"""`));
});

test('the script that runs inside Rhino is in step with the command', () => {
  const script = fs.readFileSync(DRIVER, 'utf8');
  assert.ok(script.startsWith('#! python3\n'), 'the first line makes Rhino 8 run the script under Python 3');
  assert.ok(script.includes(`SESSION_VARIABLE = "${SESSION_VARIABLE}"`));
  assert.doesNotMatch(script, /[^\x0A\x20-\x7E]/, 'the script holds a character outside plain ASCII');
  assert.doesNotMatch(script, /\r/, 'the script has Windows line ends');
  // What the command sends and reads: the kinds of request, and the names in the mailbox.
  for (const word of ['"survey"', '"entry"', '"stop"', '"session.json"', '"ready.json"', '"request-%d.json"', '"reply-%d.json"', '.resolving.3dm', '".backup"']) {
    assert.ok(script.includes(word), `the script does not hold ${word}`);
  }
});

// ---- starting ---------------------------------------------------------------------------------

test('a talk starts with the session file in a new mailbox, and the script says when it is ready', async (t) => {
  const { session, root, tmpdir, record } = await talk(t);

  assert.equal(session.problem, null);
  assert.deepEqual(Object.keys(session.ready).sort(), ['pluginLoaded', 'pluginVersion', 'processId', 'python', 'rhino']);
  assert.equal(session.ready.processId, session.pid);
  assert.equal(path.dirname(session.folder), tmpdir);
  assert.match(path.basename(session.folder), /^list-modeling-resolve-/);

  const written = readJson(path.join(session.folder, 'session.json'));
  assert.deepEqual(written, { root, record: path.join(root, 'resolved', '2026-01-15-093000'), stamp: '01-15-26', viewSize: [800, 450], pluginId: PLUGIN_ID });

  // The stand-in was started as Rhino would be, and found the mailbox through the variable.
  const started = record();
  assert.equal(started.mailbox, session.folder);
  assert.equal(started.pid, session.pid);
  assert.equal(started.argv[0], '/nosplash'.replace('/', process.platform === 'win32' ? '/' : '-'));
  assert.ok(started.argv.at(-1).includes(DRIVER));
  assert.ok(session.command.line.includes(DRIVER));
  assert.deepEqual(fs.readdirSync(session.folder).sort(), ['ready.json', 'session.json']);
});

test('a script that never gets ready, a Rhino that ends, and a program that cannot be started are told apart', async (t) => {
  const never = await talk(t, 'not-ready', { timeoutMs: 300 });
  assert.equal(never.session.ready, null);
  assert.deepEqual(never.session.problem, { timedOut: true });
  assert.equal(never.session.hasEnded(), false);

  const ended = await talk(t, 'end-at-start');
  assert.equal(ended.session.ready, null);
  assert.deepEqual(ended.session.problem, { ended: true });

  const missing = await talk(t, '', { program: path.join(tempDir(t), 'no-such-rhino') });
  assert.equal(missing.session.ready, null);
  assert.ok(missing.session.problem.notStarted instanceof Error);
  assert.equal(missing.session.pid, undefined);
});

// ---- requests and replies ------------------------------------------------------------------------

test('each request is a numbered file, and its reply is waited for', async (t) => {
  const { session, root, record } = await talk(t, 'survey,survey');
  const files = job(root);
  const views = tempDir(t);

  const first = await session.send({ kind: 'survey', assembly: files.assembly, parts: [files.master, files.housing], views: { folder: views, master: files.master } }, 5000);
  assert.equal(first.reply.kind, 'survey');
  assert.equal(first.reply.ok, true);
  assert.deepEqual(first.reply.assembly.placements.map((placement) => placement.block), ['mount.3dm', 'housing.3dm']);
  assert.deepEqual(Object.keys(first.reply.parts), [files.master, files.housing]);
  assert.deepEqual(first.reply.views.map((file) => path.basename(file)), [
    'assembly-perspective.png', 'assembly-top.png', 'assembly-front.png', 'assembly-right.png', 'master-perspective.png', 'master-front.png',
  ]);
  assert.deepEqual(fs.readdirSync(views).length, 6);

  const second = await session.send({ kind: 'survey', assembly: files.assembly, parts: [] }, 5000);
  assert.deepEqual(second.reply.views, []);

  assert.deepEqual(
    fs.readdirSync(session.folder).sort(),
    ['ready.json', 'reply-1.json', 'reply-2.json', 'request-1.json', 'request-2.json', 'session.json'],
  );
  assert.deepEqual(record().requests.map((kept) => [kept.request.kind, kept.word]), [['survey', 'survey'], ['survey', 'survey']]);
});

test('an entry that is done: the stand-in leaves a backup of each model it writes, as Rhino does', async (t) => {
  const { session, root, record } = await talk(t, 'done,done-hand-step');
  const files = job(root, { script: 'def resolve(context):\n    context.say("done")\n' });
  const before = fs.readFileSync(files.master);

  const first = await session.send(files.request, 5000);
  assert.equal(first.reply.outcome, 'done');
  assert.deepEqual(first.reply.handSteps, []);
  // The master, the named part that may change, and the assembly. Not the part that may not.
  assert.deepEqual(first.reply.written, [
    { path: files.master, backup: path.join(root, 'parts', '.backup', 'mount-01-15-26.3dm') },
    { path: files.housing, backup: path.join(root, 'parts', '.backup', 'housing-01-15-26.3dm') },
    { path: files.assembly, backup: path.join(root, '.backup', 'assembly-01-15-26.3dm') },
  ]);
  assert.deepEqual(fs.readFileSync(path.join(root, 'parts', '.backup', 'mount-01-15-26.3dm')), before);
  assert.notDeepEqual(fs.readFileSync(files.master), before);
  assert.deepEqual(fs.readdirSync(path.join(root, 'parts')).sort(), ['.backup', 'housing.3dm', 'lid.3dm', 'mount.3dm']);
  assert.deepEqual(Object.keys(first.reply.changes), [files.master, files.housing, files.assembly]);

  // A second entry on the same day gets backups of its own: a name that is taken is never reused.
  const second = await session.send({ ...files.request, entry: 2 }, 5000);
  assert.equal(second.reply.outcome, 'done');
  assert.equal(second.reply.handSteps.length, 1);
  assert.equal(second.reply.written[0].backup, path.join(root, 'parts', '.backup', 'mount-01-15-26-2.3dm'));

  // The stand-in read the script it was given.
  assert.equal(record().requests[0].scriptText, 'def resolve(context):\n    context.say("done")\n');
});

test('an entry whose affected parts are not known leaves the choice of parts to the script: the stand-in writes the master', async (t) => {
  const { session, root } = await talk(t, 'done');
  const files = job(root, { mayChange: 'any' });
  const { reply } = await session.send(files.request, 5000);
  assert.deepEqual(reply.written.map((file) => file.path), [files.master, files.assembly]);
});

test('the other ways an entry can come out: failed, cannot, a part that may not change, and a failure of the script in Rhino', async (t) => {
  const { session, root } = await talk(t, 'failed,cannot,cannot-final,refused-part,driver-error');
  const files = job(root);
  const listing = () => fs.readdirSync(root, { recursive: true }).sort();
  const before = listing();

  const failed = (await session.send(files.request, 5000)).reply;
  assert.deepEqual([failed.ok, failed.outcome, failed.reason], [true, 'failed', 'The script raised an error.']);
  assert.match(failed.error, /^Traceback \(most recent call last\):\n {2}File "entry-1\.py", line 3, in resolve\n/);
  assert.deepEqual(failed.written, []);

  const cannot = (await session.send(files.request, 5000)).reply;
  assert.deepEqual([cannot.ok, cannot.outcome, cannot.final, cannot.reason], [true, 'cannot', false, 'the entry asks for a command that opens a window']);

  // A script that gives up for good says so: context.cannot(reason, final=True).
  const final = (await session.send(files.request, 5000)).reply;
  assert.deepEqual([final.ok, final.outcome, final.final, final.reason], [true, 'cannot', true, 'the part the entry names is not in the folder']);
  assert.equal(failed.final, false);

  const refused = (await session.send(files.request, 5000)).reply;
  assert.equal(refused.outcome, 'failed');
  assert.deepEqual(refused.checks, ['lid.3dm is not a part this entry may change. Use context.look(name) to read it.']);

  const broken = (await session.send(files.request, 5000)).reply;
  assert.equal(broken.ok, false);
  assert.match(broken.problem, /^Traceback /);
  assert.equal(broken.outcome, undefined);

  // None of the four wrote anything.
  assert.deepEqual(listing(), before);
});

test('every key of the stand-in\'s entry reply is one the script in Rhino writes', async (t) => {
  const { session, root } = await talk(t, 'done');
  const files = job(root);
  const { reply } = await session.send(files.request, 5000);
  const script = fs.readFileSync(DRIVER, 'utf8');
  for (const key of Object.keys(reply)) {
    assert.ok(script.includes(`"${key}"`), `the script in Rhino writes no "${key}"`);
  }
});

test('a request that gets no reply in time is told, and the Rhino of the talk can be stopped', async (t) => {
  const { session, root } = await talk(t, 'no-reply');
  const files = job(root);

  const answer = await session.send(files.request, 200);
  assert.deepEqual(answer, { timedOut: true });
  assert.equal(session.hasEnded(), false);

  session.kill();
  assert.equal(await until(() => session.hasEnded()), true);
  assert.equal(fs.existsSync(session.folder), false);
});

test('a Rhino that ends without a reply, and a reply that cannot be read, are told', async (t) => {
  const ending = await talk(t, 'end');
  assert.deepEqual(await ending.session.send(job(ending.root).request, 5000), { ended: true });
  // A request after that is not waited for.
  assert.deepEqual(await ending.session.send({ kind: 'survey', assembly: 'assembly.3dm', parts: [] }, 5000), { ended: true });

  const garbled = await talk(t, 'bad-reply');
  assert.deepEqual(await garbled.session.send(job(garbled.root).request, 5000), { unreadable: 'it is not valid JSON' });
});

// ---- stopping -----------------------------------------------------------------------------------------

test('stop with close: the script is told, Rhino ends, and the mailbox is removed', async (t) => {
  const { session, record } = await talk(t);
  const stopped = await session.stop({ close: true });

  assert.deepEqual(stopped, { answered: true, closed: true });
  assert.equal(session.hasEnded(), true);
  assert.equal(fs.existsSync(session.folder), false);
  assert.deepEqual(record().requests, [{ request: { kind: 'stop', close: true }, word: 'stop' }]);

  // A second stop does nothing.
  assert.deepEqual(await session.stop({ close: true }), { answered: false, closed: true });
});

test('stop without close: Rhino is told which model to show and stays open', async (t) => {
  const { session, root, record } = await talk(t, '', { linger: 15000 });
  const assembly = path.join(root, 'assembly.3dm');
  const stopped = await session.stop({ close: false, open: assembly });

  assert.deepEqual(stopped, { answered: true, closed: false });
  assert.equal(fs.existsSync(session.folder), false);
  assert.deepEqual(record().requests.at(-1).request, { kind: 'stop', close: false, open: assembly });
  // It stays open although the mailbox is gone.
  await sleep(150);
  assert.equal(session.hasEnded(), false);
});

test('a Rhino that does not close when asked is stopped by its process id', async (t) => {
  // The stand-in answers the stop and then stays open, as a Rhino with a question on its screen would.
  const { session } = await talk(t, '', { linger: 15000 });
  const stopped = await session.stop({ close: false });
  assert.equal(stopped.closed, false);
  assert.equal(session.hasEnded(), false);

  session.kill();
  assert.equal(await until(() => session.hasEnded()), true);
});

test('stop after Rhino has ended sends nothing and still removes the mailbox', async (t) => {
  const { session, root } = await talk(t, 'end');
  await session.send(job(root).request, 5000);
  assert.equal(await until(() => session.hasEnded()), true);

  assert.deepEqual(await session.stop({ close: true }), { answered: false, closed: true });
  assert.equal(fs.existsSync(session.folder), false);
});
