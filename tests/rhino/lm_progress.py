# -*- coding: utf-8 -*-
"""
Progress suite: tests/progress.md builds the module that tests/progress.3dm holds.

The model is edited by hand between releases, so this suite runs only when asked
for by name (-Suite progress); the everyday suites never open it.

The model is read from disk with File3dm.Read. Nothing is opened as a document,
changed or saved. Every brep and extrusion on a visible layer (parents included)
is an object of the module; curves are construction and are counted but not
graded, and hidden layers hold backups, support geometry and dimensions, so they
are left out without naming them here.

The list then runs on the test document as Rhino's template made it (its own
Document block gives the units and the tolerance), and every model object is graded
against the built object on the same layer path that stands in for it:

    Exact    same solidity, box within BOX_TOLERANCE, volume (solids) or area
             (open breps) within VOLUME_SHARE, centroid within
             CENTROID_TOLERANCE, and the same face count
    Match    all of Exact but the face count
    Near     a partner whose box overlaps by at least half of the larger box,
             but that fails a Match test; must be named in KNOWN_DIFFERENCES
    Missing  no partner

A built object without a model partner is Extra. The accuracy is
(Exact + Match) / model objects. Object names are not compared: the model's
come from earlier runs and hand work.

Volumes are measured twice when the breps disagree. Rhino integrates a brep's
volume over its trimmed faces, and hand booleans can leave trim curves that only
approximate the edges they follow: the model holds plated holes with identical
surfaces whose brep volumes differ by up to 3 percent, and a chip whose volume
Rhino cannot compute at all. When the brep volume or volume centroid of a pair
is missing or out of tolerance, both sides are meshed with the same settings,
and the mesh volumes and centroids decide both tests. A mesh follows the edges
in space, not the trims, so it measures the shape.
"""

import math
import os
import re

import Rhino

import lm_harness as h

SUITE = h.Suite("progress", "tests/progress.md builds the module as tests/progress.3dm holds it.")

BOX_TOLERANCE = 0.002
VOLUME_SHARE = 0.01
CENTROID_TOLERANCE = 0.002
OVERLAP_SHARE = 0.5
ACCURACY_NEEDED = 95.0
FACE_TOLERANCE = 0.00001
MESH_EDGE_SHARE = 0.02
MESH_ANGLE = math.radians(2)

# Objects the list cannot build as the model holds them, so they are graded Near.
# Each entry: the end of the layer path, how many objects it covers, and why.
KNOWN_DIFFERENCES = [
    ("::Input Capacitor (C inp.)::solder", 2,
     "sculpted by hand: open ruled surfaces from a rounded outline up to an arched ridge; the list builds the "
     "outline of the bottom face, extruded to the height of the piece, as a closed stand-in"),
    ("::Output Capacitor (C out.)::solder", 2,
     "sculpted by hand: open ruled surfaces from a rounded outline up to an arched ridge; the list builds the "
     "outline of the bottom face, extruded to the height of the piece, as a closed stand-in"),
    ("::Diode::solder", 2,
     "sculpted by hand: domes from a rail revolve, part ellipse and part hand work, cut off by the diode's end "
     "face; the list builds a box of the piece's extents as a stand-in"),
]

AUTO_GROUP = re.compile(r"^Group\d+$")
GRADES = ["exact", "match", "near", "missing"]


# ---- Describing objects -------------------------------------------------------


def _as_brep(geometry):
    if isinstance(geometry, Rhino.Geometry.Extrusion):
        return geometry.ToBrep(True)
    if isinstance(geometry, Rhino.Geometry.Brep):
        return geometry
    return None


def _face_class(face):
    if face.IsPlanar(FACE_TOLERANCE):
        return "plane"
    if face.IsCylinder(FACE_TOLERANCE):
        return "cylinder"
    if face.IsCone(FACE_TOLERANCE):
        return "cone"
    if face.IsSphere(FACE_TOLERANCE):
        return "sphere"
    if face.IsTorus(FACE_TOLERANCE):
        return "torus"
    return "other"


def _point(point):
    return [float(point.X), float(point.Y), float(point.Z)]


