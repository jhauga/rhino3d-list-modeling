// --resolve: carries out the entries of an assembly report.
//
// The report is read first, every file it names is looked for, and what a run would write
// is checked. Everything that is wrong is listed at once, before anything is started.
// Then one Rhino is started for the whole run. For each entry that is not resolved yet,
// Rhino measures the assembly and the parts and builds the list each part starts from, the
// AI tool answers with lists, and each list is checked: ListCheck, a build in Rhino out of
// sight, a comparison with the part, and the parts placed together. What failed goes back
// to the AI for another try; lists that pass are written into the output folder. No part
// is changed. The run keeps a record of itself beside the report, and marks each finished
// entry in the report with the lists it wrote.

import path from 'node:path';

import { REPORT_FILE_NAME, checkOutputs, checkWrites, findBase, findPaths, parseReport, problemLines, scriptPath } from './assemblyReport.mjs';
import { checkList, judgeMaterials, locateChecker } from './check.mjs';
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
  defaultMaterial,
  parseAiTool,
  parseEffort,
  readProcess,
  readTimeLimit,
  resolvePath,
  timeLimitText,
} from './resolve.mjs';
import { changedSince, fateOf, lastTry, readRecords, retryContext } from './resolveNotes.mjs';
import { judgeBuild, judgeCompare, judgePlace, readResolveAnswer } from './resolveAnswer.mjs';
import { ARCHIVE_FOLDER_NAME, applyReset, lockedText, planReset, resetReportText, withStatus } from './resolveArchive.mjs';
import { earlierLists, frozenCopyPath, listFileName, listsWritten, outputFolder } from './resolveLists.mjs';
import { scriptCommand, scriptFile, scriptLines as scriptLineList, scriptText } from './resolveScript.mjs';
import { SIZE_ISSUE, planSizeSteps, quoteAllowed, stepEntry, stepPairs, stepText } from './resolveSize.mjs';
import { assemblyMayChange, buildResolvePrompt, buildResolveRepairPrompt, loadResolveReference, shownPath } from './resolvePrompt.mjs';
import { RECORD_FOLDER_NAME, RESOLUTION_FILE_NAME, addMarker, markerText, minuteText, recordStamp, resolutionText } from './resolveRecord.mjs';
import { SESSION_VARIABLE, findRhino, openInPlainRhino, rhinoSourceText } from './rhino.mjs';
import { backupStamp, sessionCommand, startSession } from './rhinoSession.mjs';
import { adapterFor, askAiTool, checkSignIn, commandLine, extraArguments, locateProgram, programVariable, refusedText, startWaitNotes } from './tools/index.mjs';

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
  let read = await readReport(flags.resolve, io);
  read.notes.forEach(note);
  if (flags.dryRun) {
    for (const problem of read.listProblems) note(`${problem} A real run stops on it.`);
  } else if (read.problems.length > 0 || read.listProblems.length > 0) {
    throw usageError(problemsText({ file: read.file, problems: [...read.problems, ...read.listProblems] }));
  }

  // ---- what the run uses ------------------------------------------------------------------
  const settings = settle({ flags, report: read.report.settings, saved, reportFile: read.file, findProgram: io.findProgram });
  settings.notes.forEach(note);
  const processProblem = sizingProblem(read.report, settings);
  if (processProblem !== null) {
    if (!flags.dryRun) throw usageError(problemsText({ file: read.file, problems: [processProblem] }));
    read.problems.push(processProblem);
  }
  useDefaultMaterial(read, settings.process);

  // ---- the status of the report --------------------------------------------------------------
  // resolved starts nothing. reset first moves what earlier runs wrote into .archive, and the
  // run goes on with the report as the reset leaves it, with no record of an earlier run.
  const status = read.report.settings.status;
  if (status?.value === 'resolved' && !flags.dryRun) {
    say(
      `The report says status: resolved (line ${status.line} of ${read.file}). Nothing was started. ` +
        'Write "- status: reset" there to start over, or "- status: open" to do what is left.',
    );
    return EXIT.ok;
  }
  let reset = null;
  if (status?.value === 'reset') {
    reset = await startOver(read, { flags, io, paths, say });
    read = reset.read;
    useDefaultMaterial(read, settings.process);
    if (processProblem !== null) read.problems.push(processProblem);
  }

  const adapter = adapterFor(settings.aiTool.value);
  const program = locateProgram(adapter, io);
  const model = settings.model.value === undefined ? undefined : { written: settings.model.value, sent: adapter.model(settings.model.value) };
  const effort = settings.effort.value === undefined ? {} : adapter.effort(settings.effort.value);
  if (effort.note) note(effort.note);
  const rhino = findRhino({ env: io.env, platform: io.platform, cwd: io.cwd, fs: io.fs, queryRegistry: io.queryRegistry, option: '--resolve' });
  // Every list is read by the parser before Rhino builds it: a resolve run needs the checker.
  const checker = locateChecker({ findProgram: io.findProgram, fs: io.fs, toolDir: io.toolDir ?? TOOL_DIR, checkerDll: io.checkerDll });

  const started = (io.now ?? (() => new Date()))();
  const stamp = recordStamp(started);
  // Every path of the run starts at the folder of path: the report's path line, or its own folder.
  const base = read.base.folder;
  const recordFolder = paths.join(base, RECORD_FOLDER_NAME, stamp);
  const left = read.found.entries.filter((entry) => entry.resolved === null);
  const show = (file) => shownPath(file, base, io.platform);

  // ---- what the records ask ------------------------------------------------------------------
  // The last try of each entry that is left, from the records of earlier runs, and whether it
  // runs, waits until a person asks for a retry, runs again with their notes, or was resolved
  // by hand. The records also say which list files this tool wrote.
  // After a reset there is no record of an earlier run (a dry run reads none, as a real run will find none).
  const records = reset ? [] : readRecords(base, { fs: io.fs, paths });
  const fates = planFates(left, records, show);
  const toRun = left.filter((entry) => fates.get(entry.number).fate === 'run' || fates.get(entry.number).fate === 'retry');
  const output = outputFolder(read.found.output, io.cwd, read.base);
  const run = {
    flags, read, settings, adapter, program, model, effort, rhino, checker, output, started, stamp, recordFolder, left, toRun, fates, show, paths, io, say, note, reset,
    // The name each part's list has in this run, the list files earlier runs wrote, the lists
    // written so far, the placements measured before a change, and the frozen copies written
    // for the entry at hand.
    records,
    listNames: new Map(), toolWritten: listsWritten(records, { base, paths }), written: new Map(), baselines: new Map(), frozenWritten: [], frozenByPath: new Map(), preview: null, pendingPreview: null,
  };

  if (flags.dryRun) {
    io.stdout.write(dryRunText(run));
    return read.problems.length > 0 ? EXIT.usage : EXIT.ok;
  }
  // A report that sizes printed parts runs its size loop even with no entry left.
  const sizing = read.found.sizing !== null && read.found.sizing !== undefined;
  if (left.length === 0 && !sizing) {
    say(`Every entry of the report is resolved already (${read.file}). Nothing was started.`);
    if (markStatus(read.file, 'resolved', io)) say('The report now says status: resolved.');
    return EXIT.ok;
  }
  for (const line of fateLines(left, fates)) say(line);
  if (toRun.length === 0 && !sizing) {
    const marked = markByHandOnly(run);
    const waits = left.length - marked;
    const told = [
      ...(marked > 0 ? [`${marked} ${marked === 1 ? 'was' : 'were'} marked resolved by hand`] : []),
      ...(waits > 0 ? [`${waits} ${waits === 1 ? 'waits' : 'wait'} for notes that ask for a retry`] : []),
    ];
    say(`No entry is left to run: ${told.join(', and ')}. Nothing was started.`);
    if (waits === 0 && markStatus(read.file, 'resolved', io)) say('The report now says status: resolved.');
    return EXIT.ok;
  }
  if (program === null) {
    throw usageError(
      `The AI tool ${adapter.name} was not found on PATH.\n` +
        `Install it, choose another one with --ai-tool, or name its program with ${programVariable(adapter.name)}.`,
    );
  }
  if (rhino.program === null) throw usageError(rhino.message);
  if (!checker.ok) throw usageError(`${checker.note.replace(/^The list is not checked: /, 'The lists cannot be checked: ')}
A resolve run reads every list with the parser before Rhino builds it.`);

  // A tool that is not signed in fails every call. That is found out before Rhino starts.
  const signIn = await checkSignIn({ adapter, program }, { env: io.env, platform: io.platform, startProgram: io.startProgram });
  if (signIn.known && !signIn.signedIn) {
    throw runError(`${adapter.name} is not signed in, so it cannot write the lists. Nothing was started.\n${signIn.help}`);
  }
  run.reference = loadResolveReference({ fs: io.fs, toolDir: io.toolDir, materials: settings.createMaterials });
  // A size loop stages the 3d-printing skill for the AI; a copy without it stops here.
  if (sizing) skillTexts(run);

  // ---- the record -------------------------------------------------------------------------
  try {
    io.fs.mkdirSync(recordFolder, { recursive: true });
    // The report as it was read, before a reset took its resolved lines out.
    io.fs.writeFileSync(paths.join(recordFolder, paths.basename(read.file)), read.textBefore ?? read.text, 'utf8');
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
      output: outputWords(output, read, run),
      reset: run.reset ? (run.reset.moved ?? []).map((move) => ({ from: show(move.from), to: show(move.to) })) : null,
      script: run.scriptWritten ?? '',
      order: run.order ?? null,
      time: run.order ? timeText(run, book) : '',
      stopped: book.stopped,
      entries: book.records,
    });
    io.fs.writeFileSync(book.file, text, 'utf8');
  };

  say(`The record of the run, with every prompt and answer, is kept in ${recordFolder}`);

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
  const sizing = Boolean(read.found.sizing);

  // ---- Rhino ------------------------------------------------------------------------------
  say(`Starting Rhino (${rhino.program}). It reads the parts and builds the lists out of sight, so its window stays empty until the run ends.`);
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
  if (session.ready?.pluginLoaded === false) {
    await session.stop({ close: true });
    throw runError(`${session.ready.pluginProblem || 'The List Modeling plugin is not loaded in Rhino.'} A resolve run builds every list with it.`);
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
        const marker = markerText({ when: (io.now ?? (() => new Date()))(), stamp, handSteps: record.outcome !== 'done', lists: record.listNames });
        reportText = addMarker(reportText, entry, marker, markers);
        markers += 1;
        writeWhole(read.file, reportText, io.fs);
        done.push(`Entry ${entry.number} (${record.master}${record.issues[0] ? `, "${record.issues[0]}"` : ''}): ${record.said.join(' ') || 'done'} Lists: ${record.listNames.join(', ')}.`);
      }
      book.keep();
    }

    // ---- the size loop ------------------------------------------------------------------------
    if (read.found.sizing && halt === null) {
      if (isStopped()) {
        halt = new Halt(STOPPED_TEXT);
      } else {
        try {
          halt = await sizeLoop(run, book, done);
        } catch (error) {
          if (!(error instanceof Halt) && !(error instanceof ToolError)) throw error;
          halt = error;
        }
      }
      if (halt !== null) book.stopped = halt.message;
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
      // The Rhino the run worked in was started with its script, which a Rhino it starts in
      // turn would get too (see plainRhinoCommand), so it is closed. Without --close a plain
      // Rhino shows the assembly as the new lists build it, a preview, or the assembly as it
      // is. No part was changed either way.
      const ended = await session.stop({ close: true });
      if (flags.close) {
        say(ended.closed ? 'Rhino was closed.' : `Rhino did not close (process id ${session.pid}).`);
      } else {
        const shown = run.preview ?? read.found.assembly.path;
        const words = run.preview ? 'a preview of the assembly as the new lists build it' : 'the assembly';
        const plain = shown ? openInPlainRhino(rhino.program, shown, io) : { pid: undefined, problem: 'the report names no assembly' };
        say(
          plain.problem
            ? `The Rhino the run worked in was closed, and a Rhino to show ${words} could not be started: ${plain.problem}.`
            : `The Rhino the run worked in was closed. A new Rhino opens ${words} (process id ${plain.pid}); no part was changed.`,
        );
      }
    }
    book.keep();
  }

  // ---- the summary ------------------------------------------------------------------------------
  const count = (...outcomes) => book.records.filter((record) => outcomes.includes(record.outcome)).length;
  const finished = count('done', 'done with hand steps', 'done by hand');
  const waiting = count('waiting');
  const skipped = count('skipped');
  const written = book.records.flatMap((record) => record.listNames ?? []);
  // The entries left and, in a size loop, its steps.
  const counted = left.length + (run.stepCount ?? 0);
  const what = sizing ? `${counted === 1 ? 'entry or step' : 'entries and steps'}` : left.length === 1 ? 'entry' : 'entries';
  if (run.order) say(`Time: ${timeText(run, book)}.`);
  say(
    `Done: ${finished} of ${counted} ${what}; ${count('done with hand steps')} with steps left for a person; ` +
      `${counted - finished - waiting} not done.` +
      `${waiting > 0 ? ` ${waiting} ${waiting === 1 ? 'waits' : 'wait'} for notes that ask for a retry.` : ''}` +
      `${skipped > 0 ? ` ${skipped} ${skipped === 1 ? 'was' : 'were'} resolved before and skipped.` : ''}` +
      `${written.length > 0 ? ` Lists written to ${run.output}: ${[...new Set(written)].join(', ')}.` : ' No list was written.'} The record is ${book.file}`,
  );
  // A report with a status line says resolved once everything in it is done.
  if (halt === null && finished + skipped === book.records.length && markStatus(read.file, 'resolved', io)) say('The report now says status: resolved.');
  // script: true: a script that rebuilds the parts from their lists, named in the last lines.
  if (read.script) writeScript(run, book);
  io.stdout.write(`${book.file}\n`);
  if (halt !== null) throw runError(halt.message);
  // An entry that waits is not a failure of this run: it waits for a person.
  return finished + waiting === counted ? EXIT.ok : EXIT.failed;
}

