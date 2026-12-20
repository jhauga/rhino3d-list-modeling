// The answer of a resolve run, and the checks of its lists.
//
// An answer is tags: <said>, one <list part="..."> for each part the entry changes, <fits>,
// <hand_steps>; or <cannot>. `readResolveAnswer` takes it apart and says what is wrong with
// its form. The judge functions turn what Rhino measured of the lists (a build, a
// comparison with the part, the parts placed together) into the problems that go back to
// the AI. They read only what they are given: no file, no Rhino.

/** The fits an answer can declare: three clearances, and two that hold by overlap. */
export const FIT_KINDS = Object.freeze(['slide', 'snug', 'loose', 'grip', 'press']);

/** A declared fit is met when it measures within this much of its amount, in millimeters (flag F5). */
export const FIT_TOLERANCE_MM = 0.05;

const TAGS = ['said', 'list', 'fits', 'hand_steps', 'cannot'];
const MM_PER = { mm: 1, in: 25.4, '"': 25.4 };

/**
 * Takes an answer apart.
 *
 * @param {string} text the answer as the AI tool gave it
 * @param {object} allowed
 * @param {(written: string) => string | null} allowed.listFor the part a list's `part`
 *   names, as a full path, or null when the entry may not write that list
 * @param {(written: string) => string | null} allowed.partFor the part a fit names, as a full
 *   path, or null when no such part is known
 * @param {(file: string) => string} allowed.show how a part is named in a message
 * @param {boolean} [allowed.leaveOut] whether the answer may hold <leave_out>, as the answer of
 *   a size step may: each line "<part>: <object name or layer> - "<the words of a note>"
 * @returns {{ said: string[], lists: Array<{ part: string, written: string, text: string }>,
 *   fits: Fit[], handSteps: string[], cannot: string | null, problems: string[],
 *   leaveOut?: Array<{ part: string, written: string, object: string, quote: string, line: string }> }}
 *   `leaveOut` is there only when it is allowed
 */
export function readResolveAnswer(text, { listFor, partFor, show, leaveOut: leaveAllowed = false }) {
  const answer = String(text ?? '').replace(/\r\n?/g, '\n');
  const problems = [];
  const said = [];
  const handSteps = [];
  const fits = [];
  const lists = [];
  const leaveOut = [];
  const tags = leaveAllowed ? [...TAGS, 'leave_out'] : TAGS;
  let cannot = null;
  let found = 0;

  const pattern = /<([A-Za-z_]+)((?:\s+[A-Za-z_]+="[^"]*")*)\s*>([\s\S]*?)<\/\1\s*>/g;
  let rest = answer;
  for (const match of answer.matchAll(pattern)) {
    const name = match[1].toLowerCase();
    const body = match[3];
    rest = rest.replace(match[0], '');
    if (!tags.includes(name)) {
      problems.push(`The answer holds a tag the guide does not name: <${match[1]}>. Use <said>, <list part="...">, <fits>, <hand_steps> or <cannot>.`);
      continue;
    }
    found += 1;
    if (name === 'said') said.push(...bullets(body));
    else if (name === 'hand_steps') handSteps.push(...bullets(body));
    else if (name === 'cannot') cannot = body.trim();
    else if (name === 'leave_out') {
      for (const line of bullets(body)) {
        const left = readLeaveOut(line, partFor);
        if (left.problem) problems.push(left.problem);
        else leaveOut.push(left);
      }
    }
    else if (name === 'fits') {
      for (const line of bullets(body)) {
        const fit = readFit(line, partFor);
        if (fit.problem) problems.push(fit.problem);
        else fits.push(fit);
      }
    } else {
      const written = (/\spart="([^"]*)"/.exec(match[2]) ?? [])[1] ?? '';
      lists.push({ written, text: unfenced(body) });
    }
  }
  // A tag that is opened and never closed is told; prose around the tags is not read.
  for (const left of rest.matchAll(/<(said|list|fits|hand_steps|cannot)\b[^>]*>/gi)) {
    problems.push(`The answer opens <${left[1]}> and never closes it with </${left[1]}>.`);
  }

  const more = leaveAllowed ? { leaveOut } : {};
  if (cannot !== null) return { said, lists: [], fits: [], handSteps, cannot, problems: [], ...more };
  if (found === 0 && problems.length === 0) problems.push('The answer holds none of the tags of the guide: write <said>, one <list part="..."> for each part you change, <fits> and <hand_steps>, or <cannot>.');

  const seen = new Map();
  const kept = [];
  for (const list of lists) {
    if (list.written.trim() === '') {
      problems.push('A <list> has no part="...": name the part it builds, as the parts section gives it.');
      continue;
    }
    const part = listFor(list.written.trim());
    if (part === null) {
      problems.push(`The answer holds a list for ${list.written}, which this entry may not write. The lists you may write are named in the entry section.`);
      continue;
    }
    if (seen.has(part)) {
      problems.push(`The answer holds two lists for ${show(part)}. Give one whole list for each part.`);
      continue;
    }
    seen.set(part, true);
    if (list.text.trim() === '') {
      problems.push(`The list of ${show(part)} is empty.`);
      continue;
    }
    const wide = firstWide(list.text);
    if (wide) problems.push(`The list of ${show(part)} holds a character outside plain ASCII, U+${wide.code}, on its line ${wide.line}. Lists are plain ASCII: hyphens, x and "in" or "mm".`);
    kept.push({ part, written: list.written.trim(), text: list.text });
  }
  if (problems.length === 0 && kept.length === 0) problems.push('The answer holds no list: give one whole list for each part you change, or <cannot>.');
  return { said, lists: kept, fits, handSteps, cannot: null, problems, ...more };
}

