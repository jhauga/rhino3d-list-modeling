// What is carried over from the command's earlier name: settings that were saved under it
// are still read, and a variable that is still set under it is named in a note.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { oldVariableNotes } from '../src/env.mjs';
import { oldSettingsPath, readSavedSettings, saveSettings, settingsPath } from '../src/settings.mjs';
import { FAKE, readJson, runTool, tempDir } from './helpers.mjs';

const WINDOWS_HOME = 'C:\\Users\\demo-user';
const POSIX_HOME = '/home/demo-user';

const OLD_SETTINGS = '{\n  "aiTool": "claude",\n  "model": "opus5.5",\n  "effort": "extra"\n}\n';

// ---- where the earlier settings file is --------------------------------------

test('the earlier settings file is beside the one of today, in a folder of the earlier name', () => {
  const windows = { platform: 'win32', env: { APPDATA: 'C:\\Users\\demo-user\\AppData\\Roaming' }, homedir: WINDOWS_HOME };
  assert.equal(oldSettingsPath(windows), 'C:\\Users\\demo-user\\AppData\\Roaming\\list-from-image\\settings.json');
  assert.equal(settingsPath(windows), 'C:\\Users\\demo-user\\AppData\\Roaming\\list-modeling\\settings.json');

  const linux = { platform: 'linux', env: {}, homedir: POSIX_HOME };
  assert.equal(oldSettingsPath(linux), '/home/demo-user/.config/list-from-image/settings.json');
  assert.equal(settingsPath(linux), '/home/demo-user/.config/list-modeling/settings.json');

  const xdg = { platform: 'linux', env: { XDG_CONFIG_HOME: '/home/demo-user/.settings' }, homedir: POSIX_HOME };
  assert.equal(oldSettingsPath(xdg), '/home/demo-user/.settings/list-from-image/settings.json');
});

test('with _LIST_MODELING_HOME there is no earlier settings file', () => {
  assert.equal(
    oldSettingsPath({ platform: 'win32', env: { _LIST_MODELING_HOME: 'D:\\Scratch\\settings', APPDATA: 'C:\\Roaming' }, homedir: WINDOWS_HOME }),
    null,
  );
  assert.equal(oldSettingsPath({ platform: 'linux', env: { _LIST_MODELING_HOME: '/tmp/settings' }, homedir: POSIX_HOME }), null);
});

// ---- reading and saving -------------------------------------------------------

test('the settings are read from the earlier file only while the file of today does not exist', (t) => {
  const base = tempDir(t);
  const file = path.join(base, 'list-modeling', 'settings.json');
  const oldFile = path.join(base, 'list-from-image', 'settings.json');

  // Neither file is there.
  assert.deepEqual(readSavedSettings({ file, oldFile }, fs), { exists: false, settings: {}, file });

  // Only the earlier one.
  fs.mkdirSync(path.dirname(oldFile), { recursive: true });
  fs.writeFileSync(oldFile, OLD_SETTINGS);
  assert.deepEqual(readSavedSettings({ file, oldFile }, fs), {
    exists: true,
    settings: { aiTool: 'claude', model: 'opus5.5', effort: 'extra' },
    file: oldFile,
    carriedOver: true,
  });

  // Without the earlier file's path it is not looked for.
  assert.deepEqual(readSavedSettings({ file, oldFile: null }, fs), { exists: false, settings: {}, file });
  assert.deepEqual(readSavedSettings({ file }, fs), { exists: false, settings: {}, file });

  // Both: the file of today wins, also when it holds nothing.
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '{}\n');
  assert.deepEqual(readSavedSettings({ file, oldFile }, fs), { exists: true, settings: {}, file });
});