// How long Rhino and the AI worked in the whole run, for a size loop.
function timeText(run, book) {
  const aiMs = book.records.reduce((sum, record) => sum + (record.ai?.ms ?? 0), 0);
  return `Rhino worked ${secondsText((run.rhinoMs ?? 0) / 1000)}, ${run.adapter.name} ${secondsText(aiMs / 1000)}`;
}

/**
 * The size loop of a report with do: 3d-printing, after its entries. Rhino measures once which
 * part surrounds which and which parts touch (the order request); each part to size is then
 * one step, from the outside in, through the same survey, tries and checks as an entry, with
 * the steps before it as context. Rhino's time and the AI's are told for each step.
 *
 * @returns {Promise<Halt | ToolError | null>} what stopped the loop, or null
 */
async function sizeLoop(run, book, done) {
  const { read, say, show, paths, adapter } = run;
  const sizing = read.found.sizing;
  say('');
  say('The size loop: Rhino measures which part surrounds which, and which parts touch, once for the whole loop.');
  const measure = sizing.form === 'all' ? [] : sizing.parts.filter((part) => part.path).map((part) => part.path);
  const order = await sendToRhino({ kind: 'order', assembly: read.found.assembly.path, measure }, 'measure which part surrounds which', run);
  const planned = planSizeSteps(sizing, order, { keyOf: (file) => realKey(file, run), inRunTerms: (file) => inRunTerms(file, run), show, paths });
  run.neighbors = new Map(planned.steps.map((step) => [step.part.key, step.neighbors]));
  run.order = { steps: planned.steps.map((step) => `${step.number}. ${step.part.written} (${step.part.material})`), notes: planned.notes, shares: planned.shares };
  run.stepCount = planned.steps.length;
  run.sizedOrder = planned.steps.map((step) => step.part.path);
  for (const line of planned.notes) run.note(line);
  say(
    planned.steps.length === 0
      ? `No part to size was found among the parts the assembly places (Rhino took ${secondsText(order.seconds ?? 0)}).`
      : `The order, from the outside in: ${run.order.steps.join(', ')} (Rhino took ${secondsText(order.seconds ?? 0)}).`,
  );
  book.keep();

  const entries = planned.steps.map((step) => stepEntry(step, ''));
  run.stepFates = planFates(entries, run.records ?? [], show);
  for (const line of fateLines(entries, run.stepFates)) say(line);
  const postProcessOf = new Map(planned.steps.map((step) => [step.part.key, step.postProcess]));
  const earlier = [];
  let halt = null;
  for (const step of planned.steps) {
    const entry = stepEntry(step, stepText(step, { earlier, postProcessOf, units: order.units ?? 'inches' }));
    const names = (relation) => step.neighbors.filter((one) => one.relations.includes(relation)).map((one) => `${one.written} (${one.printed ? one.material : 'bought'})`);
    const record = {
      number: step.number,
      kind: 'step',
      material: step.part.material,
      master: show(step.part.path),
      section: '',
      issues: [SIZE_ISSUE],
      tries: 0,
      around: names('around'),
      inside: names('inside'),
      touching: step.neighbors
        .filter((one) => one.relations.includes('touching') || one.relations.includes('overlapping'))
        .map((one) => `${one.written} (${one.overlap ? 'overlapping' : 'touching'})`),
    };
    book.records.push(record);
    const fate = run.stepFates.get(step.number);
    if (fate.fate === 'wait') {
      Object.assign(record, { outcome: 'waiting', reason: `its last try, in ${fate.found.record.shown}, ${fate.outcome === 'failed' ? 'failed' : 'could not be done'}` });
      book.keep();
      continue;
    }
    if (fate.fate === 'by-hand') {
      Object.assign(record, { outcome: 'done by hand', reason: `as ${fate.found.record.shown} says` });
      book.keep();
      continue;
    }
    if (halt === null && run.stop.requested) halt = new Halt(STOPPED_TEXT);
    if (halt !== null) {
      Object.assign(record, { outcome: 'not reached' });
      continue;
    }

    const rhinoBefore = run.rhinoMs ?? 0;
    const requestsBefore = (run.rhinoRequests ?? []).length;
    try {
      await resolveEntry(entry, record, done, run);
    } catch (error) {
      if (!(error instanceof Halt) && !(error instanceof ToolError)) throw error;
      halt = error;
      if (record.outcome === undefined) Object.assign(record, { outcome: 'not done', reason: error.message });
    }
    const rhinoMs = (run.rhinoMs ?? 0) - rhinoBefore;
    record.time = `Rhino ${secondsText(rhinoMs / 1000)}, ${adapter.name} ${secondsText((record.ai?.ms ?? 0) / 1000)}`;
    // Each request of the step, with how long Rhino took for it.
    record.rhinoRequests = (run.rhinoRequests ?? []).slice(requestsBefore).map((one) => `${one.what}: ${secondsText(one.ms / 1000)}`);
    say(`Rhino worked ${secondsText(rhinoMs / 1000)} on this step, ${adapter.name} ${secondsText((record.ai?.ms ?? 0) / 1000)}.`);
    if (record.outcome === 'done' || record.outcome === 'done with hand steps') {
      earlier.push({ number: step.number, part: step.part.written, said: record.said ?? [], changed: record.listNames ?? [] });
      done.push(`Step ${step.number} (${record.master}, sized in ${step.part.material}): ${(record.said ?? []).join(' ') || 'done'} Lists: ${(record.listNames ?? []).join(', ')}.`);
    }
    book.keep();
  }
  return halt;
}

// The neighbor of a step an answer names: by its path as the prompt shows it, or by its file
// name when that is enough. Null when it names none.
function neighborFor(step, written, show) {
  const wanted = written.trim().replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
  const byPath = step.neighbors.find((one) => show(one.path).toLowerCase() === wanted);
  if (byPath) return byPath.path;
  const byName = step.neighbors.filter((one) => path.basename(one.path).toLowerCase() === path.posix.basename(wanted));
  return byName.length === 1 ? byName[0].path : null;
}

/**
 * script: true. Writes the script that rebuilds each part from its list (resolveScript.mjs):
 * the lists of this run, and the newest list earlier runs since the last reset wrote for any
 * other part, when it is still there. Without any list there is no script, only a note. A
 * file of the script's name that this tool did not write is left alone, and the script takes
 * the next free -1 name. The record names the script, so that a later reset finds it.
 */
function writeScript(run, book) {
  const { read, io, paths, say, note } = run;
  const script = read.script;
  if (script.file === null) return;
  const base = baseOf(read);
  const same = (first, second) => fileKey(first, run) === fileKey(second, run);
  const lists = [...run.written.values()].map((one) => ({ list: paths.resolve(run.output, one.name), model: one.part }));
  for (const earlier of earlierLists(run.records ?? [], { base, paths })) {
    if (!exists(earlier.list, io.fs) || lists.some((one) => same(one.model, earlier.part))) continue;
    lists.push({ list: earlier.list, model: earlier.part });
  }
  if (lists.length === 0) {
    note('the report asks for a script, and no list was written, so no script was written.');
    return;
  }

  const { file, moved } = scriptFile(script.file, { fs: io.fs, platform: io.platform });
  if (moved) note(`${script.file} is there and was not written by this tool, so it is left as it is; the script is ${file}.`);
  const windows = io.platform === 'win32';
  if ((script.kind === 'cmd') !== windows) {
    note(`the script is a ${script.kind === 'cmd' ? 'batch file for cmd' : 'shell script for sh'}, and this machine runs ${windows ? 'batch files' : 'shell scripts'}; it is written all the same.`);
  }
  const command = scriptCommand({ findProgram: io.findProgram, toolDir: io.toolDir ?? TOOL_DIR, platform: io.platform });
  const lines = scriptLineList(lists, { sized: run.sizedOrder ?? [], assembly: read.found.assembly.path }, { folder: paths.dirname(file), kind: script.kind, platform: io.platform });
  const text = scriptText({ kind: script.kind, name: paths.basename(file), lines, command: command.words, written: minuteText(run.started), report: paths.basename(read.file) });
  io.fs.mkdirSync(paths.dirname(file), { recursive: true });
  writeWhole(file, text, io.fs);
  if (script.kind === 'sh') {
    try {
      io.fs.chmodSync(file, 0o755);
    } catch {
      // A system without the mode bits runs it with sh all the same.
    }
  }
  run.scriptWritten = shownPath(file, base, io.platform);
  book.keep();
  say(
    `The script ${file} rebuilds ${lines.length === 1 ? 'the part' : `the ${lines.length} parts`} from their lists, each after a copy into .backup beside it. ` +
      `Run it with: ${script.kind === 'cmd' ? `"${file}"` : `sh "${file}"`}`,
  );
}

// Seconds in words: "40 seconds", "3 minutes", "1 hour 5 minutes".
function secondsText(seconds) {
  const whole = Math.round(Number(seconds) || 0);
  if (whole < 120) return `${whole} ${whole === 1 ? 'second' : 'seconds'}`;
  const minutes = Math.round(whole / 60);
  if (minutes < 120) return `${minutes} minutes`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `${hours} ${hours === 1 ? 'hour' : 'hours'}${rest > 0 ? ` ${rest} ${rest === 1 ? 'minute' : 'minutes'}` : ''}`;
}

/**
 * status: reset. The report as the reset leaves it is read first: in a dry run it is what
 * the run shows, beside what would move; in a real run nothing moves when it has a problem or
 * Rhino has a file open that would move. Then what earlier runs wrote moves into .archive,
 * and the report is written without the resolved lines this tool wrote, with status: open.
 *
 * @returns {Promise<{ read: object, plan: object, moved: Array<{ from: string, to: string }> | null }>}
 *   `read` is the report as the reset leaves it, with `textBefore`, the text as it was read;
 *   `moved` is null in a dry run
 */
