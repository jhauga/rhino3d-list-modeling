// Reading environment variables from a plain object.

/**
 * Returns the value of an environment variable, or undefined when it is not set or empty.
 *
 * Windows does not tell `Path` from `PATH`. `process.env` hides that, but a copy of it
 * (`{ ...process.env }`) is a plain object that does not, so on Windows the name is also
 * looked up without regard to case.
 *
 * @param {Record<string, string | undefined>} env
 * @param {string} name
 * @param {string} platform a `process.platform` value
 * @returns {string | undefined}
 */
export function envValue(env, name, platform) {
  let value = env[name];
  if (value === undefined && platform === 'win32') {
    const wanted = name.toLowerCase();
    for (const key of Object.keys(env)) {
      if (key.toLowerCase() === wanted) {
        value = env[key];
        break;
      }
    }
  }
  if (value === undefined || value === '') return undefined;
  return value;
}

// What the names of the command's own variables start with, today and under its earlier name.
const VARIABLE_PREFIX = '_LIST_MODELING_';
const OLD_VARIABLE_PREFIX = '_LIST_FROM_IMAGE_';

/**
 * One line for each variable that is set under the command's earlier name while its name
 * of today is not. Such a variable is no longer read, and saying nothing would hide that:
 * a settings folder named the old way would be passed over in silence.
 *
 * @param {Record<string, string | undefined>} env
 * @param {string} platform a `process.platform` value
 * @returns {string[]} the lines, in the order of the variables' names
 */
export function oldVariableNotes(env, platform) {
  // Windows does not tell the case of a name apart, so the names are compared in upper case there.
  const spelled = (name) => (platform === 'win32' ? name.toUpperCase() : name);

  const notes = [];
  for (const key of Object.keys(env).sort()) {
    const name = spelled(key);
    if (!name.startsWith(OLD_VARIABLE_PREFIX)) continue;
    if (env[key] === undefined || env[key] === '') continue;
    const now = VARIABLE_PREFIX + name.slice(OLD_VARIABLE_PREFIX.length);
    if (envValue(env, now, platform) !== undefined) continue;
    notes.push(`${name} is set and is no longer read. The variable is now ${now}.`);
  }
  return notes;
}