test('an earlier file that cannot be read gives the reason and its own path', (t) => {
  const base = tempDir(t);
  const file = path.join(base, 'list-modeling', 'settings.json');
  const oldFile = path.join(base, 'list-from-image', 'settings.json');
  fs.mkdirSync(path.dirname(oldFile), { recursive: true });
  fs.writeFileSync(oldFile, 'not json');

  assert.deepEqual(readSavedSettings({ file, oldFile }, fs), {
    exists: true,
    settings: {},
    problem: 'it is not valid JSON',
    file: oldFile,
    carriedOver: true,
  });
});

test('the first save keeps what the earlier file holds, and never writes that file', (t) => {
  const base = tempDir(t);
  const file = path.join(base, 'list-modeling', 'settings.json');
  const oldFile = path.join(base, 'list-from-image', 'settings.json');
  fs.mkdirSync(path.dirname(oldFile), { recursive: true });
  fs.writeFileSync(oldFile, OLD_SETTINGS);

  const after = saveSettings(file, { model: 'sonnet' }, fs, oldFile);
  assert.deepEqual(after, { aiTool: 'claude', model: 'sonnet', effort: 'extra' });
  assert.deepEqual(readJson(file), { aiTool: 'claude', model: 'sonnet', effort: 'extra' });
  assert.equal(fs.readFileSync(oldFile, 'utf8'), OLD_SETTINGS);

  // From then on the file of today is the one that is read and merged into.
  assert.deepEqual(saveSettings(file, { effort: '' }, fs, oldFile), { aiTool: 'claude', model: 'sonnet' });
  assert.deepEqual(readSavedSettings({ file, oldFile }, fs), { exists: true, settings: { aiTool: 'claude', model: 'sonnet' }, file });
  assert.equal(fs.readFileSync(oldFile, 'utf8'), OLD_SETTINGS);
});

// ---- the command with settings of the earlier name -----------------------------

// A machine of this platform whose settings folders are under a temp folder, with the
// settings of the earlier name saved and none of today.
function machineWithOldSettings(t, text = OLD_SETTINGS) {
  const base = tempDir(t);
  const env = process.platform === 'win32' ? { APPDATA: path.join(base, 'config') } : { XDG_CONFIG_HOME: path.join(base, 'config') };
  const file = path.join(base, 'config', 'list-modeling', 'settings.json');
  const oldFile = path.join(base, 'config', 'list-from-image', 'settings.json');
  fs.mkdirSync(path.dirname(oldFile), { recursive: true });
  fs.writeFileSync(oldFile, text);
  const overrides = { env, platform: process.platform, homedir: path.join(base, 'home') };
  const note =
    `Note: the saved settings are read from ${oldFile}, where the command kept them under its earlier name. ` +
    `The next save writes ${file}\n`;
  return { base, env, file, oldFile, overrides, note };
}

test('--help shows the settings saved under the earlier name, with one note that names both files', async (t) => {
  const machine = machineWithOldSettings(t);
  const result = await runTool(t, ['--help'], { overrides: machine.overrides });

  assert.equal(result.code, 0);
  assert.ok(result.out.includes(`Saved settings (${machine.oldFile}):\n  AI tool: claude\n  model:   opus5.5\n  effort:  extra\n`), result.out);
  assert.equal(result.err, machine.note);
  assert.equal(fs.existsSync(machine.file), false);
  assert.equal(fs.readFileSync(machine.oldFile, 'utf8'), OLD_SETTINGS);
});

test('a run uses the settings saved under the earlier name, with the same note', async (t) => {
  const machine = machineWithOldSettings(t);
  const result = await runTool(t, ['plate.png', '--dry-run'], { samples: ['plate.png'], overrides: machine.overrides });

  assert.equal(result.code, 0);
  assert.match(result.out, /^AI tool: {2}claude \(from the saved settings\)$/m);
  assert.match(result.out, /^Model: {4}opus5\.5 \(from the saved settings\)$/m);
  assert.match(result.out, /^Effort: {3}extra \(from the saved settings\)$/m);
  assert.ok(result.err.startsWith(machine.note), result.err);
  assert.equal(result.err.split(machine.note).length, 2, 'the note is printed once');
  assert.equal(fs.existsSync(machine.file), false);
});