async function startOver(read, { flags, io, paths, say }) {
  const base = baseOf(read);
  const records = readRecords(base, { fs: io.fs, paths });
  const plan = planReset({ base, report: read.file, records }, { fs: io.fs, platform: io.platform });
  const text = resetReportText(read.text, read.report);
  const after = await readReport(flags.resolve, io, { text });
  after.textBefore = read.text;
  const shown = (file) => shownPath(file, base, io.platform);

  if (flags.dryRun) {
    for (const lock of plan.locks) after.problems.push(`status: reset cannot start while Rhino has a file open that it would move: ${lock} is there.`);
    return { read: after, plan, moved: null, shown };
  }
  if (after.problems.length > 0 || after.listProblems.length > 0) {
    throw usageError(`${problemsText({ file: read.file, problems: [...after.problems, ...after.listProblems] })}\nThese are the problems of the report as status: reset would leave it. Nothing was moved.`);
  }
  if (plan.locks.length > 0) throw usageError(lockedText(plan.locks));

  const moved = applyReset(plan, io);
  writeWhole(read.file, text, io.fs);
  if (moved.length === 0) {
    say('status: reset: nothing earlier runs wrote was there to move. The report now says status: open.');
  } else {
    say(`status: reset: what earlier runs wrote moved into ${paths.join(base, ARCHIVE_FOLDER_NAME)}. The report now says status: open.`);
    for (const move of moved) say(`  ${shown(move.from)} -> ${shown(move.to)}`);
  }
  for (const one of plan.left) say(`  left where it is: ${shown(one.file)} (${one.why})`);
  return { read: after, plan, moved, shown };
}

/**
 * Writes a status into the status line of a report, as the file is now. A report without a
 * status line gets none.
 *
 * @param {string} file the report
 * @param {'open' | 'resolved'} value
 * @param {object} io
 * @returns {boolean} whether the line was changed
 */
function markStatus(file, value, io) {
  let text;
  try {
    text = io.fs.readFileSync(file, 'utf8');
  } catch {
    return false;
  }
  const status = parseReport(text).settings.status;
  if (status === undefined || status.value === value) return false;
  writeWhole(file, withStatus(text, status.line, value), io.fs);
  return true;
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
function planFates(left, records, show) {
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
        `${labelOf(entry)} waits: it ${fate.outcome === 'failed' ? 'failed' : 'could not be done'} in ${fate.found.record.shown}. ` +
          'To try it again, add - retry: true under it there, with what to do differently.',
      );
    } else if (fate.fate === 'by-hand') {
      lines.push(`${labelOf(entry)} was resolved by hand, as ${fate.found.record.shown} says. It is marked resolved, and no AI is asked.`);
    } else if (fate.fate === 'retry') {
      lines.push(`${labelOf(entry)} is tried again: ${fate.found.record.shown} asks for it.`);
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

// One entry: the survey, which builds each part's starting list, then lists from the AI,
// checked in Rhino, again after each failed check for as many rounds as are allowed. An
// answer that gives up gets one more round, which asks for another way; a second give-up
// ends the entry. Only lists that pass every check are written. What came of it is written
// into `record`.
async function resolveEntry(entry, record, done, run) {
  const { read, settings, adapter, program, model, effort, io, say, note, show, paths } = run;
  const step = entry.kind === 'step';
  const total = step ? entry.step.total : read.found.entries.length;
  const fate = (step ? run.stepFates : run.fates)?.get(entry.number);
  const retry = fate?.fate === 'retry' ? retryContext(fate.found, { reportFolder: baseOf(read), fs: io.fs, paths }) : null;
  const assembly = read.found.assembly.path;
  const builtFolder = paths.join(run.recordFolder, 'built', slugOf(entry));
  Object.assign(record, {
    said: [], handSteps: [], starting: [], lists: [], listNames: [], checks: [], fits: [], frozen: [], prompts: [], answers: [], failures: [], notes: [],
    ai: { calls: 0, ms: 0 }, built: `built/${slugOf(entry)}/`,
  });

  say('');
  say(`${labelOf(entry)} of ${total}: ${record.master}, "${record.issues[0] ?? 'no issue is written'}".`);

  const staging = io.fs.mkdtempSync(path.join(io.tmpdir, 'list-modeling-resolve-views-'));
  try {
    // ---- what the entry may touch ---------------------------------------------------------
    // The parts an assembly links can change during a run, so an entry that leaves its
    // affected parts open asks Rhino what the assembly links now.
    let linked = [];
    if (entry.affected.kind === 'unknown') {
      const first = await sendToRhino({ kind: 'survey', assembly, parts: [], coverage: false }, 'measure the assembly', run);
      linked = unique(first.assembly.placements.filter((placement) => placement.linked !== false && placement.file).map((placement) => placement.file), run);
    }
    const plan = planEntry(entry, linked, run);

    // ---- the survey: the parts, their starting lists and what those build -------------------
    const lists = {};
    for (const [file, list] of plan.reportLists) {
      try {
        lists[file] = { text: io.fs.readFileSync(list.path, 'utf8'), folder: paths.dirname(list.path) };
      } catch (error) {
        note(`the list ${list.written} could not be read, so ${show(file)} starts from the list it carries: ${error.message}`);
      }
    }
    const measured = plan.surveyParts.filter((file) => exists(file, io.fs));
    say(`Rhino measures the assembly and ${measured.length === 1 ? '1 part' : `${measured.length} parts`}, and builds the list each part starts from.`);
    const survey = await sendToRhino(
      {
        kind: 'survey', assembly, parts: measured, lists, coverage: true, coverageFolder: paths.join(builtFolder, 'coverage'), views: { folder: staging, master: exists(entry.masterPath, io.fs) ? entry.masterPath : null },
        // Only a run that makes render materials asks which ones each part has.
        ...(settings.createMaterials ? { materials: true } : {}),
      },
      'measure the models and build their lists',
      run,
    );
    if (survey.viewProblem) note(`the views could not be captured, so the AI works from numbers alone: ${lastLine(survey.viewProblem)}`);

    const starting = {};
    const coverage = {};
    for (const file of plan.changeable) {
      const earlier = run.written.get(fileKey(file, run));
      if (earlier) {
        starting[file] = { source: 'earlier', text: earlier.text };
        coverage[file] = { build: { errors: [] }, compare: { objects: [] } };
        record.starting.push(`${show(file)}: the list ${earlier.name}, which an earlier entry of this run wrote`);
        continue;
      }
      const part = survey.parts?.[file];
      const list = part?.list ?? { source: 'none', text: '' };
      starting[file] = { source: list.source, text: list.text ?? '' };
      record.starting.push(startingWords(show(file), list, part?.coverage));
    }
    const frozen = await frozenSuggestions(plan.changeable, survey, coverage, run);

    // The lists of the parts this entry does not change, for the AI to open when a change reaches them.
    const otherLists = [];
    for (const file of measured) {
      if (plan.changeable.some((other) => sameFile(other, file, run))) continue;
      const text = survey.parts?.[file]?.list?.text ?? '';
      if (!text.trim()) continue;
      const name = `${paths.basename(file, paths.extname(file))}.list.md`;
      io.fs.writeFileSync(paths.join(staging, name), text, 'utf8');
      otherLists.push({ part: show(file), file: adapter.files === 'at-names' ? `@${name}` : adapter.files === 'attached' ? name : paths.join(staging, name), name });
    }

    // A size step: the files of the 3d-printing skill, staged for the AI to read.
    const skillFiles = [];
    if (step) {
      for (const one of skillTexts(run)) {
        io.fs.writeFileSync(paths.join(staging, one.staged), one.text, 'utf8');
        skillFiles.push({ name: one.name, staged: one.staged, file: adapter.files === 'at-names' ? `@${one.staged}` : adapter.files === 'attached' ? one.staged : paths.join(staging, one.staged) });
      }
    }

    const parts = {
      reference: run.reference,
      reportFolder: baseOf(read),
      report: { fileName: paths.basename(read.file), text: read.text },
      goal: read.report.settings.goal?.value ?? '',
      printed: read.report.settings.printedParts,
      entry,
      total,
      assemblyPath: assembly,
      masterOutside: plan.masterOutside,
      survey,
      changeable: plan.changeable,
      starting,
      coverage,
      frozen,
      otherLists,
      skillFiles,
      newPartFolder: plan.newPartFolder,
      files: adapter.files,
      done,
      process: settings.process,
      platform: io.platform,
    };
    const viewNames = [...(survey.views ?? []).map((view) => paths.basename(view)), ...otherLists.map((list) => list.name), ...skillFiles.map((one) => one.staged)];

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
      record.notesUsed = { from: retry.record, notes: retry.notes, histories: retry.histories };
      copyNotePictures(retry, run);
      say(`${labelOf(entry)} is tried again with the notes in ${retry.record}${pictureFiles.length > 0 ? `, and ${pictureFiles.length} ${pictureFiles.length === 1 ? 'picture' : 'pictures'}` : ''}.`);
    }

    // ---- the tries ------------------------------------------------------------------------------
    const tries = settings.repairRounds + 1;
    let wrong = [];
    let lastAnswer = '';
    let extraViews = [];
    // Set when the answer before gave up and the run asks once more for another way.
    let gaveUp = null;
    let askedAgain = false;
    for (let attempt = 1; attempt <= tries; attempt += 1) {
      record.tries = attempt;
      const prompt = attempt === 1 ? buildResolvePrompt(parts) : buildResolveRepairPrompt({ ...parts, answer: lastAnswer, wrong, gaveUp, extraViews });
      gaveUp = null;
      // The prompt is kept before it is sent, so that a call that never ends still leaves
      // what it was asked.
      const promptName = `${slugOf(entry)}.try-${attempt}.prompt.md`;
      io.fs.writeFileSync(paths.join(run.recordFolder, promptName), prompt, 'utf8');
      record.prompts.push(promptName);
      // What Rhino measured before the try, which a retry of the entry compares with. The
      // parts go by their path from the folder of the report: no path of this machine.
      io.fs.writeFileSync(paths.join(run.recordFolder, `${slugOf(entry)}.try-${attempt}.survey.json`), `${JSON.stringify({ parts: shownParts(survey.parts, show) }, null, 1)}\n`, 'utf8');
      say(`Asking ${adapter.name} for the lists (try ${attempt} of ${tries}).`);
      await noteInRhino(`${labelOf(entry)} of ${total}: ${adapter.name} is writing the lists (try ${attempt} of ${tries}). The terminal shows how long it has worked.`, run);
      if (run.stop.requested) throw new Halt(STOPPED_TEXT);
      const files = [...viewNames, ...extraViews.map((view) => paths.basename(view))];
      const command = adapter.build({ prompt, staging: { folder: staging }, files, model: model?.sent, effort: effort.value, extraArgs: extraArguments(io.env, io.platform) });
      const answer = await askAiTool(
        { adapter, program, command, model, timeoutSeconds: settings.timeoutSeconds },
        { env: io.env, platform: io.platform, startProgram: io.startProgram, fs: io.fs, say, waitNotes: io.waitNotes, stallMs: io.stallMs },
      );
      record.ai.calls += 1;
      record.ai.ms += answer.durationMs;
      if (typeof answer.details?.costUsd === 'number') record.ai.costUsd = (record.ai.costUsd ?? 0) + answer.details.costUsd;
      say(answeredText(adapter.name, answer));
      const refused = refusedText(adapter.name, answer.details, show);
      if (refused) {
        say(refused);
        record.notes.push(`try ${attempt}: ${refused}`);
      }

      lastAnswer = answer.text;
      const answerName = `${slugOf(entry)}.try-${attempt}.answer.md`;
      io.fs.writeFileSync(paths.join(run.recordFolder, answerName), answer.text, 'utf8');
      record.answers.push(answerName);

      // A step's answer may also name its neighbors, in a fit or a leave-out: bought parts too.
      const partFor = step ? (written) => plan.partFor(written) ?? neighborFor(entry.step, written, show) : plan.partFor;
      const taken = readResolveAnswer(answer.text, { listFor: plan.listFor, partFor, show, leaveOut: step });
      // What the AI said is kept from every try; the steps it leaves only from the one whose lists are written.
      record.said = taken.said;

      if (taken.cannot !== null) {
        const reason = taken.cannot;
        // One more round, once, when there is a round left.
        if (!askedAgain && attempt < tries) {
          askedAgain = true;
          gaveUp = { reason, said: taken.said };
          wrong = [`The answer gave up: ${reason || 'no reason given'}`];
          record.failures.push({ try: attempt, text: reason || 'no reason given', gaveUp: true });
          say(`The answer gives up: ${reason || 'no reason given'}. Asking once more for another way.`);
          continue;
        }
        Object.assign(record, { outcome: 'could not be done', reason });
        say(`The answer says the entry cannot be done: ${reason || 'no reason given'}`);
        break;
      }

      const checked = await checkAnswer(taken, { entry, attempt, plan, builtFolder, staging, survey, record }, run);
      record.checks = checked.lines;
      record.fits = checked.fits;
      if (checked.problems.length === 0) {
        record.handSteps = [...taken.handSteps];
        writeLists(taken, checked, { entry, plan, record }, run);
        record.outcome = record.handSteps.length > 0 ? 'done with hand steps' : 'done';
        say(`The lists passed every check: ${record.listNames.join(', ')}, written to ${run.output}.`);
        for (const line of record.said) say(`  ${line}`);
        for (const step of record.handSteps) say(`  A step left for a person: ${step}`);
        break;
      }
      wrong = checked.problems;
      extraViews = checked.views;
      record.failures.push({ try: attempt, text: checked.problems.join('\n\n') });
      say(`The lists failed ${checked.problems.length === 1 ? 'a check' : `${checked.problems.length} checks`}: ${firstLine(checked.problems[0])}`);
    }

    if (record.outcome === undefined) {
      // Every try was checked and failed. "not done" is kept for a run that was stopped or ended.
      Object.assign(record, { outcome: 'failed', reason: firstLine(wrong[0] ?? '') });
      record.lists.push(`not written: the last try still failed its checks (see "what went wrong" below)`);
      say(`${labelOf(entry)} failed after ${record.tries} ${record.tries === 1 ? 'try' : 'tries'}. Its answers and what was built are in ${run.recordFolder}`);
    }
  } finally {
    try {
      io.fs.rmSync(staging, { recursive: true, force: true });
    } catch {
      // A folder that stays behind in the temporary folder harms nothing.
    }
  }
}

