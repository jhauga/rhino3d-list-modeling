// Builds the text that is sent to the AI tool in a resolve run: how to write the lists of
// an entry, the syntax reference and example lists, the texts on fits and on placing, the
// report and its goal, the entry, each part's starting list and what it builds of the part,
// the assembly and the parts as Rhino measured them, and the views.
//
// No path of this machine goes into the text but the place of the views and of the lists
// staged for the AI to open: a model is named by its file name, or by its path from the
// folder of the report.

import path from 'node:path';

import { plainLines } from './answer.mjs';
import { runError } from './errors.mjs';
import { onceEach } from './resolveAnswer.mjs';
import {
  ASSEMBLE_TEXTS, EXAMPLE_FILES, FIT_TEXT_FILE, HOW_FILES_ARRIVE, MADE_BY_LINES, MATERIALS_EXAMPLE_FILE, MATERIALS_LINES, MATERIALS_TEXT_FILE, TOOL_DIR, quoted, tidy, wrap,
} from './prompt.mjs';

/** The text that tells the AI how to write the lists of an entry. */
export const RESOLVE_TEXT_FILE = 'resolve.md';

/** The text on sizing a printed part, sent with the steps of a size loop only. */
export const SIZE_TEXT_FILE = 'size.md';

/** The text on placing parts with Import lines, sent when the assembly may change. */
export const PLACING_TEXT_FILE = ASSEMBLE_TEXTS.assembly.find((name) => name.endsWith('placing.md'));

// The placing text is written for Assemble, which stages every part beside its list. In a
// resolve run the parts stay where they are, so its rule of a file name without a folder
// gives way to the path the assembly section gives for each part.
const PLACING_FILE_RULE = /^- `Import: <file name>`,[^\n]*\n[^\n]*No folder, and no file that is not a part\.$/m;
const RESOLVE_PLACING_RULE =
  '- `Import: <path>`, the path the assembly section gives for the part\n' +
  '  ("an Import writes it as"), with its folders. No file that is not a part.';

/**
 * The placing text as a resolve prompt sends it: the rule on how an Import names a part is
 * the resolve run's own. A text whose rule is no longer found gets the resolve rule above it.
 *
 * @param {string} text the placing text, as `loadResolveReference` read it
 * @returns {string}
 */
export function placingForResolve(text) {
  if (PLACING_FILE_RULE.test(text)) return text.replace(PLACING_FILE_RULE, () => RESOLVE_PLACING_RULE);
  return `In this run, the rule for an Import line is:\n\n${RESOLVE_PLACING_RULE}\n\n${text}`;
}

/** What stands in a prompt that is only shown, where Rhino would have measured the models. */
export const FILLED_IN_BY_RHINO = '(Rhino fills this in during a real run)';

/** The last line of every resolve prompt. It repeats the rule for the answer. */
export const RESOLVE_CLOSING_LINE =
  'Answer with the tags of the guide: <said>, one <list part="..."> for each part you change, <fits> and <hand_steps>; ' +
  'or <cannot>why</cannot>. Nothing outside the tags is read.';

/** The last line of the prompt of a repair round. */
export const RESOLVE_REPAIR_CLOSING_LINE =
  'Write the lists again so that they pass the checks: keep what passed, and change what failed. ' +
  'Answer with every list of the entry again, whole, in the tags of the guide, and nothing outside them.';

/** The last line of the prompt after an answer gave up: the round that asks for another way. */
export const RESOLVE_GIVE_UP_CLOSING_LINE =
  'Take another way to make the change; do not repeat the way of the answer above. Give up only when no list can do it, ' +
  'and say what you tried. Answer in the tags of the guide, and nothing outside them.';

/** The line that leads the notes of a person in the prompt of a retry. */
export const PERSON_NOTES_LEAD =
  'A person wrote these notes after the last try. Follow what they ask. A way a person describes is one way among others: ' +
  'use it when the parts are like theirs, and choose another when it fits better.';

// What each captured view shows, by the name of its file.
const VIEW_WORDS = {
  'assembly-perspective': 'the assembly, in perspective',
  'assembly-top': 'the assembly, from the top',
  'assembly-front': 'the assembly, from the front',
  'assembly-right': 'the assembly, from the right',
  'master-perspective': 'the master alone, in perspective',
  'master-front': 'the master alone, from the front',
};

const AXES = ['x', 'y', 'z'];

/**
 * Reads the texts every resolve prompt is built from: how to write the lists, the syntax
 * reference, the example lists, the text on fits and fasteners, and the text on placing
 * parts. Each is sent as it is. With `materials`, the text on render materials is read too,
 * and its example list follows the others; without it neither file is opened.
 *
 * @param {{ fs: { readFileSync: Function }, toolDir?: string, materials?: boolean }} machine
 * @returns {{ resolve: string, syntax: string, examples: Array<{ name: string, text: string }>, fit: string, placing: string, size: string, materials?: string }}
 */
