// Rhino models: a .3dm is read with the package rhino3dm and turned into numbers a picture
// cannot give. Every call into the package is in this file, because its API differs from
// version to version; the version is pinned in package.json.
//
// What the package returns, as tried with version 9.2.0:
//   a point            { X, Y, Z }
//   a bounding box     { Min, Max }, from getBoundingBox(true); the argument is required
//   an interval        { T0, T1 }
//   a table            .count and .get(i); doc.objects is iterable instead and has no get
//   an enum value      .value, a number

import { usageError } from '../errors.mjs';

/** The package the reader needs, and the Node.js it needs in turn. */
export const PACKAGE_NAME = 'rhino3dm';
const NODE_NEEDED = 22;

/** More objects than this are not all listed: the largest are, and a line says how many were left out. */
export const MOST_OBJECTS = 60;

// How many points an edge is sampled at before its extremes are refined.
const EDGE_SAMPLES = 32;
// A full turn around an axis, for a face to count as a whole cylinder.
const FULL_TURN_DEGREES = 350;
// How far a display mesh may fall short of a round face it stands for, as a part of the radius.
const MESH_SAG = 0.04;

const AXES = ['x', 'y', 'z'];

/**
 * Loads the package. It is an optional dependency, so it may not be there.
 *
 * @param {object} [machine]
 * @param {(name: string) => Promise<object>} [machine.importModule]
 * @param {string} [machine.nodeVersion]
 * @param {string} machine.toolDir the tool's folder, for the message
 * @param {string} machine.file the model that is to be read, for the message
 * @returns {Promise<object>} the ready module
 */
export async function loadRhino3dm({ importModule = (name) => import(name), nodeVersion = process.versions.node, toolDir, file }) {
  if (Number(nodeVersion.split('.')[0]) < NODE_NEEDED) {
    throw usageError(`${file} is a Rhino model, and reading one needs Node.js ${NODE_NEEDED} or later. This is Node.js ${nodeVersion}.`);
  }
  let loaded;
  try {
    loaded = await importModule(PACKAGE_NAME);
  } catch (error) {
    if (error?.code !== 'ERR_MODULE_NOT_FOUND') throw error;
    throw usageError(
      `${file} is a Rhino model, and reading one needs the package ${PACKAGE_NAME}, which is not installed.\n` +
        `Run "npm install" in ${toolDir} and try again.`,
    );
  }
  return (loaded.default ?? loaded)();
}

/**
 * Reads a model into plain values: no object of the package leaves this function.
 *
 * Only objects a person would see count: visible ones, on layers that are visible through
 * all their parents. Solids, surfaces and meshes are described one by one; curves, points
 * and annotations are only counted.
 *
 * @param {Uint8Array | Buffer} bytes the .3dm file
 * @param {object} rhino the module from `loadRhino3dm`
 * @returns {Model}
 */
export function readModel(bytes, rhino) {
  const doc = rhino.File3dm.fromByteArray(new Uint8Array(bytes));
  if (!doc) throw new Error('the file could not be read as a Rhino model');
  try {
    const tolerance = doc.settings.modelAbsoluteTolerance > 0 ? doc.settings.modelAbsoluteTolerance : 0.001;
    const layers = readLayers(doc);
    const groups = readGroups(doc);
    const types = objectTypes(rhino);

    const shapes = [];
    const others = { curves: 0, points: 0, annotations: 0, other: 0, hidden: 0 };
    const hiddenShown = [];
    for (const entry of doc.objects) {
      const attributes = entry.attributes;
      const layer = layers[attributes.layerIndex];
      const mode = attributes.mode?.value ?? 0;
      // Mode 1 is hidden, mode 3 is the geometry of a block definition.
      if (attributes.visible === false || mode === 1 || mode === 3 || (layer && !layer.visible)) {
        others.hidden += 1;
        // A shape that is hidden on a shown layer comes along when Rhino links the file as
        // a block: there only the layer of a member decides whether it shows. Its box is
        // kept, for the box around the whole model that an assembly run is told.
        if (mode !== 3 && !(layer && !layer.visible)) {
          const kind = entry.geometry.objectType.value;
          const own = kind === types.Brep || kind === types.Extrusion || kind === types.Mesh ? box(entry.geometry) : null;
          if (own) hiddenShown.push(own);
        }
        continue;
      }

      const geometry = entry.geometry;
      const type = geometry.objectType.value;
      const base = {
        layer: layer?.path ?? '',
        color: objectColor(attributes, layer),
        name: attributes.name ?? '',
        groups: (attributes.getGroupList() ?? []).map((index) => groups[index]).filter(Boolean),
      };
      if (type === types.Brep) shapes.push({ ...base, ...readBrep(geometry, rhino, tolerance, 'brep') });
      else if (type === types.Extrusion) shapes.push({ ...base, ...readExtrusion(geometry, rhino, tolerance) });
      else if (type === types.Mesh) shapes.push({ ...base, ...readMesh(geometry) });
      else if (type === types.Curve) others.curves += 1;
      else if (type === types.Point || type === types.PointSet) others.points += 1;
      else if (type === types.Annotation || type === types.TextDot) others.annotations += 1;
      else others.other += 1;
    }

    return {
      units: unitName(doc.settings.modelUnitSystem, rhino),
      tolerance,
      shapes,
      others,
      hiddenShown,
      layers: [...new Set(shapes.map((shape) => shape.layer))]
        .map((layerPath) => layers.find((layer) => layer?.path === layerPath))
        .filter(Boolean)
        .map((layer) => ({ path: layer.path, color: layer.color })),
    };
  } finally {
    doc.delete();
  }
}

