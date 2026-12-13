// The live part of the image suite: it makes lists from the test images with a real AI
// tool, checks each list with the parser, and writes a report.
//
// It costs usage and needs a signed-in AI tool and the network, so it runs on request
// only, through `tests\run-tests.ps1 -Suite image`. It acts only when it is given --run.
// Started with nothing, which is what a bare `node --test` does with every file under a
// test folder, it does nothing; and it refuses to act when the test runner started it.
//
//   node run-live.mjs --run                      every case
//   node run-live.mjs --run --case cube-png,plate-svg
//   node run-live.mjs --run --skip-generate      check the lists that are there; call no AI
//   node run-live.mjs --list                     the names of the cases
//
// Written to tests/artifacts/list-modeling/: report.txt, report.json, cases.json (what
// the in-Rhino part builds and tests) and lists/<case>.md for a case whose list goes to
// standard output. A case whose list goes to a file writes it to
// tests/listModeling/outputFiles/.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { hasListShape } from '../../src/answer.mjs';

const TOOL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const REPOSITORY = path.resolve(TOOL_DIR, '..', '..');
const BIN = path.join(TOOL_DIR, 'bin', 'listModeling.mjs');
const IMAGES = path.join(REPOSITORY, 'tests', 'listModeling', 'images');
const CONFIGS = path.join(REPOSITORY, 'tests', 'listModeling', 'configFiles');
const OUTPUT = path.join(REPOSITORY, 'tests', 'listModeling', 'outputFiles');
const ARTIFACTS = path.join(REPOSITORY, 'tests', 'artifacts', 'list-modeling');
const CHECKER = path.join(REPOSITORY, 'tools', 'listCheck', 'bin', 'Release', 'net8.0', 'ListCheck.dll');

// What the format cases run on: cheaper than the real test, and enough to prove that
// every kind of input goes in and a list comes out.
const FORMAT_RUN = ['-a', 'claude', '-m', 'sonnet', '-e', 'medium'];

// How often a case is run before it counts as failed.
const ATTEMPTS = 2;
// One call of the tool may take this long before it is stopped from here.
const CASE_TIMEOUT_MS = 40 * 60 * 1000;

const image = (name) => path.join(IMAGES, name);
const config = (name) => path.join(CONFIGS, name);
const listFile = (name) => path.join(OUTPUT, name);

// Each case: how the tool is called, where its list ends up, and what the in-Rhino part
// is to test, if anything. A case with `output` writes a file; one without prints its list.
const CASES = [
  {
    name: 'ideation',
    what: 'the real test: a sketch and a description, from a config folder, to a file',
    args: () => ['--config', config('ideation')],
    output: listFile('ideation-list.md'),
    rhino: () => ({ kind: 'two-parts' }),
  },
  {
    name: 'ideation-stdout',
    what: 'the same sketch and description, given with -i and -p, to standard output',
    args: () => {
      const { ai, description } = ideationValues();
      return ['-i', image('ideation-sketch.png'), '-p', description, ...ai];
    },
  },
  {
    name: 'absolute-paths',
    what: 'a config folder written for this run, with full paths for the image and the output',
    args: () => ['--config', writeAbsoluteConfig()],
    output: listFile('absolute-paths-list.md'),
  },
  { name: 'cube-png', what: 'a screenshot of a hollow block, the path alone', args: () => [image('hollow-cube.png'), ...FORMAT_RUN] },
  {
    name: 'cube-3dm',
    what: 'the Rhino model of that block, the path alone',
    args: () => [image('hollow-cube.3dm'), ...FORMAT_RUN],
    rhino: () => cubeExtents(),
  },
  {
    name: 'cube-both',
    what: 'the screenshot and the model as a nested image list of a config folder',
    args: () => ['--config', config('hollow-cube')],
    output: listFile('hollow-cube-list.md'),
    rhino: () => cubeExtents(),
  },
  {
    name: 'progress-one',
    what: 'a four view screenshot of an electronics module, with -i and -l',
    args: () => ['-i', image('progress.png'), '-l', listFile('progress-list.md'), ...FORMAT_RUN],
    output: listFile('progress-list.md'),
    parsesOnly: true,
  },
  { name: 'progress-shaded', what: 'the same module, shaded, with --image', args: () => ['--image', image('progress-shaded.png'), ...FORMAT_RUN], parsesOnly: true },
  { name: 'progress-artistic', what: 'the same module, pen style, with --image', args: () => ['--image', image('progress-artistic.png'), ...FORMAT_RUN], parsesOnly: true },
  {
    name: 'progress-views',
    what: 'the three pictures of the module as a nested image list of a config folder',
    args: () => ['--config', config('progress')],
    output: listFile('progress-views-list.md'),
    parsesOnly: true,
  },
  { name: 'plate-svg', what: 'a plate drawing as SVG', args: () => ['-i', image('plate.svg'), ...FORMAT_RUN] },
  { name: 'plate-pdf', what: 'the same drawing as PDF', args: () => ['-i', image('plate.pdf'), ...FORMAT_RUN] },
  { name: 'plate-jpg', what: 'the same drawing as JPEG', args: () => ['-i', image('plate.jpg'), ...FORMAT_RUN] },
  { name: 'plate-gif', what: 'the same drawing as GIF', args: () => ['-i', image('plate.gif'), ...FORMAT_RUN] },
  {
    name: 'plate-views',
    what: 'two files of one name, the SVG and the PDF, as views of one model',
    args: () => ['-i', image('plate.svg'), '-i', image('plate.pdf'), '-l', listFile('plate-list.md'), ...FORMAT_RUN],
    output: listFile('plate-list.md'),
    rhino: () => ({ kind: 'solids', count: 1 }),
  },
  { name: 'plate-stl', what: 'the plate as an STL mesh, the path alone', args: () => [image('plate.stl'), ...FORMAT_RUN] },
  { name: 'plate-obj', what: 'the plate as an OBJ mesh, the path alone', args: () => [image('plate.obj'), ...FORMAT_RUN] },
  // Assemble: the plate and the block are two parts of an assembly, once for each type.
  // The checker reads each list from its own folder, so the files it imports are looked for.
  {
    name: 'assemble-model',
    what: 'two parts, a mesh and a Rhino model: a list of a new part that fits them',
    args: () => ['--config', config('assemble-model')],
    output: listFile('assemble-model-list.md'),
    parsesOnly: true,
  },
  {
    name: 'assemble-assembly',
    what: 'the same two parts: a list that imports each and puts it at its place',
    args: () => ['--config', config('assemble-assembly')],
    output: listFile('assemble-assembly-list.md'),
    parsesOnly: true,
  },
  {
    name: 'assemble-both',
    what: 'the same two parts: a list that builds a new part and the finished assembly',
    args: () => ['--config', config('assemble-both')],
    output: listFile('assemble-both-list.md'),
    parsesOnly: true,
  },
];