export function loadResolveReference({ fs, toolDir = TOOL_DIR, materials = false }) {
  const repository = path.resolve(toolDir, '..', '..');
  const read = (file, what) => {
    try {
      return tidy(fs.readFileSync(file, 'utf8')).replace(/\s+$/, '');
    } catch {
      throw runError(
        `${what} was not found: ${file}\n` +
          'listModeling reads it from the repository it is part of. Run the tool from a complete copy of the repository.',
      );
    }
  };
  return {
    resolve: read(path.join(toolDir, 'prompts', RESOLVE_TEXT_FILE), 'The text that tells the AI how to write the lists of an entry'),
    syntax: read(path.join(repository, 'docs', 'syntax.md'), 'The syntax reference'),
    examples: [...EXAMPLE_FILES, ...(materials ? [MATERIALS_EXAMPLE_FILE] : [])].map((name) => ({ name, text: read(path.join(repository, 'examples', name), `The example list ${name}`) })),
    fit: read(path.join(toolDir, 'prompts', FIT_TEXT_FILE), 'The text on fits and fasteners'),
    placing: read(path.join(toolDir, 'prompts', PLACING_TEXT_FILE), 'The text on placing parts'),
    size: read(path.join(toolDir, 'prompts', SIZE_TEXT_FILE), 'The text on sizing printed parts'),
    ...(materials ? { materials: read(path.join(toolDir, 'prompts', MATERIALS_TEXT_FILE), 'The text on render materials') } : {}),
  };
}

/**
 * Builds the prompt for one entry.
 *
 * Its parts, in order, each in a tag of its own: how to write the lists; the syntax
 * reference; the example lists; the text on fits; the text on render materials, when the
 * run makes them; the text on placing parts, when the
 * assembly may change; the whole report and its goal; the entry; each list the answer may
 * write, from where it starts; the lists of other parts staged for the AI to open; what
 * each starting list builds of its part; the assembly; the parts; the views; what this run
 * has done; for a retry the last try and the person's notes; the line on how the parts are
 * made; the line on render materials; and the closing line.
 *
 * @param {ResolveParts} parts
 * @returns {string}
 */
export function buildResolvePrompt(parts) {
  return `${[...sections(parts), RESOLVE_CLOSING_LINE].join('\n\n')}\n`;
}

/**
 * Builds the prompt of a repair round: everything the first prompt held, then what went
 * wrong, with numbers, and the answer that failed with a number before each line. The AI
 * starts fresh, so it is told all of it again.
 *
 * After an answer that gave up, the round asks for another way: `why_it_gave_up` takes the
 * place of `what_went_wrong`, and the closing line asks for another way.
 *
 * @param {ResolveParts & { answer: string, wrong: string[], gaveUp?: { reason: string, said: string[] } }} parts
 *   `answer` is the answer of the try before; `wrong` is what the checks found, one text for
 *   each thing; `gaveUp` is set when that answer gave up
 * @returns {string}
 */
export function buildResolveRepairPrompt(parts) {
  const gaveUp = parts.gaveUp ?? null;
  const failed = wrap(
    'answer_that_failed',
    `${gaveUp ? 'The answer that gave up' : 'The answer that failed the checks'}\n\n` +
      'Each line starts with its line number and a bar, to find a line by; they are not part of the answer. ' +
      'The line numbers of a list problem count from the first line of that list.\n\n' +
      numberedLines(parts.answer),
  );
  if (gaveUp) {
    const said = gaveUp.said.length > 0 ? gaveUp.said.map((line) => `- ${tidy(line).trim()}`).join('\n') : 'Nothing.';
    const why = wrap(
      'why_it_gave_up',
      `Why it gave up\n\n${tidy(gaveUp.reason).trim() || 'no reason given'}\n\nWhat it said before it gave up:\n\n${said}\n\n` +
        'No list was written: the parts are as the sections above show them.',
    );
    return `${[...sections(parts), failed, why, RESOLVE_GIVE_UP_CLOSING_LINE].join('\n\n')}\n`;
  }
  const wrong = wrap(
    'what_went_wrong',
    `What went wrong\n\n${parts.wrong.map((text) => tidy(text).trim()).join('\n\n')}\n\nNo list was written: the parts are as the sections above show them.`,
  );
  return `${[...sections(parts), failed, wrong, RESOLVE_REPAIR_CLOSING_LINE].join('\n\n')}\n`;
}

/**
 * A text with a number before each line, for the prompt of a repair round.
 *
 * @param {string} text
 * @returns {string}
 */
export function numberedLines(text) {
  const lines = plainLines(text).replace(/\s+$/, '').split('\n');
  const width = String(lines.length).length;
  return lines.map((line, index) => `${String(index + 1).padStart(width)} | ${line}`.trimEnd()).join('\n');
}

/**
 * How a model is written in a prompt: its path from the folder of the report with
 * forward slashes, or its file name alone when it lies elsewhere.
 *
 * @param {string} file a full path
 * @param {string} folder the folder of the report
 * @param {string} [platform]
 */
export function shownPath(file, folder, platform = process.platform) {
  const paths = platform === 'win32' ? path.win32 : path.posix;
  const relative = paths.relative(folder, file);
  if (relative === '' || relative.startsWith('..') || paths.isAbsolute(relative)) return paths.basename(file);
  return relative.split(paths.sep).join('/');
}

// ---- the sections --------------------------------------------------------------------------

