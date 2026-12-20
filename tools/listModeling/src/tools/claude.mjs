// Claude Code, started as `claude -p` with the prompt on standard input.

import path from 'node:path';

import { claudeVersion, effortWord } from './names.mjs';

export default {
  name: 'claude',
  programs: ['claude'],
  reads: { pdf: true },
  // The files are named in the prompt by their full path, and Claude opens them itself.
  files: 'open',

  /** `opus5.5` is `claude-opus-5-5`; `opus` and a full id pass as they are. */
  model(name) {
    const version = claudeVersion(name);
    if (!version) return name.trim();
    return ['claude', version.family, version.major, version.minor].filter((part) => part !== undefined).join('-');
  },

  effort(level) {
    return { value: effortWord(level) };
  },

  /**
   * - `--tools Read` leaves the model one tool: it can read files and nothing else.
   * - The working folder is the staging folder, which is what lets it read the inputs.
   * - `--safe-mode` keeps the person's own instructions, hooks, skills and MCP servers out
   *   of the call, and `--no-session-persistence` keeps the call out of the session list.
   * - The answer comes back as one JSON event a line (`stream-json`, which needs
   *   `--verbose`), so the run can follow the call while Claude works: its thinking, the
   *   files it reads, and each request to its service that it makes again. The last event
   *   is the result.
   */
  build({ prompt, staging, model, effort, extraArgs }) {
    const args = ['-p', '--tools', 'Read', '--output-format', 'stream-json', '--verbose', '--no-session-persistence', '--safe-mode'];
    if (model) args.push('--model', model);
    if (effort) args.push('--effort', effort);
    args.push(...extraArgs);
    return { args, input: prompt, cwd: staging.folder };
  },

  /**
   * `claude auth status` prints one JSON object and calls no model. Only a login that is
   * gone counts as not signed in: `loggedIn` false with no other way to sign in, which is
   * what a login that has reached its time limit leaves behind. An API key or a token in
   * the environment shows as another `authMethod`.
   */
  signIn: {
    args: ['auth', 'status'],
    parse(stdout) {
      let data;
      try {
        data = JSON.parse(stdout);
      } catch {
        return { known: false };
      }
      if (data === null || typeof data !== 'object' || typeof data.loggedIn !== 'boolean') return { known: false };
      if (data.loggedIn === false && data.authMethod === 'none') {
        return { known: true, signedIn: false, help: 'Run claude auth login in a terminal to sign in, then start the run again.' };
      }
      return { known: true, signedIn: true };
    },
  },

  /**
   * Follows a call while Claude works. `feed` takes the next piece of standard output and
   * returns what happened that a person should hear of at once: each request to its
   * service that Claude makes again (`api_retry`). `summary` says how far the call has
   * come: the thinking tokens Claude reports, and the files it has read.
   */
  watch() {
    let rest = '';
    let thinkingTokens = 0;
    let filesRead = 0;
    return {
      feed(text) {
        rest += text;
        const lines = rest.split('\n');
        rest = lines.pop();
        const happened = [];
        for (const line of lines) {
          let event;
          try {
            event = JSON.parse(line);
          } catch {
            continue;
          }
          if (event?.type === 'system' && event.subtype === 'thinking_tokens') {
            thinkingTokens += Number(event.estimated_tokens_delta) || 0;
          } else if (event?.type === 'system' && event.subtype === 'api_retry') {
            happened.push(retryOf(event));
          } else if (event?.type === 'assistant' && Array.isArray(event.message?.content)) {
            filesRead += event.message.content.filter((part) => part?.type === 'tool_use' && part.name === 'Read').length;
          }
        }
        return happened;
      },
      summary() {
        const parts = [];
        if (thinkingTokens > 0) parts.push(`about ${thinkingTokens.toLocaleString('en-US')} tokens of thinking`);
        if (filesRead > 0) parts.push(`${filesRead} ${filesRead === 1 ? 'file' : 'files'} read`);
        return parts.join(', ');
      },
    };
  },

  /**
   * The answer, or why there is none. The files a call is given lie in its working folder,
   * which Claude may read: a refusal there means it has not seen an input, and the call
   * fails. A refusal of any other file is of one it was never given, such as a model it
   * could not read anyway: the answer stands, and `details.refused` names what was refused.
   */
  parse({ stdout, cwd, platform = process.platform }) {
    const read = resultOf(stdout);
    if (!read.ok) return read;
    const data = read.data;

    const details = {
      costUsd: typeof data.total_cost_usd === 'number' ? data.total_cost_usd : undefined,
      turns: typeof data.num_turns === 'number' ? data.num_turns : undefined,
      models: data.modelUsage && typeof data.modelUsage === 'object' ? Object.keys(data.modelUsage) : [],
    };
    const text = typeof data.result === 'string' ? data.result : '';

    if (data.is_error === true || (typeof data.subtype === 'string' && data.subtype !== 'success')) {
      return { ok: false, message: text.trim() || `it reported "${data.subtype ?? 'an error'}"`, details };
    }
    const denials = (Array.isArray(data.permission_denials) ? data.permission_denials : []).map((denial) => ({
      tool: denial?.tool_name ?? 'a tool',
      target: denial?.tool_input?.file_path ?? denial?.tool_input?.path ?? denial?.tool_input?.command ?? '',
    }));
    const ofInputs = denials.filter((denial) => !denial.target || !cwd || isInside(denial.target, cwd, platform));
    if (ofInputs.length > 0) {
      const what = ofInputs.slice(0, 3).map((denial) => `${denial.tool}${denial.target ? ` on ${denial.target}` : ''}`);
      return { ok: false, message: `it was not allowed to use ${what.join(', ')}, so it has not seen every input`, details };
    }
    if (denials.length > 0) details.refused = denials;
    return { ok: true, text, details };
  },
};

