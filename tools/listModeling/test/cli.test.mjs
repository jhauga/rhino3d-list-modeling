import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { checkValues, helpText, parseCommandLine, toolVersion } from '../src/cli.mjs';
import { EXIT, ToolError } from '../src/errors.mjs';
import { NO_TIME_LIMIT } from '../src/resolve.mjs';
import { TOOL_DIR } from './helpers.mjs';

// A wrong call: thrown while the arguments are read (an unknown option, an option without
// its value), or by the check of the values, which every job but --new runs first.
function usageFailure(argv, pattern) {
  assert.throws(
    () => checkValues(parseCommandLine(argv)),
    (error) => {
      assert.ok(error instanceof ToolError, `expected a ToolError, got ${error}`);
      assert.equal(error.exitCode, EXIT.usage);
      assert.match(error.message, pattern);
      return true;
    },
  );
}

test('nothing given: every value is unset and the switches are at their defaults', () => {
  assert.deepEqual(parseCommandLine([]), {
    help: false,
    version: false,
    dryRun: false,
    check: true,
    images: [],
    listFile: undefined,
    prompt: undefined,
    config: undefined,
    aiTool: undefined,
    model: undefined,
    effort: undefined,
    timeoutSeconds: undefined,
    repairRounds: undefined,
    run: undefined,
    close: false,
    newFolders: [],
    problems: [],
  });
});

test('every option in its long form', () => {
  const flags = parseCommandLine([
    '--image', 'bracket-top.png',
    '--list-file', 'lists/bracket.md',
    '--prompt', 'A steel bracket.',
    '--config', 'jobs/bracket',
    '--ai-tool', 'claude',
    '--model', 'opus5.5',
    '--effort', 'extra',
    '--timeout', '120',
    '--no-check',
    '--repair-rounds', '2',
    '--dry-run',
    '--help',
    '--version',
  ]);
  assert.deepEqual(flags, {
    help: true,
    version: true,
    dryRun: true,
    check: false,
    images: ['bracket-top.png'],
    listFile: 'lists/bracket.md',
    prompt: 'A steel bracket.',
    config: 'jobs/bracket',
    aiTool: 'claude',
    model: 'opus5.5',
    effort: 'extra',
    timeoutSeconds: 120,
    repairRounds: 2,
    run: undefined,
    close: false,
    newFolders: [],
    problems: [],
  });
});

test('a value an option cannot take is kept for the job to decide, in the order the checks always had', () => {
  const flags = parseCommandLine(['-i', ' ', '-l', 'plate.md', '-o', 'knob.md', '-c', '', '--timeout', 'soon', '--repair-rounds', '1.5']);
  assert.deepEqual(flags.problems, [
    { option: 'image', message: 'An image path is empty.' },
    { option: 'list-file', message: '--list-file and --output mean the same. Give one of them.' },
    { option: 'config', message: 'The --config folder is empty.' },
    { option: 'timeout', message: '--timeout takes a number of seconds above 0, or none, not "soon".' },
    { option: 'repair-rounds', message: '--repair-rounds takes a whole number, 0 or more, not "1.5".' },
  ]);
  assert.equal(flags.timeoutSeconds, undefined);
  assert.equal(flags.repairRounds, undefined);

  // Every job but --new stops at the first of them.
  assert.throws(() => checkValues(flags), (error) => error instanceof ToolError && error.exitCode === EXIT.usage && error.message === 'An image path is empty.');
  assert.doesNotThrow(() => checkValues(parseCommandLine(['plate.png', '--timeout', '60'])));
});

test('--process takes fdm, resin or none in any case, and is there only when it is given', () => {
  for (const [written, read] of [['fdm', 'fdm'], ['FDM', 'fdm'], [' Resin ', 'resin'], ['none', 'none'], ['NONE', 'none']]) {
    const flags = parseCommandLine(['plate.png', '--process', written]);
    assert.equal(flags.process, read, written);
    assert.deepEqual(flags.problems, [], written);
  }
  assert.equal(parseCommandLine(['plate.png', '--process=resin']).process, 'resin');
  assert.equal('process' in parseCommandLine(['plate.png']), false);
});