/**
 * The checks of one answer, in order, each only when the ones before passed: its form, the
 * frozen copies it imports, ListCheck, a build in Rhino, the comparison of each built part
 * with the part it replaces, and the parts placed together with their overlaps and fits.
 *
 * @returns {Promise<{ problems: string[], lines: string[], fits: string[], views: string[], built: Map<string, string> }>}
 */
async function checkAnswer(taken, { entry, attempt, plan, builtFolder, staging, survey, record = {} }, run) {
  const { io, paths, show } = run;
  const lines = [];
  const built = new Map();
  const result = (problems, more = {}) => ({ problems, lines, fits: [], views: [], built, ...more });

  if (taken.problems.length > 0) {
    lines.push(`form: ${taken.problems.length === 1 ? '1 problem' : `${taken.problems.length} problems`}`);
    return result(taken.problems);
  }
  lines.push('form: passed');

  // ---- frozen copies the lists import ---------------------------------------------------------
  // A frozen copy lies beside the part it comes from, where the part's list finds it. A file
  // there under the name the copy was given is the same as the object (frozenSuggestions saw
  // to it), so it is used as it is.
  for (const list of taken.lists) {
    for (const wanted of keptImports(list.text)) {
      const target = paths.join(importBase(list.part, run), ...wanted.split('/'));
      const suggestion = (run.frozenByPath ?? new Map()).get(fileKey(target, run));
      if (!suggestion || run.frozenWritten.some((line) => line.startsWith(`${wanted}: `))) continue;
      if (exists(target, io.fs)) {
        run.frozenWritten.push(`${wanted}: ${suggestion.object} of ${show(suggestion.part)}, there already and the same as the part's, used as it is`);
        continue;
      }
      await sendToRhino({ kind: 'freeze', part: suggestion.part, object: { name: suggestion.name, layer: suggestion.layer }, out: target }, 'write a frozen copy', run);
      run.frozenWritten.push(`${wanted}: ${suggestion.object} of ${show(suggestion.part)}, alone, where it is`);
    }
  }

  // Each part a list of this run builds (an earlier entry's list, or one of this answer) is
  // imported by the checks as the model built from that list: a person builds the parts from
  // their lists before an assembly list places them, and an Import centers a part by its box,
  // so a part that grows on one side lands where its new box puts it. A new part, which has
  // no model yet, can only be imported so.
  const assemblyPath = run.read.found.assembly.path;
  const tryFolder = paths.join(builtFolder, `try-${attempt}`);
  const outs = new Map(taken.lists.map((list) => [fileKey(list.part, run), paths.join(tryFolder, `${paths.basename(list.part, paths.extname(list.part))}.3dm`)]));
  const earlierStandIns = new Map();
  for (const [key, written] of run.written) if (written.built && !written.assembly) earlierStandIns.set(key, written.built);
  const drawn = new Map(earlierStandIns);
  for (const list of taken.lists) if (!sameFile(list.part, assemblyPath, run)) drawn.set(fileKey(list.part, run), outs.get(fileKey(list.part, run)));

  // ---- ListCheck --------------------------------------------------------------------------------
  const problems = [];
  const notFound = /^Import: "(.+)" was not found\.$/;
  for (const list of taken.lists) {
    const base = importBase(list.part, run);
    const read = await checkList(list.text, run.checker, { startProgram: io.startProgram, env: io.env, platform: io.platform }, { baseFolder: base });
    if (!read.ok) throw new Halt(`${read.note} A resolve run cannot go on without the checker.`);
    // With create-materials, a list also owes the materials it sets, as in a List From Image run.
    const check = run.settings.createMaterials ? judgeMaterials(read) : read;
    const errors = check.errors.filter((error) => {
      const missing = notFound.exec(error.message);
      return !(missing && drawn.has(fileKey(missing[1], run)));
    });
    if (errors.length > 0) {
      // A finding of the whole list, such as one that declares no material, has no line.
      const described = errors.map((error) => `- ${error.line > 0 ? `line ${error.line}: ` : ''}${error.message}${missingFileHint(notFound.exec(error.message)?.[1], list.part, { survey, plan }, run)}`);
      problems.push(`The parser found ${errors.length === 1 ? 'an error' : `${errors.length} errors`} in the list of ${show(list.part)}:\n${described.join('\n')}`);
    }
  }
  lines.push(problems.length === 0 ? 'ListCheck: passed' : `ListCheck: ${problems.length === 1 ? '1 list' : `${problems.length} lists`} with errors`);
  if (problems.length > 0) return result(problems);

  // ---- the build ----------------------------------------------------------------------------------
  // A list that imports a drawn part is built after the others, so the model it imports is there.
  const assemblyUnits = survey.assembly?.units ?? 'inches';
  const staged = taken.lists.map((list) => ({ list, ...withDrawnModels(list.text, drawn, run, importBase(list.part, run)) }));
  const order = [...staged.filter((item) => item.replaced.size === 0), ...staged.filter((item) => item.replaced.size > 0)];
  const items = order.map(({ list, text }) => {
    const out = outs.get(fileKey(list.part, run));
    built.set(fileKey(list.part, run), out);
    const like = exists(list.part, io.fs) ? list.part : null;
    return { name: paths.basename(list.part), text, baseFolder: importBase(list.part, run), out, ...(like ? { like } : { units: assemblyUnits }) };
  });
  const buildReply = await sendToRhino({ kind: 'build', items }, 'build the lists', run);
  taken.lists.forEach((list) => {
    const one = buildReply.built?.[order.findIndex((item) => item.list === list)] ?? { errors: ['Rhino gave no answer for this list'], objects: [] };
    problems.push(...judgeBuild(one, show(list.part)));
    lines.push(`build of ${show(list.part)}: ${(one.objects ?? []).length} objects${one.errors?.length ? `, ${one.errors.length} errors` : ''}${one.warnings?.length ? `, ${one.warnings.length} warnings` : ''}`);
  });
  if (problems.length > 0) return result(problems);

  // ---- the comparison with the parts --------------------------------------------------------------
  const pairs = [];
  for (const list of taken.lists) {
    const earlier = run.written.get(fileKey(list.part, run));
    const part = earlier?.built ?? plan.compareWith(list.part);
    if (!part) continue;
    // What the built list is compared with, in the words of the record.
    const against = earlier?.built ? 'the list an earlier entry wrote' : sameFile(part, list.part, run) ? 'the part' : `the part it is drawn from, ${show(part)}`;
    pairs.push({ list, against, pair: { part, built: built.get(fileKey(list.part, run)) } });
  }
  const differing = [];
  if (pairs.length > 0) {
    const reply = await sendToRhino({ kind: 'compare', pairs: pairs.map((item) => item.pair) }, 'compare the built parts with the parts', run);
    pairs.forEach(({ list, against, pair }, index) => {
      const compared = reply.compared?.[index];
      if (!compared) return;
      const judged = judgeCompare(compared, taken.said, show(list.part));
      problems.push(...judged.problems);
      if (judged.problems.length > 0) differing.push(pair);
      const counts = Object.entries(compared.counts ?? {}).map(([status, count]) => `${count} ${status}`).join(', ');
      lines.push(`compare ${show(list.part)} with ${against}: ${counts || 'nothing to compare'}${judged.changed.length ? `; changed on purpose: ${judged.changed.join(', ')}` : ''}`);
    });
  }

  // ---- a size step: the objects left out of the checks -----------------------------------------------
  // Each leave-out must quote a line of the report that allows it; the place checks then
  // measure only the pairs the step touches, with those objects taken out.
  let stepMeasure = {};
  if (entry.kind === 'step') {
    const refused = (taken.leaveOut ?? []).filter((left) => !quoteAllowed(left.quote, entry.step));
    for (const left of refused) {
      problems.push(`The leave-out "${left.line}" quotes words that no line of the report for this step holds. A leave-out must quote the note that allows it, word for word.`);
    }
    if (problems.length > 0) return result(problems);
    const leaveOut = [];
    for (const left of taken.leaveOut ?? []) {
      const kept = leaveOut.find((one) => sameFile(one.part, left.part, run));
      if (kept) kept.objects.push(left.object);
      else leaveOut.push({ part: left.part, objects: [left.object] });
    }
    const changedParts = taken.lists.map((list) => list.part).filter((file) => !sameFile(file, run.read.found.assembly.path, run));
    stepMeasure = { pairs: stepPairs(changedParts, run.neighbors ?? new Map(), (file) => realKey(file, run)), ...(leaveOut.length > 0 ? { leaveOut } : {}) };
    record.leftOutOfChecks = (taken.leaveOut ?? []).map((left) => `${show(left.part)}: ${left.object}, as "${left.quote}" allows`);
  }

  // ---- the parts placed together ------------------------------------------------------------------
  let fits = [];
  if (problems.length === 0 && assemblyPlaces(run)) {
    // The parts as they are now: the assembly list an earlier entry wrote, or the assembly
    // with the parts earlier entries changed swapped in where they sit.
    const earlierAssembly = run.written.get(fileKey(assemblyPath, run)) ?? null;
    const earlierSwaps = {};
    for (const [, written] of run.written) if (written.part && written.built && !written.assembly) earlierSwaps[written.part] = written.built;
    const answerAssembly = staged.find((item) => sameFile(item.list.part, assemblyPath, run)) ?? null;
    const assemblyBase = importBase(assemblyPath, run);
    const placing = answerAssembly ?? (earlierAssembly ? withDrawnModels(earlierAssembly.text, drawn, run, assemblyBase) : null);
    const placedByList = placing ? placing.replaced : new Set();

    const swap = { ...earlierSwaps };
    const add = [];
    const measure = [];
    for (const list of taken.lists) {
      if (sameFile(list.part, assemblyPath, run)) continue;
      const key = fileKey(list.part, run);
      if (placedByList.has(key)) {
        measure.push(built.get(key));
      } else if (plan.isNew(list.part)) {
        // A new part the assembly list does not import goes where it was drawn.
        add.push(built.get(key));
        measure.push(built.get(key));
      } else {
        swap[list.part] = built.get(key);
        measure.push(list.part);
      }
    }
    // A part is named in a fit by the file it is placed from.
    const asPlaced = (file) => {
      const key = fileKey(file, run);
      if (placedByList.has(key)) return drawn.get(key) ?? file;
      return plan.isNew(file) ? built.get(key) ?? file : file;
    };
    const fitRequest = taken.fits.map((fit) => ({ line: fit.line, a: asPlaced(fit.a), b: asPlaced(fit.b), kind: fit.kind, amount: fit.amountMm }));

    // An assembly list of the answer may move any part, so every part is measured.
    const measureAll = answerAssembly !== null;

    // The baseline measures the same parts, as they are before this answer.
    const baseMeasure = taken.lists
      .filter((list) => !sameFile(list.part, assemblyPath, run) && !plan.isNew(list.part))
      .map((list) => (earlierAssembly ? earlierStandIns.get(fileKey(list.part, run)) ?? list.part : list.part));
    const baseKey = JSON.stringify([measureAll, ...[...baseMeasure].sort(), stepMeasure]);
    if (!run.baselines.has(baseKey)) {
      const baseline = earlierAssembly
        ? { assemblyList: { text: withDrawnModels(earlierAssembly.text, earlierStandIns, run, assemblyBase).text, baseFolder: assemblyBase, like: assemblyPath } }
        : { assembly: assemblyPath, swap: earlierSwaps };
      const asked = { kind: 'place', ...baseline, measure: baseMeasure, ...(measureAll ? { measureAll } : {}), ...stepMeasure, baseline: true };
      run.baselines.set(baseKey, await sendToRhino(asked, 'place the parts as they are', run));
    }
    const before = run.baselines.get(baseKey);
    const assemblyList = placing
      ? { text: placing.text, baseFolder: assemblyBase, like: assemblyPath, ...(answerAssembly ? { out: built.get(fileKey(assemblyPath, run)) } : {}) }
      : null;
    const after = await sendToRhino(
      { kind: 'place', ...(assemblyList ? { assemblyList } : { assembly: assemblyPath }), swap, add: add.filter(Boolean), measure, ...(measureAll ? { measureAll } : {}), ...stepMeasure, fits: fitRequest },
      'place the built parts',
      run,
    );
    const judged = judgePlace(after, before, taken.fits, show);
    problems.push(...judged.problems);
    for (const left of after.leftOut ?? []) {
      if (left.objects === 0) problems.push(`The leave-out of ${show(left.part)} names "${left.object}", and the part has no object of that name or on that layer. Name it as the parts section or the assembly section gives it.`);
    }
    fits = judged.measured.map((fit) => `${fit.line}: ${fit.gapMm === null ? 'not measured' : `measured ${Math.round(fit.gapMm * 1000) / 1000} mm`}${fit.met ? '' : ' (not met)'}`);
    const overlaps = (after.overlaps ?? []).filter((pair) => pair.overlap).length;
    const why = [judged.wereThere ? `${judged.wereThere} there before this change` : '', judged.declared ? `${judged.declared} a declared grip or press fit` : ''].filter(Boolean);
    const counted = judged.problems.length ? `, ${judged.problems.length} ${judged.problems.length === 1 ? 'problem' : 'problems'}` : '';
    lines.push(`placed together: ${overlaps === 0 ? 'no overlap' : `${overlaps} ${overlaps === 1 ? 'overlap' : 'overlaps'}${why.length ? ` (${why.join(', ')})` : ''}`}${counted}`);
    if (answerAssembly) run.pendingPreview = assemblyList.out;
  }

  // ---- views for the next try ------------------------------------------------------------------------
  let views = [];
  if (problems.length > 0 && differing.length > 0) {
    try {
      const reply = await sendToRhino(
        { kind: 'views', items: differing.map((pair, index) => ({ part: pair.part, built: pair.built, folder: staging, prefix: `try-${attempt}-${index + 1}-beside`, names: ['perspective', 'front'] })) },
        'capture the built parts beside the parts',
        run,
      );
      views = reply.views ?? [];
    } catch (error) {
      if (!(error instanceof Halt)) throw error;
      run.note(`the views of the built parts could not be captured: ${firstLine(error.message)}`);
    }
  }
  return { problems, lines, fits, views, built };
}

