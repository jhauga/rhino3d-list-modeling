import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseCommandLine } from '../src/cli.mjs';
import { EXIT, ToolError } from '../src/errors.mjs';
import {
  AI_TOOL_NAMES,
  DEFAULTS,
  NO_TIME_LIMIT,
  PROCESSES,
  meansStandardOutput,
  parseAiTool,
  parseEffort,
  readProcess,
  readTimeLimit,
  resolvePath,
  resolveRequest,
  sourceText,
  timeLimitText,
} from '../src/resolve.mjs';

const WINDOWS = { homedir: 'C:\\Users\\demo-user', platform: 'win32' };
const POSIX = { homedir: '/home/demo-user', platform: 'linux' };

function usageFailure(action, pattern) {
  assert.throws(action, (error) => {
    assert.ok(error instanceof ToolError, `expected a ToolError, got ${error}`);
    assert.equal(error.exitCode, EXIT.usage);
    assert.match(error.message, pattern);
    return true;
  });
}

// A request on a POSIX machine where only the named programs are on PATH.
function resolve(argv, { config, saved, installed = [], savedFile } = {}) {
  return resolveRequest({
    flags: parseCommandLine(argv),
    config,
    saved,
    savedFile,
    cwd: '/work/sample',
    ...POSIX,
    findProgram: (name) => (installed.includes(name) ? `/usr/bin/${name}` : null),
  });
}

test('effort words, in every spelling', () => {
  const table = {
    low: 'low',
    medium: 'medium',
    high: 'high',
    max: 'max',
    extra: 'extra',
    xhigh: 'extra',
    'x-high': 'extra',
    'extra-high': 'extra',
    'Extra High': 'extra',
    X_HIGH: 'extra',
    '  HIGH ': 'high',
  };
  for (const [word, level] of Object.entries(table)) {
    assert.equal(parseEffort(word), level, word);
  }
});

test('any other effort word is a wrong call that lists the levels', () => {
  usageFailure(() => parseEffort('silly'), /^Unknown effort "silly"\. Use low, medium, high, extra or max\.$/);
  usageFailure(() => parseEffort('none'), /Unknown effort "none"/);
  usageFailure(() => parseEffort(''), /Unknown effort ""/);
  usageFailure(() => parseEffort('ultra', 'in the prompt.md'), /Unknown effort "ultra" in the prompt\.md\./);
});

test('the four AI tools are known, in any case; any other name is a wrong call', () => {
  for (const name of ['claude', 'copilot', 'codex', 'gemini']) {
    assert.equal(parseAiTool(name), name);
    assert.equal(parseAiTool(` ${name.toUpperCase()} `), name);
  }
  usageFailure(() => parseAiTool('chatbot'), /^Unknown AI tool "chatbot"\. Use claude, codex, copilot or gemini\.$/);
});

test('nothing, or the word stdout in any case, means standard output', () => {
  for (const value of [undefined, '', '  ', 'stdout', 'StdOut', ' STDOUT ']) {
    assert.equal(meansStandardOutput(value), true, String(value));
  }
  for (const value of ['./stdout', 'stdout.md', 'lists/plate.md']) {
    assert.equal(meansStandardOutput(value), false, value);
  }
});

test('a relative path starts at the base folder', () => {
  assert.equal(resolvePath('sketches/plate.png', '/work/sample', POSIX), '/work/sample/sketches/plate.png');
  assert.equal(resolvePath('../plate.png', '/work/sample', POSIX), '/work/plate.png');
  assert.equal(
    resolvePath('sketches\\plate.png', 'C:\\Projects\\sample', WINDOWS),
    'C:\\Projects\\sample\\sketches\\plate.png',
  );
});

test('a full path is used as it is', () => {
  assert.equal(resolvePath('/data/plate.png', '/work/sample', POSIX), '/data/plate.png');
  assert.equal(resolvePath('D:\\Data\\plate.png', 'C:\\Projects\\sample', WINDOWS), 'D:\\Data\\plate.png');
});

test('on Windows both slashes work', () => {
  assert.equal(
    resolvePath('sketches/views/plate.png', 'C:\\Projects\\sample', WINDOWS),
    'C:\\Projects\\sample\\sketches\\views\\plate.png',
  );
  assert.equal(resolvePath('D:/Data/plate.png', 'C:\\Projects\\sample', WINDOWS), 'D:\\Data\\plate.png');
});

test('a tilde at the start is the home folder', () => {
  assert.equal(resolvePath('~', '/work/sample', POSIX), '/home/demo-user');
  assert.equal(resolvePath('~/sketches/plate.png', '/work/sample', POSIX), '/home/demo-user/sketches/plate.png');
  assert.equal(resolvePath('~/sketches/plate.png', 'C:\\Projects', WINDOWS), 'C:\\Users\\demo-user\\sketches\\plate.png');
  assert.equal(resolvePath('~\\sketches\\plate.png', 'C:\\Projects', WINDOWS), 'C:\\Users\\demo-user\\sketches\\plate.png');
});