test('a --process that is not fdm, resin or none is a wrong call that names the three', () => {
  for (const word of ['sla', 'fff', 'FDM printing', 'printed', '']) {
    const flags = parseCommandLine(['plate.png', '--process', word]);
    assert.equal('process' in flags, false, word);
    assert.deepEqual(flags.problems, [{ option: 'process', message: `--process takes fdm, resin or none, not "${word}".` }], word);
    usageFailure(['plate.png', '--process', word], /^--process takes fdm, resin or none, not ".*"\.$/);
  }
  usageFailure(['plate.png', '--process'], /--process/);
});

test('the help names --process and the three it takes', () => {
  const text = helpText('1.2.3');
  assert.match(text, /^ {6}--process <how> {6}how the parts are made: fdm, resin or none;/m);
});

test('--new and -n take the folder name, and a second one is kept so that it can be told', () => {
  assert.deepEqual(parseCommandLine(['--new', ' steel bracket ']).newFolders, ['steel bracket']);
  assert.deepEqual(parseCommandLine(['-n', 'bracket', '-i', 'top.png']).newFolders, ['bracket']);
  assert.deepEqual(parseCommandLine(['-n', 'a', '--new=b']).newFolders, ['a', 'b']);
  assert.deepEqual(parseCommandLine(['--new=']).newFolders, ['']);
  assert.deepEqual(parseCommandLine(['plate.png']).newFolders, []);
});

test('--new without its value is a wrong call with the usage line', () => {
  usageFailure(['--new'], /^--new needs a folder name\.\nUsage: listModeling --new <folder-name> \[options\]$/);
  usageFailure(['-n'], /^--new needs a folder name\.\nUsage: /);
  usageFailure(['-n', '-i', 'top.png'], /^--new needs a folder name, and the next word is another option\.\nUsage: listModeling --new <folder-name> \[options\]$/);
  usageFailure(['--new', '--dry-run'], /^--new needs a folder name, and the next word is another option\.\n/);
});

test('every option that has one in its short form', () => {
  const flags = parseCommandLine([
    '-i', 'bracket-top.png',
    '-l', 'lists/bracket.md',
    '-p', 'A steel bracket.',
    '-c', 'jobs/bracket',
    '-a', 'copilot',
    '-m', 'sonnet',
    '-e', 'low',
    '-h',
    '-v',
  ]);
  assert.deepEqual(flags.images, ['bracket-top.png']);
  assert.equal(flags.listFile, 'lists/bracket.md');
  assert.equal(flags.prompt, 'A steel bracket.');
  assert.equal(flags.config, 'jobs/bracket');
  assert.equal(flags.aiTool, 'copilot');
  assert.equal(flags.model, 'sonnet');
  assert.equal(flags.effort, 'low');
  assert.equal(flags.help, true);
  assert.equal(flags.version, true);
});

test('a value may follow its option after an equals sign', () => {
  const flags = parseCommandLine(['--image=plate.svg', '--model=sonnet', '--timeout=30']);
  assert.deepEqual(flags.images, ['plate.svg']);
  assert.equal(flags.model, 'sonnet');
  assert.equal(flags.timeoutSeconds, 30);
});

test('-o and --output mean the same as --list-file', () => {
  assert.equal(parseCommandLine(['-o', 'plate.md']).listFile, 'plate.md');
  assert.equal(parseCommandLine(['--output', 'plate.md']).listFile, 'plate.md');
  assert.equal(parseCommandLine(['-l', 'plate.md', '-o', 'plate.md']).listFile, 'plate.md');
  usageFailure(['-l', 'plate.md', '-o', 'knob.md'], /--list-file and --output mean the same/);
});

test('values keep their spaces and their quotes', () => {
  const flags = parseCommandLine([
    'my sketches/bracket top.png',
    '-i', "it's a plate.png",
    '-p', 'A \'quoted\' -- prompt with a "L-shaped" slot',
    '-l', 'my lists/bracket list.md',
  ]);
  assert.deepEqual(flags.images, ['my sketches/bracket top.png', "it's a plate.png"]);
  assert.equal(flags.prompt, 'A \'quoted\' -- prompt with a "L-shaped" slot');
  assert.equal(flags.listFile, 'my lists/bracket list.md');
});

test('several images: paths without a flag come first, then the --image ones in order', () => {
  const flags = parseCommandLine(['-i', 'c.png', 'a.png', '--image', 'd.pdf', 'b.svg', '-i', 'e.3dm']);
  assert.deepEqual(flags.images, ['a.png', 'b.svg', 'c.png', 'd.pdf', 'e.3dm']);
});

