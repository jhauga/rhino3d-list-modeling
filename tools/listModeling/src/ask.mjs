// Questions for the person at the terminal. A question is written to standard error, so
// standard output keeps holding the result of the call and nothing else, and the answer is
// one line of standard input.

import readline from 'node:readline';

/** The line under a question that takes one of three answers. */
export const CHOICE_LINE = 'Input: Y = Yes ; N = No (Cancel) ; I = Input file name here, excluding extension';

/** The two lines that ask for a name. */
export const NAME_LINES = Object.freeze(['Input the file name', 'IMPORTANT - exclude the "3dm" extension']);

/** How often one question is asked again after an answer that cannot be read. */
export const ATTEMPTS = 3;

/**
 * Whether a person is at the terminal: standard input and standard error are both one.
 *
 * @param {{ isTTY?: boolean }} [input]
 * @param {{ isTTY?: boolean }} [output]
 */
export function personAtTerminal(input = process.stdin, output = process.stderr) {
  return input.isTTY === true && output.isTTY === true;
}

/**
 * Reads answers from standard input, one line for each call of `ask`. `ask` gives null
 * when the input has ended. `close` lets go of standard input, so the command can end.
 *
 * Lines that arrive before they are asked for (a pipe delivers them all at once) wait in
 * a queue, so none is lost.
 *
 * @param {NodeJS.ReadableStream} [input]
 * @returns {{ ask: () => Promise<string | null>, close: () => void }}
 */
export function lineReader(input = process.stdin) {
  let lines = null;
  const queue = [];
  const waiting = [];
  let ended = false;

  const start = () => {
    if (lines !== null) return;
    lines = readline.createInterface({ input, terminal: false });
    lines.on('line', (line) => {
      const next = waiting.shift();
      if (next) next(line);
      else queue.push(line);
    });
    lines.on('close', () => {
      ended = true;
      for (const next of waiting.splice(0)) next(null);
    });
  };

  return {
    ask() {
      start();
      if (queue.length > 0) return Promise.resolve(queue.shift());
      if (ended) return Promise.resolve(null);
      return new Promise((resolve) => waiting.push(resolve));
    },
    close() {
      if (lines !== null) lines.close();
    },
  };
}

/**
 * Reads one answer to a question with three choices, without regard to case.
 *
 * @param {string | null} answer
 * @returns {'yes' | 'no' | 'input' | null} null when the answer is none of them
 */
export function readChoice(answer) {
  switch ((answer ?? '').trim().toLowerCase()) {
    case 'y':
    case 'yes':
      return 'yes';
    case 'n':
    case 'no':
      return 'no';
    case 'i':
    case 'input':
      return 'input';
    default:
      return null;
  }
}

/**
 * Asks a question that takes Y, N or I, and asks again after an answer that is none of
 * them. After three such answers, or when the input ends, the answer is "no".
 *
 * @param {string} question the line that asks; the line with the three choices follows it
 * @param {{ say: (line: string) => void, ask: () => Promise<string | null> }} terminal
 * @returns {Promise<'yes' | 'no' | 'input'>}
 */
export async function askChoice(question, { say, ask }) {
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    say(question);
    say(CHOICE_LINE);
    const answer = await ask();
    if (answer === null) {
      say('The input ended before an answer came.');
      return 'no';
    }
    const choice = readChoice(answer);
    if (choice !== null) return choice;
    say(`"${answer.trim()}" is not one of Y, N and I.`);
  }
  say(`No answer could be read after ${ATTEMPTS} tries.`);
  return 'no';
}

/**
 * Asks for the name of the model, and asks again when the name cannot be used. After
 * three names that cannot be used, or when the input ends, the answer is null.
 *
 * @param {(typed: string) => Promise<{ ok: true, value: string } | { ok: false, problem: string }>} judge
 *   says whether a typed name can be used, and what it stands for
 * @param {{ say: (line: string) => void, ask: () => Promise<string | null> }} terminal
 * @returns {Promise<string | null>} the value `judge` gave for the name that was taken
 */
export async function askName(judge, { say, ask }) {
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    for (const line of NAME_LINES) say(line);
    const answer = await ask();
    if (answer === null) {
      say('The input ended before a name came.');
      return null;
    }
    const judged = await judge(answer.trim());
    if (judged.ok) return judged.value;
    say(`That name cannot be used: ${judged.problem}.`);
  }
  say(`No name could be used after ${ATTEMPTS} tries.`);
  return null;
}
