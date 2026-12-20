// The AI tools: one adapter each, and what is the same for all of them: finding the
// program, starting it, and telling an answer from a failure.
//
// Every adapter has the same shape:
//   name      the name the person chooses it by
//   programs  the program names to look for on PATH
//   reads     what it can read besides pictures: { pdf }
//   files     how the prompt names the files: "open", "attached" or "at-names"
//   model(name)    the model name to send for a name the person wrote
//   effort(level)  { value } to send, and maybe a { note } for the person
//   build(request) { args, input, cwd, answerFile? } for one call
//   parse(result)  { ok: true, text, details? } or { ok: false, message, details? }
//   signIn         optional: { args, parse(stdout) } asks whether the tool is signed in,
//                  without a call to a model; parse gives { known, signedIn?, help? }
//   watch()        optional: follows a call while the tool works, for a tool that writes
//                  as it goes: { feed(text) => happened[], summary() => text }
// The command lines live in the adapters and nowhere else.

import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';

import { envValue } from '../env.mjs';
import { ToolError, runError, usageError } from '../errors.mjs';
import claude from './claude.mjs';
import codex from './codex.mjs';
import copilot from './copilot.mjs';
import gemini from './gemini.mjs';

const ADAPTERS = { claude, codex, copilot, gemini };

/** When set, its words are added to the arguments of the AI tool. */
export const TOOL_ARGS_VARIABLE = '_LIST_MODELING_TOOL_ARGS';

// How many lines of what a failed AI tool wrote are shown.
const SHOWN_LINES = 20;

/**
 * When a run says that the AI tool is still working: after 1, 2 and 5 minutes, then
 * every 5 minutes. A call can take many minutes, and with no time limit a tool that never
 * answers would otherwise look the same as one that works.
 */
export const WAIT_NOTES = Object.freeze({ firstMs: Object.freeze([60000, 120000, 300000]), everyMs: 300000 });

/**
 * How long an AI tool that writes as it works may write nothing before its call counts as
 * stalled. Claude Code sends an event every second or two while it thinks, and itself
 * makes a request again that got nothing for 5 minutes, which it also reports; this
 * catches a call in which even that has stopped.
 */
export const STALL_MS = 600000;
// How often a call is looked at for a stall.
const STALL_CHECK_MS = 5000;

// How long the question whether the AI tool is signed in may take.
const SIGN_IN_TIMEOUT_MS = 30000;

/**
 * The variable that names the program to start for an AI tool in place of the one on
 * PATH, for example `_LIST_MODELING_BIN_CLAUDE`.
 *
 * @param {string} name the adapter's name
 */
export function programVariable(name) {
  return `_LIST_MODELING_BIN_${name.toUpperCase()}`;
}

/**
 * @param {string} name one of the names in `AI_TOOL_NAMES`
 * @returns {object} the adapter
 */
export function adapterFor(name) {
  return ADAPTERS[name];
}

/**
 * Finds the program to start for an AI tool.
 *
 * The program variable wins over PATH. Its value is a path or a name on PATH; a value
 * that ends in `.mjs` or `.js` is a script, which is later started with Node.
 *
 * @param {object} adapter
 * @param {object} machine
 * @param {Record<string, string | undefined>} machine.env
 * @param {string} machine.platform
 * @param {string} machine.cwd the folder a relative script path starts at
 * @param {(name: string) => string | null} machine.findProgram
 * @param {{ statSync: Function }} machine.fs
 * @returns {string | null} the full path, or null when the tool is not on PATH
 */
export function locateProgram(adapter, { env, platform, cwd, findProgram, fs }) {
  const variable = programVariable(adapter.name);
  const override = envValue(env, variable, platform);
  if (override === undefined) {
    for (const name of adapter.programs) {
      const found = findProgram(name);
      if (found) return found;
    }
    return null;
  }

  // A value with a folder in it, or the name of a script, is a file. A bare name is a
  // program on PATH.
  let found = null;
  if (/[\\/]/.test(override) || /\.(mjs|cjs|js)$/i.test(override)) {
    const file = path.resolve(cwd, override);
    try {
      if (fs.statSync(file).isFile()) found = file;
    } catch {
      // Reported below.
    }
  } else {
    found = findProgram(override);
  }
  if (found === null) throw usageError(`${variable} names a program that was not found: ${override}`);
  return found;
}

