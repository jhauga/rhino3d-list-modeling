// do: 3d-printing. The steps of a size loop: one for each part to size, from the outside in.
//
// Rhino measures once, in an order request, which placed part surrounds which and which parts
// touch or overlap (resolve_report.py). From that this module gives the order of the steps,
// each step's neighbors (the parts around it, inside it and touching it), the printed ones it
// may change too, the lines of the report that apply to it, and the text the AI is given. A
// step is an entry of the run made by the command: it goes through the same survey, tries,
// checks and record as an entry of the report.

import path from 'node:path';

/** The issue of every size step: how a step is found again in the records of later runs. */
export const SIZE_ISSUE = 'size for printing';

/**
 * How much one part must surround another to be around it: the share of rays from the
 * inner part that hit the outer one. An outer part open on two sides (a sleeve open at the
 * back and the bottom) reaches at most 4 of 6 directions.
 */
export const SURROUND_SHARE = 0.5;

/**
 * The steps of a size loop.
 *
 * The parts to size are the parts the report names (`sizing.parts`), or, in the simplest
 * form, every part the assembly places. A part comes after every part to size that surrounds
 * it: A surrounds B when share(A, B) is at least SURROUND_SHARE and greater than share(B, A).
 * When the report nests parts with Fits, its nesting gives the order (a part before the parts
 * nested under it), and a measure that says otherwise is a note. Parts with no such relation
 * go by how many parts to size surround them (fewer first), then the larger box first, then
 * the name, so the order is the same from run to run.
 *
 * @param {object} sizing what `findPaths` found of the report's sizing (`found.sizing`)
 * @param {object} order the reply of Rhino's order request
 * @param {object} machine
 * @param {(file: string) => string} machine.keyOf the key a file is compared by: its real path, in lower case where case does not count
 * @param {(file: string) => string} machine.inRunTerms a file Rhino names, in the paths of the run
 * @param {(file: string) => string} machine.show a file as the prompt and the terminal name it
 * @param {object} [machine.paths] `path.win32` or `path.posix`
 * @returns {{ steps: SizeStep[], notes: string[], shares: Array<{ outer: string, inner: string, share: number }> }}
 */
