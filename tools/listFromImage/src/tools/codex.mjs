// OpenAI Codex CLI, started as `codex exec -` with the prompt on standard input. Written
// from its documentation; not verified on a live install.

import path from 'node:path';

import { effortWord, hyphenAfterVendor } from './names.mjs';

// Codex writes its last message here, inside the staging folder.
const ANSWER_FILE = 'answer-from-codex.txt';

export default {
  name: 'codex',
  programs: ['codex'],
  reads: { pdf: false },
  // Pictures are attached with -i, and the prompt names them only.
  files: 'attached',

  /** `gpt5.1` is `gpt-5.1`; anything else passes as it is. */
  model(name) {
    return hyphenAfterVendor(name);
  },

  effort(level) {
    if (level === 'max') return { value: 'xhigh', note: 'The effort max is sent to codex as xhigh, its highest level.' };
    return { value: effortWord(level) };
  },

  /**
   * - `exec -` reads the prompt from standard input.
   * - `--sandbox read-only` keeps it from writing files and changing anything.
   * - `--skip-git-repo-check` lets it run in the staging folder, which is no repository.
   * - `-o` writes its last message to a file.
   */
  build({ prompt, staging, files, model, effort, extraArgs }) {
    const answerFile = path.join(staging.folder, ANSWER_FILE);
    const args = ['exec', '-', '--sandbox', 'read-only', '--skip-git-repo-check'];
    if (model) args.push('-m', model);
    if (effort) args.push('-c', `model_reasoning_effort=${effort}`);
    for (const file of files) args.push('-i', file);
    args.push('-o', answerFile, ...extraArgs);
    return { args, input: prompt, cwd: staging.folder, answerFile };
  },

  // The last message is in the file. Standard output holds it too, and is used when the
  // file is not there.
  parse({ stdout, answerFileText }) {
    const fromFile = answerFileText ?? '';
    return { ok: true, text: fromFile.trim() === '' ? stdout : fromFile };
  },
};