function sections(parts) {
  const { reference, process = 'none' } = parts;
  const madeBy = MADE_BY_LINES[process];
  return [
    wrap('resolve_guide', reference.resolve),
    wrap('syntax_reference', reference.syntax),
    ...reference.examples.map((example) => wrap('example_list', example.text, ` file="${example.name}"`)),
    wrap('fit_guide', reference.fit),
    ...(reference.materials === undefined ? [] : [wrap('materials_guide', reference.materials)]),
    // A size step gets the text on sizing and the files of the 3d-printing skill.
    ...(isStep(parts) ? [wrap('size_guide', reference.size), ...skillSection(parts)] : []),
    ...(assemblyMayChange(parts) ? [wrap('placing_guide', placingForResolve(reference.placing))] : []),
    reportSection(parts),
    goalSection(parts),
    isStep(parts) ? stepSection(parts) : entrySection(parts),
    startingListsSection(parts),
    ...otherListsSection(parts),
    coverageSection(parts),
    assemblySection(parts),
    partsSection(parts),
    viewsSection(parts),
    ...doneSection(parts),
    ...retrySections(parts),
    ...(madeBy === undefined ? [] : [madeBy]),
    ...materialsLine(parts),
  ];
}

// A list that declares or sets a material, by the keys of those lines as the parser compares them.
const MATERIAL_LINE = /^\s*[-*+]\s*(?:(?:materials?|set[ _-]?material|layer[ _-]?material)\s*:|actions\s*:.*\bset[ _-]?material\b)/im;

// The line on render materials: wanted when the run makes them, none otherwise. A run that
// makes none says nothing when a list it starts from has materials: asked for none, the AI
// would take them out of a list a person gave them.
function materialsLine(parts) {
  if (parts.reference.materials !== undefined) return [MATERIALS_LINES.wanted];
  const kept = Object.values(parts.starting ?? {}).some((start) => MATERIAL_LINE.test(start?.text ?? ''));
  return kept ? [] : [MATERIALS_LINES.none];
}

/**
 * Whether an entry may change the assembly: it adds a part, names the assembly among its
 * affected parts, leaves them unknown, or starts in a part the assembly does not hold.
 *
 * @param {ResolveParts} parts
 */
export function assemblyMayChange(parts) {
  const { entry } = parts;
  if ((entry.affected?.adds ?? []).length > 0 || entry.affected?.kind === 'unknown') return true;
  if ((entry.parts ?? []).some((part) => samePath(part.path, parts.assemblyPath, parts))) return true;
  return parts.masterOutside === true;
}

function reportSection(parts) {
  const { report } = parts;
  const yours = isStep(parts)
    ? 'Only one step of its size loop is yours: the part the step section names. The entries and the other parts are done in steps of their own.'
    : 'Only one entry of it is yours: the one after this report. The others are done in steps of their own.';
  return wrap(
    'report',
    `The whole report, for context\n\n${yours}\n\n${tidy(report.text).replace(/\s+$/, '')}`,
    ` file="${report.fileName}"`,
  );
}

function goalSection(parts) {
  const lines = ['The goal of the report', ''];
  lines.push(parts.goal ? tidy(parts.goal).trim() : 'The report names no goal: the parts must still fit the parts they touch.');
  lines.push('');
  const printed = parts.printed;
  if (!printed || (printed.parts.length === 0 && !printed.none)) {
    lines.push(
      'The report does not say which parts are printed. Decide it from their names and say so in <said>: a bought part keeps its ' +
        'true size; a part you change is taken as printed in PLA.',
    );
  } else if (printed.parts.length === 0) {
    lines.push('No part is printed: every part is bought and keeps its true size.');
  } else {
    lines.push('Printed parts, with their material:', ...printed.parts.map((part) => `- ${part.written}: ${part.material}`));
    lines.push('Every other part is bought and keeps its true size.');
  }
  return wrap('goal', lines.join('\n'));
}

function entrySection(parts) {
  const { entry, total } = parts;
  const show = (file) => shownPath(file, parts.reportFolder, parts.platform);
  const lines = ['The entry to resolve', ''];

  lines.push(`Entry ${entry.number} of ${total}${entry.section === '' ? '' : `, in the section ${quoted(entry.section)}`}.`);
  lines.push(`Master: ${entry.masterPath ? show(entry.masterPath) : entry.master.written}`);
  if (parts.masterOutside) lines.push('The assembly does not place the master yet: the entry adds it.');

  const named = entry.parts ?? [];
  if (entry.affected.kind === 'unknown') {
    lines.push('Affected parts: not known. Look through the parts of the assembly, and change the ones that must follow the master.');
  } else if (named.length > 0) {
    lines.push(`Affected parts: ${named.map((part) => show(part.path ?? part.written)).join(', ')}.`);
  } else {
    lines.push(`Affected parts: none${entry.affected.written ? '' : ' are written, which means none'}. Change the master only.`);
  }
  for (const add of entry.affected.adds) {
    const file = /\.3dm$/i.test(add.words.trim());
    lines.push(
      `A new part: ${add.words}. Give it a list of its own${file ? '' : ', with a new .3dm file name of your choosing in the part of the list tag'}, and an assembly list that places it.`,
    );
  }

  const lists = parts.changeable.map(show);
  lines.push(`Lists you may write: ${lists.join(', ')}${assemblyMayChange(parts) ? `, and the assembly, ${show(parts.assemblyPath)}` : ''}.`);
  if (parts.newPartFolder) lines.push(`A new part goes ${newPartPlace(parts)}.`);
  lines.push(IMPORT_PATH_RULE);
  if (assemblyMayChange(parts)) lines.push(assemblyImportWords(parts));

  lines.push('', 'The entry, word for word:', '', tidy(entry.text).replace(/\s+$/, ''));
  return wrap('entry', lines.join('\n'));
}