export function planSizeSteps(sizing, order, { keyOf, inRunTerms, show, paths = path }) {
  const notes = [];
  const parts = new Map();
  // Every placed part Rhino measured, once each, by its key.
  for (const placed of order.parts ?? []) {
    if (!placed.file) continue;
    const key = keyOf(placed.file);
    if (parts.has(key)) continue;
    const file = inRunTerms(placed.file);
    parts.set(key, { key, path: file, written: show(file), box: placed.box ?? null });
  }

  // The parts to size.
  const sized = [];
  if (sizing.form === 'all') {
    for (const part of parts.values()) {
      sized.push({ ...part, material: sizing.defaultMaterial, materialGiven: false, parent: null, notes: [], postProcess: [], lines: [], list: null, line: 0 });
    }
  } else {
    for (const named of sizing.parts) {
      if (named.path === null) continue;
      const key = keyOf(named.path);
      const placed = parts.get(key);
      sized.push({ ...named, key, path: named.path, written: named.written, box: placed?.box ?? null });
    }
  }
  const sizedKeys = new Set(sized.map((part) => part.key));
  const byWritten = new Map(sized.map((part) => [part.written.toLowerCase(), part]));

  // How much each part surrounds each other one.
  const share = new Map();
  for (const one of order.surround ?? []) {
    if (!one.outer || !one.inner) continue;
    share.set(`${keyOf(one.outer)}|${keyOf(one.inner)}`, Number(one.share) || 0);
  }
  const shareOf = (outer, inner) => share.get(`${outer}|${inner}`) ?? 0;
  const surrounds = (outer, inner) => shareOf(outer, inner) >= SURROUND_SHARE && shareOf(outer, inner) > shareOf(inner, outer);

  // ---- the order ---------------------------------------------------------------------------------
  const depth = (part) => sized.filter((other) => other.key !== part.key && surrounds(other.key, part.key)).length;
  const volume = (part) => (part.box ? part.box[1].reduce((product, value, axis) => product * Math.max(value - part.box[0][axis], 0), 1) : 0);
  const measured = (first, second) => depth(first) - depth(second) || volume(second) - volume(first) || first.written.localeCompare(second.written);

  let ordered;
  if (sized.some((part) => part.parent)) {
    // The report's nesting: a part before the parts nested under it, siblings by the measure.
    const parentOf = (part) => (part.parent ? byWritten.get(part.parent.toLowerCase()) ?? null : null);
    ordered = [];
    const visit = (part) => {
      ordered.push(part);
      sized.filter((child) => parentOf(child) === part).sort(measured).forEach(visit);
    };
    sized.filter((part) => parentOf(part) === null).sort(measured).forEach(visit);
    for (const part of sized) {
      const parent = parentOf(part);
      if (parent && surrounds(part.key, parent.key)) {
        notes.push(
          `the report nests ${part.written} under ${parent.written} with Fits, but Rhino measures ${part.written} around ${parent.written} ` +
            `(${round(shareOf(part.key, parent.key))} against ${round(shareOf(parent.key, part.key))}); the order of the report is kept.`,
        );
      }
    }
  } else {
    ordered = [...sized].sort(measured);
  }

  // ---- each part's neighbors -----------------------------------------------------------------------
  const neighborsOf = (key) => {
    const found = new Map();
    const add = (other, relation, more = {}) => {
      if (other === key) return;
      const part = parts.get(other);
      if (!part) return;
      const kept = found.get(other) ?? { key: other, path: part.path, written: part.written, printed: sizedKeys.has(other), relations: [], gap: null, overlap: false };
      if (!kept.relations.includes(relation)) kept.relations.push(relation);
      Object.assign(kept, more);
      found.set(other, kept);
    };
    for (const other of parts.keys()) {
      if (surrounds(other, key)) add(other, 'around');
      if (surrounds(key, other)) add(other, 'inside');
    }
    for (const pair of order.pairs ?? []) {
      if (!pair.a || !pair.b) continue;
      const [a, b] = [keyOf(pair.a), keyOf(pair.b)];
      const other = a === key ? b : b === key ? a : null;
      if (other === null) continue;
      add(other, pair.overlap ? 'overlapping' : 'touching', { gap: Number(pair.gap), overlap: Boolean(pair.overlap) });
    }
    const material = (other) => sized.find((part) => part.key === other.key)?.material ?? null;
    return [...found.values()].map((one) => ({ ...one, material: material(one) }));
  };

  // The lines of the report that apply to a part: its own, those of every part it is nested
  // under by Fits, and those right under printed parts.
  const ancestors = (part) => {
    const found = [];
    for (let at = part.parent ? byWritten.get(part.parent.toLowerCase()) : null; at; at = at.parent ? byWritten.get(at.parent.toLowerCase()) : null) {
      if (found.includes(at)) break;
      found.push(at);
    }
    return found;
  };
  const applying = (part) => {
    const lines = [];
    const take = (owner, source) => {
      for (const note of owner.notes ?? []) lines.push({ key: 'NOTE', text: note.text, from: source });
      for (const line of owner.lines ?? []) lines.push({ key: line.key, text: line.text, from: source });
    };
    take(part, part.written);
    for (const above of ancestors(part)) take(above, above.written);
    take({ notes: sizing.notes ?? [], lines: sizing.lines ?? [] }, 'printed parts');
    return lines;
  };

  const steps = ordered.map((part, index) => {
    const neighbors = neighborsOf(part.key);
    const affected = neighbors.filter((one) => one.printed);
    return {
      number: index + 1,
      total: ordered.length,
      part,
      neighbors,
      affected,
      lines: applying(part),
      postProcess: (part.postProcess ?? []).map((one) => one.text),
      everyPart: (sizing.postProcess ?? []).map((one) => one.text),
    };
  });

  const shares = (order.surround ?? []).filter((one) => one.outer && one.inner).map((one) => ({ outer: show(inRunTerms(one.outer)), inner: show(inRunTerms(one.inner)), share: Number(one.share) || 0 }));
  return { steps, notes, shares };
}

/**
 * The words of the report that allow a leave-out: the NOTE and other lines that apply to a
 * step, compared without case and with runs of white space as one space.
 *
 * @param {string} quote the words the answer quotes
 * @param {SizeStep} step
 * @returns {boolean}
 */