test('a tilde anywhere else is part of the name', () => {
  assert.equal(resolvePath('~plate.png', '/work/sample', POSIX), '/work/sample/~plate.png');
  assert.equal(resolvePath('sketches/~/plate.png', '/work/sample', POSIX), '/work/sample/sketches/~/plate.png');
});

test('what wins, value by value: the command line, the prompt.md, the saved settings, the default', () => {
  const config = { aiTool: 'copilot', model: 'config-model', effort: 'medium' };
  const saved = { aiTool: 'codex', model: 'saved-model', effort: 'low' };
  const flags = ['-a', 'gemini', '-m', 'flag-model', '-e', 'high'];

  // Each row: the arguments, the sources that are present, and what must come out.
  const rows = [
    { argv: flags, config, saved, want: ['gemini', 'flag', 'flag-model', 'flag', 'high', 'flag'] },
    { argv: flags, config, saved: {}, want: ['gemini', 'flag', 'flag-model', 'flag', 'high', 'flag'] },
    { argv: flags, config: {}, saved, want: ['gemini', 'flag', 'flag-model', 'flag', 'high', 'flag'] },
    { argv: [], config, saved, want: ['copilot', 'config', 'config-model', 'config', 'medium', 'config'] },
    { argv: [], config, saved: {}, want: ['copilot', 'config', 'config-model', 'config', 'medium', 'config'] },
    { argv: [], config: {}, saved, want: ['codex', 'saved', 'saved-model', 'saved', 'low', 'saved'] },
    { argv: [], config: {}, saved: {}, want: ['claude', 'default', undefined, 'default', undefined, 'default'] },
  ];

  for (const row of rows) {
    const request = resolve(['plate.png', ...row.argv], { config: row.config, saved: row.saved, installed: ['claude'] });
    assert.deepEqual(
      [
        request.aiTool.value, request.aiTool.source,
        request.model.value, request.model.source,
        request.effort.value, request.effort.source,
      ],
      row.want,
    );
  }
});

test('each value is decided on its own', () => {
  const request = resolve(['plate.png', '-e', 'max'], {
    config: { model: 'sonnet' },
    saved: { aiTool: 'codex', model: 'opus5.5', effort: 'low' },
  });
  assert.deepEqual(request.aiTool, { value: 'codex', source: 'saved' });
  assert.deepEqual(request.model, { value: 'sonnet', source: 'config' });
  assert.deepEqual(request.effort, { value: 'max', source: 'flag' });
});

test('an empty value on the command line means none for this run, whatever is saved', () => {
  const request = resolve(['plate.png', '-m', '', '-e', '', '-a', ''], {
    config: { aiTool: 'copilot', model: 'sonnet', effort: 'high' },
    saved: { aiTool: 'codex', model: 'opus5.5', effort: 'low' },
    installed: ['gemini'],
  });
  assert.deepEqual(request.model, { value: undefined, source: 'flag' });
  assert.deepEqual(request.effort, { value: undefined, source: 'flag' });
  assert.deepEqual(request.aiTool, { value: 'gemini', source: 'default' });
});

test('the effort is read into one of the five levels wherever it comes from', () => {
  assert.equal(resolve(['plate.png', '-a', 'claude', '-e', 'xhigh']).effort.value, 'extra');
  assert.equal(resolve(['plate.png', '-a', 'claude'], { config: { effort: 'x-high' } }).effort.value, 'extra');
  assert.equal(resolve(['plate.png', '-a', 'claude'], { saved: { effort: 'extra-high' } }).effort.value, 'extra');
});

test('with no AI tool chosen, the first one found on PATH is used and named', () => {
  assert.deepEqual(AI_TOOL_NAMES, ['claude', 'codex', 'copilot', 'gemini']);

  const all = resolve(['plate.png'], { installed: ['gemini', 'copilot', 'codex', 'claude'] });
  assert.deepEqual(all.aiTool, { value: 'claude', source: 'default' });
  assert.deepEqual(all.notes, ['No AI tool is chosen, so the first one found is used: claude.']);

  assert.equal(resolve(['plate.png'], { installed: ['gemini', 'copilot', 'codex'] }).aiTool.value, 'codex');
  assert.equal(resolve(['plate.png'], { installed: ['gemini', 'copilot'] }).aiTool.value, 'copilot');
  assert.equal(resolve(['plate.png'], { installed: ['gemini'] }).aiTool.value, 'gemini');
});

test('a chosen AI tool is not looked for on PATH and gives no note', () => {
  const request = resolve(['plate.png', '-a', 'codex'], { installed: [] });
  assert.deepEqual(request.aiTool, { value: 'codex', source: 'flag' });
  assert.deepEqual(request.notes, []);
});

