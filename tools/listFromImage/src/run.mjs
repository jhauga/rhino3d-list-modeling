// The whole flow of one call. Everything with a side effect (the file system, the streams,
// the environment, the program finder, the starting of programs) comes in through
// `overrides`, so each step can be tested without a real AI tool.

import nodeFs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { takeList } from './answer.mjs';
import { checkList, countText, diagnosticLines, locateChecker, repairList } from './check.mjs';
import { helpText, parseCommandLine, toolVersion } from './cli.mjs';
import { readConfigFolder } from './configFolder.mjs';
import { EXIT, ToolError, runError, usageError } from './errors.mjs';
import { classifyInputs, describeStaging, stageInputs } from './inputs.mjs';
import { loadRhino3dm } from './prepare/model3dm.mjs';
import { TOOL_DIR, buildPrompt, buildRepairPrompt, loadReference } from './prompt.mjs';
import { AI_TOOL_NAMES, parseAiTool, parseEffort, resolveRequest, sourceText } from './resolve.mjs';
import { describeSettings, readSettings, saveSettings, settingsPath } from './settings.mjs';
import { findProgram, runProgramSync, startProgram } from './spawn.mjs';
import { adapterFor, askAiTool, commandLine, extraArguments, locateProgram, programVariable } from './tools/index.mjs';

// The line above and below the prompt in a dry run.
const DRY_RUN_RULE = '-'.repeat(72);

// Where a list goes when the file it was meant for cannot be written.
const RESCUED_LIST_FILE = 'list-from-image-last-list.md';

/**
 * Runs the command and returns its exit code. Nothing is thrown: an error becomes a
 * message on standard error and a code.
 *
 * @param {string[]} argv the arguments after the command
 * @param {object} [overrides] replacements for the parts of the machine the run touches
 * @param {Record<string, string | undefined>} [overrides.env]
 * @param {string} [overrides.platform]
 * @param {string} [overrides.cwd]
 * @param {string} [overrides.homedir]
 * @param {{ write: (text: string) => unknown }} [overrides.stdout]
 * @param {{ write: (text: string) => unknown }} [overrides.stderr]
 * @param {object} [overrides.fs] an object with the synchronous functions of `node:fs`
 * @param {(name: string) => string | null} [overrides.findProgram]
 * @param {string} [overrides.tmpdir] the folder the staging folder is made in
 * @param {Function} [overrides.runProgram] starts a converter and waits for it
 * @param {Function} [overrides.startProgram] starts the AI tool and waits for it
 * @param {string} [overrides.toolDir] the tool's folder, where the guide and the repository are found
 * @param {string} [overrides.checkerDll] the checker to use in place of the built one
 * @param {(name: string) => Promise<object>} [overrides.importModule] loads the package that reads Rhino models
 * @param {string} [overrides.nodeVersion] the version of Node.js, which that package has a say about
 * @returns {Promise<number>}
 */
export async function run(argv, overrides = {}) {
  const io = {
    env: process.env,
    platform: process.platform,
    cwd: process.cwd(),
    homedir: os.homedir(),
    stdout: process.stdout,
    stderr: process.stderr,
    fs: nodeFs,
    tmpdir: os.tmpdir(),
    runProgram: runProgramSync,
    startProgram,
    ...overrides,
  };
  io.findProgram ??= (name) => findProgram(name, { env: io.env, platform: io.platform });

  try {
    return await main(argv, io);
  } catch (error) {
    if (error instanceof ToolError) {
      io.stderr.write(`listFromImage: ${error.message}\n`);
      return error.exitCode;
    }
    io.stderr.write(`listFromImage: an unexpected error stopped the run.\n${error?.stack ?? error}\n`);
    return EXIT.failed;
  }
}

