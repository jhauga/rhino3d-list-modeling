// Shared by the tests. This file holds no test of its own.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { run } from '../src/run.mjs';

/** The tool's folder, and its entry script. */
export const TOOL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const BIN = path.join(TOOL_DIR, 'bin', 'listFromImage.mjs');

/**
 * Makes a new temp folder that is removed when the test ends.
 *
 * @param {import('node:test').TestContext} t
 * @returns {string}
 */
export function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'list-from-image-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/**
 * Runs the tool inside the test process and collects what it prints.
 *
 * The settings folder is always a new temp folder, through _LIST_FROM_IMAGE_HOME, so no
 * test reads or writes the settings of the person running the tests. The environment
 * holds nothing else unless the test adds it, and no program is found on PATH unless the
 * test passes `findProgram`.
 *
 * The staging folder is made in a temp folder of the test, so it goes away with the test
 * even where a dry run keeps it. `samples` names files to make in the current folder
 * first; each starts like the format of its extension.
 *
 * @param {import('node:test').TestContext} t
 * @param {string[]} argv
 * @param {{ home?: string, env?: Record<string, string>, cwd?: string, tmpdir?: string, samples?: string[],
 *   findProgram?: (name: string) => string | null, overrides?: object }} [options]
 */
export async function runTool(t, argv, options = {}) {
  const home = options.home ?? tempDir(t);
  const cwd = options.cwd ?? home;
  const tmpdir = options.tmpdir ?? tempDir(t);
  for (const name of options.samples ?? []) writeSample(cwd, name);

  let out = '';
  let err = '';
  const code = await run(argv, {
    env: { _LIST_FROM_IMAGE_HOME: home, ...options.env },
    cwd,
    tmpdir,
    findProgram: options.findProgram ?? (() => null),
    stdout: { write: (text) => { out += text; } },
    stderr: { write: (text) => { err += text; } },
    ...options.overrides,
  });
  return { code, out, err, home, cwd, tmpdir, settingsFile: path.join(home, 'settings.json') };
}

/** The fake that stands in for an AI tool. */
export const FAKE = path.join(TOOL_DIR, 'test', 'fakes', 'fake-ai.mjs');

/** What a started program needs from the real environment to run at all. */
export const SYSTEM = Object.freeze(
  Object.fromEntries(
    ['SystemRoot', 'SYSTEMROOT', 'windir', 'ComSpec', 'PATHEXT', 'PATH', 'Path']
      .filter((name) => process.env[name] !== undefined)
      .map((name) => [name, process.env[name]]),
  ),
);

/**
 * Runs the tool with the fake in place of an AI tool, and returns what the fake recorded:
 * one entry in `calls` for each time it was started.
 *
 * The list is not checked unless `check` is set, so a test does not depend on the checker
 * being built. With `check`, pass a `findProgram` that finds `dotnet`.
 *
 * @param {import('node:test').TestContext} t
 * @param {string[]} argv
 * @param {{ tool?: string, answer?: string, program?: string, env?: Record<string, string>, samples?: string[],
 *   cwd?: string, tmpdir?: string, check?: boolean, findProgram?: (name: string) => string | null, overrides?: object }} [options]
 */
export async function runWithFake(t, argv, options = {}) {
  const tool = options.tool ?? 'claude';
  const recordFile = path.join(tempDir(t), 'calls.json');
  const result = await runTool(t, options.check ? argv : [...argv, '--no-check'], {
    cwd: options.cwd,
    tmpdir: options.tmpdir,
    samples: options.samples ?? ['plate.png'],
    findProgram: options.findProgram,
    overrides: options.overrides,
    env: {
      ...SYSTEM,
      [`_LIST_FROM_IMAGE_BIN_${tool.toUpperCase()}`]: options.program ?? FAKE,
      _LIST_FROM_IMAGE_FAKE_ANSWER: options.answer ?? 'list',
      _LIST_FROM_IMAGE_FAKE_RECORD: recordFile,
      ...options.env,
    },
  });
  const calls = fs.existsSync(recordFile) ? readJson(recordFile) : [];
  return { ...result, calls };
}

/** The folders a run has left in its temp folder: the staging folders that were kept. */
export function stagingFolders(tmpdir) {
  return fs
    .readdirSync(tmpdir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.startsWith('list-from-image-'))
    .map((entry) => path.join(tmpdir, entry.name));
}

// Joins text and byte values into one buffer.
function bytes(...parts) {
  return Buffer.concat(parts.map((part) => (typeof part === 'string' ? Buffer.from(part, 'latin1') : Buffer.from(part))));
}

const LINE_FEED = 0x0a;
const CARRIAGE_RETURN = 0x0d;

/**
 * What a file of each extension starts with. These are not real pictures: the tool reads
 * the first bytes only, and no test shows them to an AI.
 */
export const SAMPLES = Object.freeze({
  '.png': bytes([0x89], 'PNG', [CARRIAGE_RETURN, LINE_FEED, 0x1a, LINE_FEED], 'the rest of a picture'),
  '.jpg': bytes([0xff, 0xd8, 0xff, 0xe0], 'JFIF the rest of a picture'),
  '.jpeg': bytes([0xff, 0xd8, 0xff, 0xe1], 'Exif the rest of a picture'),
  '.gif': bytes('GIF89a the rest of a picture'),
  '.webp': bytes('RIFF', [0x24, 0, 0, 0], 'WEBPVP8 the rest of a picture'),
  '.svg': bytes('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80"><rect width="120" height="80"/></svg>', [LINE_FEED]),
  '.pdf': makePdf(1),
  '.3dm': bytes('3D Geometry File Format ', '        8', [LINE_FEED, 0x1a, 0x00]),
});

/**
 * Writes a file that starts like the format of its extension, making its folders, and
 * returns its path.
 *
 * @param {string} folder
 * @param {string} name a file name, or a path inside the folder
 * @param {Buffer | string} [content] what to write in place of the sample
 */
export function writeSample(folder, name, content) {
  const file = path.join(folder, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content ?? SAMPLES[path.extname(name).toLowerCase()]);
  return file;
}

/**
 * A small PDF with the given number of empty pages.
 *
 * @param {number} pages
 * @returns {Buffer}
 */
export function makePdf(pages) {
  const kids = Array.from({ length: pages }, (_, index) => `${index + 3} 0 R`).join(' ');
  const lines = [
    '%PDF-1.4',
    '1 0 obj',
    '<< /Type /Catalog /Pages 2 0 R >>',
    'endobj',
    '2 0 obj',
    `<< /Type /Pages /Kids [${kids}] /Count ${pages} >>`,
    'endobj',
  ];
  for (let index = 0; index < pages; index += 1) {
    lines.push(`${index + 3} 0 obj`, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>', 'endobj');
  }
  lines.push('trailer', '<< /Root 1 0 R >>', '%%EOF', '');
  return Buffer.from(lines.join(String.fromCharCode(LINE_FEED)), 'latin1');
}

/** Reads a JSON file. */
export function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
