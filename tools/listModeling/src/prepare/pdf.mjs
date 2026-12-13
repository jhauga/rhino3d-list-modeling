// Documents: a PDF goes to the AI as it is where the AI tool reads PDF. Where it does not,
// each page becomes a picture when a converter is at hand.

import path from 'node:path';
import zlib from 'node:zlib';

/** The programs that can turn PDF pages into PNG files, in the order they are looked for. */
export const PDF_CONVERTERS = Object.freeze(['pdftoppm', 'magick']);

const DENSITY = '110';

/**
 * Counts the pages of a PDF without a PDF library, as far as the file shows them.
 *
 * Page objects are counted where they are written in the open, and inside the compressed
 * object streams of newer files. A file that hides them some other way (an encrypted
 * one) gives null: the count is not known.
 *
 * @param {Buffer} bytes the whole file
 * @returns {number | null}
 */
export function countPdfPages(bytes) {
  const text = bytes.toString('latin1');
  let pages = countPageObjects(text);

  // Newer files keep most objects in compressed object streams.
  const streamStart = /\/Type\s*\/ObjStm[\s\S]{0,400}?stream\r?\n/g;
  for (let match = streamStart.exec(text); match !== null; match = streamStart.exec(text)) {
    const start = match.index + match[0].length;
    const end = text.indexOf('endstream', start);
    if (end === -1) break;
    try {
      pages += countPageObjects(zlib.inflateSync(bytes.subarray(start, end)).toString('latin1'));
    } catch {
      // Not a deflate stream, or one cut short: its objects stay uncounted.
    }
  }
  if (pages > 0) return pages;

  // A file made for fast web view says its page count at the start.
  const linearized = /\/Linearized\b[\s\S]{0,200}?\/N\s+(\d+)/.exec(text);
  return linearized ? Number(linearized[1]) : null;
}

/**
 * Renders the pages of a PDF to PNG files with the first converter that is on PATH.
 *
 * One page more than `maxPages` is asked for, so the caller can tell a document that is
 * too long from one that just fits. The converter is started inside `folder` and is
 * given plain file names only.
 *
 * @param {object} job
 * @param {string} job.folder the folder that holds the source and gets the pictures
 * @param {string} job.source the PDF's file name inside the folder
 * @param {string} job.prefix pictures are named `<prefix>-<page>.png`, pages from 1
 * @param {number} job.maxPages
 * @param {{ readdirSync: Function, renameSync: Function }} job.fs
 * @param {(name: string) => string | null} job.findProgram
 * @param {(program: string, args: string[], options: { cwd: string }) => { ok: boolean, message: string }} job.runProgram
 * @returns {{ ok: true, converter: string, files: string[] } | { ok: false, converter: string | null, message: string }}
 */
export function renderPdfPages({ folder, source, prefix, maxPages, fs, findProgram, runProgram }) {
  const failures = [];
  for (const converter of PDF_CONVERTERS) {
    const program = findProgram(converter);
    if (!program) continue;

    const args =
      converter === 'pdftoppm'
        ? ['-png', '-r', DENSITY, '-f', '1', '-l', String(maxPages + 1), source, prefix]
        : ['-density', DENSITY, `pdf:${source}[0-${maxPages}]`, '-background', 'white', '-alpha', 'remove', '-alpha', 'off', `png:${prefix}-%d.png`];
    const result = runProgram(program, args, { cwd: folder });
    const files = result.ok ? collectPages(folder, prefix, converter === 'magick' ? 1 : 0, fs) : [];
    if (files.length > 0) return { ok: true, converter, files };
    failures.push(`${converter}: ${result.ok ? 'it made no picture' : plainReason(converter, result.message)}`);
  }
  if (failures.length === 0) return { ok: false, converter: null, message: 'no converter was found' };
  return { ok: false, converter: failures[0].split(':')[0], message: failures.join('; ') };
}

// ImageMagick reads a PDF through Ghostscript, and says so in a long line when it is missing.
function plainReason(converter, message) {
  if (converter === 'magick' && /gswin|ghostscript|PDFDelegateFailed/i.test(message)) {
    return 'it needs Ghostscript to read a PDF, and Ghostscript was not found';
  }
  return message;
}

function countPageObjects(text) {
  // "/Type /Page" but not "/Type /Pages", which is the node above the pages.
  return (text.match(/\/Type\s*\/Page(?![A-Za-z])/g) ?? []).length;
}

// The converters number their pictures each in their own way: from 0 or from 1, with or
// without leading zeros. Every picture gets the name `<prefix>-<page>.png`, pages from 1.
function collectPages(folder, prefix, shift, fs) {
  const pattern = new RegExp(`^${escapeForPattern(prefix)}-(\\d+)\\.png$`);
  const found = [];
  for (const name of fs.readdirSync(folder)) {
    const match = pattern.exec(name);
    if (match) found.push({ name, page: Number(match[1]) + shift });
  }
  found.sort((a, b) => a.page - b.page);

  // Two passes, so no picture is ever renamed onto one that still waits for its new name.
  const joinName = (name) => path.join(folder, name);
  for (const entry of found) {
    fs.renameSync(joinName(entry.name), joinName(`${entry.name}.page`));
  }
  return found.map((entry) => {
    const name = `${prefix}-${entry.page}.png`;
    fs.renameSync(joinName(`${entry.name}.page`), joinName(name));
    return name;
  });
}

function escapeForPattern(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
