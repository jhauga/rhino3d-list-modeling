// Draws the meshes of a model to four pictures: top, front, right and a perspective from
// the front right above. A small z-buffer renderer with flat shading, dark outlines where
// the surface breaks, the view's name and the axes in the corners. The PNG files are
// written with node:zlib; no package is needed.

import zlib from 'node:zlib';

/** The width and height of every view, in pixels. */
export const VIEW_WIDTH = 900;
export const VIEW_HEIGHT = 675;

/** The color behind the model. */
export const BACKGROUND = Object.freeze([243, 243, 243]);

// Each view by the three directions of its picture: to the right, up, and toward the
// viewer. They match Rhino's views of the same name.
const VIEWS = [
  { name: 'top', label: 'TOP', right: [1, 0, 0], up: [0, 1, 0], perspective: false },
  { name: 'front', label: 'FRONT', right: [1, 0, 0], up: [0, 0, 1], perspective: false },
  { name: 'right', label: 'RIGHT', right: [0, 1, 0], up: [0, 0, 1], perspective: false },
  { name: 'perspective', label: 'PERSPECTIVE', toward: [1, -1.25, 0.85], perspective: true },
];

/** The names of the views, in the order they are drawn. */
export const VIEW_NAMES = Object.freeze(VIEWS.map((view) => view.name));

// The picture is drawn at twice its size and then halved, which smooths its edges.
const OVERSAMPLE = 2;
// The part of the picture left free around the model.
const MARGIN = 0.1;
// Two neighboring pixels whose surfaces differ by more than this angle get an outline.
const CREASE_COSINE = Math.cos((35 * Math.PI) / 180);
const OUTLINE = [34, 34, 34];
const INK = [60, 60, 60];
// A color darker or lighter than these would not show its shading.
const NEUTRAL = [150, 160, 172];

/**
 * Draws the four views of a set of meshes.
 *
 * @param {Array<{ positions: ArrayLike<number>, indices: ArrayLike<number>, color: number[] }>} meshes
 *   each with its corners as x, y, z in a row, its triangles as three corner numbers
 *   each, and its color as red, green, blue
 * @param {{ width?: number, height?: number }} [size]
 * @returns {Array<{ name: string, label: string, width: number, height: number, rgb: Buffer, png: Buffer }>}
 *   an empty list when there is nothing to draw
 */
export function renderViews(meshes, { width = VIEW_WIDTH, height = VIEW_HEIGHT } = {}) {
  const drawable = meshes.filter((mesh) => mesh.indices.length >= 3);
  if (drawable.length === 0) return [];
  return VIEWS.map((view) => {
    const rgb = renderView(drawable, view, width, height);
    return { name: view.name, label: view.label, width, height, rgb, png: encodePng(width, height, rgb) };
  });
}

/**
 * Writes pixels as a PNG file: 8 bits each of red, green and blue, no filter.
 *
 * @param {number} width
 * @param {number} height
 * @param {Buffer | Uint8Array} rgb three bytes a pixel, row after row from the top
 * @returns {Buffer}
 */
export function encodePng(width, height, rgb) {
  const stride = width * 3;
  if (rgb.length !== stride * height) throw new Error(`a picture of ${width} by ${height} needs ${stride * height} bytes, not ${rgb.length}`);

  // Every row starts with the number of its filter; 0 is "none".
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    Buffer.from(rgb.buffer, rgb.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bits a channel
  header[9] = 2; // red, green, blue
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  let crc = 0xffffffff;
  for (const byte of body) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length, 0);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 0);
  return Buffer.concat([head, body, tail]);
}

// ---- one view ------------------------------------------------------------------------

