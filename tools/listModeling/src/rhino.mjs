// Rhino for --run: finding the program, starting it with the script that builds a list,
// and waiting for what that script reports.
//
// The script (rhino/run_list.py) runs inside Rhino. It is told what to do by a request
// file, whose path it gets through an environment variable, and it answers with a report
// file. Rhino's own exit code says nothing about a run, and Rhino may stay open after it,
// so the report file is the only thing the command waits for.
//
// --resolve starts Rhino the same way with another script (rhino/resolve_report.py), which
// stays in Rhino for a whole run and answers one request file after the other. What is
// shared is here; the talking is in rhinoSession.mjs.

import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';

import { envValue } from './env.mjs';
import { TOOL_DIR } from './prompt.mjs';

/** When set, the program to start in place of the installed Rhino. A script is started with Node. */
export const RHINO_VARIABLE = '_LIST_MODELING_RHINO';

/** The variable that tells the script in Rhino where its request file is. */
export const REQUEST_VARIABLE = '_LIST_MODELING_RUN_REQUEST';

/** The variable that tells the script of a resolve run where its folder of requests is. */
export const SESSION_VARIABLE = '_LIST_MODELING_RESOLVE_SESSION';

/**
 * What the script reports as its problem when the plugin in Rhino has no SaveModelAs. The
 * script holds the same sentence, and a test keeps the two in step.
 */
export const OLD_PLUGIN_PROBLEM = 'The List Modeling plugin in Rhino is older than this command.';

// Where Rhino 8 for Windows says it is installed, and where it is when nothing says so.
const REGISTRY_KEY = 'HKLM\\SOFTWARE\\McNeel\\Rhinoceros\\8.0\\Install';
const REGISTRY_VALUE = 'ExePath';
const DEFAULT_WINDOWS_PROGRAM = 'C:\\Program Files\\Rhino 8\\System\\Rhino.exe';

// How often the report file is looked for.
const POLL_MS = 250;

/**
 * The script that runs inside Rhino.
 *
 * @param {string} [toolDir]
 */
export function driverPath(toolDir = TOOL_DIR) {
  return path.join(toolDir, 'rhino', 'run_list.py');
}

/**
 * The script that runs inside Rhino for --run --into: it builds a list as a model's own list,
 * with its Import paths starting at the model's folder.
 *
 * @param {string} [toolDir]
 */
export function intoDriverPath(toolDir = TOOL_DIR) {
  return path.join(toolDir, 'rhino', 'into_list.py');
}

/**
 * The script that runs inside Rhino for a resolve run.
 *
 * @param {string} [toolDir]
 */
export function resolveDriverPath(toolDir = TOOL_DIR) {
  return path.join(toolDir, 'rhino', 'resolve_report.py');
}

/**
 * Finds the Rhino program. The variable wins; then, on Windows, the path Rhino wrote into
 * the registry when it was installed, then the usual path. On another system only the
 * variable names it: --run has been tried on Windows only.
 *
 * @param {object} machine
 * @param {Record<string, string | undefined>} machine.env
 * @param {string} machine.platform
 * @param {string} machine.cwd the folder a relative path in the variable starts at
 * @param {{ statSync: Function }} machine.fs
 * @param {(key: string, value: string) => string | null} [machine.queryRegistry]
 * @param {string} [machine.option] the option that needs Rhino, for a message: --run or --resolve
 * @returns {{ program: string, source: 'variable' | 'registry' | 'default' } | { program: null, message: string }}
 */
export function findRhino({ env, platform, cwd, fs, queryRegistry = queryWindowsRegistry, option = '--run' }) {
  const isFile = (file) => {
    try {
      return fs.statSync(file).isFile();
    } catch {
      return false;
    }
  };

  const named = envValue(env, RHINO_VARIABLE, platform);
  if (named !== undefined) {
    const program = path.resolve(cwd, named);
    if (isFile(program)) return { program, source: 'variable' };
    return { program: null, message: `${RHINO_VARIABLE} names a program that was not found: ${named}` };
  }

  if (platform !== 'win32') {
    return {
      program: null,
      message:
        `${option} has been tried on Windows only.\n` +
        `To try it on this system, name the Rhino program with ${RHINO_VARIABLE}.`,
    };
  }

  const installed = queryRegistry(REGISTRY_KEY, REGISTRY_VALUE);
  if (installed && isFile(installed)) return { program: installed, source: 'registry' };
  if (isFile(DEFAULT_WINDOWS_PROGRAM)) return { program: DEFAULT_WINDOWS_PROGRAM, source: 'default' };
  return {
    program: null,
    message: `Rhino 8 was not found.\nInstall it, or name its program with ${RHINO_VARIABLE}.`,
  };
}

