// --assembly-report: writes a prefilled assembly-report.md into a folder.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { parseReport, reportFileText } from '../src/assemblyReport.mjs';
import { ToolError } from '../src/errors.mjs';
import { loadRhino3dm } from '../src/prepare/model3dm.mjs';
import { TOOL_DIR, makeAssembly, runTool, tempDir, writeSample } from './helpers.mjs';

const USAGE = 'Usage: listModeling --assembly-report [folder]\n';
const NO_MODEL = 'Note: the folder holds no Rhino model, so the assembly line of the report is left empty.\n';
const written = (shown) => `The report was written. Write one entry for each change in it, then look at what a run would do:\n  listModeling --resolve${shown} --dry-run\n`;

const reportOf = (folder) => fs.readFileSync(path.join(folder, 'assembly-report.md'), 'utf8');

// A settings folder with an AI tool, a model and an effort saved in it.
async function savedSettings(t, argv = ['-a', 'claude', '-m', 'opus5.5', '-e', 'extra']) {
  const home = tempDir(t);
  const saved = await runTool(t, argv, { home });
  assert.equal(saved.code, 0, saved.err);
  return home;
}

// The package that reads Rhino models is an optional dependency.
let rhino = null;
try {
  rhino = await loadRhino3dm({ toolDir: TOOL_DIR, file: 'assembly.3dm' });
} catch (error) {
  if (!(error instanceof ToolError)) throw error;
}
const withRhino = { skip: rhino === null ? 'rhino3dm is not installed' : false };

// ---- where the report goes -------------------------------------------------------------------

test('--assembly-report alone writes the report into the current folder and prints its path', async (t) => {
  const work = tempDir(t);
  const result = await runTool(t, ['--assembly-report'], { cwd: work });
  const file = path.join(work, 'assembly-report.md');

  assert.equal(result.code, 0, result.err);
  assert.equal(result.out, `${file}\n`);
  assert.equal(result.err, NO_MODEL + written(''));
  assert.equal(reportOf(work), reportFileText({}));
  assert.deepEqual(fs.readdirSync(work), ['assembly-report.md']);
});

test('--assembly-report with a folder writes there, whether the folder is named by a dot, a name or a full path', async (t) => {
  for (const [name, shown] of [['.', ' "."'], ['shelf', ' "shelf"'], ['jobs/desk display', ' "jobs/desk display"']]) {
    const work = tempDir(t);
    fs.mkdirSync(path.join(work, name), { recursive: true });
    const result = await runTool(t, ['--assembly-report', name], { cwd: work });

    assert.equal(result.code, 0, result.err);
    assert.equal(result.out, `${path.join(work, name, 'assembly-report.md')}\n`, name);
    assert.equal(result.err, NO_MODEL + written(shown), name);
    assert.equal(reportOf(path.join(work, name)), reportFileText({}), name);
  }

  const full = tempDir(t);
  const elsewhere = await runTool(t, [`--assembly-report=${full}`], { cwd: tempDir(t) });
  assert.equal(elsewhere.code, 0, elsewhere.err);
  assert.equal(elsewhere.out, `${path.join(full, 'assembly-report.md')}\n`);
});

