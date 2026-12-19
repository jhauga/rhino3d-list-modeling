// Stands in for Rhino in the tests of --resolve. The command starts it with Node in place
// of Rhino when _LIST_MODELING_RHINO names this file. It does what the script inside Rhino
// does: it reads session.json from the mailbox, writes ready.json, and answers one request
// file after the other.
//
// It acts only when _LIST_MODELING_RESOLVE_SESSION is set. Started with nothing, which is
// what a bare `node --test` does with every file under a test folder, it ends at once.
//
//   _LIST_MODELING_RESOLVE_SESSION     the mailbox; the command sets it
//   _LIST_MODELING_FAKE_RHINO          how to answer, as words with commas between them. A
//                                      word is used up by each survey or entry request, in
//                                      order; when they are used up, a survey gets "survey"
//                                      and an entry gets "done". A request to stop or a
//                                      note is always answered and uses no word.
//       survey          describes the assembly and the parts the request names, and writes
//                       a small file for each view that is asked for
//       done            the script ran and its changes were written: the master, the
//                       named parts that may change and the assembly are each copied to
//                       their backup name and then written again
//       done-hand-step  as done, with one step left for a person
//       failed          the script raised an error; nothing is written
//       cannot          the script gives up (context.cannot); the run may ask once more
//       cannot-final    the script gives up for good (context.cannot(reason, final=True))
//       refused-part    the script asked for a part the entry may not change
//       driver-error    the script inside Rhino itself failed: "ok" is false
//       no-reply        never answers; ends by itself after a while
//       end             ends without a reply
//       bad-reply       writes a reply that is not JSON
//     Two words are used before any request, as the first word:
//       not-ready       never says it is ready; ends by itself after a while
//       end-at-start    ends without saying it is ready
//   _LIST_MODELING_FAKE_RHINO_RECORD   a JSON file that gets what this was started with,
//                                      every request it read and, apart, the text of every
//                                      note; written anew after each
//   _LIST_MODELING_FAKE_RHINO_NOTES    "ignore": a note is read but never answered, as a
//                                      Rhino that is busy would leave it
//   _LIST_MODELING_FAKE_RHINO_LINGER   how many milliseconds to stay "open" after a request
//                                      to stop that does not ask to close
//
// A real Rhino stays open until a person closes it. This one always ends by itself, so a
// test never leaves a process behind.

import fs from 'node:fs';
import path from 'node:path';

// The longest this ever stays alive.
const LONGEST_MS = 20000;
// How often the mailbox is looked into.
const POLL_MS = 15;

const mailbox = process.env._LIST_MODELING_RESOLVE_SESSION;
if (mailbox !== undefined) main(mailbox);

