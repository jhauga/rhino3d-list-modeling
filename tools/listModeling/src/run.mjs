// The whole flow of one call. Everything with a side effect (the file system, the streams,
// the environment, the program finder, the starting of programs) comes in through
// `overrides`, so each step can be tested without a real AI tool.

import nodeFs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { takeList } from './answer.mjs';
import { checkListParts, checkParts, describeAssembly, gatherFiles, importNotes, judgeImports, resolveImports } from './assemble.mjs';
import { checkList, countText, diagnosticLines, judgeMaterials, locateChecker, repairList } from './check.mjs';
import { USAGE, checkValues, helpText, parseCommandLine, toolVersion } from './cli.mjs';
import { PROMPT_FILE_NAME, readConfigFolder } from './configFolder.mjs';
import { oldVariableNotes } from './env.mjs';
import { EXIT, ToolError, runError, usageError } from './errors.mjs';
import { expandImages } from './expandImages.mjs';
import { classifyInputs, describeStaging, stageInputs } from './inputs.mjs';
import { newFolder } from './newFolder.mjs';
import { newReport } from './newReport.mjs';
import { loadRhino3dm } from './prepare/model3dm.mjs';
import { TOOL_DIR, buildPrompt, buildRepairPrompt, loadReference, sendsFitText } from './prompt.mjs';
import { AI_TOOL_NAMES, parseAiTool, parseEffort, resolvePath, resolveRequest, sourceText, timeLimitText } from './resolve.mjs';
import { resolveReport } from './resolveReport.mjs';
import { runList } from './runList.mjs';
import { describeSettings, oldSettingsPath, readSavedSettings, saveSettings, settingsPath } from './settings.mjs';
import { findProgram, runProgramSync, startProgram } from './spawn.mjs';
import { adapterFor, askAiTool, commandLine, extraArguments, locateProgram, programVariable, refusedText } from './tools/index.mjs';

// The line above and below the prompt in a dry run.
const DRY_RUN_RULE = '-'.repeat(72);

// Where a list goes when the file it was meant for cannot be written.
const RESCUED_LIST_FILE = 'list-modeling-last-list.md';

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
 * @param {boolean} [overrides.interactive] whether a person is at the terminal to answer a question of --run
 * @param {() => Promise<string | null>} [overrides.ask] gives one answer to a question, or null when the input has ended
 * @param {(key: string, value: string) => string | null} [overrides.queryRegistry] reads where Rhino is installed
 * @param {Function} [overrides.startRhino] starts Rhino for --run
 * @param {number} [overrides.pollMs] how often --run looks for the report of Rhino
 * @param {number} [overrides.closeWaitMs] with --close, how long Rhino gets to end by itself
 * @param {{ firstMs: number[], everyMs: number }} [overrides.waitNotes] when a run says that
 *   the AI tool is still working
 * @param {number} [overrides.stallMs] how long a followed AI tool may write nothing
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
      io.stderr.write(`listModeling: ${error.message}\n`);
      return error.exitCode;
    }
    io.stderr.write(`listModeling: an unexpected error stopped the run.\n${error?.stack ?? error}\n`);
    return EXIT.failed;
  }
}