test('a new report has the process line and notes on goal, printed parts, output and list, and the keys read once written in', async (t) => {
  const work = tempDir(t);
  writeSample(work, 'assembly.3dm');
  const result = await runTool(t, ['--assembly-report'], { cwd: work });
  assert.equal(result.code, 0, result.err);

  const text = reportOf(work);
  const lines = text.split('\n');
  assert.ok(lines.includes('- process: fdm'));
  for (const key of ['goal', 'printed parts', 'output', 'list']) {
    assert.equal(lines.filter((line) => line.startsWith(`()-> ${key}: `)).length, 1, key);
  }
  // The notes are no settings, and the template holds no word outside plain ASCII.
  const read = parseReport(text);
  assert.deepEqual(Object.keys(read.settings).sort(), ['aiTool', 'assembly', 'effort', 'model', 'process', 'timeout']);
  assert.match(text, /^[\x0a\x20-\x7e]*$/);

  // The person fills in the keys the notes name.
  const filled = text.replace(
    '- assembly: assembly.3dm\n',
    '- assembly: assembly.3dm\n- goal: the printed parts fit\n- output: lists\n- printed parts:\n  - parts/lid.3dm: petg\n',
  );
  const again = parseReport(`${filled}\n- master: parts/lid.3dm\n  - list: lists/lid.md\n`);
  assert.deepEqual(again.problems, []);
  assert.equal(again.settings.goal.value, 'the printed parts fit');
  assert.equal(again.settings.output.value, 'lists');
  const line = filled.split('\n').indexOf('  - parts/lid.3dm: petg') + 1;
  assert.deepEqual(again.settings.printedParts.parts, [{ written: 'parts/lid.3dm', material: 'petg', line }]);
  assert.deepEqual(again.entries[0].master.list.written, 'lists/lid.md');
});

test('a new report has notes on path, status, do, the three ways to name the parts to size and the script, and each form reads once written in', async (t) => {
  const work = tempDir(t);
  writeSample(work, 'assembly.3dm');
  const result = await runTool(t, ['--assembly-report'], { cwd: work });
  assert.equal(result.code, 0, result.err);

  const text = reportOf(work);
  const lines = text.split('\n');
  for (const key of ['path', 'status', 'do', 'script']) {
    assert.equal(lines.filter((line) => line.startsWith(`()-> ${key}: `)).length, 1, key);
  }
  assert.equal(lines.filter((line) => line.startsWith('()-> With do: 3d-printing, ')).length, 1);
  // The notes are no settings: the template writes the same settings as before.
  assert.deepEqual(Object.keys(parseReport(text).settings).sort(), ['aiTool', 'assembly', 'effort', 'model', 'process', 'timeout']);
  assert.equal(parseReport(text).sizing, null);

  const fill = (more) => parseReport(text.replace('- assembly: assembly.3dm\n', `- assembly: assembly.3dm\n${more.join('\n')}\n`));

  // Every part of the assembly.
  const all = fill(['- do: 3d-printing', '- script: true', '- goal: Fit 3d printed assembly']);
  assert.deepEqual(all.problems, []);
  assert.deepEqual([all.sizing.form, all.sizing.parts, all.settings.script.on], ['all', [], true]);

  // Parts named under the goal.
  const named = fill(['- path: ../model', '- do: 3d-printing', '- output: lists', '- goal: Fit 3d printed assembly', '  - parts/base.3dm: petg', '  - parts/lid.3dm']);
  assert.deepEqual(named.problems, []);
  assert.deepEqual(named.sizing.parts.map((part) => [part.written, part.material]), [['parts/base.3dm', 'petg'], ['parts/lid.3dm', 'pla']]);
  assert.equal(named.settings.path.value, '../model');

  // Nested printed parts, with a status and the script's name.
  const nested = fill([
    '- status: reset',
    '- do: 3d-printing',
    '- script: true',
    '- script-name: rebuild.bat',
    '- printed parts:',
    '  - parts/sleeve.3dm: tpu',
    '    - NOTE: Ignore the cable of parts/board.3dm',
    '    - Fits:',
    '      - parts/shell.3dm: pla',
    '        - Post Process: holes for M3 heat-set inserts',
  ]);
  assert.deepEqual(nested.problems, []);
  assert.deepEqual(nested.notes, []);
  assert.deepEqual(nested.sizing.parts.map((part) => [part.written, part.parent, part.notes.length, part.postProcess.length]), [
    ['parts/sleeve.3dm', null, 1, 0],
    ['parts/shell.3dm', 'parts/sleeve.3dm', 0, 1],
  ]);
  assert.deepEqual([nested.settings.status.value, nested.settings.scriptName.kind], ['reset', 'cmd']);
});