const { values: options } = parseArgs({
  options: {
    run: { type: 'boolean' },
    list: { type: 'boolean' },
    'skip-generate': { type: 'boolean' },
    case: { type: 'string' },
  },
});

if (options.list) {
  for (const entry of CASES) process.stdout.write(`${entry.name.padEnd(18)} ${entry.what}\n`);
} else if (options.run) {
  if (process.env.NODE_TEST_CONTEXT) {
    process.stderr.write('run-live.mjs makes live calls and does not run inside the everyday tests.\n');
  } else {
    process.exitCode = await main();
  }
}

async function main() {
  const wanted = (options.case ?? '').split(',').map((name) => name.trim().toLowerCase()).filter(Boolean);
  const unknown = wanted.filter((name) => !CASES.some((entry) => entry.name === name));
  if (unknown.length > 0) {
    process.stderr.write(`No such case: ${unknown.join(', ')}. The cases are: ${CASES.map((entry) => entry.name).join(', ')}.\n`);
    return 2;
  }
  const selected = wanted.length === 0 ? CASES : CASES.filter((entry) => wanted.includes(entry.name));

  if (!fs.existsSync(CHECKER)) {
    process.stderr.write(`The list checker is not built: ${CHECKER}\nBuild it with: dotnet build "${path.join(REPOSITORY, 'tools', 'listCheck', 'ListCheck.csproj')}" -c Release\n`);
    return 2;
  }
  fs.mkdirSync(path.join(ARTIFACTS, 'lists'), { recursive: true });
  fs.mkdirSync(OUTPUT, { recursive: true });

  const started = new Date();
  const results = [];
  for (const entry of selected) {
    process.stdout.write(`${entry.name}: `);
    const result = options['skip-generate'] ? checkExisting(entry) : runCase(entry);
    results.push(result);
    process.stdout.write(`${resultWords(result)}\n`);
  }

  writeReports(results, started);
  const failed = results.filter((result) => !result.passed);
  process.stdout.write(`\n${results.length - failed.length} of ${results.length} cases passed. Report: ${path.join(ARTIFACTS, 'report.txt')}\n`);
  return failed.length === 0 ? 0 : 1;
}

// Runs one case, a second time when the first attempt fails.
function runCase(entry) {
  const result = { name: entry.name, what: entry.what, list: entry.output ?? path.join(ARTIFACTS, 'lists', `${entry.name}.md`), parsesOnly: entry.parsesOnly === true, attempts: [], passed: false };
  for (let attempt = 1; attempt <= ATTEMPTS && !result.passed; attempt += 1) {
    const record = { attempt, ...callTool(entry, result.list) };
    result.attempts.push(record);
    result.passed = record.passed;
  }
  return result;
}