async function main(argv, io) {
  const flags = parseCommandLine(argv);
  // The settings file, and the one of the command's earlier name, which is read until the
  // first exists.
  const where = { file: settingsPath(io), oldFile: oldSettingsPath(io) };
  const note = (text) => io.stderr.write(`Note: ${text}\n`);

  // The version is one line and nothing else. Every other call says when a variable is
  // still set under the command's earlier name, because it is no longer read.
  if (!flags.version || flags.help) oldVariableNotes(io.env, io.platform).forEach(note);

  if (flags.help) {
    io.stdout.write(`${helpText(toolVersion())}\n${savedSettingsText(where, io, note)}`);
    return EXIT.ok;
  }
  if (flags.version) {
    io.stdout.write(`${toolVersion()}\n`);
    return EXIT.ok;
  }

  // A job that is started by an option of its own comes before the one that makes a list.
  // --new comes first of all and always wins: whatever else is on the line, the call makes
  // one folder and ends, and a value another job would stop at is a warning there.
  if (flags.newFolders.length > 0) {
    const saved = readSavedSettings(where, io.fs);
    noteCarriedOver(saved, where, note);
    if (saved.problem) note(`the settings file is ignored (${saved.file}): ${saved.problem}.`);
    return newFolder(flags, saved.settings, io);
  }
  checkValues(flags);
  if (flags.into !== undefined && flags.run === undefined) {
    throw usageError(`--into goes with --run and with nothing else: it names the model a list is built into.
Usage: ${USAGE.run.replace(' [--close]', ' --into <model.3dm> [--close]')}`);
  }

  // A new report is filled in from the saved settings, as a new config folder is.
  if (flags.assemblyReport !== undefined) {
    const saved = readSavedSettings(where, io.fs);
    noteCarriedOver(saved, where, note);
    if (saved.problem) note(`the settings file is ignored (${saved.file}): ${saved.problem}.`);
    return newReport(flags, saved.settings, io);
  }
  if (flags.run !== undefined) return runList(flags, io);
  // A resolve run takes the AI tool, the model and the effort from the saved settings
  // when neither the command line nor the report says.
  if (flags.resolve !== undefined) {
    const saved = readSavedSettings(where, io.fs);
    noteCarriedOver(saved, where, note);
    if (saved.problem) note(`the settings file is ignored (${saved.file}): ${saved.problem}.`);
    return resolveReport(flags, { settings: saved.settings, file: saved.file }, io);
  }
  if (flags.close) throw usageError(`--close goes with --run or --resolve and with nothing else.\nUsage: ${USAGE.run}`);

  // The config folder: the one --config names, or the one --assemble names or means.
  const configWritten = configFolderOf(flags, io);
  if (flags.images.length === 0 && configWritten === undefined) {
    return withoutAnImage(flags, where, io, note);
  }

  const saved = readSavedSettings(where, io.fs);
  noteCarriedOver(saved, where, note);
  if (saved.problem) note(`the settings file is ignored (${saved.file}): ${saved.problem}.`);

  let configFolder;
  if (configWritten !== undefined) {
    configFolder = readConfigFolder(configWritten, io, flags.config === undefined ? '--assemble' : '--config');
    configFolder.notes.forEach(note);
  }

  const request = resolveRequest({
    flags,
    config: configFolder?.config,
    configFile: configFolder?.file,
    configFolder: configFolder?.folder,
    saved: saved.settings,
    savedFile: saved.file,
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

  // A pattern or a folder becomes its files here, and each file is then checked like one
  // that was named by its own path.
  let expanded = expandImages(request.imageSources, io);
  expanded.notes.forEach(note);
  // In an assembly run the files of image are the parts, and the files of sketch come
  // after them. The rules for the parts are checked before anything is staged, and so is
  // every part that is a list; no AI is asked for an assembly that cannot be one.
  let assemblyLine;
  if (request.assemble) {
    const sketches =
      request.sketchSources.length > 0 ? expandImages(request.sketchSources, io) : { files: [], origins: [], counts: [], notes: [] };
    sketches.notes.forEach(note);
    expanded = gatherFiles({ parts: expanded, sketches, configFile: configFolder?.file, listFile: request.listFile, platform: io.platform });
    expanded.notes.forEach(note);
  }
  const inputs = classifyInputs(expanded.files, { fs: io.fs, origins: expanded.origins, counts: expanded.counts, roles: expanded.roles });
  if (request.assemble) {
    checkParts(inputs);
    assemblyLine = describeAssembly(inputs, request.type);
    note(assemblyLine);
    await checkListParts(inputs, io);
  }
  // An assembly run reads the texts of its type after the guide, a run whose parts must fit
  // reads the text on fits and fasteners after those, and a run that asks for render
  // materials reads the text on materials after that.
  const fit = sendsFitText({ assemble: request.assemble === true, type: request.type, process: request.process });
  const reference = loadReference({
    fs: io.fs,
    toolDir: io.toolDir,
    assemble: request.assemble ? request.type : undefined,
    fit,
    materials: request.createMaterials,
  });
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
    whole: request.assemble === true,
  });

  // A dry run keeps the staging folder, so the person can look at what would be sent.
  let keepStaging = false;
  try {
    staging.notes.forEach(note);

    const parts = { reference, staging, description: request.prompt, files: adapter.files, process: request.process };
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
        dryRunText({ request, configFile: configFolder?.file, staging, prompt, adapter, program, command: buildCommand(prompt), assemblyLine, fit }),
      );
      keepStaging = true;
      return EXIT.ok;
    }

    const say = (line) => io.stderr.write(`${line}\n`);
    const ask = async (text) => {
      const answer = await askAiTool(
        { adapter, program, command: buildCommand(text), model, timeoutSeconds: request.timeoutSeconds },
        { env: io.env, platform: io.platform, startProgram: io.startProgram, fs: io.fs, say, waitNotes: io.waitNotes, stallMs: io.stallMs },
      );
      io.stderr.write(answeredText(adapter.name, answer));
      const refused = refusedText(adapter.name, answer.details);
      if (refused) say(refused);
      return answer.text;
    };

    const using = [model ? `model ${model.sent}` : null, effort.value ? `effort ${effort.value}` : null].filter(Boolean);
    say(`Asking ${adapter.name} for the list${using.length > 0 ? ` (${using.join(', ')})` : ''}. This can take several minutes.`);
    let list = takeList(await ask(prompt), { fs: io.fs, tmpdir: io.tmpdir });

    // In an assembly run the answer names the files it imports by the file names of the
    // parts. They are turned into paths before the list is written, checked or not.
    const assembly = request.assemble ? { type: request.type, parts: inputs.filter((input) => input.role === 'part') } : undefined;

    let exitCode = EXIT.ok;
    if (request.check) {
      const checked = await checkAndRepair(list, { request, parts, ask, say, note, io, assembly });
      list = checked.list;
      if (checked.errors > 0) exitCode = EXIT.listHasErrors;
    } else if (assembly) {
      list = await namesToPaths(list, { request, note, io, assembly });
    }

    writeList(list, request.listFile, io);
    return exitCode;
  } finally {
    if (!keepStaging) staging.cleanup();
  }
}

