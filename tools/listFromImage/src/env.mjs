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