/**
 * Writes the inventory of a model: the text the AI gets beside the views.
 *
 * In an assembly run the inventory also has a line "Whole model": the box around every
 * shape of the file, which is the box an Import line places the file by.
 *
 * @param {Model} model
 * @param {string} fileName the name the person gave the file
 * @param {{ whole?: boolean }} [options] whether the line "Whole model" is wanted
 * @returns {string}
 */
export function describeModel(model, fileName, { whole = false } = {}) {
  const lines = [`Model file: ${fileName}`];
  if (model.tolerance === null) {
    // A mesh file: it has no units, no tolerance and no layers.
    lines.push('Units: this kind of file does not say. Take them from the description; without one, judge them by the sizes.');
  } else {
    lines.push(`Units: ${model.units ?? 'not set in the file'}. Absolute tolerance: ${number(model.tolerance)}.`);
  }
  if (model.layers.length > 0) {
    lines.push(`Layers: ${model.layers.map((layer) => `${layer.path} (${hexColor(layer.color)})`).join(', ')}`);
  }
  if (whole) lines.push(...wholeModelLines(model));

  // The largest first, by the volume of the box around each.
  const sized = model.shapes.map((shape) => ({ shape, size: boxVolume(shape.extents) }));
  sized.sort((a, b) => b.size - a.size);
  const listed = sized.slice(0, MOST_OBJECTS).map((entry) => entry.shape);
  lines.push(`Objects: ${model.shapes.length}${listed.length < model.shapes.length ? `, of which the ${listed.length} largest are listed` : ''}`);

  const { curves, points, annotations, other, hidden } = model.others;
  const counted = [
    [curves, 'curve', 'curves'],
    [points, 'point', 'points'],
    [annotations, 'annotation', 'annotations'],
    [other, 'object of another kind', 'objects of another kind'],
  ].filter(([count]) => count > 0).map(([count, one, many]) => `${count} ${count === 1 ? one : many}`);
  if (counted.length > 0) lines.push(`Not listed: ${counted.join(', ')}.`);
  if (hidden > 0) lines.push(`Left out: ${hidden} hidden ${hidden === 1 ? 'object' : 'objects'} or ${hidden === 1 ? 'one' : 'ones'} on a hidden layer.`);

  listed.forEach((shape, index) => {
    lines.push('', ...describeShape(shape, index + 1));
  });
  return `${lines.join('\n')}\n`;
}

/**
 * Reads what an assembly links: each block that stands for a file, with the places it is
 * put at. Only the assembly itself is read; a linked file is named, never opened.
 *
 * What the package returns here, as tried with version 9.2.0: the transform of a placed
 * block is a plain object with the keys M00 to M33, row by row, and a placed block names
 * its definition by `parentIdefId`.
 *
 * @param {Uint8Array | Buffer} bytes the .3dm file of the assembly
 * @param {object} rhino the module from `loadRhino3dm`
 * @returns {{ units: string | null, tolerance: number,
 *   links: Array<{ block: string, file: string, description: string,
 *     placements: Array<{ layer: string, name: string, xform: number[][] }> }>,
 *   others: number }} `file` is the path as the model holds it. `xform` is the first three
 *   rows of a placement, which takes the part's coordinates to the assembly's. `others`
 *   counts the placed objects that are no linked block
 */