test('values are trimmed; the AI tool, the model and the effort are lower cased', () => {
  const flags = parseCommandLine([
    '-i', '  Plate.PNG  ',
    '-a', ' Claude ',
    '-m', ' Opus5.5 ',
    '-e', ' EXTRA ',
    '-p', '  Keep My Case.  ',
    '-l', '  Lists/Plate.md ',
    '-c', '  Jobs/Plate ',
  ]);
  assert.deepEqual(flags.images, ['Plate.PNG']);
  assert.equal(flags.aiTool, 'claude');
  assert.equal(flags.model, 'opus5.5');
  assert.equal(flags.effort, 'extra');
  assert.equal(flags.prompt, 'Keep My Case.');
  assert.equal(flags.listFile, 'Lists/Plate.md');
  assert.equal(flags.config, 'Jobs/Plate');
});

test('an empty value is kept apart from a value that was not given', () => {
  const flags = parseCommandLine(['-m', '', '-a', '', '-e', '', '-l', '', '-p', '']);
  assert.equal(flags.model, '');
  assert.equal(flags.aiTool, '');
  assert.equal(flags.effort, '');
  assert.equal(flags.listFile, '');
  assert.equal(flags.prompt, '');
});

test('the long form with nothing after the equals sign is an empty value', () => {
  // Windows PowerShell drops an empty argument, so `-m ""` arrives there as `-m` alone.
  // This form is one argument and reaches the tool from every shell.
  const flags = parseCommandLine(['--model=', '--ai-tool=', '--effort=']);
  assert.equal(flags.model, '');
  assert.equal(flags.aiTool, '');
  assert.equal(flags.effort, '');
});

test('an unknown option is a wrong call', () => {
  usageFailure(['--bogus'], /^Unknown option '--bogus'\.\nRun listModeling --help/);
  usageFailure(['-z'], /Unknown option '-z'/);
  usageFailure(['plate.png', '--yolo'], /Unknown option '--yolo'/);
});

test('an option without its value is a wrong call', () => {
  usageFailure(['--model'], /argument missing\.\n/);
  usageFailure(['-i'], /argument missing/);
});

test('a value that starts with a dash needs the equals form, and the message says so', () => {
  usageFailure(['-p', '-5 degrees'], /--prompt=/);
  assert.equal(parseCommandLine(['--prompt=-5 degrees']).prompt, '-5 degrees');
});

test('--timeout takes a number of seconds above zero, or none for no limit', () => {
  assert.equal(parseCommandLine(['--timeout', '900']).timeoutSeconds, 900);
  assert.equal(parseCommandLine(['--timeout', ' 1.5 ']).timeoutSeconds, 1.5);
  for (const none of ['none', 'NONE', ' None ', '--timeout=none']) {
    const argv = none.startsWith('--') ? [none] : ['--timeout', none];
    assert.equal(parseCommandLine(argv).timeoutSeconds, NO_TIME_LIMIT, none);
  }
  for (const bad of ['0', 'soon', '', '--timeout=-5', 'Infinity', 'no', 'nothing']) {
    const argv = bad.startsWith('--') ? [bad] : ['--timeout', bad];
    usageFailure(argv, /--timeout takes a number of seconds above 0, or none, not /);
  }
});

test('--repair-rounds takes a whole number, zero included', () => {
  assert.equal(parseCommandLine(['--repair-rounds', '0']).repairRounds, 0);
  assert.equal(parseCommandLine(['--repair-rounds', '3']).repairRounds, 3);
  for (const bad of ['1.5', 'two', '', '--repair-rounds=-1']) {
    const argv = bad.startsWith('--') ? [bad] : ['--repair-rounds', bad];
    usageFailure(argv, /--repair-rounds takes a whole number/);
  }
});

test('an empty image path or config folder is a wrong call', () => {
  usageFailure(['-i', ''], /An image path is empty/);
  usageFailure(['   '], /An image path is empty/);
  usageFailure(['-c', ' '], /--config folder is empty/);
});

