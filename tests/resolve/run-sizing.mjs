// Runs one size kit of the resolve suite (tests/resolve/sizing/<kit>) from start to end, in a
// real Rhino, with the stand-in AI tool and the kit's prepared answers:
//
//   1. builds the kit's parts and assembly from their lists with listModeling --run;
//   2. for a kit with "earlier": a first resolve run, so that a reset has a record, lists and
//      a script to move, and a frozen copy folder that it leaves;
//   3. a dry run, checked by text;
//   4. the resolve run, checked by check-sizing.mjs;
//   5. for a kit with "runScript": the script the run wrote, run as a person runs it, and a
//      check that each part was rebuilt after a copy into .backup, and that the assembly
//      opens in Rhino with the parts where they were and no "(2)" definitions (U6).
//
// Each check prints one line, PASS or FAIL; the exit code is 1 when one failed.
//
// Usage:
//   node tests/resolve/run-sizing.mjs <kit> <built folder> <artifacts folder> [--timeout <seconds>]
//   node tests/resolve/run-sizing.mjs --shim <listModeling arguments>
//
// The second form is the stand-in for listModeling that a written script calls: the tool
// itself, with --close added when the line has none. The last line of a written script hands
// its model to a plain Rhino that stays open; the suite cannot stop that Rhino by its process
// id, so it asks for none.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const here = import.meta.dirname;
const repo = path.resolve(here, '..', '..');
const toolDir = path.join(repo, 'tools', 'listModeling');

if (process.argv[2] === '--shim') {
  const args = process.argv.slice(3);
  const ran = spawnSync(process.execPath, [toolDir, ...args, ...(args.includes('--close') ? [] : ['--close'])], { stdio: 'inherit' });
  process.exit(ran.status ?? 1);
}

const { rhinoCommand, startRhino, waitForReport, waitForEnd, stopProcess, findRhino } = await import(pathToFileURL(path.join(toolDir, 'src', 'rhino.mjs')).href);

const [kit, builtFolder, artifacts] = process.argv.slice(2);
const timeout = process.argv.includes('--timeout') ? process.argv[process.argv.indexOf('--timeout') + 1] : '600';
const source = path.join(here, 'sizing', kit);
const setup = JSON.parse(fs.readFileSync(path.join(source, 'kit.json'), 'utf8'));
const built = path.resolve(builtFolder);
const root = path.join(built, setup.model ?? '');
const partsFolder = path.join(root, setup.parts ?? 'parts');
const reportFolder = path.join(built, setup.report ?? '');
const kept = path.join(path.resolve(artifacts), kit);
fs.mkdirSync(kept, { recursive: true });

// The tool runs with no CLAUDE* variable and with saved settings of its own.
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('CLAUDE')));
env._LIST_MODELING_HOME = path.join(kept, 'home');

