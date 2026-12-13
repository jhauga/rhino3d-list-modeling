// Digests: a STEP file and a G-code file are too long and too far from a picture to hand
// to the AI as they are. Each is read for the few numbers that say how large the object
// is, and those go to the AI as text. No views are drawn from them.

/**
 * A digest of a STEP file (ISO 10303-21): its product name, its length unit, the box
 * around every point it names, and the radii of its cylinders and circles.
 *
 * @param {string} text the file
 * @param {string} fileName the name the person gave the file
 * @returns {string}
 */
export function digestStep(text, fileName) {
  const body = text.replace(/\/\*[\s\S]*?\*\//g, '');
  const lines = [`STEP file: ${fileName}`];

  // PRODUCT('id','name',...): the name, or the id when the name is empty.
  const product = /\bPRODUCT\s*\(\s*'((?:[^']|'')*)'\s*,\s*'((?:[^']|'')*)'/.exec(body);
  const productName = (product?.[2] || product?.[1] || '').replace(/''/g, "'").trim();
  if (productName !== '') lines.push(`Product: ${productName}`);

  const units = stepUnits(body);
  lines.push(`Units: ${units ?? 'the file does not say in a way that could be read'}.`);

  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  let points = 0;
  for (const match of body.matchAll(/\bCARTESIAN_POINT\s*\(\s*'(?:[^']|'')*'\s*,\s*\(([^)]*)\)/g)) {
    const values = match[1].split(',').map((value) => Number(value));
    // A point of two numbers lies on a surface's own map, not in space.
    if (values.length !== 3 || values.some((value) => !Number.isFinite(value))) continue;
    points += 1;
    for (let axis = 0; axis < 3; axis += 1) {
      if (values[axis] < min[axis]) min[axis] = values[axis];
      if (values[axis] > max[axis]) max[axis] = values[axis];
    }
  }
  if (points === 0) {
    lines.push('Points: none could be read, so the size is not known.');
  } else {
    lines.push(`Points: ${points}`);
    lines.push(`Box around all points: ${boxText(min, max)}`);
    lines.push('  The box holds every point the file names: corners, centers and the control points of curved faces. The object is that large or a little smaller.');
  }

  const cylinders = tally(body, /\bCYLINDRICAL_SURFACE\s*\(\s*'(?:[^']|'')*'\s*,\s*#\d+\s*,\s*([^,)]+)\)/g);
  if (cylinders !== '') lines.push(`Cylinder faces, by radius: ${cylinders}`);
  const circles = tally(body, /\bCIRCLE\s*\(\s*'(?:[^']|'')*'\s*,\s*#\d+\s*,\s*([^,)]+)\)/g);
  if (circles !== '') lines.push(`Circles, by radius: ${circles}`);
  if (cylinders !== '' || circles !== '') {
    lines.push('  A round hole or a round post shows as one cylinder face or two, and as two circles or more.');
  }
  return `${lines.join('\n')}\n`;
}

/**
 * A digest of a G-code file: its units, the box around the moves that lay material (or,
 * in a file that lays none, around the working moves), and its layers.
 *
 * @param {string} text the file
 * @param {string} fileName the name the person gave the file
 * @returns {string}
 */
export function digestGcode(text, fileName) {
  let units = null;
  let absolute = true;
  let absoluteFeed = true;
  const at = { X: 0, Y: 0, Z: 0, E: 0 };

  const laying = newBox();
  const working = newBox();
  const levels = new Map();
  let layingMoves = 0;
  let workingMoves = 0;

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/;.*$/, '').replace(/\([^)]*\)/g, '').trim().toUpperCase();
    if (line === '') continue;
    const words = line.match(/[A-Z][-+]?(?:\d+\.?\d*|\.\d+)/g) ?? [];
    const command = words.find((word) => word[0] === 'G' || word[0] === 'M');
    if (!command) continue;
    const code = `${command[0]}${Number(command.slice(1))}`;
    const value = (letter) => {
      const word = words.find((entry) => entry[0] === letter);
      return word === undefined ? undefined : Number(word.slice(1));
    };

    if (code === 'G20') units = 'inches';
    else if (code === 'G21') units = 'millimeters';
    else if (code === 'G90') absolute = true;
    else if (code === 'G91') absolute = false;
    else if (code === 'M82') absoluteFeed = true;
    else if (code === 'M83') absoluteFeed = false;
    else if (code === 'G92') {
      for (const letter of ['X', 'Y', 'Z', 'E']) if (value(letter) !== undefined) at[letter] = value(letter);
    } else if (code === 'G0' || code === 'G1' || code === 'G2' || code === 'G3') {
      const from = { ...at };
      for (const letter of ['X', 'Y', 'Z']) {
        if (value(letter) !== undefined) at[letter] = absolute ? value(letter) : at[letter] + value(letter);
      }
      let fed = 0;
      if (value('E') !== undefined) {
        fed = absoluteFeed ? value('E') - at.E : value('E');
        at.E = absoluteFeed ? value('E') : at.E + value('E');
      }
      const moved = from.X !== at.X || from.Y !== at.Y || from.Z !== at.Z;
      if (!moved) continue;
      if (fed > 0 && (from.X !== at.X || from.Y !== at.Y)) {
        layingMoves += 1;
        addToBox(laying, from);
        addToBox(laying, at);
        const level = Number(at.Z.toFixed(4));
        levels.set(level, (levels.get(level) ?? 0) + 1);
      }
      if (code !== 'G0') {
        workingMoves += 1;
        addToBox(working, from);
        addToBox(working, at);
      }
    }
  }

  const lines = [`G-code file: ${fileName}`];
  lines.push(`Units: ${units ?? 'not set in the file; millimeters is the usual'}.`);
  if (layingMoves > 0) {
    lines.push(`Moves that lay material: ${layingMoves}`);
    lines.push(`Box around those moves: ${boxText(laying.min, laying.max)}`);
    lines.push('  That is where the nozzle went while it laid material: the outer size of the print as it stands on the bed, with a skirt or brim if one was printed.');
    const heights = [...levels.keys()].sort((a, b) => a - b);
    const steps = new Map();
    for (let index = 1; index < heights.length; index += 1) {
      const step = Number((heights[index] - heights[index - 1]).toFixed(4));
      steps.set(step, (steps.get(step) ?? 0) + 1);
    }
    const usual = [...steps.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    lines.push(`Layers: ${heights.length}, the first at z ${number(heights[0])}${usual === undefined ? '' : `, most of them ${number(usual)} apart`}`);
  } else if (workingMoves > 0) {
    lines.push(`Working moves (no material is laid in this file): ${workingMoves}`);
    lines.push(`Box around those moves: ${boxText(working.min, working.max)}`);
    lines.push('  That is where the tool went at working speed, which is the path of its tip and not the outline of the part.');
  } else {
    lines.push('Moves: none could be read, so the size is not known.');
  }
  return `${lines.join('\n')}\n`;
}