function renderView(meshes, view, width, height) {
  const w = width * OVERSAMPLE;
  const h = height * OVERSAMPLE;
  const basis = basisOf(view);

  // Where the model is, seen in this view.
  const center = sceneCenter(meshes);
  const radius = sceneRadius(meshes, center) || 1;
  const eyeDistance = view.perspective ? radius * 3.2 : Infinity;
  const project = (x, y, z) => {
    const px = x - center[0];
    const py = y - center[1];
    const pz = z - center[2];
    const depth = px * basis.toward[0] + py * basis.toward[1] + pz * basis.toward[2];
    const factor = view.perspective ? eyeDistance / (eyeDistance - depth) : 1;
    return [
      (px * basis.right[0] + py * basis.right[1] + pz * basis.right[2]) * factor,
      (px * basis.up[0] + py * basis.up[1] + pz * basis.up[2]) * factor,
      depth,
    ];
  };

  let low = [Infinity, Infinity];
  let high = [-Infinity, -Infinity];
  for (const mesh of meshes) {
    for (let index = 0; index < mesh.positions.length; index += 3) {
      const [sx, sy] = project(mesh.positions[index], mesh.positions[index + 1], mesh.positions[index + 2]);
      low = [Math.min(low[0], sx), Math.min(low[1], sy)];
      high = [Math.max(high[0], sx), Math.max(high[1], sy)];
    }
  }
  const spanX = Math.max(high[0] - low[0], 1e-9);
  const spanY = Math.max(high[1] - low[1], 1e-9);
  const zoom = Math.min((w * (1 - 2 * MARGIN)) / spanX, (h * (1 - 2 * MARGIN)) / spanY);
  const offsetX = w / 2 - ((low[0] + high[0]) / 2) * zoom;
  const offsetY = h / 2 + ((low[1] + high[1]) / 2) * zoom;

  // What each pixel shows: how near its surface is, which way that surface faces, and its color.
  const depth = new Float32Array(w * h).fill(-Infinity);
  const normals = new Float32Array(w * h * 3);
  const colors = new Uint8Array(w * h * 3);
  const owner = new Uint16Array(w * h);
  for (let index = 0; index < w * h; index += 1) colors.set(BACKGROUND, index * 3);

  // The light comes from over the viewer's right shoulder, so faces differ in shade.
  const light = normalize(addScaled(addScaled(basis.toward, basis.right, 0.45), basis.up, 0.7));

  meshes.forEach((mesh, meshIndex) => {
    const base = visibleColor(mesh.color);
    const p = mesh.positions;
    for (let index = 0; index + 2 < mesh.indices.length; index += 3) {
      const a = mesh.indices[index] * 3;
      const b = mesh.indices[index + 1] * 3;
      const c = mesh.indices[index + 2] * 3;

      // The side of the triangle that faces the viewer is the one that is shaded.
      let normal = normalize(cross([p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]], [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]]));
      if (normal[0] * basis.toward[0] + normal[1] * basis.toward[1] + normal[2] * basis.toward[2] < 0) normal = [-normal[0], -normal[1], -normal[2]];
      const lit = 0.4 + 0.6 * Math.max(0, normal[0] * light[0] + normal[1] * light[1] + normal[2] * light[2]);
      const shade = [Math.round(base[0] * lit), Math.round(base[1] * lit), Math.round(base[2] * lit)];

      const [ax, ay, az] = project(p[a], p[a + 1], p[a + 2]);
      const [bx, by, bz] = project(p[b], p[b + 1], p[b + 2]);
      const [cx, cy, cz] = project(p[c], p[c + 1], p[c + 2]);
      fillTriangle(
        [ax * zoom + offsetX, offsetY - ay * zoom, az],
        [bx * zoom + offsetX, offsetY - by * zoom, bz],
        [cx * zoom + offsetX, offsetY - cy * zoom, cz],
        (pixel, pixelDepth) => {
          if (pixelDepth <= depth[pixel]) return;
          depth[pixel] = pixelDepth;
          owner[pixel] = meshIndex + 1;
          normals.set(normal, pixel * 3);
          colors.set(shade, pixel * 3);
        },
        w,
        h,
      );
    }
  });

  drawOutlines({ depth, normals, colors, owner, w, h, jump: (6 * OVERSAMPLE) / zoom });

  const rgb = halve(colors, w, h, width, height);
  drawText(rgb, width, height, view.label, 14, 12);
  drawAxes(rgb, width, height, basis);
  return rgb;
}

// The directions of a view. "toward" points from the model to the viewer, and right, up
// and toward follow each other the way x, y and z do.
function basisOf(view) {
  if (!view.perspective) return { right: view.right, up: view.up, toward: cross(view.right, view.up) };
  const toward = normalize(view.toward);
  const right = normalize(cross([0, 0, 1], toward));
  return { right, up: cross(toward, right), toward };
}

function sceneCenter(meshes) {
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (const mesh of meshes) {
    for (let index = 0; index < mesh.positions.length; index += 1) {
      const axis = index % 3;
      if (mesh.positions[index] < low[axis]) low[axis] = mesh.positions[index];
      if (mesh.positions[index] > high[axis]) high[axis] = mesh.positions[index];
    }
  }
  return [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2, (low[2] + high[2]) / 2];
}

function sceneRadius(meshes, center) {
  let farthest = 0;
  for (const mesh of meshes) {
    for (let index = 0; index < mesh.positions.length; index += 3) {
      farthest = Math.max(farthest, Math.hypot(mesh.positions[index] - center[0], mesh.positions[index + 1] - center[1], mesh.positions[index + 2] - center[2]));
    }
  }
  return farthest;
}

// Calls `paint` for every pixel whose middle lies in the triangle, with the depth there.
function fillTriangle(a, b, c, paint, w, h) {
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  if (Math.abs(area) < 1e-12) return;
  const minX = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
  const maxX = Math.min(w - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
  const minY = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])));
  const maxY = Math.min(h - 1, Math.ceil(Math.max(a[1], b[1], c[1])));

  for (let y = minY; y <= maxY; y += 1) {
    const py = y + 0.5;
    for (let x = minX; x <= maxX; x += 1) {
      const px = x + 0.5;
      const wa = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) / area;
      const wb = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) / area;
      const wc = 1 - wa - wb;
      if (wa < 0 || wb < 0 || wc < 0) continue;
      paint(y * w + x, wa * a[2] + wb * b[2] + wc * c[2]);
    }
  }
}