// The config folder of a call, as written: what --config names, or what --assemble names
// or means. --assemble takes the next word as its folder, as --config does; beside
// --config it stands alone; alone, it means the current folder when that holds a
// prompt.md. Undefined when neither option is given.
function configFolderOf(flags, io) {
  if (flags.assemble === undefined) return flags.config;

  if (flags.assemble !== '') {
    if (flags.config !== undefined && !sameConfigFolder(flags.config, flags.assemble, io)) {
      throw usageError(
        `--config names "${flags.config}" and --assemble names "${flags.assemble}". ` +
          '--assemble takes the next word as its folder: write it last, or before another option.',
      );
    }
    return flags.assemble;
  }
  if (flags.config !== undefined) return flags.config;

  let here = false;
  try {
    here = io.fs.statSync(path.join(io.cwd, PROMPT_FILE_NAME)).isFile();
  } catch {
    // No prompt.md in the current folder.
  }
  if (!here) throw usageError(`--assemble needs a config folder: ${USAGE.assemble}. This folder has no ${PROMPT_FILE_NAME}.`);
  return io.cwd;
}

// Whether two ways of writing a config folder lead to one prompt.md. A folder stands for
// the prompt.md in it.
function sameConfigFolder(first, second, io) {
  const target = (written) => {
    const full = resolvePath(written, io.cwd, io);
    let isFolder = false;
    try {
      isFolder = io.fs.statSync(full).isDirectory();
    } catch {
      // Not there: the reading of the config folder says so.
    }
    const file = isFolder ? path.join(full, PROMPT_FILE_NAME) : full;
    return io.platform === 'linux' ? file : file.toLowerCase();
  };
  return target(first) === target(second);
}

