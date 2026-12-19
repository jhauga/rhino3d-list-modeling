// Finding a program on PATH and starting it: a converter that runs for a moment, or an AI
// tool that is fed a prompt on standard input and may take minutes.

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { envValue } from './env.mjs';
import { runError } from './errors.mjs';

const DEFAULT_PATHEXT = '.COM;.EXE;.BAT;.CMD';

// After a program is told to stop, how long it gets before the wait for it ends anyway.
const STOP_GRACE_MS = 5000;

/**
 * Works out how a program has to be started.
 *
 * - A script (`.mjs`, `.js`, `.cjs`) is started with Node.
 * - On Windows a `.cmd` or `.bat` file cannot be started directly. It goes through
 *   cmd.exe, with every argument in double quotes so that a space or an ampersand in it
 *   stays part of the argument.
 * - Anything else is started as it is.
 *
 * @param {string} program the full path of the program
 * @param {string[]} args
 * @param {{ platform: string, env: Record<string, string | undefined>, nodePath?: string }} machine
 * @returns {{ file: string, args: string[], verbatim: boolean }}
 */
export function commandFor(program, args, { platform, env, nodePath = process.execPath }) {
  const extension = path.extname(program).toLowerCase();
  if (['.mjs', '.js', '.cjs'].includes(extension)) {
    return { file: nodePath, args: [program, ...args], verbatim: false };
  }
  if (platform === 'win32' && (extension === '.cmd' || extension === '.bat')) {
    const line = [program, ...args].map((part) => quoteForCmd(part, program)).join(' ');
    return {
      file: envValue(env, 'ComSpec', platform) ?? 'cmd.exe',
      // With /s, cmd.exe takes off the outer pair of quotes and reads the rest as it is.
      args: ['/d', '/s', '/c', `"${line}"`],
      verbatim: true,
    };
  }
  return { file: program, args, verbatim: false };
}

/**
 * Starts a program, writes `input` to its standard input, and waits until it ends or the
 * time is up. When the time is up, the program and everything it started are stopped.
 *
 * Nothing is thrown. A program that could not be started gives `error`.
 *
 * @param {object} job
 * @param {string} job.program the full path of the program
 * @param {string[]} job.args
 * @param {string} [job.input] the text for its standard input
 * @param {string} [job.cwd] its working folder
 * @param {Record<string, string | undefined>} job.env its environment
 * @param {number} [job.timeoutMs] 0 or nothing for no limit
 * @param {string} [job.platform]
 * @param {(chunk: Buffer) => void} [job.onOutput] called with each piece of standard output as
 *   it comes, for a caller that follows the program while it works
 * @param {AbortSignal} [job.signal] stops the program and everything it started when it is
 *   aborted; the result then has `aborted` true
 * @returns {Promise<{ status: number | null, stdout: string, stderr: string, timedOut: boolean,
 *   interrupted: boolean, aborted: boolean, durationMs: number, error?: Error }>}
 */
export function startProgram({ program, args, input = '', cwd, env, timeoutMs = 0, platform = process.platform, onOutput, signal }) {
  return new Promise((resolve) => {
    const started = Date.now();
    const out = [];
    const err = [];
    let timedOut = false;
    let interrupted = false;
    let aborted = false;
    let settled = false;
    let timer = null;
    let lastResort = null;

    const finish = (status, error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(lastResort);
      process.removeListener('SIGINT', onSignal);
      process.removeListener('SIGTERM', onSignal);
      signal?.removeEventListener('abort', onAbort);
      resolve({
        status,
        stdout: Buffer.concat(out).toString('utf8'),
        stderr: Buffer.concat(err).toString('utf8'),
        timedOut,
        interrupted,
        aborted,
        durationMs: Date.now() - started,
        ...(error ? { error } : {}),
      });
    };

    let child;
    try {
      const command = commandFor(program, args, { platform, env });
      child = spawn(command.file, command.args, {
        cwd,
        env,
        windowsHide: true,
        windowsVerbatimArguments: command.verbatim,
        stdio: ['pipe', 'pipe', 'pipe'],
        // Elsewhere than on Windows the program leads a group of its own, so that it can be
        // stopped together with what it started.
        detached: platform !== 'win32',
      });
    } catch (error) {
      finish(null, error);
      return;
    }

    const stop = () => {
      stopTree(child, platform);
      // A program that ignores being stopped must not keep the run waiting for ever.
      lastResort = setTimeout(() => finish(null), STOP_GRACE_MS);
    };
    function onSignal() {
      interrupted = true;
      stop();
    }
    function onAbort() {
      aborted = true;
      stop();
    }
    process.once('SIGINT', onSignal);
    process.once('SIGTERM', onSignal);
    if (signal?.aborted) onAbort();
    else signal?.addEventListener('abort', onAbort, { once: true });

    child.stdout.on('data', (chunk) => {
      out.push(chunk);
      try {
        onOutput?.(chunk);
      } catch {
        // Following the program is an extra: a mistake in it does not stop the program.
      }
    });
    child.stderr.on('data', (chunk) => err.push(chunk));
    child.on('error', (error) => finish(null, error));
    child.on('close', (status) => finish(status));

    // The program may end before it has read everything it was sent.
    child.stdin.on('error', () => {});
    child.stdin.end(input, 'utf8');

    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        timedOut = true;
        stop();
      }, timeoutMs);
    }
  });
}