test('--assembly-report and --resolve name a folder or stand alone, and are there only when they are given', () => {
  for (const [option, key] of [['--assembly-report', 'assemblyReport'], ['--resolve', 'resolve']]) {
    assert.equal(key in parseCommandLine(['plate.png']), false, option);

    // Named: the next word, or what follows the equals sign.
    assert.equal(parseCommandLine([option, 'shelf'])[key], 'shelf', option);
    assert.equal(parseCommandLine([option, ' desk display '])[key], 'desk display', option);
    assert.equal(parseCommandLine([option, '.'])[key], '.', option);
    assert.equal(parseCommandLine([`${option}=jobs/shelf`])[key], 'jobs/shelf', option);
    assert.equal(parseCommandLine(['-a', 'claude', option, 'shelf', '--dry-run'])[key], 'shelf', option);

    // Alone: the last word, or one before a word that starts with a dash.
    assert.equal(parseCommandLine([option])[key], '', option);
    assert.equal(parseCommandLine([`${option}=`])[key], '', option);
    assert.equal(parseCommandLine(['-m', 'sonnet', option])[key], '', option);
    const before = parseCommandLine([option, '--dry-run', '-a', 'claude']);
    assert.deepEqual([before[key], before.dryRun, before.aiTool], ['', true, 'claude'], option);

    // A word after a named folder is an image, as after any option with its value.
    assert.deepEqual(parseCommandLine([option, 'shelf', 'plate.png']).images, ['plate.png'], option);
    assert.deepEqual(parseCommandLine([option]).problems, [], option);
  }

  // What follows a lone "--" is left as it is: it is an image there, not an option.
  assert.deepEqual(parseCommandLine(['--', '--resolve']).images, ['--resolve']);
  assert.equal('resolve' in parseCommandLine(['--', '--resolve']), false);

  const both = parseCommandLine(['--assembly-report', '--resolve', 'shelf', '--assemble']);
  assert.deepEqual([both.assemblyReport, both.resolve, both.assemble], ['', 'shelf', '']);
});

test('the help names five jobs, the two usage lines of a report, and what a resolve run does by default', () => {
  const text = helpText('1.2.3');
  assert.match(text, /^The command line of List Modeling\. It does five jobs:$/m);
  assert.match(text, /^ {2}a report of changes {5}--assembly-report writes an assembly-report\.md to fill in:$/m);
  assert.match(text, /^ {2}an assembly resolved {4}--resolve carries the entries of a report out: the AI tool$/m);
  assert.match(text, /^ {7}listModeling --assemble <folder>\n {7}listModeling --assembly-report \[folder\]\n {7}listModeling --resolve \[folder\]\n/m);
  assert.match(text, /^ {6}--assembly-report \[folder\]\n {27}write a prefilled assembly-report\.md into the folder, or into$/m);
  assert.match(text, /^ {6}--resolve \[folder\] {3}carry out the entries of the folder's assembly-report\.md in a$/m);
  assert.match(text, /with --resolve the default is none, for the AI and for Rhino/);
  assert.match(text, /with --resolve, how often lists that failed their checks do \(default 3\)/);
  assert.match(text, /\n {26}writes the lists of the parts each one changes, and Rhino\n {26}checks them; no part is changed\n/);
  assert.doesNotMatch(text, /script/i);
  assert.match(text, /^ {2}listModeling --assembly-report shelf {13}writes shelf\/assembly-report\.md to fill in$/m);
  assert.match(text, /^ {2}listModeling --resolve shelf --dry-run {11}shows what resolving shelf's report would do$/m);
  // No line of the help is wider than a terminal of 100 columns.
  for (const line of text.split('\n')) assert.ok(line.length <= 100, `this line of the help is ${line.length} wide: ${line}`);
});

test('the version is the one in package.json', () => {
  const pack = JSON.parse(fs.readFileSync(path.join(TOOL_DIR, 'package.json'), 'utf8'));
  assert.equal(toolVersion(), pack.version);
  assert.match(toolVersion(), /^\d+\.\d+\.\d+/);
});

test('the help names every option and is plain ASCII', () => {
  const text = helpText('1.2.3');
  assert.match(text, /^listModeling 1\.2\.3\n/);
  for (const option of [
    '-i, --image', '-l, --list-file', '-o, --output', '-p, --prompt', '-c, --config',
    '-a, --ai-tool', '-m, --model', '-e, --effort', '--timeout', '--no-check',
    '--repair-rounds', '--dry-run', '-n, --new', '-r, --run', '--close', '-h, --help', '-v, --version',
    '--assembly-report [folder]', '--resolve [folder]',
  ]) {
    assert.ok(text.includes(option), `the help does not name ${option}`);
  }
  assert.match(text, /default 900/);
  assert.match(text, /default 1\)/);
  assert.match(text, /Exit codes: 0 /);
  assert.doesNotMatch(text, /[^\x0A\x20-\x7E]/, 'the help holds a character outside plain ASCII');
});
