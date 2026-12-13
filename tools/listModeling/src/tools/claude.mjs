// Claude Code, started as `claude -p` with the prompt on standard input.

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
   * - The answer comes back as one JSON object.
   */
  build({ prompt, staging, model, effort, extraArgs }) {
    const args = ['-p', '--tools', 'Read', '--output-format', 'json', '--no-session-persistence', '--safe-mode'];
    if (model) args.push('--model', model);
    if (effort) args.push('--effort', effort);
    args.push(...extraArgs);
    return { args, input: prompt, cwd: staging.folder };
  },

  parse({ stdout }) {
    let data;
    try {
      data = JSON.parse(stdout);
    } catch {
      const said = stdout.trim().split(/\r?\n/)[0] ?? '';
      return { ok: false, message: said === '' ? 'it wrote nothing to standard output' : `its answer is not the JSON it was asked for: ${said.slice(0, 200)}` };
    }
    // With some settings the answer is a list of events; the result is the last of them.
    if (Array.isArray(data)) data = data.findLast((entry) => entry?.type === 'result') ?? {};
    if (data === null || typeof data !== 'object') return { ok: false, message: 'its answer is not the JSON it was asked for' };

    const details = {
      costUsd: typeof data.total_cost_usd === 'number' ? data.total_cost_usd : undefined,
      turns: typeof data.num_turns === 'number' ? data.num_turns : undefined,
      models: data.modelUsage && typeof data.modelUsage === 'object' ? Object.keys(data.modelUsage) : [],
    };
    const text = typeof data.result === 'string' ? data.result : '';

    if (data.is_error === true || (typeof data.subtype === 'string' && data.subtype !== 'success')) {
      return { ok: false, message: text.trim() || `it reported "${data.subtype ?? 'an error'}"`, details };
    }
    const denials = Array.isArray(data.permission_denials) ? data.permission_denials : [];
    if (denials.length > 0) {
      const what = denials.slice(0, 3).map((denial) => {
        const target = denial?.tool_input?.file_path ?? denial?.tool_input?.path ?? denial?.tool_input?.command;
        return `${denial?.tool_name ?? 'a tool'}${target ? ` on ${target}` : ''}`;
      });
      return { ok: false, message: `it was not allowed to use ${what.join(', ')}, so it has not seen every input`, details };
    }
    return { ok: true, text, details };
  },
};