// The length unit of a STEP file, from the record that defines it.
function stepUnits(body) {
  for (const record of body.split(';')) {
    if (!/LENGTH_UNIT/.test(record)) continue;
    const named = /CONVERSION_BASED_UNIT\s*\(\s*'([^']*)'/.exec(record)?.[1]?.toUpperCase();
    if (named) {
      if (named.startsWith('INCH')) return 'inches';
      if (named.startsWith('FOOT') || named.startsWith('FEET')) return 'feet';
      return named.toLowerCase();
    }
    const metric = /SI_UNIT\s*\(\s*(\$|\.[A-Z]+\.)\s*,\s*\.METRE\.\s*\)/.exec(record);
    if (metric) {
      return { $: 'meters', '.MILLI.': 'millimeters', '.CENTI.': 'centimeters', '.DECI.': 'decimeters', '.MICRO.': 'micrometers' }[metric[1]] ?? null;
    }
  }
  return null;
}

// The numbers a pattern finds, each with how often: "3 (4 times), 5 (2 times)".
function tally(body, pattern) {
  const counts = new Map();
  for (const match of body.matchAll(pattern)) {
    const value = Number(match[1]);
    if (!Number.isFinite(value)) continue;
    const key = number(value);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .slice(0, 24)
    .map(([radius, count]) => `${radius} (${count === 1 ? 'once' : `${count} times`})`)
    .join(', ');
}

function newBox() {
  return { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
}

function addToBox(box, at) {
  [at.X, at.Y, at.Z].forEach((value, axis) => {
    if (value < box.min[axis]) box.min[axis] = value;
    if (value > box.max[axis]) box.max[axis] = value;
  });
}

function boxText(min, max) {
  const size = max.map((value, axis) => value - min[axis]);
  return `${['x', 'y', 'z'].map((axis, index) => `${axis} ${number(min[index])} to ${number(max[index])}`).join(', ')}  (size ${size.map((value) => number(value)).join(' x ')})`;
}

// A number rounded to five decimals, without trailing zeros.
function number(value) {
  const rounded = Number(value.toFixed(5));
  return String(Object.is(rounded, -0) ? 0 : rounded);
}