/** The line of the entry section on where the Import paths of a list start. */
export const IMPORT_PATH_RULE =
  'A person pastes each list into the model it is for, so the Import paths of a list start at the folder of that model, ' +
  'not at the folder of the report: in the list of a part, write a frozen copy as the coverage gives it; ' +
  'in the assembly list, write a part as the assembly section gives it.';

// Where the Import paths of the assembly list start, in words, and how a new part is written there.
function assemblyImportWords(parts) {
  const paths = pathsOf(parts);
  const relative = paths.relative(parts.reportFolder, paths.dirname(parts.assemblyPath));
  if (relative === '') {
    return 'The assembly lies in the folder of the report, so an Import of the assembly list writes a part, a new one too, by its path from the folder of the report.';
  }
  const where = relative.startsWith('..') || paths.isAbsolute(relative) ? 'outside the folder of the report' : `in ${relative.split(paths.sep).join('/')}/`;
  return `The assembly lies ${where}, so an Import of the assembly list writes a part, a new one too, by its path from the folder of the assembly.`;
}

// Where a new part goes, in words: a folder under the folder of the report, that folder
// itself, or beside the master when nothing else is known.
function newPartPlace(parts) {
  const paths = pathsOf(parts);
  const relative = paths.relative(parts.reportFolder, parts.newPartFolder);
  if (relative === '') return 'in the folder of the report';
  if (relative.startsWith('..') || paths.isAbsolute(relative)) return 'beside the master';
  return `in ${relative.split(paths.sep).join('/')}/, beside the master`;
}

const SOURCE_WORDS = {
  report: 'the list the report names on a "list:" line',
  embedded: 'the list the part carries',
  earlier: 'the list an earlier entry of this run wrote; the part is taken as it builds',
  none: 'none',
};

function startingListsSection(parts) {
  const show = (file) => shownPath(file, parts.reportFolder, parts.platform);
  if (!parts.starting) return wrap('starting_lists', `The lists you start from\n\n${FILLED_IN_BY_RHINO}`);
  const lines = ['The lists you start from', ''];
  lines.push('Each part you may change, with the list it starts from. Write each one again, whole, with the change.');
  for (const file of parts.changeable) {
    const start = parts.starting[file] ?? { source: 'none', text: '' };
    const part = parts.survey?.parts?.[file];
    lines.push('', `Part ${show(file)}`);
    if (part && !part.problem) lines.push(`Units: ${part.units}. Absolute tolerance: ${number(part.tolerance)}.`);
    if (start.source === 'none' || !start.text.trim()) {
      lines.push('Starting list: none. Write the list from the numbers of the parts section and the views.');
      continue;
    }
    const text = tidy(start.text).replace(/\s+$/, '');
    lines.push(`Starting list: ${SOURCE_WORDS[start.source] ?? start.source}, ${text.split('\n').length} lines:`, '');
    lines.push(`<starting_list part="${show(file)}">`, text, '</starting_list>');
  }
  return wrap('starting_lists', lines.join('\n'));
}

// Whether the prompt is for a step of a size loop.
function isStep(parts) {
  return parts.entry?.kind === 'step';
}

// The files of the 3d-printing skill, staged for the AI to read.
function skillSection(parts) {
  const staged = parts.skillFiles ?? [];
  if (staged.length === 0) return [];
  const lines = ['The files of the 3d-printing skill', '', 'To read before you size the part, as the size guide says:', HOW_FILES_ARRIVE[parts.files ?? 'open'](staged.length === 1), ''];
  for (const one of staged) lines.push(`  File: ${one.file} (${one.name})`);
  return [wrap('skill_files', lines.join('\n'))];
}

// The step of a size loop to do: the part, what it may change, and the step's own words.
function stepSection(parts) {
  const { entry } = parts;
  const show = (file) => shownPath(file, parts.reportFolder, parts.platform);
  const lines = ['The step to do', ''];
  lines.push(`Step ${entry.step.number} of ${entry.step.total} of the size loop.`);
  lines.push(`Part to size: ${show(entry.masterPath)} (${entry.step.part.material})`);
  const named = entry.parts ?? [];
  lines.push(named.length > 0 ? `Printed parts it touches, which you may change too: ${named.map((part) => show(part.path)).join(', ')}.` : 'It touches no other printed part: change this part only.');
  lines.push(`Lists you may write: ${parts.changeable.map(show).join(', ')}.`);
  lines.push(IMPORT_PATH_RULE);
  lines.push('', 'The step:', '', tidy(entry.text).replace(/\s+$/, ''));
  return wrap('step', lines.join('\n'));
}

