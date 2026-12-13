// Google Gemini CLI, started with the prompt on standard input. Written from its
// documentation; not verified on a live install.

import { hyphenAfterVendor } from './names.mjs';

export default {
  name: 'gemini',
  programs: ['gemini'],
  reads: { pdf: false },
  // Each file is named in the prompt as @name, which the tool reads from its working folder.
  files: 'at-names',

  /** `gemini2.5-pro` is `gemini-2.5-pro`; anything else passes as it is. */
  model(name) {
    return hyphenAfterVendor(name);
  },

  effort(level) {
    return { note: `gemini has no effort setting, so the effort ${level} is not sent.` };
  },

  /**
   * No approval flag is passed: without a person to ask, the tool turns down whatever
   * would need approval, such as writing a file or running a command.
   */
  build({ prompt, staging, model, extraArgs }) {
    const args = [];
    if (model) args.push('-m', model);
    args.push(...extraArgs);
    return { args, input: prompt, cwd: staging.folder };
  },

  parse({ stdout }) {
    return { ok: true, text: stdout };
  },
};
