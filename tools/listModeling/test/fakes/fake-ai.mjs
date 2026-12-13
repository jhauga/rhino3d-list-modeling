// Stands in for any AI command line tool in the tests. It makes no call to anything.
//
// It acts only when _LIST_MODELING_FAKE_ANSWER is set. Started with nothing, which is
// what a bare `node --test` does with every file under a test folder, it ends at once.
//
//   _LIST_MODELING_FAKE_ANSWER   which answer to give: list, fenced, list-with-error,
//                                  list-with-more-errors, list-with-warning, prose, empty,
//                                  exit, sleep, is-error, denied, not-json.
//                                  A name that starts with "@" is the path of a file whose
//                                  text is the answer, for a list a test writes itself.
//                                  Several names with commas between them are given call
//                                  after call; the last one is repeated.
//   _LIST_MODELING_FAKE_RECORD   a JSON file that gets one entry for each call: the
//                                  arguments, the working folder, the files in it,
//                                  standard input and the process id.
//
// The answer takes the form of the tool the arguments belong to: one JSON object for
// `--output-format json` (Claude Code), a file for `exec ... -o <file>` (Codex), plain
// text otherwise.

import fs from 'node:fs';

import {
  FAILURE_EXIT_CODE,
  FAILURE_LINES,
  FENCED_ANSWER,
  GOOD_LIST,
  IS_ERROR_TEXT,
  LIST_WITH_ERROR,
  LIST_WITH_MORE_ERRORS,
  LIST_WITH_WARNING,
  PROSE_ANSWER,
} from './answers.mjs';

const TEXTS = {
  list: GOOD_LIST,
  fenced: FENCED_ANSWER,
  'list-with-error': LIST_WITH_ERROR,
  'list-with-more-errors': LIST_WITH_MORE_ERRORS,
  'list-with-warning': LIST_WITH_WARNING,
  prose: PROSE_ANSWER,
  empty: '',
};

if (process.env._LIST_MODELING_FAKE_ANSWER !== undefined) {
  process.exitCode = await main(process.env._LIST_MODELING_FAKE_ANSWER, process.argv.slice(2));
}

async function main(wanted, args) {
  const stdin = await readAll(process.stdin);
  const calls = record({ args, cwd: process.cwd(), files: fs.readdirSync(process.cwd()).sort(), stdin, pid: process.pid });

  const names = wanted.split(',').map((name) => name.trim());
  const name = names[Math.min(Math.max(calls - 1, 0), names.length - 1)];

  const asClaude = args.includes('--output-format') && args[args.indexOf('--output-format') + 1] === 'json';
  const say = (text) => deliver(text, args, asClaude);

  switch (name) {
    case 'exit':
      process.stderr.write(`${FAILURE_LINES.join('\n')}\n`);
      return FAILURE_EXIT_CODE;
    case 'sleep':
      await new Promise((resolve) => setTimeout(resolve, 60000));
      say(GOOD_LIST);
      return 0;
    case 'is-error':
      process.stdout.write(`${JSON.stringify({ type: 'result', subtype: 'success', is_error: true, result: IS_ERROR_TEXT, permission_denials: [] })}\n`);
      return 1;
    case 'denied':
      process.stdout.write(
        `${JSON.stringify({
          type: 'result',
          subtype: 'success',
          is_error: false,
          result: GOOD_LIST,
          permission_denials: [{ tool_name: 'Read', tool_use_id: 'fake', tool_input: { file_path: '/somewhere/else/notes.txt' } }],
        })}\n`,
      );
      return 0;
    case 'not-json':
      process.stdout.write('Welcome! Please sign in first.\n');
      return 0;
    default:
      if (name.startsWith('@')) {
        say(fs.readFileSync(name.slice(1), 'utf8'));
        return 0;
      }
      if (!(name in TEXTS)) {
        process.stderr.write(`fake-ai: there is no answer named "${name}"\n`);
        return 64;
      }
      say(TEXTS[name]);
      return 0;
  }
}

// Gives an answer in the form the arguments ask for.
function deliver(text, args, asClaude) {
  if (asClaude) {
    process.stdout.write(
      `${JSON.stringify({
        type: 'result',
        subtype: 'success',
        is_error: false,
        result: text,
        permission_denials: [],
        total_cost_usd: 0.0123,
        num_turns: 2,
        duration_ms: 1234,
        modelUsage: { 'fake-model-1-0': {} },
      })}\n`,
    );
    return;
  }
  const lastMessage = args[0] === 'exec' ? args.indexOf('-o') : -1;
  if (lastMessage !== -1) fs.writeFileSync(args[lastMessage + 1], text);
  process.stdout.write(text);
}

// Adds this call to the record file and returns how many calls it now holds.
function record(call) {
  const file = process.env._LIST_MODELING_FAKE_RECORD;
  if (!file) return 1;
  let calls = [];
  try {
    calls = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    // The first call.
  }
  calls.push(call);
  fs.writeFileSync(file, JSON.stringify(calls, null, 1));
  return calls.length;
}

function readAll(stream) {
  return new Promise((resolve) => {
    const chunks = [];
    stream.on('data', (chunk) => chunks.push(chunk));
    stream.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    stream.on('error', () => resolve(Buffer.concat(chunks).toString('utf8')));
  });
}