// Whether a file lies in a folder, or is that folder: a relative path is taken from the folder.
function isInside(file, folder, platform) {
  const paths = platform === 'win32' ? path.win32 : path.posix;
  const relative = paths.relative(paths.resolve(folder), paths.resolve(folder, file));
  return relative === '' || (!relative.startsWith('..') && !paths.isAbsolute(relative));
}

// The result in what Claude wrote: one JSON value (the json format, or a list of events),
// or one JSON event a line (stream-json), of which the last result event is the answer.
function resultOf(stdout) {
  const text = stdout.trim();
  if (text === '') return { ok: false, message: 'it wrote nothing to standard output' };
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    const events = [];
    for (const line of text.split(/\r?\n/)) {
      try {
        events.push(JSON.parse(line));
      } catch {
        // A line that is not an event is passed over.
      }
    }
    if (events.length === 0) {
      return { ok: false, message: `its answer is not the JSON it was asked for: ${text.split(/\r?\n/)[0].slice(0, 200)}` };
    }
    data = events;
  }
  // A single event that is not the result is a stream that ended early.
  if (data !== null && typeof data === 'object' && !Array.isArray(data) && typeof data.type === 'string' && data.type !== 'result') data = [data];
  if (Array.isArray(data)) {
    data = data.findLast((entry) => entry?.type === 'result');
    if (data === undefined) return { ok: false, message: 'it ended before it gave its result' };
  }
  if (data === null || typeof data !== 'object') return { ok: false, message: 'its answer is not the JSON it was asked for' };
  return { ok: true, data };
}

// What an api_retry event says: why the request is made again, when, and which time.
function retryOf(event) {
  const whole = (value) => (Number.isInteger(value) && value > 0 ? value : undefined);
  const noResponse = event.no_response !== null && typeof event.no_response === 'object';
  return {
    kind: 'retry',
    attempt: whole(event.attempt),
    maxRetries: whole(event.max_retries),
    delayMs: whole(event.retry_delay_ms),
    noResponse,
    waitedMs: noResponse ? whole(event.no_response.waited_ms) : undefined,
    usageLimit: event.usage_limit !== null && typeof event.usage_limit === 'object',
    error: typeof event.error === 'string' ? event.error : undefined,
    status: whole(event.error_status),
  };
}