export function readAssemblyLinks(bytes, rhino) {
  const doc = rhino.File3dm.fromByteArray(new Uint8Array(bytes));
  if (!doc) throw new Error('the file could not be read as a Rhino model');
  try {
    const layers = readLayers(doc);
    const reference = rhino.ObjectType.InstanceReference.value;
    // A block is linked when its file is read anew each time: linked, or linked and embedded.
    const kinds = rhino.InstanceDefinitionUpdateType;
    const linkedKinds = new Set([kinds?.Linked?.value ?? 3, kinds?.LinkedAndEmbedded?.value ?? 2]);

    const byId = new Map();
    const links = [];
    const table = doc.instanceDefinitions;
    for (let index = 0; index < table.count; index += 1) {
      const definition = table.get(index);
      const file = definition.sourceArchive ?? '';
      if (file === '' || !linkedKinds.has(definition.updateType?.value)) continue;
      const link = { block: definition.name ?? '', file, description: definition.description ?? '', placements: [] };
      byId.set(definition.id, link);
      links.push(link);
    }

    let others = 0;
    for (const entry of doc.objects) {
      const attributes = entry.attributes;
      // Mode 3 is the geometry of a block definition: it is placed nowhere by itself.
      if ((attributes.mode?.value ?? 0) === 3) continue;
      const geometry = entry.geometry;
      const link = geometry.objectType.value === reference ? byId.get(geometry.parentIdefId) : undefined;
      if (!link) {
        others += 1;
        continue;
      }
      const m = geometry.xform ?? {};
      link.placements.push({
        layer: layers[attributes.layerIndex]?.path ?? '',
        name: attributes.name ?? '',
        xform: [0, 1, 2].map((row) => [0, 1, 2, 3].map((column) => Number(m[`M${row}${column}`] ?? (row === column ? 1 : 0)))),
      });
    }

    return {
      units: unitName(doc.settings.modelUnitSystem, rhino),
      tolerance: doc.settings.modelAbsoluteTolerance > 0 ? doc.settings.modelAbsoluteTolerance : 0.001,
      links,
      others,
    };
  } finally {
    doc.delete();
  }
}

// ---- reading -------------------------------------------------------------------

function objectTypes(rhino) {
  const types = {};
  for (const name of ['Point', 'PointSet', 'Curve', 'Brep', 'Mesh', 'Annotation', 'TextDot', 'Extrusion']) {
    types[name] = rhino.ObjectType[name].value;
  }
  return types;
}

// The layers by index, each with its full path, its color, and whether it is visible
// through all its parents. A layer's own switch says nothing about its parents.
function readLayers(doc) {
  const byId = new Map();
  const layers = [];
  for (let index = 0; index < doc.layers.count; index += 1) {
    const layer = doc.layers.get(index);
    const color = layer.color ?? { r: 0, g: 0, b: 0 };
    const read = { path: layer.fullPath || layer.name, color: [color.r, color.g, color.b], own: layer.isVisible !== false, parent: layer.parentLayerId, id: layer.id };
    layers[layer.index ?? index] = read;
    byId.set(read.id, read);
  }
  for (const layer of layers) {
    if (!layer) continue;
    let visible = layer.own;
    const seen = new Set();
    for (let parent = byId.get(layer.parent); visible && parent && !seen.has(parent.id); parent = byId.get(parent.parent)) {
      seen.add(parent.id);
      visible = parent.own;
    }
    layer.visible = visible;
  }
  return layers;
}

function readGroups(doc) {
  const names = [];
  const table = doc.allGroups;
  if (!table) return names;
  for (let index = 0; index < table.count; index += 1) {
    const group = table.get(index);
    names[group.index ?? index] = group.name || `group ${index + 1}`;
  }
  return names;
}

// Color source 1 is the object's own color; anything else follows the layer here.
function objectColor(attributes, layer) {
  if ((attributes.colorSource?.value ?? 0) === 1 && attributes.objectColor) {
    return [attributes.objectColor.r, attributes.objectColor.g, attributes.objectColor.b];
  }
  return layer?.color ?? [128, 128, 128];
}

function unitName(unitSystem, rhino) {
  const value = unitSystem?.value;
  for (const [name, entry] of Object.entries(rhino.UnitSystem)) {
    if (entry?.value === value && typeof value === 'number') {
      if (name === 'None' || name === 'Unset' || name === 'CustomUnits') return null;
      return name.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
    }
  }
  return null;
}

