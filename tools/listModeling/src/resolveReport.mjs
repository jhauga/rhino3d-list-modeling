// --resolve: carries out the entries of an assembly report.
//
// The report is read first, every file it names is looked for, and what a run would write
// is checked. Everything that is wrong is listed at once, before anything is started.
// Then one Rhino is started for the whole run. For each entry that is not resolved yet,
// Rhino measures the assembly and the parts, the AI tool answers with a Python script,
// the script is judged and run in Rhino, and what failed goes back to the AI for another
// try. A part that changed is backed up and replaced by the script in Rhino. The run
// keeps a record of itself beside the report, and marks each finished entry in the report.

import path from 'node:path';

import { REPORT_FILE_NAME, checkWrites, findPaths, isInside, parseReport, problemLines } from './assemblyReport.mjs';
import { USAGE } from './cli.mjs';
import { EXIT, ToolError, runError, usageError } from './errors.mjs';
import { loadRhino3dm, readAssemblyLinks } from './prepare/model3dm.mjs';
import { TOOL_DIR } from './prompt.mjs';
import {
  AI_TOOL_NAMES,
  DEFAULTS,
  GETTING_STARTED,
  NO_TIME_LIMIT,
  PROCESS_WORDS,
  TIME_LIMIT_WORDS,
  parseAiTool,
  parseEffort,
  readProcess,
  readTimeLimit,
  resolvePath,
  timeLimitText,
} from './resolve.mjs';
import { changedSince, fateOf, lastTry, readRecords, retryContext } from './resolveNotes.mjs';
import { buildResolvePrompt, buildResolveRepairPrompt, loadResolveReference, shownPath } from './resolvePrompt.mjs';
import { RECORD_FOLDER_NAME, RESOLUTION_FILE_NAME, addMarker, markerText, recordStamp, resolutionText } from './resolveRecord.mjs';
import { SESSION_VARIABLE, findRhino, rhinoSourceText } from './rhino.mjs';
import { backupStamp, sessionCommand, startSession } from './rhinoSession.mjs';
import { guardScript, refusedText, takeScript } from './script.mjs';
import { adapterFor, askAiTool, checkSignIn, commandLine, extraArguments, locateProgram, programVariable } from './tools/index.mjs';

// The line above and below the prompt in a dry run.
const DRY_RUN_RULE = '-'.repeat(72);

// How long Rhino gets to show a note in its command line. A note is only shown: a Rhino
// that does not take it in time is not waited for any longer.
const NOTE_WAIT_MS = 10000;

// How long Rhino gets to say it is ready when the run has no time limit. A Rhino that has
// not started its script by then will not start it later.
const READY_SECONDS = 300;

/**
 * Runs `--resolve [folder]` and returns the exit code. A wrong call and a failed run are
 * thrown as a ToolError, as everywhere in the tool.
 *
 * @param {object} flags the result of `parseCommandLine`, with `resolve` set
 * @param {{ settings: Record<string, string>, file?: string }} saved the saved settings, and the file they are in
 * @param {object} io the machine of the run, as `run()` builds it. Beside what every job
 *   uses, this one reads `queryRegistry`, `startRhino`, `pollMs`, `closeWaitMs`,
 *   `noteWaitMs`, `waitNotes`, `stallMs`, `signals`, `exit` and `now` (gives the date and time); each has a default
 *   that is the real thing.
 * @returns {Promise<number>}
 */
export async function resolveReport(flags, saved, io) {
  const say = (line) => io.stderr.write(`${line}\n`);
  const note = (text) => io.stderr.write(`Note: ${text}\n`);
  const paths = io.platform === 'win32' ? path.win32 : path.posix;

  refuseOtherOptions(flags);

  // ---- the report -----------------------------------------------------------------------
  const read = await readReport(flags.resolve, io);
  read.notes.forEach(note);
  if (read.problems.length > 0 && !flags.dryRun) throw usageError(problemsText(read));

  // ---- what the run uses ------------------------------------------------------------------
  const settings = settle({ flags, report: read.report.settings, saved, reportFile: read.file, findProgram: io.findProgram });
  settings.notes.forEach(note);

  const adapter = adapterFor(settings.aiTool.value);
  const program = locateProgram(adapter, io);
  const model = settings.model.value === undefined ? undefined : { written: settings.model.value, sent: adapter.model(settings.model.value) };
  const effort = settings.effort.value === undefined ? {} : adapter.effort(settings.effort.value);
  if (effort.note) note(effort.note);
  const rhino = findRhino({ env: io.env, platform: io.platform, cwd: io.cwd, fs: io.fs, queryRegistry: io.queryRegistry, option: '--resolve' });

  const started = (io.now ?? (() => new Date()))();
  const stamp = recordStamp(started);
  const recordFolder = paths.join(read.folder, RECORD_FOLDER_NAME, stamp);
  const left = read.found.entries.filter((entry) => entry.resolved === null);
  const show = (file) => shownPath(file, read.folder, io.platform);

  // ---- what the records ask ------------------------------------------------------------------
  // The last try of each entry that is left, from the records of earlier runs, and whether it
  // runs, waits until a person asks for a retry, runs again with their notes, or was resolved
  // by hand.
  const fates = planFates(left, read, show, io, paths);
  const toRun = left.filter((entry) => fates.get(entry.number).fate === 'run' || fates.get(entry.number).fate === 'retry');
  const run = { flags, read, settings, adapter, program, model, effort, rhino, started, stamp, recordFolder, left, toRun, fates, show, paths, io, say, note };

  if (flags.dryRun) {
    io.stdout.write(dryRunText(run));
    return read.problems.length > 0 ? EXIT.usage : EXIT.ok;
  }
  if (left.length === 0) {
    say(`Every entry of the report is resolved already (${read.file}). Nothing was started.`);
    return EXIT.ok;
  }
  for (const line of fateLines(left, fates)) say(line);
  if (toRun.length === 0) {
    const marked = markByHandOnly(run);
    const waits = left.length - marked;
    const told = [
      ...(marked > 0 ? [`${marked} ${marked === 1 ? 'was' : 'were'} marked resolved by hand`] : []),
      ...(waits > 0 ? [`${waits} ${waits === 1 ? 'waits' : 'wait'} for notes that ask for a retry`] : []),
    ];
    say(`No entry is left to run: ${told.join(', and ')}. Nothing was started.`);
    return EXIT.ok;
  }
  if (program === null) {
    throw usageError(
      `The AI tool ${adapter.name} was not found on PATH.\n` +
        `Install it, choose another one with --ai-tool, or name its program with ${programVariable(adapter.name)}.`,
    );
  }
  if (rhino.program === null) throw usageError(rhino.message);

  // A tool that is not signed in fails every call. That is found out before Rhino starts.
  const signIn = await checkSignIn({ adapter, program }, { env: io.env, platform: io.platform, startProgram: io.startProgram });
  if (signIn.known && !signIn.signedIn) {
    throw runError(`${adapter.name} is not signed in, so it cannot write the scripts. Nothing was started.\n${signIn.help}`);
  }
  run.reference = loadResolveReference({ fs: io.fs, toolDir: io.toolDir });

  // ---- the record -------------------------------------------------------------------------
  try {
    io.fs.mkdirSync(recordFolder, { recursive: true });
    io.fs.writeFileSync(paths.join(recordFolder, paths.basename(read.file)), read.text, 'utf8');
  } catch (error) {
    throw usageError(`The record of the run could not be started (${recordFolder}): ${error.message}`);
  }
  const book = { file: paths.join(recordFolder, RESOLUTION_FILE_NAME), records: [], stopped: null, keep: null };
  book.keep = () => {
    const text = resolutionText({
      reportName: paths.basename(read.file),
      started,
      settings: {
        aiTool: settings.aiTool.value,
        model: model?.sent,
        effort: effort.value,
        timeout: timeLimitText(settings.timeoutSeconds),
        repairRounds: settings.repairRounds,
        process: settings.process,
      },
      rhino: run.session?.ready?.rhino,
      stopped: book.stopped,
      entries: book.records,
    });
    io.fs.writeFileSync(book.file, text, 'utf8');
  };

  say(`The record of the run, with every prompt and script, is kept in ${recordFolder}`);

  // ---- Ctrl+C -------------------------------------------------------------------------------
  // The first Ctrl+C stops the run at the step it is on: an AI call is stopped (the start
  // of the AI tool sees to that), a wait on Rhino ends, and the record is still written.
  // A second one ends the command at once.
  const signals = io.signals ?? process;
  run.stop = { requested: false };
  const onStop = () => {
    if (run.stop.requested) {
      run.session?.end();
      (io.exit ?? process.exit)(EXIT.failed);
      return;
    }
    run.stop.requested = true;
    say('Stopping the run. Ctrl+C again ends the command at once.');
  };
  signals.on('SIGINT', onStop);
  signals.on('SIGTERM', onStop);
  try {
    return await carryOut(run, book);
  } finally {
    signals.removeListener('SIGINT', onStop);
    signals.removeListener('SIGTERM', onStop);
  }
}

