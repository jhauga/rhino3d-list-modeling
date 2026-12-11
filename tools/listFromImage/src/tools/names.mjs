// Turning the names a person writes into the names an AI tool wants. The tool keeps no
// list of models: a name it does not recognise is passed on unchanged, so a full id
// always works.

const CLAUDE_FAMILIES = ['fable', 'opus', 'sonnet', 'haiku'];

// "opus5.5", "opus 5.5", "opus-5-5", "claude-opus-5.5": a family, a major and maybe a minor.
const CLAUDE_VERSION = new RegExp(`^(?:claude[\\s-]*)?(${CLAUDE_FAMILIES.join('|')})[\\s-]*(\\d+)(?:[.\\s-]+(\\d+))?$`);

/**
 * Reads a Claude family with a version out of a name.
 *
 * @param {string} name in lower case
 * @returns {{ family: string, major: string, minor?: string } | null} null for a family
 *   on its own ("opus"), a full id with a date, and any name that is not a Claude one
 */
export function claudeVersion(name) {
  const match = CLAUDE_VERSION.exec(name.trim());
  if (!match) return null;
  return { family: match[1], major: match[2], ...(match[3] === undefined ? {} : { minor: match[3] }) };
}

/**
 * Puts the hyphen into a name such as "gpt4.1" or "gemini2.5-pro", where `gpt` or
 * `gemini` is followed directly by a digit.
 *
 * @param {string} name in lower case
 * @returns {string}
 */
export function hyphenAfterVendor(name) {
  return name.trim().replace(/^(gpt|gemini)(?=\d)/, '$1-');
}

/**
 * The effort level as most AI tools spell it: `extra` is `xhigh`, the rest are the same.
 *
 * @param {string} level one of low, medium, high, extra, max
 * @returns {string}
 */
export function effortWord(level) {
  return level === 'extra' ? 'xhigh' : level;
}