test('the folder has to be there, and it has to be a folder', async (t) => {
  const work = tempDir(t);
  writeSample(work, 'plate.png');

  const missing = await runTool(t, ['--assembly-report', 'shelf'], { cwd: work });
  assert.equal(missing.code, 2);
  assert.equal(missing.out, '');
  assert.equal(
    missing.err,
    `listModeling: The folder was not found: ${path.join(work, 'shelf')}\n--assembly-report writes assembly-report.md into a folder that is there.\n${USAGE}`,
  );

  const aFile = await runTool(t, ['--assembly-report', 'plate.png'], { cwd: work });
  assert.equal(aFile.code, 2);
  assert.equal(aFile.err, `listModeling: This is a file, not a folder: ${path.join(work, 'plate.png')}\n--assembly-report writes assembly-report.md into a folder.\n${USAGE}`);
  assert.deepEqual(fs.readdirSync(work), ['plate.png']);
});

test('a report that is there is never written over', async (t) => {
  const work = tempDir(t);
  const file = path.join(work, 'assembly-report.md');
  fs.writeFileSync(file, 'mine\n');

  const result = await runTool(t, ['--assembly-report', '.', '-a', 'claude'], { cwd: work });
  assert.equal(result.code, 2);
  assert.equal(result.out, '');
  assert.equal(result.err, `listModeling: The folder has a report already: ${file}. Remove it or edit it.\n`);
  assert.equal(fs.readFileSync(file, 'utf8'), 'mine\n');
});

test('--dry-run prints the report and writes nothing, also where a report is there already', async (t) => {
  const work = tempDir(t);
  const dry = await runTool(t, ['--assembly-report', '--dry-run', '-m', 'sonnet'], { cwd: work });
  assert.equal(dry.code, 0, dry.err);
  assert.equal(dry.out, reportFileText({ model: 'sonnet' }));
  assert.equal(dry.err, NO_MODEL);
  assert.deepEqual(fs.readdirSync(work), []);

  const file = path.join(work, 'assembly-report.md');
  fs.writeFileSync(file, 'mine\n');
  const again = await runTool(t, ['--dry-run', '--assembly-report'], { cwd: work });
  assert.equal(again.code, 0, again.err);
  assert.equal(again.out, reportFileText({}));
  assert.equal(again.err, `${NO_MODEL}Note: the folder has a report already (${file}): a real run stops here and writes nothing.\n`);
  assert.equal(fs.readFileSync(file, 'utf8'), 'mine\n');
});

// ---- what it is filled in from ------------------------------------------------------------------

test('the saved settings fill the report, and an option wins over them', async (t) => {
  const home = await savedSettings(t);

  const plain = tempDir(t);
  await runTool(t, ['--assembly-report'], { cwd: plain, home });
  assert.equal(reportOf(plain), reportFileText({ aiTool: 'claude', model: 'opus5.5', effort: 'extra' }));

  const chosen = tempDir(t);
  const result = await runTool(t, ['--assembly-report', '-a', 'Copilot', '-e', 'xhigh', '--model='], { cwd: chosen, home });
  assert.equal(result.code, 0, result.err);
  assert.equal(reportOf(chosen), reportFileText({ aiTool: 'copilot', model: '', effort: 'extra' }));

  // Nothing is saved by the call.
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(home, 'settings.json'), 'utf8')), { aiTool: 'claude', model: 'opus5.5', effort: 'extra' });
});

test('the time limit is none unless --timeout gives another', async (t) => {
  for (const [given, line] of [[[], 'none'], [['--timeout', 'NONE'], 'none'], [['--timeout', '600'], '600'], [['--timeout=1.5'], '1.5']]) {
    const work = tempDir(t);
    const result = await runTool(t, ['--assembly-report', ...given], { cwd: work });
    assert.equal(result.code, 0, result.err);
    assert.match(reportOf(work), new RegExp(`^- timeout: ${line.replace('.', '\\.')}$`, 'm'), given.join(' '));
    assert.equal(parseReport(reportOf(work)).settings.timeout.value, line);
  }
});