test('a setting of the earlier file that no run accepts is reported with that file', async (t) => {
  const machine = machineWithOldSettings(t, '{ "aiTool": "chatbot" }');
  const result = await runTool(t, ['plate.png', '--dry-run'], { samples: ['plate.png'], overrides: machine.overrides });

  assert.equal(result.code, 2);
  assert.ok(result.err.includes(`in the saved settings (${machine.oldFile})`), result.err);
});

test('the first save writes the file of today from the earlier one, and the note is gone afterwards', async (t) => {
  const machine = machineWithOldSettings(t);

  const saved = await runTool(t, ['-m', 'sonnet'], { overrides: machine.overrides });
  assert.equal(saved.code, 0);
  assert.equal(saved.err, machine.note);
  assert.ok(saved.out.startsWith(`Saved settings (${machine.file}):\n`), saved.out);
  assert.deepEqual(readJson(machine.file), { aiTool: 'claude', model: 'sonnet', effort: 'extra' });
  assert.equal(fs.readFileSync(machine.oldFile, 'utf8'), OLD_SETTINGS);

  const later = await runTool(t, ['--help'], { overrides: machine.overrides });
  assert.equal(later.err, '');
  assert.ok(later.out.includes(`Saved settings (${machine.file}):\n  AI tool: claude\n  model:   sonnet\n  effort:  extra\n`), later.out);
});

test('an earlier settings file that cannot be read is left alone, and the file of today is written', async (t) => {
  const machine = machineWithOldSettings(t, 'not json');

  const result = await runTool(t, ['-e', 'low'], { overrides: machine.overrides });
  assert.equal(result.code, 0);
  assert.equal(result.err, `${machine.note}Note: the settings file is ignored (${machine.oldFile}): it is not valid JSON.\n`);
  assert.deepEqual(readJson(machine.file), { effort: 'low' });
  assert.equal(fs.readFileSync(machine.oldFile, 'utf8'), 'not json');
});

test('with _LIST_MODELING_HOME the settings of the earlier name are not read', async (t) => {
  const machine = machineWithOldSettings(t);
  const home = tempDir(t);
  const result = await runTool(t, ['--help'], { overrides: { ...machine.overrides, env: { ...machine.env, _LIST_MODELING_HOME: home } } });

  assert.equal(result.code, 0);
  assert.equal(result.err, '');
  assert.ok(result.out.includes(`Saved settings: none yet. They will be kept in ${path.join(home, 'settings.json')}\n`), result.out);
});

// ---- variables of the earlier name ---------------------------------------------

test('a variable set under the earlier name gives one note, and none once the name of today is set', () => {
  assert.deepEqual(oldVariableNotes({ _LIST_FROM_IMAGE_HOME: '/tmp/settings' }, 'linux'), [
    '_LIST_FROM_IMAGE_HOME is set and is no longer read. The variable is now _LIST_MODELING_HOME.',
  ]);
  assert.deepEqual(oldVariableNotes({ _LIST_FROM_IMAGE_HOME: '/tmp/old', _LIST_MODELING_HOME: '/tmp/new' }, 'linux'), []);
  assert.deepEqual(oldVariableNotes({ _LIST_MODELING_HOME: '/tmp/new', PATH: '/usr/bin' }, 'linux'), []);
  assert.deepEqual(oldVariableNotes({}, 'linux'), []);
});

test('each variable of the earlier name gets its own note, in the order of the names', () => {
  const env = {
    _LIST_FROM_IMAGE_TOOL_ARGS: '--verbose',
    _LIST_FROM_IMAGE_BIN_CLAUDE: '/opt/claude',
    _LIST_FROM_IMAGE_HOME: '/tmp/settings',
    _LIST_MODELING_TOOL_ARGS: '--verbose',
  };
  assert.deepEqual(oldVariableNotes(env, 'linux'), [
    '_LIST_FROM_IMAGE_BIN_CLAUDE is set and is no longer read. The variable is now _LIST_MODELING_BIN_CLAUDE.',
    '_LIST_FROM_IMAGE_HOME is set and is no longer read. The variable is now _LIST_MODELING_HOME.',
  ]);
});

