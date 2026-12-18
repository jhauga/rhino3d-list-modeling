// Builds the text that is sent to the AI tool in a resolve run: how to write a script, the
// text on fits, the assembly and the parts as Rhino measured them, the views, the report,
// and the one entry to resolve.
//
// No path of this machine goes into the text but the place of the views, where the AI
// tool opens them itself: a model is named by its file name, or by its path from the
// folder of the report.

import path from 'node:path';

import { runError } from './errors.mjs';
import { FIT_TEXT_FILE, HOW_FILES_ARRIVE, MADE_BY_LINES, TOOL_DIR, quoted, tidy, wrap } from './prompt.mjs';
import { numberedScript } from './script.mjs';

/** The text that tells the AI how to write a script. */
export const RESOLVE_TEXT_FILE = 'resolve.md';

/** What stands in a prompt that is only shown, where Rhino would have measured the models. */
export const FILLED_IN_BY_RHINO = '(Rhino fills this in during a real run)';

/** The last line of every resolve prompt. It repeats the rule for the answer. */
export const RESOLVE_CLOSING_LINE =
  'Answer with one Python code block that defines resolve(context), and nothing that has to be read for the script to work.';

/** The last line of the prompt of a repair round. */
export const RESOLVE_REPAIR_CLOSING_LINE =
  'Write the script again so that it runs and passes the checks. Keep what worked, and change what went wrong. ' +
  'Answer with the whole script in one Python code block that defines resolve(context), without the line numbers, ' +
  'and nothing that has to be read for the script to work.';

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
 * Reads the two texts every resolve prompt starts with: how to write a script, and the
 * text on fits and fasteners, which is sent as it is.
 *
 * @param {{ fs: { readFileSync: Function }, toolDir?: string }} machine
 * @returns {{ resolve: string, fit: string }}
 */
export function loadResolveReference({ fs, toolDir = TOOL_DIR }) {
  const read = (name, what) => {
    const file = path.join(toolDir, 'prompts', name);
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
    resolve: read(RESOLVE_TEXT_FILE, 'The text that tells the AI how to write a script'),
    fit: read(FIT_TEXT_FILE, 'The text on fits and fasteners'),
  };
}

/**
 * Builds the prompt for one entry.
 *
 * Its parts, in order, each in a tag of its own: how to write a script; the text on fits;
 * the assembly with every placement; each part of the entry with its inventory and
 * whether a script may change it; the views; the whole report and what this run has done
 * so far; the entry word for word with what the command found about it; the line that
 * says how the parts are made, when they are printed; and the closing line.
 *
 * @param {ResolveParts} parts
 * @returns {string}
 */
export function buildResolvePrompt(parts) {
  return `${[...sections(parts), RESOLVE_CLOSING_LINE].join('\n\n')}\n`;
}

/**
 * Builds the prompt of a repair round: everything the first prompt held, then the script
 * that failed with its line numbers, what went wrong, and the request for the whole
 * script. The AI starts fresh, so it is told all of it again.
 *
 * @param {ResolveParts & { script: string | null, wrong: string[] }} parts `script` is the
 *   script of the try that failed, or null when the answer held none; `wrong` is what the
 *   guard or Rhino reported, one text for each thing
 * @returns {string}
 */
export function buildResolveRepairPrompt(parts) {
  const failed =
    parts.script === null
      ? wrap('script_that_failed', 'The answer before this one\n\nIt held no script that could be run.')
      : wrap(
          'script_that_failed',
          'The script that failed\n\n' +
            'This script was written for the entry above. Each line starts with its line number and a bar. ' +
            'They are there to find a line by, and are not part of the script.\n\n' +
            numberedScript(parts.script),
        );
  const wrong = wrap('what_went_wrong', `What went wrong\n\n${parts.wrong.map((text) => tidy(text).trim()).join('\n\n')}\n\nNothing was saved: the models are as the survey above shows them.`);
  return `${[...sections(parts), failed, wrong, RESOLVE_REPAIR_CLOSING_LINE].join('\n\n')}\n`;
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
    wrap('fit_guide', reference.fit),
    assemblySection(parts),
    partsSection(parts),
    viewsSection(parts),
    reportSection(parts),
    entrySection(parts),
    ...(madeBy === undefined ? [] : [madeBy]),
  ];
}