// Starts Rhino, works through the entries, lets Rhino go, and says how the run went.
async function carryOut(run, book) {
  const { flags, read, settings, rhino, started, stamp, recordFolder, left, show, io, say } = run;
  const isStopped = () => run.stop.requested;

  // ---- Rhino ------------------------------------------------------------------------------
  say(`Starting Rhino (${rhino.program}). It works on the parts out of sight, so its window stays empty until the run ends.`);
  const limitMs = settings.timeoutSeconds * 1000;
  const session = await startSession(
    {
      program: rhino.program,
      root: read.root,
      record: recordFolder,
      stamp: backupStamp(started),
      timeoutMs: (settings.timeoutSeconds === NO_TIME_LIMIT ? READY_SECONDS : settings.timeoutSeconds) * 1000,
      isStopped,
    },
    io,
  );
  run.session = session;
  run.limitMs = limitMs;
  if (session.problem) {
    const problem = session.problem;
    book.keep();
    if (problem.interrupted) {
      if (flags.close) session.kill();
      else session.end();
      throw runError(
        `The run was stopped while Rhino was starting (process id ${session.pid}).\n` +
          (flags.close ? 'It was stopped, as --close asks.' : 'It stays open, and its script ends by itself once it has started.'),
      );
    }
    if (problem.notStarted) {
      session.end();
      throw runError(`Rhino could not be started (${rhino.program}): ${problem.notStarted.message}`);
    }
    if (problem.timedOut) {
      const seconds = settings.timeoutSeconds === NO_TIME_LIMIT ? READY_SECONDS : settings.timeoutSeconds;
      if (flags.close) session.kill();
      else session.end();
      throw runError(
        `Rhino did not get ready within ${timeLimitText(seconds)} (process id ${session.pid}).\n` +
          (flags.close ? 'It was stopped, as --close asks.' : 'It is left open, so that you can see what it waits for.'),
      );
    }
    session.end();
    throw runError(problem.unreadable ? `What Rhino wrote when it started could not be read: ${problem.unreadable}.` : 'Rhino ended before its script was ready.');
  }

  // ---- the entries --------------------------------------------------------------------------
  let reportText = read.text;
  let markers = 0;
  let halt = null;
  const done = [];
  try {
    for (const entry of read.found.entries) {
      const record = { number: entry.number, master: entry.masterPath ? show(entry.masterPath) : entry.master.written, section: entry.section, issues: entry.issues.map((issue) => issue.text), tries: 0 };
      book.records.push(record);
      if (entry.resolved !== null) {
        Object.assign(record, { outcome: 'skipped', reason: `resolved before: ${entry.resolved.text}` });
        continue;
      }
      // An entry that waits, or that a person resolved by hand, needs neither Rhino nor the AI.
      const fate = run.fates.get(entry.number);
      if (fate.fate === 'wait') {
        Object.assign(record, { outcome: 'waiting', reason: `its last try, in ${fate.found.record.shown}, ${fate.outcome === 'failed' ? 'failed' : 'could not be done'}` });
        book.keep();
        continue;
      }
      if (fate.fate === 'by-hand') {
        Object.assign(record, { outcome: 'done by hand', reason: `as ${fate.found.record.shown} says` });
        const marker = markerText({ when: (io.now ?? (() => new Date()))(), stamp: fate.found.record.stamp, byHand: true });
        reportText = addMarker(reportText, entry, marker, markers);
        markers += 1;
        writeWhole(read.file, reportText, io.fs);
        book.keep();
        continue;
      }
      if (halt === null && isStopped()) {
        halt = new Halt(STOPPED_TEXT);
        book.stopped = halt.message;
      }
      if (halt !== null) {
        Object.assign(record, { outcome: 'not reached' });
        continue;
      }

      try {
        await resolveEntry(entry, record, done, run);
      } catch (error) {
        if (!(error instanceof Halt) && !(error instanceof ToolError)) throw error;
        halt = error;
        book.stopped = error.message;
        if (record.outcome === undefined) Object.assign(record, { outcome: 'not done', reason: error.message });
      }

      if (record.outcome === 'done' || record.outcome === 'done with hand steps') {
        // The marker goes into the report at once, so that a run that stops later has not lost it.
        const marker = markerText({ when: (io.now ?? (() => new Date()))(), stamp, handSteps: record.outcome !== 'done' });
        reportText = addMarker(reportText, entry, marker, markers);
        markers += 1;
        writeWhole(read.file, reportText, io.fs);
        done.push(`Entry ${entry.number} (${record.master}${record.issues[0] ? `, "${record.issues[0]}"` : ''}): ${record.said.join(' ') || 'done'}`);
      }
      book.keep();
    }
  } finally {
    // ---- stopping ----------------------------------------------------------------------------
    // A Rhino that did not answer is not asked to stop: it would not answer that either.
    if (halt instanceof Halt && halt.rhinoBusy) {
      if (flags.close) session.kill();
      else session.end();
    } else if (session.hasEnded()) {
      session.end();
    } else {
      const ended = await session.stop({ close: flags.close, open: read.found.assembly.path });
      say(ended.closed ? 'Rhino was closed.' : `Rhino stays open with the assembly (process id ${session.pid}).`);
    }
    book.keep();
  }

  // ---- the summary ------------------------------------------------------------------------------
  const count = (...outcomes) => book.records.filter((record) => outcomes.includes(record.outcome)).length;
  const finished = count('done', 'done with hand steps', 'done by hand');
  const waiting = count('waiting');
  const skipped = count('skipped');
  say(
    `Done: ${finished} of ${left.length} ${left.length === 1 ? 'entry' : 'entries'}; ${count('done with hand steps')} with steps left for a person; ` +
      `${left.length - finished - waiting} not done.` +
      `${waiting > 0 ? ` ${waiting} ${waiting === 1 ? 'waits' : 'wait'} for notes that ask for a retry.` : ''}` +
      `${skipped > 0 ? ` ${skipped} ${skipped === 1 ? 'was' : 'were'} resolved before and skipped.` : ''} The record is ${book.file}`,
  );
  io.stdout.write(`${book.file}\n`);
  if (halt !== null) throw runError(halt.message);
  // An entry that waits is not a failure of this run: it waits for a person.
  return finished + waiting === left.length ? EXIT.ok : EXIT.failed;
}

