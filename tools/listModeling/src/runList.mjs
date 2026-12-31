// --run: Rhino builds a list and saves the model.
//
// The list is read with the checker first, which also says what model the list names.
// Then the name of the model is settled, Rhino is started with a script that has the List
// Modeling plugin build the list in a new model and save it, and the command waits for
// what that script reports. A saved model then opens in a new Rhino, and the Rhino that
// built it closes, unless --close is given.

import path from 'node:path';

import { askChoice, askName, lineReader, personAtTerminal } from './ask.mjs';
import { checkFileName, checkList, countText, diagnosticLines, locateChecker } from './check.mjs';
import { USAGE, toolVersion } from './cli.mjs';
import { EXIT, runError, usageError } from './errors.mjs';
import { DEFAULTS, resolvePath, timeLimitText } from './resolve.mjs';
import { recordStamp } from './resolveRecord.mjs';
import {
  OLD_PLUGIN_PROBLEM,
  REQUEST_VARIABLE,
  driverPath,
  findRhino,
  intoDriverPath,
  openInPlainRhino,
  rhinoCommand,
  rhinoSourceText,
  startRhino,
  stopProcess,
  waitForEnd,
  waitForReport,
} from './rhino.mjs';

// With --close: how long Rhino gets to end by itself before the command stops it.
const CLOSE_WAIT_MS = 20000;

// Where the plugin's install steps are.
const INSTALL_PAGE = 'https://jhauga.github.io/rhino3d-list-modeling/install.html';

/**
 * Runs `--run <list-file>` and returns the exit code. A wrong call and a failed run are
 * thrown as a ToolError, as everywhere in the tool.
 *
 * @param {object} flags the result of `parseCommandLine`, with `run` set
 * @param {object} io the machine of the run, as `run()` builds it. Beside what every job
 *   uses, this one reads `interactive` (whether a person is at the terminal), `ask` (gives
 *   one answer, or null when the input has ended), `queryRegistry`, `startRhino`, `pollMs`
 *   and `closeWaitMs`; each has a default that is the real thing.
 * @returns {Promise<number>}
 */