/** Says where a found Rhino program came from, for the dry run. */
export function rhinoSourceText(source) {
  switch (source) {
    case 'variable':
      return `named by ${RHINO_VARIABLE}`;
    case 'registry':
      return 'the installed Rhino 8';
    default:
      return 'the usual place of Rhino 8';
  }
}

/**
 * Takes one value out of what `reg query` prints, for example
 * `    ExePath    REG_SZ    C:\Program Files\Rhino 8\System\Rhino.exe`.
 *
 * @param {string} output
 * @param {string} name the value's name
 * @returns {string | null}
 */
export function parseRegistryValue(output, name) {
  for (const line of (output ?? '').split(/\r?\n/)) {
    const match = /^\s+(\S+)\s+REG_\w+\s+(.*\S)\s*$/.exec(line);
    if (match && match[1].toLowerCase() === name.toLowerCase()) return match[2];
  }
  return null;
}

function queryWindowsRegistry(key, name) {
  const result = spawnSync('reg', ['query', key, '/v', name], { encoding: 'utf8', windowsHide: true });
  if (result.error || result.status !== 0) return null;
  return parseRegistryValue(result.stdout, name);
}

/**
 * The command that starts Rhino with the script.
 *
 * No file is named, so Rhino opens a new model from the person's default template. On
 * Windows the arguments are passed exactly as written: Rhino reads the script's path
 * inside doubled quotes, which is the form that works for a path with a space, and Node's
 * own quoting would turn those into something Rhino does not read.
 *
 * @param {string} program the full path of Rhino, or of a script that stands in for it
 * @param {string} driver the full path of the script that runs inside Rhino
 * @param {{ platform: string, nodePath?: string }} machine
 * @returns {{ file: string, args: string[], verbatim: boolean, argv0?: string, line: string }}
 *   `line` is the command as a person would type it
 */
export function rhinoCommand(program, driver, { platform, nodePath = process.execPath }) {
  const windows = platform === 'win32';
  const args = windows
    ? ['/nosplash', '/netcore', `/runscript="-_RunPythonScript ""${driver}"""`]
    : ['-nosplash', `-runscript=-_RunPythonScript "${driver}"`];

  // A stand-in for Rhino (the tests have one) is a script, and Node starts it.
  if (/\.(mjs|cjs|js)$/i.test(program)) {
    return {
      file: nodePath,
      args: [program, ...args],
      verbatim: false,
      line: [`"${nodePath}"`, `"${program}"`, ...args].join(' '),
    };
  }

  const line = [`"${program}"`, ...args].join(' ');
  if (windows) {
    // With arguments passed as written, the program's own path is not quoted for us either.
    return { file: program, args, verbatim: true, argv0: `"${program}"`, line };
  }
  return { file: program, args, verbatim: false, line };
}

/**
 * The command that starts a plain Rhino on a model, as a double click on the file does: the
 * model and nothing else.
 *
 * The Rhino a person goes on working in is started so. A Rhino started with a script hands
 * its start line on to a Rhino it starts in turn (a block edit of a linked part opens the
 * part in a new Rhino), without the doubled quotes around the script's path. That Rhino
 * runs RunPythonScript with no file, and tries to open the script as a model.
 *
 * @param {string} program the full path of Rhino, or of a script that stands in for it
 * @param {string} model the full path of the model
 * @param {{ platform: string, nodePath?: string }} machine
 * @returns {{ file: string, args: string[], verbatim: boolean, argv0?: string, line: string }}
 */
export function plainRhinoCommand(program, model, { platform, nodePath = process.execPath }) {
  if (/\.(mjs|cjs|js)$/i.test(program)) {
    return { file: nodePath, args: [program, model], verbatim: false, line: [`"${nodePath}"`, `"${program}"`, `"${model}"`].join(' ') };
  }
  const line = `"${program}" "${model}"`;
  if (platform === 'win32') return { file: program, args: [`"${model}"`], verbatim: true, argv0: `"${program}"`, line };
  return { file: program, args: [model], verbatim: false, line };
}

/**
 * Opens a model in a plain Rhino for the person, once the Rhino a run worked in has ended.
 * The run's own variables are left out of its environment.
 *
 * @param {string} program the full path of Rhino
 * @param {string} model the full path of the model
 * @param {{ env: Record<string, string | undefined>, platform: string, startRhino?: Function }} io
 * @returns {{ pid: number | undefined, problem: string }} `problem` is empty when it started
 */