// What a dry run says of an entry that is left, by what its last try and its notes ask.
const FATE_WORDS = {
  run: 'to do',
  retry: 'to do again, with the notes of its last try',
  wait: 'waits until its notes ask for a retry',
  'by-hand': 'resolved by hand: a run marks it so, without the AI',
};

/**
 * Reads the records of the report and gives each entry that is left its last try and what
 * a run does with it: run, wait, retry or by-hand (see fateOf of resolveNotes.mjs).
 *
 * @returns {Map<number, { fate: string, outcome: string, found: object | null }>}
 */
function planFates(left, read, show, io, paths) {
  const records = readRecords(read.folder, { fs: io.fs, paths });
  const fates = new Map();
  for (const entry of left) {
    const master = entry.masterPath ? show(entry.masterPath) : entry.master.written;
    const found = lastTry({ master, issue: entry.issues[0]?.text ?? '' }, records);
    fates.set(entry.number, { ...fateOf(found), found });
  }
  return fates;
}

// The lines a run says first about the entries the records speak of.
function fateLines(left, fates) {
  const lines = [];
  for (const entry of left) {
    const fate = fates.get(entry.number);
    if (fate.fate === 'wait') {
      lines.push(
        `Entry ${entry.number} waits: it ${fate.outcome === 'failed' ? 'failed' : 'could not be done'} in ${fate.found.record.shown}. ` +
          'To try it again, add - retry: true under it there, with what to do differently.',
      );
    } else if (fate.fate === 'by-hand') {
      lines.push(`Entry ${entry.number} was resolved by hand, as ${fate.found.record.shown} says. It is marked resolved, and no AI is asked.`);
    } else if (fate.fate === 'retry') {
      lines.push(`Entry ${entry.number} is tried again: ${fate.found.record.shown} asks for it.`);
    }
  }
  return lines;
}

// Marks the entries a person resolved by hand, when nothing else is left to run. Returns
// how many were marked.
function markByHandOnly(run) {
  const { read, fates, io } = run;
  let text = read.text;
  let added = 0;
  for (const entry of read.found.entries) {
    const fate = entry.resolved === null ? fates.get(entry.number) : null;
    if (fate?.fate !== 'by-hand') continue;
    text = addMarker(text, entry, markerText({ when: (io.now ?? (() => new Date()))(), stamp: fate.found.record.stamp, byHand: true }), added);
    added += 1;
  }
  if (added > 0) writeWhole(read.file, text, io.fs);
  return added;
}

// The pictures the notes and histories of a retry name, copied from the record they are in
// into the record of this run under the same paths, so that the histories carried forward
// still show them. A picture outside that record, or one that is not there, is left out.
function copyNotePictures(retry, run) {
  const { io, paths } = run;
  for (const target of retry.pictureTargets ?? []) {
    const source = paths.resolve(retry.folder, target);
    const relative = paths.relative(retry.folder, source);
    if (relative === '' || relative.startsWith('..') || paths.isAbsolute(relative)) continue;
    const destination = paths.join(run.recordFolder, relative);
    if (exists(destination, io.fs)) continue;
    try {
      io.fs.mkdirSync(paths.dirname(destination), { recursive: true });
      io.fs.copyFileSync(source, destination);
    } catch {
      // A picture that cannot be copied is still in the record it came from.
    }
  }
}

// The parts of a survey by their path from the folder of the report, which is how a record
// keeps them.
function shownParts(surveyed, show) {
  return Object.fromEntries(Object.entries(surveyed ?? {}).map(([file, part]) => [show(file), part]));
}

// Why the run ended when it was stopped between two steps.
const STOPPED_TEXT = 'The run was stopped with Ctrl+C.';

/**
 * A reason to end the run before its last entry: Rhino did not answer, ended, or failed
 * itself, or the run was stopped. `rhinoBusy` is true when Rhino was still at work on a
 * request: it is then let go of, not asked to stop.
 */
class Halt extends Error {
  constructor(message, { rhinoBusy = false } = {}) {
    super(message);
    this.name = 'Halt';
    this.rhinoBusy = rhinoBusy;
  }
}