function otherListsSection(parts) {
  const staged = parts.otherLists ?? [];
  if (staged.length === 0) return [];
  const lines = ['The lists of the other parts', '', 'To read when a change reaches them, not to write again:', HOW_FILES_ARRIVE[parts.files ?? 'open'](staged.length === 1), ''];
  for (const list of staged) lines.push(`  File: ${list.file} (the list of ${list.part})`);
  return [wrap('other_lists', lines.join('\n'))];
}

const STATUS_WORDS = {
  same: 'built the same',
  different: 'built differently',
  extra: 'built, but the part does not have it',
  'not built': 'not built',
};

function coverageSection(parts) {
  const show = (file) => shownPath(file, parts.reportFolder, parts.platform);
  if (!parts.survey) return wrap('coverage', `What each starting list builds of its part\n\n${FILLED_IN_BY_RHINO}`);
  const lines = ['What each starting list builds of its part', ''];
  lines.push(
    'Each list was built in Rhino, out of sight, and its objects matched with the part\'s by layer and name, then by place. ' +
      'Extents: how far the boxes are apart. Volume: the change from the part\'s. Surface: the largest distance between the two ' +
      'surfaces. In the part\'s units.',
  );
  for (const file of parts.changeable) {
    const coverage = parts.coverage?.[file] ?? parts.survey.parts?.[file]?.coverage;
    lines.push('', `Part ${show(file)}`);
    if (!coverage) {
      lines.push('No starting list, so nothing was built.');
      continue;
    }
    const build = coverage.build ?? {};
    for (const error of onceEach(build.errors ?? [])) lines.push(`- the list did not build cleanly: ${error}`);
    const compare = coverage.compare;
    if (!compare) continue;
    for (const object of compare.objects) lines.push(coverageLine(object));
    for (const frozen of (parts.frozen ?? {})[file] ?? []) {
      lines.push(
        `- its frozen copy, if you cannot rebuild ${frozen.object}: an Import of ${frozen.path} (written beside the part, ` +
          `so the path starts at the part's folder), which lands where it is with ` +
          `"- position: ${frozen.position}" and "- z-position: ${frozen.z}"${frozen.units ? `, in a list of ${frozen.units}` : ''}`,
      );
    }
  }
  return wrap('coverage', lines.join('\n'));
}

function coverageLine(object) {
  const side = object.part ?? object.built;
  const named = `${quoted(side.layer ?? '')}${side.name ? ` ${quoted(side.name)}` : ''}`;
  const count = object.count > 1 ? `${object.count} objects ` : '';
  const words = STATUS_WORDS[object.status] ?? object.status;
  if (object.status === 'same' || object.status === 'different') {
    const numbers = [`extents ${number(object.extents)}`];
    if (object.volumeChange !== null && object.volumeChange !== undefined) numbers.push(`volume ${number(object.volumeChange * 100, 2)}%`);
    if (object.surface !== null && object.surface !== undefined) numbers.push(`surface ${number(object.surface)}`);
    return `- ${count}${named}: ${words} (${numbers.join(', ')})`;
  }
  return `- ${count}${named}: ${words}${side.box ? `, box ${boxText(side.box)}` : ''}`;
}

function assemblySection(parts) {
  const { survey, assemblyPath } = parts;
  if (!survey) return wrap('assembly', `The assembly\n\n${FILLED_IN_BY_RHINO}`);
  const assembly = survey.assembly;
  const show = (file) => shownPath(file, parts.reportFolder, parts.platform);

  const lines = [
    'The assembly',
    '',
    `File: ${show(assemblyPath)}`,
    `Units: ${assembly.units}. Absolute tolerance: ${number(assembly.tolerance)}.`,
    '',
    assembly.placements.length === 1
      ? 'It places 1 part. The box is the box around the part where it sits, in the coordinates of the assembly. ' +
        'The placement is the first three rows of the transform that takes the coordinates of the part to those of the assembly.'
      : `It places ${assembly.placements.length} parts. A box is the box around a part where it sits, in the coordinates of the assembly. ` +
        'A placement is the first three rows of the transform that takes the coordinates of a part to those of the assembly.',
  ];

  assembly.placements.forEach((placement, index) => {
    const named = placement.name === '' ? 'no name' : `name ${quoted(placement.name)}`;
    lines.push('', `${index + 1}. ${placement.block}, layer ${quoted(placement.layer)}, ${named}`);
    if (placement.linked === false || !placement.file) lines.push('   a block kept inside the assembly, not a file');
    else {
      const imported = `; an Import writes it as ${importPath(placement.file, pathsOf(parts).dirname(assemblyPath), parts)}`;
      lines.push(`   file: ${show(placement.file)} (${changeable(placement.file, parts) ? 'you may write its list' : 'read only'})${imported}`);
    }
    if (placement.box) lines.push(`   box: ${boxText(placement.box)}`);
    lines.push(`   placement: ${placement.xform.map((row) => `[${row.map((value) => number(value, 6)).join(', ')}]`).join(' ')}`);
  });

  const own = assembly.objects ?? [];
  if (own.length > 0) {
    lines.push('', own.length === 1 ? 'One object is kept in the assembly itself:' : `${own.length} objects are kept in the assembly itself:`);
    own.forEach((object, index) => lines.push('', ...objectLines(object, index + 1)));
  }
  if (assembly.list) lines.push('', `The assembly carries a list of ${assembly.list.split('\n').length} lines, the one an assembly list starts from.`);
  return wrap('assembly', lines.join('\n'));
}