export function openInPlainRhino(program, model, io) {
  const env = { ...io.env };
  for (const name of [SESSION_VARIABLE, REQUEST_VARIABLE]) delete env[name];
  const started = (io.startRhino ?? startRhino)(plainRhinoCommand(program, model, { platform: io.platform }), { env });
  const error = started.startError?.() ?? null;
  return { pid: started.pid, problem: error ? error.message : started.pid === undefined ? 'it gave no process id' : '' };
}

/**
 * Starts Rhino and lets go of it: the command does not keep it alive and does not end it.
 * Its window is shown as usual.
 *
 * @param {{ file: string, args: string[], verbatim: boolean, argv0?: string }} command
 * @param {{ env: Record<string, string | undefined> }} options
 * @returns {{ pid: number | undefined, hasEnded: () => boolean, startError: () => Error | null }}
 */
export function startRhino(command, { env }) {
  let ended = false;
  let error = null;

  let child;
  try {
    child = spawn(command.file, command.args, {
      env,
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
      windowsVerbatimArguments: command.verbatim,
      ...(command.argv0 ? { argv0: command.argv0 } : {}),
    });
  } catch (thrown) {
    return { pid: undefined, hasEnded: () => true, startError: () => thrown };
  }

  child.on('error', (thrown) => {
    error = thrown;
    ended = true;
  });
  child.on('exit', () => {
    ended = true;
  });
  child.unref();

  return { pid: child.pid, hasEnded: () => ended, startError: () => error };
}

/**
 * Waits for the report file. It ends when the file is there, when Rhino has ended without
 * writing one, when the time is up, or when the run is stopped.
 *
 * The script writes the report beside its name and renames it, so a file that is there is
 * whole.
 *
 * @param {object} wait
 * @param {string} wait.reportFile
 * @param {{ hasEnded: () => boolean, startError: () => Error | null }} wait.rhino
 * @param {number} wait.timeoutMs 0 for no limit: it waits until there is a report or Rhino ends
 * @param {{ readFileSync: Function }} wait.fs
 * @param {number} [wait.pollMs]
 * @param {() => boolean} [wait.isStopped] true once the person has stopped the run
 * @returns {Promise<{ report: object } | { notStarted: Error } | { ended: true } | { timedOut: true } | { unreadable: string }
 *   | { interrupted: true }>}
 */
export async function waitForReport({ reportFile, rhino, timeoutMs, fs, pollMs = POLL_MS, isStopped }) {
  const deadline = timeoutMs > 0 ? Date.now() + timeoutMs : Infinity;

  const read = () => {
    let text;
    try {
      text = fs.readFileSync(reportFile, 'utf8');
    } catch {
      return null;
    }
    try {
      const report = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
      if (report !== null && typeof report === 'object' && !Array.isArray(report)) return { report };
      return { unreadable: 'it does not hold a JSON object' };
    } catch {
      return { unreadable: 'it is not valid JSON' };
    }
  };

  for (;;) {
    const found = read();
    if (found) return found;
    if (rhino.startError()) return { notStarted: rhino.startError() };
    if (rhino.hasEnded()) {
      // Rhino may have written the report in the moment before it ended.
      return read() ?? { ended: true };
    }
    if (isStopped?.()) return { interrupted: true };
    if (Date.now() >= deadline) return { timedOut: true };
    await sleep(Math.min(pollMs, Math.max(1, deadline - Date.now())));
  }
}

/**
 * Waits until the started Rhino has ended, for a limited time.
 *
 * @returns {Promise<boolean>} true when it has ended
 */
export async function waitForEnd(rhino, limitMs, pollMs = POLL_MS) {
  const deadline = Date.now() + limitMs;
  while (!rhino.hasEnded()) {
    if (Date.now() >= deadline) return false;
    await sleep(pollMs);
  }
  return true;
}

/**
 * Stops one process by its id, with everything it started. Only ever given the id of the
 * Rhino this command started itself: a Rhino the person has open is never stopped by name.
 *
 * @param {number | undefined} pid
 * @param {string} platform
 */
export function stopProcess(pid, platform) {
  if (pid === undefined) return;
  if (platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(pid), '/t', '/f'], { windowsHide: true, stdio: 'ignore' });
    return;
  }
  try {
    process.kill(pid, 'SIGTERM');
  } catch {
    // It has ended already.
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