test('an empty variable of the earlier name is not set, so it gives no note', () => {
  assert.deepEqual(oldVariableNotes({ _LIST_FROM_IMAGE_HOME: '', _LIST_FROM_IMAGE_TOOL_ARGS: undefined }, 'linux'), []);
});

test('Windows does not tell the case of a variable name apart, and the note is no different', () => {
  assert.deepEqual(oldVariableNotes({ _list_from_image_home: 'D:\\Scratch' }, 'win32'), [
    '_LIST_FROM_IMAGE_HOME is set and is no longer read. The variable is now _LIST_MODELING_HOME.',
  ]);
  assert.deepEqual(oldVariableNotes({ _List_From_Image_Home: 'D:\\Scratch', _list_modeling_home: 'D:\\New' }, 'win32'), []);
  // Elsewhere a name in another case is another variable.
  assert.deepEqual(oldVariableNotes({ _list_from_image_home: '/tmp/settings' }, 'linux'), []);
});

test('the command says so when a variable of the earlier name is set, and does not read it', async (t) => {
  const result = await runTool(t, ['plate.png', '-a', 'claude', '--dry-run'], {
    samples: ['plate.png'],
    env: { _LIST_FROM_IMAGE_BIN_CLAUDE: FAKE, _LIST_FROM_IMAGE_TOOL_ARGS: '--max-turns 4' },
  });

  assert.equal(result.code, 0);
  assert.ok(
    result.err.startsWith(
      'Note: _LIST_FROM_IMAGE_BIN_CLAUDE is set and is no longer read. The variable is now _LIST_MODELING_BIN_CLAUDE.\n' +
        'Note: _LIST_FROM_IMAGE_TOOL_ARGS is set and is no longer read. The variable is now _LIST_MODELING_TOOL_ARGS.\n',
    ),
    result.err,
  );
  // Neither value reached the run: no program was found for claude, and no word was added.
  assert.match(result.out, /claude was not found on PATH: a real run would stop before this\./);
  assert.doesNotMatch(result.out, /--max-turns/);
});

test('a settings folder named by the variable of the earlier name is not used', async (t) => {
  const base = tempDir(t);
  const scratch = path.join(base, 'scratch');
  const env = {
    _LIST_FROM_IMAGE_HOME: scratch,
    ...(process.platform === 'win32' ? { APPDATA: path.join(base, 'config') } : { XDG_CONFIG_HOME: path.join(base, 'config') }),
  };
  const result = await runTool(t, ['-e', 'low'], { overrides: { env, platform: process.platform, homedir: path.join(base, 'home') } });

  assert.equal(result.code, 0);
  assert.equal(result.err, 'Note: _LIST_FROM_IMAGE_HOME is set and is no longer read. The variable is now _LIST_MODELING_HOME.\n');
  assert.equal(fs.existsSync(scratch), false);
  assert.deepEqual(readJson(path.join(base, 'config', 'list-modeling', 'settings.json')), { effort: 'low' });
});

test('--version stays one line when a variable of the earlier name is set', async (t) => {
  const result = await runTool(t, ['--version'], { env: { _LIST_FROM_IMAGE_TOOL_ARGS: '--verbose' } });
  assert.equal(result.code, 0);
  assert.equal(result.err, '');
  assert.match(result.out, /^\S+\n$/);

  // With --help beside it the help wins, and the note is printed.
  const help = await runTool(t, ['--version', '--help'], { env: { _LIST_FROM_IMAGE_TOOL_ARGS: '--verbose' } });
  assert.equal(help.err, 'Note: _LIST_FROM_IMAGE_TOOL_ARGS is set and is no longer read. The variable is now _LIST_MODELING_TOOL_ARGS.\n');
});
