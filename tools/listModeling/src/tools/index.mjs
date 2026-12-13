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
// The command lines live in the adapters and nowhere else.

import path from 'node:path';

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
 * @returns {Promise<{ text: string, durationMs: number, details?: object }>}
 */
export async function askAiTool({ adapter, program, command, model, timeoutSeconds }, { env, platform, startProgram, fs }) {
  const result = await startProgram({
    program,
    args: command.args,
    input: command.input,
    cwd: command.cwd,
    env,
    timeoutMs: timeoutSeconds * 1000,
    platform,
  });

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
  const parsed = adapter.parse({ stdout: result.stdout, stderr: result.stderr, status: result.status, answerFileText });

  if (result.status !== 0) {
    // What the tool says of its own failure is worth more than the bare code.
    const own = !parsed.ok && result.stdout.trim() !== '' ? `: ${parsed.message}` : '';
    throw fail(`it ended with exit code ${result.status}${own}`, own === '');
  }
  if (!parsed.ok) throw fail(parsed.message);
  if (parsed.text.trim() === '') throw fail('it gave an empty answer');
  return { text: parsed.text, durationMs: result.durationMs, details: parsed.details };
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