// One entry: the survey, then a script from the AI and a run of it in Rhino, again after
// each failure for as many rounds as are allowed. A script that gives up (context.cannot
// without final) gets one more round, which asks for another way; a second give-up, or one
// with final, ends the entry. What came of it is written into `record`.
async function resolveEntry(entry, record, done, run) {
  const { read, settings, adapter, program, model, effort, session, io, say, note, show, paths } = run;
  const total = read.found.entries.length;
  const fate = run.fates?.get(entry.number);
  const retry = fate?.fate === 'retry' ? retryContext(fate.found, { reportFolder: read.folder, fs: io.fs, paths }) : null;
  const assembly = read.found.assembly.path;
  Object.assign(record, { said: [], handSteps: [], written: [], placed: [], replaced: [], prompts: [], scripts: [], failures: [], ai: { calls: 0, ms: 0 } });

  say('');
  say(`Entry ${entry.number} of ${total}: ${record.master}, "${record.issues[0] ?? 'no issue is written'}".`);

  const staging = io.fs.mkdtempSync(path.join(io.tmpdir, 'list-modeling-resolve-views-'));
  try {
    // ---- what the entry may touch ---------------------------------------------------------
    // The parts an assembly links can change during a run, so an entry that leaves its
    // affected parts open asks Rhino what the assembly links now.
    let linked = [];
    if (entry.affected.kind === 'unknown') {
      const first = await sendToRhino({ kind: 'survey', assembly, parts: [] }, 'measure the assembly', run);
      linked = unique(first.assembly.placements.filter((placement) => placement.linked !== false && placement.file).map((placement) => placement.file), run);
    }
    const plan = planEntry(entry, linked, run);

    // ---- the survey ---------------------------------------------------------------------------
    say(`Rhino measures the assembly and ${plan.surveyParts.length === 1 ? '1 part' : `${plan.surveyParts.length} parts`}.`);
    const survey = await sendToRhino({ kind: 'survey', assembly, parts: plan.surveyParts, views: { folder: staging, master: entry.masterPath } }, 'measure the models', run);
    if (survey.viewProblem) note(`the views could not be captured, so the AI works from numbers alone: ${lastLine(survey.viewProblem)}`);

    const parts = {
      reference: run.reference,
      reportFolder: read.folder,
      report: { fileName: paths.basename(read.file), text: read.text },
      entry,
      total,
      assemblyPath: assembly,
      survey,
      changeable: plan.changeable,
      others: plan.others,
      newPartFolder: plan.newPartFolder,
      files: adapter.files,
      done,
      process: settings.process,
      platform: io.platform,
    };
    const viewNames = (survey.views ?? []).map((view) => paths.basename(view));

    // ---- a retry: the notes, the pictures beside the views, and what changed since ------------
    if (retry !== null) {
      record.retriedFrom = retry.record;
      record.leftOut = retry.leftOut;
      for (const left of retry.leftOut) note(`a picture of the notes is not sent: ${left.target} (${left.why}).`);
      const pictureFiles = [];
      for (const picture of retry.pictures) {
        const file = paths.join(staging, picture.name);
        try {
          io.fs.copyFileSync(picture.source, file);
        } catch (error) {
          note(`a picture of the notes could not be copied: ${show(picture.source)} (${error.message})`);
          continue;
        }
        pictureFiles.push({ file: adapter.files === 'at-names' ? `@${picture.name}` : adapter.files === 'attached' ? picture.name : file, words: picture.words });
        viewNames.push(picture.name);
      }
      const changes = retry.survey?.parts ? changedSince(retry.survey.parts, shownParts(survey.parts, show)) : null;
      parts.retry = { ...retry, pictureFiles, changes };
      // The notes go on in this record, without the retry line, with the histories they link
      // and their pictures, so that this record holds what a person edits next.
      record.notesUsed = { from: retry.record, notes: retry.notes, histories: retry.histories };
      copyNotePictures(retry, run);
      say(
        `Entry ${entry.number} is tried again with the notes in ${retry.record}` +
          `${pictureFiles.length > 0 ? `, and ${pictureFiles.length} ${pictureFiles.length === 1 ? 'picture' : 'pictures'}` : ''}.`,
      );
    }

    // ---- the tries ------------------------------------------------------------------------------
    const tries = settings.repairRounds + 1;
    let script = null;
    let wrong = [];
    let lastScript = null;
    // Set when the script before gave up and the run asks once more for another way.
    let gaveUp = null;
    let askedAgain = false;
    for (let attempt = 1; attempt <= tries; attempt += 1) {
      record.tries = attempt;
      const prompt = attempt === 1 ? buildResolvePrompt(parts) : buildResolveRepairPrompt({ ...parts, script, wrong, gaveUp });
      gaveUp = null;
      // The prompt is kept before it is sent, so that a call that never ends still leaves
      // what it was asked.
      const promptName = `entry-${entry.number}.try-${attempt}.prompt.md`;
      io.fs.writeFileSync(paths.join(run.recordFolder, promptName), prompt, 'utf8');
      record.prompts.push(promptName);
      // What Rhino measured before the try, which a retry of the entry compares with. The
      // parts go by their path from the folder of the report: no path of this machine.
      io.fs.writeFileSync(
        paths.join(run.recordFolder, `entry-${entry.number}.try-${attempt}.survey.json`),
        `${JSON.stringify({ parts: shownParts(survey.parts, show) }, null, 1)}\n`,
        'utf8',
      );
      say(`Asking ${adapter.name} for a script (try ${attempt} of ${tries}).`);
      await noteInRhino(`Entry ${entry.number} of ${total}: ${adapter.name} is writing a script (try ${attempt} of ${tries}). The terminal shows how long it has worked.`, run);
      if (run.stop.requested) throw new Halt(STOPPED_TEXT);
      const command = adapter.build({ prompt, staging: { folder: staging }, files: viewNames, model: model?.sent, effort: effort.value, extraArgs: extraArguments(io.env, io.platform) });
      const answer = await askAiTool(
        { adapter, program, command, model, timeoutSeconds: settings.timeoutSeconds },
        { env: io.env, platform: io.platform, startProgram: io.startProgram, fs: io.fs, say, waitNotes: io.waitNotes, stallMs: io.stallMs },
      );
      record.ai.calls += 1;
      record.ai.ms += answer.durationMs;
      if (typeof answer.details?.costUsd === 'number') record.ai.costUsd = (record.ai.costUsd ?? 0) + answer.details.costUsd;
      say(answeredText(adapter.name, answer));

      const failed = (texts, shown) => {
        wrong = texts;
        record.failures.push({ try: attempt, text: texts.join('\n\n') });
        say(shown);
      };

      const taken = takeScript(answer.text);
      if (taken.problem) {
        script = null;
        const kept = `entry-${entry.number}.try-${attempt}.answer.md`;
        io.fs.writeFileSync(paths.join(run.recordFolder, kept), answer.text, 'utf8');
        record.scripts.push(kept);
        failed([taken.problem], `The answer held no script. It is kept as ${kept}.`);
        continue;
      }
      script = taken.script;
      // Every script is kept as it comes, under the number of its try.
      lastScript = `entry-${entry.number}.try-${attempt}.py`;
      io.fs.writeFileSync(paths.join(run.recordFolder, lastScript), script, 'utf8');
      record.scripts.push(lastScript);

      const judged = guardScript(script);
      if (!judged.ok) {
        failed([refusedText(judged)], refusedText(judged));
        continue;
      }

      // The script runs from a file named after its entry, which is the name a traceback
      // of it carries.
      const scriptFile = paths.join(session.folder, `entry-${entry.number}.py`);
      io.fs.writeFileSync(scriptFile, script, 'utf8');
      const reply = await sendToRhino(
        { kind: 'entry', entry: entry.number, script: scriptFile, assembly, master: entry.masterPath, parts: plan.requestParts, mayChange: plan.mayChange, newPartFolder: plan.newPartFolder },
        'run the script',
        run,
      );
      record.said = reply.said ?? [];
      record.handSteps = reply.handSteps ?? [];

      if (reply.outcome === 'done') {
        record.outcome = record.handSteps.length > 0 ? 'done with hand steps' : 'done';
        record.written = (reply.written ?? []).map((file) => ({
          path: show(file.path),
          backup: file.backup ? show(file.backup) : '',
          before: reply.changes?.[file.path]?.before,
          after: reply.changes?.[file.path]?.after,
        }));
        record.placed = (reply.placed ?? []).map((placed) => `${show(placed.part)}${placed.layer ? ` on the layer ${placed.layer}` : ''}`);
        record.replaced = (reply.replaced ?? []).map((swap) => `${show(swap.new)} where ${show(swap.old)} was, ${swap.count === 1 ? '1 placement' : `${swap.count} placements`}`);
        say('Rhino ran the script: done.');
        for (const line of record.said) say(`  ${line}`);
        for (const step of record.handSteps) say(`  A step left for a person: ${step}`);
        for (const file of reply.written ?? []) say(file.backup ? `Replaced ${file.path} (backup: ${file.backup}).` : `Made ${file.path}.`);
        break;
      }
      if (reply.outcome === 'cannot') {
        const reason = reply.reason ?? '';
        // One more round, once, when the script did not say that nothing can work.
        if (reply.final !== true && !askedAgain && attempt < tries) {
          askedAgain = true;
          gaveUp = { reason, said: reply.said ?? [] };
          wrong = [`The script gave up: ${reason || 'no reason given'}`];
          record.failures.push({ try: attempt, text: reason || 'no reason given', gaveUp: true });
          say(`Rhino ran the script, which gave up: ${reason || 'no reason given'}. Asking once more for a script that takes another way.`);
          continue;
        }
        Object.assign(record, { outcome: 'could not be done', reason });
        say(`Rhino ran the script, which says the entry cannot be done: ${reason || 'no reason given'}`);
        break;
      }
      const texts = [...(reply.error ? [reply.error] : []), ...(reply.checks ?? []).filter((check) => !(reply.error ?? '').includes(check))];
      // What is said is the error itself, which is the last line of a traceback.
      const told = reply.error ? lastLine(reply.error) : reply.reason || texts[0] || '';
      failed(texts.length > 0 ? texts : [reply.reason || 'The script failed.'], `Rhino ran the script: it failed. ${told}`.trim());
    }

    // The script that ran last is the script of the entry.
    if (lastScript !== null && record.scripts.at(-1) === lastScript) {
      const final = `entry-${entry.number}.py`;
      io.fs.renameSync(paths.join(run.recordFolder, lastScript), paths.join(run.recordFolder, final));
      record.scripts[record.scripts.length - 1] = final;
    }
    if (record.outcome === undefined) {
      // Every try ran and failed. "not done" is kept for a run that was stopped or ended.
      Object.assign(record, { outcome: 'failed', reason: lastLine(wrong[0] ?? '') });
      say(`Entry ${entry.number} failed after ${record.tries} ${record.tries === 1 ? 'try' : 'tries'}. Its scripts are in ${run.recordFolder}`);
    }
  } finally {
    try {
      io.fs.rmSync(staging, { recursive: true, force: true });
    } catch {
      // A folder that stays behind in the temporary folder harms nothing.
    }
  }
}