// Darkens the pixels where the picture breaks: at the rim of the model, between two
// objects, where the surface turns sharply, and where the depth jumps.
function drawOutlines({ depth, normals, colors, owner, w, h, jump }) {
  const edge = new Uint8Array(w * h);
  const differs = (first, second) => {
    if (owner[first] !== owner[second]) return true;
    if (owner[first] === 0) return false;
    const facing = normals[first * 3] * normals[second * 3] + normals[first * 3 + 1] * normals[second * 3 + 1] + normals[first * 3 + 2] * normals[second * 3 + 2];
    return facing < CREASE_COSINE || Math.abs(depth[first] - depth[second]) > jump;
  };
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const pixel = y * w + x;
      if ((x + 1 < w && differs(pixel, pixel + 1)) || (y + 1 < h && differs(pixel, pixel + w))) {
        edge[pixel] = 1;
        if (x + 1 < w) edge[pixel + 1] = 1;
        if (y + 1 < h) edge[pixel + w] = 1;
      }
    }
  }
  for (let pixel = 0; pixel < w * h; pixel += 1) {
    if (edge[pixel]) colors.set(OUTLINE, pixel * 3);
  }
}

// Halves the picture: each pixel is the mean of the block it stands for.
function halve(colors, w, h, width, height) {
  const rgb = Buffer.alloc(width * height * 3);
  const block = OVERSAMPLE * OVERSAMPLE;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      for (let channel = 0; channel < 3; channel += 1) {
        let sum = 0;
        for (let dy = 0; dy < OVERSAMPLE; dy += 1) {
          for (let dx = 0; dx < OVERSAMPLE; dx += 1) sum += colors[((y * OVERSAMPLE + dy) * w + x * OVERSAMPLE + dx) * 3 + channel];
        }
        rgb[(y * width + x) * 3 + channel] = Math.round(sum / block);
      }
    }
  }
  return rgb;
}

// A color that shows its shading on the light background.
function visibleColor(color) {
  const [red, green, blue] = color ?? NEUTRAL;
  const base = Math.max(red, green, blue) < 70 || Math.min(red, green, blue) > 225 ? NEUTRAL : [red, green, blue];
  // A little white keeps a pure color from going black in the shade.
  return base.map((channel) => Math.round(channel * 0.8 + 255 * 0.2));
}

// ---- the name of the view and the axes -------------------------------------------------

// Five by seven dots a letter; only the letters the labels use.
const GLYPHS = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  N: ['10001', '11001', '10101', '10101', '10011', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
};
const DOT = 2;

function drawText(rgb, width, height, text, left, top) {
  let x = left;
  for (const letter of text) {
    const glyph = GLYPHS[letter];
    if (glyph) {
      glyph.forEach((row, rowIndex) => {
        for (let column = 0; column < row.length; column += 1) {
          if (row[column] !== '1') continue;
          for (let dy = 0; dy < DOT; dy += 1) {
            for (let dx = 0; dx < DOT; dx += 1) setPixel(rgb, width, height, x + column * DOT + dx, top + rowIndex * DOT + dy, INK);
          }
        }
      });
    }
    x += 6 * DOT;
  }
}

// Three short lines in the lower left corner, one for each axis as this view sees it. An
// axis that points at the viewer has no length here and is left out.
function drawAxes(rgb, width, height, basis) {
  const length = 38;
  const origin = [52, height - 52];
  ['X', 'Y', 'Z'].forEach((letter, axis) => {
    const along = [basis.right[axis], -basis.up[axis]];
    const seen = Math.hypot(along[0], along[1]);
    if (seen < 0.2) return;
    const end = [origin[0] + along[0] * length, origin[1] + along[1] * length];
    drawLine(rgb, width, height, origin, end);
    const out = [along[0] / seen, along[1] / seen];
    drawText(rgb, width, height, letter, Math.round(end[0] + out[0] * 12 - 5), Math.round(end[1] + out[1] * 12 - 7));
  });
}

function drawLine(rgb, width, height, from, to) {
  const steps = Math.ceil(Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1])));
  for (let step = 0; step <= steps; step += 1) {
    const x = Math.round(from[0] + ((to[0] - from[0]) * step) / (steps || 1));
    const y = Math.round(from[1] + ((to[1] - from[1]) * step) / (steps || 1));
    setPixel(rgb, width, height, x, y, INK);
    setPixel(rgb, width, height, x + 1, y, INK);
  }
}

function setPixel(rgb, width, height, x, y, color) {
  if (x < 0 || y < 0 || x >= width || y >= height) return;
  rgb[(y * width + x) * 3] = color[0];
  rgb[(y * width + x) * 3 + 1] = color[1];
  rgb[(y * width + x) * 3 + 2] = color[2];
}

// ---- vectors ---------------------------------------------------------------------------

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function normalize(a) {
  const length = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / length, a[1] / length, a[2] / length];
}

function addScaled(a, b, factor) {
  return [a[0] + b[0] * factor, a[1] + b[1] * factor, a[2] + b[2] * factor];
}
