// Checks what a resolve run of one size kit (tests/resolve/sizing/<kit>) left behind: the order
// Rhino measured, the steps and their tries, the lists, the leave-outs, the fits, the timing
// lines, lines a kit wants in a list or in a prompt, and that no model changed. Each check prints one line, PASS or FAIL; the exit code is
// 1 when a check failed.
//
// Usage:
//   node tests/resolve/check-sizing.mjs <kit> <built kit folder> --hash <file>
//   node tests/resolve/check-sizing.mjs <kit> <built kit folder> --models <file> --calls <file> --code <exit code>

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const valueOf = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : null);
const [kit, built] = args;
const source = path.join(import.meta.dirname, 'sizing', kit);
const setup = JSON.parse(fs.readFileSync(path.join(source, 'kit.json'), 'utf8'));
const root = path.join(built, setup.model ?? '');
const reportFolder = path.join(built, setup.report ?? '');

// Every .3dm of the kit outside its records and backups, with its hash.
function modelHashes() {
  const found = {};
  const walk = (dir, prefix) => {
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      const shown = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.isDirectory()) {
        if (!['resolved', '.archive', '.backup'].includes(item.name)) walk(path.join(dir, item.name), shown);
      } else if (/\.3dm$/i.test(item.name)) {
        found[shown] = crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, item.name))).digest('hex');
      }
    }
  };
  walk(built, '');
  return found;
}

if (args.includes('--hash')) {
  const hashes = modelHashes();
  fs.writeFileSync(valueOf('--hash'), JSON.stringify(hashes, null, 1));
  console.log(`hashed ${Object.keys(hashes).length} models of ${kit}`);
  process.exit(0);
}

let failed = 0;
const check = (what, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${kit}: ${what}${ok || !detail ? '' : `: ${detail}`}`);
  if (!ok) failed += 1;
};

const records = fs.existsSync(path.join(root, 'resolved')) ? fs.readdirSync(path.join(root, 'resolved')).sort() : [];
const record = records.length > 0 ? fs.readFileSync(path.join(root, 'resolved', records.at(-1), 'resolution.md'), 'utf8') : '';
const calls = fs.existsSync(valueOf('--calls')) ? JSON.parse(fs.readFileSync(valueOf('--calls'), 'utf8')) : [];
const answer = (file) => fs.readFileSync(path.join(source, 'answers', file), 'utf8');
// The list an answer gives for a part.
const listIn = (file, part) => new RegExp(`<list part="${part.replace(/[.\\/]/g, '\\$&')}">\\n([\\s\\S]*?)\\n</list>`).exec(answer(file))?.[1];
const written = (name) => {
  const file = path.join(root, name);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
};
// The section of a step in the record.
const step = (number) => new RegExp(`\\n## Step ${number}: [^\\n]*\\n([\\s\\S]*?)(?=\\n## |$)`).exec(record)?.[1] ?? '';
const share = (outer, inner) => Number(new RegExp(`\\n {2}- parts/${outer}\\.3dm around parts/${inner}\\.3dm: ([\\d.]+)\\n`).exec(record)?.[1] ?? -1);

check(`the run ended with exit code ${setup.code ?? 0}`, Number(valueOf('--code')) === (setup.code ?? 0), `it was ${valueOf('--code')}`);
check('the run kept one record', records.length === 1, `${records.length} records`);
const models = JSON.parse(fs.readFileSync(valueOf('--models'), 'utf8'));
const now = modelHashes();
const changed = Object.keys(models).filter((name) => now[name] !== models[name]);
check('no model changed', changed.length === 0, changed.join(', '));
check(`the AI tool was asked ${setup.calls} times`, calls.length === setup.calls, `${calls.length} times`);
check('the record says how long Rhino and the AI worked, for the run and each step', /\n- time: Rhino worked \d+ (seconds?|minutes)/.test(record) && (record.match(/\n- time: Rhino \d+ /g) ?? []).length === setup.steps.length);

check(`the size order is ${setup.order}`, record.includes(`\n- size order: ${setup.order}\n`), /\n- size order: [^\n]*/.exec(record)?.[0]);
for (const [outer, inner] of setup.surrounds ?? []) {
  check(`Rhino measures ${outer} around ${inner}`, share(outer, inner) >= 0.5 && share(outer, inner) > share(inner, outer), `${share(outer, inner)} against ${share(inner, outer)}`);
}
for (const [outer, inner] of setup.notSurrounds ?? []) {
  check(`Rhino does not measure ${outer} around ${inner}`, share(outer, inner) >= 0 && !(share(outer, inner) >= 0.5 && share(outer, inner) > share(inner, outer)), `${share(outer, inner)} against ${share(inner, outer)}`);
}
setup.steps.forEach((wanted, index) => {
  const section = step(index + 1);
  check(`step ${index + 1} sizes ${wanted.part} (${wanted.material})`, record.includes(`\n## Step ${index + 1}: size ${wanted.part} (${wanted.material})\n`));
  check(`step ${index + 1}: ${wanted.outcome ?? 'done'}, after ${wanted.tries} ${wanted.tries === 1 ? 'try' : 'tries'}`, section.includes(`\n- outcome: ${wanted.outcome ?? 'done'}\n`) && section.includes(`\n- tries: ${wanted.tries}\n`));
  for (const line of wanted.recordLines ?? []) check(`step ${index + 1}: the record says "${line.trim()}"`, section.includes(line));
});
for (const [name, file, part] of setup.lists ?? []) {
  check(`${name} is the list ${file} gives for ${part}`, written(name) === `${listIn(file, part)}\n` || written(name) === listIn(file, part), written(name) === null ? 'not written' : 'it differs');
}
// Lines a kit wants in a list the run wrote, and in the prompt of a call by its number from 1.
const firstLine = (text) => text.trim().split('\n')[0];
for (const [name, line] of setup.listLines ?? []) check(`${name} holds "${firstLine(line)}"`, (written(name) ?? '').includes(line), written(name) === null ? 'not written' : 'it does not');
for (const [call, line] of setup.promptLines ?? []) check(`the prompt of call ${call} holds "${firstLine(line)}"`, (calls[call - 1]?.stdin ?? '').includes(line));
for (const line of setup.recordLines ?? []) check(`the record says "${line.trim()}"`, record.includes(line));
if (setup.report !== undefined) {
  const report = fs.readFileSync(path.join(reportFolder, 'assembly-report.md'), 'utf8');
  for (const line of setup.reportLines ?? []) check(`the report says "${line.trim()}"`, report.includes(line));
}
for (const name of setup.there ?? []) check(`${name} is there`, fs.existsSync(path.join(built, name)));
for (const name of setup.gone ?? []) check(`${name} is not there`, !fs.existsSync(path.join(built, name)));

console.log(`${kit}: ${failed === 0 ? 'every check passed' : `${failed} checks failed`}`);
process.exit(failed === 0 ? 0 : 1);
