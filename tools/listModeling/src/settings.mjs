// The saved choice of AI tool, model and effort: one small JSON file per user.

import path from 'node:path';

import { envValue } from './env.mjs';

/** The settings that can be saved, in the order they are written and shown. */
export const SETTING_KEYS = Object.freeze(['aiTool', 'model', 'effort']);

/** When set, the settings file is `settings.json` in this folder. Every test sets it. */
export const HOME_VARIABLE = '_LIST_MODELING_HOME';

const FOLDER_NAME = 'list-modeling';
// The folder of the command's earlier name. Settings saved there are still read.
const OLD_FOLDER_NAME = 'list-from-image';
const FILE_NAME = 'settings.json';

/**
 * Where the settings file is for this user.
 *
 * The platform and the environment are arguments so both layouts can be tested on any machine.
 *
 * @param {{ platform: string, env: Record<string, string | undefined>, homedir: string }} where
 * @returns {string}
 */
export function settingsPath({ platform, env, homedir }) {
  const paths = platform === 'win32' ? path.win32 : path.posix;

  const override = envValue(env, HOME_VARIABLE, platform);
  if (override) return paths.join(override, FILE_NAME);

  return paths.join(platformFolder({ platform, env, homedir }), FOLDER_NAME, FILE_NAME);
}

/**
 * Where the settings file was when the command had its earlier name. It is read while
 * the file of `settingsPath` does not exist yet, and it is never written.
 *
 * With the home variable set there is no such file: only the folder it names is read.
 *
 * @param {{ platform: string, env: Record<string, string | undefined>, homedir: string }} where
 * @returns {string | null}
 */
export function oldSettingsPath({ platform, env, homedir }) {
  if (envValue(env, HOME_VARIABLE, platform)) return null;
  const paths = platform === 'win32' ? path.win32 : path.posix;
  return paths.join(platformFolder({ platform, env, homedir }), OLD_FOLDER_NAME, FILE_NAME);
}

// The folder a platform keeps the settings of its programs in.
function platformFolder({ platform, env, homedir }) {
  const paths = platform === 'win32' ? path.win32 : path.posix;

  if (platform === 'win32') {
    return envValue(env, 'APPDATA', platform) ?? paths.join(homedir, 'AppData', 'Roaming');
  }

  // The XDG rules say a relative XDG_CONFIG_HOME is not valid and is to be ignored.
  const xdg = envValue(env, 'XDG_CONFIG_HOME', platform);
  return xdg && paths.isAbsolute(xdg) ? xdg : paths.join(homedir, '.config');
}

/**
 * Reads the settings file. A missing file is not a problem: nothing is saved yet.
 *
 * @param {string} file
 * @param {{ readFileSync: Function }} fs
 * @returns {{ exists: boolean, settings: Record<string, string>, problem?: string }}
 */
export function readSettings(file, fs) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return { exists: false, settings: {} };
    return { exists: true, settings: {}, problem: error.message };
  }

  let data;
  try {
    // A byte order mark at the start is not part of the JSON.
    data = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  } catch {
    return { exists: true, settings: {}, problem: 'it is not valid JSON' };
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    return { exists: true, settings: {}, problem: 'it does not hold a JSON object' };
  }

  const settings = {};
  for (const key of SETTING_KEYS) {
    if (typeof data[key] !== 'string') continue;
    const value = data[key].trim().toLowerCase();
    if (value !== '') settings[key] = value;
  }
  return { exists: true, settings };
}

/**
 * Reads the saved settings: from the settings file, or, while that file does not exist
 * yet, from the file the command wrote under its earlier name.
 *
 * `file` in the result is the file that was read, and `carriedOver` is true when that is
 * the earlier file.
 *
 * @param {{ file: string, oldFile?: string | null }} where
 * @param {{ readFileSync: Function }} fs
 * @returns {{ file: string, exists: boolean, settings: Record<string, string>, problem?: string, carriedOver?: boolean }}
 */
export function readSavedSettings({ file, oldFile }, fs) {
  const current = readSettings(file, fs);
  if (current.exists || !oldFile) return { ...current, file };

  const old = readSettings(oldFile, fs);
  if (!old.exists) return { ...current, file };
  return { ...old, file: oldFile, carriedOver: true };
}

/**
 * Merges changes into the settings file and writes it. A key left out of the changes keeps
 * its value; an empty string removes it.
 *
 * With `oldFile`, and while the settings file does not exist yet, the values to keep come
 * from that file, so a first save under the new name loses nothing. The old file itself
 * is never written.
 *
 * @param {string} file
 * @param {Partial<Record<'aiTool' | 'model' | 'effort', string>>} changes
 * @param {{ readFileSync: Function, writeFileSync: Function, mkdirSync: Function }} fs
 * @param {string | null} [oldFile]
 * @returns {Record<string, string>} the settings as they are now
 */
export function saveSettings(file, changes, fs, oldFile) {
  const { settings: before } = readSavedSettings({ file, oldFile }, fs);

  const after = {};
  for (const key of SETTING_KEYS) {
    const value = changes[key] === undefined ? before[key] : changes[key];
    if (value !== undefined && value !== '') after[key] = value;
  }

  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(after, null, 2)}\n`, 'utf8');
  return after;
}

/**
 * The saved settings as lines for the terminal.
 *
 * @param {{ file: string, exists: boolean, settings: Record<string, string>, toolOrder: readonly string[] }} saved
 * @returns {string}
 */
export function describeSettings({ file, exists, settings, toolOrder }) {
  const lines = [];
  lines.push(exists ? `Saved settings (${file}):` : `Saved settings: none yet. They will be kept in ${file}`);
  lines.push(`  AI tool: ${settings.aiTool ?? `not set (the first of ${toolOrder.join(', ')} that is installed)`}`);
  lines.push(`  model:   ${settings.model ?? "not set (the AI tool's own default)"}`);
  lines.push(`  effort:  ${settings.effort ?? "not set (the AI tool's own default)"}`);
  return `${lines.join('\n')}\n`;
}
