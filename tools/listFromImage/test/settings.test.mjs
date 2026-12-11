import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { describeSettings, readSettings, saveSettings, settingsPath } from '../src/settings.mjs';
import { tempDir } from './helpers.mjs';

const WINDOWS_HOME = 'C:\\Users\\demo-user';
const POSIX_HOME = '/home/demo-user';

test('on Windows the settings file is under APPDATA', () => {
  const file = settingsPath({
    platform: 'win32',
    env: { APPDATA: 'C:\\Users\\demo-user\\AppData\\Roaming' },
    homedir: WINDOWS_HOME,
  });
  assert.equal(file, 'C:\\Users\\demo-user\\AppData\\Roaming\\list-from-image\\settings.json');
});

test('on Windows the name of APPDATA is read in any case', () => {
  const file = settingsPath({ platform: 'win32', env: { AppData: 'D:\\Roaming' }, homedir: WINDOWS_HOME });
  assert.equal(file, 'D:\\Roaming\\list-from-image\\settings.json');
});

test('on Windows without APPDATA the home folder is used', () => {
  const file = settingsPath({ platform: 'win32', env: {}, homedir: WINDOWS_HOME });
  assert.equal(file, 'C:\\Users\\demo-user\\AppData\\Roaming\\list-from-image\\settings.json');
});

test('elsewhere the settings file is under XDG_CONFIG_HOME', () => {
  for (const platform of ['linux', 'darwin']) {
    const file = settingsPath({ platform, env: { XDG_CONFIG_HOME: '/home/demo-user/.settings' }, homedir: POSIX_HOME });
    assert.equal(file, '/home/demo-user/.settings/list-from-image/settings.json');
  }
});

test('elsewhere without XDG_CONFIG_HOME the file is under ~/.config', () => {
  const file = settingsPath({ platform: 'linux', env: {}, homedir: POSIX_HOME });
  assert.equal(file, '/home/demo-user/.config/list-from-image/settings.json');
});

test('a relative or empty XDG_CONFIG_HOME is ignored', () => {
  for (const value of ['settings', '']) {
    const file = settingsPath({ platform: 'linux', env: { XDG_CONFIG_HOME: value }, homedir: POSIX_HOME });
    assert.equal(file, '/home/demo-user/.config/list-from-image/settings.json');
  }
});

test('APPDATA means nothing outside Windows', () => {
  const file = settingsPath({ platform: 'linux', env: { APPDATA: '/somewhere' }, homedir: POSIX_HOME });
  assert.equal(file, '/home/demo-user/.config/list-from-image/settings.json');
});

test('_LIST_FROM_IMAGE_HOME names the folder of the file on every platform', () => {
  assert.equal(
    settingsPath({
      platform: 'win32',
      env: { _LIST_FROM_IMAGE_HOME: 'D:\\Scratch\\settings', APPDATA: 'C:\\Roaming' },
      homedir: WINDOWS_HOME,
    }),
    'D:\\Scratch\\settings\\settings.json',
  );
  assert.equal(
    settingsPath({
      platform: 'linux',
      env: { _LIST_FROM_IMAGE_HOME: '/tmp/settings', XDG_CONFIG_HOME: '/home/demo-user/.settings' },
      homedir: POSIX_HOME,
    }),
    '/tmp/settings/settings.json',
  );
});

test('an empty _LIST_FROM_IMAGE_HOME is the same as none', () => {
  const file = settingsPath({ platform: 'linux', env: { _LIST_FROM_IMAGE_HOME: '' }, homedir: POSIX_HOME });
  assert.equal(file, '/home/demo-user/.config/list-from-image/settings.json');
});

test('a missing settings file reads as nothing saved', (t) => {
  const file = path.join(tempDir(t), 'settings.json');
  assert.deepEqual(readSettings(file, fs), { exists: false, settings: {} });
});

test('a settings file is read, trimmed and lower cased, and unknown keys are dropped', (t) => {
  const file = path.join(tempDir(t), 'settings.json');
  fs.writeFileSync(file, '{ "aiTool": " Claude ", "model": "Opus5.5", "effort": "EXTRA", "theme": "dark" }');
  assert.deepEqual(readSettings(file, fs), {
    exists: true,
    settings: { aiTool: 'claude', model: 'opus5.5', effort: 'extra' },
  });
});

test('a byte order mark at the start of the file is no problem', (t) => {
  const file = path.join(tempDir(t), 'settings.json');
  fs.writeFileSync(file, '\uFEFF{ "model": "sonnet" }');
  assert.deepEqual(readSettings(file, fs), { exists: true, settings: { model: 'sonnet' } });
});