// How a script reaches a model, and whether it may change it.
function reach(file, parts) {
  const paths = pathsOf(parts);
  const name = paths.basename(file);
  if (samePath(file, parts.entry.masterPath, parts)) return { words: 'the master; a script may change it', call: 'context.master' };
  if (parts.changeable.some((other) => samePath(other, file, parts))) return { words: 'a script may change it', call: `context.part("${name}")` };
  return { words: 'to read only', call: `context.look("${name}")` };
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
    'A script reaches it with context.assembly, and may always change it.',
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
    if (placement.linked === false || !placement.file) {
      lines.push('   a block kept inside the assembly, not a file');
    } else {
      const how = reach(placement.file, parts);
      lines.push(`   file: ${show(placement.file)} (${how.words}: ${how.call})`);
    }
    if (placement.box) lines.push(`   box: ${boxText(placement.box)}`);
    lines.push(`   placement: ${placement.xform.map((row) => `[${row.map((value) => number(value, 6)).join(', ')}]`).join(' ')}`);
  });

  const own = assembly.objects ?? [];
  if (own.length > 0) {
    lines.push('', own.length === 1 ? 'One object is kept in the assembly itself:' : `${own.length} objects are kept in the assembly itself:`);
    own.forEach((object, index) => lines.push('', ...objectLines(object, index + 1)));
  }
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
    const how = reach(file, parts);
    lines.push('', `Part ${index + 1}: ${show(file)} (${how.words}: ${how.call})`);
    if (part.problem) {
      lines.push(`  It could not be measured: ${part.problem}.`);
      return;
    }
    lines.push(`Units: ${part.units}. Absolute tolerance: ${number(part.tolerance)}.`);
    if (part.layers?.length > 0) lines.push(`Layers: ${part.layers.map((layer) => `${quoted(layer.path)} (${layer.objects})`).join(', ')}`);
    const solids = part.solids === 1 ? '1 is a closed solid' : `${part.solids} are closed solids`;
    lines.push(`Objects: ${part.count}, of which ${solids}${part.more > 0 ? `; the ${part.objects.length} largest are listed` : ''}`);
    part.objects.forEach((object, position) => lines.push('', ...objectLines(object, position + 1)));
  });
  return wrap('parts', lines.join('\n'));
}

function viewsSection(parts) {
  if (!parts.survey) return wrap('views', `Views\n\n${FILLED_IN_BY_RHINO}`);
  const views = parts.survey.views ?? [];
  if (views.length === 0) {
    return wrap('views', 'Views\n\nNo picture of the models could be made. Work from the numbers above.');
  }
  const paths = pathsOf(parts);
  const lines = ['Views', '', `The ${views.length === 1 ? 'picture shows' : `${views.length} pictures show`} the models as they are now, shaded.`];
  lines.push(HOW_FILES_ARRIVE[parts.files ?? 'open'](views.length === 1));
  lines.push('');
  for (const view of views) {
    const fileName = paths.basename(view);
    const name = parts.files === 'at-names' ? `@${fileName}` : parts.files === 'attached' ? fileName : view;
    const words = VIEW_WORDS[fileName.replace(/\.png$/i, '')];
    lines.push(`  File: ${name}${words ? ` (${words})` : ''}`);
  }
  return wrap('views', lines.join('\n'));
}

function reportSection(parts) {
  const { report, done = [] } = parts;
  const sections = [
    wrap(
      'report',
      `The whole report, for context\n\nOnly one entry of it is yours: the one after this report. The others are done in runs of their own.\n\n${tidy(report.text).replace(/\s+$/, '')}`,
      ` file="${report.fileName}"`,
    ),
  ];
  if (done.length > 0) {
    sections.push(wrap('done_in_this_run', `Done earlier in this run\n\nThe models above already hold these changes.\n\n${done.map((line) => `- ${line}`).join('\n')}`));
  }
  return sections.join('\n\n');
}

