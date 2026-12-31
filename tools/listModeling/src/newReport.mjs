// --assembly-report: writes a prefilled assembly-report.md into a config folder. The file
// is filled in the way --new fills a prompt.md: from the options given with it, then from
// the saved settings. When the folder holds the assembly's model, the files it links are
// listed in a note, so that they can be copied into entries.
//
// Nothing is sent to an AI, Rhino is not started and nothing is saved. A report that is
// there is never written over.

import path from 'node:path';

import { REPORT_FILE_NAME, isInside, linesThatReadBackDifferently, linkedFile, reportFileText } from './assemblyReport.mjs';
import { USAGE } from './cli.mjs';
import { EXIT, ToolError, usageError } from './errors.mjs';
import { loadRhino3dm, readAssemblyLinks } from './prepare/model3dm.mjs';
import { TOOL_DIR } from './prompt.mjs';
import { NO_TIME_LIMIT, parseAiTool, parseEffort, resolvePath } from './resolve.mjs';

// The model a folder's assembly is expected under.
const ASSEMBLY_FILE_NAME = 'assembly.3dm';

/**
 * Runs `--assembly-report [folder]` and returns the exit code.
 *
 * @param {object} flags the result of `parseCommandLine`, with `assemblyReport` set
 * @param {Record<string, string>} saved the saved settings: `aiTool`, `model`, `effort`
 * @param {object} io the machine of the run, as `run()` builds it
 * @returns {Promise<number>}
 */
export async function newReport(flags, saved, io) {
  const warn = (text) => io.stderr.write(`Warning: ${text}\n`);
  const note = (text) => io.stderr.write(`Note: ${text}\n`);
  const paths = io.platform === 'win32' ? path.win32 : path.posix;

  refuseOtherOptions(flags);

  // ---- the folder -----------------------------------------------------------------------
  // A bare --assembly-report means the folder the command is run in.
  const folder = flags.assemblyReport === '' ? io.cwd : resolvePath(flags.assemblyReport, io.cwd, io);
  switch (kindOf(folder, io.fs)) {
    case 'folder':
      break;
    case 'file':
      throw usageError(`This is a file, not a folder: ${folder}\n--assembly-report writes ${REPORT_FILE_NAME} into a folder.\nUsage: ${USAGE.assemblyReport}`);
    default:
      throw usageError(`The folder was not found: ${folder}\n--assembly-report writes ${REPORT_FILE_NAME} into a folder that is there.\nUsage: ${USAGE.assemblyReport}`);
  }

  const file = paths.join(folder, REPORT_FILE_NAME);
  const exists = kindOf(file, io.fs) !== 'none';
  if (exists && !flags.dryRun) throw usageError(`The folder has a report already: ${file}. Remove it or edit it.`);

  // ---- what the report holds ----------------------------------------------------------------
  // An option that cannot be used is a wrong call. A saved setting that cannot be used is
  // left out without a word; a run that reads it says so.
  const aiTool = flags.aiTool !== undefined ? (flags.aiTool === '' ? '' : parseAiTool(flags.aiTool)) : usable(saved.aiTool, parseAiTool);
  const model = flags.model ?? saved.model ?? '';
  const effort = flags.effort !== undefined ? (flags.effort === '' ? '' : parseEffort(flags.effort)) : usable(saved.effort, parseEffort);
  // The time limit of a resolve run is none unless one is given.
  const timeout = flags.timeoutSeconds === undefined || flags.timeoutSeconds === NO_TIME_LIMIT ? 'none' : String(flags.timeoutSeconds);

  const assembly = assemblyOf(folder, io.fs);
  if (assembly.name === '') {
    note(
      assembly.models === 0
        ? 'the folder holds no Rhino model, so the assembly line of the report is left empty.'
        : `the folder holds ${assembly.models} Rhino models and none is named ${ASSEMBLY_FILE_NAME}, so the assembly line of the report is left empty.`,
    );
  }

  let linked = { parts: [], elsewhere: 0 };
  if (assembly.name !== '') {
    try {
      linked = await linkedParts(paths.join(folder, assembly.name), folder, io, paths);
    } catch (error) {
      if (!(error instanceof ToolError)) throw error;
      note(`the parts of ${assembly.name} are not listed in the report: ${error.message.split(/\r?\n/).join(' ')}`);
    }
  }

  const values = { aiTool, model, effort, timeout, assembly: assembly.name, parts: linked.parts, partsElsewhere: linked.elsewhere };
  const text = reportFileText(values);
  for (const key of linesThatReadBackDifferently(text, values)) {
    warn(`The ${key} line of the report does not read back the way it was given. Look at it before you use the report.`);
  }

  if (flags.dryRun) {
    if (exists) note(`the folder has a report already (${file}): a real run stops here and writes nothing.`);
    io.stdout.write(text);
    return EXIT.ok;
  }

  try {
    // The flag makes the write fail when a report has appeared since the look above.
    io.fs.writeFileSync(file, text, { encoding: 'utf8', flag: 'wx' });
  } catch (error) {
    if (error?.code === 'EEXIST') throw usageError(`The folder has a report already: ${file}. Remove it or edit it.`);
    throw usageError(`The report could not be written (${file}): ${error.message}`);
  }

  const shown = flags.assemblyReport === '' ? '' : ` "${flags.assemblyReport}"`;
  io.stderr.write(
    `The report was written. Write one entry for each change in it, then look at what a run would do:\n` +
      `  listModeling --resolve${shown} --dry-run\n`,
  );
  io.stdout.write(`${file}\n`);
  return EXIT.ok;
}