test('values that are not text, or are empty, are skipped', (t) => {
  const file = path.join(tempDir(t), 'settings.json');
  fs.writeFileSync(file, '{ "aiTool": 5, "model": "  ", "effort": null }');
  assert.deepEqual(readSettings(file, fs), { exists: true, settings: {} });
});

test('a file that is not a JSON object reads as nothing saved, with the reason', (t) => {
  const file = path.join(tempDir(t), 'settings.json');

  fs.writeFileSync(file, '{ "aiTool": ');
  assert.deepEqual(readSettings(file, fs), { exists: true, settings: {}, problem: 'it is not valid JSON' });

  for (const text of ['["claude"]', 'null', '"claude"']) {
    fs.writeFileSync(file, text);
    assert.deepEqual(readSettings(file, fs), {
      exists: true,
      settings: {},
      problem: 'it does not hold a JSON object',
    });
  }
});

test('a file that cannot be read gives the reason', (t) => {
  // A folder where the file should be.
  const file = path.join(tempDir(t), 'settings.json');
  fs.mkdirSync(file);
  const result = readSettings(file, fs);
  assert.equal(result.exists, true);
  assert.deepEqual(result.settings, {});
  assert.equal(typeof result.problem, 'string');
});

test('saving makes the folder and writes the three values in a fixed order', (t) => {
  const file = path.join(tempDir(t), 'deep', 'er', 'settings.json');
  const after = saveSettings(file, { effort: 'extra', aiTool: 'claude', model: 'opus5.5' }, fs);
  assert.deepEqual(after, { aiTool: 'claude', model: 'opus5.5', effort: 'extra' });
  assert.equal(
    fs.readFileSync(file, 'utf8'),
    '{\n  "aiTool": "claude",\n  "model": "opus5.5",\n  "effort": "extra"\n}\n',
  );
});

test('saving merges: a value that is not given keeps what was saved', (t) => {
  const file = path.join(tempDir(t), 'settings.json');
  saveSettings(file, { aiTool: 'claude', model: 'opus5.5', effort: 'extra' }, fs);
  const after = saveSettings(file, { effort: 'high' }, fs);
  assert.deepEqual(after, { aiTool: 'claude', model: 'opus5.5', effort: 'high' });
  assert.deepEqual(readSettings(file, fs).settings, { aiTool: 'claude', model: 'opus5.5', effort: 'high' });
});

test('saving an empty value removes that setting, down to an empty file', (t) => {
  const file = path.join(tempDir(t), 'settings.json');
  saveSettings(file, { aiTool: 'claude', model: 'opus5.5' }, fs);

  assert.deepEqual(saveSettings(file, { model: '' }, fs), { aiTool: 'claude' });
  assert.deepEqual(saveSettings(file, { aiTool: '', effort: '' }, fs), {});
  assert.equal(fs.readFileSync(file, 'utf8'), '{}\n');
  assert.deepEqual(readSettings(file, fs), { exists: true, settings: {} });
});

test('saving over a broken file starts anew', (t) => {
  const file = path.join(tempDir(t), 'settings.json');
  fs.writeFileSync(file, 'not json');
  assert.deepEqual(saveSettings(file, { model: 'sonnet' }, fs), { model: 'sonnet' });
  assert.deepEqual(readSettings(file, fs), { exists: true, settings: { model: 'sonnet' } });
});

test('the settings are described with their file, and with what applies when one is not set', () => {
  const toolOrder = ['claude', 'codex', 'copilot', 'gemini'];

  const full = describeSettings({
    file: '/home/demo-user/.config/list-from-image/settings.json',
    exists: true,
    settings: { aiTool: 'claude', model: 'opus5.5', effort: 'extra' },
    toolOrder,
  });
  assert.equal(
    full,
    'Saved settings (/home/demo-user/.config/list-from-image/settings.json):\n' +
      '  AI tool: claude\n  model:   opus5.5\n  effort:  extra\n',
  );

  const none = describeSettings({ file: '/tmp/settings.json', exists: false, settings: {}, toolOrder });
  assert.match(none, /^Saved settings: none yet\. They will be kept in \/tmp\/settings\.json\n/);
  assert.match(none, /AI tool: not set \(the first of claude, codex, copilot, gemini that is installed\)/);
  assert.match(none, /model: {3}not set \(the AI tool's own default\)/);
  assert.match(none, /effort: {2}not set \(the AI tool's own default\)/);
});