async function main(argv, io) {
  const flags = parseCommandLine(argv);
  const settingsFile = settingsPath(io);
  const note = (text) => io.stderr.write(`Note: ${text}\n`);

  if (flags.help) {
    io.stdout.write(`${helpText(toolVersion())}\n${savedSettingsText(settingsFile, io)}`);
    return EXIT.ok;
  }
  if (flags.version) {
    io.stdout.write(`${toolVersion()}\n`);
    return EXIT.ok;
  }

  if (flags.images.length === 0 && flags.config === undefined) {
    return withoutAnImage(flags, settingsFile, io);
  }

  const saved = readSettings(settingsFile, io.fs);
  if (saved.problem) note(`the settings file is ignored (${settingsFile}): ${saved.problem}.`);

  let configFolder;
  if (flags.config !== undefined) {
    configFolder = readConfigFolder(flags.config, io);
    configFolder.notes.forEach(note);
  }

  const request = resolveRequest({
    flags,
    config: configFolder?.config,
    configFile: configFolder?.file,
    saved: saved.settings,
    savedFile: settingsFile,
    cwd: io.cwd,
    homedir: io.homedir,
    platform: io.platform,
    findProgram: io.findProgram,
  });
  request.notes.forEach(note);

  // The AI tool: its program, and the names it wants for the model and the effort.
  const adapter = adapterFor(request.aiTool.value);
  const program = locateProgram(adapter, io);
  if (program === null && !request.dryRun) {
    throw usageError(
      `The AI tool ${adapter.name} was not found on PATH.\n` +
        `Install it, choose another one with --ai-tool, or name its program with ${programVariable(adapter.name)}.`,
    );
  }
  const model =
    request.model.value === undefined ? undefined : { written: request.model.value, sent: adapter.model(request.model.value) };
  const effort = request.effort.value === undefined ? {} : adapter.effort(request.effort.value);
  if (effort.note) note(effort.note);

  const inputs = classifyInputs(request.images, io);
  const reference = loadReference({ fs: io.fs, toolDir: io.toolDir });
  if (!request.dryRun && request.listFile !== null) prepareListFile(request.listFile, io.fs);

  // Reading a Rhino model needs a package that is loaded only when one is given.
  const firstModel = inputs.find((input) => input.kind === 'model3dm');
  const rhino = firstModel
    ? await loadRhino3dm({ importModule: io.importModule, nodeVersion: io.nodeVersion, toolDir: io.toolDir ?? TOOL_DIR, file: firstModel.path })
    : undefined;

  const staging = stageInputs(inputs, {
    fs: io.fs,
    tmpdir: io.tmpdir,
    findProgram: io.findProgram,
    runProgram: io.runProgram,
    aiTool: adapter.name,
    canReadPdf: adapter.reads.pdf,
    rhino,
  });

  // A dry run keeps the staging folder, so the person can look at what would be sent.
  let keepStaging = false;
  try {
    staging.notes.forEach(note);

    const parts = { reference, staging, description: request.prompt, files: adapter.files };
    const prompt = buildPrompt(parts);
    // The command for one prompt. Every call of the run is built the same way.
    const buildCommand = (text) =>
      adapter.build({
        prompt: text,
        staging,
        files: staging.inputs.flatMap((input) => input.files.map((file) => file.name)),
        model: model?.sent,
        effort: effort.value,
        extraArgs: extraArguments(io.env, io.platform),
      });

    if (request.dryRun) {
      io.stdout.write(
        dryRunText({ request, configFile: configFolder?.file, staging, prompt, adapter, program, command: buildCommand(prompt) }),
      );
      keepStaging = true;
      return EXIT.ok;
    }

    const say = (line) => io.stderr.write(`${line}\n`);
    const ask = async (text) => {
      const answer = await askAiTool(
        { adapter, program, command: buildCommand(text), model, timeoutSeconds: request.timeoutSeconds },
        { env: io.env, platform: io.platform, startProgram: io.startProgram, fs: io.fs },
      );
      io.stderr.write(answeredText(adapter.name, answer));
      return answer.text;
    };

    const using = [model ? `model ${model.sent}` : null, effort.value ? `effort ${effort.value}` : null].filter(Boolean);
    say(`Asking ${adapter.name} for the list${using.length > 0 ? ` (${using.join(', ')})` : ''}. This can take several minutes.`);
    let list = takeList(await ask(prompt), { fs: io.fs, tmpdir: io.tmpdir });

    let exitCode = EXIT.ok;
    if (request.check) {
      const checked = await checkAndRepair(list, { request, parts, ask, say, note, io });
      list = checked.list;
      if (checked.errors > 0) exitCode = EXIT.listHasErrors;
    }

    writeList(list, request.listFile, io);
    return exitCode;
  } finally {
    if (!keepStaging) staging.cleanup();
  }
}