def _describe(geometry, path, groups, name):
    """Everything graded or reported about one object, read the same way for both sides."""
    box = geometry.GetBoundingBox(True)
    item = {
        "path": path,
        "name": name,
        "box": [float(box.Min.X), float(box.Min.Y), float(box.Min.Z),
                float(box.Max.X), float(box.Max.Y), float(box.Max.Z)],
        "groups": sorted(groups),
        "kind": "curve",
        "solid": False,
        "faces": 0,
        "classes": {},
        "volume": None,
        "volume_centroid": None,
        "area": None,
        "area_centroid": None,
    }
    brep = _as_brep(geometry)
    if brep is None:
        return item
    item["kind"] = "brep"
    item["brep"] = brep
    item["solid"] = bool(brep.IsSolid)
    item["faces"] = int(brep.Faces.Count)
    classes = {}
    for face in brep.Faces:
        kind = _face_class(face)
        classes[kind] = classes.get(kind, 0) + 1
    item["classes"] = classes
    area = Rhino.Geometry.AreaMassProperties.Compute(brep)
    if area is not None:
        item["area"] = abs(float(area.Area))
        item["area_centroid"] = _point(area.Centroid)
    if brep.IsSolid:
        mass = Rhino.Geometry.VolumeMassProperties.Compute(brep)
        if mass is not None:
            item["volume"] = abs(float(mass.Volume))
            item["volume_centroid"] = _point(mass.Centroid)
    return item


def _wanted(geometry):
    return isinstance(geometry, (Rhino.Geometry.Brep, Rhino.Geometry.Extrusion, Rhino.Geometry.Curve))


# ---- The model ---------------------------------------------------------------


def _read_model(path):
    """Settings, visible objects, layers and groups of the model, read without opening it."""
    model = Rhino.FileIO.File3dm.Read(path)
    if model is None:
        raise h.Failure("could not read %s" % path)

    layers = {}
    for layer in model.AllLayers:
        layers[str(layer.Id)] = layer

    def chain(layer):
        levels = []
        while layer is not None:
            levels.insert(0, layer)
            parent = str(layer.ParentLayerId)
            layer = layers.get(parent) if parent in layers else None
        return levels

    layer_colors = {}
    for layer in model.AllLayers:
        full = "::".join([str(level.Name) for level in chain(layer)])
        layer_colors[full] = (int(layer.Color.R), int(layer.Color.G), int(layer.Color.B))

    group_names = {}
    for group in model.AllGroups:
        group_names[int(group.Index)] = str(group.Name)

    objects = []
    for obj in model.Objects:
        geometry = obj.Geometry
        if geometry is None or not _wanted(geometry):
            continue
        layer = model.AllLayers.FindIndex(obj.Attributes.LayerIndex)
        if layer is None:
            continue
        levels = chain(layer)
        if not all(bool(level.IsVisible) for level in levels) or not obj.Attributes.Visible:
            continue
        path = "::".join([str(level.Name) for level in levels])
        groups = [group_names.get(int(index), "?") for index in (obj.Attributes.GetGroupList() or [])]
        objects.append(_describe(geometry, path, groups, str(obj.Attributes.Name or "")))

    objects.sort(key=lambda item: (item["path"], item["box"]))
    return model.Settings, objects, layer_colors


def _read_built(doc, object_ids):
    objects = []
    for object_id in object_ids:
        obj = doc.Objects.FindId(object_id)
        if obj is None or not _wanted(obj.Geometry):
            continue
        path = str(doc.Layers[obj.Attributes.LayerIndex].FullPath)
        groups = [str(doc.Groups.FindIndex(index).Name) for index in (obj.Attributes.GetGroupList() or [])]
        objects.append(_describe(obj.Geometry, path, groups, str(obj.Attributes.Name or "")))
    objects.sort(key=lambda item: (item["path"], item["box"]))
    return objects


def _built_layer_colors(doc):
    colors = {}
    for layer in doc.Layers:
        if layer.IsDeleted:
            continue
        colors[str(layer.FullPath)] = (int(layer.Color.R), int(layer.Color.G), int(layer.Color.B))
    return colors


# ---- Grading -----------------------------------------------------------------


def _box_gap(a, b):
    return max([abs(a["box"][i] - b["box"][i]) for i in range(6)])


def _distance(a, b):
    if a is None or b is None:
        return None
    return math.sqrt(sum([(a[i] - b[i]) ** 2 for i in range(3)]))