test('no AI tool chosen and none on PATH is a wrong call with the getting started line', () => {
  usageFailure(
    () => resolve(['plate.png']),
    /^No AI command line tool was found\. Install one of claude, codex, copilot, gemini, or name the one to use with --ai-tool\.\nGetting started: listModeling -a claude/,
  );
});

test('a bad word says where it was written', () => {
  usageFailure(() => resolve(['plate.png', '-a', 'chatbot']), /Unknown AI tool "chatbot" on the command line\./);
  usageFailure(
    () => resolve(['plate.png'], { config: { aiTool: 'chatbot' } }),
    /Unknown AI tool "chatbot" in the prompt\.md\./,
  );
  usageFailure(
    () => resolve(['plate.png'], { saved: { aiTool: 'chatbot' }, savedFile: '/tmp/settings.json' }),
    /Unknown AI tool "chatbot" in the saved settings \(\/tmp\/settings\.json\)\./,
  );
  usageFailure(
    () => resolve(['plate.png', '-a', 'claude'], { saved: { effort: 'silly' } }),
    /Unknown effort "silly" in the saved settings\./,
  );
  usageFailure(
    () => resolve(['plate.png', '-a', 'claude', '-e', 'silly']),
    /Unknown effort "silly" on the command line\./,
  );
});

test('images on the command line are made complete from the current folder', () => {
  const request = resolve(['-i', 'views/side.png', 'top.png', '-i', '/data/plate.pdf', '-i', '~/plate.svg', '-a', 'claude']);
  assert.deepEqual(request.images, [
    '/work/sample/top.png',
    '/work/sample/views/side.png',
    '/data/plate.pdf',
    '/home/demo-user/plate.svg',
  ]);
});

test('images on the command line replace the ones of the prompt.md', () => {
  const config = { images: ['/jobs/plate/top.png', '/jobs/plate/side.png'] };
  assert.deepEqual(resolve(['-a', 'claude'], { config }).images, config.images);
  assert.deepEqual(resolve(['-a', 'claude', 'other.png'], { config }).images, ['/work/sample/other.png']);
});

test('no image anywhere is a wrong call', () => {
  usageFailure(() => resolve(['-a', 'claude'], { config: {} }), /^No image was given\./);
  usageFailure(() => resolve(['-a', 'claude'], { config: { images: [] } }), /^No image was given\./);
});

test('the list goes to standard output unless a file is named', () => {
  assert.equal(resolve(['plate.png', '-a', 'claude']).listFile, null);
  assert.equal(resolve(['plate.png', '-a', 'claude', '-l', 'lists/plate.md']).listFile, '/work/sample/lists/plate.md');
  assert.equal(resolve(['plate.png', '-a', 'claude', '-o', '/data/plate.md']).listFile, '/data/plate.md');
});

test('--list-file replaces the output of the prompt.md, also to send it to standard output', () => {
  const config = { output: '/jobs/plate/lists/plate.md' };
  assert.equal(resolve(['plate.png', '-a', 'claude'], { config }).listFile, '/jobs/plate/lists/plate.md');
  assert.equal(resolve(['plate.png', '-a', 'claude', '-l', 'mine.md'], { config }).listFile, '/work/sample/mine.md');
  assert.equal(resolve(['plate.png', '-a', 'claude', '-l', 'StdOut'], { config }).listFile, null);
  assert.equal(resolve(['plate.png', '-a', 'claude', '-l', ''], { config }).listFile, null);
});

test('--prompt replaces the prompt of the prompt.md', () => {
  const config = { prompt: 'A plate, 5 thick.' };
  assert.equal(resolve(['plate.png', '-a', 'claude'], { config }).prompt, 'A plate, 5 thick.');
  assert.equal(resolve(['plate.png', '-a', 'claude', '-p', 'A knob.'], { config }).prompt, 'A knob.');
  assert.equal(resolve(['plate.png', '-a', 'claude', '-p', ''], { config }).prompt, '');
  assert.equal(resolve(['plate.png', '-a', 'claude']).prompt, '');
});

test('the timeout, the repair rounds and the switches come from the command line or the defaults', () => {
  assert.deepEqual(DEFAULTS, { timeoutSeconds: 900, runTimeoutSeconds: 300, repairRounds: 1, resolveRepairRounds: 3 });

  const plain = resolve(['plate.png', '-a', 'claude']);
  assert.equal(plain.timeoutSeconds, 900);
  assert.equal(plain.repairRounds, 1);
  assert.equal(plain.check, true);
  assert.equal(plain.dryRun, false);

  const set = resolve(['plate.png', '-a', 'claude', '--timeout', '60', '--repair-rounds', '0', '--no-check', '--dry-run']);
  assert.equal(set.timeoutSeconds, 60);
  assert.equal(set.repairRounds, 0);
  assert.equal(set.check, false);
  assert.equal(set.dryRun, true);
});