// Reads the list with the checker and, when it has errors, sends it back to the AI for as
// many rounds as are allowed. Without the checker the list is passed on unchecked, with a
// note that says how to get it.
async function checkAndRepair(list, { request, parts, ask, say, note, io }) {
  const checker = locateChecker({ findProgram: io.findProgram, fs: io.fs, toolDir: io.toolDir, checkerDll: io.checkerDll });
  if (!checker.ok) {
    note(checker.note);
    return { list, errors: 0 };
  }
  const machine = { startProgram: io.startProgram, env: io.env, platform: io.platform };
  const first = await checkList(list, checker, machine);
  if (!first.ok) {
    note(first.note);
    return { list, errors: 0 };
  }

  if (first.errors.length === 0 && first.warnings.length === 0) {
    say('The checker found nothing wrong with the list.');
  } else {
    say(`The checker found ${countText(first)} in the list:`);
    for (const line of diagnosticLines(first)) say(`  ${line}`);
  }

  const best = await repairList({
    list,
    check: first,
    rounds: request.repairRounds,
    ask: (current, check) => ask(buildRepairPrompt({ ...parts, list: current, report: diagnosticLines(check, { infos: true }) })),
    checkAgain: (text) => checkList(text, checker, machine),
    say,
  });

  const left = best.check.errors.length;
  if (left > 0) {
    say(`The list still has ${left} ${left === 1 ? 'error' : 'errors'}. It is written as it is, and the exit code is ${EXIT.listHasErrors}.`);
  }
  return { list: best.list, errors: left };
}

// No image and no config folder: save -a, -m and -e when they are given, show the help
// when nothing is.
function withoutAnImage(flags, settingsFile, io) {
  const changes = {};
  if (flags.aiTool !== undefined) changes.aiTool = flags.aiTool;
  if (flags.model !== undefined) changes.model = flags.model;
  if (flags.effort !== undefined) changes.effort = flags.effort;
  const saving = Object.keys(changes).length > 0;

  const runOnly = [];
  if (flags.listFile !== undefined) runOnly.push('--list-file');
  if (flags.prompt !== undefined) runOnly.push('--prompt');
  if (flags.timeoutSeconds !== undefined) runOnly.push('--timeout');
  if (flags.repairRounds !== undefined) runOnly.push('--repair-rounds');
  if (!flags.check) runOnly.push('--no-check');
  if (flags.dryRun) runOnly.push('--dry-run');

  if (runOnly.length > 0) {
    const hint = saving ? ' To save the AI tool, model or effort, give only -a, -m or -e.' : '';
    throw usageError(`No image was given, and ${runOnly.join(', ')} ${runOnly.length > 1 ? 'need' : 'needs'} one.${hint}`);
  }

  if (!saving) {
    io.stdout.write(`${helpText(toolVersion())}\n${savedSettingsText(settingsFile, io)}`);
    return EXIT.ok;
  }

  // A word that no run would accept is not saved. The words are kept as typed, in lower
  // case, and are read again at run time.
  if (changes.aiTool) parseAiTool(changes.aiTool);
  if (changes.effort) parseEffort(changes.effort);

  const before = readSettings(settingsFile, io.fs);
  if (before.problem) {
    io.stderr.write(`Note: the settings file is written anew (${settingsFile}): ${before.problem}.\n`);
  }
  try {
    saveSettings(settingsFile, changes, io.fs);
  } catch (error) {
    throw runError(`The settings could not be saved to ${settingsFile}: ${error.message}`);
  }
  io.stdout.write(savedSettingsText(settingsFile, io));
  return EXIT.ok;
}