def _share(a, b):
    if a is None or b is None:
        return None
    return abs(a - b) / max(abs(a), 1e-15)


def _mesh_mass(item):
    """
    Volume and volume centroid of a fine render mesh of the solid, made the same way for
    both sides: edges no longer than MESH_EDGE_SHARE of the box diagonal and MESH_ANGLE
    apart around curves. (None, None) for anything that is not a closed solid. Cached.
    """
    if "mesh_mass" in item:
        return item["mesh_mass"]
    value = (None, None)
    brep = item.get("brep")
    if brep is not None and brep.IsSolid:
        parameters = Rhino.Geometry.MeshingParameters.QualityRenderMesh
        parameters.MaximumEdgeLength = brep.GetBoundingBox(True).Diagonal.Length * MESH_EDGE_SHARE
        # Two degrees between mesh edges around a curve keeps the chord error near 0.02 percent.
        parameters.GridAngle = MESH_ANGLE
        parameters.RefineAngle = MESH_ANGLE
        meshes = Rhino.Geometry.Mesh.CreateFromBrep(brep, parameters)
        if meshes:
            joined = Rhino.Geometry.Mesh()
            for mesh in meshes:
                joined.Append(mesh)
            mass = Rhino.Geometry.VolumeMassProperties.Compute(joined)
            if mass is not None:
                value = (abs(float(mass.Volume)), _point(mass.Centroid))
    item["mesh_mass"] = value
    return value


def _by_mesh(model_item, built_item):
    """
    For two solids whose brep volume or volume centroid is missing or out of tolerance:
    how far their mesh volumes and mesh centroids are apart, as (share, gap). None when
    the brep measures already agree, or the pair is not two solids.
    """
    if not (model_item["solid"] and built_item["solid"]):
        return None
    share = _share(model_item["volume"], built_item["volume"])
    gap = _distance(model_item["volume_centroid"], built_item["volume_centroid"])
    if share is not None and share <= VOLUME_SHARE and gap is not None and gap <= CENTROID_TOLERANCE:
        return None
    model_volume, model_centroid = _mesh_mass(model_item)
    built_volume, built_centroid = _mesh_mass(built_item)
    return _share(model_volume, built_volume), _distance(model_centroid, built_centroid)


def _measures(model_item, built_item):
    """The measure, its centroid gap and which kind they are ("volume" or "area")."""
    if model_item["solid"] and built_item["solid"]:
        return "volume", _share(model_item["volume"], built_item["volume"]),             _distance(model_item["volume_centroid"], built_item["volume_centroid"])
    return "area", _share(model_item["area"], built_item["area"]),         _distance(model_item["area_centroid"], built_item["area_centroid"])


def _percent(share):
    return "?" if share is None else "%.1f%%" % (share * 100)


def _length(gap):
    return "?" if gap is None else "%.4f" % gap


def _failed_tests(model_item, built_item):
    """The Match tests a pair fails, by name; empty when it is Exact or Match."""
    failed = []
    if model_item["solid"] != built_item["solid"]:
        failed.append("solidity (model %s, list %s)" % (_yes(model_item["solid"]), _yes(built_item["solid"])))
    gap = _box_gap(model_item, built_item)
    if gap > BOX_TOLERANCE:
        failed.append("box gap %.4f" % gap)
    if model_item["solid"] == built_item["solid"]:
        kind, share, centroid = _measures(model_item, built_item)
        mesh = _by_mesh(model_item, built_item)
        if mesh is not None:
            # The breps disagree or cannot be measured: the meshes decide both tests.
            mesh_share, mesh_gap = mesh
            if mesh_share is None or mesh_share > VOLUME_SHARE:
                failed.append("volume off by %s (meshes %s)" % (_percent(share), _percent(mesh_share)))
            if mesh_gap is None or mesh_gap > CENTROID_TOLERANCE:
                failed.append("volume centroid off by %s (meshes %s)" % (_length(centroid), _length(mesh_gap)))
            return failed
        if share is None or share > VOLUME_SHARE:
            failed.append("%s off by %s" % (kind, _percent(share)))
        if centroid is None or centroid > CENTROID_TOLERANCE:
            failed.append("%s centroid off by %s" % (kind, _length(centroid)))
    return failed


def _grade(model_item, built_item):
    if built_item is None:
        return "missing"
    if _failed_tests(model_item, built_item):
        return "near"
    if model_item["faces"] != built_item["faces"]:
        return "match"
    return "exact"