function readBrep(brep, rhino, tolerance, kind) {
  const cloud = new Cloud();
  const triangles = new Triangles();
  const faces = { total: brep.faces.count, plane: 0, cylinder: 0, sphere: 0, cone: 0, torus: 0, other: 0 };
  const rounds = [];
  const spheres = [];
  const tori = [];
  // Round faces whose farthest point may lie between the corners of their mesh.
  const curved = [];

  for (let index = 0; index < brep.faces.count; index += 1) {
    const face = brep.faces.get(index);
    const mesh = face.getMesh(rhino.MeshType.Any);
    const vertices = mesh ? Array.from(mesh.vertices.toFloatArray()) : [];
    if (mesh) {
      triangles.add(vertices, Array.from(mesh.faces.toIntArray(true)));
      cloud.addFlat(vertices, 'mesh');
    }

    if (face.isPlanar(tolerance)) {
      faces.plane += 1;
    } else if (face.isCylinder(tolerance)) {
      faces.cylinder += 1;
      const [found, cylinder] = face.tryGetCylinder(tolerance);
      if (found) {
        const round = readCylinderFace(face, cylinder, vertices);
        rounds.push(round);
        curved.push({ kind: 'cylinder', ...round });
      }
    } else if (face.isSphere(tolerance)) {
      faces.sphere += 1;
      const [found, sphere] = face.tryGetSphere(tolerance);
      if (found) {
        const read = { center: point(sphere.EquatorialPlane.Origin), radius: sphere.Radius };
        spheres.push(read);
        curved.push({ kind: 'sphere', ...read });
      }
    } else if (face.isCone(tolerance)) {
      faces.cone += 1;
    } else if (face.isTorus(tolerance)) {
      faces.torus += 1;
      const [found, torus] = face.tryGetTorus(tolerance);
      if (found) {
        const read = { center: point(torus.Plane.Origin), normal: point(torus.Plane.ZAxis), major: torus.MajorRadius, minor: torus.MinorRadius };
        tori.push(read);
        curved.push({ kind: 'torus', ...read });
      }
    } else {
      faces.other += 1;
    }
  }

  for (let index = 0; index < brep.vertices.count; index += 1) cloud.add(point(brep.vertices.get(index).location), 'edge');
  addEdges(brep, cloud, tolerance);

  const hasMesh = triangles.count > 0;
  const closed = brep.isSolid === true;
  return {
    kind,
    closed,
    faces,
    rounds,
    spheres,
    tori,
    extents: cloud.extents(tolerance, curved, hasMesh ? null : box(brep)),
    volume: closed && hasMesh ? triangles.volume() : null,
    mesh: hasMesh ? triangles.data() : null,
  };
}

// An extrusion is what Rhino's Box and Cylinder commands make. Its one stored mesh is on
// the extrusion itself; its faces and edges are those of its brep form, which has no meshes.
function readExtrusion(extrusion, rhino, tolerance) {
  const brep = extrusion.toBrep(true);
  const mesh = extrusion.getMesh(rhino.MeshType.Any);
  const read = brep ? readBrep(brep, rhino, tolerance, 'extrusion') : { kind: 'extrusion', closed: extrusion.isSolid === true, faces: null, rounds: [], spheres: [], tori: [], extents: null, volume: null, mesh: null };

  if (mesh) {
    const triangles = new Triangles();
    const vertices = Array.from(mesh.vertices.toFloatArray());
    triangles.add(vertices, Array.from(mesh.faces.toIntArray(true)));
    read.mesh = triangles.data();
    read.volume = read.closed ? triangles.volume() : null;
    // The box of an extrusion itself is exact, so it settles what the edges leave open.
    const own = box(extrusion);
    if (own) read.extents = { min: own.min, max: own.max, about: false, loose: false };
  }
  return read;
}

function readMesh(mesh) {
  const triangles = new Triangles();
  const vertices = Array.from(mesh.vertices.toFloatArray());
  triangles.add(vertices, Array.from(mesh.faces.toIntArray(true)));
  const cloud = new Cloud();
  cloud.addFlat(vertices, 'edge');
  const closed = mesh.isClosed === true;
  return {
    kind: 'mesh',
    closed,
    faces: null,
    rounds: [],
    spheres: [],
    tori: [],
    triangleCount: triangles.count,
    extents: cloud.extents(0, [], null),
    volume: closed ? triangles.volume() : null,
    mesh: triangles.data(),
  };
}