/**
 * A list as the checks build it: each import line that names a part with no model yet imports
 * the model built from that part's list instead, by its full path.
 *
 * @param {string} text the list
 * @param {Map<string, string>} drawn the file key of each part with no model yet, and its built model
 * @param {object} run
 * @param {string} base where the list's relative Import paths start: the folder of its model
 * @returns {{ text: string, replaced: Set<string> }} the list to build, and the parts its imports were turned to
 */
function withDrawnModels(text, drawn, run, base) {
  const replaced = new Set();
  if (drawn.size === 0) return { text, replaced };
  const staged = text.split('\n').map((line) => {
    const match = /^(\s*-\s*Import:\s*)(.*?)\s*$/i.exec(line);
    if (!match) return line;
    const written = match[2].replace(/^"(.*)"$/, '$1').trim();
    if (!written) return line;
    const key = fileKey(run.paths.resolve(base, written), run);
    if (!drawn.has(key)) return line;
    replaced.add(key);
    return `${match[1]}"${drawn.get(key)}"`;
  });
  return { text: staged.join('\n'), replaced };
}

// Writes the lists of an answer that passed every check into the output folder, each under
// the name its part has in this run, and a copy of each into the record.
function writeLists(taken, checked, { entry, plan, record }, run) {
  const { io, paths, show } = run;
  io.fs.mkdirSync(run.output, { recursive: true });
  for (const list of taken.lists) {
    // A name is a path from the output folder: a list file the report names may lie elsewhere under path.
    const name = listFileName(list.part, { folder: run.output, names: run.listNames, fs: io.fs, paths, named: run.read.found.output.parts, written: run.toolWritten });
    const file = paths.resolve(run.output, name);
    io.fs.mkdirSync(paths.dirname(file), { recursive: true });
    io.fs.writeFileSync(file, list.text, 'utf8');
    const copy = `${slugOf(entry)}.${paths.basename(file)}`;
    io.fs.writeFileSync(paths.join(run.recordFolder, copy), list.text, 'utf8');
    const builtModel = checked.built.get(fileKey(list.part, run));
    const isAssembly = sameFile(list.part, run.read.found.assembly.path, run);
    run.written.set(fileKey(list.part, run), { part: list.part, text: list.text, name, built: builtModel, assembly: isAssembly });
    record.listNames.push(name);
    record.lists.push(`${name} (written), ${list.text.replace(/\s+$/, '').split('\n').length} lines, for ${show(list.part)}${plan.isNew(list.part) ? ', a new part' : ''}; a copy is ${copy}`);
    if (plan.isNew(list.part) && !isAssembly) {
      record.handSteps.push(`Save a new model as ${show(list.part)}, run ${name} in its Embedded List panel and save it, before the assembly list places it.`);
    }
  }
  record.frozen = [...run.frozenWritten];
  run.frozenWritten = [];
  if (run.pendingPreview) run.preview = run.pendingPreview;
  run.pendingPreview = null;
  // The baseline of the next entry places what this entry wrote.
  run.baselines.clear();
}

// The words of the record on a part's starting list.
function startingWords(name, list, coverage) {
  if (!list || list.source === 'none' || !String(list.text ?? '').trim()) return `${name}: none; the list is written from the part's numbers`;
  const source = list.source === 'report' ? 'the list the report names' : 'the list the part carries';
  const counts = coverage?.compare?.counts ?? {};
  const findings = ['different', 'not built', 'extra'].filter((status) => counts[status]).map((status) => `${counts[status]} ${status === 'different' ? 'built differently' : status === 'extra' ? 'extra' : 'not built'}`);
  return `${name}: ${source}, ${String(list.text).split('\n').length} lines; ${findings.length ? findings.join(', ') : 'it builds the part as it is'}`;
}

// The frozen copies each part's answer may import: one for each object its starting list
// does not build, by its name, landing where it is. A copy is written fresh from the part as
// it is: a file of its name that is still the same as the object (by Rhino's DataCRC) is used
// as it is, and one that is not keeps its name beside a new "-2" copy (frozenCopyPath). With a
// path line, a part outside the folder of path gets none: its copy would lie outside it.
async function frozenSuggestions(changeable, survey, coverage, run) {
  const { paths, io } = run;
  const suggestions = {};
  run.frozenByPath = new Map();
  for (const file of changeable) {
    const compared = coverage[file]?.compare ?? survey.parts?.[file]?.coverage?.compare;
    if (!compared) continue;
    if (!insideBase(file, run)) continue;
    const units = survey.parts?.[file]?.units;
    const taken = new Set();
    const objects = (compared.objects ?? []).filter((object) => object.status === 'not built' && !(object.count > 1) && object.part?.box);
    if (objects.length === 0) continue;

    // The copies that are there already, and whether each is still the same as an object.
    const keptFolder = paths.join(importBase(file, run), frozenCopyPath(file, {}, paths).folder);
    const there = keptFiles(keptFolder, io.fs, paths);
    let numbers = { objects: [], files: [] };
    if (there.length > 0) {
      numbers = await sendToRhino({ kind: 'kept', part: file, objects: objects.map((object) => ({ name: object.part.name ?? '', layer: object.part.layer ?? '' })), files: there }, 'compare the frozen copies of a part with it', run);
    }
    const fileNumber = new Map(there.map((one, index) => [fileKey(one, run), numbers.files?.[index] ?? null]));

    objects.forEach((object, index) => {
      const side = object.part;
      const own = numbers.objects?.[index] ?? null;
      const fits = (relative) => {
        const full = paths.join(importBase(file, run), ...relative.split('/'));
        if (!exists(full, io.fs)) return true;
        const number = fileNumber.get(fileKey(full, run));
        return own !== null && number !== null && number !== undefined && number === own;
      };
      const copy = frozenCopyPath(file, side, paths, taken, fits);
      const [min, max] = side.box;
      const center = min.map((value, axis) => (value + max[axis]) / 2);
      const entry = {
        object: `${side.layer ? `"${side.layer}"` : 'an object'}${side.name ? ` "${side.name}"` : ''}`,
        path: copy.relative,
        position: `${round6(center[0])}, ${round6(center[1])}`,
        z: `${round6(center[2])}`,
        units,
        part: file,
        name: side.name ?? '',
        layer: side.layer ?? '',
      };
      (suggestions[file] ??= []).push(entry);
      // By where the copy lands: beside its part, as the part's list finds it.
      run.frozenByPath.set(fileKey(paths.join(importBase(file, run), ...copy.relative.split('/')), run), entry);
    });
  }
  return suggestions;
}

// The models in a part's folder of frozen copies; none when there is no such folder.
function keptFiles(folder, fs, paths) {
  try {
    return fs.readdirSync(folder, { withFileTypes: true }).filter((item) => item.isFile() && /\.3dm$/i.test(item.name)).map((item) => paths.join(folder, item.name)).sort();
  } catch {
    return [];
  }
}

// Whether a file lies inside the folder of path, which a run writes in. Without a path line
// every file does, as before path lines were read.
function insideBase(file, run) {
  if ((run.read.base?.line ?? 0) === 0) return true;
  const relative = run.paths.relative(baseOf(run.read), file);
  return relative !== '' && !relative.startsWith('..') && !run.paths.isAbsolute(relative);
}

// The paths of frozen copies a list imports: "- Import: housing-kept/front-shell.3dm".
function keptImports(text) {
  return [...text.matchAll(/^\s*[-*+]\s*Import\s*:\s*["'`]?([^"'`\n]*?-kept\/[^"'`\n]+?\.3dm)["'`]?\s*$/gim)].map((match) => match[1].trim().replace(/\\/g, '/'));
}

// Whether the assembly places parts at all: a placement or a part to add needs it.
function assemblyPlaces(run) {
  return Boolean(run.read.found.assembly.path);
}