// One call of the tool for a case, and the check of the list it gave.
function callTool(entry, list) {
  let args;
  try {
    args = entry.args();
  } catch (error) {
    return { passed: false, why: `the case could not be set up: ${error.message}`, seconds: 0, cost: 0, calls: 0 };
  }
  // A list from an earlier run must not pass for this one.
  fs.rmSync(list, { force: true });

  const began = Date.now();
  const run = spawnSync(process.execPath, [BIN, ...args], {
    cwd: REPOSITORY,
    encoding: 'utf8',
    timeout: CASE_TIMEOUT_MS,
    maxBuffer: 64 * 1024 * 1024,
    // The settings a person has saved must not decide what a case runs on.
    env: { ...process.env, _LIST_MODELING_HOME: path.join(ARTIFACTS, 'settings') },
  });
  const seconds = Math.round((Date.now() - began) / 1000);
  const said = run.stderr ?? '';
  const record = {
    exitCode: run.status,
    seconds,
    // What the AI tool reports of itself, summed over the first call and any repair round.
    cost: [...said.matchAll(/\$(\d+\.\d+)\)/g)].reduce((sum, match) => sum + Number(match[1]), 0),
    calls: (said.match(/ answered after /g) ?? []).length,
    repaired: /repair round/.test(said),
    said: said.trim().split(/\r?\n/).slice(-12),
  };

  if (run.error) return { ...record, passed: false, why: `the tool could not be run: ${run.error.message}` };
  if (!entry.output && run.status === 0) fs.writeFileSync(list, run.stdout, 'utf8');
  if (entry.output && (run.stdout ?? '') !== '') return { ...record, passed: false, why: 'the list was to go to a file, but standard output is not empty' };
  if (run.status !== 0) return { ...record, passed: false, why: `the tool ended with exit code ${run.status}` };
  return { ...record, ...checkList(list) };
}

// With --skip-generate: no call, only the check of the list an earlier run left.
function checkExisting(entry) {
  const list = entry.output ?? path.join(ARTIFACTS, 'lists', `${entry.name}.md`);
  const result = { name: entry.name, what: entry.what, list, parsesOnly: entry.parsesOnly === true, attempts: [], passed: false, skippedGenerate: true };
  const record = { attempt: 0, seconds: 0, cost: 0, calls: 0, ...checkList(list) };
  result.attempts.push(record);
  result.passed = record.passed;
  return result;
}

// A list passes when it is there, has the shape of a list, and the parser finds no error.
function checkList(list) {
  if (!fs.existsSync(list)) return { passed: false, why: `there is no list at ${list}` };
  const text = fs.readFileSync(list, 'utf8');
  if (!hasListShape(text)) {
    return { passed: false, why: 'what was written is not a list: it holds no header line and no "key: value" line' };
  }
  const check = spawnSync('dotnet', [CHECKER, '--json', list], { encoding: 'utf8' });
  let report;
  try {
    report = JSON.parse(check.stdout);
  } catch {
    return { passed: false, why: `the checker did not work: ${(check.stderr ?? '').trim().split(/\r?\n/)[0] || `exit code ${check.status}`}` };
  }
  const lines = report.diagnostics.filter((entry) => entry.level !== 'info').map((entry) => `${entry.level}, line ${entry.line}: ${entry.message}`);
  const facts = { lines: text.split('\n').length - 1, errors: report.errors, warnings: report.warnings, diagnostics: lines };
  if (report.errors > 0) return { ...facts, passed: false, why: `the parser finds ${report.errors} ${report.errors === 1 ? 'error' : 'errors'}` };
  return { ...facts, passed: true, why: '' };
}

function resultWords(result) {
  const last = result.attempts.at(-1);
  if (!result.passed) return `FAILED (${last.why})`;
  if (result.skippedGenerate) return `passed (the list that was there: ${last.lines} lines, ${last.warnings} warnings)`;
  const cost = result.attempts.reduce((sum, attempt) => sum + (attempt.cost ?? 0), 0);
  return `passed on attempt ${last.attempt} (${last.seconds} s, $${cost.toFixed(4)}, ${last.lines} lines, ${last.warnings} warnings${last.repaired ? ', after a repair round' : ''})`;
}