export async function runList(flags, io) {
  const say = (line) => io.stderr.write(`${line}\n`);
  const note = (text) => io.stderr.write(`Note: ${text}\n`);

  refuseOtherOptions(flags);

  // ---- the list -----------------------------------------------------------------------
  if (flags.run === '') throw usageError(`--run needs a list file.\nUsage: ${USAGE.run}`);
  const listFile = resolvePath(flags.run, io.cwd, io);
  switch (kindOf(listFile, io.fs)) {
    case 'file':
      break;
    case 'folder':
      throw usageError(`This is a folder, not a list file: ${listFile}`);
    default:
      throw usageError(`The list file was not found: ${listFile}`);
  }

  // ---- the checker, which --run cannot do without ---------------------------------------
  const checker = locateChecker({ findProgram: io.findProgram, fs: io.fs, toolDir: io.toolDir, checkerDll: io.checkerDll });
  if (!checker.ok) {
    const how = checker.reason.startsWith('dotnet')
      ? `Install the .NET SDK, then build the checker once with: ${checker.build}`
      : `Build it once with: ${checker.build}`;
    throw usageError(`--run reads the list with the list checker before Rhino is started, and ${checker.reason}.\n${how}`);
  }
  const machine = { startProgram: io.startProgram, env: io.env, platform: io.platform };

  let listText;
  try {
    listText = io.fs.readFileSync(listFile, 'utf8');
  } catch (error) {
    throw usageError(`The list file could not be read (${listFile}): ${error.message}`);
  }
  if (flags.into !== undefined) return runInto(flags, io, { listFile, listText, checker, machine, say });

  // The relative import paths of a list start at the folder of the list file. A file the
  // list imports and that is not there is an error, so the call ends before Rhino starts.
  const listFolder = path.dirname(listFile);
  const check = await checkList(listText, checker, machine, { baseFolder: listFolder });
  if (!check.ok) throw runError(`The list was not built: ${check.note.replace(/^The list is not checked: /, '')}`);

  const found =
    check.errors.length + check.warnings.length === 0
      ? ['The checker found nothing wrong with the list.']
      : [`The checker found ${countText(check)} in the list:`, ...diagnosticLines(check).map((line) => `  ${line}`)];

  // What a name stands for, by the rules of the list's FileName line.
  const judge = async (typed) => {
    const judged = await checkFileName(typed, checker, machine);
    if (judged.ok) return { ok: true, value: judged.fileName };
    if (judged.problem !== undefined) return { ok: false, problem: judged.problem };
    throw runError(`The name could not be read: the checker did not work (${judged.broken}).`);
  };

  const interactive = io.interactive ?? personAtTerminal();
  const rhino = findRhino({ env: io.env, platform: io.platform, cwd: io.cwd, fs: io.fs, queryRegistry: io.queryRegistry });
  const timeoutSeconds = flags.timeoutSeconds ?? DEFAULTS.runTimeoutSeconds;

  // Without a FileName the model is named after the list file.
  const fallback = check.fileName === null && check.errors.length === 0 ? await judge(`${path.parse(listFile).name}.3dm`) : null;

  if (flags.dryRun) {
    io.stdout.write(
      dryRunText({ listFile, listFolder, found, check, fallback, interactive, rhino, timeoutSeconds, close: flags.close, io }),
    );
    return check.errors.length > 0 ? EXIT.listHasErrors : EXIT.ok;
  }

  found.forEach(say);
  if (check.errors.length > 0) {
    say('The list has errors, so Rhino is not started and nothing is built.');
    return EXIT.listHasErrors;
  }

  // Nothing is asked when the call cannot go on anyway.
  if (rhino.program === null) throw usageError(rhino.message);

  // ---- the questions --------------------------------------------------------------------
  // Standard input is read only when a question is asked, and let go of when the job ends.
  let reader = null;
  const ask =
    io.ask ??
    (() => {
      reader ??= lineReader();
      return reader.ask();
    });
  const terminal = { say, ask };
  const cancelled = () => {
    say('Cancelled: Rhino was not started and nothing was built.');
    return EXIT.failed;
  };

  let modelFile;
  try {
    // ---- the name of the model ------------------------------------------------------------
    let name = check.fileName;
    if (name === null) {
      if (!interactive) {
        if (!fallback.ok) throw usageError(`${noNameText(fallback.problem)}\n${ADD_A_NAME}`);
        name = fallback.value;
        note(`the list has no FileName, so the model is named after the list file: ${name}`);
      } else {
        let choice = 'input';
        if (fallback.ok) {
          choice = await askChoice(`The file name property 'FileName' is missing. Name the Rhino model '${fallback.value}'?`, terminal);
        } else {
          say(noNameText(fallback.problem));
        }
        if (choice === 'no') return cancelled();
        name = choice === 'yes' ? fallback.value : await askName(judge, terminal);
        if (name === null) return cancelled();
      }
    }

    // ---- where it is saved, and a model that is there already ---------------------------------
    // A relative name starts at the list file's folder, as a path in a prompt.md starts at its own.
    modelFile = resolvePath(name, listFolder, io);
    for (;;) {
      const kind = kindOf(modelFile, io.fs);
      if (kind === 'folder') throw usageError(`The name of the model is the name of a folder: ${modelFile}`);
      if (kind !== 'file') break;
      if (!interactive) {
        throw usageError(
          `The model exists already: ${modelFile}\n` +
            'Nobody is at the terminal to say whether it may be replaced. Remove the file, or give the model another name.',
        );
      }
      const choice = await askChoice(`The model '${modelFile}' exists already. Replace it?`, terminal);
      if (choice === 'no') return cancelled();
      if (choice === 'yes') break;
      const other = await askName(judge, terminal);
      if (other === null) return cancelled();
      modelFile = resolvePath(other, listFolder, io);
    }
  } finally {
    reader?.close();
  }

  try {
    io.fs.mkdirSync(path.dirname(modelFile), { recursive: true });
  } catch (error) {
    throw usageError(`The folder of the model could not be made (${modelFile}): ${error.message}`);
  }

  return buildInRhino({ flags, io, rhino, driver: driverPath(io.toolDir), request: { list: listFile, model: modelFile }, modelFile, timeoutSeconds, say });
}

