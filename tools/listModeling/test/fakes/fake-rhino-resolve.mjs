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
//                                      request takes the first word left that is meant for
//                                      its kind, or one of the words for any kind; with none,
//                                      it gets the word that does well. A note, a stop and a
//                                      place with "baseline" use no word.
//     survey      survey          each part with a list it carries (or the report's) and its
//                                 coverage, all built the same; a small file for each view
//                 survey-not-built  as survey, and the coverage of each part has one object
//                                 its starting list does not build, "Parts" "Strain Relief"
//     build       built           each list builds one closed solid, and the model is written
//                 build-error     each list builds with an error, and nothing
//                 build-empty     each list builds nothing
//     compare     same            every object comes out the same
//                 different       one object of each part comes out different
//                 missing         one object of each part is not built
//     place       placed          no overlap, and every declared fit measures what it says
//                 overlap         the first part measured overlaps lcd.3dm by 0.25 mm
//                 fit-off         every declared fit measures a gap of 0
//     views, freeze, show         always answered: files are written where they are asked for
//     any kind    driver-error    the script inside Rhino itself failed: "ok" is false
//                 no-reply        never answers; ends by itself after a while
//                 end             ends without a reply
//                 bad-reply       writes a reply that is not JSON
//     Two words are used before any request, as the first word:
//       not-ready       never says it is ready; ends by itself after a while
//       end-at-start    ends without saying it is ready
//   _LIST_MODELING_FAKE_RHINO_RECORD   a JSON file that gets what this was started with,
//                                      every request it read and, apart, the text of every
//                                      note; written anew after each
//   _LIST_MODELING_FAKE_RHINO_REAL_PATHS  set: a survey names each placed part by its real path,
//                                      as an assembly linked through another folder does
//   _LIST_MODELING_FAKE_RHINO_NOTES    "ignore": a note is read but never answered, as a
//                                      Rhino that is busy would leave it
//   _LIST_MODELING_FAKE_RHINO_LINGER   how many milliseconds to stay "open" after a request
//                                      to stop that does not ask to close
//   _LIST_MODELING_FAKE_RHINO_SLOW     "<kind>:<milliseconds>": a request of that kind is
//                                      answered only after that long, as a Rhino that
//                                      places a large assembly takes minutes
//   _LIST_MODELING_FAKE_RHINO_ORDER    a JSON file with the reply to an order request (its
//                                      parts, surround and pairs); without it the reply
//                                      names no part. A place reply may take "overlaps" from
//                                      it as well, under "place"
//   _LIST_MODELING_FAKE_RHINO_MATERIALS  a JSON file with the render materials every part
//                                      tells in a survey that asks for them (list, layers,
//                                      objects); without it a part tells that it has none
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
else if (process.env._LIST_MODELING_FAKE_RHINO_RECORD && process.argv.length > 2) {
  // A plain start, as the command opens a model for the person when a run ends: what it was
  // started with goes beside the record, and it ends at once.
  fs.writeFileSync(`${process.env._LIST_MODELING_FAKE_RHINO_RECORD}.plain.json`, JSON.stringify({ argv: process.argv.slice(2) }, null, 1));
}

function main(folder) {
  const words = (process.env._LIST_MODELING_FAKE_RHINO || '').split(',').map((word) => word.trim()).filter((word) => word !== '');
  const recordFile = process.env._LIST_MODELING_FAKE_RHINO_RECORD;
  const linger = Number(process.env._LIST_MODELING_FAKE_RHINO_LINGER || 0);
  const ignoreNotes = process.env._LIST_MODELING_FAKE_RHINO_NOTES === 'ignore';
  const [slowKind, slowMs] = (process.env._LIST_MODELING_FAKE_RHINO_SLOW || ':0').split(':');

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

    const word = request.baseline ? 'placed' : takeWord(words, request.kind);
    const kept = { request, word };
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
    const reply = JSON.stringify(answer(request, word), null, 1);
    if (request.kind === slowKind && Number(slowMs) > 0) {
      stopLooking();
      setTimeout(() => {
        writeWhole(replyFile, reply);
        timer = setInterval(look, POLL_MS);
      }, Number(slowMs));
      return;
    }
    writeWhole(replyFile, reply);
  };
  timer = setInterval(look, POLL_MS);
}

// Which words each kind of request takes, and the one it gets when none is left.
const WORDS = {
  survey: ['survey', 'survey-not-built'],
  build: ['built', 'build-error', 'build-empty'],
  compare: ['same', 'different', 'missing'],
  place: ['placed', 'overlap', 'fit-off'],
  order: ['ordered'],
};
const ANY = ['driver-error', 'no-reply', 'end', 'bad-reply'];
const GOOD = { survey: 'survey', build: 'built', compare: 'same', place: 'placed', order: 'ordered' };

function takeWord(words, kind) {
  const index = words.findIndex((word) => ANY.includes(word) || (WORDS[kind] ?? []).includes(word));
  if (index === -1) return GOOD[kind] ?? 'done';
  return words.splice(index, 1)[0];
}