let failed = 0;
const check = (what, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${kit}: ${what}${ok || !detail ? '' : `: ${detail}`}`);
  if (!ok) failed += 1;
  return ok;
};
const finish = () => {
  console.log(`${kit}: ${failed === 0 ? 'every check passed' : `${failed} checks failed`}`);
  process.exit(failed === 0 ? 0 : 1);
};
const tool = (args, cwd, extra = {}) => {
  const ran = spawnSync(process.execPath, [toolDir, ...args], { cwd, env: { ...env, ...extra }, encoding: 'utf8', input: '' });
  return { code: ran.status, err: ran.stderr ?? '', out: ran.stdout ?? '' };
};

// ---- 1. the models -------------------------------------------------------------------------
fs.rmSync(built, { recursive: true, force: true });
fs.mkdirSync(partsFolder, { recursive: true });
for (const name of fs.readdirSync(path.join(source, 'lists'))) fs.copyFileSync(path.join(source, 'lists', name), path.join(partsFolder, name));
fs.copyFileSync(path.join(source, 'assembly.md'), path.join(root, 'assembly.md'));
const buildStarted = Date.now();
for (const list of [...fs.readdirSync(path.join(source, 'lists')).map((name) => path.join(partsFolder, name)), path.join(root, 'assembly.md')]) {
  const result = tool(['--run', list, '--close', '--timeout', timeout], root);
  const model = list.replace(/\.md$/, '.3dm');
  if (!check(`${path.relative(built, model).split(path.sep).join('/')} is built from its list`, result.code === 0 && fs.existsSync(model), `exit code ${result.code}\n${result.err}`)) finish();
}
console.log(`${kit}: the models were built in ${Math.round((Date.now() - buildStarted) / 1000)} seconds`);

// ---- 2. the resolve runs, with the stand-in AI tool ------------------------------------------
fs.mkdirSync(reportFolder, { recursive: true });
const reportFile = path.join(reportFolder, 'assembly-report.md');
const kitReport = fs.readFileSync(path.join(source, 'assembly-report.md'), 'utf8');
const answers = fs
  .readdirSync(path.join(source, 'answers'))
  .sort((one, two) => parseInt(one, 10) - parseInt(two, 10))
  .map((name) => `@${path.join(source, 'answers', name)}`);
const resolve = (calls, log) => {
  fs.rmSync(calls, { force: true });
  const started = Date.now();
  const result = tool(['--resolve', reportFolder, '--close', '--ai-tool', 'claude', '--timeout', timeout], reportFolder, {
    _LIST_MODELING_BIN_CLAUDE: path.join(toolDir, 'test', 'fakes', 'fake-ai.mjs'),
    _LIST_MODELING_FAKE_ANSWER: answers.join(','),
    _LIST_MODELING_FAKE_RECORD: calls,
  });
  fs.writeFileSync(log, `${result.err}\n`);
  console.log(`${kit}: the resolve run took ${Math.round((Date.now() - started) / 1000)} seconds; ${/\nTime: [^\n]*/.exec(result.err)?.[0].trim() ?? 'it gave no time line'}`);
  return result;
};

if (setup.earlier) {
  // A first run of the same report, without its status line, as a person ran it before.
  fs.writeFileSync(reportFile, kitReport.replace(/^- status:.*\r?\n/m, ''));
  const earlier = resolve(path.join(kept, 'calls-earlier.json'), path.join(kept, 'resolve-earlier.log'));
  check('the earlier run ended with exit code 0', earlier.code === 0, `exit code ${earlier.code}\n${earlier.err}`);
  // A frozen copy folder a list may still import, which a reset leaves where it is.
  for (const [folder, part] of setup.earlier.keptFolders ?? []) {
    fs.mkdirSync(path.join(root, folder), { recursive: true });
    fs.copyFileSync(path.join(root, part), path.join(root, folder, path.basename(part)));
  }
}
fs.writeFileSync(reportFile, kitReport);

// The dry run, checked by its text.
const dry = tool(['--resolve', reportFolder, '--dry-run'], reportFolder);
check('the dry run ends with exit code 0', dry.code === 0, `exit code ${dry.code}`);
const dryText = `${dry.out}${dry.err}`.split(path.join(built, path.sep)).join('<built>/').split(path.sep).join('/');
fs.writeFileSync(path.join(kept, 'dry-run.txt'), dryText);
for (const line of setup.dryLines ?? []) check(`the dry run says "${line.trim()}"`, dryText.includes(line), 'see the dry run below');
if ((setup.dryLines ?? []).some((line) => !dryText.includes(line))) console.log(dryText);

const modelsFile = path.join(kept, 'models.json');
spawnSync(process.execPath, [path.join(here, 'check-sizing.mjs'), kit, built, '--hash', modelsFile], { stdio: 'inherit' });
const callsFile = path.join(kept, 'calls.json');
const resolved = resolve(callsFile, path.join(kept, 'resolve.log'));
const checked = spawnSync(process.execPath, [path.join(here, 'check-sizing.mjs'), kit, built, '--models', modelsFile, '--calls', callsFile, '--code', String(resolved.code)], {
  stdio: 'inherit',
});
if (checked.status !== 0) {
  failed += 1;
  console.log(resolved.err);
}

// ---- 3. the written script ------------------------------------------------------------------
if (setup.runScript) {
  const script = path.join(root, setup.runScript.file);
  const rhino = findRhino({ env, platform: process.platform, cwd: root, fs, option: '--resolve' });
  const openAssembly = async (name) => {
    const reportPath = path.join(kept, `open-${name}.json`);
    const requestPath = path.join(kept, `open-${name}.request.json`);
    fs.rmSync(reportPath, { force: true });
    fs.writeFileSync(requestPath, JSON.stringify({ model: path.join(root, 'assembly.3dm'), report: reportPath, close: true }));
    const started = startRhino(rhinoCommand(rhino.program, path.join(here, 'open-assembly.py'), { platform: process.platform }), {
      env: { ...env, _LIST_MODELING_OPEN_ASSEMBLY: requestPath },
    });
    const outcome = await waitForReport({ reportFile: reportPath, rhino: started, timeoutMs: 240000, fs });
    // Only the Rhino started here is stopped, by its process id.
    if (!(await waitForEnd(started, 30000))) stopProcess(started.pid, process.platform);
    return outcome.report ?? { ok: false, problem: JSON.stringify(outcome) };
  };
  const before = await openAssembly('before');
  check('the assembly opens in Rhino before the script runs', before.ok, before.problem);

  const parts = setup.runScript.parts.map((part) => path.join(root, part));
  const sizes = Object.fromEntries(parts.map((part) => [part, fs.readFileSync(part)]));
  const shim = path.join(kept, 'bin');
  fs.mkdirSync(shim, { recursive: true });
  const shimLine = `"${process.execPath}" "${path.join(here, 'run-sizing.mjs')}" --shim`;
  fs.writeFileSync(path.join(shim, 'listModeling.cmd'), `@echo off\r\n${shimLine} %*\r\n`);
  fs.writeFileSync(path.join(shim, 'listModeling'), `#!/bin/sh\nexec ${shimLine.split('\\').join('/')} "$@"\n`);
  const pathName = Object.keys(env).find((name) => name.toLowerCase() === 'path') ?? 'PATH';
  const shell = setup.runScript.shell === 'sh' ? findSh() : { file: process.env.ComSpec ?? 'cmd.exe', args: ['/d', '/c', script] };
  if (shell === null) {
    console.log(`SKIP  ${kit}: no sh was found to run ${setup.runScript.file} with`);
  } else {
    const args = shell.args ?? [script.split('\\').join('/')];
    const started = Date.now();
    const ran = spawnSync(shell.file, args, { cwd: root, env: { ...env, [pathName]: `${shim}${path.delimiter}${env[pathName]}` }, encoding: 'utf8' });
    console.log(`${kit}: the script took ${Math.round((Date.now() - started) / 1000)} seconds`);
    check(`${setup.runScript.file} ends with exit code 0`, ran.status === 0, `exit code ${ran.status}\n${ran.stdout}${ran.stderr}`);
    for (const part of parts) {
      const shown = path.relative(root, part).split(path.sep).join('/');
      const backups = path.join(path.dirname(part), '.backup');
      const copies = fs.existsSync(backups) ? fs.readdirSync(backups).map((stamp) => path.join(backups, stamp, path.basename(part))).filter((file) => fs.existsSync(file)) : [];
      check(`${shown} is rebuilt`, !fs.readFileSync(part).equals(sizes[part]));
      check(`${shown} was copied into .backup first`, copies.length === 1 && fs.readFileSync(copies[0]).equals(sizes[part]), `${copies.length} copies`);
    }
    const after = await openAssembly('after');
    check('the assembly opens in Rhino after the script runs', after.ok, after.problem);
    if (before.ok && after.ok) {
      const names = (report) => report.definitions.map((one) => one.name).sort();
      const doubled = after.definitions.filter((one) => /\(\d+\)\s*$/.test(one.name)).map((one) => one.name);
      check('the assembly has no "(2)" definitions after the script runs', doubled.length === 0, doubled.join(', '));
      check('the assembly has the same definitions after the script runs', JSON.stringify(names(before)) === JSON.stringify(names(after)), `${names(before)} against ${names(after)}`);
      const placed = (report) => report.blocks.map((one) => `${one.definition} ${one.xform.join(',')}`).sort();
      check('every block is placed where it was', JSON.stringify(placed(before)) === JSON.stringify(placed(after)));
      for (const part of parts) {
        const name = path.basename(part).toLowerCase();
        const one = (report) => report.blocks.find((block) => block.definition.toLowerCase() === name);
        const [old, now] = [one(before), one(after)];
        const moved = old && now && old.min.some((value, axis) => Math.abs(value - now.min[axis]) > 1e-9 || Math.abs(old.max[axis] - now.max[axis]) > 1e-9);
        check(`the assembly shows the rebuilt ${name}`, Boolean(moved) || setup.runScript.sameBox?.includes(name), old && now ? `its box is ${JSON.stringify([now.min, now.max])}, as before` : 'no block of that name');
      }
    }
  }
}

finish();

// Git for Windows' sh, or the sh of the system.
function findSh() {
  if (process.platform !== 'win32') return { file: 'sh' };
  const found = spawnSync('where', ['sh'], { encoding: 'utf8' });
  const first = (found.stdout ?? '').split(/\r?\n/).find((line) => line.trim() !== '');
  if (first) return { file: first.trim() };
  for (const folder of [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], path.join(os.homedir(), 'AppData', 'Local', 'Programs')]) {
    const file = folder ? path.join(folder, 'Git', 'bin', 'sh.exe') : '';
    if (file && fs.existsSync(file)) return { file };
  }
  return null;
}
