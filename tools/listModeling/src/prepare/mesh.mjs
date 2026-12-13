// Mesh files: an .stl (text or binary) or an .obj is read into the same form a Rhino model
// is, so it gets the same inventory and the same four views. No package is needed.
//
// A mesh file says nothing about its units, and nothing about what a face is: there are
// no layers, no holes, no radii, only triangles. The inventory says so.

// A color for the views. A mesh file has none.
const MESH_COLOR = [110, 140, 180];

/**
 * Reads a mesh file into a model for `describeModel` and the views.
 *
 * @param {Buffer} bytes the file
 * @param {string} extension ".stl" or ".obj"
 * @returns {object} a model: `shapes` holds one mesh for the file, or one for each object
 *   an .obj names
 */
export function readMeshFile(bytes, extension) {
  const parts = extension === '.obj' ? readObj(bytes.toString('utf8')) : readStl(bytes);
  const shapes = parts.filter((part) => part.indices.length >= 3).map(toShape);
  if (shapes.length === 0) throw new Error('it holds no triangle');
  return {
    units: null,
    // No tolerance and no layers: a mesh file has neither.
    tolerance: null,
    layers: [],
    others: { curves: 0, points: 0, annotations: 0, other: 0, hidden: 0 },
    shapes,
  };
}

/**
 * Reads an STL file. A binary one is told by its size, which its triangle count gives
 * exactly; anything else is read as text.
 *
 * @param {Buffer} bytes
 * @returns {Array<{ name: string, positions: number[], indices: number[] }>} one part
 */
export function readStl(bytes) {
  if (isBinaryStl(bytes)) {
    const count = bytes.readUInt32LE(80);
    const positions = [];
    for (let triangle = 0; triangle < count; triangle += 1) {
      // Twelve bytes of normal, then three corners of three numbers each.
      const start = 84 + triangle * 50 + 12;
      for (let value = 0; value < 9; value += 1) positions.push(bytes.readFloatLE(start + value * 4));
    }
    return [soup('', positions)];
  }

  const text = bytes.toString('utf8');
  const positions = [];
  for (const match of text.matchAll(/^\s*vertex\s+(\S+)\s+(\S+)\s+(\S+)/gim)) {
    positions.push(Number(match[1]), Number(match[2]), Number(match[3]));
  }
  if (positions.length === 0 || positions.length % 9 !== 0) {
    throw new Error(positions.length === 0 ? 'it holds no "vertex" line' : 'its "vertex" lines do not come in threes');
  }
  const name = /^\s*solid[ \t]+(\S.*?)\s*$/im.exec(text)?.[1] ?? '';
  return [soup(name, positions)];
}

/** True when the bytes are a binary STL: 80 bytes of header, a count, and 50 bytes a triangle. */
export function isBinaryStl(bytes) {
  return bytes.length >= 84 && bytes.length === 84 + bytes.readUInt32LE(80) * 50;
}

/**
 * Reads an OBJ file: its `v` lines and its `f` lines. A face of more than three corners
 * is cut into triangles. Each `o` or `g` line starts a part of its own.
 *
 * @param {string} text
 * @returns {Array<{ name: string, positions: number[], indices: number[] }>}
 */
export function readObj(text) {
  const vertices = [];
  const parts = [];
  let current = { name: '', faces: [] };

  const lines = text.split(/\r?\n/);
  lines.forEach((raw, index) => {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) return;
    const [word, ...values] = line.split(/\s+/);
    if (word === 'v') {
      vertices.push([Number(values[0]), Number(values[1]), Number(values[2])]);
    } else if (word === 'f') {
      // A corner is "v", "v/vt", "v//vn" or "v/vt/vn"; only the first number counts here.
      // A negative one counts back from the vertices read so far.
      const corners = values.map((value) => {
        const number = Number(value.split('/')[0]);
        const position = number < 0 ? vertices.length + number : number - 1;
        if (!Number.isInteger(position) || position < 0 || position >= vertices.length) {
          throw new Error(`line ${index + 1} names a vertex that is not there: ${value}`);
        }
        return position;
      });
      for (let corner = 1; corner + 1 < corners.length; corner += 1) current.faces.push([corners[0], corners[corner], corners[corner + 1]]);
    } else if (word === 'o' || word === 'g') {
      if (current.faces.length > 0) {
        parts.push(current);
        current = { name: '', faces: [] };
      }
      current.name = values.join(' ');
    }
  });
  parts.push(current);

  // Each part gets the vertices it uses, numbered from 0.
  return parts.map((part) => {
    const local = new Map();
    const positions = [];
    const indices = [];
    for (const face of part.faces) {
      for (const vertex of face) {
        if (!local.has(vertex)) {
          local.set(vertex, positions.length / 3);
          positions.push(...vertices[vertex]);
        }
        indices.push(local.get(vertex));
      }
    }
    return { name: part.name, positions, indices };
  });
}

// Triangles that share no corners, as an STL gives them: corners 0, 1, 2 are the first.
function soup(name, positions) {
  return { name, positions, indices: Array.from({ length: positions.length / 3 }, (_, index) => index) };
}

// One part as a shape of a model: its extents, whether it is closed, its volume.
function toShape(part) {
  if (part.positions.some((value) => !Number.isFinite(value))) throw new Error('one of its coordinates is not a number');

  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let index = 0; index < part.positions.length; index += 1) {
    const axis = index % 3;
    if (part.positions[index] < min[axis]) min[axis] = part.positions[index];
    if (part.positions[index] > max[axis]) max[axis] = part.positions[index];
  }

  const solid = isSolid(part);
  return {
    kind: 'mesh',
    closed: solid,
    layer: '',
    color: MESH_COLOR,
    name: part.name,
    groups: [],
    faces: null,
    rounds: [],
    spheres: [],
    tori: [],
    triangleCount: part.indices.length / 3,
    extents: { min, max, about: false, loose: false },
    volume: solid ? volumeOf(part) : null,
    mesh: { positions: Float64Array.from(part.positions), indices: Uint32Array.from(part.indices) },
  };
}

// A mesh is a solid when every edge is used by exactly two triangles, once in each
// direction. Corners at the same place count as one, which is how an STL writes them.
function isSolid(part) {
  const places = new Map();
  const place = (corner) => {
    const key = `${part.positions[corner * 3]},${part.positions[corner * 3 + 1]},${part.positions[corner * 3 + 2]}`;
    if (!places.has(key)) places.set(key, places.size);
    return places.get(key);
  };

  const edges = new Map();
  for (let index = 0; index < part.indices.length; index += 3) {
    const corners = [place(part.indices[index]), place(part.indices[index + 1]), place(part.indices[index + 2])];
    for (let side = 0; side < 3; side += 1) {
      const from = corners[side];
      const to = corners[(side + 1) % 3];
      if (from === to) return false;
      const key = `${from}>${to}`;
      if (edges.has(key)) return false;
      edges.set(key, true);
    }
  }
  for (const key of edges.keys()) {
    const [from, to] = key.split('>');
    if (!edges.has(`${to}>${from}`)) return false;
  }
  return edges.size > 0;
}

function volumeOf(part) {
  const p = part.positions;
  let six = 0;
  for (let index = 0; index < part.indices.length; index += 3) {
    const a = part.indices[index] * 3;
    const b = part.indices[index + 1] * 3;
    const c = part.indices[index + 2] * 3;
    six += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return Math.abs(six) / 6;
}