function main(folder) {
  const words = (process.env._LIST_MODELING_FAKE_RHINO || '').split(',').map((word) => word.trim()).filter((word) => word !== '');
  const recordFile = process.env._LIST_MODELING_FAKE_RHINO_RECORD;
  const linger = Number(process.env._LIST_MODELING_FAKE_RHINO_LINGER || 0);
  const ignoreNotes = process.env._LIST_MODELING_FAKE_RHINO_NOTES === 'ignore';

  const session = JSON.parse(fs.readFileSync(path.join(folder, 'session.json'), 'utf8'));
  const record = { pid: process.pid, argv: process.argv.slice(2), mailbox: folder, session, words: [...words], requests: [], notes: [] };
  const keepRecord = () => {
    if (recordFile) fs.writeFileSync(recordFile, JSON.stringify(record, null, 1));
  };
  keepRecord();

  // Nothing keeps this alive past its longest life.
  setTimeout(() => process.exit(0), LONGEST_MS);

  if (words[0] === 'end-at-start') process.exit(0);
  if (words[0] === 'not-ready') return;

  writeWhole(path.join(folder, 'ready.json'), JSON.stringify({ python: '3.9.10', rhino: '8.0.0-fake', pluginLoaded: true, pluginVersion: '0.0.0-fake', processId: process.pid }, null, 1));

  let count = 1;
  let timer = null;
  // A Rhino that waits for a person, or that stays open after the run, no longer looks
  // into the mailbox: it goes on when the mailbox is gone.
  const stopLooking = () => clearInterval(timer);
  const look = () => {
    // The command has ended and taken the mailbox away.
    if (!fs.existsSync(folder)) process.exit(0);
    const file = path.join(folder, `request-${count}.json`);
    if (!fs.existsSync(file)) return;

    const request = JSON.parse(fs.readFileSync(file, 'utf8'));
    const replyFile = path.join(folder, `reply-${count}.json`);
    count += 1;

    if (request.kind === 'note') {
      record.notes.push(request.text);
      keepRecord();
      if (!ignoreNotes) writeWhole(replyFile, JSON.stringify({ kind: 'note', ok: true, problem: '', seconds: 0 }, null, 1));
      return;
    }

    if (request.kind === 'stop') {
      record.requests.push({ request, word: 'stop' });
      keepRecord();
      writeWhole(replyFile, JSON.stringify({ kind: 'stop', ok: true, problem: '', seconds: 0 }, null, 1));
      // A request to close ends this at once. Otherwise it stays "open" for as long as asked.
      if (request.close || linger <= 0) process.exit(0);
      stopLooking();
      setTimeout(() => process.exit(0), Math.min(linger, LONGEST_MS));
      return;
    }

    const word = words.shift() ?? (request.kind === 'survey' ? 'survey' : 'done');
    const kept = { request, word };
    if (request.kind === 'entry') kept.scriptText = fs.existsSync(request.script) ? fs.readFileSync(request.script, 'utf8') : null;
    record.requests.push(kept);
    keepRecord();

    if (word === 'end') process.exit(0);
    if (word === 'no-reply') {
      stopLooking();
      return;
    }
    if (word === 'bad-reply') {
      writeWhole(replyFile, 'this is not JSON');
      return;
    }
    writeWhole(replyFile, JSON.stringify(answer(request, word, session), null, 1));
  };
  timer = setInterval(look, POLL_MS);
}

// The reply to a survey or entry request, by the word that says how to answer.
function answer(request, word, session) {
  const reply = { kind: request.kind, ok: true, problem: '', seconds: 0.1 };
  if (word === 'driver-error') {
    return { ...reply, ok: false, problem: 'Traceback (most recent call last):\n  File "resolve_report.py", line 1, in handle\nRuntimeError: the stand-in was told to fail' };
  }
  if (request.kind === 'survey') return { ...reply, ...survey(request) };

  const entry = {
    ...reply,
    entry: request.entry,
    outcome: 'failed',
    reason: '',
    error: '',
    said: [],
    handSteps: [],
    checks: [],
    changes: {},
    written: [],
    newParts: [],
    placed: [],
    replaced: [],
    updated: [],
    modified: {},
    final: false,
  };
  const master = path.basename(request.master);

  if (word === 'failed') {
    return {
      ...entry,
      reason: 'The script raised an error.',
      error: `Traceback (most recent call last):\n  File "${path.basename(request.script)}", line 3, in resolve\n    wall = walls[4]\nIndexError: list index out of range`,
    };
  }
  if (word === 'cannot') return { ...entry, outcome: 'cannot', final: false, reason: 'the entry asks for a command that opens a window', said: [`Looked at ${master}.`] };
  if (word === 'cannot-final') return { ...entry, outcome: 'cannot', final: true, reason: 'the part the entry names is not in the folder', said: [`Looked at ${master}.`] };
  if (word === 'refused-part') {
    const sentence = 'lid.3dm is not a part this entry may change. Use context.look(name) to read it.';
    return { ...entry, reason: sentence, checks: [sentence], error: `Traceback (most recent call last):\n  File "${path.basename(request.script)}", line 2, in resolve\n    lid = context.part("lid.3dm")\nRefused: ${sentence}` };
  }

  // done, done-hand-step: the master, the named parts that may change, and the assembly.
  const stamp = session.stamp ?? '01-15-26';
  const changed = [request.master];
  if (request.mayChange !== 'any') {
    for (const part of request.parts ?? []) {
      if (part.mayChange && !changed.includes(part.path)) changed.push(part.path);
    }
  }
  changed.push(request.assembly);
  for (const file of changed) {
    const backup = backupPath(file, stamp);
    fs.mkdirSync(path.dirname(backup), { recursive: true });
    fs.copyFileSync(file, backup);
    fs.appendFileSync(file, `changed by entry ${request.entry}\n`);
    entry.written.push({ path: file, backup });
    entry.changes[file] = {
      before: { objects: 1, solids: 1, box: [[0, 0, 0], [1, 1, 1]], volume: 1, units: 'inches' },
      after: { objects: 1, solids: 1, box: [[0, 0, 0], [1.03, 1, 1.015]], volume: 1.045, units: 'inches' },
      new: false,
    };
    entry.modified[file] = true;
  }
  entry.updated.push({ block: master, ok: true });
  entry.outcome = 'done';
  entry.said = [`Moved the outside walls of ${master} out by 0.015 inches.`];
  if (word === 'done-hand-step') entry.handSteps = ['Cut the threads by hand: the command that makes them opens a window.'];
  return entry;
}