function round6(value) {
  const rounded = Number(Number(value).toFixed(6));
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

function fileKey(file, { io, paths }) {
  return io.platform === 'linux' ? paths.resolve(file) : paths.resolve(file).toLowerCase();
}

// Where the relative Import paths of a list start: the folder of the model the list is for.
// A person pastes the list into that model's Embedded List panel, which starts a relative
// path at the model's folder, so the checks build every list from there too. The output
// folder, where the list file lies, plays no part.
function importBase(model, { paths }) {
  return paths.dirname(paths.resolve(model));
}

// A linked part as Rhino names it, in the terms of the run. An assembly keeps each link by
// the path it was made with, which may run through the real folder of a report the run
// reaches by a link (a symbolic link or a junction), while the run names the same files
// through that link. A path inside the real folder of the report is turned to the same
// path inside the report's folder, so that the two match and the prompt can name it.
function inRunTerms(file, run) {
  if (!file) return file;
  const { paths, io, read } = run;
  if (run.realReportFolder === undefined) {
    try {
      run.realReportFolder = io.fs.realpathSync(baseOf(read));
    } catch {
      run.realReportFolder = null;
    }
  }
  const real = run.realReportFolder;
  if (!real || fileKey(real, run) === fileKey(baseOf(read), run)) return file;
  const relative = paths.relative(real, file);
  if (relative === '' || relative.startsWith('..') || paths.isAbsolute(relative)) return file;
  return paths.join(baseOf(read), relative);
}

// For an Import that was not found: the one model of this entry with the same file name,
// written as the list of `model` must write it. Empty when there is none, or more than one.
function missingFileHint(missing, model, { survey, plan }, run) {
  if (!missing) return '';
  const { paths, io, show } = run;
  const name = paths.basename(missing).toLowerCase();
  const placed = (survey?.assembly?.placements ?? []).map((placement) => placement.file).filter(Boolean);
  const known = unique([...placed, ...plan.changeable, ...Object.keys(survey?.parts ?? {})], run);
  const same = known.filter((file) => paths.basename(file).toLowerCase() === name && exists(file, io.fs));
  if (same.length !== 1) return '';
  const relative = paths.relative(importBase(model, run), same[0]);
  const written = paths.isAbsolute(relative) ? same[0] : relative.split(paths.sep).join('/');
  return ` The list of ${show(model)} starts its Import paths at the folder of ${show(model)}: write this file as ${written}.`;
}

// The folder of the 3d-printing skill in the repository the tool runs in.
const SKILL_FOLDER = ['.claude', 'skills', '3d-printing'];

/**
 * The files of the 3d-printing skill a size step stages for the AI: its SKILL.md and every
 * file of its references, read once for the run. A copy of the repository without them stops
 * the run, as the other texts do.
 *
 * @returns {Array<{ name: string, staged: string, text: string }>} `staged` is the name in the
 *   folder the AI reads: "3d-printing.SKILL.md", "3d-printing.references.fits-by-material.md"
 */
function skillTexts(run) {
  if (run.skill) return run.skill;
  const { io } = run;
  const folder = path.join(path.resolve(io.toolDir ?? TOOL_DIR, '..', '..'), ...SKILL_FOLDER);
  const missing = (file) =>
    runError(`The 3d-printing skill was not found: ${file}\nlistModeling reads it from the repository it is part of. Run the tool from a complete copy of the repository.`);
  const read = (file) => {
    try {
      return io.fs.readFileSync(file, 'utf8');
    } catch {
      throw missing(file);
    }
  };
  let references = [];
  try {
    references = io.fs.readdirSync(path.join(folder, 'references')).filter((name) => name.toLowerCase().endsWith('.md')).sort();
  } catch {
    throw missing(path.join(folder, 'references'));
  }
  const files = [{ name: 'SKILL.md', file: path.join(folder, 'SKILL.md') }, ...references.map((name) => ({ name: `references/${name}`, file: path.join(folder, 'references', name) }))];
  run.skill = files.map((one) => ({ name: one.name, staged: `3d-printing.${one.name.replace('/', '.')}`, text: read(one.file) }));
  return run.skill;
}

// A file as Rhino's real paths are compared with it: its real path, in lower case where the
// case of a name does not count.
function realKey(file, { io, paths }) {
  let real = paths.resolve(file);
  try {
    real = io.fs.realpathSync(file);
  } catch {
    // A file that is not there is compared by its path.
  }
  return io.platform === 'linux' ? real : real.toLowerCase();
}

// How an entry, or a step of a size loop, is named in file names and in what the run says.
function slugOf(entry) {
  return `${entry.kind === 'step' ? 'step' : 'entry'}-${entry.number}`;
}

function labelOf(entry) {
  return `${entry.kind === 'step' ? 'Step' : 'Entry'} ${entry.number}`;
}

// The folder every relative path of a run starts at: the folder of the report's path line, or
// of the report itself.
function baseOf(read) {
  return read.base?.folder ?? read.folder;
}

// The output folder as the record names it: the folder of the report or of path, a path
// from it, or a full path when it is outside it. `listsWritten` reads it back.
function outputWords(output, read, run) {
  const folder = baseOf(read);
  if (sameFile(output, folder, run)) return (read.base?.line ?? 0) > 0 ? 'the folder of path' : 'the folder of the report';
  const relative = run.paths.relative(folder, output);
  return relative.startsWith('..') || run.paths.isAbsolute(relative) ? output : relative.split(run.paths.sep).join('/');
}

function sameFile(first, second, run) {
  if (!first || !second) return false;
  return fileKey(first, run) === fileKey(second, run);
}

function firstLine(text) {
  return String(text ?? '').split('\n')[0];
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
  // Placing every part of a large assembly together can take Rhino many minutes, so the
  // terminal says it still works, as it does while the AI tool works.
  const stopNotes = startWaitNotes({ say: run.say, name: 'Rhino', timeoutSeconds: settings.timeoutSeconds, schedule: run.io.waitNotes, progress: () => `asked to ${what}` });
  let answer;
  const asked = Date.now();
  try {
    answer = await session.send(request, run.limitMs, { isStopped: () => run.stop.requested });
  } finally {
    stopNotes();
    // How long Rhino worked, for the timing lines of a size loop.
    run.rhinoMs = (run.rhinoMs ?? 0) + (Date.now() - asked);
    (run.rhinoRequests ??= []).push({ what, ms: Date.now() - asked });
  }
  if (answer.reply) {
    if (answer.reply.ok === false) {
      throw new Halt(`The script in Rhino failed when it was asked to ${what}:\n${indented(answer.reply.problem || 'it gave no reason')}`);
    }
    for (const placement of answer.reply.assembly?.placements ?? []) placement.file = inRunTerms(placement.file, run);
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
 * What one entry may touch: the parts Rhino measures, the parts whose lists the answer may
 * write (the master, the named parts, any part of the assembly when they are not known,
 * and a new part an add line names by its path), whether the assembly places the master
 * yet, and the lists the report names for them.
 *
 * `listFor` and `partFor` find the part a list or a fit of an answer names: by its path
 * from the folder of the report, or by its file name when that is enough. `compareWith`
 * gives the model a part's built list is compared with: the part, or for a new part the
 * master it was drawn from when the master is not in the assembly; null for nothing.
 *
 * @param {object} entry an entry as `findPaths` returns it
 * @param {string[]} linked the files the assembly links now; used when the affected parts are not known
 * @param {{ read: object, io: object, paths: object }} run
 */
export function planEntry(entry, linked, run) {
  const { read, io, paths } = run;
  const show = (file) => shownPath(file, baseOf(read), io.platform);
  const fold = (file) => (io.platform === 'linux' ? paths.resolve(file) : paths.resolve(file).toLowerCase());
  const same = (first, second) => Boolean(first) && Boolean(second) && fold(first) === fold(second);
  const assembly = read.found.assembly.path;

  const master = entry.masterPath;
  const named = (entry.parts ?? []).map((part) => part.path).filter((file) => file && !same(file, assembly));
  const any = entry.affected?.kind === 'unknown';
  const adds = entry.adds ?? (entry.affected?.adds ?? []).map((add) => ({ ...add, list: null }));
  const newParts = adds.filter((add) => /\.3dm$/i.test(add.words.trim())).map((add) => paths.resolve(baseOf(read), add.words.trim()));
  // When the parts are not known, every part the assembly links that is there to measure.
  const surveyParts = unique([master, ...named, ...(any ? linked.filter((file) => exists(file, io.fs)) : [])], run).filter((file) => !same(file, assembly));
  const changeable = unique([...surveyParts, ...newParts], run);

  // Whether the assembly places the master yet: by its file, or by a link of the same name,
  // as the report check finds it.
  const links = read.found.links;
  const masterOutside =
    Boolean(master) && links !== null && links !== undefined && !same(master, assembly) &&
    !links.some((link) => link.path && (same(link.path, master) || paths.basename(link.path).toLowerCase() === paths.basename(master).toLowerCase()));

  const reportLists = new Map();
  if (entry.masterList?.path && master) reportLists.set(master, entry.masterList);
  for (const part of entry.parts ?? []) if (part.list?.path && part.path) reportLists.set(part.path, part.list);
  adds.forEach((add) => {
    if (!add.list?.path) return;
    const file = /\.3dm$/i.test(add.words.trim()) ? paths.resolve(baseOf(read), add.words.trim()) : null;
    if (file) reportLists.set(file, add.list);
  });

  const assemblyChanges = assemblyMayChange({ entry: { ...entry, parts: entry.parts ?? [] }, assemblyPath: assembly, masterOutside, platform: io.platform });
  const writable = [...changeable, ...(assemblyChanges && assembly ? [assembly] : [])];
  const known = unique([...writable, ...(links ?? []).map((link) => link.path).filter(Boolean)], run);
  const find = (written, among) => {
    const wanted = written.trim().replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
    const byPath = among.find((file) => show(file).toLowerCase() === wanted || fold(file) === fold(paths.resolve(baseOf(read), written.trim())));
    if (byPath) return byPath;
    const byName = among.filter((file) => paths.basename(file).toLowerCase() === paths.basename(wanted));
    return byName.length === 1 ? byName[0] : null;
  };
  // A new part the entry names in words gets its file from the answer: a .3dm path inside
  // the folder of the report that is not there yet.
  const inWords = adds.some((add) => !/\.3dm$/i.test(add.words.trim()));
  const drawn = [];
  const newFile = (written) => {
    if (!inWords || !/\.3dm$/i.test(written.trim())) return null;
    const target = paths.resolve(baseOf(read), written.trim());
    const relative = paths.relative(baseOf(read), target);
    if (relative.startsWith('..') || paths.isAbsolute(relative) || exists(target, io.fs) || known.some((file) => same(file, target))) return null;
    if (!drawn.some((file) => same(file, target))) drawn.push(target);
    return target;
  };
  const isNew = (file) => [...newParts, ...drawn].some((other) => same(other, file));

  return {
    surveyParts,
    changeable,
    masterOutside,
    newPartFolder: master ? paths.dirname(master) : baseOf(read),
    reportLists,
    listFor: (written) => find(written, writable) ?? newFile(written),
    partFor: (written) => find(written, [...known, ...drawn]),
    isNew,
    compareWith: (file) => {
      if (isNew(file)) return masterOutside && adds.length === 1 && exists(master, io.fs) ? master : null;
      return exists(file, io.fs) ? file : null;
    },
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
 * unless one is given, for the AI and for Rhino, and lists that failed a check go back to
 * the AI three times.
 *
 * @param {object} sources
 * @param {object} sources.flags the result of `parseCommandLine`
 * @param {Record<string, { value: string, line: number }>} sources.report the settings of the report
 * @param {{ settings: Record<string, string>, file?: string }} sources.saved
 * @param {string} sources.reportFile for messages
 * @param {(name: string) => string | null} sources.findProgram
 * @returns {{ aiTool: object, model: object, effort: object, timeoutSeconds: number, timeoutSource: string,
 *   process: string, processSource: string, createMaterials: boolean, createMaterialsSource: string,
 *   repairRounds: number, repairRoundsSource: string, notes: string[] }}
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

  // A report that sizes printed parts prints them on FDM unless it says otherwise.
  let how = report.do?.value === '3d-printing' ? { value: 'fdm', source: 'do' } : { value: 'none', source: 'default' };
  if (flags.process !== undefined) {
    how = { value: flags.process, source: 'flag' };
  } else if (report.process?.value) {
    const name = readProcess(report.process.value);
    if (name === null) throw usageError(`The process "${report.process.value}" ${places.report} cannot be used. Write ${PROCESS_WORDS}.`);
    how = { value: name, source: 'report' };
  }

  // The option turns render materials on for one run and wins over the report's line, whose
  // word `parseReport` read (a word it cannot read is a problem of the report).
  let createMaterials = { value: false, source: 'default' };
  if (flags.createMaterials === true) createMaterials = { value: true, source: 'flag' };
  else if (report.createMaterials?.on !== undefined) createMaterials = { value: report.createMaterials.on, source: 'report' };

  return {
    aiTool,
    model,
    effort,
    timeoutSeconds: timeout.value,
    timeoutSource: timeout.source,
    process: how.value,
    processSource: how.source,
    createMaterials: createMaterials.value,
    createMaterialsSource: createMaterials.source,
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
    case 'do':
      return 'the default with do: 3d-printing';
    default:
      return 'the default of a resolve run';
  }
}

/**
 * The problem of a report that sizes printed parts while the run's process says no part is
 * printed, by its line or by --process none; null when there is none.
 *
 * @param {object} report the result of `parseReport`
 * @param {{ process: string, processSource: string }} settings the result of `settle`
 * @returns {string | null}
 */
export function sizingProblem(report, settings) {
  if (report.sizing === null || settings.process !== 'none') return null;
  const doLine = report.settings.do.line;
  return settings.processSource === 'flag'
    ? `line ${doLine}: "do: 3d-printing" sizes the printed parts, and --process none says no part is printed. Use --process fdm or resin.`
    : `line ${doLine}: "do: 3d-printing" sizes the printed parts, and "process: none" (line ${report.settings.process.line}) says no part is printed. Write process: fdm or resin.`;
}

/**
 * Gives each part to size that names no material the material of the run's process, once
 * the process is known: resin for resin, PLA otherwise. The printed parts follow.
 *
 * @param {object} read the result of `readReport`
 * @param {string} processName the process of the run
 */
export function useDefaultMaterial(read, processName) {
  const { sizing, settings } = read.report;
  if (!sizing) return;
  const material = defaultMaterial(processName);
  const unnamed = new Set();
  for (const one of [sizing, read.found.sizing].filter(Boolean)) {
    one.defaultMaterial = material;
    for (const part of one.parts) {
      if (part.materialGiven) continue;
      part.material = material;
      unnamed.add(part.written.toLowerCase());
    }
  }
  for (const part of settings.printedParts?.parts ?? []) {
    if (unnamed.has(part.written.toLowerCase())) part.material = material;
  }
}

// What a dry run prints: everything a run would do, and the prompt of the first entry
// that is left, with a mark where Rhino would have measured the models.
function dryRunText(run) {
  const { flags, read, settings, adapter, program, model, effort, rhino, stamp, recordFolder, left, show, paths, io } = run;
  const choice = (entry, sent) => (entry.value === undefined ? "the AI tool's own default" : `${sent ?? entry.value} (${sourceWords(entry.source)})`);
  const lines = ['Dry run: Rhino is not started, no AI tool is asked and nothing is written.', ''];

  lines.push(`Report:   ${read.file}`, `Folder:   ${read.folder}`, '          A run changes no part: it writes lists, its record and the resolved lines of the report.');
  // A report with none of the lines of a size loop is shown as before them.
  const newLines = ['path', 'status', 'do', 'script', 'scriptName'].some((key) => read.report.settings[key] !== undefined);
  if (newLines) lines.push(...baseLines(read, run.reset));
  lines.push(`Assembly: ${read.found.assembly.path ?? (read.found.assembly.written === '' ? 'not named' : `${read.found.assembly.written} (not found)`)}`);
  lines.push(...reportSettingLines(read, io, { settings, newLines, paths }));

  // The names the lists would get, in the order of the entries; a part keeps its name.
  const names = new Map();

  for (const entry of read.found.entries) {
    const issue = entry.issues[0]?.text;
    const fate = entry.resolved === null ? run.fates.get(entry.number) : null;
    lines.push('', `Entry ${entry.number} (line ${entry.line})${entry.section === '' ? '' : `, section "${entry.section}"`}: ${entry.resolved === null ? FATE_WORDS[fate.fate] : 'resolved already, skipped'}`);
    lines.push(`  master:   ${entry.masterPath ? show(entry.masterPath) : `${entry.master.written || 'not written'}${entry.resolved === null ? ' (not found)' : ''}`}`);
    if (entry.masterList) lines.push(`  list:     ${listWords(entry.masterList, show)}`);
    if (issue) lines.push(`  issue:    ${issue}`);
    if (entry.resolved !== null) {
      lines.push(`  resolved: ${entry.resolved.text}`);
      continue;
    }
    if (fate.found) lines.push(`  last try: ${fate.found.record.shown}, entry ${fate.found.section.number}: ${fate.outcome}`);
    if (fate.fate === 'wait' || fate.fate === 'by-hand') continue;

    const kinds = [];
    const withList = (words, list) => (list ? `${words}, list ${listWords(list, show)}` : words);
    for (const part of entry.parts) kinds.push(withList(part.path ? `${part.written}, found in ${part.place} as ${show(part.path)}` : `${part.written} (not found)`, part.list));
    for (const add of entry.adds) kinds.push(withList(`a new part: ${add.words}`, add.list));
    if (entry.affected.kind === 'unknown') kinds.push('not known: the AI looks through every part of the assembly');
    if (kinds.length === 0) kinds.push(entry.affected.written ? 'none' : 'none (not written)');
    lines.push(`  affected: ${kinds[0]}`, ...kinds.slice(1).map((kind) => `            ${kind}`));

    if (entry.masterPath === null) continue;
    const plan = planEntry(entry, [], run);
    const wanted = [...plan.changeable, ...(assemblyMayChange({ entry, assemblyPath: read.found.assembly.path, masterOutside: plan.masterOutside, platform: io.platform }) && read.found.assembly.path ? [read.found.assembly.path] : [])];
    const named = wanted.map((file) => `${listFileName(file, { folder: run.output, names, fs: dryFs(run), paths, named: read.found.output.parts, written: run.toolWritten })} (for ${show(file)})`);
    lines.push(`  lists:    ${named[0] ?? 'none'}`, ...named.slice(1).map((name) => `            ${name}`));
    for (const add of entry.adds.filter((one) => !/\.3dm$/i.test(one.words.trim()))) lines.push(`            and a list for the new part (${add.words}), named after the .3dm file the AI gives it`);
    if (entry.affected.kind === 'unknown') lines.push('            and a list for any other part of the assembly the change reaches');
    lines.push('            A list is written only when it passes every check; the assembly list only when parts move, are added or swapped.');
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
    `Repair:   ${settings.repairRounds} ${settings.repairRounds === 1 ? 'round' : 'rounds'} (${sourceWords(settings.repairRoundsSource)}): lists that fail a check go back to the AI that often; an answer that gave up, once, for another way`,
    `Process:  ${settings.process} (${sourceWords(settings.processSource)})`,
    'Fit text: yes, prompts/fit.md is sent with every entry',
    `Materials: ${settings.createMaterials ? `yes, prompts/materials.md is sent with every entry (${sourceWords(settings.createMaterialsSource)})` : 'no'}`,
    run.checker.ok
      ? `Checker:  ${run.checker.dll}, reads every list before Rhino builds it`
      : `Checker:  not ready: ${run.checker.reason}. A real run stops before anything is started. Build it with: ${run.checker.build}`,
    'Checks:   each list is built in Rhino, compared with the part it replaces, and placed among the other parts;',
    '          in a real run Rhino also builds the list each part starts from, which a dry run cannot',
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
    `Close:    ${flags.close ? 'Rhino is closed when the last entry is done' : 'when the last entry is done, the Rhino of the run closes and a new Rhino opens the assembly, as the new lists build it when an assembly list was written'}`,
    `Record:   ${paths.join(recordFolder, RESOLUTION_FILE_NAME)}`,
    `          A real run names the folder after the moment it starts; ${stamp} is now.`,
  );

  const firstLeft = run.toRun.find((entry) => entry.masterPath !== null);
  if (read.report.settings.status?.value === 'resolved') {
    lines.push('', 'The report says status: resolved: a real run starts nothing.');
  } else if (read.found.sizing && run.toRun.length === 0) {
    // How many steps, and the most AI calls they can take: each step tries once, and once more
    // for each repair round.
    const tries = settings.repairRounds + 1;
    const named = read.found.sizing.form === 'all' ? null : read.found.sizing.parts.filter((part) => part.path !== null).length;
    lines.push(
      '',
      named === null
        ? 'A real run starts Rhino, measures once which part surrounds which, and then sizes each part the assembly places in one step of its own,'
        : `A real run starts Rhino, measures once which part surrounds which, and then sizes the ${named} printed ${named === 1 ? 'part' : 'parts'} in one step each,`,
      'from the outside in; a step asks the AI as an entry does, with the size guide and the files of the 3d-printing skill.',
      'Its prompt is written once Rhino has measured the order.',
      named === null
        ? `AI calls: at most ${tries} for each step (1 try and ${settings.repairRounds} repair ${settings.repairRounds === 1 ? 'round' : 'rounds'}); Rhino finds how many parts there are.`
        : `AI calls: at most ${named * tries} (${named} ${named === 1 ? 'step' : 'steps'}, each 1 try and ${settings.repairRounds} repair ${settings.repairRounds === 1 ? 'round' : 'rounds'}).`,
    );
  } else if (left.length === 0) {
    lines.push('', 'Every entry of the report is resolved already: a real run starts nothing.');
  } else if (run.toRun.length === 0) {
    lines.push('', 'Every entry that is left waits for notes or was resolved by hand: a real run marks those and starts nothing.');
  } else if (firstLeft === undefined || read.found.assembly.path === null) {
    lines.push('', 'No prompt is shown: the assembly or the master of the first entry was not found.');
  } else {
    const linked = unique((read.found.links ?? []).map((link) => link.path).filter(Boolean), run);
    const plan = planEntry(firstLeft, linked, run);
    const fate = run.fates.get(firstLeft.number);
    const retry = fate.fate === 'retry' ? retryContext(fate.found, { reportFolder: baseOf(read), fs: io.fs, paths }) : null;
    const prompt = buildResolvePrompt({
      retry: retry && { ...retry, pictureFiles: retry.pictures.map((picture) => ({ file: show(picture.source), words: picture.words })), changes: undefined },
      reference: loadResolveReference({ fs: io.fs, toolDir: io.toolDir, materials: settings.createMaterials }),
      reportFolder: baseOf(read),
      report: { fileName: paths.basename(read.file), text: read.text },
      entry: firstLeft,
      total: read.found.entries.length,
      assemblyPath: read.found.assembly.path,
      goal: read.report.settings.goal?.value ?? '',
      printed: read.report.settings.printedParts,
      masterOutside: plan.masterOutside,
      survey: null,
      starting: null,
      changeable: plan.changeable,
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

// The lines of a dry run on where the report's paths start and on its status.
function baseLines(read, reset) {
  const { settings } = read.report;
  const from = (setting) => (setting === undefined ? 'the default' : `from the report, line ${setting.line}`);
  const written = settings.path;
  const lines = [];
  if (read.base.line > 0) {
    lines.push(`Path:     ${read.base.folder} (from the report, line ${read.base.line})`, '          Every relative path of the report starts here, and a run writes only inside it.');
  } else if (written !== undefined) {
    lines.push(
      `Path:     ${read.base.wanted ?? (written.value || 'none written')} (from the report, line ${written.line}): it cannot be used, as the problems below say`,
      `          Meanwhile the paths are looked for from the folder of the report.`,
    );
  } else {
    lines.push(`Path:     ${read.base.folder} (the folder of the report)`, '          Every relative path of the report starts here.');
  }

  const status = settings.status;
  // After a reset the report reads with status: open, as the reset leaves it.
  switch (reset ? 'reset' : (status?.value ?? 'open')) {
    case 'reset':
      lines.push(`Status:   reset (${from(status)}): a real run first moves what earlier runs wrote into .archive and starts over; the line becomes "status: open"`);
      lines.push(...resetLines(read, reset));
      break;
    case 'open':
      lines.push(`Status:   open (${from(status)}): a real run does what is left, and writes "status: resolved" once everything is done`);
      break;
    case 'resolved':
      lines.push(`Status:   resolved (${from(status)}): a real run starts nothing. Write "status: reset" to start over.`);
      break;
    default:
      lines.push(`Status:   "${status.value}" is not known (line ${status.line})`);
  }
  return lines;
}

// The files a dry run counts as there: after a reset, not those the reset moves.
function dryFs(run) {
  if (!run.reset) return run.io.fs;
  const moved = new Set(run.reset.plan.moves.map((move) => fileKey(move.from, run)));
  return { existsSync: (file) => !moved.has(fileKey(file, run)) && run.io.fs.existsSync(file) };
}

// What a dry run says a reset would move into .archive and leave where it is.
function resetLines(read, reset) {
  if (!reset) return [];
  const { plan, shown } = reset;
  const lines = [];
  if (plan.moves.length === 0) {
    lines.push('          Nothing earlier runs wrote is there to move.');
  } else {
    lines.push('          It moves into .archive:', ...plan.moves.map((move) => `            ${shown(move.from)} -> ${shown(move.to)}`));
  }
  if (plan.left.length > 0) lines.push('          It leaves where they are:', ...plan.left.map((one) => `            ${shown(one.file)} (${one.why})`));
  lines.push('          The entries below are as the reset leaves them, without the resolved lines this tool wrote.');
  return lines;
}

// The settings of a report a dry run shows below the assembly: where the lists go, the
// goal, and which parts are printed in what. With the lines of a size loop also what it
// sizes and the script it writes.
function reportSettingLines(read, io, { settings: run, newLines, paths }) {
  const { settings } = read.report;
  const more = (text) => `          ${text}`;
  const lines = [];

  const { output } = read.found;
  let where = `Output:   ${output.path} (from the report, line ${output.line})`;
  if (output.path === null) {
    where = read.base.line > 0
      ? `Output:   ${read.base.folder} (the folder of path: the report has no output line)`
      : `Output:   ${io.cwd} (the folder the command is run in: the report has no output line)`;
  }
  lines.push(where, more('Each list is named after its part, with -1, -2 and so on when the name is taken.'));
  if ((output.parts ?? []).length > 0) {
    lines.push(more('The report names the list file of these parts; a file there that this tool did not write keeps its name, and the list takes the next free -1 name:'));
    for (const named of output.parts) lines.push(more(`  ${named.written}: ${named.listPath ?? named.list}${named.path === null ? ' (the part was not found)' : ''}`));
  }

  const goal = settings.goal?.value ?? '';
  if (goal === '') {
    lines.push('Goal:     none written');
  } else {
    const [first, ...rest] = goal.split('\n');
    lines.push(`Goal:     ${first}`, ...rest.map(more));
  }

  const sizing = read.found.sizing;
  if (sizing) {
    lines.push(
      `Do:       3d-printing (from the report, line ${settings.do.line}): the printed parts are sized to fit together once printed,`,
      more('from the outside in, one step for each part, with the 3d-printing skill'),
      ...sizedLines(read, run, paths),
    );
  } else {
    const printed = settings.printedParts;
    if (printed === undefined || (printed.parts.length === 0 && !printed.none)) {
      lines.push('Printed:  not written: the AI decides which parts are bought, and a part a list changes counts as printed in PLA');
    } else if (printed.parts.length === 0) {
      lines.push('Printed:  none: every part is bought and keeps its true size');
    } else {
      const [first, ...rest] = printed.parts.map((part) => `${part.written}: ${part.material}`);
      lines.push(`Printed:  ${first}`, ...rest.map(more), more('Every other part is bought and keeps its true size.'));
    }
    if (settings.do !== undefined) lines.push(`Do:       "${settings.do.value}" is not known (line ${settings.do.line})`);
    else if (newLines) lines.push('Do:       nothing more: the report has no do line, so a run does its entries only');
  }

  if (newLines) lines.push(...scriptLines(read, io, paths));
  return lines;
}

// What a dry run says a size loop sizes: every part of the assembly, or the parts named,
// each with its material, the part it fits inside and its lines.
function sizedLines(read, run, paths) {
  const sizing = read.found.sizing;
  const more = (text) => `          ${text}`;
  const by = `the default of ${run.process}`;
  if (sizing.form === 'all') {
    const placed = read.found.links === null ? null : new Set(read.found.links.filter((link) => (link.placements?.length ?? 0) > 0).map((link) => (link.path ?? link.file).toLowerCase()));
    const assembly = read.found.assembly.path === null ? 'the assembly' : paths.basename(read.found.assembly.path);
    return [
      `Sized:    every part of ${assembly}${placed === null ? '' : ` (${placed.size} placed ${placed.size === 1 ? 'part' : 'parts'})`}, each in ${sizing.defaultMaterial} (${by}),`,
      more('found and measured in Rhino during a real run.'),
      more('To leave out the parts that are bought, name the printed parts under goal: "- <part>.3dm: <material>".'),
    ];
  }
  if (sizing.parts.length === 0) return ['Sized:    none: "printed parts" says none'];

  // A line kept under a part may go on over several lines.
  const textLines = (label, text, suffix = '') => {
    const [first, ...rest] = `${text}${suffix}`.split('\n');
    return [more(`  ${label}${first}`), ...rest.map((line) => more(`    ${line}`))];
  };
  const inside = (part) => sizing.parts.some((other) => other.parent?.toLowerCase() === part.written.toLowerCase());
  const lines = [];
  sizing.parts.forEach((part, index) => {
    const head = `${part.written}: ${part.material}${part.materialGiven ? '' : ` (${by})`}${part.parent ? `, fits inside ${part.parent}` : ''}${part.path === null ? ' (not found)' : ''}`;
    lines.push(index === 0 ? `Sized:    ${head}` : more(head));
    const reach = inside(part) ? ' (for this part and the parts inside it)' : '';
    for (const one of part.notes) lines.push(...textLines('NOTE: ', one.text, reach));
    for (const one of part.lines) lines.push(...textLines(one.key === '' ? '' : `${one.key}: `, one.text, reach));
    for (const one of part.postProcess) lines.push(...textLines('Post Process: ', one.text));
    if (part.list) lines.push(more(`  list: ${listWords(part.list, (file) => file)}`));
  });
  for (const one of sizing.notes) lines.push(...textLines('Every part, NOTE: ', one.text));
  for (const one of sizing.lines) lines.push(...textLines(`Every part, ${one.key}: `, one.text));
  for (const one of sizing.postProcess) lines.push(...textLines('Every part, Post Process: ', one.text));
  lines.push(more('Every other part is bought and keeps its true size.'));
  return lines;
}

// What a dry run says of the script a run writes: where, what kind, and the command in it.
function scriptLines(read, io, paths) {
  const { script } = read.report.settings;
  if (script?.on !== true) {
    return [script === undefined ? 'Script:   none: the report has no script line' : `Script:   none (${script.on === false ? 'script: false' : `"${script.value}" is not known`})`];
  }
  const { file, name, kind, line } = read.script;
  const command = io.findProgram?.('listModeling') ? 'listModeling' : `node "${paths.join(io.toolDir ?? TOOL_DIR, 'bin', 'listModeling.mjs')}"`;
  const lines = [
    `Script:   ${file ?? name} (${line > 0 ? `from the report, line ${line}` : 'the default name on this system'}): a ${kind === 'cmd' ? 'batch file for cmd' : 'shell script for sh'}`,
    `          that rebuilds each part from its list: ${command} --run "<list>" --into "<part>"`,
    '          Each part is copied into a .backup folder beside it before it is replaced.',
  ];
  if ((kind === 'cmd') !== (io.platform === 'win32')) {
    lines.push(`          It is written anyway, though this machine runs ${io.platform === 'win32' ? 'batch files' : 'shell scripts'}.`);
  }
  return lines;
}

// A list line of a report as a dry run shows it.
function listWords(list, show) {
  return list.path === null ? `${list.written} (not found: a real run stops on it)` : show(list.path);
}

/**
 * Finds and reads a report, looks for the files it names and checks what a run would
 * write. A report that is not found is a wrong call. What is wrong inside a report is
 * returned, every problem at once, each with its line where it has one.
 *
 * @param {string} written what --resolve was given: a folder, a report file, or nothing
 *   for the current folder
 * @param {object} io the machine of the run
 * @param {{ text?: string }} [options] `text` is read in place of the file's text: the report
 *   as a reset will leave it
 * @returns {Promise<{ file: string, folder: string, base: object, script: object | null, text: string,
 *   report: object, found: object, root: string, notes: string[], problems: string[], listProblems: string[] }>}
 *   `base` is the result of `findBase`: the folder of the report's path line (`line` 0 when it
 *   has none, and the folder is the report's own), which every relative path starts from and
 *   the run writes only inside. `script` is the result of `scriptPath`. `report` is the
 *   result of `parseReport`, `found` the result of `findPaths`, and `root` the real path of the
 *   folder a run may write in. `listProblems` are the lists a report names that are not there:
 *   they stop a run, and a dry run only tells them
 */
export async function readReport(written, io, { text: given } = {}) {
  const paths = io.platform === 'win32' ? path.win32 : path.posix;
  const file = locateReport(written, io, paths);
  const folder = paths.dirname(file);

  // The text a report will have (after a reset) may be given in place of the file's.
  let text = given;
  try {
    text ??= io.fs.readFileSync(file, 'utf8');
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

  // The folder every relative path of the report starts from: its path line, or its own
  // folder. Every path is looked for there, and the run writes only inside it.
  const base = findBase(report, { fs: io.fs, reportFolder: folder, homedir: io.homedir, platform: io.platform });
  const found = findPaths(report, { fs: io.fs, reportFolder: folder, cwd: io.cwd, homedir: io.homedir, platform: io.platform, linksOf, base });
  notes.push(...found.notes);
  for (const entry of report.entries) {
    if (entry.resolved !== null) notes.push(`entry ${entry.number} (line ${entry.line}) is resolved already and is skipped.`);
  }
  const script = scriptPath(report, { base, homedir: io.homedir, platform: io.platform });

  const left = found.entries.filter((entry) => entry.resolved === null);
  // With nothing left to do, nothing would be written, so nothing can be in the way.
  const writes = checkWrites(left.length > 0 ? found : { ...found, assembly: { ...found.assembly, path: null }, entries: [] }, {
    fs: io.fs,
    reportFolder: base.folder,
    platform: io.platform,
    words: base.line > 0 ? 'the folder of path' : 'the folder of the report',
  });

  // A run changes no part, so a part outside the folder or open in Rhino is in nobody's way.
  // What it writes, with a path line, must lie inside the folder of path.
  const outside = checkOutputs(found, { fs: io.fs, base, platform: io.platform, script });
  const problems = problemLines(
    [...report.problems, ...base.problems, ...found.problems, ...outside, ...(script?.problem ? [script.problem] : [])].sort((one, two) => one.line - two.line),
  );
  return { file, folder, base, script, text, report, found, root: writes.root, notes, problems, listProblems: problemLines(found.listProblems) };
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

// Everything but the choice of the AI, the limits, --create-materials, --close and --dry-run belongs to another job.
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
      'It takes a folder or a report file, and beside it only --ai-tool, --model, --effort, --timeout, --process, --create-materials, --repair-rounds, --close and --dry-run.\n' +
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