function partsSection(parts) {
  if (!parts.survey) return wrap('parts', `The parts of this entry\n\n${FILLED_IN_BY_RHINO}`);
  const show = (file) => shownPath(file, parts.reportFolder, parts.platform);
  const files = Object.keys(parts.survey.parts ?? {});
  const lines = ['The parts of this entry', ''];
  lines.push(
    files.length === 0
      ? 'No part was measured for this entry.'
      : 'Each part below is in its own coordinates and its own units. The numbers were measured in Rhino and are exact. ' +
          'A round face is a hole when the solid is around it, and an outside when the solid is inside it.',
  );

  files.forEach((file, index) => {
    const part = parts.survey.parts[file];
    lines.push('', `Part ${index + 1}: ${show(file)} (${changeable(file, parts) ? 'you may write its list' : 'read only'})`);
    if (part.problem) {
      lines.push(`  It could not be measured: ${part.problem}.`);
      return;
    }
    lines.push(`Units: ${part.units}. Absolute tolerance: ${number(part.tolerance)}.`);
    if (part.layers?.length > 0) lines.push(`Layers: ${part.layers.map((layer) => `${quoted(layer.path)} (${layer.objects})`).join(', ')}`);
    if (part.materials) lines.push(...materialLines(part.materials));
    const solids = part.solids === 1 ? '1 is a closed solid' : `${part.solids} are closed solids`;
    lines.push(`Objects: ${part.count}, of which ${solids}${part.more > 0 ? `; the ${part.objects.length} largest are listed` : ''}`);
    part.objects.forEach((object, position) => lines.push('', ...objectLines(object, position + 1)));
  });
  return wrap('parts', lines.join('\n'));
}

// The values of a Physically Based material, in the order a list writes them.
const MATERIAL_VALUES = ['color', 'metallic', 'roughness', 'opacity', 'ior', 'clearcoat', 'emission'];

// The render materials of a part, which the survey tells in a run that makes materials: each
// with its values when it is Physically Based, the layers that have one, and the objects
// that have one of their own.
function materialLines(materials) {
  const list = materials.list ?? [];
  if (list.length === 0) return ['Render materials: none.'];
  const lines = [`Render materials: ${list.length}, as the model has them now.`];
  for (const material of list) {
    const values = MATERIAL_VALUES.filter((key) => material.values?.[key] !== undefined).map((key) => {
      const value = material.values[key];
      return `${key} ${typeof value === 'number' ? number(value, 4) : value}`;
    });
    lines.push(`- ${quoted(material.name)}: ${values.length > 0 ? values.join(', ') : `${material.type || 'a type that is not known'}, with no values to copy`}`);
  }
  for (const layer of materials.layers ?? []) lines.push(`- the layer ${quoted(layer.path)} has ${quoted(layer.material)}`);
  const own = (materials.objects ?? []).map((object) => `- an object on ${quoted(object.layer)}${object.name ? ` named ${quoted(object.name)}` : ''} has ${quoted(object.material)} of its own`);
  return [...lines, ...onceEach(own)];
}

function viewsSection(parts) {
  if (!parts.survey) return wrap('views', `Views\n\n${FILLED_IN_BY_RHINO}`);
  const views = [...(parts.survey.views ?? []), ...(parts.extraViews ?? [])];
  if (views.length === 0) return wrap('views', 'Views\n\nNo picture of the models could be made. Work from the numbers above.');
  const paths = pathsOf(parts);
  const lines = ['Views', '', `The ${views.length === 1 ? 'picture shows' : `${views.length} pictures show`} the models, shaded.`];
  lines.push(HOW_FILES_ARRIVE[parts.files ?? 'open'](views.length === 1));
  lines.push('');
  for (const view of views) {
    const fileName = paths.basename(view);
    const name = parts.files === 'at-names' ? `@${fileName}` : parts.files === 'attached' ? fileName : view;
    const stem = fileName.replace(/\.png$/i, '');
    const words = VIEW_WORDS[stem] ?? (stem.includes('-beside-') ? 'the part on the left, what the list built on the right' : undefined);
    lines.push(`  File: ${name}${words ? ` (${words})` : ''}`);
  }
  return wrap('views', lines.join('\n'));
}

function doneSection(parts) {
  const done = parts.done ?? [];
  if (done.length === 0) return [];
  return [wrap('done_in_this_run', `Done earlier in this run\n\nThese entries wrote their lists; the lists above start from them.\n\n${done.map((line) => `- ${line}`).join('\n')}`)];
}

// ---- a retry: the last try, the person's notes, the entries they name, what changed -------------

function retrySections(parts) {
  const retry = parts.retry;
  if (!retry) return [];
  const sections = [wrap('earlier_try', earlierTryText(retry)), wrap('person_notes', personNotesText(retry, parts))];
  if (retry.named.length > 0) sections.push(wrap('named_entries', retry.named.map(namedEntryText).join('\n\n')));
  sections.push(wrap('changed_since', changedText(retry)));
  return sections;
}