// Shows a line in the command line of the Rhino of the run, whose window stays empty
// while the parts are worked on out of sight. A note that is not taken in time is let go.
async function noteInRhino(text, run) {
  const answer = await run.session.send({ kind: 'note', text }, run.io.noteWaitMs ?? NOTE_WAIT_MS, { isStopped: () => run.stop.requested });
  return answer.reply !== undefined;
}

// Sends one request to the script in Rhino and returns its reply. A reply that does not
// come, a Rhino that ends and a failure of the script in Rhino itself each end the run.
async function sendToRhino(request, what, run) {
  const { session, settings, flags } = run;
  const answer = await session.send(request, run.limitMs, { isStopped: () => run.stop.requested });
  if (answer.reply) {
    if (answer.reply.ok === false) {
      throw new Halt(`The script in Rhino failed when it was asked to ${what}:\n${indented(answer.reply.problem || 'it gave no reason')}`);
    }
    return answer.reply;
  }
  if (answer.timedOut) {
    throw new Halt(
      `Rhino did not answer within ${timeLimitText(settings.timeoutSeconds)} when it was asked to ${what} (process id ${session.pid}).\n` +
        (flags.close
          ? 'It was stopped, as --close asks. --timeout sets a longer time; none sets no limit.'
          : 'It is left open, so that you can see what it waits for. --timeout sets a longer time; none sets no limit.'),
      { rhinoBusy: true },
    );
  }
  if (answer.interrupted) {
    throw new Halt(
      `The run was stopped while Rhino was asked to ${what} (process id ${session.pid}).\n` +
        (flags.close ? 'It was stopped, as --close asks.' : 'It stays open: it finishes what it does, and then lets go of the run.'),
      { rhinoBusy: true },
    );
  }
  if (answer.unreadable) throw new Halt(`What Rhino answered when it was asked to ${what} could not be read: ${answer.unreadable}.`);
  throw new Halt(`Rhino ended before it answered, when it was asked to ${what}.`);
}

/**
 * What one entry may touch: the parts a script may change, the parts Rhino measures for
 * the prompt, the models beside the master a script can read, and where a new part goes.
 *
 * @param {object} entry an entry as `findPaths` returns it
 * @param {string[]} linked the files the assembly links now; used when the affected parts are not known
 * @param {{ read: object, io: object, paths: object }} run
 */