def _overlap_share(a, b):
    """Volume of the overlap of two boxes over the volume of the larger one."""
    overlap = 1.0
    volume_a = 1.0
    volume_b = 1.0
    for i in range(3):
        length_a = a["box"][i + 3] - a["box"][i]
        length_b = b["box"][i + 3] - b["box"][i]
        if max(length_a, length_b) < 1e-9:
            if abs(a["box"][i] - b["box"][i]) > BOX_TOLERANCE:
                return 0.0
            continue
        low = max(a["box"][i], b["box"][i])
        high = min(a["box"][i + 3], b["box"][i + 3])
        overlap *= max(0.0, high - low)
        volume_a *= length_a
        volume_b *= length_b
    larger = max(volume_a, volume_b)
    if larger <= 0:
        return 0.0
    return overlap / larger


def _pair(model_objects, built_objects):
    """
    Partners for the model objects: a strict pass on box gap first, best grade
    and smallest gap winning, then a loose pass on box overlap for what is left.
    Returns a dict of model index to built index.
    """
    partners = {}
    taken = set()

    rank = {"exact": 0, "match": 1, "near": 2}
    candidates = []
    for mi, model_item in enumerate(model_objects):
        for bi, built_item in enumerate(built_objects):
            if built_item["path"] != model_item["path"] or built_item["kind"] != "brep":
                continue
            gap = _box_gap(model_item, built_item)
            if gap <= BOX_TOLERANCE:
                candidates.append((rank[_grade(model_item, built_item)], gap, mi, bi))
    candidates.sort()
    for _, _, mi, bi in candidates:
        if mi in partners or bi in taken:
            continue
        partners[mi] = bi
        taken.add(bi)

    loose = []
    for mi, model_item in enumerate(model_objects):
        if mi in partners:
            continue
        for bi, built_item in enumerate(built_objects):
            if bi in taken or built_item["path"] != model_item["path"] or built_item["kind"] != "brep":
                continue
            share = _overlap_share(model_item, built_item)
            if share >= OVERLAP_SHARE:
                loose.append((-share, _box_gap(model_item, built_item), mi, bi))
    loose.sort()
    for _, _, mi, bi in loose:
        if mi in partners or bi in taken:
            continue
        partners[mi] = bi
        taken.add(bi)
    return partners


def _known_entry(path):
    for entry in KNOWN_DIFFERENCES:
        if path.endswith(entry[0]):
            return entry
    return None


# ---- Writing -----------------------------------------------------------------


def _objects(count):
    return "%d object%s" % (count, "" if count == 1 else "s")


def _yes(value):
    return "yes" if value else "no"


def _number(value, digits=6):
    if value is None:
        return "-"
    return ("%." + str(digits) + "f") % value


def _box_text(box):
    return "[" + ", ".join([_number(value, 4) for value in box]) + "]"


def _short(path):
    """The layer path without its root, so the tables stay readable."""
    parts = path.split("::")
    return "::".join(parts[1:]) if len(parts) > 1 else path


def _classes_text(item):
    order = ["plane", "cylinder", "cone", "sphere", "torus", "other"]
    return ", ".join(["%s %d" % (kind, item["classes"][kind]) for kind in order if kind in item["classes"]])


def _measure_text(item, kind):
    if kind == "volume":
        return "v " + _number(item["volume"])
    return "a " + _number(item["area"])


def _inventory(title, objects, left_out):
    lines = [title, ""]
    for index, item in enumerate(objects):
        lines.append("%s%d  %s" % (title[0].lower(), index + 1, _short(item["path"])))
        if item["name"]:
            lines.append("    name: %s" % item["name"])
        if item["kind"] == "brep":
            lines.append("    brep, solid: %s, faces: %d (%s)" % (_yes(item["solid"]), item["faces"], _classes_text(item)))
        else:
            lines.append("    curve")
        lines.append("    box: %s" % _box_text(item["box"]))
        if item["volume"] is not None:
            lines.append("    volume: %s at %s" % (_number(item["volume"]), _box_text(item["volume_centroid"])))
        if item["area"] is not None:
            lines.append("    area: %s at %s" % (_number(item["area"]), _box_text(item["area_centroid"])))
        if item["groups"]:
            lines.append("    groups: %s" % ", ".join(item["groups"]))
    lines.append("")
    lines.append("%d objects." % len(objects))
    for text in left_out:
        lines.append(text)
    return "\n".join(lines) + "\n"