function writeReports(results, started) {
  const failed = results.filter((result) => !result.passed);
  const cost = results.reduce((sum, result) => sum + result.attempts.reduce((inner, attempt) => inner + (attempt.cost ?? 0), 0), 0);
  const calls = results.reduce((sum, result) => sum + result.attempts.reduce((inner, attempt) => inner + (attempt.calls ?? 0), 0), 0);

  const text = [
    'List From Image: the image suite, live part',
    `Run: ${started.toISOString()}${options['skip-generate'] ? ' (no AI was called: the lists that were there were checked)' : ''}`,
    `Cases: ${results.length}, passed ${results.length - failed.length}, failed ${failed.length}`,
    ...(options['skip-generate'] ? [] : [`AI calls: ${calls}, cost as the AI tool reports it: $${cost.toFixed(4)}`]),
    '',
    'A case passes this part when the tool ends with exit code 0, what it wrote has the shape',
    'of a list, and the parser finds no error in it. A case that fails is run once more.',
    'The cases marked "parses only" show a module that is far beyond what one call can model',
    'well; they ask for a list that parses and for nothing about its shape.',
    '',
  ];
  for (const result of results) {
    text.push(`${result.name}${result.parsesOnly ? '  (parses only)' : ''}`);
    text.push(`  ${result.what}`);
    text.push(`  ${resultWords(result)}`);
    text.push(`  list: ${result.list}`);
    for (const attempt of result.attempts) {
      if (result.attempts.length > 1 || !attempt.passed) text.push(`  attempt ${attempt.attempt}: ${attempt.passed ? 'passed' : `failed, ${attempt.why}`}`);
      for (const line of attempt.diagnostics ?? []) text.push(`    ${line}`);
      if (!attempt.passed) for (const line of attempt.said ?? []) text.push(`    | ${line}`);
    }
    text.push('');
  }
  fs.writeFileSync(path.join(ARTIFACTS, 'report.txt'), `${text.join('\n')}`, 'utf8');
  fs.writeFileSync(path.join(ARTIFACTS, 'report.json'), `${JSON.stringify({ started: started.toISOString(), skippedGenerate: options['skip-generate'] === true, calls, cost, results }, null, 1)}\n`, 'utf8');

  // What the in-Rhino part reads: every case of this run, with what to test of the ones it builds.
  const cases = results.map((result) => {
    const entry = CASES.find((candidate) => candidate.name === result.name);
    let rhino = null;
    if (entry.rhino && result.passed) {
      try {
        rhino = entry.rhino();
      } catch (error) {
        rhino = { kind: 'unknown', why: error.message };
      }
    }
    return { name: result.name, list: result.list, passed: result.passed, rhino };
  });
  fs.writeFileSync(path.join(ARTIFACTS, 'cases.json'), `${JSON.stringify({ started: started.toISOString(), cases }, null, 1)}\n`, 'utf8');
}

// The AI tool, model, effort and description of the real test, read from its prompt.md
// with the tool's own reader.
function ideationValues() {
  const read = spawnSync(
    process.execPath,
    ['--input-type=module', '-e', "import { readConfigFolder } from './src/configFolder.mjs'; import fs from 'node:fs'; import os from 'node:os'; const r = readConfigFolder(process.argv[1], { fs, cwd: process.cwd(), homedir: os.homedir(), platform: process.platform }); console.log(JSON.stringify(r.config));", config('ideation')],
    { cwd: TOOL_DIR, encoding: 'utf8' },
  );
  const values = JSON.parse(read.stdout);
  const ai = [];
  if (values.aiTool) ai.push('-a', values.aiTool);
  if (values.model) ai.push('-m', values.model);
  if (values.effort) ai.push('-e', values.effort);
  return { ai, description: values.prompt ?? '', values };
}

// Writes a config folder whose image and output are full paths, as a person may write them.
function writeAbsoluteConfig() {
  const { values } = ideationValues();
  const folder = path.join(ARTIFACTS, 'absolute-paths');
  fs.mkdirSync(folder, { recursive: true });
  const lines = [
    '# Config File',
    '',
    `- ai-tool: ${values.aiTool}`,
    `- model: ${values.model}`,
    `- effort: ${values.effort}`,
    `- prompt: "${values.prompt}"`,
    `- image: "${image('ideation-sketch.png')}"`,
    `- output: "${listFile('absolute-paths-list.md')}"`,
    '',
  ];
  fs.writeFileSync(path.join(folder, 'prompt.md'), lines.join('\n'), 'utf8');
  return folder;
}

// The size of the block model, measured with the tool's own reader: what a list made
// from it has to build, to within 5 percent.
function cubeExtents() {
  const read = spawnSync(
    process.execPath,
    ['--input-type=module', '-e', "import { loadRhino3dm, readModel } from './src/prepare/model3dm.mjs'; import fs from 'node:fs'; const rhino = await loadRhino3dm({ toolDir: process.cwd(), file: process.argv[1] }); const model = readModel(fs.readFileSync(process.argv[1]), rhino); const e = model.shapes[0].extents; console.log(JSON.stringify({ units: model.units, size: e.max.map((v, i) => v - e.min[i]) }));", image('hollow-cube.3dm')],
    { cwd: TOOL_DIR, encoding: 'utf8' },
  );
  const measured = JSON.parse(read.stdout);
  return { kind: 'extents', count: 1, size: measured.size.map((value) => Number(value.toFixed(5))), units: measured.units, withinPercent: 5 };
}
