// GitHub Copilot CLI, started with the prompt on standard input and the files attached.
// A prompt that is piped in, with no `-p`, is what makes it run without a person.

import { claudeVersion, effortWord, hyphenAfterVendor } from './names.mjs';

export default {
  name: 'copilot',
  programs: ['copilot'],
  reads: { pdf: true },
  // The files are attached to the message, and the prompt names them only.
  files: 'attached',

  /** `sonnet4.5` is `claude-sonnet-4.5`, `gpt4.1` is `gpt-4.1`; anything else passes as it is. */
  model(name) {
    const version = claudeVersion(name);
    if (version && version.minor !== undefined) return `claude-${version.family}-${version.major}.${version.minor}`;
    if (version) return `claude-${version.family}-${version.major}`;
    return hyphenAfterVendor(name);
  },

  effort(level) {
    return { value: effortWord(level) };
  },

  /**
   * - There is no `-p`: its text would be the whole prompt, and what is piped in beside it
   *   is not read as instructions. The prompt alone on standard input is.
   * - `--attachment` takes a picture or a PDF.
   * - `--deny-tool shell --deny-tool write` and `--no-ask-user` keep it from running
   *   commands, writing files and waiting for a person. No allow flag is ever passed.
   * - `--no-custom-instructions` and `--disable-builtin-mcps` keep the person's own setup
   *   out of the call.
   * - `-s` prints the answer and nothing else.
   */
  build({ prompt, staging, files, model, effort, extraArgs }) {
    const args = ['-s', '--no-custom-instructions', '--disable-builtin-mcps', '--no-ask-user'];
    args.push('--deny-tool', 'shell', '--deny-tool', 'write');
    for (const file of files) args.push('--attachment', file);
    if (model) args.push('--model', model);
    if (effort) args.push('--reasoning-effort', effort);
    args.push(...extraArgs);
    return { args, input: prompt, cwd: staging.folder };
  },

  parse({ stdout }) {
    return { ok: true, text: stdout };
  },
};
