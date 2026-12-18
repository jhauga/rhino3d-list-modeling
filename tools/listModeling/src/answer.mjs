// Takes the list out of what the AI answered. The answer is treated as text and nothing
// in it is ever run. (A resolve run is the one place where an answer is run: script.mjs
// takes its script out and judges it first.)

import path from 'node:path';

import { runError } from './errors.mjs';

/** The file an answer that holds no list is saved to, in the system temp folder. */
export const LAST_ANSWER_FILE = 'list-modeling-last-answer.txt';

const HEADER_LINE = /^[ \t]{0,3}#{1,6}[ \t]+\S/m;
const PROPERTY_LINE = /^[ \t]*[-*+][ \t]+[^:\n]+:[ \t]*\S/m;
const FENCE_LINE = /^[ \t]{0,3}(`{3,}|~{3,})(.*)$/;

/**
 * True when a text has the least a list must have: one header line and one bullet of the
 * form `key: value`.
 *
 * @param {string} text
 */
export function hasListShape(text) {
  return HEADER_LINE.test(text) && PROPERTY_LINE.test(text);
}

/**
 * Finds the list in an answer.
 *
 * - An answer that is one fenced block and nothing else: the fence is dropped.
 * - Fenced blocks among prose: the largest block that has the shape of a list is taken.
 * - No such block: everything from the first line that starts with `#`, `<!--` or `()->`.
 *
 * @param {string} answer
 * @returns {string | null} the list with plain line ends and one final newline, or null
 *   when the answer holds nothing with the shape of a list
 */
export function extractList(answer) {
  const text = plainLines(answer).trim();
  const blocks = fencedBlocks(text);

  let found = null;
  if (blocks.length === 1 && blocks[0].whole) {
    found = blocks[0].body;
  } else {
    const lists = blocks.filter((block) => hasListShape(block.body));
    lists.sort((a, b) => b.body.length - a.body.length);
    found = lists.length > 0 ? lists[0].body : fromFirstListLine(text);
  }

  if (found === null || !hasListShape(found)) return null;
  return `${found.replace(/^(?:[ \t]*\n)+/, '').replace(/\s+$/, '')}\n`;
}

/**
 * Takes the list out of an answer, or fails the run: the raw answer is then saved to a
 * file in the temp folder, so the person can read what came back.
 *
 * @param {string} answer
 * @param {{ fs: { writeFileSync: Function }, tmpdir: string }} machine
 * @returns {string}
 */
export function takeList(answer, { fs, tmpdir }) {
  const list = extractList(answer);
  if (list !== null) return list;

  const file = path.join(tmpdir, LAST_ANSWER_FILE);
  let where = `Its answer was saved to ${file}`;
  try {
    fs.writeFileSync(file, answer, 'utf8');
  } catch (error) {
    where = `Its answer could not be saved to ${file} (${error.message})`;
  }
  throw runError(`The AI answered, but what it wrote is not a list: it holds no header line and no "key: value" line.\n${where}`);
}

/**
 * The fenced blocks of a text, each with its content. A fence that is never closed runs
 * to the end.
 *
 * @param {string} text with plain line ends
 * @returns {Array<{ body: string, info: string, whole: boolean }>} `info` is what follows
 *   the opening fence, such as "python"; `whole` says the block is the entire text
 */
export function fencedBlocks(text) {
  const lines = text.split('\n');
  const blocks = [];
  let open = null;

  lines.forEach((line, index) => {
    const fence = FENCE_LINE.exec(line);
    if (open === null) {
      if (fence) open = { mark: fence[1], first: index, info: fence[2].trim() };
      return;
    }
    // A closing fence is made of the same character, is at least as long, and stands alone.
    const closes = fence && fence[1][0] === open.mark[0] && fence[1].length >= open.mark.length && fence[2].trim() === '';
    if (!closes) return;
    blocks.push({
      body: lines.slice(open.first + 1, index).join('\n'),
      info: open.info,
      whole: open.first === 0 && index === lines.length - 1,
    });
    open = null;
  });

  if (open !== null) {
    blocks.push({ body: lines.slice(open.first + 1).join('\n'), info: open.info, whole: open.first === 0 });
  }
  return blocks;
}

function fromFirstListLine(text) {
  const lines = text.split('\n');
  const first = lines.findIndex((line) => /^[ \t]*(#|<!--|\(\)->)/.test(line));
  return first === -1 ? null : lines.slice(first).join('\n');
}

/** A text without a byte order mark and with plain line ends. */
export function plainLines(text) {
  const start = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  return text.slice(start).replace(/\r\n?/g, '\n');
}
