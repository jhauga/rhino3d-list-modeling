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
 * @param {{ linger?: number, timeoutMs?: number, program?: string, env?: object }} [options]
 */
async function talk(t, words = '', { linger, timeoutMs = 10000, program = FAKE, env = {} } = {}) {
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
      ...env,
    },
    pollMs: 10,
    closeWaitMs: 5000,
  };
  const session = await startSession({ program, root, record: path.join(root, 'resolved', '2026-01-15-093000'), stamp: '01-15-26', timeoutMs }, io);
  t.after(() => session.kill());
  return { session, root, tmpdir, record: () => readJson(recordFile) };
}

// A list of one box, as the AI writes one.
const LIST = ['# Document', '', '- units: in', '', '# Element: Boolean', '', '## mount', '', '- LayerName: Parts', '- width: 1', '- height: 1', '- depth: 1', ''].join('\n');

// A folder with an assembly and three parts, and a survey request about two of them.
function job(root) {
  const assembly = writeSample(root, 'assembly.3dm');
  const master = writeSample(root, 'parts/mount.3dm');
  const housing = writeSample(root, 'parts/housing.3dm');
  const lid = writeSample(root, 'parts/lid.3dm');
  const request = { kind: 'survey', assembly, parts: [master, housing], coverage: false };
  return { assembly, master, housing, lid, request };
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
  for (const word of ['"survey"', '"build"', '"compare"', '"place"', '"views"', '"freeze"', '"show"', '"note"', '"stop"', '"session.json"', '"ready.json"', '"request-%d.json"', '"reply-%d.json"']) {
    assert.ok(script.includes(word), `the script does not hold ${word}`);
  }
  // It changes no part: no script is run, nothing is backed up or replaced.
  for (const word of ['"entry"', '.resolving.3dm', '".backup"', 'resolve_shapes', 'exec(']) {
    assert.ok(!script.includes(word), `the script still holds ${word}`);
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

test('a build, a comparison and a placement: the stand-in answers each as the script in Rhino does, and writes what it built', async (t) => {
  const { session, root, record } = await talk(t);
  const files = job(root);
  const out = path.join(root, 'resolved', '2026-01-15-093000', 'built', 'entry-1', 'try-1', 'mount.3dm');

  const build = (await session.send({ kind: 'build', items: [{ name: 'mount.3dm', text: LIST, baseFolder: root, out, like: files.master }] }, 5000)).reply;
  assert.equal(build.ok, true);
  assert.deepEqual(build.built.map((one) => [one.name, one.errors, one.objects.length, one.written]), [['mount.3dm', [], 1, out]]);
  assert.equal(fs.existsSync(out), true);

  const compare = (await session.send({ kind: 'compare', pairs: [{ part: files.master, built: out }] }, 5000)).reply;
  assert.deepEqual(compare.compared.map((one) => [one.part, one.built, one.counts]), [[files.master, out, { same: 1 }]]);

  const fit = { line: 'housing.3dm in mount.3dm: slide, 0.2 mm a side, carried by mount.3dm', a: files.housing, b: out, kind: 'slide', amount: 0.2 };
  const place = (await session.send({ kind: 'place', assembly: files.assembly, swap: { [files.master]: out }, measure: [out], fits: [fit] }, 5000)).reply;
  assert.deepEqual(place.overlaps, []);
  assert.deepEqual(place.fits.map((one) => [one.line, Math.round(one.gap * 25.4 * 1000) / 1000, one.found]), [[fit.line, 0.2, true]]);

  // The stand-in keeps what it was asked, in order.
  assert.deepEqual(record().requests.map((kept) => kept.request.kind), ['build', 'compare', 'place']);
});

test('the other ways a check comes out: a build with errors, one that builds nothing, an object built differently, an overlap, a fit that is off, and a failure of the script in Rhino', async (t) => {
  const { session, root } = await talk(t, 'build-error,build-empty,different,overlap,fit-off,driver-error');
  const files = job(root);
  const item = { name: 'mount.3dm', text: LIST, baseFolder: root, like: files.master };
  const listing = () => fs.readdirSync(root, { recursive: true }).sort();
  const before = listing();

  const failed = (await session.send({ kind: 'build', items: [item] }, 5000)).reply;
  assert.deepEqual([failed.ok, failed.built[0].errors.length, failed.built[0].objects.length], [true, 1, 0]);
  const empty = (await session.send({ kind: 'build', items: [item] }, 5000)).reply;
  assert.deepEqual([empty.built[0].errors.length, empty.built[0].objects.length], [0, 0]);

  const different = (await session.send({ kind: 'compare', pairs: [{ part: files.master, built: files.housing }] }, 5000)).reply;
  assert.deepEqual(different.compared[0].counts, { same: 1, different: 1 });
  assert.deepEqual(different.compared[0].objects.at(-1).part.name, 'Wall');

  const overlap = (await session.send({ kind: 'place', assembly: files.assembly, measure: [files.master] }, 5000)).reply;
  assert.deepEqual(overlap.overlaps.map((pair) => [pair.a, pair.b, pair.overlap]), [['mount.3dm', 'lcd.3dm', true]]);
  const off = (await session.send({ kind: 'place', assembly: files.assembly, fits: [{ line: 'a fit', a: files.master, b: files.housing, kind: 'snug', amount: 0.1 }] }, 5000)).reply;
  assert.equal(off.fits[0].gap, 0);

  const broken = (await session.send({ kind: 'compare', pairs: [] }, 5000)).reply;
  assert.equal(broken.ok, false);
  assert.match(broken.problem, /^Traceback /);

  // Nothing was written: no request gave an out.
  assert.deepEqual(listing(), before);
});

test('views of a built part beside its part, and a frozen copy: the stand-in writes the files it is asked for', async (t) => {
  const { session, root } = await talk(t);
  const files = job(root);
  const folder = path.join(root, 'staging');
  fs.mkdirSync(folder);
  const views = (await session.send({ kind: 'views', items: [{ part: files.master, built: files.housing, folder, prefix: 'try-1-1-beside', names: ['perspective', 'front'] }] }, 5000)).reply;
  assert.deepEqual(views.views, [path.join(folder, 'try-1-1-beside-perspective.png'), path.join(folder, 'try-1-1-beside-front.png')]);
  assert.deepEqual(fs.readdirSync(folder).sort(), ['try-1-1-beside-front.png', 'try-1-1-beside-perspective.png']);

  const out = path.join(root, 'mount-kept', 'logo.3dm');
  const freeze = (await session.send({ kind: 'freeze', part: files.master, object: { name: 'Logo', layer: 'Parts' }, out }, 5000)).reply;
  assert.equal(freeze.out, out);
  assert.equal(fs.existsSync(out), true);
});

test('every key of the stand-in\'s replies to a build, a comparison and a placement is one the script in Rhino writes', async (t) => {
  const { session, root } = await talk(t, 'different,overlap');
  const files = job(root);
  const out = path.join(root, 'built', 'mount.3dm');
  const script = fs.readFileSync(DRIVER, 'utf8');
  const keys = (value, found = new Set()) => {
    if (Array.isArray(value)) value.forEach((item) => keys(item, found));
    else if (value && typeof value === 'object') {
      for (const [key, inner] of Object.entries(value)) {
        // The keys of a map of files are paths, not names the script writes.
        if (!/[\\/]/.test(key)) found.add(key);
        keys(inner, found);
      }
    }
    return found;
  };
  const replies = [
    (await session.send({ kind: 'build', items: [{ name: 'mount.3dm', text: LIST, baseFolder: root, out, like: files.master }] }, 5000)).reply,
    (await session.send({ kind: 'compare', pairs: [{ part: files.master, built: out }] }, 5000)).reply,
    (await session.send({ kind: 'place', assembly: files.assembly, measure: [out], fits: [{ line: 'a fit', a: out, b: files.housing, kind: 'slide', amount: 0.2 }] }, 5000)).reply,
  ];
  // The fit is sent back with the keys the command gave it.
  const sent = new Set(['line', 'amount']);
  for (const key of keys(replies)) {
    if (sent.has(key)) continue;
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

test('the stand-in answers an order request from the reply a test gives, and a place request with its pairs, leave-outs and timings', async (t) => {
  const given = path.join(tempDir(t), 'order.json');
  const surround = [{ outer: 'sleeve.3dm', inner: 'shell.3dm', share: 0.71, points: 400 }];
  fs.writeFileSync(given, JSON.stringify({ parts: [{ label: 'sleeve.3dm', file: 'sleeve.3dm', objects: 1 }], surround, pairs: [], place: { overlaps: [{ a: 'sleeve.3dm', b: 'shell.3dm', gap: -0.01, overlap: true }] } }));
  const { session, root } = await talk(t, '', { env: { _LIST_MODELING_FAKE_RHINO_ORDER: given } });
  const { assembly } = job(root);

  const ordered = await session.send({ kind: 'order', assembly, measure: [] }, 5000);
  assert.equal(ordered.reply.ok, true);
  assert.deepEqual(ordered.reply.surround, surround);
  assert.deepEqual(ordered.reply.parts.map((part) => part.file), ['sleeve.3dm']);
  assert.equal(typeof ordered.reply.timings.rays, 'number');

  const placed = await session.send({ kind: 'place', assembly, pairs: [['sleeve.3dm', 'shell.3dm']], leaveOut: [{ part: 'shell.3dm', objects: ['Cable', 'gone wire'] }] }, 5000);
  assert.equal(placed.reply.ok, true);
  assert.equal(placed.reply.pairsMeasured, 1);
  assert.deepEqual(placed.reply.leftOut, [
    { part: 'shell.3dm', object: 'Cable', found: true, objects: 1 },
    { part: 'shell.3dm', object: 'gone wire', found: true, objects: 0 },
  ]);
  assert.deepEqual(placed.reply.overlaps, [{ a: 'sleeve.3dm', b: 'shell.3dm', gap: -0.01, overlap: true }]);
  assert.equal(typeof placed.reply.timings.meshing, 'number');
});