// The reply to a request, by the word that says how to answer.
function answer(request, word) {
  const reply = { kind: request.kind, ok: true, problem: '', seconds: 0.1 };
  if (word === 'driver-error') {
    return { ...reply, ok: false, problem: 'Traceback (most recent call last):\n  File "resolve_report.py", line 1, in handle\nRuntimeError: the stand-in was told to fail' };
  }
  switch (request.kind) {
    case 'survey':
      return { ...reply, ...survey(request, word) };
    case 'build':
      return { ...reply, built: (request.items ?? []).map((item) => build(item, word)) };
    case 'compare':
      return { ...reply, compared: (request.pairs ?? []).map((pair) => compare(pair, word)) };
    case 'place':
      return { ...reply, ...place(request, word) };
    case 'order':
      return { ...reply, ...order() };
    case 'views':
      return { ...reply, views: views(request) };
    case 'freeze':
      fs.mkdirSync(path.dirname(request.out), { recursive: true });
      // The copy holds the number of its object, as Rhino's DataCRC stands for it.
      fs.writeFileSync(request.out, `a frozen copy, crc ${objectCrc(request.part, request.object ?? {})}\n`);
      return { ...reply, out: request.out, box: [[0, 0, 0], [1, 1, 1]], units: 'inches' };
    case 'kept':
      return {
        ...reply,
        objects: (request.objects ?? []).map((object) => objectCrc(request.part, object)),
        files: (request.files ?? []).map((file) => {
          try {
            return Number(/crc (\d+)/.exec(fs.readFileSync(file, 'utf8'))?.[1] ?? Number.NaN) || null;
          } catch {
            return null;
          }
        }),
      };
    case 'show':
      return { ...reply, shown: true };
    default:
      return { ...reply, ok: false, problem: `The request kind "${request.kind}" is not known.` };
  }
}

// The stand-in for the DataCRC of an object of a part: a number from the part's bytes, the
// object's name and its layer, so that it changes when the part does.
function objectCrc(part, object) {
  let bytes = '';
  try {
    bytes = fs.readFileSync(part, 'latin1');
  } catch {
    return null;
  }
  let crc = 7;
  for (const char of `${bytes}|${object.name ?? ''}|${String(object.layer ?? '').toLowerCase()}`) crc = (crc * 31 + char.charCodeAt(0)) % 2147483647;
  return crc || 1;
}

const LIMITS = { extents: 0.002, volume: 0.01, surface: 0.003937 };

function solid(name, layer = 'Parts') {
  return { layer, name, kind: 'brep', closed: true, box: [[0, 0, 0], [1, 1, 1]], volume: 1 };
}

// A list a stand-in part carries: one box, named after the part.
function listOf(file) {
  const name = path.basename(file, '.3dm');
  return `# Document\n\n- units: in\n\n# Element: Boolean\n\n## ${name}\n\n- LayerName: Parts\n- width: 1\n- height: 1\n- depth: 1\n`;
}