/**
 * The words of `_LIST_MODELING_TOOL_ARGS`, split on spaces.
 *
 * @param {Record<string, string | undefined>} env
 * @param {string} platform
 * @returns {string[]}
 */
export function extraArguments(env, platform) {
  return (envValue(env, TOOL_ARGS_VARIABLE, platform) ?? '').split(/\s+/).filter((word) => word !== '');
}

/**
 * Starts the AI tool with a command an adapter built, waits for it, and returns its
 * answer as text. Anything else fails the run (exit 1) with what the tool gave: that it
 * could not be started, the timeout, a non-zero exit code, an error it reports itself,
 * a read it was not allowed, or an empty answer.
 *
 * A tool whose adapter can follow it is followed while it works: what it reports is said
 * at once, the lines that say it still works tell how far it has come, and a call that
 * writes nothing for `stallMs` is stopped and made once more.
 *
 * @param {object} call
 * @param {object} call.adapter
 * @param {string} call.program the full path of the program
 * @param {{ args: string[], input: string, cwd: string, answerFile?: string }} call.command
 * @param {{ sent: string, written: string }} [call.model] the model name, for the message of a failure
 * @param {number} call.timeoutSeconds 0 (NO_TIME_LIMIT) for no limit
 * @param {object} machine
 * @param {Record<string, string | undefined>} machine.env
 * @param {string} machine.platform
 * @param {Function} machine.startProgram
 * @param {{ readFileSync: Function }} machine.fs
 * @param {(line: string) => void} [machine.say] where the lines that say the tool still
 *   works are written; without it nothing is said while the tool works
 * @param {{ firstMs: number[], everyMs: number }} [machine.waitNotes] when those lines come
 * @param {number} [machine.stallMs] how long a followed call may write nothing; `STALL_MS`
 * @returns {Promise<{ text: string, durationMs: number, details?: object }>}
 */
export async function askAiTool({ adapter, program, command, model, timeoutSeconds }, { env, platform, startProgram, fs, say, waitNotes, stallMs = STALL_MS }) {
  // A followed call that stalls is made once more.
  const calls = adapter.watch ? 2 : 1;
  let result;
  for (let call = 1; call <= calls; call += 1) {
    const followed = await followCall({ adapter, program, command, timeoutSeconds }, { env, platform, startProgram, say, waitNotes, stallMs });
    result = followed.result;
    if (!followed.stalled || result.interrupted || result.timedOut) break;
    if (call < calls) {
      say?.(`${adapter.name} wrote nothing for ${durationText(stallMs)}, so the call has stalled. It was stopped and is made once more.`);
      continue;
    }
    throw runError(
      `${adapter.name} failed: it wrote nothing for ${durationText(stallMs)}, in two calls one after the other, so it was stopped. ` +
        'Its service may be having trouble; try again later.',
    );
  }

  const fail = (message, showOutput = true) => runError(failureText(adapter.name, message, model, result, showOutput));

  if (result.error) {
    if (result.error instanceof ToolError) throw result.error;
    throw runError(`${adapter.name} could not be started (${program}): ${result.error.message}`);
  }
  if (result.interrupted) throw runError(`The run was stopped while ${adapter.name} was working.`);
  if (result.timedOut) {
    const time = `${timeoutSeconds} ${timeoutSeconds === 1 ? 'second' : 'seconds'}`;
    throw fail(`it did not answer within ${time} and was stopped. --timeout, or timeout in the prompt.md, sets a longer time; none sets no limit.`);
  }

  let answerFileText;
  if (command.answerFile) {
    try {
      answerFileText = fs.readFileSync(command.answerFile, 'utf8');
    } catch {
      // The adapter falls back to standard output.
    }
  }
  const parsed = adapter.parse({ stdout: result.stdout, stderr: result.stderr, status: result.status, answerFileText, cwd: command.cwd, platform });

  if (result.status !== 0) {
    // What the tool says of its own failure is worth more than the bare code.
    const own = !parsed.ok && result.stdout.trim() !== '' ? `: ${parsed.message}` : '';
    throw fail(`it ended with exit code ${result.status}${own}`, own === '');
  }
  if (!parsed.ok) throw fail(parsed.message);
  if (parsed.text.trim() === '') throw fail('it gave an empty answer');
  return { text: parsed.text, durationMs: result.durationMs, details: parsed.details };
}