/**
 * Starts Rhino with a script that builds the list of a request and saves the model, waits for
 * what the script reports, and says it. A saved model then opens in a new Rhino, and the
 * Rhino that built it closes, unless --close is given. --run and --run --into share it.
 */
async function buildInRhino({ flags, io, rhino, driver, request: asked, modelFile, timeoutSeconds, say, backup = null }) {
  // ---- Rhino ----------------------------------------------------------------------------
  const command = rhinoCommand(rhino.program, driver, { platform: io.platform });
  const folder = io.fs.mkdtempSync(path.join(io.tmpdir, 'list-modeling-run-'));
  const reportFile = path.join(folder, 'report.json');
  let started;
  let outcome;
  try {
    const requestFile = path.join(folder, 'request.json');
    const request = { ...asked, report: reportFile, close: flags.close, handOver: !flags.close };
    io.fs.writeFileSync(requestFile, `${JSON.stringify(request, null, 1)}\n`, 'utf8');

    say(`Starting Rhino (${rhino.program}). It builds the list in a new model, which can take a minute.`);
    started = (io.startRhino ?? startRhino)(command, { env: { ...io.env, [REQUEST_VARIABLE]: requestFile } });
    outcome = await waitForReport({ reportFile, rhino: started, timeoutMs: timeoutSeconds * 1000, fs: io.fs, pollMs: io.pollMs });
  } finally {
    // The script in Rhino has read its request by now. A report that comes after this
    // has nobody waiting for it, and the script takes that in its stride.
    try {
      io.fs.rmSync(folder, { recursive: true, force: true });
    } catch {
      // A folder that stays behind in the temporary folder harms nothing.
    }
  }

  if (outcome.notStarted) throw runError(`Rhino could not be started (${rhino.program}): ${outcome.notStarted.message}`);
  if (outcome.timedOut) {
    // The Rhino that is stopped here is the one this call started, by its process id.
    if (flags.close) stopProcess(started.pid, io.platform);
    throw runError(
      `Rhino did not report within ${timeLimitText(timeoutSeconds)} (process id ${started.pid}).\n` +
        (flags.close
          ? 'It was stopped, as --close asks. --timeout sets a longer time; none sets no limit.'
          : 'It is left open, so that you can see what it waits for. --timeout sets a longer time; none sets no limit.'),
    );
  }
  if (outcome.ended) throw runError('Rhino ended without a report, so nothing is known about the model.');
  if (outcome.unreadable) throw runError(`The report of Rhino could not be read: ${outcome.unreadable}.`);

  // With --close the script ends Rhino after its report. A Rhino that does not end by
  // itself in time is stopped, by the process id it got when this call started it.
  if (flags.close && !(await waitForEnd(started, io.closeWaitMs ?? CLOSE_WAIT_MS, io.pollMs))) {
    stopProcess(started.pid, io.platform);
  }

  // Without --close, a saved model is handed over: the script closes the Rhino it was started
  // in, and a plain Rhino opens the model (see plainRhinoCommand). A Rhino that does not end
  // by itself in time is stopped by its process id; the new one opens the model all the same.
  const answer = outcome.report;
  const saved = text(answer.model) || modelFile;
  let plain = null;
  if (!flags.close && answer.ran === true && answer.saved === true && kindOf(saved, io.fs) === 'file') {
    if (!(await waitForEnd(started, io.closeWaitMs ?? CLOSE_WAIT_MS, io.pollMs))) stopProcess(started.pid, io.platform);
    plain = openInPlainRhino(rhino.program, saved, io);
  }

  return report(answer, { modelFile, close: flags.close, pid: started.pid, plain, say, io, backup });
}