function entrySection(parts) {
  const { entry, total } = parts;
  const show = (file) => shownPath(file, parts.reportFolder, parts.platform);
  const lines = ['The entry to resolve', ''];

  lines.push(`Entry ${entry.number} of ${total}${entry.section === '' ? '' : `, in the section ${quoted(entry.section)}`}.`);
  lines.push(`Master: ${entry.masterPath ? show(entry.masterPath) : entry.master.written} (context.master)`);

  const named = entry.parts ?? [];
  const others = parts.changeable.filter((file) => !samePath(file, entry.masterPath, parts) && !named.some((part) => samePath(part.path, file, parts)));
  if (entry.affected.kind === 'unknown') {
    lines.push(
      'Affected parts: not known. Look through the parts of the assembly, and change the ones that must follow the master.' +
        (named.length > 0 ? ` The entry names: ${named.map((part) => show(part.path)).join(', ')}.` : ''),
    );
    lines.push(others.length > 0 ? `Beside the master you may change: ${others.map(show).join(', ')}.` : 'Beside the master there is no part you may change.');
  } else if (named.length > 0) {
    lines.push(`Affected parts: ${named.map((part) => `${show(part.path)} (context.part("${pathsOf(parts).basename(part.path)}"))`).join(', ')}.`);
  } else {
    lines.push(`Affected parts: none${entry.affected.written ? '' : ' are written, which means none'}. Change the master only.`);
  }

  for (const add of entry.affected.adds) {
    lines.push(`A new part: ${add.words}. Make it with context.new_part(file_name), and put it into the assembly with context.place.`);
  }
  lines.push(`A new part is saved ${newPartPlace(parts)}.`);
  if ((parts.others ?? []).length > 0) {
    // By file name, which is what context.look takes for a model beside the master.
    lines.push(`Other models beside the master, which context.look can read: ${parts.others.map((file) => pathsOf(parts).basename(file)).join(', ')}.`);
  }

  lines.push('', 'The entry, word for word:', '', tidy(entry.text).replace(/\s+$/, ''));
  return wrap('entry', lines.join('\n'));
}

// Where a new part goes, in words: a folder under the folder of the report, that folder
// itself, or beside the master when nothing else is known.
function newPartPlace(parts) {
  if (!parts.newPartFolder) return 'beside the master';
  const paths = pathsOf(parts);
  const relative = paths.relative(parts.reportFolder, parts.newPartFolder);
  if (relative === '') return 'in the folder of the report';
  if (relative.startsWith('..') || paths.isAbsolute(relative)) return 'beside the master';
  return `in ${relative.split(paths.sep).join('/')}/, beside the master`;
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
  const lines = [`${position}. ${words}, layer ${quoted(object.layer)}, ${named}${state.length > 0 ? `, ${state.join(' and ')}` : ''}`, `   id: ${object.id}`];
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

function pathsOf(parts) {
  return (parts.platform ?? process.platform) === 'win32' ? path.win32 : path.posix;
}

function samePath(first, second, parts) {
  if (!first || !second) return false;
  const paths = pathsOf(parts);
  const fold = (file) => ((parts.platform ?? process.platform) === 'linux' ? paths.resolve(file) : paths.resolve(file).toLowerCase());
  return fold(first) === fold(second);
}

/**
 * @typedef {object} ResolveParts
 * @property {{ resolve: string, fit: string }} reference the result of `loadResolveReference`
 * @property {string} reportFolder the folder of the report, which models are named from
 * @property {{ fileName: string, text: string }} report the report as it is written
 * @property {object} entry one entry as `findPaths` returns it: with `masterPath` and `parts`
 * @property {number} total how many entries the report has
 * @property {string} assemblyPath the assembly's model
 * @property {object | null} survey what the script in Rhino answered to a survey:
 *   `assembly`, `parts` by path, and `views`, the pictures it captured; null for a prompt
 *   that is only shown, which then says where Rhino would fill it in
 * @property {string[]} changeable the parts a script may change, the master among them
 * @property {string[]} [others] models beside the master that a script can read
 * @property {string} [newPartFolder] where a new part is saved
 * @property {'open' | 'attached' | 'at-names'} [files] how the AI tool takes the views
 * @property {string[]} [done] one line for each entry this run has resolved already
 * @property {'fdm' | 'resin' | 'none'} [process] how the parts are made
 * @property {string} [platform]
 */