// Reads the list with the checker and, when it has errors, sends it back to the AI for as
// many rounds as are allowed. Without the checker the list is passed on unchecked, with a
// note that says how to get it.
//
// In an assembly run the answer writes the file names of the parts after Import, which are
// no paths yet. The checker is then given no folder, each import line is judged against
// the parts, and a name that is no part is an error a repair round is told. A repair round
// gets the list as the AI wrote it, with names. The list that is returned has paths.
//
// A run that asks for render materials also judges what the list declares and sets: a list
// without a material, and a material that is set and not declared, are errors a repair
// round is told.
async function checkAndRepair(list, { request, parts, ask, say, note, io, assembly }) {
  const checker = locateChecker({ findProgram: io.findProgram, fs: io.fs, toolDir: io.toolDir, checkerDll: io.checkerDll });
  if (!checker.ok) {
    note(checker.note);
    if (assembly) note(NAMES_NOT_PATHS);
    return { list, errors: 0 };
  }
  const machine = { startProgram: io.startProgram, env: io.env, platform: io.platform };
  const listFolder = request.listFile === null ? null : path.dirname(request.listFile);
  // A list that goes to a file has a folder, which is where its relative import paths
  // start: a file it imports and that is not there is an error the repair round sees.
  const judge = request.createMaterials ? judgeMaterials : (checked) => checked;
  const check = assembly
    ? async (text) => judge(judgeImports(await checkList(text, checker, machine), text, assembly.parts, listFolder, io.platform))
    : async (text) => judge(await checkList(text, checker, machine, { baseFolder: listFolder }));
  const first = await check(list);
  if (!first.ok) {
    note(first.note);
    if (assembly) note(NAMES_NOT_PATHS);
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
    checkAgain: check,
    say,
  });

  const left = best.check.errors.length;
  if (left > 0) {
    say(`The list still has ${left} ${left === 1 ? 'error' : 'errors'}. It is written as it is, and the exit code is ${EXIT.listHasErrors}.`);
  }
  if (!assembly) return { list: best.list, errors: left };

  // The list as it is written: each import line with the path of its part.
  const resolved = resolveImports(best.list, best.check.imports, assembly.parts, listFolder, io.platform);
  importNotes(assembly.type, assembly.parts, resolved.used).forEach(note);
  return { list: resolved.text, errors: left };
}

const NAMES_NOT_PATHS = 'the names after Import are not turned into paths, which needs the checker. The list imports nothing until they are.';

// --no-check in an assembly run: the answer is not checked, and its import lines still get
// their paths. That needs the checker, which says which lines import. A name that is no
// part is left as it is, with a note.
async function namesToPaths(list, { request, note, io, assembly }) {
  const checker = locateChecker({ findProgram: io.findProgram, fs: io.fs, toolDir: io.toolDir, checkerDll: io.checkerDll });
  const read = checker.ok
    ? await checkList(list, checker, { startProgram: io.startProgram, env: io.env, platform: io.platform })
    : { ok: false };
  if (!read.ok) {
    note(NAMES_NOT_PATHS);
    return list;
  }
  const listFolder = request.listFile === null ? null : path.dirname(request.listFile);
  const resolved = resolveImports(list, read.imports, assembly.parts, listFolder, io.platform);
  for (const error of resolved.errors) note(`line ${error.line}: ${error.message} The line is left as it is.`);
  importNotes(assembly.type, assembly.parts, resolved.used).forEach(note);
  return resolved.text;
}