# ---- Groups ------------------------------------------------------------------


def _group_members(objects):
    members = {}
    for index, item in enumerate(objects):
        for name in item["groups"]:
            members.setdefault(name, set()).add(index)
    return members


def _compare_groups(model_objects, built_objects, partners, model_left_out_groups):
    """Named groups hard, groups Rhino named itself as sets of partners. Returns (report, problems)."""
    report = []
    problems = []
    model_groups = _group_members(model_objects)
    built_groups = _group_members(built_objects)

    named = sorted([name for name in model_groups if not AUTO_GROUP.match(name)])
    for name in named:
        model_size = len(model_groups[name])
        built_size = len(built_groups.get(name, set()))
        if name not in built_groups:
            problems.append("group %s (%d objects in the model) is not in the build" % (name, model_size))
            report.append("  named %s: %d in the model, none in the build" % (name, model_size))
        elif model_size != built_size:
            problems.append("group %s holds %d objects in the model, %d in the build" % (name, model_size, built_size))
            report.append("  named %s: %d in the model, %d in the build" % (name, model_size, built_size))
        else:
            report.append("  named %s: %d objects, same in the build" % (name, model_size))

    built_sets = {}
    for name, members in built_groups.items():
        built_sets[name] = frozenset(members)

    auto = sorted([name for name in model_groups if AUTO_GROUP.match(name)])
    agreeing = 0
    unchecked = 0
    used = set(named)
    detail = []
    for name in auto:
        members = model_groups[name]
        if not all(mi in partners for mi in members):
            unchecked += 1
            detail.append("    %s (%s): %d without a partner, not checked"
                          % (name, _objects(len(members)), len([mi for mi in members if mi not in partners])))
            continue
        wanted = frozenset([partners[mi] for mi in members])
        found = [built for built, built_members in built_sets.items() if built_members == wanted]
        if found:
            agreeing += 1
            used.update(found)
            detail.append("    %s (%s): agrees with %s" % (name, _objects(len(members)), found[0]))
        else:
            detail.append("    %s (%s): no built group holds the same partners" % (name, _objects(len(members))))
    report.append("  grouping agreement: %d of %d groups Rhino named itself (%d not checked: members without a partner)"
                  % (agreeing, len(auto), unchecked))
    report.extend(detail)
    if model_left_out_groups:
        report.append("  groups that hold only left-out curves: %s" % ", ".join(sorted(model_left_out_groups)))

    extra = sorted([name for name in built_groups if name not in used and name not in model_groups])
    for name in extra:
        report.append("  in the build only: %s (%s)" % (name, _objects(len(built_groups[name]))))
    return report, problems


# ---- Layers ------------------------------------------------------------------


def _compare_layers(roots, model_colors, built_colors):
    report = []
    problems = []

    def under(path):
        for root in roots:
            if path == root or path.startswith(root + "::"):
                return True
        return False

    model_paths = sorted([path for path in model_colors if under(path)])
    built_paths = sorted([path for path in built_colors if under(path)])
    for path in model_paths:
        if path not in built_colors:
            problems.append("layer %s is not in the build" % _short(path))
            report.append("  missing: %s %s" % (_short(path), model_colors[path]))
        elif built_colors[path] != model_colors[path]:
            problems.append("layer %s is %s in the model, %s in the build"
                            % (_short(path), model_colors[path], built_colors[path]))
            report.append("  color: %s model %s, build %s" % (_short(path), model_colors[path], built_colors[path]))
    for path in built_paths:
        if path not in model_colors:
            problems.append("layer %s is in the build only" % _short(path))
            report.append("  extra: %s %s" % (_short(path), built_colors[path]))
    report.insert(0, "  %d layers under the root in the model, %d in the build, %d differences"
                  % (len(model_paths), len(built_paths), len(report)))
    return report, problems


# ---- The case ----------------------------------------------------------------