// The model of the assembly in a folder: assembly.3dm when it is there, else the only
// Rhino model of the folder, else none. Only the folder itself is looked in.
function assemblyOf(folder, fs) {
  let names = [];
  try {
    names = fs
      .readdirSync(folder, { withFileTypes: true })
      .filter((entry) => entry.isFile() && /\.3dm$/i.test(entry.name))
      .map((entry) => entry.name)
      .sort();
  } catch {
    // A folder that cannot be listed has no model to name.
  }
  const named = names.find((name) => name.toLowerCase() === ASSEMBLY_FILE_NAME);
  if (named) return { name: named, models: names.length };
  return { name: names.length === 1 ? names[0] : '', models: names.length };
}

// The files an assembly links, as they can be written in an entry: relative to the folder
// of the report, with forward slashes. A file outside that folder is only counted, because
// a run changes nothing there. A link whose file is not found is left out.
async function linkedParts(assemblyFile, folder, io, paths) {
  const rhino = await loadRhino3dm({ importModule: io.importModule, nodeVersion: io.nodeVersion, toolDir: io.toolDir ?? TOOL_DIR, file: assemblyFile });
  let read;
  try {
    read = readAssemblyLinks(io.fs.readFileSync(assemblyFile), rhino);
  } catch (error) {
    throw usageError(`it could not be read (${error.message}).`);
  }

  const real = (target) => {
    try {
      return io.fs.realpathSync(target);
    } catch {
      return paths.resolve(target);
    }
  };
  const root = real(folder);
  const parts = [];
  let elsewhere = 0;
  const isFile = (target) => kindOf(target, io.fs) === 'file';
  for (const link of read.links) {
    const linked = linkedFile(link.file, paths.dirname(assemblyFile), { isFile, paths });
    if (linked === null) continue;
    if (!isInside(real(linked), root, paths)) {
      elsewhere += 1;
      continue;
    }
    const relative = paths.relative(root, real(linked)).split(paths.sep).join('/');
    if (!parts.includes(relative)) parts.push(relative);
  }
  return { parts, elsewhere };
}

// A saved setting in its plain form, or nothing when it cannot be used.
function usable(saved, parse) {
  if (!saved) return '';
  try {
    return parse(saved);
  } catch {
    return '';
  }
}

// Everything but -a, -m, -e, --timeout and --dry-run belongs to another job.
function refuseOtherOptions(flags) {
  const others = [];
  if (flags.images.length > 0) others.push(flags.images.length === 1 ? 'an image' : 'images');
  if (flags.config !== undefined) others.push('--config');
  if (flags.assemble !== undefined) others.push('--assemble');
  if (flags.listFile !== undefined) others.push('--list-file');
  if (flags.prompt !== undefined) others.push('--prompt');
  if (flags.process !== undefined) others.push('--process');
  if (flags.createMaterials) others.push('--create-materials');
  if (!flags.check) others.push('--no-check');
  if (flags.repairRounds !== undefined) others.push('--repair-rounds');
  if (flags.run !== undefined) others.push('--run');
  if (flags.close) others.push('--close');
  if (flags.resolve !== undefined) others.push('--resolve');
  if (others.length === 0) return;

  const named = others.length === 1 ? others[0] : `${others.slice(0, -1).join(', ')} and ${others.at(-1)}`;
  throw usageError(
    `--assembly-report does not go with ${named}.\n` +
      'It takes a folder, and beside it only --ai-tool, --model, --effort, --timeout and --dry-run.\n' +
      `Usage: ${USAGE.assemblyReport}`,
  );
}

// "file", "folder", or "none" when there is nothing of that name.
function kindOf(target, fs) {
  try {
    return fs.statSync(target).isDirectory() ? 'folder' : 'file';
  } catch {
    return 'none';
  }
}