// What Rhino reported, as the last lines of the call and its exit code.
function report(answer, { modelFile, close, pid, plain, say, io, backup }) {
  const summary = indented(text(answer.summary));
  const version = text(answer.pluginVersion);

  if (answer.pluginFound !== true) {
    throw usageError(
      'The List Modeling plugin is not installed in the Rhino that was started.\n' +
        `Install it (${INSTALL_PAGE}), restart Rhino, and run the command again.`,
    );
  }
  if (answer.ran !== true && text(answer.problem) === OLD_PLUGIN_PROBLEM) {
    throw usageError(
      `The List Modeling plugin in Rhino is version ${version || 'unknown'}, and this command is version ${toolVersion()}.\n` +
        '--run needs a plugin that can save a model, which this one cannot yet. Build or install the plugin again and restart Rhino.',
    );
  }
  if (answer.ran !== true) {
    if (summary === '') {
      throw runError(`The script in Rhino did not run the list:\n${indented(text(answer.problem) || 'it gave no reason')}`);
    }
    throw runError(`The run in Rhino had errors, so the model was not saved${backup !== null ? ' and is as it was' : ''}:\n${summary}`);
  }
  if (answer.saved !== true) {
    throw runError(`Rhino built the list, and the model could not be saved as ${modelFile}\n${summary}`);
  }

  const saved = text(answer.model) || modelFile;
  if (kindOf(saved, io.fs) !== 'file') {
    throw runError(`Rhino reported the model as saved, and the file is not there: ${saved}`);
  }

  say(`Rhino built the list${version ? ` (List Modeling ${version})` : ''}:`);
  if (summary !== '') say(summary);
  say(`The model was saved as ${saved}`);
  if (answer.embedded === true) say("The list is kept as the model's embedded list.");
  if (backup) say(`The model as it was before is kept in ${backup}`);
  if (close) say('Rhino was closed.');
  else if (plain && !plain.problem) say(`The Rhino that built it was closed. A new Rhino opens the model (process id ${plain.pid}).`);
  else if (plain) say(`The Rhino that built it was closed, and a Rhino to open the model could not be started: ${plain.problem}.`);
  else say(`Rhino stays open with the model (process id ${pid}).`);
  io.stdout.write(`${saved}\n`);
  return EXIT.ok;
}

/**
 * `--run <list> --into <model.3dm>`: builds the list as that model's own list, the way pasting
 * it into the model's Embedded List panel would, and replaces the model.
 *
 * - The checker reads the list with its Import paths starting at the model's folder.
 * - A model Rhino has open, which shows by a lock file beside it, stops the call.
 * - The model is copied into <model folder>/.backup/<yyyy-mm-dd-hhmmss>/ before Rhino starts;
 *   that copy is the safety, so nothing is asked, also with nobody at the terminal.
 * - Rhino builds the list in a new model with the old model's units and tolerance, keeps the
 *   list as the model's embedded list, and saves it over the model only when the build had no
 *   error; a failed build leaves the model as it was.
 * - A model that is not there is made new, with no copy, in the units of the list.
 */