export function planEntry(entry, linked, run) {
  const { read, io, paths } = run;
  const real = (file) => {
    try {
      return io.fs.realpathSync(file);
    } catch {
      return paths.resolve(file);
    }
  };
  const inside = (file) => isInside(real(file), read.root, paths);
  const isFile = (file) => {
    try {
      return io.fs.statSync(file).isFile();
    } catch {
      return false;
    }
  };

  const master = entry.masterPath;
  const named = entry.parts.map((part) => part.path).filter(Boolean);
  const any = entry.affected.kind === 'unknown';
  const surveyParts = unique([master, ...named, ...(any ? linked.filter(isFile) : [])], run);
  const changeable = surveyParts.filter(inside);

  const folder = paths.dirname(master);
  let beside = [];
  try {
    beside = io.fs
      .readdirSync(folder)
      .filter((name) => /\.3dm$/i.test(name) && !/\.resolving\.3dm$/i.test(name))
      .sort()
      .map((name) => paths.join(folder, name));
  } catch {
    // A folder that cannot be listed names no other model.
  }
  const taken = unique([...surveyParts, read.found.assembly.path], run);
  const fold = (file) => (io.platform === 'linux' ? paths.resolve(file) : paths.resolve(file).toLowerCase());
  const others = beside.filter((file) => !taken.some((other) => fold(other) === fold(file)));

  return {
    surveyParts,
    changeable,
    others,
    newPartFolder: folder,
    mayChange: any ? 'any' : 'named',
    requestParts: surveyParts.map((file) => ({ name: paths.basename(file), path: file, mayChange: changeable.includes(file) })),
  };
}

// The files of a list, each once, whatever the case of its letters on a system that does
// not tell them apart.
function unique(files, { io, paths }) {
  const seen = new Set();
  const kept = [];
  for (const file of files) {
    if (!file) continue;
    const key = io.platform === 'linux' ? paths.resolve(file) : paths.resolve(file).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(file);
  }
  return kept;
}

/**
 * Decides what a resolve run uses. Value by value, the first of these wins: an option on
 * the command line, a setting line of the report, the saved settings, the default. The
 * time limit and the process are never saved. The time limit of a resolve run is none
 * unless one is given, for the AI and for Rhino, and a script that failed goes back to
 * the AI twice.
 *
 * @param {object} sources
 * @param {object} sources.flags the result of `parseCommandLine`
 * @param {Record<string, { value: string, line: number }>} sources.report the settings of the report
 * @param {{ settings: Record<string, string>, file?: string }} sources.saved
 * @param {string} sources.reportFile for messages
 * @param {(name: string) => string | null} sources.findProgram
 * @returns {{ aiTool: object, model: object, effort: object, timeoutSeconds: number, timeoutSource: string,
 *   process: string, processSource: string, repairRounds: number, repairRoundsSource: string, notes: string[] }}
 *   `aiTool`, `model` and `effort` are each `{ value, source }`; a source is flag, report, saved or default
 */
export function settle({ flags, report, saved, reportFile, findProgram }) {
  const notes = [];
  const places = {
    flag: 'on the command line',
    report: `in the report (${reportFile})`,
    saved: saved.file ? `in the saved settings (${saved.file})` : 'in the saved settings',
  };
  // An option that is given but empty means "none for this run": the search stops there.
  const first = (key) => {
    if (flags[key] !== undefined) return { value: flags[key] === '' ? undefined : flags[key], source: 'flag' };
    if (report[key]?.value) return { value: report[key].value, source: 'report' };
    if (saved.settings[key]) return { value: saved.settings[key], source: 'saved' };
    return { value: undefined, source: 'default' };
  };

  const aiTool = first('aiTool');
  if (aiTool.value !== undefined) {
    aiTool.value = parseAiTool(aiTool.value, places[aiTool.source]);
  } else {
    const found = AI_TOOL_NAMES.find((name) => findProgram(name));
    if (!found) {
      throw usageError(
        `No AI command line tool was found. Install one of ${AI_TOOL_NAMES.join(', ')}, ` +
          `or name the one to use with --ai-tool.\n${GETTING_STARTED}`,
      );
    }
    aiTool.value = found;
    aiTool.source = 'default';
    notes.push(`No AI tool is chosen, so the first one found is used: ${found}.`);
  }

  const model = first('model');
  const effort = first('effort');
  if (effort.value !== undefined) effort.value = parseEffort(effort.value, places[effort.source]);

  let timeout = { value: NO_TIME_LIMIT, source: 'default' };
  if (flags.timeoutSeconds !== undefined) {
    timeout = { value: flags.timeoutSeconds, source: 'flag' };
  } else if (report.timeout?.value) {
    const seconds = readTimeLimit(report.timeout.value);
    if (seconds === null) throw usageError(`The timeout "${report.timeout.value}" ${places.report} cannot be used. Write ${TIME_LIMIT_WORDS}.`);
    timeout = { value: seconds, source: 'report' };
  }

  let how = { value: 'none', source: 'default' };
  if (flags.process !== undefined) {
    how = { value: flags.process, source: 'flag' };
  } else if (report.process?.value) {
    const name = readProcess(report.process.value);
    if (name === null) throw usageError(`The process "${report.process.value}" ${places.report} cannot be used. Write ${PROCESS_WORDS}.`);
    how = { value: name, source: 'report' };
  }

  return {
    aiTool,
    model,
    effort,
    timeoutSeconds: timeout.value,
    timeoutSource: timeout.source,
    process: how.value,
    processSource: how.source,
    repairRounds: flags.repairRounds ?? DEFAULTS.resolveRepairRounds,
    repairRoundsSource: flags.repairRounds === undefined ? 'default' : 'flag',
    notes,
  };
}

// Where a value of a resolve run came from, in words.
function sourceWords(source) {
  switch (source) {
    case 'flag':
      return 'from the command line';
    case 'report':
      return 'from the report';
    case 'saved':
      return 'from the saved settings';
    default:
      return 'the default of a resolve run';
  }
}