test('the time limit: --timeout, then the timeout line of the prompt.md, then the default; none is no limit', () => {
  const plain = resolve(['plate.png', '-a', 'claude']);
  assert.deepEqual([plain.timeoutSeconds, plain.timeoutSource], [900, 'default']);

  const fromFile = resolve(['plate.png', '-a', 'claude'], { config: { timeout: '1800' } });
  assert.deepEqual([fromFile.timeoutSeconds, fromFile.timeoutSource], [1800, 'config']);
  const noneInFile = resolve(['plate.png', '-a', 'claude'], { config: { timeout: 'none' } });
  assert.deepEqual([noneInFile.timeoutSeconds, noneInFile.timeoutSource], [NO_TIME_LIMIT, 'config']);
  const emptyInFile = resolve(['plate.png', '-a', 'claude'], { config: { timeout: '' } });
  assert.deepEqual([emptyInFile.timeoutSeconds, emptyInFile.timeoutSource], [900, 'default']);

  const flagWins = resolve(['plate.png', '-a', 'claude', '--timeout', 'none'], { config: { timeout: '1800' } });
  assert.deepEqual([flagWins.timeoutSeconds, flagWins.timeoutSource], [NO_TIME_LIMIT, 'flag']);
  // A line that is not used is not read, as for the effort.
  const unread = resolve(['plate.png', '-a', 'claude', '--timeout', '60'], { config: { timeout: 'soon' } });
  assert.equal(unread.timeoutSeconds, 60);

  usageFailure(() => resolve(['plate.png', '-a', 'claude'], { config: { timeout: 'soon' } }), /^The timeout "soon" in the prompt\.md cannot be used\. Write a number of seconds above 0, or none\.$/);
});

test('the process: --process, then the process line of the prompt.md, then none', () => {
  const plain = resolve(['plate.png', '-a', 'claude']);
  assert.deepEqual([plain.process, plain.processSource], ['none', 'default']);

  for (const word of PROCESSES) {
    const fromFile = resolve(['plate.png', '-a', 'claude'], { config: { process: word } });
    assert.deepEqual([fromFile.process, fromFile.processSource], [word, 'config']);
  }
  const emptyInFile = resolve(['plate.png', '-a', 'claude'], { config: { process: '' } });
  assert.deepEqual([emptyInFile.process, emptyInFile.processSource], ['none', 'default']);

  const flagWins = resolve(['plate.png', '-a', 'claude', '--process', 'resin'], { config: { process: 'fdm' } });
  assert.deepEqual([flagWins.process, flagWins.processSource], ['resin', 'flag']);
  const noneWins = resolve(['plate.png', '-a', 'claude', '--process', 'NONE'], { config: { process: 'fdm' } });
  assert.deepEqual([noneWins.process, noneWins.processSource], ['none', 'flag']);
  // A line that is not used is not read, as for the time limit.
  assert.equal(resolve(['plate.png', '-a', 'claude', '--process', 'fdm'], { config: { process: 'sla' } }).process, 'fdm');

  usageFailure(() => resolve(['plate.png', '-a', 'claude'], { config: { process: 'sla' } }), /^The process "sla" in the prompt\.md cannot be used\. Write fdm, resin or none\.$/);
});

test('a process is fdm, resin or none in any case, and nothing else', () => {
  assert.deepEqual(PROCESSES, ['fdm', 'resin', 'none']);
  assert.equal(readProcess('fdm'), 'fdm');
  assert.equal(readProcess(' Resin '), 'resin');
  assert.equal(readProcess('NONE'), 'none');
  for (const word of ['', 'fff', 'sla', 'FDM printing', 'resin printing', 'machined']) assert.equal(readProcess(word), null, word);
});

test('a time limit is read as seconds above zero or as none, and said in words', () => {
  assert.equal(readTimeLimit('900'), 900);
  assert.equal(readTimeLimit(' 1.5 '), 1.5);
  for (const none of ['none', 'NONE', ' None ']) assert.equal(readTimeLimit(none), NO_TIME_LIMIT, none);
  for (const bad of ['', '0', '-5', 'soon', 'Infinity', 'no limit']) assert.equal(readTimeLimit(bad), null, bad);

  assert.equal(timeLimitText(900), '900 seconds');
  assert.equal(timeLimitText(1), '1 second');
  assert.equal(timeLimitText(NO_TIME_LIMIT), 'none, no limit');
});

test('each source has its words for the dry run', () => {
  assert.equal(sourceText('flag'), 'from the command line');
  assert.equal(sourceText('config'), 'from the prompt.md');
  assert.equal(sourceText('saved'), 'from the saved settings');
  assert.equal(sourceText('default'), 'the default');
});