async function runInto(flags, io, { listFile, listText, checker, machine, say }) {
  if (flags.into === '') throw usageError(`--into needs a model.\nUsage: ${INTO_USAGE}`);
  const modelFile = resolvePath(flags.into, io.cwd, io);
  if (!/\.3dm$/i.test(modelFile)) throw usageError(`--into takes a Rhino model (.3dm), and this is not one: ${modelFile}\nUsage: ${INTO_USAGE}`);
  const kind = kindOf(modelFile, io.fs);
  if (kind === 'folder') throw usageError(`--into names a folder, not a model: ${modelFile}`);
  const replaces = kind === 'file';

  // The list is the model's own: its Import paths start at the model's folder, as in the panel.
  const baseFolder = path.dirname(modelFile);
  const check = await checkList(listText, checker, machine, { baseFolder });
  if (!check.ok) throw runError(`The list was not built: ${check.note.replace(/^The list is not checked: /, '')}`);
  const found =
    check.errors.length + check.warnings.length === 0
      ? ['The checker found nothing wrong with the list.']
      : [`The checker found ${countText(check)} in the list:`, ...diagnosticLines(check).map((line) => `  ${line}`)];

  const backup = replaces ? path.join(baseFolder, BACKUP_FOLDER_NAME, recordStamp((io.now ?? (() => new Date()))()), path.basename(modelFile)) : null;
  const rhino = findRhino({ env: io.env, platform: io.platform, cwd: io.cwd, fs: io.fs, queryRegistry: io.queryRegistry });
  const timeoutSeconds = flags.timeoutSeconds ?? DEFAULTS.runTimeoutSeconds;
  const locked = replaces && kindOf(`${modelFile}.rhl`, io.fs) === 'file';

  if (flags.dryRun) {
    const lines = ['Dry run: Rhino is not started, nothing is copied and nothing is saved.', '', `List:     ${listFile}`];
    lines.push(`Checker:  ${found[0]}`, ...found.slice(1).map((line) => `        ${line}`));
    lines.push(
      `Model:    ${modelFile} (${replaces ? 'replaced when the list builds without an error' : 'not there yet: made new, in the units of the list'})`,
      `Imports:  start at ${baseFolder}, the folder of the model, as when the list is pasted into it`,
      `Backup:   ${backup ?? 'none: there is no model to keep'}`,
      '          The list is kept as the model\'s embedded list. Nothing is asked.',
    );
    if (locked) lines.push(`          ${modelFile}.rhl is beside the model: it is open in Rhino, and a real run stops here.`);
    if (rhino.program === null) {
      lines.push('Rhino:    not found: a real run stops before Rhino is started.', ...rhino.message.split('\n').map((line) => `          ${line}`));
    } else {
      lines.push(`Rhino:    ${rhino.program} (${rhinoSourceText(rhino.source)})`, `Command:  ${rhinoCommand(rhino.program, intoDriverPath(io.toolDir), { platform: io.platform }).line}`);
    }
    lines.push(
      `Close:    ${flags.close ? 'Rhino is closed when the model is saved' : 'a saved model opens in a new Rhino, and the Rhino that built it closes; with errors it stays open'}`,
      `Timeout:  ${timeLimitText(timeoutSeconds)}`,
    );
    io.stdout.write(`${lines.join('\n')}\n`);
    return check.errors.length > 0 ? EXIT.listHasErrors : EXIT.ok;
  }

  found.forEach(say);
  if (check.errors.length > 0) {
    say('The list has errors, so Rhino is not started and the model is left as it is.');
    return EXIT.listHasErrors;
  }
  if (locked) {
    throw usageError(
      `The model is open in Rhino (${modelFile}.rhl is beside it), so it is not replaced. Close it in Rhino first. ` +
        'A lock file left by a Rhino that was stopped can be removed.',
    );
  }
  if (rhino.program === null) throw usageError(rhino.message);

  try {
    if (backup) {
      io.fs.mkdirSync(path.dirname(backup), { recursive: true });
      io.fs.copyFileSync(modelFile, backup);
      say(`A copy of the model was kept before it is replaced: ${backup}`);
    } else {
      io.fs.mkdirSync(baseFolder, { recursive: true });
    }
  } catch (error) {
    throw usageError(`${backup ? `The copy of the model could not be made (${backup})` : `The folder of the model could not be made (${baseFolder})`}: ${error.message}`);
  }

  return buildInRhino({
    flags,
    io,
    rhino,
    driver: intoDriverPath(io.toolDir),
    request: { list: listFile, model: modelFile, baseFolder, like: replaces ? modelFile : null },
    modelFile,
    timeoutSeconds,
    say,
    backup,
  });
}

/** The folder beside a model that --into keeps its copies in, one dated folder for each call. */
export const BACKUP_FOLDER_NAME = '.backup';

const INTO_USAGE = 'listModeling --run <list-file> --into <model.3dm> [--close]';

const ADD_A_NAME = 'Add a line such as "- FileName: bracket" to the "# Document" block of the list.';

function noNameText(problem) {
  return `The file name property 'FileName' is missing, and the name of the list file cannot name a model: ${problem}.`;
}