// One cylinder face: its axis and radius, whether the solid is inside it (a cylinder, a
// rounded edge) or around it (a hole, a rounded inside corner), how far around the axis it
// goes, and its length along the axis.
function readCylinderFace(face, cylinder, vertices) {
  const origin = point(cylinder.BasePlane.Origin);
  const axis = unit(point(cylinder.BasePlane.ZAxis));
  const xAxis = point(cylinder.BasePlane.XAxis);
  const yAxis = point(cylinder.BasePlane.YAxis);
  const radius = cylinder.Radius;

  // The side of the face the solid is on. The normal of a face points out of the solid
  // (the package has turned it already where the face runs against its surface).
  const u = interval(face.domain(0));
  const v = interval(face.domain(1));
  const on = point(face.pointAt((u[0] + u[1]) / 2, (v[0] + v[1]) / 2));
  const normal = point(face.normalAt((u[0] + u[1]) / 2, (v[0] + v[1]) / 2));
  const fromAxis = subtract(subtract(on, origin), scale(axis, dot(subtract(on, origin), axis)));
  const outside = dot(normal, fromAxis) > 0;

  // How far around and how far along, from the corners of the face's mesh.
  const angles = [];
  let low = Infinity;
  let high = -Infinity;
  for (let index = 0; index < vertices.length; index += 3) {
    const offset = subtract([vertices[index], vertices[index + 1], vertices[index + 2]], origin);
    const along = dot(offset, axis);
    low = Math.min(low, along);
    high = Math.max(high, along);
    angles.push((Math.atan2(dot(offset, yAxis), dot(offset, xAxis)) * 180) / Math.PI);
  }
  const arc = angles.length > 2 ? arcOf(angles) : null;
  let full = arc !== null && arc.turn >= FULL_TURN_DEGREES;

  // A rounded edge is easiest to rebuild from the place where the two faces it joins would
  // meet without the rounding: out from the axis along the middle of the arc, far enough
  // to reach both faces. An arc near half a turn has no such place.
  let toMeeting = null;
  if (arc !== null && !full && arc.turn < 170) {
    const middle = (arc.middle * Math.PI) / 180;
    const reach = radius / Math.cos((arc.turn * Math.PI) / 360);
    toMeeting = add(scale(xAxis, Math.cos(middle) * reach), scale(yAxis, Math.sin(middle) * reach));
  }

  // A face without a mesh of its own (the faces of an extrusion): the surface says whether
  // it closes on itself, and how long it is.
  if (angles.length === 0) {
    full = face.isClosed(0) || face.isClosed(1);
    const [found, finite] = face.tryGetFiniteCylinder(1e-9);
    if (found && Number.isFinite(finite.Height1) && Number.isFinite(finite.Height2)) {
      const base = point(finite.BasePlane.Origin);
      const along = unit(point(finite.BasePlane.ZAxis));
      const ends = [finite.Height1, finite.Height2].map((height) => dot(subtract(add(base, scale(along, height)), origin), axis));
      low = Math.min(...ends);
      high = Math.max(...ends);
    }
  }
  const hasLength = Number.isFinite(low) && high > low;

  return {
    radius,
    axis,
    // The two ends of the axis along the face, or its origin twice when the length is not known.
    start: hasLength ? add(origin, scale(axis, low)) : origin,
    end: hasLength ? add(origin, scale(axis, high)) : origin,
    outside,
    full,
    measured: hasLength,
    // From the axis to where the two faces of a rounded edge meet, or null.
    toMeeting,
  };
}

// How many degrees a set of directions covers: a full turn less the widest gap between two
// neighbors.
function arcOf(angles) {
  const sorted = [...angles].sort((a, b) => a - b);
  let widest = sorted[0] + 360 - sorted[sorted.length - 1];
  let start = sorted[0];
  for (let index = 1; index < sorted.length; index += 1) {
    const gap = sorted[index] - sorted[index - 1];
    if (gap > widest) {
      widest = gap;
      start = sorted[index];
    }
  }
  // The arc starts after the widest gap; `middle` is the direction halfway along it.
  const turn = 360 - widest;
  return { turn, middle: start + turn / 2 };
}

// Adds what the edges reach. An edge is sampled, and where a sample is the farthest point
// of the edge in some direction, the true farthest point near it is searched for, so a
// number such as the end of an arc comes out exact.
function addEdges(brep, cloud, tolerance) {
  for (let index = 0; index < brep.edges.count; index += 1) {
    const edge = brep.edges.get(index);
    const [start, end] = interval(edge.domain);
    const at = (t) => point(edge.pointAt(t));
    if (edge.isLinear(tolerance)) {
      cloud.add(at(start), 'edge');
      cloud.add(at(end), 'edge');
      continue;
    }
    const step = (end - start) / EDGE_SAMPLES;
    const samples = [];
    for (let k = 0; k <= EDGE_SAMPLES; k += 1) samples.push(at(start + step * k));
    for (const sample of samples) cloud.add(sample, 'edge');

    for (let axis = 0; axis < 3; axis += 1) {
      for (const sign of [1, -1]) {
        let best = 0;
        for (let k = 1; k <= EDGE_SAMPLES; k += 1) if (sign * samples[k][axis] > sign * samples[best][axis]) best = k;
        if (best === 0 || best === EDGE_SAMPLES) continue;
        let low = start + step * (best - 1);
        let high = start + step * (best + 1);
        for (let round = 0; round < 40; round += 1) {
          const first = low + (high - low) / 3;
          const second = high - (high - low) / 3;
          if (sign * at(first)[axis] < sign * at(second)[axis]) low = first;
          else high = second;
        }
        cloud.add(at((low + high) / 2), 'edge');
      }
    }
  }
}