test('an option the command cannot use is a wrong call, and nothing is written', async (t) => {
  const cases = [
    [['-a', 'hal'], /^listModeling: Unknown AI tool "hal"\. Use claude, codex, copilot or gemini\.\n$/],
    [['-e', 'heroic'], /^listModeling: Unknown effort "heroic"\. Use low, medium, high, extra or max\.\n$/],
    [['--timeout', 'soon'], /^listModeling: --timeout takes a number of seconds above 0, or none, not "soon"\.\n$/],
  ];
  for (const [given, message] of cases) {
    const work = tempDir(t);
    const result = await runTool(t, ['--assembly-report', ...given], { cwd: work });
    assert.equal(result.code, 2, given.join(' '));
    assert.match(result.err, message);
    assert.deepEqual(fs.readdirSync(work), [], given.join(' '));
  }
});

test('a saved setting the command cannot use is left out without a word', async (t) => {
  const home = tempDir(t);
  fs.writeFileSync(path.join(home, 'settings.json'), JSON.stringify({ aiTool: 'hal', model: 'sonnet', effort: 'heroic' }));
  const work = tempDir(t);
  const result = await runTool(t, ['--assembly-report'], { cwd: work, home });

  assert.equal(result.code, 0, result.err);
  assert.equal(result.err, NO_MODEL + written(''));
  assert.equal(reportOf(work), reportFileText({ model: 'sonnet' }));
});

// ---- the assembly and its parts --------------------------------------------------------------------

test('the assembly line: assembly.3dm when the folder holds it, else the only model, else nothing', async (t) => {
  const notListed = (name) => new RegExp(`^Note: the parts of ${name.replace('.', '\\.')} are not listed in the report: `);

  const named = tempDir(t);
  for (const name of ['Assembly.3dm', 'mount.3dm', 'notes.txt']) writeSample(named, name, 'not a real model');
  const first = await runTool(t, ['--assembly-report', '--dry-run'], { cwd: named });
  assert.match(first.out, /^- assembly: Assembly\.3dm$/m);
  assert.match(first.err, notListed('Assembly.3dm'));

  const only = tempDir(t);
  writeSample(only, 'desk display.3dm', 'not a real model');
  fs.mkdirSync(path.join(only, 'parts'));
  writeSample(only, 'parts/mount.3dm', 'not a real model');
  const second = await runTool(t, ['--assembly-report', '--dry-run'], { cwd: only });
  assert.match(second.out, /^- assembly: desk display\.3dm$/m);
  assert.equal(parseReport(second.out).settings.assembly.value, 'desk display.3dm');

  const several = tempDir(t);
  for (const name of ['mount.3dm', 'housing.3dm']) writeSample(several, name, 'not a real model');
  const third = await runTool(t, ['--assembly-report', '--dry-run'], { cwd: several });
  assert.match(third.out, /^- assembly:$/m);
  assert.match(third.out, /^\(\)-> No Rhino model was found in this folder\./m);
  assert.equal(third.err, 'Note: the folder holds 2 Rhino models and none is named assembly.3dm, so the assembly line of the report is left empty.\n');
});