// One call of the AI tool, with the lines that say it still works and, for a tool that
// can be followed, what it reports and a watch for a stall.
async function followCall({ adapter, program, command, timeoutSeconds }, { env, platform, startProgram, say, waitNotes, stallMs }) {
  const watcher = adapter.watch?.() ?? null;
  const progress = () => watcher?.summary() ?? '';
  const stopNotes = say ? startWaitNotes({ say, name: adapter.name, timeoutSeconds, schedule: waitNotes, progress }) : () => {};
  const job = { program, args: command.args, input: command.input, cwd: command.cwd, env, timeoutMs: timeoutSeconds * 1000, platform };

  let stalled = false;
  let guard = null;
  if (watcher) {
    const decoder = new StringDecoder('utf8');
    const controller = new AbortController();
    let lastOutputAt = Date.now();
    job.onOutput = (chunk) => {
      lastOutputAt = Date.now();
      for (const happened of watcher.feed(decoder.write(chunk))) say?.(happenedText(adapter.name, happened));
    };
    job.signal = controller.signal;
    guard = setInterval(() => {
      if (Date.now() - lastOutputAt < stallMs) return;
      stalled = true;
      controller.abort();
    }, Math.min(STALL_CHECK_MS, stallMs));
  }

  try {
    return { result: await startProgram(job), stalled };
  } finally {
    stopNotes();
    clearInterval(guard);
  }
}

// A line for something an AI tool reported while it worked.
function happenedText(name, happened) {
  if (happened.kind !== 'retry') return `${name}: ${happened.text ?? happened.kind}`;
  let why;
  if (happened.noResponse) why = `its service sent nothing${happened.waitedMs ? ` for ${durationText(happened.waitedMs)}` : ''}`;
  else if (happened.usageLimit) why = 'a usage limit was reached';
  else {
    const what = [happened.error, happened.status].filter((part) => part !== undefined).join(', ');
    why = `its service answered with an error${what ? ` (${what})` : ''}`;
  }
  const when = happened.delayMs ? ` in ${durationText(happened.delayMs)}` : '';
  const which = happened.attempt ? ` (retry ${happened.attempt}${happened.maxRetries ? ` of ${happened.maxRetries}` : ''})` : '';
  return `${name}: ${why}. It asks again${when}${which}.`;
}

/**
 * A line on the files an AI tool asked to read and was refused, besides the ones it was
 * given; empty when there were none. Its answer stands, for it has read what it was given.
 *
 * @param {string} name the AI tool's name
 * @param {{ refused?: Array<{ tool: string, target: string }> } | undefined} details what the call reported
 * @param {(file: string) => string} [show] how a file is named
 * @returns {string}
 */
export function refusedText(name, details, show = (file) => file) {
  const refused = details?.refused ?? [];
  if (refused.length === 0) return '';
  const named = refused.slice(0, 3).map((one) => (one.target ? show(one.target) : one.tool));
  const more = refused.length > 3 ? ` and ${refused.length - 3} more` : '';
  return `${name} asked to read ${named.join(', ')}${more}, which it was not given, and was refused; its answer was used.`;
}

/**
 * Says now and then that the AI tool is still working, until the returned function is
 * called.
 *
 * @param {object} notes
 * @param {(line: string) => void} notes.say
 * @param {string} notes.name the adapter's name
 * @param {number} notes.timeoutSeconds 0 (NO_TIME_LIMIT) for no limit
 * @param {{ firstMs: number[], everyMs: number }} [notes.schedule] when the lines come;
 *   `WAIT_NOTES` when it is not given
 * @param {() => string} [notes.progress] how far the tool has come, for each line
 * @returns {() => void} stops the lines
 */