// No image and no config folder: save -a, -m and -e when they are given, show the help
// when nothing is.
function withoutAnImage(flags, where, io, note) {
  const settingsFile = where.file;
  const changes = {};
  if (flags.aiTool !== undefined) changes.aiTool = flags.aiTool;
  if (flags.model !== undefined) changes.model = flags.model;
  if (flags.effort !== undefined) changes.effort = flags.effort;
  const saving = Object.keys(changes).length > 0;

  const runOnly = [];
  if (flags.listFile !== undefined) runOnly.push('--list-file');
  if (flags.prompt !== undefined) runOnly.push('--prompt');
  if (flags.timeoutSeconds !== undefined) runOnly.push('--timeout');
  if (flags.process !== undefined) runOnly.push('--process');
  if (flags.createMaterials) runOnly.push('--create-materials');
  if (flags.repairRounds !== undefined) runOnly.push('--repair-rounds');
  if (!flags.check) runOnly.push('--no-check');
  if (flags.dryRun) runOnly.push('--dry-run');

  if (runOnly.length > 0) {
    const hint = saving ? ' To save the AI tool, model or effort, give only -a, -m or -e.' : '';
    throw usageError(`No image was given, and ${runOnly.join(', ')} ${runOnly.length > 1 ? 'need' : 'needs'} one.${hint}`);
  }

  if (!saving) {
    io.stdout.write(`${helpText(toolVersion())}\n${savedSettingsText(where, io, note)}`);
    return EXIT.ok;
  }

  // A word that no run would accept is not saved. The words are kept as typed, in lower
  // case, and are read again at run time.
  if (changes.aiTool) parseAiTool(changes.aiTool);
  if (changes.effort) parseEffort(changes.effort);

  const before = readSavedSettings(where, io.fs);
  noteCarriedOver(before, where, note);
  if (before.problem) {
    // A file of the earlier name that cannot be read is left as it is; the new file is written.
    note(
      before.carriedOver
        ? `the settings file is ignored (${before.file}): ${before.problem}.`
        : `the settings file is written anew (${settingsFile}): ${before.problem}.`,
    );
  }
  try {
    saveSettings(settingsFile, changes, io.fs, where.oldFile);
  } catch (error) {
    throw runError(`The settings could not be saved to ${settingsFile}: ${error.message}`);
  }
  io.stdout.write(savedSettingsText(where, io, note));
  return EXIT.ok;
}

// The saved settings as text. While they are still read from the file of the command's
// earlier name, that is the file the text names, and one note says where the next save goes.
function savedSettingsText(where, io, note) {
  const saved = readSavedSettings(where, io.fs);
  noteCarriedOver(saved, where, note);
  let text = describeSettings({ file: saved.file, exists: saved.exists, settings: saved.settings, toolOrder: AI_TOOL_NAMES });
  if (saved.problem) text += `  The file could not be read: ${saved.problem}.\n`;
  return text;
}

// Settings saved before the command was renamed are read where they are. A save never
// changes that file: it writes the file of today, which is read from then on.
function noteCarriedOver(saved, where, note) {
  if (!saved.carriedOver) return;
  note(
    `the saved settings are read from ${saved.file}, where the command kept them under its earlier name. ` +
      `The next save writes ${where.file}`,
  );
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

function dryRunText({ request, configFile, staging, prompt, adapter, program, command, assemblyLine, fit }) {
  const choice = (entry) => (entry.value === undefined ? "the AI tool's own default" : `${entry.value} (${sourceText(entry.source)})`);
  // The prompt is long, so it comes first and the short facts of the run stay in view below it.
  const lines = [
    'Dry run: nothing is sent and no AI tool is started.',
    // An assembly run says what it works with before the prompt.
    ...(assemblyLine ? [assemblyLine] : []),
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
    `Timeout:  ${timeLimitText(request.timeoutSeconds)} (${sourceText(request.timeoutSource)})`,
    `Check:    ${request.check ? `on, ${request.repairRounds} repair ${request.repairRounds === 1 ? 'round' : 'rounds'}` : 'off'}`,
    `Process:  ${request.process ?? 'none'} (${sourceText(request.processSource)})`,
    `Fit text: ${fit ? 'yes, prompts/fit.md is sent' : 'no'}`,
    `Materials: ${request.createMaterials ? `yes, prompts/materials.md is sent (${sourceText(request.createMaterialsSource)})` : 'no'}`,
    'Description from the person:',
    ...(request.prompt === '' ? ['  (none)'] : request.prompt.split(/\r?\n/).map((line) => `  ${line}`)),
  ];
  return `${lines.join('\n')}\n`;
}