/**
 * Reads one line of <leave_out>: "<part>: <object name or layer> - "<the words of a note>".
 *
 * @param {string} line
 * @param {(written: string) => string | null} partFor
 * @returns {{ part: string, written: string, object: string, quote: string, line: string } | { problem: string }}
 */
export function readLeaveOut(line, partFor) {
  const match = /^(.+?\.3dm)\s*:\s*(.+?)\s+-\s+["'`](.+)["'`]\s*$/i.exec(line.trim());
  if (match === null) {
    return { problem: `The <leave_out> line "${line}" cannot be read. Write it as <part>.3dm: <object name or layer> - "<the words of the note that allows it>".` };
  }
  const written = match[1].trim();
  const part = partFor(written);
  if (part === null) return { problem: `The <leave_out> line "${line}" names ${written}, which is no part of the assembly.` };
  return { part, written, object: match[2].trim(), quote: match[3].trim(), line: line.trim() };
}

/**
 * Reads one line of <fits>: "<part> in <part>: <kind>, <amount> <mm|in> a side, carried by <part>".
 * A remark in parentheses is left out, as in "0.008 in (0.2 mm) a side" or "mount.3dm (its
 * screws)": an AI tool often adds one, and the line reads the same without it.
 *
 * @returns {Fit | { problem: string }}
 */
export function readFit(line, partFor) {
  const bare = line.replace(/\s*\([^()]*\)/g, '').trim();
  const shape = /^(?<a>.+?)\s+(?:in|into|inside|over|on|around|with|and|against)\s+(?<b>.+?)\s*:\s*(?<kind>[A-Za-z]+)\s*,\s*(?<amount>\d*\.?\d+)\s*(?<unit>mm|in|")?\s*(?:(?:a|each|per)\s+side)?\s*(?:,\s*carried\s+by\s+(?<carrier>.+?))?\s*\.?$/i;
  const match = shape.exec(bare);
  const how = 'Write it in the form "<part> in <part>: <kind>, <amount> mm a side, carried by <part>", with no other words, such as "housing.3dm in mount.3dm: slide, 0.2 mm a side, carried by mount.3dm".';
  if (!match) return { problem: `The fit "${line}" cannot be read. ${how}` };
  const kind = match.groups.kind.toLowerCase();
  if (!FIT_KINDS.includes(kind)) return { problem: `The fit "${line}" names the kind "${match.groups.kind}"; write ${FIT_KINDS.join(', ')}.` };
  const a = partFor(match.groups.a.trim());
  const b = partFor(match.groups.b.trim());
  for (const [written, file] of [[match.groups.a, a], [match.groups.b, b]]) {
    if (file === null) return { problem: `The fit "${line}" names ${written.trim()}, which is no part of the assembly or of this entry, or the name of more than one: write the part by its path from the folder of the report, as the parts section does.` };
  }
  const unit = (match.groups.unit ?? 'mm').toLowerCase();
  const carrier = match.groups.carrier ? partFor(match.groups.carrier.trim()) : null;
  return { line, a, b, kind, amountMm: Number(match.groups.amount) * MM_PER[unit], carrier };
}

/**
 * Lines with each repeat said once, in the order they first come, with how many times it
 * came: a part built many times over (a pattern, a group used again) reports its error once
 * for each build, word for word.
 *
 * @param {string[]} lines
 * @returns {string[]}
 */
export function onceEach(lines) {
  const counts = new Map();
  for (const line of lines) counts.set(line, (counts.get(line) ?? 0) + 1);
  return [...counts].map(([line, count]) => (count > 1 ? `${line} (${count} times)` : line));
}

/**
 * The problems of one built list: errors of the run, each said once, and a list that builds
 * nothing.
 *
 * @param {{ errors: string[], objects?: object[] }} built what Rhino said of the build
 * @param {string} name how the part is named
 */
export function judgeBuild(built, name) {
  const problems = onceEach(built.errors ?? []).map((error) => `The list of ${name} does not build cleanly in Rhino: ${error}`);
  if (problems.length === 0 && (built.objects ?? []).length === 0) problems.push(`The list of ${name} builds nothing in Rhino.`);
  return problems;
}

/**
 * The problems of a comparison: every object that does not come out as the part has it,
 * unless <said> names it as changed on purpose (by its name, its layer path or the last
 * level of that path).
 *
 * @param {object} compared what the compare request answered for one pair
 * @param {string[]} said the lines of <said>
 * @param {string} name how the part is named
 * @returns {{ problems: string[], changed: string[] }} `changed` names the objects <said> covers
 */
export function judgeCompare(compared, said, name) {
  const problems = [];
  const changed = [];
  const named = said.map((line) => line.toLowerCase());
  const limits = compared.limits ?? {};
  for (const object of compared.objects ?? []) {
    if (object.status === 'same') continue;
    const side = object.part ?? object.built;
    const label = objectLabel(side);
    if (declared(side, named)) {
      changed.push(label);
      continue;
    }
    const count = object.count > 1 ? `${object.count} objects ` : '';
    if (object.status === 'different') {
      const numbers = [`extents ${round(object.extents)} (limit ${round(limits.extents)})`];
      if (object.volumeChange !== null && object.volumeChange !== undefined) numbers.push(`volume ${round(object.volumeChange * 100, 2)}% (limit ${round((limits.volume ?? 0) * 100, 2)}%)`);
      if (object.surface !== null && object.surface !== undefined) numbers.push(`surface ${round(object.surface)} (limit ${round(limits.surface)})`);
      problems.push(`In the list of ${name}, ${label} comes out different from the part, and <said> does not name it as changed: ${numbers.join(', ')}, in ${compared.units}.`);
    } else if (object.status === 'not built') {
      problems.push(`The part ${name} has ${count}${label}${side.box ? ` (box ${boxWords(side.box)})` : ''}, and the list does not build it. Build it, or import its frozen copy, and name it in <said>.`);
    } else {
      problems.push(`The list of ${name} builds ${count}${label}${side.box ? ` (box ${boxWords(side.box)})` : ''}, which the part does not have, and <said> does not name it.`);
    }
  }
  return { problems, changed };
}

/**
 * The problems of the parts placed together: an overlap a change makes, or makes deeper,
 * that no grip or press fit declares; and each declared fit that does not measure what it
 * says.
 *
 * @param {object} after the place reply with the built parts
 * @param {object | null} before the place reply with the parts as they are, or null
 * @param {Fit[]} fits the declared fits
 * @param {(file: string) => string} show how a part is named
 * @returns {{ problems: string[], measured: Array<Fit & { gapMm: number | null, met: boolean }> }}
 */
export function judgePlace(after, before, fits, show) {
  const problems = [];
  const perMm = unitsPerMm(after.units);
  const tolerance = after.tolerance ?? 0;
  // An overlap that was there before is measured by points spread up to the margin apart, so
  // its depth moves by up to half of it from one measure to the next: deeper means deeper by more.
  const slack = tolerance + (after.margin ?? 0) / 2;
  const key = (a, b) => [a, b].sort().join('|');
  const earlier = new Map((before?.overlaps ?? []).map((pair) => [key(pair.a, pair.b), pair.gap]));
  const fitPairs = new Map();
  for (const fit of fits) fitPairs.set(key(baseName(fit.a), baseName(fit.b)), fit);

  let wereThere = 0;
  let declaredFits = 0;
  for (const pair of after.overlaps ?? []) {
    if (!pair.overlap) continue;
    const was = earlier.get(key(pair.a, pair.b));
    if (was !== undefined && was <= pair.gap + slack) {
      wereThere += 1;
      continue;
    }
    const fit = fitPairs.get(key(pair.a, pair.b));
    if (fit && (fit.kind === 'grip' || fit.kind === 'press')) {
      declaredFits += 1;
      continue;
    }
    const depth = round(-pair.gap / perMm, 3);
    problems.push(
      `${pair.a} and ${pair.b} overlap by ${depth} mm at (${(pair.at ?? []).map((value) => round(value)).join(', ')})` +
        `${was === undefined ? ', and did not before this change' : `, deeper than the ${round(Math.max(0, -was) / perMm, 3)} mm before this change`}. ` +
        'Make room, or declare a grip or press fit in <fits> when the overlap is meant.',
    );
  }

  const measured = [];
  for (const fit of fits) {
    const found = (after.fits ?? []).find((entry) => entry.line === fit.line);
    const gapMm = found && found.gap !== null && found.gap !== undefined ? found.gap / perMm : null;
    const expected = fit.kind === 'grip' || fit.kind === 'press' ? -fit.amountMm : fit.amountMm;
    let met = gapMm !== null && Math.abs(gapMm - expected) <= FIT_TOLERANCE_MM;
    if (gapMm !== null && expected >= 0 && gapMm < -FIT_TOLERANCE_MM) met = false;
    measured.push({ ...fit, gapMm, met });
    if (gapMm === null) {
      problems.push(`The fit "${fit.line}" could not be measured: ${show(fit.a)} and ${show(fit.b)} are not near each other where the assembly places them.`);
    } else if (!met) {
      const words = gapMm < 0 ? `an overlap of ${round(-gapMm, 3)} mm` : `a gap of ${round(gapMm, 3)} mm`;
      problems.push(
        `The fit "${fit.line}" measures ${words} at its narrowest${found?.at ? ` (at ${found.at.map((value) => round(value)).join(', ')})` : ''}; ` +
          `it declares ${expected < 0 ? `an overlap of ${round(-expected, 3)}` : `a gap of ${round(expected, 3)}`} mm, within ${FIT_TOLERANCE_MM} mm.`,
      );
    }
  }
  return { problems, measured, wereThere, declared: declaredFits };
}

/**
 * @typedef {{ line: string, a: string, b: string, kind: string, amountMm: number, carrier: string | null }} Fit
 */

// ---- helpers --------------------------------------------------------------------------------

function bullets(body) {
  return body
    .split('\n')
    .map((line) => line.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '').trim())
    .filter((line) => line !== '');
}

// A list wrapped in a code fence inside its tag loses the fence.
function unfenced(body) {
  const trimmed = body.replace(/^\s*\n/, '').replace(/\s+$/, '');
  const fence = /^(```|~~~)[^\n]*\n([\s\S]*?)\n\1\s*$/.exec(trimmed);
  return `${(fence ? fence[2] : trimmed).replace(/\s+$/, '')}\n`;
}

function firstWide(text) {
  const lines = text.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    for (const letter of lines[index]) {
      const code = letter.codePointAt(0);
      if (code > 126 || (code < 32 && code !== 9)) return { line: index + 1, code: code.toString(16).toUpperCase().padStart(4, '0') };
    }
  }
  return null;
}

function declared(side, named) {
  const words = [side.name, side.layer, (side.layer ?? '').split('::').pop()].filter((word) => word && word.length >= 3).map((word) => word.toLowerCase());
  return words.some((word) => named.some((line) => line.includes(word)));
}

function objectLabel(side) {
  const layer = side.layer ? `"${side.layer}"` : 'no layer';
  return side.name ? `${layer} "${side.name}"` : layer;
}

function boxWords([min, max]) {
  return `${min.map((value) => round(value)).join(', ')} to ${max.map((value) => round(value)).join(', ')}`;
}

function baseName(file) {
  return String(file).split(/[\\/]/).pop();
}

// Model units per millimeter, for a model in the units named.
function unitsPerMm(units) {
  const per = { millimeters: 1, centimeters: 0.1, meters: 0.001, inches: 1 / 25.4, feet: 1 / 304.8 };
  return per[String(units ?? 'millimeters').toLowerCase()] ?? 1;
}

function round(value, decimals = 5) {
  const rounded = Number(Number(value).toFixed(decimals));
  return String(Object.is(rounded, -0) ? 0 : rounded);
}