function savedSettingsText(settingsFile, io) {
  const saved = readSettings(settingsFile, io.fs);
  let text = describeSettings({ file: settingsFile, exists: saved.exists, settings: saved.settings, toolOrder: AI_TOOL_NAMES });
  if (saved.problem) text += `  The file could not be read: ${saved.problem}.\n`;
  return text;
}

// Makes the folder of the list file before the AI is asked, so that an answer that cost
// time and usage is not lost to a path that cannot be written.
function prepareListFile(file, fs) {
  let isFolder = false;
  try {
    isFolder = fs.statSync(file).isDirectory();
  } catch {
    // Not there yet, which is the usual case.
  }
  if (isFolder) throw usageError(`The list file is a folder: ${file}\nGive the path of a file, for example one that ends in .md.`);
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
  } catch (error) {
    throw usageError(`The folder of the list file could not be made (${file}): ${error.message}`);
  }
}

// The list goes to standard output, which then holds nothing else, or to the list file,
// and standard output stays empty.
function writeList(list, listFile, io) {
  if (listFile === null) {
    io.stdout.write(list);
    return EXIT.ok;
  }
  try {
    io.fs.mkdirSync(path.dirname(listFile), { recursive: true });
    io.fs.writeFileSync(listFile, list, 'utf8');
  } catch (error) {
    const rescued = path.join(io.tmpdir, RESCUED_LIST_FILE);
    let where = `It was saved to ${rescued} instead.`;
    try {
      io.fs.writeFileSync(rescued, list, 'utf8');
    } catch {
      where = 'It could not be saved anywhere else either.';
    }
    throw runError(`The list could not be written to ${listFile}: ${error.message}\n${where}`);
  }
  io.stderr.write(`The list was written to ${listFile}\n`);
  return EXIT.ok;
}

// One line on standard error that says the AI tool is done, with what it reports of itself.
function answeredText(name, answer) {
  const seconds = Math.max(1, Math.round(answer.durationMs / 1000));
  const facts = [];
  const details = answer.details ?? {};
  if (details.models?.length > 0) facts.push(details.models.join(' and '));
  if (typeof details.turns === 'number') facts.push(details.turns === 1 ? '1 turn' : `${details.turns} turns`);
  if (typeof details.costUsd === 'number') facts.push(`$${details.costUsd.toFixed(4)}`);
  return `${name} answered after ${seconds} ${seconds === 1 ? 'second' : 'seconds'}${facts.length > 0 ? ` (${facts.join(', ')})` : ''}.\n`;
}

function dryRunText({ request, configFile, staging, prompt, adapter, program, command }) {
  const choice = (entry) => (entry.value === undefined ? "the AI tool's own default" : `${entry.value} (${sourceText(entry.source)})`);
  // The prompt is long, so it comes first and the short facts of the run stay in view below it.
  const lines = [
    'Dry run: nothing is sent and no AI tool is started.',
    '',
    `The prompt that would be sent (${prompt.length} characters):`,
    DRY_RUN_RULE,
    prompt.trimEnd(),
    DRY_RUN_RULE,
    '',
    ...(configFile ? [`Config:   ${configFile}`] : []),
    `AI tool:  ${request.aiTool.value} (${sourceText(request.aiTool.source)})`,
    `Model:    ${choice(request.model)}`,
    `Effort:   ${choice(request.effort)}`,
    ...describeStaging(staging),
    `Command:  ${commandLine(program ?? adapter.programs[0], command.args)}`,
    '          It is started in the staging folder and gets the prompt on standard input.',
    ...(program === null ? [`          ${adapter.name} was not found on PATH: a real run would stop before this.`] : []),
    `List:     ${request.listFile ?? 'standard output'}`,
    `Timeout:  ${request.timeoutSeconds} seconds`,
    `Check:    ${request.check ? `on, ${request.repairRounds} repair ${request.repairRounds === 1 ? 'round' : 'rounds'}` : 'off'}`,
    'Description from the person:',
    ...(request.prompt === '' ? ['  (none)'] : request.prompt.split(/\r?\n/).map((line) => `  ${line}`)),
  ];
  return `${lines.join('\n')}\n`;
}