function earlierTryText(retry) {
  const when = retry.started ? `It was made on ${retry.started} (${retry.record}).` : `It is in ${retry.record}.`;
  const lines = ['The last try of this entry', '', `${when} Outcome: ${retry.outcome}${retry.reason ? ` (${retry.reason})` : ''}.`];
  lines.push(retry.said.length > 0 ? `What it said:\n${retry.said.map((line) => `- ${line}`).join('\n')}` : 'It said nothing.');
  lines.push('This approach did not work. Do not repeat it unless the notes say to.');
  const checks = retry.checks ?? [];
  if (checks.length > 0) lines.push('', 'What its checks said:', ...checks.map((check) => `- ${check}`));
  if (retry.wrong) {
    const title = retry.wrong.title || 'what went wrong';
    lines.push('', `Its round ${retry.wrong.try}, ${title}:`, '', tidy(retry.wrong.text).replace(/\s+$/, ''));
  }
  for (const list of retry.lists ?? []) {
    lines.push('', `Its list of ${list.part} (from ${list.name}):`, '', `<earlier_list part="${list.part}">`, tidy(list.text).replace(/\s+$/, ''), '</earlier_list>');
  }
  if ((retry.lists ?? []).length === 0 && retry.script) {
    lines.push('', `An earlier script, ${retry.scriptName}, from a version that edited parts, with a line number and a bar before each line:`, '', numberedLines(retry.script));
  } else if ((retry.lists ?? []).length === 0) {
    lines.push('', 'Its lists are not in the record.');
  }
  return lines.join('\n');
}

function personNotesText(retry, parts) {
  const lines = ['Notes a person wrote after the last try', '', PERSON_NOTES_LEAD, ''];
  if (retry.notes.length === 0) lines.push('The person asked for a retry and wrote nothing else.');
  for (const note of retry.notes) {
    const indent = '  '.repeat(note.depth);
    const [first, ...more] = note.text.split('\n');
    lines.push(`${indent}- ${first}`, ...more.map((line) => `${indent}  ${line}`));
  }
  for (const history of retry.histories) lines.push('', `How the person worked by hand: "${history.heading}"`, '', ...history.lines);
  for (const anchor of retry.missingHistories ?? []) lines.push('', `A note links "#${anchor}", which is no heading under "## User Resolved" of the record.`);

  const pictures = retry.pictureFiles ?? [];
  if (pictures.length > 0) {
    lines.push('', `Pictures the person took (${pictures.length}), which show how the models looked then:`);
    lines.push(HOW_FILES_ARRIVE[parts.files ?? 'open'](pictures.length === 1));
    lines.push('');
    for (const picture of pictures) lines.push(`  File: ${picture.file} (${picture.words})`);
  }
  return lines.join('\n');
}

function namedEntryText(entry) {
  const lines = [`Entry ${entry.number}, which the notes name: ${entry.master}${entry.issues[0] ? `, "${entry.issues[0]}"` : ''}`, ''];
  lines.push(`Outcome: ${entry.outcome}${entry.reason ? ` (${entry.reason})` : ''}.`);
  if (entry.said.length > 0) lines.push(`What it said:\n${entry.said.map((line) => `- ${line}`).join('\n')}`);
  for (const list of entry.lists ?? []) {
    lines.push('', `Its list of ${list.part} (from ${list.name}):`, '', `<earlier_list part="${list.part}">`, tidy(list.text).replace(/\s+$/, ''), '</earlier_list>');
  }
  if ((entry.lists ?? []).length === 0 && entry.script) lines.push('', `An earlier script, ${entry.scriptName}, from a version that edited parts:`, '', numberedLines(entry.script));
  return lines.join('\n');
}

function changedText(retry) {
  const lines = ['What changed in the parts since the last try began', ''];
  if (retry.changes === undefined) {
    lines.push(FILLED_IN_BY_RHINO);
    return lines.join('\n');
  }
  if (retry.changes === null) {
    lines.push('The last try kept no measurements of the parts, so what changed since is not known: compare the parts above with what the notes say.');
    return lines.join('\n');
  }
  if (retry.changes.length === 0) {
    lines.push('Nothing: the objects of the parts are as they were when the last try began.');
    return lines.join('\n');
  }
  const named = (object) => `${object.id}, layer ${quoted(object.layer ?? '')}, ${object.name ? `name ${quoted(object.name)}` : 'no name'}`;
  for (const change of retry.changes) {
    lines.push(`${change.part}:`);
    for (const object of change.added) lines.push(`- new: ${named(object)}${object.box ? `, box ${boxText(object.box)}` : ''}`);
    for (const { before, now } of change.changed) {
      lines.push(`- changed: ${named(now)}${before.box && now.box ? `, box before ${boxText(before.box)} and now ${boxText(now.box)}` : ''}`);
    }
    for (const object of change.gone) lines.push(`- gone: ${named(object)}`);
    lines.push('');
  }
  return lines.join('\n').trimEnd();
}

// ---- one object -------------------------------------------------------------------------------

