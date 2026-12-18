// The script of a resolve run: taking it out of what the AI answered, and judging it
// before it is run.
//
// A resolve run is the one place where the command runs what an AI wrote: a Python script
// that changes Rhino models. The guard here turns down a script that reaches for files,
// programs, the network or the saving of models. It is a guard against mistakes, not a
// sandbox: a script that passes still runs with the rights of the person who runs the
// command, and every script is kept in the record of the run.

import { fencedBlocks, plainLines } from './answer.mjs';

// What a fenced block is marked with when it holds Python.
const PYTHON_MARKS = new Set(['python', 'py', 'python3']);

// The start of the function every script has to define.
const DEFINES_RESOLVE = /^[ \t]*def[ \t]+resolve[ \t]*\(/m;

/** What an answer without a script is told as, in the record and in the next prompt. */
export const NO_SCRIPT = 'The answer holds no Python code block that defines resolve(context).';

/**
 * Finds the script in an answer.
 *
 * - The largest fenced block marked python, py or python3 that defines resolve.
 * - Failing that, the largest fenced block without a mark that defines resolve.
 * - An answer with no fence at all that defines resolve is taken whole.
 *
 * @param {string} answer
 * @returns {{ script: string } | { problem: string }} the script with plain line ends and
 *   one final newline
 */
export function takeScript(answer) {
  const text = plainLines(answer).trim();
  const blocks = fencedBlocks(text).filter((block) => DEFINES_RESOLVE.test(block.body));
  const largest = (found) => [...found].sort((first, second) => second.body.length - first.body.length)[0];

  // The word right after the fence says what a block holds: "python", or "python title=...".
  const mark = (block) => block.info.split(/\s+/)[0].toLowerCase();
  let found = largest(blocks.filter((block) => PYTHON_MARKS.has(mark(block))));
  found ??= largest(blocks.filter((block) => block.info === ''));

  let script = found?.body;
  if (script === undefined && fencedBlocks(text).length === 0 && DEFINES_RESOLVE.test(text)) script = text;
  if (script === undefined) return { problem: NO_SCRIPT };
  return { script: `${script.replace(/^(?:[ \t]*\n)+/, '').replace(/\s+$/, '')}\n` };
}

// What a script may not hold, each with the word it is told by. A module is turned down
// where it is imported or used, not where its name stands in a sentence: "socket" is also
// a word for part of a screw.
const MODULES = ['subprocess', 'socket', 'shutil', 'ctypes', 'urllib', 'http', 'requests', 'importlib'];
const NET_NAMESPACES = ['IO', 'Net', 'Diagnostics', 'Reflection'];

const RULES = [
  { word: 'import os', pattern: /^[ \t]*import[ \t]+(?:[\w.]+[ \t]*(?:as[ \t]+\w+[ \t]*)?,[ \t]*)*os\b/m },
  { word: 'from os', pattern: /^[ \t]*from[ \t]+os\b/m },
  ...MODULES.map((name) => ({
    word: name,
    pattern: new RegExp(`^[ \\t]*(?:import|from)[ \\t]+(?:[\\w.]+[ \\t]*(?:as[ \\t]+\\w+[ \\t]*)?,[ \\t]*)*${name}\\b|(?<![\\w.])${name}\\.[A-Za-z_]`, 'm'),
  })),
  { word: '__import__', pattern: /__import__/ },
  { word: 'open(', pattern: /(?<![\w.])open[ \t]*\(/ },
  { word: 'exec(', pattern: /(?<![\w.])exec[ \t]*\(/ },
  { word: 'eval(', pattern: /(?<![\w.])eval[ \t]*\(/ },
  ...NET_NAMESPACES.map((name) => ({
    word: `System.${name}`,
    pattern: new RegExp(`\\bSystem[ \\t]*\\.[ \\t]*${name}\\b|^[ \\t]*from[ \\t]+System[ \\t]+import[ \\t]+[^\\n]*\\b${name}\\b`, 'm'),
  })),
  { word: 'RhinoApp.Exit', pattern: /\bRhinoApp[ \t]*\.[ \t]*Exit\b/ },
  { word: 'RhinoApp.RunScript', pattern: /\bRhinoApp[ \t]*\.[ \t]*RunScript\b/ },
  { word: 'RhinoDoc.Open', pattern: /\bRhinoDoc[ \t]*\.[ \t]*Open/ },
  { word: 'Write3dmFile', pattern: /\bWrite3dmFile\b/ },
  { word: 'SaveAs', pattern: /SaveAs/ },
];

/** The words the guard knows, as they are told. */
export const GUARD_WORDS = Object.freeze(RULES.map((rule) => rule.word));

/**
 * Judges a script before it is run. What stands in a comment is not judged; what stands
 * in a text is, because a text can be a command for Rhino.
 *
 * @param {string} script
 * @returns {{ ok: true } | { ok: false, word: string, line: number }} the first word that
 *   may not be used, and the line it stands on
 */
export function guardScript(script) {
  const code = withoutComments(plainLines(script));
  let first = null;
  for (const rule of RULES) {
    const match = rule.pattern.exec(code);
    if (match && (first === null || match.index < first.index)) first = { index: match.index, word: rule.word };
  }
  if (first === null) return { ok: true };
  // A pattern for a whole line may begin with the white space before the word.
  const before = code.slice(0, first.index + (/^\s*/.exec(code.slice(first.index))?.[0].length ?? 0));
  return { ok: false, word: first.word, line: before.split('\n').length };
}

/**
 * The sentence that says why a script was not run.
 *
 * @param {{ word: string, line: number }} refused
 */
export function refusedText({ word, line }) {
  return `The script was not run: it holds "${word}" on line ${line}, which a resolve script may not use.`;
}

/**
 * A script with a number before each line, for the prompt of a repair round. The numbers
 * are the ones a traceback of the script names.
 *
 * @param {string} script
 * @returns {string}
 */
export function numberedScript(script) {
  const lines = plainLines(script).replace(/\s+$/, '').split('\n');
  const width = String(lines.length).length;
  return lines.map((line, index) => `${String(index + 1).padStart(width)} | ${line}`.trimEnd()).join('\n');
}

// A script with its comments taken out, line by line. A # inside a text on one line is
// kept. Each line keeps its place, so a line number stays what it was.
function withoutComments(text) {
  return text
    .split('\n')
    .map((line) => {
      let quote = null;
      for (let index = 0; index < line.length; index += 1) {
        const letter = line[index];
        if (quote !== null) {
          if (letter === '\\') index += 1;
          else if (letter === quote) quote = null;
        } else if (letter === '"' || letter === "'") {
          quote = letter;
        } else if (letter === '#') {
          return line.slice(0, index);
        }
      }
      return line;
    })
    .join('\n');
}