function box(geometry) {
  let found;
  try {
    found = geometry.getBoundingBox(true);
  } catch {
    return null;
  }
  if (!found?.Min || !found?.Max) return null;
  const min = point(found.Min);
  const max = point(found.Max);
  return min.every(Number.isFinite) && max.every(Number.isFinite) && min.every((value, axis) => value <= max[axis]) ? { min, max } : null;
}

const point = (value) => [value.X, value.Y, value.Z];
const interval = (value) => [value.T0, value.T1];

// ---- geometry in plain numbers --------------------------------------------------------

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const subtract = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a, factor) => [a[0] * factor, a[1] * factor, a[2] * factor];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => scale(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));

// The points an object reaches, in two kinds: what its edges and corners reach, which is
// exact, and what the corners of its display mesh reach, which can fall a little short on
// a round face.
class Cloud {
  constructor() {
    this.edge = emptyExtents();
    this.mesh = emptyExtents();
  }

  add(p, kind) {
    const target = this[kind];
    for (let axis = 0; axis < 3; axis += 1) {
      if (p[axis] < target.min[axis]) target.min[axis] = p[axis];
      if (p[axis] > target.max[axis]) target.max[axis] = p[axis];
    }
  }

  addFlat(values, kind) {
    for (let index = 0; index < values.length; index += 3) this.add([values[index], values[index + 1], values[index + 2]], kind);
  }

  /**
   * The extents of everything added.
   *
   * Where the mesh reaches past the edges, the farthest point is on a round face. A whole
   * cylinder, sphere or torus that the mesh comes close to gives the exact number; without
   * one the mesh's number stands and the extents are marked "about".
   *
   * @param {number} tolerance
   * @param {object[]} curved the round faces of the object
   * @param {{ min: number[], max: number[] } | null} looseBox the object's own box, used only
   *   when it has no mesh; it can be too large
   */
  extents(tolerance, curved, looseBox) {
    const min = [0, 0, 0];
    const max = [0, 0, 0];
    let about = false;
    if (!Number.isFinite(this.edge.min[0]) && !Number.isFinite(this.mesh.min[0])) {
      return looseBox ? { min: looseBox.min, max: looseBox.max, about: true, loose: true } : null;
    }

    for (let axis = 0; axis < 3; axis += 1) {
      for (const sign of [1, -1]) {
        const key = sign === 1 ? 'max' : 'min';
        const fromEdges = this.edge[key][axis];
        const fromMesh = this.mesh[key][axis];
        let value = Number.isFinite(fromEdges) ? fromEdges : fromMesh;
        if (Number.isFinite(fromMesh) && sign * fromMesh > sign * value + tolerance) {
          const exact = farthestOfRounds(curved, axis, sign, fromMesh);
          if (exact === null) about = true;
          value = exact ?? fromMesh;
        }
        (sign === 1 ? max : min)[axis] = value;
      }
    }
    // Without a mesh the edges are all there is, and a round face may reach past them.
    const loose = !Number.isFinite(this.mesh.min[0]) && curved.length > 0;
    return { min, max, about: about || loose, loose };
  }
}