// Everything but --into, --close, --timeout and --dry-run belongs to another job.
function refuseOtherOptions(flags) {
  const others = [];
  if (flags.images.length > 0) others.push(flags.images.length === 1 ? 'an image' : 'images');
  if (flags.config !== undefined) others.push('--config');
  if (flags.assemble !== undefined) others.push('--assemble');
  if (flags.listFile !== undefined) others.push('--list-file');
  if (flags.prompt !== undefined) others.push('--prompt');
  if (flags.aiTool !== undefined) others.push('--ai-tool');
  if (flags.model !== undefined) others.push('--model');
  if (flags.effort !== undefined) others.push('--effort');
  if (flags.process !== undefined) others.push('--process');
  if (flags.createMaterials) others.push('--create-materials');
  if (!flags.check) others.push('--no-check');
  if (flags.repairRounds !== undefined) others.push('--repair-rounds');
  if (flags.resolve !== undefined) others.push('--resolve');
  if (others.length === 0) return;

  const named = others.length === 1 ? others[0] : `${others.slice(0, -1).join(', ')} and ${others.at(-1)}`;
  throw usageError(
    `--run does not go with ${named}.\n` +
      'It takes a list file, and beside it only --into, --close, --timeout and --dry-run.\n' +
      `Usage: ${USAGE.run} [--timeout <seconds>] [--dry-run]`,
  );
}

function dryRunText({ listFile, listFolder, found, check, fallback, interactive, rhino, timeoutSeconds, close, io }) {
  const lines = ['Dry run: Rhino is not started, nothing is asked and nothing is saved.', '', `List:     ${listFile}`];
  lines.push(`Checker:  ${found[0]}`, ...found.slice(1).map((line) => `        ${line}`));
  if (check.errors.length > 0) {
    lines.push('', `The list has errors: a real run stops here, with exit code ${EXIT.listHasErrors}.`);
    return `${lines.join('\n')}\n`;
  }

  let name = check.fileName;
  if (name !== null) {
    lines.push(`Model:    ${name} (the FileName of the list)`);
  } else if (fallback.ok) {
    name = fallback.value;
    lines.push(
      `Model:    ${name} (the list has no FileName, so it is named after the list file)`,
      interactive
        ? '          A real run asks at the terminal whether to take this name.'
        : '          With nobody at the terminal, a real run takes this name and says so.',
    );
  } else {
    lines.push(
      'Model:    not settled',
      `          ${noNameText(fallback.problem)}`,
      interactive ? '          A real run asks at the terminal for a name.' : '          With nobody at the terminal, a real run stops here.',
    );
  }

  if (name !== null) {
    const modelFile = resolvePath(name, listFolder, io);
    lines.push(`Path:     ${modelFile}`);
    const kind = kindOf(modelFile, io.fs);
    if (kind === 'folder') lines.push('          This is a folder: a real run stops here.');
    if (kind === 'file') {
      lines.push(
        interactive
          ? '          The file exists already: a real run asks before it replaces it.'
          : '          The file exists already: with nobody at the terminal, a real run stops here.',
      );
    }
  }

  if (rhino.program === null) {
    lines.push('Rhino:    not found: a real run stops before Rhino is started.', ...rhino.message.split('\n').map((line) => `          ${line}`));
  } else {
    const command = rhinoCommand(rhino.program, driverPath(io.toolDir), { platform: io.platform });
    lines.push(
      `Rhino:    ${rhino.program} (${rhinoSourceText(rhino.source)})`,
      `Command:  ${command.line}`,
      `          The script finds its request through ${REQUEST_VARIABLE}.`,
    );
  }
  lines.push(
    `Close:    ${close ? 'Rhino is closed when the model is saved' : 'a saved model opens in a new Rhino, and the Rhino that built it closes; with errors it stays open'}`,
    `Timeout:  ${timeLimitText(timeoutSeconds)}`,
  );
  return `${lines.join('\n')}\n`;
}

// "file", "folder", or "none" when there is nothing of that name.
function kindOf(target, fs) {
  try {
    return fs.statSync(target).isDirectory() ? 'folder' : 'file';
  } catch {
    return 'none';
  }
}

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

// Each line two spaces in. An empty line stays empty.
function indented(lines) {
  return lines
    .split(/\r?\n/)
    .map((line) => (line === '' ? '' : `  ${line}`))
    .join('\n');
}