@SUITE.case("the progress list builds the module as the model holds it")
def progress_list_builds_the_model(context):
    doc = context.doc
    settings, model_all, model_colors = _read_model(os.path.join(context.tests_dir, "progress.3dm"))

    h.equal(str(settings.ModelUnitSystem), "Inches", "the model is in inches")
    h.equal(str(doc.ModelUnitSystem), "Inches", "the test document is in inches")

    model_objects = [item for item in model_all if item["kind"] == "brep"]
    left_out = [item for item in model_all if item["kind"] != "brep"]
    h.ok(len(model_objects) > 0, "the model has objects on visible layers")

    left_out_by_layer = {}
    for item in left_out:
        left_out_by_layer[item["path"]] = left_out_by_layer.get(item["path"], 0) + 1
    left_out_text = "%d curves left out, not graded: %s" % (
        len(left_out), ", ".join(["%s %d" % (_short(path), count) for path, count in sorted(left_out_by_layer.items())]) or "none")
    counted_groups = set()
    for item in model_objects:
        counted_groups.update(item["groups"])
    left_out_groups = set()
    for item in left_out:
        left_out_groups.update([name for name in item["groups"] if name not in counted_groups])

    # The list's own Document block sets its units and tolerance, so it runs on the
    # test document as Rhino's template made it.
    tolerance = doc.ModelAbsoluteTolerance
    before = context.object_ids()
    ran = context.lm.RunFile(os.path.join(context.tests_dir, "progress.md"))
    summary = str(context.lm.LastSummary)
    built_ids = context.added_ids_since(before)
    h.equal(doc.ModelAbsoluteTolerance, tolerance, "the run leaves the document's tolerance as it was")

    built_objects = _read_built(doc, built_ids)

    problems = []
    if not ran:
        problems.append("the list reported errors")
    if "Warnings:" in summary:
        problems.append("the list warned")

    partners = _pair(model_objects, built_objects)
    grades = {}
    for mi, model_item in enumerate(model_objects):
        built_item = built_objects[partners[mi]] if mi in partners else None
        grades[mi] = _grade(model_item, built_item)
    paired = set(partners.values())
    extras = [bi for bi in range(len(built_objects)) if bi not in paired]

    counts = {}
    for grade in GRADES:
        counts[grade] = len([mi for mi in grades if grades[mi] == grade])
    good = counts["exact"] + counts["match"]
    accuracy = 100.0 * good / len(model_objects)
    accuracy_line = "accuracy: %.1f%% (%d of %d: %d exact, %d match, %d near, %d missing, %d extra)" % (
        accuracy, good, len(model_objects), counts["exact"], counts["match"], counts["near"],
        counts["missing"], len(extras))

    if accuracy < ACCURACY_NEEDED:
        problems.append("accuracy %.1f%% is below %.1f%%" % (accuracy, ACCURACY_NEEDED))

    # Near objects must be known; known entries must cover what they say.
    covered = {}
    for mi in sorted(grades):
        if grades[mi] != "near":
            continue
        model_item = model_objects[mi]
        entry = _known_entry(model_item["path"])
        failed = "; ".join(_failed_tests(model_item, built_objects[partners[mi]]))
        if entry is None:
            problems.append("m%d %s is Near and not in KNOWN_DIFFERENCES: %s" % (mi + 1, _short(model_item["path"]), failed))
        else:
            covered[entry[0]] = covered.get(entry[0], 0) + 1
    known_report = []
    for ending, count, reason in KNOWN_DIFFERENCES:
        found = covered.get(ending, 0)
        known_report.append("  %s: %d listed, %d Near; %s" % (ending, count, found, reason))
        if found == 0:
            problems.append("KNOWN_DIFFERENCES entry %s is stale: it covers no Near object" % ending)
        elif found != count:
            problems.append("KNOWN_DIFFERENCES entry %s says %d objects, %d are Near" % (ending, count, found))

    for mi in sorted(grades):
        if grades[mi] == "missing":
            item = model_objects[mi]
            problems.append("m%d %s is Missing (box %s)" % (mi + 1, _short(item["path"]), _box_text(item["box"])))
    for bi in extras:
        item = built_objects[bi]
        problems.append("b%d %s: a built %s has no model partner (box %s)"
                        % (bi + 1, _short(item["path"]), item["kind"], _box_text(item["box"])))

    roots = sorted(set([item["path"].split("::")[0] for item in model_objects if "::" in item["path"]]))
    layer_report, layer_problems = _compare_layers(roots, model_colors, _built_layer_colors(doc))
    problems.extend(layer_problems)

    group_report, group_problems = _compare_groups(model_objects, built_objects, partners, left_out_groups)
    problems.extend(group_problems)

    # ---- artifacts ----
    h.write_text(context.artifact_path("progress-model.txt"),
                 _inventory("Model objects in tests/progress.3dm", model_objects, [left_out_text]))
    h.write_text(context.artifact_path("progress-built.txt"),
                 _inventory("Built objects from tests/progress.md", built_objects, []))

    lines = ["tests/progress.md against tests/progress.3dm", ""]
    lines.append("Grades: exact, match (face count differs), near (a Match test fails), missing.")
    lines.append("Box and centroid gaps within %.3f, volume or area within %d%%." % (BOX_TOLERANCE, int(VOLUME_SHARE * 100)))
    lines.append("")
    lines.append("| Model | Layer (below the root) | Grade | Built | Faces | Model measure | Built measure | Box gap | Centroid gap | Note |")
    lines.append("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |")
    for mi, model_item in enumerate(model_objects):
        grade = grades[mi]
        if mi in partners:
            built_item = built_objects[partners[mi]]
            kind, share, centroid = _measures(model_item, built_item)
            note = ""
            if grade == "near":
                entry = _known_entry(model_item["path"])
                note = "; ".join(_failed_tests(model_item, built_item))
                if entry is not None:
                    note = "known: " + note
            elif grade == "match":
                note = "faces %s / %s" % (_classes_text(model_item), _classes_text(built_item))
            mesh = _by_mesh(model_item, built_item)
            if grade != "near" and mesh is not None:
                note = ("%s; " % note if note else "") + "measured by mesh: volumes %s apart (breps %s), centroids %s" % (
                    "%.2f%%" % (mesh[0] * 100), _percent(share), _length(mesh[1]))
            lines.append("| m%d | %s | %s | b%d | %d / %d | %s | %s | %s | %s | %s |" % (
                mi + 1, _short(model_item["path"]), grade, partners[mi] + 1, model_item["faces"], built_item["faces"],
                _measure_text(model_item, kind), _measure_text(built_item, kind),
                _number(_box_gap(model_item, built_item), 4), _number(centroid, 4), note))
        else:
            kind = "volume" if model_item["solid"] else "area"
            lines.append("| m%d | %s | missing | - | %d / - | %s | - | - | - | %s |" % (
                mi + 1, _short(model_item["path"]), model_item["faces"], _measure_text(model_item, kind),
                _box_text(model_item["box"])))
    lines.append("")
    lines.append("Extra (built objects without a model partner): %s" % (len(extras) if extras else "none"))
    for bi in extras:
        item = built_objects[bi]
        lines.append("  b%d %s %s, faces %d, box %s" % (bi + 1, _short(item["path"]), item["kind"], item["faces"],
                                                      _box_text(item["box"])))
    lines.append("")
    lines.append(left_out_text)
    lines.append("")
    lines.append("Layers under the root:")
    lines.extend(layer_report)
    lines.append("")
    lines.append("Groups:")
    lines.extend(group_report)
    lines.append("")
    lines.append("Known differences:" if KNOWN_DIFFERENCES else "Known differences: none")
    lines.extend(known_report)
    lines.append("")
    lines.append("Run summary:")
    lines.extend(["  " + line for line in summary.splitlines()])
    lines.append("")
    lines.append("Problems:" if problems else "Problems: none")
    lines.extend(["  " + problem for problem in problems])
    lines.append("")
    lines.append(accuracy_line)
    h.write_text(context.artifact_path("progress-compare.txt"), "\n".join(lines) + "\n")

    context.artifact("progress-compare.txt", "tests/progress.md compared with tests/progress.3dm, graded")
    context.artifact("progress-model.txt", "Inventory of the model objects the progress suite grades")
    context.artifact("progress-built.txt", "Inventory of the objects tests/progress.md built")
    context.log("        %d model objects, %d built; %s" % (len(model_objects), len(built_objects), accuracy_line))

    if problems:
        shown = problems[:60]
        if len(problems) > len(shown):
            shown.append("... and %d more in tests/artifacts/progress-compare.txt" % (len(problems) - len(shown)))
        raise h.Failure("\n".join([accuracy_line] + shown))