const KIND_WORDS = {
  brep: ['closed solid (brep)', 'open surface (brep)'],
  extrusion: ['closed solid (extrusion)', 'open extrusion'],
  mesh: ['closed mesh', 'open mesh'],
  subd: ['closed SubD', 'open SubD'],
};

function objectLines(object, position) {
  const words = KIND_WORDS[object.kind]?.[object.closed ? 0 : 1] ?? (object.kind === 'block' ? `block ${quoted(object.block ?? '')}` : object.kind);
  const named = object.name === '' ? 'no name' : `name ${quoted(object.name)}`;
  const state = [object.hidden ? 'hidden' : null, object.locked ? 'locked' : null].filter(Boolean);
  const lines = [`${position}. ${words}, layer ${quoted(object.layer)}, ${named}${state.length > 0 ? `, ${state.join(' and ')}` : ''}`];
  if (object.box) lines.push(`   box: ${boxText(object.box)}`);

  const facts = [];
  if (typeof object.volume === 'number') facts.push(`volume ${number(object.volume, 6)}`);
  if (typeof object.faces === 'number') facts.push(`${object.faces} ${object.faces === 1 ? 'face' : 'faces'}`);
  if (facts.length > 0) lines.push(`   ${facts.join(', ')}`);

  const rounds = (object.rounds ?? []).map(
    (round) => `${round.faces} ${round.hole ? (round.faces === 1 ? 'hole face' : 'hole faces') : round.faces === 1 ? 'outside face' : 'outside faces'} of radius ${number(round.radius)} ${along(round.axis)}`,
  );
  if (rounds.length > 0) lines.push(`   round faces: ${rounds.join('; ')}`);
  return lines;
}

function along(axis) {
  const index = axis.findIndex((value) => Math.abs(Math.abs(value) - 1) < 1e-4);
  return index === -1 ? `along (${axis.map((value) => number(value, 4)).join(', ')})` : `along ${AXES[index]}`;
}

function boxText([min, max]) {
  const size = max.map((value, axis) => value - min[axis]);
  return `${AXES.map((axis, index) => `${axis} ${number(min[index])} to ${number(max[index])}`).join(', ')}  (size ${size.map((value) => number(value)).join(' x ')})`;
}

// A number rounded to five decimals, or to as many as given, without trailing zeros.
function number(value, decimals = 5) {
  const rounded = Number(Number(value).toFixed(decimals));
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

// A file as an Import line of a list writes it: its path from the folder of the list's model,
// where a pasted list starts its paths. A file on another drive keeps its full path.
function importPath(file, folder, parts) {
  const paths = pathsOf(parts);
  const relative = paths.relative(folder, file);
  return paths.isAbsolute(relative) ? file : relative.split(paths.sep).join('/');
}

function pathsOf(parts) {
  return (parts.platform ?? process.platform) === 'win32' ? path.win32 : path.posix;
}

function changeable(file, parts) {
  return parts.changeable.some((other) => samePath(other, file, parts));
}

function samePath(first, second, parts) {
  if (!first || !second) return false;
  const paths = pathsOf(parts);
  const fold = (file) => ((parts.platform ?? process.platform) === 'linux' ? paths.resolve(file) : paths.resolve(file).toLowerCase());
  return fold(first) === fold(second);
}

/**
 * @typedef {object} ResolveParts
 * @property {ReturnType<typeof loadResolveReference>} reference
 * @property {string} reportFolder the folder of the report, which models are named from
 * @property {{ fileName: string, text: string }} report the report as it is written
 * @property {string} [goal] the report's goal
 * @property {{ parts: Array<{ written: string, material: string }>, none: boolean } | undefined} [printed] its printed parts
 * @property {object} entry one entry as `findPaths` returns it: with `masterPath` and `parts`
 * @property {number} total how many entries the report has
 * @property {string} assemblyPath the assembly's model
 * @property {boolean} [masterOutside] the assembly does not place the master yet
 * @property {object | null} survey what the script in Rhino answered to a survey:
 *   `assembly`, `parts` by path (each with its `list` and `coverage`), and `views`; null for
 *   a prompt that is only shown, which then says where Rhino would fill it in
 * @property {string[]} changeable the parts whose lists the answer may write, the master first
 * @property {Record<string, { source: string, text: string }> | null} [starting] each changeable
 *   part's starting list; null for a prompt that is only shown
 * @property {Record<string, object>} [coverage] what a starting list builds of its part, when
 *   it is not the survey's (a list an earlier entry wrote)
 * @property {Record<string, Array<{ object: string, path: string, position: string, z: string, units?: string }>>} [frozen]
 *   for each part, the frozen copies the answer may import
 * @property {Array<{ part: string, file: string }>} [otherLists] lists of other parts staged for the AI
 * @property {string[]} [extraViews] pictures beside the survey's: a built part beside the part
 * @property {string} [newPartFolder] where a new part goes
 * @property {'open' | 'attached' | 'at-names'} [files] how the AI tool takes the files
 * @property {string[]} [done] one line for each entry this run has resolved already
 * @property {'fdm' | 'resin' | 'none'} [process] how the parts are made
 * @property {object} [retry] for an entry a person asked to try again: what `retryContext`
 *   of resolveNotes.mjs gives, with `pictureFiles` and `changes`
 * @property {string} [platform]
 */