function survey(request, word) {
  const parts = {};
  for (const file of request.parts ?? []) {
    const given = Object.entries(request.lists ?? {}).find(([key]) => path.resolve(key).toLowerCase() === path.resolve(file).toLowerCase());
    const text = given ? given[1].text : listOf(file);
    const name = path.basename(file, '.3dm');
    parts[file] = {
      units: 'inches',
      tolerance: 0.001,
      layers: [{ path: 'Parts', objects: 1 }],
      objects: [{ ...solid(name), id: '00000000-0000-0000-0000-000000000001', faces: 6, rounds: [] }],
      count: 1,
      solids: 1,
      more: 0,
      list: { source: given ? 'report' : 'embedded', lines: text.split('\n').length, text },
      // Only a survey that asks for the render materials is told them.
      ...(request.materials ? { materials: materialsGiven() } : {}),
      ...(request.coverage === false
        ? {}
        : { coverage: coverageOf(name, word) }),
    };
  }
  const shots = [];
  if (request.views) {
    const names = ['assembly-perspective', 'assembly-top', 'assembly-front', 'assembly-right', ...(request.views.master ? ['master-perspective', 'master-front'] : [])];
    for (const name of names) {
      const file = path.join(request.views.folder, `${name}.png`);
      // The first bytes of a PNG file, and no picture.
      fs.writeFileSync(file, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
      shots.push(file);
    }
  }
  return {
    assembly: {
      units: 'inches',
      tolerance: 0.001,
      placements: (request.parts ?? []).map((file, index) => ({
        block: path.basename(file),
        // Rhino names a linked part by the path it was linked by, which may be its real one.
        file: process.env._LIST_MODELING_FAKE_RHINO_REAL_PATHS ? fs.realpathSync(file) : file,
        linked: true,
        layer: 'Assembly',
        name: '',
        xform: [[1, 0, 0, index * 2], [0, 1, 0, 0], [0, 0, 1, 0]],
        box: [[index * 2, 0, 0], [index * 2 + 1, 1, 1]],
      })),
      objects: [],
      list: '',
    },
    parts,
    views: shots,
    viewProblem: '',
    times: { assembly: 0 },
  };
}

// What a part's starting list builds of it, as the coverage of a survey gives it.
function coverageOf(name, word) {
  const objects = [{ status: 'same', part: solid(name), built: solid(name), extents: 0, volumeChange: 0, surface: 0 }];
  if (word === 'survey-not-built') objects.push({ status: 'not built', part: { ...solid('Strain Relief'), box: [[1.2, 0.3, 0.388], [1.6, 0.5, 0.588]] } });
  const counts = {};
  for (const object of objects) counts[object.status] = (counts[object.status] ?? 0) + 1;
  return { build: { errors: [], warnings: [], messages: [] }, compare: { units: 'inches', limits: LIMITS, counts, objects } };
}

function build(item, word) {
  const name = path.basename(item.name ?? 'part', '.3dm');
  if (word === 'build-error') return { name: item.name, errors: [`Part '${name}' (line 9): could not build a closed solid.`], warnings: [], messages: [], objects: [] };
  if (word === 'build-empty') return { name: item.name, errors: [], warnings: [], messages: [], objects: [] };
  if (item.out) {
    fs.mkdirSync(path.dirname(item.out), { recursive: true });
    fs.writeFileSync(item.out, `built from the list of ${item.name}\n`);
  }
  return { name: item.name, errors: [], warnings: [], messages: [], objects: [solid(name)], units: 'inches', tolerance: 0.001, ...(item.out ? { written: item.out } : {}) };
}

function compare(pair, word) {
  const name = path.basename(pair.part, '.3dm');
  const objects = [{ status: 'same', part: solid(name), built: solid(name), extents: 0, volumeChange: 0, surface: 0 }];
  if (word === 'different') objects.push({ status: 'different', part: solid('Wall', 'Parts::Walls'), built: solid('Wall', 'Parts::Walls'), extents: 0.25, volumeChange: -0.088, surface: 0.4 });
  if (word === 'missing') objects.push({ status: 'not built', part: { ...solid('Screw', 'Parts::Screws'), box: [[0.1, 0.1, 0], [0.2, 0.2, 0.3]] } });
  const counts = {};
  for (const object of objects) counts[object.status] = (counts[object.status] ?? 0) + 1;
  return { part: pair.part, built: pair.built, units: 'inches', limits: LIMITS, counts, objects, seconds: 0.1 };
}

// The time of a request, as the script in Rhino tells it.
const TIMINGS = { opening: 0.01, meshing: 0.02, crossing: 0.01, sampling: 0.03, inside: 0, pointsAsked: 0, rays: 0, partsOpened: 1, partsKept: 0 };

// What _LIST_MODELING_FAKE_RHINO_MATERIALS holds, or a part with no material.
function materialsGiven() {
  const file = process.env._LIST_MODELING_FAKE_RHINO_MATERIALS;
  return file ? JSON.parse(fs.readFileSync(file, 'utf8')) : { list: [], layers: [], objects: [] };
}

// What _LIST_MODELING_FAKE_RHINO_ORDER holds, or nothing.
function given() {
  const file = process.env._LIST_MODELING_FAKE_RHINO_ORDER;
  if (!file) return {};
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
}

function place(request, word) {
  const overlaps = [...(given().place?.overlaps ?? [])];
  const measured = (request.measure ?? [])[0];
  if (word === 'overlap' && measured) overlaps.push({ a: path.basename(measured), b: 'lcd.3dm', gap: -0.25 / 25.4, at: [0, 0, 1], overlap: true });
  const fits = (request.fits ?? []).map((fit) => {
    const expected = (fit.kind === 'grip' || fit.kind === 'press' ? -1 : 1) * (fit.amount ?? 0) / 25.4;
    return { ...fit, gap: word === 'fit-off' ? 0 : expected, at: [0, 0, 0], found: true };
  });
  // A leave-out takes out one object, unless it names one that is "gone".
  const leftOut = (request.leaveOut ?? []).flatMap((entry) =>
    (entry.objects ?? []).map((object) => ({ part: entry.part, object, found: true, objects: /gone/i.test(object) ? 0 : 1 })),
  );
  return {
    units: 'inches',
    tolerance: 0.001,
    margin: 1 / 25.4,
    placed: [],
    overlaps,
    fits,
    assemblyList: null,
    pairsMeasured: (request.pairs ?? []).length,
    leftOut,
    timings: TIMINGS,
  };
}

// The order of the parts, as the test gives it.
function order() {
  const reply = given();
  return { units: 'inches', tolerance: 0.001, margin: 1 / 25.4, parts: reply.parts ?? [], surround: reply.surround ?? [], pairs: reply.pairs ?? [], timings: { ...TIMINGS, rays: 0.05 } };
}

function views(request) {
  const written = [];
  for (const item of request.items ?? []) {
    for (const name of item.names ?? ['perspective', 'front']) {
      const file = path.join(item.folder, `${item.prefix}-${name}.png`);
      fs.writeFileSync(file, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
      written.push(file);
    }
  }
  return written;
}

// Beside its name first and then renamed, as the script in Rhino does it.
function writeWhole(file, text) {
  fs.writeFileSync(`${file}.part`, text);
  fs.renameSync(`${file}.part`, file);
}