// What a dry run prints: everything a run would do, and the prompt of the first entry
// that is left, with a mark where Rhino would have measured the models.
function dryRunText(run) {
  const { flags, read, settings, adapter, program, model, effort, rhino, stamp, recordFolder, left, show, paths, io } = run;
  const choice = (entry, sent) => (entry.value === undefined ? "the AI tool's own default" : `${sent ?? entry.value} (${sourceWords(entry.source)})`);
  const lines = ['Dry run: Rhino is not started, no AI tool is asked and nothing is written.', ''];

  lines.push(`Report:   ${read.file}`, `Folder:   ${read.folder}`, '          A run writes only inside this folder.');
  lines.push(`Assembly: ${read.found.assembly.path ?? (read.found.assembly.written === '' ? 'not named' : `${read.found.assembly.written} (not found)`)}`);

  const backupOf = (file) => {
    const folder = paths.join(paths.dirname(file), '.backup');
    const { name, ext } = paths.parse(file);
    const date = backupStamp(run.started);
    let candidate = paths.join(folder, `${name}-${date}${ext}`);
    for (let count = 2; exists(candidate, io.fs); count += 1) candidate = paths.join(folder, `${name}-${date}-${count}${ext}`);
    return candidate;
  };

  for (const entry of read.found.entries) {
    const issue = entry.issues[0]?.text;
    const fate = entry.resolved === null ? run.fates.get(entry.number) : null;
    lines.push('', `Entry ${entry.number} (line ${entry.line})${entry.section === '' ? '' : `, section "${entry.section}"`}: ${entry.resolved === null ? FATE_WORDS[fate.fate] : 'resolved already, skipped'}`);
    lines.push(`  master:   ${entry.masterPath ? show(entry.masterPath) : `${entry.master.written || 'not written'}${entry.resolved === null ? ' (not found)' : ''}`}`);
    if (issue) lines.push(`  issue:    ${issue}`);
    if (entry.resolved !== null) {
      lines.push(`  resolved: ${entry.resolved.text}`);
      continue;
    }
    if (fate.found) lines.push(`  last try: ${fate.found.record.shown}, entry ${fate.found.section.number}: ${fate.outcome}`);
    if (fate.fate === 'wait' || fate.fate === 'by-hand') continue;

    const kinds = [];
    for (const part of entry.parts) kinds.push(part.path ? `${part.written}, found in ${part.place} as ${show(part.path)}` : `${part.written} (not found)`);
    for (const add of entry.affected.adds) kinds.push(`a new part: ${add.words}`);
    if (entry.affected.kind === 'unknown') kinds.push('not known: the AI looks through every part of the assembly');
    if (kinds.length === 0) kinds.push(entry.affected.written ? 'none' : 'none (not written)');
    lines.push(`  affected: ${kinds[0]}`, ...kinds.slice(1).map((kind) => `            ${kind}`));

    const files = [entry.masterPath, ...entry.parts.map((part) => part.path), read.found.assembly.path].filter(Boolean);
    if (files.length > 0) {
      lines.push('  could be replaced, each after a backup:');
      for (const file of unique(files, run)) lines.push(`    ${show(file)}  (backup: ${show(backupOf(file))})`);
      if (entry.affected.kind === 'unknown') lines.push('    and any other part of the assembly that lies inside the folder');
    }
  }

  if (read.problems.length > 0) {
    lines.push('', `${read.problems.length === 1 ? 'A problem stops' : `${read.problems.length} problems stop`} a real run before anything is started, with exit code ${EXIT.usage}:`);
    for (const problem of read.problems) lines.push(`  ${problem}`);
  }

  lines.push(
    '',
    `AI tool:  ${settings.aiTool.value} (${sourceWords(settings.aiTool.source)})`,
    ...(program === null ? [`          ${adapter.name} was not found on PATH: a real run would stop before Rhino is started.`] : []),
    `Model:    ${choice(settings.model, model?.sent)}`,
    `Effort:   ${choice(settings.effort, effort.value)}`,
    `Timeout:  ${timeLimitText(settings.timeoutSeconds)} (${sourceWords(settings.timeoutSource)}), for each AI call and each wait on Rhino`,
    `Repair:   ${settings.repairRounds} ${settings.repairRounds === 1 ? 'round' : 'rounds'} (${sourceWords(settings.repairRoundsSource)}): a script that failed goes back to the AI that often; one that gave up, once, for another way`,
    `Process:  ${settings.process} (${sourceWords(settings.processSource)})`,
    'Solids:   yes, prompts/procedures.md, the ways to change solids, is sent with every entry',
    'Fit text: yes, prompts/fit.md is sent with every entry',
  );
  if (rhino.program === null) {
    lines.push('Rhino:    not found: a real run stops before anything is started.', ...rhino.message.split('\n').map((line) => `          ${line}`));
  } else {
    lines.push(
      `Rhino:    ${rhino.program} (${rhinoSourceText(rhino.source)})`,
      `Command:  ${sessionCommand(rhino.program, io).line}`,
      `          The script finds its folder of requests through ${SESSION_VARIABLE}.`,
    );
  }
  lines.push(
    `Close:    ${flags.close ? 'Rhino is closed when the last entry is done' : 'Rhino stays open and shows the assembly when the last entry is done'}`,
    `Record:   ${paths.join(recordFolder, RESOLUTION_FILE_NAME)}`,
    `          A real run names the folder after the moment it starts; ${stamp} is now.`,
  );

  const firstLeft = run.toRun.find((entry) => entry.masterPath !== null);
  if (left.length === 0) {
    lines.push('', 'Every entry of the report is resolved already: a real run starts nothing.');
  } else if (run.toRun.length === 0) {
    lines.push('', 'Every entry that is left waits for notes or was resolved by hand: a real run marks those and starts nothing.');
  } else if (firstLeft === undefined || read.found.assembly.path === null) {
    lines.push('', 'No prompt is shown: the assembly or the master of the first entry was not found.');
  } else {
    const linked = unique((read.found.links ?? []).map((link) => link.path).filter(Boolean), run);
    const plan = planEntry(firstLeft, linked, run);
    const fate = run.fates.get(firstLeft.number);
    const retry = fate.fate === 'retry' ? retryContext(fate.found, { reportFolder: read.folder, fs: io.fs, paths }) : null;
    const prompt = buildResolvePrompt({
      retry: retry && { ...retry, pictureFiles: retry.pictures.map((picture) => ({ file: show(picture.source), words: picture.words })), changes: undefined },
      reference: loadResolveReference({ fs: io.fs, toolDir: io.toolDir }),
      reportFolder: read.folder,
      report: { fileName: paths.basename(read.file), text: read.text },
      entry: firstLeft,
      total: read.found.entries.length,
      assemblyPath: read.found.assembly.path,
      survey: null,
      changeable: plan.changeable,
      others: plan.others,
      newPartFolder: plan.newPartFolder,
      files: adapter.files,
      done: [],
      process: settings.process,
      platform: io.platform,
    });
    const command = adapter.build({ prompt, staging: { folder: '<a folder for the views>' }, files: [], model: model?.sent, effort: effort.value, extraArgs: extraArguments(io.env, io.platform) });
    lines.push(
      '',
      `Asked:    ${commandLine(program ?? adapter.programs[0], command.args)}`,
      '          It gets the prompt on standard input, once for each try of each entry.',
      '',
      `The prompt of entry ${firstLeft.number}, the first one left to do (${prompt.length} characters before Rhino fills in):`,
      DRY_RUN_RULE,
      prompt.trimEnd(),
      DRY_RUN_RULE,
    );
  }
  return `${lines.join('\n')}\n`;
}

/**
 * Finds and reads a report, looks for the files it names and checks what a run would
 * write. A report that is not found is a wrong call. What is wrong inside a report is
 * returned, every problem at once, each with its line where it has one.
 *
 * @param {string} written what --resolve was given: a folder, a report file, or nothing
 *   for the current folder
 * @param {object} io the machine of the run
 * @returns {Promise<{ file: string, folder: string, text: string, report: object, found: object,
 *   root: string, notes: string[], problems: string[] }>} `report` is the result of
 *   `parseReport`, `found` the result of `findPaths`, and `root` the real path of the folder
 *   a run may write in
 */