export function quoteAllowed(quote, step) {
  const plain = (text) => String(text ?? '').replace(/[`"']/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  const wanted = plain(quote);
  if (wanted === '') return false;
  return step.lines.some((line) => plain(line.text).includes(wanted));
}

/**
 * The text of a step as the AI is given it, in place of the words of an entry: the part and
 * its material, its place in the order, the parts around it, inside it and touching it with
 * their materials, what earlier steps changed, the lines of the report that apply, and the
 * part's post process lines, and those of a printed part it touches, which a change of that
 * part must keep.
 *
 * @param {SizeStep} step
 * @param {object} context
 * @param {Array<{ number: number, part: string, said: string[], changed: string[] }>} context.earlier
 *   the steps of this run before it that are done
 * @param {Map<string, string[]>} context.postProcessOf the post process lines of each part to size, by key
 * @param {string} context.units the units of the assembly, for the gaps
 * @returns {string}
 */
export function stepText(step, { earlier = [], postProcessOf = new Map(), units = 'inches' }) {
  const { part } = step;
  const lines = [];
  lines.push(`Size ${part.written} (${part.material}${part.materialGiven ? '' : ', the default'}) so that, once printed, it fits every part it touches.`);
  lines.push(`This is step ${step.number} of ${step.total}: the parts are sized from the outside in.`);

  const gap = (one) => {
    if (one.gap === null || Number.isNaN(one.gap)) return '';
    const mm = units === 'inches' ? one.gap * 25.4 : one.gap;
    return one.overlap ? `, overlapping by ${round(-mm)} mm now` : `, ${round(mm)} mm apart at the nearest now`;
  };
  const describe = (one) => `- ${one.written}: ${one.printed ? `printed in ${one.material}` : 'bought, keeps its true size'}; ${one.relations.join(', ')}${gap(one)}`;
  const group = (title, chosen) => {
    if (chosen.length === 0) return;
    lines.push('', title, ...chosen.map(describe));
  };
  group('Around it:', step.neighbors.filter((one) => one.relations.includes('around')));
  group('Inside it:', step.neighbors.filter((one) => one.relations.includes('inside') && !one.relations.includes('around')));
  group('Touching or overlapping it:', step.neighbors.filter((one) => !one.relations.includes('around') && !one.relations.includes('inside')));
  if (step.neighbors.length === 0) lines.push('', 'No part touches it, surrounds it or sits in it.');

  const printed = step.affected.map((one) => one.written);
  lines.push('', printed.length > 0 ? `Printed parts you may change too, when the fit is better carried there: ${printed.join(', ')}.` : 'No printed part touches it: change this part only.');

  if (earlier.length > 0) {
    lines.push('', 'What the steps before this one did:');
    for (const done of earlier) {
      lines.push(`- Step ${done.number}, ${done.part}: ${done.said.join(' ') || 'sized'}${done.changed.length > 0 ? ` (lists of ${done.changed.join(', ')})` : ''}`);
    }
  }

  if (step.lines.length > 0) {
    lines.push('', 'Lines of the report for this step:');
    for (const line of step.lines) lines.push(`- ${line.key ? `${line.key}: ` : ''}${line.text}${line.from === part.written ? '' : ` (from ${line.from})`}`);
  }
  if (step.postProcess.length > 0) lines.push('', 'Post process of this part, to do in its list:', ...step.postProcess.map((text) => `- ${text}`));
  if ((step.everyPart ?? []).length > 0) lines.push('', 'Post process of every printed part:', ...step.everyPart.map((text) => `- ${text}`));
  for (const one of step.affected) {
    const kept = postProcessOf.get(one.key) ?? [];
    if (kept.length > 0) lines.push('', `Post process of ${one.written}, to keep when you change it:`, ...kept.map((text) => `- ${text}`));
  }
  return lines.join('\n');
}

/**
 * A step as an entry of the run: the shape `resolveEntry` and `planEntry` take. Its master
 * is the part it sizes, its affected parts the printed parts it touches, and its issue the
 * fixed text that finds it again in the records of later runs.
 *
 * @param {SizeStep} step
 * @param {string} text the result of `stepText`
 * @returns {object}
 */
export function stepEntry(step, text) {
  const { part } = step;
  return {
    number: step.number,
    kind: 'step',
    step,
    line: part.line ?? 0,
    endLine: part.line ?? 0,
    indent: 0,
    childIndent: null,
    section: '',
    master: { written: part.written, line: part.line ?? 0, list: part.list ?? null },
    masterPath: part.path,
    masterList: part.list?.path ? part.list : null,
    issues: [{ text: SIZE_ISSUE, line: part.line ?? 0 }],
    dos: [],
    affected: { written: true, kind: step.affected.length > 0 ? 'named' : 'none', parts: [], adds: [] },
    parts: step.affected.map((one) => ({ written: one.written, line: 0, path: one.path, place: 'the order Rhino measured', list: null, nested: [] })),
    adds: [],
    resolved: null,
    text,
  };
}

/**
 * The pairs a step's place check measures: each part its answer changes with each of that
 * part's neighbors, by the order request.
 *
 * @param {string[]} changed the parts the answer changes, in the paths of the run
 * @param {Map<string, Array<{ path: string }>>} neighborsByKey each part's neighbors, by key
 * @param {(file: string) => string} keyOf
 * @returns {Array<[string, string]>}
 */
export function stepPairs(changed, neighborsByKey, keyOf) {
  const pairs = [];
  const seen = new Set();
  for (const file of changed) {
    for (const one of neighborsByKey.get(keyOf(file)) ?? []) {
      const key = [keyOf(file), keyOf(one.path)].sort().join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      pairs.push([file, one.path]);
    }
  }
  return pairs;
}

function round(value) {
  return Math.round(value * 1000) / 1000;
}

/**
 * @typedef {object} SizeStep
 * @property {number} number from 1
 * @property {number} total
 * @property {object} part the part it sizes: `key`, `path`, `written`, `material`, `materialGiven`,
 *   `parent`, `notes`, `postProcess`, `lines`, `list`, `box`
 * @property {Array<{ key: string, path: string, written: string, printed: boolean, material: string | null,
 *   relations: string[], gap: number | null, overlap: boolean }>} neighbors
 * @property {Array<object>} affected the printed neighbors, which the step may change too
 * @property {Array<{ key: string, text: string, from: string }>} lines the lines of the report that apply
 * @property {string[]} postProcess the post process lines of the part
 * @property {string[]} everyPart the post process lines right under printed parts, for every part
 */
