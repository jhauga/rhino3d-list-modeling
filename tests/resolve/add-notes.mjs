// Writes a person's notes into the newest record of a resolve run of the stand-in example,
// as a person would after the run: the bullets of each "## Entry N" section of
// tests/resolve/electronics/notes/notes.md go under the outcome line of entry N, nested two
// spaces; its "## User Resolved" section goes at the end of the record; its pictures are
// copied into img/ beside the record.
//
// Usage: node tests/resolve/add-notes.mjs <built folder>
// Prints one line for each thing it wrote. The exit code is 1 when an entry of the notes is
// not in the record.

import fs from 'node:fs';
import path from 'node:path';

const here = import.meta.dirname;
const notesFolder = path.join(here, 'electronics', 'notes');
const built = process.argv[2];
if (!built) {
  console.log('Usage: node tests/resolve/add-notes.mjs <built folder>');
  process.exit(2);
}

const stamps = fs
  .readdirSync(path.join(built, 'resolved'), { withFileTypes: true })
  .filter((item) => item.isDirectory())
  .map((item) => item.name)
  .sort();
if (stamps.length === 0) {
  console.log('add-notes: the folder has no record');
  process.exit(1);
}
const recordFolder = path.join(built, 'resolved', stamps.at(-1));
const recordFile = path.join(recordFolder, 'resolution.md');

// The sections of the notes: "## Entry N" with its lines, and "## User Resolved".
const notes = fs.readFileSync(path.join(notesFolder, 'notes.md'), 'utf8').replace(/\r\n/g, '\n');
const byEntry = new Map();
let userResolved = '';
let current = null;
for (const line of notes.split('\n')) {
  const entry = /^## Entry (\d+)\s*$/.exec(line);
  if (entry) {
    current = [];
    byEntry.set(Number(entry[1]), current);
    continue;
  }
  if (/^## User Resolved\s*$/.test(line)) {
    current = null;
    userResolved = notes.slice(notes.indexOf(line));
    break;
  }
  if (/^#/.test(line)) {
    current = null;
    continue;
  }
  if (current !== null && line.trim() !== '') current.push(line);
}

let lines = fs.readFileSync(recordFile, 'utf8').replace(/\r\n/g, '\n').split('\n');
let missing = 0;
for (const [number, added] of byEntry) {
  const heading = lines.findIndex((line) => line.startsWith(`## Entry ${number}: `));
  const outcome = heading === -1 ? -1 : lines.findIndex((line, index) => index > heading && line.startsWith('- outcome: '));
  const next = heading === -1 ? -1 : lines.findIndex((line, index) => index > heading && line.startsWith('## '));
  if (outcome === -1 || (next !== -1 && outcome > next)) {
    console.log(`add-notes: entry ${number} or its outcome line is not in ${recordFile}`);
    missing += 1;
    continue;
  }
  lines.splice(outcome + 1, 0, ...added.map((line) => `  ${line}`));
  console.log(`add-notes: ${added.length} lines under the outcome of entry ${number}`);
}
let text = lines.join('\n').replace(/\n+$/, '\n');
if (userResolved !== '') {
  text = `${text}\n${userResolved.replace(/\n+$/, '\n')}`;
  console.log('add-notes: a "## User Resolved" section at the end');
}
fs.writeFileSync(recordFile, text, 'utf8');

const images = path.join(notesFolder, 'img');
if (fs.existsSync(images)) {
  fs.mkdirSync(path.join(recordFolder, 'img'), { recursive: true });
  for (const name of fs.readdirSync(images)) {
    fs.copyFileSync(path.join(images, name), path.join(recordFolder, 'img', name));
    console.log(`add-notes: img/${name} beside the record`);
  }
}
process.exit(missing === 0 ? 0 : 1);