export async function readReport(written, io) {
  const paths = io.platform === 'win32' ? path.win32 : path.posix;
  const file = locateReport(written, io, paths);
  const folder = paths.dirname(file);

  let text;
  try {
    text = io.fs.readFileSync(file, 'utf8');
  } catch (error) {
    throw usageError(`The report could not be read (${file}): ${error.message}`);
  }

  const report = parseReport(text);
  const fileName = paths.basename(file);
  const notes = report.notes.map((note) => `${fileName}, ${note}`);

  // The assembly's links are read with a package that may not be installed. Without it a
  // part is still found by its path; only a bare name that is nowhere else stays unfound.
  let rhino = null;
  let rhinoProblem = '';
  const linksOf = (assembly) => {
    if (rhino === null) throw new Error(rhinoProblem);
    return readAssemblyLinks(io.fs.readFileSync(assembly), rhino);
  };
  try {
    rhino = await loadRhino3dm({ importModule: io.importModule, nodeVersion: io.nodeVersion, toolDir: io.toolDir ?? TOOL_DIR, file: fileName });
  } catch (error) {
    if (!(error instanceof ToolError)) throw error;
    rhinoProblem = `reading a Rhino model needs the package rhino3dm and Node.js 22 or later. Run "npm install" in ${io.toolDir ?? TOOL_DIR}`;
  }

  const found = findPaths(report, { fs: io.fs, reportFolder: folder, cwd: io.cwd, homedir: io.homedir, platform: io.platform, linksOf });
  notes.push(...found.notes);
  for (const entry of report.entries) {
    if (entry.resolved !== null) notes.push(`entry ${entry.number} (line ${entry.line}) is resolved already and is skipped.`);
  }

  const left = found.entries.filter((entry) => entry.resolved === null);
  // With nothing left to do, nothing would be written, so nothing can be in the way.
  const writes = checkWrites(left.length > 0 ? found : { ...found, assembly: { ...found.assembly, path: null }, entries: [] }, { fs: io.fs, reportFolder: folder, platform: io.platform });

  const problems = [...problemLines([...report.problems, ...found.problems].sort((one, two) => one.line - two.line)), ...problemLines(writes.problems)];
  return { file, folder, text, report, found, root: writes.root, notes, problems };
}

/**
 * The problems of a report as the message of a wrong call.
 *
 * @param {{ file: string, problems: string[] }} read the result of `readReport`
 * @returns {string}
 */
export function problemsText({ file, problems }) {
  const count = problems.length === 1 ? 'a problem' : `${problems.length} problems`;
  return `The report has ${count} (${file}):\n${problems.map((line) => `  ${line}`).join('\n')}`;
}

// The report file of a call: the file that is named, the report of the folder that is
// named, or the report of the current folder when --resolve stands alone.
function locateReport(written, io, paths) {
  if (written === '') {
    const here = paths.join(io.cwd, REPORT_FILE_NAME);
    if (kindOf(here, io.fs) !== 'file') {
      throw usageError(`--resolve needs a report: ${USAGE.resolve}. This folder has no ${REPORT_FILE_NAME}.\n${HOW_TO_MAKE_ONE}`);
    }
    return here;
  }

  const target = resolvePath(written, io.cwd, io);
  switch (kindOf(target, io.fs)) {
    case 'folder': {
      const file = paths.join(target, REPORT_FILE_NAME);
      if (kindOf(file, io.fs) !== 'file') throw usageError(`The folder has no ${REPORT_FILE_NAME}: ${target}\n${HOW_TO_MAKE_ONE}`);
      return file;
    }
    case 'file':
      if (paths.extname(target).toLowerCase() !== '.md') {
        throw usageError(`--resolve takes a folder that holds an ${REPORT_FILE_NAME}, or a .md file, and this is neither: ${target}`);
      }
      return target;
    default:
      throw usageError(`The report was not found: ${target}\n--resolve takes a folder that holds an ${REPORT_FILE_NAME}, or the report file itself.`);
  }
}

const HOW_TO_MAKE_ONE = `Make one with: ${USAGE.assemblyReport}`;

// Everything but the choice of the AI, the limits, --close and --dry-run belongs to another job.
function refuseOtherOptions(flags) {
  const others = [];
  if (flags.images.length > 0) others.push(flags.images.length === 1 ? 'an image' : 'images');
  if (flags.config !== undefined) others.push('--config');
  if (flags.assemble !== undefined) others.push('--assemble');
  if (flags.listFile !== undefined) others.push('--list-file');
  if (flags.prompt !== undefined) others.push('--prompt');
  if (!flags.check) others.push('--no-check');
  if (others.length === 0) return;

  const named = others.length === 1 ? others[0] : `${others.slice(0, -1).join(', ')} and ${others.at(-1)}`;
  throw usageError(
    `--resolve does not go with ${named}.\n` +
      'It takes a folder or a report file, and beside it only --ai-tool, --model, --effort, --timeout, --process, --repair-rounds, --close and --dry-run.\n' +
      `Usage: ${USAGE.resolve}`,
  );
}

// One line that says the AI tool is done, with what it reports of itself.
function answeredText(name, answer) {
  const seconds = Math.max(1, Math.round(answer.durationMs / 1000));
  const facts = [];
  const details = answer.details ?? {};
  if (details.models?.length > 0) facts.push(details.models.join(' and '));
  if (typeof details.turns === 'number') facts.push(details.turns === 1 ? '1 turn' : `${details.turns} turns`);
  if (typeof details.costUsd === 'number') facts.push(`$${details.costUsd.toFixed(4)}`);
  return `${name} answered after ${seconds} ${seconds === 1 ? 'second' : 'seconds'}${facts.length > 0 ? ` (${facts.join(', ')})` : ''}.`;
}

// Writes a file beside its name and moves it over itself, so it is never half written.
function writeWhole(file, text, fs) {
  fs.writeFileSync(`${file}.part`, text, 'utf8');
  fs.renameSync(`${file}.part`, file);
}

function lastLine(text) {
  const lines = String(text).trim().split(/\r?\n/);
  return lines[lines.length - 1] ?? '';
}

// Each line two spaces in. An empty line stays empty.
function indented(lines) {
  return lines
    .split(/\r?\n/)
    .map((line) => (line === '' ? '' : `  ${line}`))
    .join('\n');
}

function exists(target, fs) {
  try {
    fs.statSync(target);
    return true;
  } catch {
    return false;
  }
}

// "file", "folder", or "none" when there is nothing of that name.
function kindOf(target, fs) {
  try {
    return fs.statSync(target).isDirectory() ? 'folder' : 'file';
  } catch {
    return 'none';
  }
}