// Stops a program and everything it started.
function stopTree(child, platform) {
  if (child.pid === undefined) return;
  if (platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true, stdio: 'ignore' });
    return;
  }
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    child.kill('SIGTERM');
  }
  setTimeout(() => {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      // The group is gone already.
    }
  }, STOP_GRACE_MS / 2).unref();
}

// One part of a command line for cmd.exe, in double quotes. Inside them a space, an
// ampersand, a bar and the like are plain characters. A quote, a percent sign and a line
// break cannot be passed on safely, so they are refused.
function quoteForCmd(part, program) {
  if (/["%\r\n]/.test(part)) {
    throw runError(
      `${path.basename(program)} is a batch file, and a batch file cannot be given an argument that holds a quote, ` +
        `a percent sign or a line break: ${part}`,
    );
  }
  // A backslash before the closing quote would take the quote for itself.
  return `"${part.replace(/(\\+)$/, '$1$1')}"`;
}

// How long a converter may take, and how much of what it says is passed on.
const CONVERTER_TIMEOUT_MS = 120000;
const MESSAGE_LENGTH = 200;

/**
 * Starts a program, waits for it and says whether it worked. For the converters, which
 * run for a moment and are given nothing on standard input.
 *
 * @param {string} program the full path of the program
 * @param {string[]} args
 * @param {{ cwd?: string, timeoutMs?: number }} [options]
 * @returns {{ ok: boolean, message: string }} the message says why it did not work
 */
export function runProgramSync(program, args, { cwd, timeoutMs = CONVERTER_TIMEOUT_MS } = {}) {
  const result = spawnSync(program, args, {
    cwd,
    timeout: timeoutMs,
    windowsHide: true,
    encoding: 'utf8',
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  if (result.error) {
    const timedOut = result.error.code === 'ETIMEDOUT';
    return { ok: false, message: timedOut ? `it did not finish in ${timeoutMs / 1000} seconds` : result.error.message };
  }
  if (result.status !== 0) {
    const said = (result.stderr ?? '').split(/\r?\n/).find((line) => line.trim() !== '') ?? '';
    const short = said.length > MESSAGE_LENGTH ? `${said.slice(0, MESSAGE_LENGTH)}...` : said;
    return { ok: false, message: short.trim() || `it ended with exit code ${result.status}` };
  }
  return { ok: true, message: '' };
}

/**
 * Finds a program the way the system's own shell would, and returns its full path.
 *
 * On Windows a name is tried with each extension of PATHEXT, folder by folder, so a file
 * of the same name without an extension (a script for another shell) is never picked. The
 * current folder is not searched: only PATH decides, so a file that happens to sit beside
 * the person's work is never started by name.
 *
 * @param {string} name a bare name ("claude") or a path to a program
 * @param {object} machine
 * @param {Record<string, string | undefined>} machine.env
 * @param {string} machine.platform a `process.platform` value
 * @param {(file: string) => boolean} [machine.isRunnable] true when the file exists and can be started
 * @returns {string | null}
 */
export function findProgram(name, { env, platform, isRunnable = defaultIsRunnable(platform) }) {
  const windows = platform === 'win32';
  const paths = windows ? path.win32 : path.posix;

  const extensions = windows
    ? (envValue(env, 'PATHEXT', platform) ?? DEFAULT_PATHEXT).split(';').map((ext) => ext.trim()).filter(Boolean)
    : [];
  const candidates = (base) => {
    if (!windows) return [base];
    const own = paths.extname(base).toLowerCase();
    if (own && extensions.some((ext) => ext.toLowerCase() === own)) return [base];
    return extensions.map((ext) => base + ext.toLowerCase());
  };

  const hasFolder = name.includes('/') || (windows && name.includes('\\'));
  if (hasFolder) {
    return candidates(paths.normalize(name)).find((file) => isRunnable(file)) ?? null;
  }

  const folders = (envValue(env, 'PATH', platform) ?? '')
    .split(windows ? ';' : ':')
    .map((folder) => folder.trim().replace(/^"(.*)"$/, '$1'))
    .filter(Boolean);
  for (const folder of folders) {
    for (const file of candidates(paths.join(folder, name))) {
      if (isRunnable(file)) return file;
    }
  }
  return null;
}

function defaultIsRunnable(platform) {
  return (file) => {
    try {
      if (!fs.statSync(file).isFile()) return false;
      if (platform !== 'win32') fs.accessSync(file, fs.constants.X_OK);
      return true;
    } catch {
      return false;
    }
  };
}