test('the parts an assembly links are listed in a note, as they can be written in an entry', withRhino, async (t) => {
  const work = tempDir(t);
  const parts = ['3d-components/mount.3dm', '3d-components/housing.3dm', 'switch.3dm'];
  for (const part of parts) writeSample(work, part);
  fs.writeFileSync(
    path.join(work, 'assembly.3dm'),
    makeAssembly(rhino, [
      ...parts.map((part) => ({ block: path.basename(part), file: path.join(work, part) })),
      // The same file linked twice is named once, and a link whose file is gone is left out.
      { block: 'mount again', file: path.join(work, '3d-components', 'mount.3dm') },
      { block: 'gone', file: path.join(work, '3d-components', 'removed.3dm') },
    ]),
  );

  const result = await runTool(t, ['--assembly-report'], { cwd: work });
  assert.equal(result.code, 0, result.err);
  assert.equal(result.err, written(''));

  const text = reportOf(work);
  assert.equal(text, reportFileText({ assembly: 'assembly.3dm', parts }));
  assert.match(text, /^\(\)-> The parts of assembly\.3dm: 3d-components\/mount\.3dm, 3d-components\/housing\.3dm, switch\.3dm$/m);
  // The note is a note: the report has no entry yet, and nothing in it is a problem.
  assert.deepEqual(parseReport(text).entries, []);
  assert.deepEqual(parseReport(text).problems, []);
});

test('without the package that reads Rhino models the report is written, with a note that the parts are not listed', async (t) => {
  const work = tempDir(t);
  writeSample(work, 'assembly.3dm');
  const result = await runTool(t, ['--assembly-report'], {
    cwd: work,
    overrides: { importModule: async () => { throw Object.assign(new Error('not found'), { code: 'ERR_MODULE_NOT_FOUND' }); } },
  });

  assert.equal(result.code, 0, result.err);
  assert.match(
    result.err,
    /^Note: the parts of assembly\.3dm are not listed in the report: .*assembly\.3dm is a Rhino model, and reading one needs the package rhino3dm, which is not installed\. Run "npm install" in .* and try again\.\nThe report was written\./,
  );
  assert.equal(reportOf(work), reportFileText({ assembly: 'assembly.3dm' }));
});

// ---- what does not go with it ------------------------------------------------------------------------

test('options of other jobs are refused by name, and nothing is written', async (t) => {
  const cases = [
    [['plate.png'], 'an image'],
    [['a.png', '-i', 'b.png'], 'images'],
    [['--config', 'shelf'], '--config'],
    [['--assemble'], '--assemble'],
    [['-l', 'plate.md', '-p', 'A plate.'], '--list-file and --prompt'],
    [['--process', 'fdm', '--no-check', '--repair-rounds', '2'], '--process, --no-check and --repair-rounds'],
    [['--close'], '--close'],
    [['--resolve'], '--resolve'],
    [['--resolve', 'shelf'], '--resolve'],
  ];
  for (const [given, named] of cases) {
    const work = tempDir(t);
    // The option stands last, so that no word after it is taken as its folder.
    const result = await runTool(t, [...given, '--assembly-report'], { cwd: work });
    assert.equal(result.code, 2, given.join(' '));
    assert.equal(result.out, '');
    assert.equal(
      result.err,
      `listModeling: --assembly-report does not go with ${named}.\n` +
        `It takes a folder, and beside it only --ai-tool, --model, --effort, --timeout and --dry-run.\n${USAGE}`,
      given.join(' '),
    );
    assert.deepEqual(fs.readdirSync(work), [], given.join(' '));
  }
});

test('--run beside --assembly-report is refused too, and --new still wins over it', async (t) => {
  const work = tempDir(t);
  const withRun = await runTool(t, ['--assembly-report', '--run', 'bracket.md'], { cwd: work });
  assert.equal(withRun.code, 2);
  assert.match(withRun.err, /^listModeling: --assembly-report does not go with --run\.\n/);

  const withNew = await runTool(t, ['--new', 'shelf', '--assembly-report'], { cwd: work });
  assert.equal(withNew.code, 0, withNew.err);
  assert.equal(withNew.err, 'Warning: --assembly-report has no place in a prompt.md and is left out.\n');
  assert.deepEqual(fs.readdirSync(path.join(work, 'shelf')).sort(), ['img', 'prompt.md']);
});