export function startWaitNotes({ say, name, timeoutSeconds, schedule = WAIT_NOTES, progress = () => '' }) {
  const started = Date.now();
  let timer = null;
  let count = 0;
  const markAt = (index) =>
    index < schedule.firstMs.length
      ? schedule.firstMs[index]
      : (schedule.firstMs.at(-1) ?? 0) + (index - schedule.firstMs.length + 1) * schedule.everyMs;
  const next = () => {
    const mark = markAt(count);
    count += 1;
    timer = setTimeout(() => {
      say(waitText(name, mark, timeoutSeconds, progress()));
      next();
    }, Math.max(0, mark - (Date.now() - started)));
  };
  next();
  return () => clearTimeout(timer);
}

// One line that says the AI tool still works, and what ends the wait.
function waitText(name, elapsedMs, timeoutSeconds, progress) {
  const limit = timeoutSeconds > 0 ? `it is stopped after ${durationText(timeoutSeconds * 1000)}` : 'no time limit is set';
  return `${name} is still working (${durationText(elapsedMs)} so far${progress ? `, ${progress}` : ''}; ${limit}). Ctrl+C stops the run.`;
}

// A span of time in whole minutes, or in seconds when it is under a minute.
function durationText(ms) {
  if (ms < 60000) {
    const seconds = Math.round(ms / 1000);
    return `${seconds} ${seconds === 1 ? 'second' : 'seconds'}`;
  }
  const minutes = Math.floor(ms / 60000);
  return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
}

/**
 * Asks the AI tool whether it is signed in, for a tool whose adapter knows how. No model
 * is called. Anything but a clear "not signed in" counts as not known, so that a check
 * that cannot be read never stops a run that would have worked.
 *
 * @param {{ adapter: object, program: string }} call
 * @param {{ env: Record<string, string | undefined>, platform: string, startProgram: Function }} machine
 * @returns {Promise<{ known: boolean, signedIn?: boolean, help?: string }>}
 */
export async function checkSignIn({ adapter, program }, { env, platform, startProgram }) {
  if (!adapter.signIn) return { known: false };
  const result = await startProgram({ program, args: adapter.signIn.args, input: '', env, timeoutMs: SIGN_IN_TIMEOUT_MS, platform });
  if (result.interrupted) throw runError(`The run was stopped while ${adapter.name} was asked whether it is signed in.`);
  if (result.error || result.timedOut) return { known: false };
  return adapter.signIn.parse(result.stdout);
}

/**
 * A command as one line a person can read, for the dry run. Parts with a space or a
 * quote in them are put in quotes.
 *
 * @param {string} program
 * @param {string[]} args
 */
export function commandLine(program, args) {
  return [program, ...args].map((part) => (/^[^\s"']+$/.test(part) ? part : `"${part.replace(/"/g, '\\"')}"`)).join(' ');
}

// What a failed call is reported with. When the tool wrote nothing to standard error, the
// end of its standard output is shown, unless the message holds its words already.
function failureText(name, message, model, result, showOutput) {
  const lines = [`${name} failed: ${message}`];
  if (model) {
    lines.push(
      model.sent === model.written
        ? `The model name sent to it: ${model.sent}`
        : `The model name sent to it: ${model.sent} (written as ${model.written})`,
    );
  }
  const wrote = lastLines(result.stderr);
  if (wrote.length > 0) {
    lines.push('The last lines it wrote to standard error:', ...wrote.map((line) => `  ${line}`));
  } else if (showOutput && result.status !== 0 && !result.timedOut) {
    const said = lastLines(result.stdout);
    if (said.length > 0) lines.push('The last lines it wrote:', ...said.map((line) => `  ${line}`));
  }
  return lines.join('\n');
}

function lastLines(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line !== '')
    .slice(-SHOWN_LINES);
}