function survey(request) {
  const solid = (name) => ({
    id: '00000000-0000-0000-0000-000000000001',
    layer: 'Parts',
    name,
    kind: 'brep',
    closed: true,
    box: [[0, 0, 0], [1, 1, 1]],
    volume: 1,
    faces: 6,
    rounds: [],
  });
  const parts = {};
  for (const file of request.parts ?? []) {
    parts[file] = { units: 'inches', tolerance: 0.001, layers: [{ path: 'Parts', objects: 1 }], objects: [solid(path.basename(file, '.3dm'))], count: 1, solids: 1, more: 0 };
  }
  const views = [];
  if (request.views) {
    const names = ['assembly-perspective', 'assembly-top', 'assembly-front', 'assembly-right', ...(request.views.master ? ['master-perspective', 'master-front'] : [])];
    for (const name of names) {
      const file = path.join(request.views.folder, `${name}.png`);
      // The first bytes of a PNG file, and no picture.
      fs.writeFileSync(file, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
      views.push(file);
    }
  }
  return {
    assembly: {
      units: 'inches',
      tolerance: 0.001,
      placements: (request.parts ?? []).map((file, index) => ({
        block: path.basename(file),
        file,
        linked: true,
        layer: 'Assembly',
        name: '',
        xform: [[1, 0, 0, index * 2], [0, 1, 0, 0], [0, 0, 1, 0]],
        box: [[index * 2, 0, 0], [index * 2 + 1, 1, 1]],
      })),
      objects: [],
    },
    parts,
    views,
    viewProblem: '',
    times: { assembly: 0, parts: 0, ...(request.views ? { views: 0 } : {}) },
  };
}

// Where the copy of a model goes before the model is written again. A name that is taken
// gets a number, as the script in Rhino gives it.
function backupPath(file, stamp) {
  const folder = path.join(path.dirname(file), '.backup');
  const { name, ext } = path.parse(file);
  let candidate = path.join(folder, `${name}-${stamp}${ext}`);
  for (let count = 2; fs.existsSync(candidate); count += 1) candidate = path.join(folder, `${name}-${stamp}-${count}${ext}`);
  return candidate;
}

// Beside its name first and then renamed, as the script in Rhino does it.
function writeWhole(file, text) {
  fs.writeFileSync(`${file}.part`, text);
  fs.renameSync(`${file}.part`, file);
}