function emptyExtents() {
  return { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
}

// The farthest point of a round face along a world axis, when the mesh shows that the face
// goes that far: the mesh's number must be within a small part of the radius of it.
function farthestOfRounds(curved, axis, sign, fromMesh) {
  const direction = [0, 0, 0];
  direction[axis] = sign;
  let best = null;
  for (const face of curved) {
    let reach;
    let radius;
    if (face.kind === 'sphere') {
      radius = face.radius;
      reach = dot(face.center, direction) + radius;
    } else if (face.kind === 'cylinder') {
      const across = Math.sqrt(Math.max(0, 1 - dot(face.axis, direction) ** 2));
      radius = face.radius * across;
      reach = Math.max(dot(face.start, direction), dot(face.end, direction)) + radius;
    } else {
      const across = Math.sqrt(Math.max(0, 1 - dot(unit(face.normal), direction) ** 2));
      radius = face.major * across + face.minor;
      reach = dot(face.center, direction) + radius;
    }
    const short = reach - sign * fromMesh;
    if (short >= -1e-9 && short <= radius * MESH_SAG + 1e-9 && (best === null || short < best.short)) best = { short, value: sign * reach };
  }
  return best?.value ?? null;
}

// The triangles of an object's display mesh, joined into one set.
class Triangles {
  constructor() {
    this.positions = [];
    this.indices = [];
  }

  get count() {
    return this.indices.length / 3;
  }

  add(vertices, indices) {
    const offset = this.positions.length / 3;
    for (const value of vertices) this.positions.push(value);
    for (const index of indices) this.indices.push(index + offset);
  }

  // The volume a closed set of triangles holds.
  volume() {
    const p = this.positions;
    let six = 0;
    for (let index = 0; index < this.indices.length; index += 3) {
      const a = this.indices[index] * 3;
      const b = this.indices[index + 1] * 3;
      const c = this.indices[index + 2] * 3;
      six += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
    }
    return Math.abs(six) / 6;
  }

  data() {
    return { positions: Float64Array.from(this.positions), indices: Uint32Array.from(this.indices) };
  }
}

// ---- writing --------------------------------------------------------------------------

const SHAPE_WORDS = {
  brep: ['Closed solid (brep)', 'Open surface (brep)'],
  extrusion: ['Closed solid (extrusion)', 'Open extrusion'],
  mesh: ['Closed mesh', 'Open mesh'],
};

function describeShape(shape, position) {
  const words = SHAPE_WORDS[shape.kind][shape.closed ? 0 : 1];
  const named = shape.name === '' ? 'no name' : `name "${shape.name}"`;
  const grouped = shape.groups.length > 0 ? `, in the group ${shape.groups.map((name) => `"${name}"`).join(', ')}` : '';
  const onLayer = shape.layer === '' ? '' : `layer "${shape.layer}", `;
  const lines = [`${position}. ${words}, ${onLayer}${named}${grouped}`];

  const extents = shape.extents;
  if (extents) {
    const size = extents.max.map((value, axis) => value - extents.min[axis]);
    const center = extents.max.map((value, axis) => (value + extents.min[axis]) / 2);
    const note = extents.loose
      ? ' These numbers are loose: the file holds no display mesh for this object.'
      : extents.about
        ? ' A round face may reach a little further than these numbers.'
        : '';
    lines.push(
      `   extents: ${AXES.map((axis, index) => `${axis} ${number(extents.min[index])} to ${number(extents.max[index])}`).join(', ')}` +
        `  (size ${size.map((value) => number(value)).join(' x ')}, center ${center.map((value) => number(value)).join(', ')})${note}`,
    );
  }

  if (shape.faces) {
    const classes = [
      [shape.faces.plane, 'plane', 'planes'],
      [shape.faces.cylinder, 'cylinder', 'cylinders'],
      [shape.faces.sphere, 'sphere', 'spheres'],
      [shape.faces.cone, 'cone', 'cones'],
      [shape.faces.torus, 'torus', 'tori'],
      [shape.faces.other, 'other', 'other'],
    ].filter(([count]) => count > 0).map(([count, one, many]) => `${count} ${count === 1 ? one : many}`);
    lines.push(`   faces: ${shape.faces.total} (${classes.join(', ')})`);
  } else if (shape.kind === 'mesh') {
    lines.push(`   triangles: ${shape.triangleCount}`);
  }

  for (const line of describeRounds(shape.rounds)) lines.push(`   ${line}`);
  for (const [text, count] of tally(shape.spheres.map((sphere) => `radius ${number(sphere.radius)}, center ${sphere.center.map((value) => number(value)).join(', ')}`))) {
    lines.push(`   ${count === 1 ? 'sphere face' : `${count} sphere faces`}: ${text}`);
  }
  for (const [text, count] of tally(shape.tori.map((torus) => `ring radius ${number(torus.major)}, tube radius ${number(torus.minor)}`))) {
    lines.push(`   ${count === 1 ? 'torus face' : `${count} torus faces`}: ${text}`);
  }

  if (shape.volume !== null) {
    if (shape.kind === 'mesh') {
      lines.push(`   volume: ${number(shape.volume, 4)}`);
    } else {
      const round = shape.faces ? shape.faces.total - shape.faces.plane > 0 : true;
      lines.push(`   volume, from the display mesh${round ? ', up to about 2 percent low on round parts' : ''}: ${number(shape.volume, 4)}`);
    }
  }
  return lines;
}

// The cylinder faces in groups of the same kind, radius and direction, each group with the
// places of its axes. This is where hole and fillet sizes come from.
function describeRounds(rounds) {
  const groups = new Map();
  for (const round of rounds) {
    const along = AXES.findIndex((_, axis) => Math.abs(Math.abs(round.axis[axis]) - 1) < 1e-6);
    const kind = round.full ? (round.outside ? 'cylinder' : 'hole') : round.outside ? 'rounded edge' : 'rounded inside corner';
    const direction = along === -1 ? `along the direction ${round.axis.map((value) => number(value, 3)).join(', ')}` : `along ${AXES[along]}`;

    // A rounded edge is placed by where its two faces would meet; anything else by its axis.
    const meets = !round.full && round.toMeeting !== null;
    const from = meets ? add(round.start, round.toMeeting) : round.start;
    const to = meets ? add(round.end, round.toMeeting) : round.end;
    const placedBy = meets ? 'the two faces of each meeting at' : 'axis at';

    let place;
    let span = '';
    if (along === -1) {
      place = `from ${from.map((value) => number(value)).join(', ')} to ${to.map((value) => number(value)).join(', ')}`;
    } else {
      const others = [0, 1, 2].filter((axis) => axis !== along);
      place = `(${others.map((axis) => number(from[axis])).join(', ')})`;
      if (round.measured) {
        const ends = [round.start[along], round.end[along]].sort((a, b) => a - b);
        span = `, ${AXES[along]} ${number(ends[0])} to ${number(ends[1])}`;
      }
    }
    const key = `${kind}|${number(round.radius)}|${direction}|${placedBy}|${along === -1 ? place : span}`;
    if (!groups.has(key)) groups.set(key, { kind, radius: round.radius, direction, span, along, placedBy, places: [] });
    groups.get(key).places.push(place);
  }

  const plural = { cylinder: 'cylinders', hole: 'holes', 'rounded edge': 'rounded edges', 'rounded inside corner': 'rounded inside corners' };
  const lines = [];
  for (const group of groups.values()) {
    // A hole that is cut in two half faces shows up twice at one place.
    const places = [...new Set(group.places)];
    const count = places.length;
    const head = `${count === 1 ? `1 ${group.kind}` : `${count} ${plural[group.kind]}`}, radius ${number(group.radius)}, ${group.direction}${group.span}`;
    if (group.along === -1) {
      lines.push(`${head}, ${group.placedBy === 'axis at' ? 'axis' : 'the two faces of each meeting along the line'} ${places.join('; ')}`);
    } else {
      const others = [0, 1, 2].filter((axis) => axis !== group.along).map((axis) => AXES[axis]);
      const shown = places.slice(0, 12).join(', ');
      lines.push(`${head}, ${group.placedBy} (${others.join(', ')}) ${shown}${places.length > 12 ? `, and ${places.length - 12} more` : ''}`);
    }
  }
  return lines;
}

function tally(texts) {
  const counts = new Map();
  for (const text of texts) counts.set(text, (counts.get(text) ?? 0) + 1);
  return [...counts.entries()];
}

// The box around the whole model, as an Import line of a list places the file: its
// center is the point that lands on the place. It is the box around the shapes the
// inventory lists, and around the shapes that are hidden on a shown layer, which Rhino
// brings along when it links the file.
function wholeModelLines(model) {
  const hiddenShown = model.hiddenShown ?? [];
  const boxes = [...model.shapes.map((shape) => shape.extents).filter(Boolean), ...hiddenShown];
  if (boxes.length === 0) return [];

  const min = [0, 1, 2].map((axis) => Math.min(...boxes.map((entry) => entry.min[axis])));
  const max = [0, 1, 2].map((axis) => Math.max(...boxes.map((entry) => entry.max[axis])));
  const size = max.map((value, axis) => value - min[axis]);
  const center = max.map((value, axis) => (value + min[axis]) / 2);
  const note = model.shapes.some((shape) => shape.extents?.loose)
    ? ' These numbers are loose: the file holds no display mesh for one of its objects.'
    : model.shapes.some((shape) => shape.extents?.about)
      ? ' A round face may reach a little further than these numbers.'
      : '';

  const lines = [
    `Whole model: extents ${AXES.map((axis, index) => `${axis} ${number(min[index])} to ${number(max[index])}`).join(', ')}` +
      `  (size ${size.map((value) => number(value)).join(' x ')}, center ${center.map((value) => number(value)).join(', ')})${note}`,
  ];
  if (hiddenShown.length > 0) {
    lines.push(
      hiddenShown.length === 1
        ? '  This box takes in one object that is hidden in the file, on a layer that is shown. It is not listed below, and it comes along when the file is imported.'
        : `  This box takes in ${hiddenShown.length} objects that are hidden in the file, on layers that are shown. They are not listed below, and they come along when the file is imported.`,
    );
  }
  return lines;
}

function boxVolume(extents) {
  if (!extents) return 0;
  return extents.max.reduce((product, value, axis) => product * Math.max(value - extents.min[axis], 0), 1);
}

// A number rounded to five decimals, or to as many as given, without trailing zeros.
function number(value, decimals = 5) {
  const rounded = Number(value.toFixed(decimals));
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

function hexColor(color) {
  return `#${color.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * @typedef {object} Model
 * @property {string | null} units the unit system in words, such as "inches"
 * @property {number} tolerance
 * @property {object[]} shapes the solids, surfaces and meshes
 * @property {{ curves: number, points: number, annotations: number, other: number, hidden: number }} others
 * @property {Array<{ min: number[], max: number[] }>} [hiddenShown] the boxes of the shapes that
 *   are hidden on a shown layer; a mesh file has none
 * @property {Array<{ path: string, color: number[] }>} layers the layers the shapes are on
 */
