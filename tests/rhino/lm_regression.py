# -*- coding: utf-8 -*-
"""
Regression suite: the geometry a list produces does not drift.

Two kinds of check run over the same fixtures. First, explicit assertions with
numbers worked out by hand from the syntax rules, so a failure says exactly
which rule broke. Second, a golden fingerprint of every object each fixture
produces, which catches changes nobody thought to assert.

Accept intended changes by rerunning with LISTMODELING_UPDATE_GOLDEN=1 and
reviewing the diff.
"""

import Rhino
import System

import lm_harness as h

SUITE = h.Suite("regression", "Geometry produced by the fixture lists stays as documented.")


def _build(context, fixture_name):
    """Runs a fixture and returns (ran_without_errors, fingerprints, added_ids)."""
    before = context.object_ids()
    ran = context.lm.RunText(h.read_text(context.fixture(fixture_name)))
    return ran, context.added_since(before), context.added_ids_since(before)


def _size(item):
    """Width, depth and height of a fingerprint's bounding box, as x, y, z extents."""
    box = item["bbox"]
    return (round(box[3] - box[0], 4), round(box[4] - box[1], 4), round(box[5] - box[2], 4))


# ---- Orientation axis mapping ----------------------------------------------


@SUITE.case("every orientation maps height, width, depth and position as documented")
def orientation_axis_mapping(context):
    ran, added, _ = _build(context, "orientations.md")
    h.ok(ran, "orientations.md reported errors: %s" % context.lm.LastSummary)
    h.equal(len(added), 6, "one solid per orientation")

    # Each part is height 2, width 4, depth 1. The expected box comes straight
    # from the orientation table in docs/syntax.md.
    expected = {
        "Face Top":    [-2.0, -1.0, 0.0, 2.0, 1.0, 1.0],
        "Face Bottom": [8.0, -1.0, -1.0, 12.0, 1.0, 0.0],
        "Face Front":  [18.0, 0.0, -1.0, 22.0, 1.0, 1.0],
        "Face Back":   [28.0, -1.0, -1.0, 32.0, 0.0, 1.0],
        "Face Right":  [0.0, 38.0, -1.0, 1.0, 42.0, 1.0],
        "Face Left":   [-1.0, 48.0, -1.0, 0.0, 52.0, 1.0],
    }
    for name in sorted(expected.keys()):
        item = h.by_name(added, name)
        h.bbox_equal(item["bbox"], expected[name], "%s bounding box" % name)
        h.ok(item["solid"], "%s should be a closed solid" % name)
        h.equal(item["layer"], "Test_Orientations", "%s layer" % name)

    h.compare_golden(context, "rhino--orientations.json", added)


# ---- Units ------------------------------------------------------------------


@SUITE.case("unit suffixes convert into the document's model units")
def units_convert(context):
    h.equal(str(context.doc.ModelUnitSystem), "Inches",
            "the unit fixture assumes an inch document")

    ran, added, _ = _build(context, "units.md")
    h.ok(ran, "units.md reported errors: %s" % context.lm.LastSummary)
    h.equal(len(added), 6, "one cube per unit")

    # 1in, 25.4mm, 2.54cm and 0.0254m are the same length, and a bare number is
    # already in model units, so five of the six are one inch on every side.
    for name in ("Cube Inches", "Cube Millimeters", "Cube Centimeters",
                 "Cube Meters", "Cube Model Units"):
        h.equal(_size(h.by_name(added, name)), (1.0, 1.0, 1.0),
                "%s should measure one inch on every side" % name)

    h.equal(_size(h.by_name(added, "Cube Feet")), (12.0, 12.0, 12.0),
            "one foot is twelve inches on every side")

    h.compare_golden(context, "rhino--units.json", added)


# ---- Document block -----------------------------------------------------------


def _layer_rgb(context, path):
    index = context.doc.Layers.FindByFullPath(path, -1)
    h.ok(index >= 0, "layer %s exists" % path)
    color = context.doc.Layers[index].Color
    return (int(color.R), int(color.G), int(color.B))


@SUITE.case("a document block sets the list's units, the run's tolerance and the layer tree")
def document_block(context):
    h.equal(str(context.doc.ModelUnitSystem), "Inches", "the document fixture assumes an inch document")
    recolor = Rhino.DocObjects.Layer()
    recolor.Name = "Test_Recolor"
    recolor.Color = System.Drawing.Color.FromArgb(1, 2, 3)
    h.ok(context.doc.Layers.Add(recolor) >= 0, "a layer the list will recolor exists before the run")

    tolerance = context.doc.ModelAbsoluteTolerance
    history = len(str(Rhino.RhinoApp.CommandHistoryWindowText))
    ran, added, ids = _build(context, "document.md")
    summary = context.lm.LastSummary
    h.ok(ran, "document.md reported errors: %s" % summary)
    h.ok("Warnings:" not in summary, "document.md warned: %s" % summary)
    h.equal(context.doc.ModelAbsoluteTolerance, tolerance, "the document's own tolerance is unchanged")
    h.contains(str(Rhino.RhinoApp.CommandHistoryWindowText)[history:],
               "works at an absolute tolerance of 0.001", "the run says which tolerance it used")

    # 25.4 by 50.8 by 12.7 mm is 1 by 2 by .5 inches, at x = 33020 mm = 1300 inches.
    h.equal(len(added), 2, "the plate and the marker; the pocket cutter is consumed")
    plate = h.by_name(added, "Doc Plate")
    h.bbox_equal(plate["bbox"], [1299, -0.5, 0, 1301, 0.5, 0.5], "the plate in inches", 1e-6)
    h.equal(plate["faces"], 11, "plate faces: 6 of the box and 5 of the pocket")
    brep = _brep(context, _id_named(context, ids, "Doc Plate"))
    volume = Rhino.Geometry.VolumeMassProperties.Compute(brep).Volume
    h.close(volume, 1 - 0.5 * 0.5 * 0.004, "the plate loses the pocket's volume", 1e-6)
    h.ok(not _inside(brep, 1300, 0, 0.498), "the pocket is cut")
    h.ok(_inside(brep, 1300, 0, 0.495), "the pocket floor stays at .496")
    h.ok(_inside(brep, 1300.3, 0, 0.498), "the plate is solid beside the pocket")

    # A unit written on a number still wins over the list's unit.
    h.bbox_equal(h.by_name(added, "Doc Marker")["bbox"], [1309.5, -0.5, 0, 1310.5, 0.5, 1], "the marker in inches", 1e-6)

    # Declared layers: parents first, in the order written, with their colors. A part's
    # LayerColor does not recolor a declared layer; an undeclared parent keeps the default.
    h.equal(_layer_path(context, _id_named(context, ids, "Doc Plate")), "Test_Document::Plates", "plate layer")
    h.equal(_layer_rgb(context, "Test_Document"), (128, 128, 128), "Test_Document color")
    h.equal(_layer_rgb(context, "Test_Document::Plates"), (0, 0, 191), "Plates keeps its declared color")
    h.equal(_layer_rgb(context, "Test_Document::Fixtures"), (0, 0, 0), "a layer declared without a color")
    h.equal(_layer_rgb(context, "Test_Document::Fixtures::Clamp (left)"), (200, 200, 200), "a name with parentheses")
    h.equal(_layer_rgb(context, "Test_Recolor"), (10, 20, 30), "an existing layer takes the declared color")
    h.equal(_layer_rgb(context, "Test_Undeclared"), (0, 0, 0), "an undeclared parent keeps the default color")
    h.equal(_layer_rgb(context, "Test_Undeclared::Marker"), (255, 0, 0), "the marker layer takes its part's color")
    order = [context.doc.Layers.FindByFullPath(path, -1) for path in
             ("Test_Document", "Test_Document::Plates", "Test_Document::Fixtures", "Test_Document::Fixtures::Clamp (left)")]
    h.equal(order, sorted(order), "layers are made parents first, in the order written")
    clamp = context.doc.Layers[order[3]]
    h.equal(str(clamp.ParentLayerId), str(context.doc.Layers[order[2]].Id), "Clamp (left) sits under Fixtures")

    # A list may only declare layers.
    h.ok(context.lm.RunText("# Document\n\n- layers:\n  - Test_Document_Only: blue\n"),
         "a layers-only list runs: %s" % context.lm.LastSummary)
    h.equal(_layer_rgb(context, "Test_Document_Only"), (0, 0, 255), "a layers-only list makes its layer")

    h.compare_golden(context, "rhino--document.json", added)


# ---- Outlines and rounded corners ------------------------------------------------


def _volume(brep):
    return Rhino.Geometry.VolumeMassProperties.Compute(brep).Volume


def _face_kinds(brep):
    kinds = {"plane": 0, "cylinder": 0, "other": 0}
    for face in brep.Faces:
        if face.IsPlanar(1e-6):
            kinds["plane"] += 1
        elif face.IsCylinder(1e-6):
            kinds["cylinder"] += 1
        else:
            kinds["other"] += 1
    return kinds


@SUITE.case("outlines from points and rounded corners give one side face per segment")
def outlines(context):
    ran, added, ids = _build(context, "outlines.md")
    summary = context.lm.LastSummary
    h.ok(ran, "outlines.md reported errors: %s" % summary)
    h.ok("Warnings:" not in summary, "outlines.md warned: %s" % summary)
    h.equal(len(added), 14, "one object per part; the triangle cutter is consumed")

    def solid(name):
        item = h.by_name(added, name)
        h.ok(item["solid"], "%s is a closed solid" % name)
        return item, _brep(context, _id_named(context, ids, name))

    # An L of area 4 * 1 + 1 * 2 = 6, half an inch deep: six sides and two caps.
    item, brep = solid("L Plate")
    h.bbox_equal(item["bbox"], [1400, 0, 0, 1404, 3, 0.5], "L Plate box")
    h.equal(item["faces"], 8, "L Plate faces")
    h.close(_volume(brep), 3.0, "L Plate volume", 1e-6)

    # A 4 by 2 plate with a half circle of radius 1 on its right end: 8 + pi / 2. The
    # straight bottom runs into the arc without a kink, and still gives its own face.
    item, brep = solid("Arc Plate")
    h.bbox_equal(item["bbox"], [1410, 0, 0, 1415, 2, 0.5], "Arc Plate box")
    h.equal(item["faces"], 6, "Arc Plate faces: three lines, one arc, two caps")
    h.equal(_face_kinds(brep), {"plane": 5, "cylinder": 1, "other": 0}, "Arc Plate face kinds")
    h.close(_volume(brep), (8 + 3.14159265358979 / 2) * 0.5, "Arc Plate volume", 1e-6)

    # The same outline as a curve: closed, 4 + pi + 4 + 2 long.
    path = h.by_name(added, "Arc Path")
    h.ok(path["closed"], "Arc Path is a closed curve")
    curve = _object(context, _id_named(context, ids, "Arc Path")).Geometry
    h.close(curve.GetLength(), 10 + 3.14159265358979, "Arc Path length", 1e-6)
    h.bbox_equal(path["bbox"], [1410, 10, 0, 1415, 12, 0], "Arc Path box")

    # A Bezier top from (4, 2) to (0, 2) with control points at y = 3 peaks at y = 2.75.
    item, brep = solid("Bezier Plate")
    h.bbox_equal(item["bbox"], [1420, 0, 0, 1424, 2.75, 0.5], "Bezier Plate box", 1e-6)
    h.equal(item["faces"], 6, "Bezier Plate faces")

    # One right triangle, legs 2 and 1, on every orientation: the table in docs/syntax.md.
    wedges = {
        "Wedge Top":    [1430, 0, 0, 1432, 1, 1],
        "Wedge Bottom": [1435, 0, -1, 1437, 1, 0],
        "Wedge Front":  [1440, 0, 0, 1442, 1, 1],
        "Wedge Back":   [1445, -1, 0, 1447, 0, 1],
        "Wedge Right":  [0, 1450, 0, 1, 1452, 1],
        "Wedge Left":   [-1, 1455, 0, 0, 1457, 1],
    }
    for name in sorted(wedges.keys()):
        item, brep = solid(name)
        h.bbox_equal(item["bbox"], wedges[name], "%s box" % name)
        h.equal(item["faces"], 5, "%s faces" % name)
        h.close(_volume(brep), 1.0, "%s volume" % name, 1e-6)
    # The right angle sits at the position: the point one in along both legs is inside.
    h.ok(_inside(_brep(context, _id_named(context, ids, "Wedge Front")), 1440.2, 0.5, 0.2), "front wedge corner")
    h.ok(not _inside(_brep(context, _id_named(context, ids, "Wedge Front")), 1441.8, 0.5, 0.8), "front wedge slope")

    # Rounded corners: each round corner takes (1 - pi / 4) * r * r from the rectangle.
    quarter = (1 - 3.14159265358979 / 4) * 0.25
    item, brep = solid("Rounded Pad")
    h.bbox_equal(item["bbox"], [1458, -1, 0, 1462, 1, 1], "Rounded Pad box")
    h.equal(item["faces"], 10, "Rounded Pad faces: four lines, four arcs, two caps")
    h.close(_volume(brep), 8 - 4 * quarter, "Rounded Pad volume", 1e-6)
    item, brep = solid("Two Round Corners")
    h.equal(item["faces"], 8, "Two Round Corners faces: four lines, two arcs, two caps")
    h.close(_volume(brep), 8 - 2 * quarter, "Two Round Corners volume", 1e-6)
    # .5, 0 rounds top left and bottom right; top right and bottom left stay sharp.
    h.ok(_inside(brep, 1471.98, 0.98, 0.5), "top right stays sharp")
    h.ok(_inside(brep, 1468.02, -0.98, 0.5), "bottom left stays sharp")
    h.ok(not _inside(brep, 1468.02, 0.98, 0.5), "top left is round")
    h.ok(not _inside(brep, 1471.98, -0.98, 0.5), "bottom right is round")

    # Fillets edge by edge on the L's top loop. The edges are ordered by the angle of
    # their middles around the loop's center, clockwise from the top: the edge along
    # y = 0 comes third (.1) and the edge along x = 0 fourth (.2).
    item, brep = solid("Filleted L")
    h.bbox_equal(item["bbox"], [1480, 0, 0, 1484, 3, 0.5], "Filleted L box", 1e-6)
    h.equal(item["faces"], 14, "Filleted L faces: eight and six fillets")
    along_y0 = [box for box in _rounded_faces(brep) if box.Min.Y < 1e-6 and _size3(box)[0] > 3]
    along_x0 = [box for box in _rounded_faces(brep) if box.Min.X < 1480 + 1e-6 and _size3(box)[1] > 2]
    h.equal(len(along_y0), 1, "one fillet along y = 0")
    h.equal(len(along_x0), 1, "one fillet along x = 0")
    h.close(_size3(along_y0[0])[1], 0.1, "fillet along y = 0", 1e-4)
    h.close(_size3(along_x0[0])[0], 0.2, "fillet along x = 0", 1e-4)

    # A triangle cut through a 4 by 4 plate: 16 - 2, with three new side faces.
    item, brep = solid("Notched Plate")
    h.bbox_equal(item["bbox"], [1488, -2, 0, 1492, 2, 1], "Notched Plate box")
    h.equal(item["faces"], 9, "Notched Plate faces")
    h.close(_volume(brep), 14.0, "Notched Plate volume", 1e-6)
    h.ok(not _inside(brep, 1490, 0, 0.5), "the triangle is cut through")

    h.compare_golden(context, "rhino--outlines.json", added)


# ---- Revolve -------------------------------------------------------------------


def _surface_kinds(brep):
    """Faces by kind, in the order the progress suite classifies them."""
    kinds = {}
    for face in brep.Faces:
        if face.IsPlanar(1e-6):
            kind = "plane"
        elif face.IsCylinder(1e-6):
            kind = "cylinder"
        elif face.IsCone(1e-6):
            kind = "cone"
        elif face.IsSphere(1e-6):
            kind = "sphere"
        elif face.IsTorus(1e-6):
            kind = "torus"
        else:
            kind = "other"
        kinds[kind] = kinds.get(kind, 0) + 1
    return kinds


@SUITE.case("revolve turns an outline a full turn around the depth axis, one face per segment")
def revolves(context):
    ran, added, ids = _build(context, "revolves.md")
    summary = context.lm.LastSummary
    h.ok(ran, "revolves.md reported errors: %s" % summary)
    h.ok("Warnings:" not in summary, "revolves.md warned: %s" % summary)
    h.equal(len(added), 8, "one solid per part; the countersink is consumed")
    pi = 3.14159265358979

    # name: (box, faces by kind, volume)
    expected = {
        # A washer from a rectangle: pi * (R * R - r * r) * h, two cylinders and two rings.
        "Washer": ([1498, -2, 0, 1502, 2, 0.5], {"plane": 2, "cylinder": 2}, pi * 3 * 0.5),
        # A cone from a triangle on the axis: pi * r * r * h / 3; the side on the axis adds nothing.
        "Cone": ([1509, -1, 0, 1511, 1, 2], {"plane": 1, "cone": 1}, pi * 2 / 3),
        # Eight points: two flanges .25 thick and a core between them, a bore through all.
        "Spool": ([1518.5, -1.5, 0, 1521.5, 1.5, 1.5], {"plane": 4, "cylinder": 4}, pi * (2 * 2 * 0.25 + 0.3125)),
        # One arc from the axis to the axis.
        "Ball": ([1529, -1, -1, 1531, 1, 1], {"sphere": 1}, pi * 4 / 3),
        # The same washer around Y and around X.
        "Front Washer": ([1538, 0, -2, 1542, 0.5, 2], {"plane": 2, "cylinder": 2}, pi * 3 * 0.5),
        "Right Washer": ([0, 1548, -2, 0.5, 1552, 2], {"plane": 2, "cylinder": 2}, pi * 3 * 0.5),
        # Bottom counts the height down, as its depth does.
        "Bottom Cone": ([1559, -1, -2, 1561, 1, 0], {"plane": 1, "cone": 1}, pi * 2 / 3),
        # A hole of radius .5 to z .5, then a 45 degree countersink to radius 1 at the top:
        # 16 - (pi * .25 * .5 + pi * .5 / 3 * (.25 + .5 + 1)).
        "Countersunk Plate": ([1568, -2, 0, 1572, 2, 1], {"plane": 6, "cylinder": 1, "cone": 1},
                              16 - (pi * 0.25 * 0.5 + pi * 0.5 / 3 * 1.75)),
    }
    for name in sorted(expected.keys()):
        box, kinds, volume = expected[name]
        item = h.by_name(added, name)
        brep = _brep(context, _id_named(context, ids, name))
        h.ok(item["solid"], "%s is a closed solid" % name)
        h.bbox_equal(item["bbox"], box, "%s box" % name, 1e-6)
        h.equal(_surface_kinds(brep), kinds, "%s faces by kind" % name)
        h.close(_volume(brep), volume, "%s volume" % name, 1e-6)

    h.ok(_inside(_brep(context, _id_named(context, ids, "Bottom Cone")), 1560, 0, -1.9), "the bottom cone's tip points down")
    h.ok(not _inside(_brep(context, _id_named(context, ids, "Washer")), 1500, 0, 0.25), "the washer's middle is open")

    # An arc whose three points lie on one line cannot be drawn: an error, and nothing built.
    before = context.object_ids()
    h.ok(not context.lm.RunText("# Element: Boolean\n\n## Flat Arc\n\n- points:\n  - 0, 0\n  - 1, 0\n"
                                "  - arc: 1, .5, 1, 1\n- position: 1580, 0\n- actions: revolve\n"),
         "a revolve with an arc on a line reports an error")
    h.contains(context.lm.LastSummary, "cannot be drawn", "the error says why")
    h.equal(len(context.added_ids_since(before)), 0, "the part is skipped")

    h.compare_golden(context, "rhino--revolves.json", added)


# ---- Helix ---------------------------------------------------------------------


def _distance_to(curve, x, y, z):
    point = Rhino.Geometry.Point3d(x, y, z)
    found, t = curve.ClosestPoint(point)
    h.ok(found, "a closest point is found")
    return curve.PointAt(t).DistanceTo(point)


def _point_close(actual, expected, message, tolerance=1e-6):
    h.ok(actual.DistanceTo(Rhino.Geometry.Point3d(*expected)) <= tolerance,
         "%s: expected %s, got %s" % (message, expected, actual))


@SUITE.case("a helix winds around the depth axis from the width axis side, and a pipe can follow it")
def helixes(context):
    ran, added, ids = _build(context, "helixes.md")
    summary = context.lm.LastSummary
    h.ok(ran, "helixes.md reported errors: %s" % summary)
    h.ok("Warnings:" not in summary, "helixes.md warned: %s" % summary)
    h.equal(sorted([item["name"] for item in added]),
            ["Coil", "Front Helix", "Left Hand", "Right Hand", "Whole Rise"], "the coil's path is deleted by the sequence")
    pi = 3.14159265358979

    def curve(name):
        return _object(context, _id_named(context, ids, name)).Geometry

    # name: (start, end, a point a quarter turn in, the point the other winding passes, turns, pitch)
    expected = {
        # Three turns of pitch .5 around (1600, 0): counter-clockwise seen from above, so a
        # quarter turn in it passes +y, a quarter of a pitch up.
        "Left Hand": ((1602, 0, 0), (1602, 0, 1.5), (1600, 2, 0.125), (1600, -2, 0.125), 3, 0.5),
        # Negative turns wind the other way: through -y first, and 2.5 turns end opposite the start.
        "Right Hand": ((1612, 0, 0), (1608, 0, 1.0), (1610, -2, 0.1), (1610, 2, 0.1), 2.5, 0.4),
        # depth gives the whole rise: 4 turns over 2 is a pitch of .5.
        "Whole Rise": ((1622, 0, 0), (1622, 0, 2.0), (1620, 2, 0.125), (1620, -2, 0.125), 4, 0.5),
        # Front: the axis is +y, the width axis x. Counter-clockwise seen from +y is the
        # right-hand turn about y: from +x toward -z.
        "Front Helix": ((1631, 0, 0), (1631, 1, 0), (1630, 0.25, -1), (1630, 0.25, 1), 1, 1.0),
    }
    radii = {"Left Hand": 2, "Right Hand": 2, "Whole Rise": 2, "Front Helix": 1}
    for name in sorted(expected.keys()):
        start, end, quarter, other, turns, pitch = expected[name]
        helix = curve(name)
        h.ok(not helix.IsClosed, "%s is an open curve" % name)
        _point_close(helix.PointAtStart, start, "%s start" % name, 1e-6)
        _point_close(helix.PointAtEnd, end, "%s end" % name, 1e-6)
        h.ok(_distance_to(helix, *quarter) < 1e-3, "%s passes %s a quarter turn in" % (name, quarter))
        # The other winding's quarter point is passed only half a pitch higher, three quarters in.
        h.ok(_distance_to(helix, *other) > 0.1, "%s does not pass %s" % (name, other))
        length = turns * ((2 * pi * radii[name]) ** 2 + pitch ** 2) ** 0.5
        h.close(helix.GetLength(), length, "%s length" % name, length * 1e-3)

    # A pipe of radius .1 along three turns of radius 2 and pitch .5: flat ends, and a
    # volume of pi * r * r * length, within one percent.
    coil = h.by_name(added, "Coil")
    h.ok(coil["solid"], "the coil is a closed solid")
    h.equal(coil["faces"], 3, "the coil: the pipe and two flat ends")
    length = 3 * ((2 * pi * 2) ** 2 + 0.25) ** 0.5
    volume = _volume(_brep(context, _id_named(context, ids, "Coil")))
    h.close(volume, pi * 0.01 * length, "the coil's volume", pi * 0.01 * length * 0.01)

    # A small helix stays a helix on a coarse document: Rhino's own spiral fits the document's
    # tolerance, which left this one 1.4 percent short and 0.005 off its radius at 0.01.
    before = context.object_ids()
    h.ok(context.lm.RunText("# Element: Boolean\n\n## Small Helix\n\n- shape: helix\n- radius: .1657354\n- turns: 10\n"
                            "- pitch: .0198145\n- position: 1660, 0\n- actions: curve\n"), "a small helix builds")
    small = _object(context, context.added_ids_since(before)[0]).Geometry
    length = 10 * ((2 * pi * 0.1657354) ** 2 + 0.0198145 ** 2) ** 0.5
    h.close(small.GetLength(), length, "the small helix's length", length * 1e-4)
    worst = 0
    for i in range(401):
        point = small.PointAt(small.Domain.ParameterAt(i / 400.0))
        worst = max(worst, abs(((point.X - 1660) ** 2 + point.Y ** 2) ** 0.5 - 0.1657354))
    h.ok(worst < 1e-5, "the small helix keeps its radius: off by %s" % worst)

    # A helix asked to extrude is an error that says what to write instead.
    before = context.object_ids()
    h.ok(not context.lm.RunText("# Element: Boolean\n\n## Spring\n\n- shape: helix\n- radius: 1\n- turns: 2\n"
                                "- pitch: .5\n- position: 1650, 0\n"),
         "a helix that extrudes reports an error")
    h.contains(context.lm.LastSummary, "a helix is a curve; write 'actions: curve'", "the error says what to write")
    h.equal(len(context.added_ids_since(before)), 0, "nothing is built")

    h.compare_golden(context, "rhino--helixes.json", added)


# ---- Edge blocks ---------------------------------------------------------------


def _warnings(summary):
    """The warning lines of a run summary."""
    lines = summary.replace("\r\n", "\n").split("\n")
    found = []
    inside = False
    for line in lines:
        if line == "Warnings:":
            inside = True
            continue
        if inside:
            if not line.startswith("  "):
                break
            found.append(line.strip())
    return found


GROOVED = ("# Document\n\n- tolerance: 0.001\n\n# Element: BooleanDifference\n\n## %(name)s\n\n- orientation: top\n- shape: circle\n- radius: 1\n"
           "- depth: 2\n- position: %(x)s, 0\n\n## %(name)s Path\n\n- shape: circle\n- radius: 1\n"
           "- position: %(x)s, 0\n- offset: 1\n- actions: curve\n\n## %(name)s Groove\n\n- curve: %(name)s Path\n"
           "- radius: .1\n- actions: pipe, subtract\n\n## %(name)s Cleanup\n\n- select: %(name)s Path\n- actions: delete\n")


@SUITE.case("edge blocks chamfer and fillet in order, skip edges with 0, and reach a cut's edges through select")
def edge_blocks(context):
    ran, added, ids = _build(context, "edges.md")
    summary = context.lm.LastSummary
    h.ok(ran, "edges.md reported errors: %s" % summary)
    warnings = _warnings(summary)
    h.equal(len(warnings), 1, "one warning, for the block that fails: %s" % summary)
    h.contains(warnings[0], "Part 'Fail Then Keep' (line 67): Rhino could not fillet", "the failed block is named with its line")
    h.equal(sorted([item["name"] for item in added]),
            ["Chamfer Block", "Chamfer Then Fillet", "Fail Then Keep", "Grooved Post", "Skipped Edges"], "objects")
    pi = 3.14159265358979

    def solid(name):
        item = h.by_name(added, name)
        h.ok(item["solid"], "%s is a closed solid" % name)
        return item, _brep(context, _id_named(context, ids, name))

    # An even chamfer of 1 on the top loop of a 10 cube: four prisms of 1/2 * 1 * 1 * 10,
    # less the four corners where two of them overlap (1/3 each).
    chamfer = 1000 - (4 * 0.5 * 10 - 4.0 / 3)
    item, brep = solid("Chamfer Block")
    h.equal(item["faces"], 10, "Chamfer Block faces: six and four chamfers")
    h.bbox_equal(item["bbox"], [1695, -5, 0, 1705, 5, 10], "Chamfer Block box")
    h.close(_volume(brep), chamfer, "Chamfer Block volume (981.333)", 1e-6)
    # Even: the chamfer plane is where the distance in from the side and the distance down
    # from the top add up to 1. Points a little either side of it, near each end of it.
    h.ok(_inside(brep, 1700, -4.9, 9.05), "near the side, .1 in and .95 down is solid")
    h.ok(not _inside(brep, 1700, -4.95, 9.1), "near the side, .05 in and .9 down is cut away")
    h.ok(_inside(brep, 1700, -4.02, 9.97), "near the top, .98 in and .03 down is solid")
    h.ok(not _inside(brep, 1700, -4.05, 9.98), "near the top, .95 in and .02 down is cut away")

    # Then a fillet of 1 on the bottom loop of the chamfered solid: four quarter-round
    # strips of (1 - pi/4) * 10, less the corner overlaps of (5/3 - pi/2) each.
    item, brep = solid("Chamfer Then Fillet")
    h.equal(item["faces"], 14, "Chamfer Then Fillet faces: six, four chamfers and four fillets")
    h.close(_volume(brep), chamfer - (4 * (1 - pi / 4) * 10 - 4 * (5.0 / 3 - pi / 2)), "Chamfer Then Fillet volume", 1e-3)
    h.equal(_surface_kinds(brep).get("cylinder", 0), 4, "four cylindrical fillets")

    # [.2, 0, .2, 0]: the top and bottom edges of the loop (along x) round, right and left stay sharp.
    item, brep = solid("Skipped Edges")
    h.equal(item["faces"], 8, "Skipped Edges faces: six and two fillets")
    h.close(_volume(brep), 8 - 2 * (1 - pi / 4) * 0.04 * 4, "Skipped Edges volume", 1e-6)
    for box in _rounded_faces(brep):
        h.close(_size3(box)[0], 4, "a fillet runs along x, the whole width", 1e-6)
    h.ok(_inside(brep, 1741.99, 0, 0.99), "the right edge stays sharp")
    h.ok(not _inside(brep, 1740, 0.99, 0.99), "the top edge is round")

    # The middle block fails (a radius of 3 on a 2 cube) and warns; the chamfers before and
    # after it both apply: two loops of 4 * 1/2 * .04 * 2 less 4 * .008 / 3 each.
    item, brep = solid("Fail Then Keep")
    h.equal(item["faces"], 14, "Fail Then Keep faces: six and eight chamfers")
    h.close(_volume(brep), 8 - 2 * (0.16 - 4 * 0.008 / 3), "Fail Then Keep volume", 1e-6)

    # The groove's rims, which the cut made, are filleted through a select part with at.
    item, brep = solid("Grooved Post")
    h.bbox_equal(item["bbox"], [1779, -1, 0, 1781, 1, 2], "Grooved Post box", 1e-6)
    rims = [box for box in _rounded_faces(brep) if _size3(box)[2] < 0.05]
    h.equal(len([box for box in rims if abs(box.Center.Z - 0.9) < 0.05]), 1, "a fillet at the lower rim")
    h.equal(len([box for box in rims if abs(box.Center.Z - 1.1) < 0.05]), 1, "a fillet at the upper rim")

    # A select part edits a solid already in the model: it keeps its id, it is reported as
    # changed, and its face count grows by the two rim fillets.
    before = context.object_ids()
    h.ok(context.lm.RunText(GROOVED % {"name": "Id Post", "x": 1800}), "the grooved post builds: %s" % context.lm.LastSummary)
    post_id = _id_named(context, context.added_ids_since(before), "Id Post")
    plain = _brep(context, post_id)
    faces_before = int(plain.Faces.Count)
    volume_before = _volume(plain)
    h.ok(context.lm.RunText("# Element: Boolean\n\n## Id Rims\n\n- select: Id Post\n- filletEdge:\n"
                            "  - select: top\n    - at: .9, 1.1\n    - radius: .03\n"),
         "the rims are filleted: %s" % context.lm.LastSummary)
    h.contains(context.lm.LastSummary, "Objects changed: 1", "the post is reported as changed")
    filleted = h.not_none(_object(context, post_id), "the post keeps its object id")
    filleted = _brep(context, post_id)
    h.ok(filleted.IsSolid, "the filleted post is a closed solid")
    h.equal(int(filleted.Faces.Count), faces_before + 2, "two rim fillets more")
    h.ok(_volume(filleted) < volume_before, "rounding a convex rim takes material away")
    h.equal(int(brep.Faces.Count), faces_before + 2, "the fixture's post has the same faces")

    h.compare_golden(context, "rhino--edges.json", added)


# ---- Shapes -----------------------------------------------------------------


@SUITE.case("each shape uses width and height the way its entry documents")
def shape_dimensions(context):
    ran, added, _ = _build(context, "shapes.md")
    h.ok(ran, "shapes.md reported errors: %s" % context.lm.LastSummary)
    h.equal(len(added), 6, "one object per part, including the curve")

    plate = h.by_name(added, "Plate")
    h.equal(_size(plate), (20.0, 10.0, 2.0), "a rectangle uses width and height in full")
    h.equal(plate["faces"], 6, "a rectangular solid has six faces")

    disc = h.by_name(added, "Disc")
    h.equal(_size(disc), (10.0, 10.0, 3.0), "a circle of radius 5 is 10 across")
    h.equal(disc["faces"], 3, "a cylinder is one wall and two caps")

    oval = h.by_name(added, "Oval")
    h.equal(_size(oval), (16.0, 8.0, 1.0), "an ellipse uses width and height as its two radii")

    nut = h.by_name(added, "Nut")
    nut_size = _size(nut)
    h.close(nut_size[0], 10.3923, "a hexagon of radius 6 spans 6*sqrt(3) across the flats", 1e-3)
    h.close(nut_size[1], 12.0, "a hexagon of radius 6 spans 12 across the points", 1e-3)
    h.equal(nut["faces"], 8, "a hexagonal solid has six walls and two caps")

    stop = h.by_name(added, "Stop")
    h.equal(stop["faces"], 10, "an eight sided solid has eight walls and two caps")

    outline = h.by_name(added, "Outline")
    h.equal(outline["type"], "Curve", "a curve action adds a curve, not a solid")
    h.ok(outline["closed"], "the profile curve should be closed")
    h.equal(_size(outline), (6.0, 6.0, 0.0), "the profile is flat and 6 by 6")

    h.compare_golden(context, "rhino--shapes.json", added)


# ---- Booleans ---------------------------------------------------------------


@SUITE.case("cutters are subtracted and unions are merged")
def booleans(context):
    ran, added, _ = _build(context, "booleans.md")
    h.ok(ran, "booleans.md reported errors: %s" % context.lm.LastSummary)
    h.equal(len(added), 2, "the drilled board and the merged union, with the cutters consumed")

    board = h.by_name(added, "Drilled Board")
    h.bbox_equal(board["bbox"], [-10.0, -5.0, 0.0, 10.0, 5.0, 2.0], "the board keeps its outline")
    h.ok(board["solid"], "the drilled board should still be a closed solid")
    h.equal(board["faces"], 8, "six box faces plus one wall per hole")
    h.equal(board["layer"], "Test_Board", "board layer")

    union = h.by_name(added, "Union Left")
    h.bbox_equal(union["bbox"], [35.0, -5.0, 0.0, 51.0, 5.0, 5.0],
                 "two boxes six apart merge into one 16 long solid")
    h.ok(union["solid"], "the union should be a closed solid")

    # A group is only created for objects that survive the run, so cutters that
    # were consumed leave no empty group behind.
    h.ok("bolts" not in context.group_names(),
         "the consumed cutters should not leave a 'bolts' group behind")

    h.compare_golden(context, "rhino--booleans.json", added)


@SUITE.case("a cutter that reaches no solid stays in the model instead of being lost")
def cutter_reaching_nothing_is_kept(context):
    # The cutter sits far away from the board, so there is nothing to subtract. Rhino
    # fails a difference outright when a cutter misses, so the runner only passes a
    # solid the cutters that reach it, and warns about a cutter that reaches none.
    text = (
        "# Element: BooleanDifference\n\n"
        "## Lonely Board\n\n"
        "* LayerName: Test_Failed\n* orientation: top\n"
        "* height: 4\n* width: 4\n* depth: 1\n* position: 300, 300\n* actions: extrude\n\n"
        "## Far Cutter\n\n"
        "* orientation: top\n* shape: circle\n* radius: 1\n* depth: 5\n"
        "* position: 500, 500\n* offset: -2\n* actions: subtract\n")

    before = context.object_ids()
    context.lm.RunText(text)
    added = context.added_since(before)

    names = sorted([item["name"] for item in added])
    h.equal(names, ["Far Cutter", "Lonely Board"],
            "both the solid and the cutter should remain for manual work")
    h.contains(context.lm.LastSummary, "reaches none of the element's kept solids",
               "the summary should explain what happened")


# ---- Generation round trip --------------------------------------------------


@SUITE.case("a generated list rebuilds the geometry it was generated from")
def generation_round_trip(context):
    _, original, original_ids = _build(context, "shapes.md")
    h.equal(len(original), 6, "the shapes fixture should produce six objects")

    context.select_only(original_ids)
    generated = context.lm.GenerateFromSelection()
    h.ok(len(generated) > 0, "GenerateFromSelection returned nothing for a live selection")
    context.doc.Objects.UnselectAll()

    before = context.object_ids()
    h.ok(context.lm.RunText(generated),
         "the generated list did not run cleanly: %s" % context.lm.LastSummary)
    rebuilt = context.added_since(before)

    h.equal(len(rebuilt), len(original), "the rebuild should produce the same number of objects")
    for index in range(len(original)):
        h.bbox_equal(rebuilt[index]["bbox"], original[index]["bbox"],
                     "rebuilt object %d (%s) should occupy the same space"
                     % (index, original[index]["name"]), 1e-3)
        h.equal(rebuilt[index]["layer"], original[index]["layer"],
                "rebuilt object %d should stay on its layer" % index)

    h.write_text(context.artifact_path("generated-from-shapes.md"), generated)
    context.artifact("generated-from-shapes.md", "List generated from the shapes fixture")


@SUITE.case("generation describes an empty selection as nothing")
def generation_with_no_selection(context):
    context.doc.Objects.UnselectAll()
    h.equal(context.lm.GenerateFromSelection(), "",
            "nothing selected should generate no list")


# ---- Shared helpers for solids with rounded faces -----------------------------


def _object(context, object_id):
    return context.doc.Objects.FindId(object_id)


def _id_named(context, ids, name):
    matches = [i for i in ids if _object(context, i).Attributes.Name == name]
    h.equal(len(matches), 1, "objects named %r" % name)
    return matches[0]


def _brep(context, object_id):
    geometry = _object(context, object_id).Geometry
    if isinstance(geometry, Rhino.Geometry.Extrusion):
        return geometry.ToBrep(True)
    return geometry


def _layer_path(context, object_id):
    layer = context.doc.Layers.FindIndex(_object(context, object_id).Attributes.LayerIndex)
    return str(layer.FullPath)


def _size3(box):
    return (box.Max.X - box.Min.X, box.Max.Y - box.Min.Y, box.Max.Z - box.Min.Z)


def _rounded_faces(brep):
    """Trimmed bounding boxes of the faces that are not planar: fillets, walls, pipes."""
    boxes = []
    for face in brep.Faces:
        if face.IsPlanar(1e-6):
            continue
        boxes.append(face.DuplicateFace(False).GetBoundingBox(True))
    return boxes


def _rim_fillets(brep, middle_z):
    """
    Radii of the rounded rims of a standing cylinder as (bottom, top), None for a
    sharp rim. A rim fillet is a quarter circle, so its height is its radius; the
    wall is the one rounded face taller than any fillet in these fixtures.
    """
    bottom = None
    top = None
    for box in _rounded_faces(brep):
        height = _size3(box)[2]
        if height >= 0.2:
            continue
        if box.Center.Z < middle_z:
            bottom = height
        else:
            top = height
    return bottom, top


def _inside(brep, x, y, z):
    return brep.IsPointInside(Rhino.Geometry.Point3d(x, y, z), 1e-6, False)


def _close_all(actual, expected, message, tolerance=1e-3):
    h.equal(sorted(actual.keys()), sorted(expected.keys()), message + ": sides found")
    for key in sorted(expected.keys()):
        h.close(actual[key], expected[key], "%s: %s" % (message, key), tolerance)


# ---- Fillet edges -------------------------------------------------------------


@SUITE.case("fillet edges round the loops and edges each select names")
def fillet_edges(context):
    ran, added, ids = _build(context, "fillets.md")
    h.ok(ran, "fillets.md reported errors: %s" % context.lm.LastSummary)
    h.ok("Warnings:" not in context.lm.LastSummary, "fillets.md warned: %s" % context.lm.LastSummary)
    h.equal(len(added), 6, "one solid per part")

    # Fillets never move a bounding box here: every flat face still reaches its
    # extreme. Face counts are the solid's own faces plus one per filleted edge,
    # plus a corner patch wherever three fillets meet.
    expected = {
        "filletCircle-TopEdge":   ([-0.805, -0.195, 0.04, -0.495, 0.115, 0.43], 4),
        "filletCircle-BothEdge":  ([-0.78, -2.2126, 0.04, -0.52, -1.9526, 0.43], 5),
        "filletCircle-BothEqual": ([0.5227, -2.1238, 0.04, 0.7827, -1.8638, 0.43], 5),
        "filletBox-topEdge":      ([-1.4358, 0.0, 0.0, 1.016, 1.446, 1.2635], 10),
        "Fillet Box - Both Edge": ([-1.2259, 0.0, 0.0, 1.2259, 1.2635, 1.446], 14),
        "filletBox-allEdges":     ([-1.3754, -2.33275, 0.0, 0.5998, -0.96525, 3.298], 26),
    }
    for name in sorted(expected.keys()):
        item = h.by_name(added, name)
        box, faces = expected[name]
        h.bbox_equal(item["bbox"], box, "%s bounding box" % name, 1e-3)
        h.equal(item["faces"], faces, "%s face count" % name)
        h.ok(item["solid"], "%s should be a closed solid" % name)

    # Loop 0 is the profile plane at the offset, loop 1 the end of the depth.
    rims = {
        "filletCircle-TopEdge": (None, 0.02),
        "filletCircle-BothEdge": (0.1, 0.02),
        "filletCircle-BothEqual": (0.02, 0.02),
    }
    for name in sorted(rims.keys()):
        bottom, top = _rim_fillets(_brep(context, _id_named(context, ids, name)), 0.235)
        want_bottom, want_top = rims[name]
        if want_bottom is None:
            h.ok(bottom is None, "%s should keep a sharp bottom rim" % name)
        else:
            h.close(bottom, want_bottom, "%s bottom rim radius" % name, 1e-3)
        h.close(top, want_top, "%s top rim radius" % name, 1e-3)

    # [.05, .05, .1, .02] on the top loop of a top part: top, right, bottom, left as
    # seen in the Top view, so +Y, +X, -Y, -X.
    sides = {}
    for box in _rounded_faces(_brep(context, _id_named(context, ids, "filletBox-topEdge"))):
        dx, dy, dz = _size3(box)
        if dx > dy:
            sides["+Y" if box.Center.Y > 0.723 else "-Y"] = dy
        else:
            sides["+X" if box.Center.X > -0.2099 else "-X"] = dx
    _close_all(sides, {"+Y": 0.05, "+X": 0.05, "-Y": 0.1, "-X": 0.02}, "filletBox-topEdge radii")

    # A front part: loop 0 is the y = 0 face, loop 1 the far face. Two values on a
    # four-edge loop are top and bottom, then right and left, as seen in the Front view.
    sides = {}
    for box in _rounded_faces(_brep(context, _id_named(context, ids, "Fillet Box - Both Edge"))):
        dx, dy, dz = _size3(box)
        loop = "front" if box.Center.Y < 0.63175 else "back"
        if dx > dz:
            side = "top" if box.Center.Z > 0.723 else "bottom"
        else:
            side = "right" if box.Center.X > 0 else "left"
        sides[loop + " " + side] = dy
    _close_all(sides, {
        "front top": 0.1, "front right": 0.2, "front bottom": 0.1, "front left": 0.2,
        "back top": 0.3, "back right": 0.15, "back bottom": 0.07, "back left": 0.03,
    }, "Fillet Box - Both Edge radii")

    # The top group claims all eight horizontal edges first (.1 below, .2 above), so
    # the front group only adds the vertical ones: .05 at the front, .1 at the back.
    horizontal = {"bottom": [], "top": []}
    vertical = {"front": [], "back": []}
    for box in _rounded_faces(_brep(context, _id_named(context, ids, "filletBox-allEdges"))):
        dx, dy, dz = _size3(box)
        if dz > 1.0:
            vertical["front" if box.Center.Y < -1.649 else "back"].append(min(dx, dy))
        elif dx > 1.0 or dy > 1.0:
            horizontal["bottom" if box.Center.Z < 1.649 else "top"].append(dz)
    for name, values, radius in (("bottom", horizontal["bottom"], 0.1), ("top", horizontal["top"], 0.2),
                                 ("front", vertical["front"], 0.05), ("back", vertical["back"], 0.1)):
        h.equal(len(values), 4 if name in ("bottom", "top") else 2, "filletBox-allEdges %s fillets" % name)
        for value in values:
            h.close(value, radius, "filletBox-allEdges %s fillet radius" % name, 1e-3)

    h.compare_golden(context, "rhino--fillets.json", added)


@SUITE.case("a fillet too large for its edges keeps the plain solid and says so")
def fillet_too_large(context):
    text = ("# Element: Boolean\n\n## Over Fillet\n\n"
            "- height: 1\n- width: 1\n- depth: 1\n- position: 700, 0\n"
            "- filletEdge:\n  - select: 1\n  - radius: 5\n- actions: extrude\n")
    before = context.object_ids()
    h.ok(context.lm.RunText(text), "a fillet failure is a warning, not an error")
    added = context.added_since(before)
    h.equal(len(added), 1, "the solid is still added")
    h.equal(added[0]["faces"], 6, "the solid keeps its six plain faces")
    h.contains(context.lm.LastSummary, "could not fillet", "the summary should explain the missing fillet")


# ---- Pipes --------------------------------------------------------------------


@SUITE.case("a pipe follows a curve part and takes its radius from the list")
def pipes(context):
    ran, added, ids = _build(context, "pipes.md")
    h.ok(ran, "pipes.md reported errors: %s" % context.lm.LastSummary)
    h.equal(len(added), 4, "two rail curves and two pipes")

    for name, box in (("Curve 1", [2.0, -1.0, 0.0, 4.0, 1.0, 0.0]), ("Curve 2", [5.5, -0.5, 0.0, 6.5, 0.5, 0.0])):
        rail = h.by_name(added, name)
        h.equal(rail["type"], "Curve", "%s stays a curve" % name)
        h.ok(rail["closed"], "%s is a closed circle" % name)
        h.bbox_equal(rail["bbox"], box, "%s bounding box" % name)

    # A tube of radius .125 around a circle of radius 1 at (3, 0). The +X side and the
    # Z extent are exact; a pipe surface approximates the circle elsewhere, so the
    # whole box gets 0.002.
    simple = h.by_name(added, "pipe-simple")
    h.equal(simple["faces"], 1, "a pipe around a closed curve is one closed face")
    h.ok(simple["solid"], "pipe-simple should be a closed solid")
    h.close(simple["bbox"][3], 4.125, "pipe-simple max X", 1e-3)
    h.close(simple["bbox"][2], -0.125, "pipe-simple min Z", 1e-3)
    h.close(simple["bbox"][5], 0.125, "pipe-simple max Z", 1e-3)
    h.bbox_equal(simple["bbox"], [1.875, -1.125, -0.125, 4.125, 1.125, 0.125], "pipe-simple bounding box", 2e-3)

    # Stations 0: .125, 2: .06, 4: .1 around a circle of radius .5 at (6, 0). Parameter
    # 0 is the +X point, so the widest section sets max X and the Z extent; every other
    # side lies between the thinnest and the widest section.
    multi = h.by_name(added, "pipe-multi-radius")
    h.equal(multi["faces"], 1, "pipe-multi-radius face count")
    h.ok(multi["solid"], "pipe-multi-radius should be a closed solid")
    box = multi["bbox"]
    h.close(box[3], 6.625, "pipe-multi-radius max X", 1e-3)
    h.close(box[2], -0.125, "pipe-multi-radius min Z", 1e-3)
    h.close(box[5], 0.125, "pipe-multi-radius max Z", 1e-3)
    for label, reach in (("min X", 6.0 - box[0]), ("min Y", -box[1]), ("max Y", box[4])):
        h.ok(0.56 - 1e-3 <= reach <= 0.625 + 1e-3,
             "pipe-multi-radius %s reaches %s from the center, outside .56 to .625" % (label, reach))

    for name, path in (("Curve 1", "Pipe::simple"), ("pipe-simple", "Pipe::simple"),
                       ("Curve 2", "Pipe::multiple"), ("pipe-multi-radius", "Pipe::multiple")):
        h.equal(_layer_path(context, _id_named(context, ids, name)), path, "%s layer path" % name)

    h.compare_golden(context, "rhino--pipes.json", added)


@SUITE.case("a pipe can follow a named curve that is already in the model")
def pipe_along_model_curve(context):
    rail = Rhino.Geometry.Circle(Rhino.Geometry.Plane.WorldXY, 2.0).ToNurbsCurve()
    rail.Translate(Rhino.Geometry.Vector3d(500, 0, 0))
    attributes = Rhino.DocObjects.ObjectAttributes()
    attributes.Name = "Hand Rail"
    context.doc.Objects.AddCurve(rail, attributes)

    before = context.object_ids()
    h.ok(context.lm.RunText("# Element: Boolean\n\n## Hand Pipe\n\n- curve: hand rail\n- radius: .2\n- actions: pipe\n"),
         "the pipe should find the curve by name: %s" % context.lm.LastSummary)
    added = context.added_since(before)
    h.equal(len(added), 1, "only the pipe is added; the curve was already there")
    h.equal(added[0]["faces"], 1, "the pipe is one closed face")
    h.bbox_equal(added[0]["bbox"], [497.8, -2.2, -0.2, 502.2, 2.2, 0.2], "pipe around the model curve", 2e-3)


@SUITE.case("radius stations by percentage follow the length of an open curve")
def pipe_percent_stations(context):
    rail = Rhino.Geometry.LineCurve(Rhino.Geometry.Point3d(600, 0, 0), Rhino.Geometry.Point3d(610, 0, 0))
    attributes = Rhino.DocObjects.ObjectAttributes()
    attributes.Name = "Straight Rail"
    context.doc.Objects.AddCurve(rail, attributes)

    before = context.object_ids()
    text = ("# Element: Boolean\n\n## Waisted Pipe\n\n- curve: Straight Rail\n"
            "- radius:\n  - 0%: .5\n  - 50%: .2\n  - 100%: .5\n- actions: pipe\n")
    h.ok(context.lm.RunText(text), "percent stations should build: %s" % context.lm.LastSummary)
    added = context.added_since(before)
    ids = context.added_ids_since(before)
    h.equal(len(added), 1, "one pipe")
    h.equal(added[0]["faces"], 3, "an open rail gives a tube and two flat caps")
    h.ok(added[0]["solid"], "flat caps close the pipe")
    h.bbox_equal(added[0]["bbox"], [600.0, -0.5, -0.5, 610.0, 0.5, 0.5], "waisted pipe bounding box", 1e-3)

    brep = _brep(context, ids[0])
    h.ok(not _inside(brep, 605.0, 0.0, 0.3), "the middle station narrows the pipe to .2")
    h.ok(_inside(brep, 605.0, 0.0, 0.15), "the middle of the pipe is still solid inside .2")
    h.ok(_inside(brep, 600.05, 0.0, 0.45), "the ends keep their .5 radius")


@SUITE.case("a pipe whose curve cannot be found is reported and skipped")
def pipe_without_curve(context):
    before = context.object_ids()
    h.ok(not context.lm.RunText("# Element: Boolean\n\n## Lost Pipe\n\n- curve: Nowhere\n- radius: .1\n- actions: pipe\n"),
         "a missing curve is an error")
    h.equal(len(context.added_since(before)), 0, "nothing is built")
    h.contains(context.lm.LastSummary, "no curve named 'Nowhere'", "the summary should name the missing curve")


@SUITE.case("a pipe about as thin as the tolerance warns before its boolean")
def pipe_near_tolerance(context):
    radius = 2 * context.doc.ModelAbsoluteTolerance
    text = ("# Element: Boolean\n\n## Thin Rail\n\n- shape: circle\n- radius: 1\n- position: 900, 0\n- actions: curve\n\n"
            "## Thin Pipe\n\n- curve: Thin Rail\n- radius: %r\n- actions: pipe\n" % radius)
    before = context.object_ids()
    h.ok(context.lm.RunText(text), "a thin pipe is a warning, not an error")
    h.equal(len(context.added_since(before)), 2, "the rail and the thin pipe are both kept")
    h.contains(context.lm.LastSummary, "close to the model's absolute tolerance",
               "the summary should point at the tolerance")


@SUITE.case("on a closed curve the start and end stations are one point")
def pipe_closed_curve_stations(context):
    rail = ("# Element: Boolean\n\n## Loop Rail\n\n- shape: circle\n- radius: 3\n- position: %s, 0\n- actions: curve\n\n")

    before = context.object_ids()
    text = rail % "1000" + "## Waist\n\n- curve: Loop Rail\n- radius:\n  - 0%: .25\n  - 50%: .1\n  - 100%: .25\n- actions: pipe\n"
    h.ok(context.lm.RunText(text), "matching radii at 0%% and 100%% should build: %s" % context.lm.LastSummary)
    pipe = h.by_name(context.added_since(before), "Waist")
    h.equal(pipe["faces"], 1, "a pipe around a closed curve is one closed face")
    h.ok(pipe["solid"], "the waisted ring should be a closed solid")
    # The widest point is the start of the circle, on its +X side, at radius 3 + .25.
    h.close(pipe["bbox"][3], 1003.25, "max X at the .25 station", 1e-3)

    before = context.object_ids()
    text = rail % "1010" + "## Mismatch\n\n- curve: Loop Rail\n- radius:\n  - 0%: .25\n  - 100%: .1\n- actions: pipe\n"
    h.ok(not context.lm.RunText(text), "different radii at the same point are an error")
    h.contains(context.lm.LastSummary, "the start and the end (0% and 100%) are the same point",
               "the summary should explain the closed curve")
    h.equal([item["name"] for item in context.added_since(before)], ["Loop Rail"], "only the rail is built")


# ---- Nested layers ------------------------------------------------------------


@SUITE.case("all three LayerName forms land on one nested layer")
def nested_layers(context):
    ran, added, ids = _build(context, "nested-layers.md")
    h.ok(ran, "nested-layers.md reported errors: %s" % context.lm.LastSummary)
    h.equal(len(added), 3, "one solid per form")
    for name, x in (("Path Form", 300.0), ("Quoted Form", 305.0), ("Bullet Form", 310.0)):
        item = h.by_name(added, name)
        h.bbox_equal(item["bbox"], [x - 1, -1.0, 0.0, x + 1, 1.0, 1.0], "%s bounding box" % name)
        h.equal(_layer_path(context, _id_named(context, ids, name)), "Test_Nested::Child", "%s layer path" % name)

    children = [layer for layer in context.doc.Layers
                if not layer.IsDeleted and str(layer.FullPath) == "Test_Nested::Child"]
    h.equal(len(children), 1, "the three forms share one child layer")
    parent_index = context.doc.Layers.FindByFullPath("Test_Nested", -1)
    h.ok(parent_index >= 0, "the parent layer is created at the top level")
    h.equal(str(children[0].ParentLayerId), str(context.doc.Layers[parent_index].Id), "the child sits under its parent")

    # Generation writes the path in the quoted form, and the list rebuilds on the same layer.
    context.select_only(ids)
    generated = context.lm.GenerateFromSelection()
    context.doc.Objects.UnselectAll()
    h.contains(generated, '- LayerName: "Test_Nested", "Child"', "generated list layer path")
    before = context.object_ids()
    h.ok(context.lm.RunText(generated), "the generated list should rebuild: %s" % context.lm.LastSummary)
    rebuilt = context.added_ids_since(before)
    h.equal(len(rebuilt), 3, "the rebuild adds the three solids again")
    for object_id in rebuilt:
        h.equal(_layer_path(context, object_id), "Test_Nested::Child", "rebuilt layer path")

    h.compare_golden(context, "rhino--nested-layers.json", added)


# ---- Arithmetic ---------------------------------------------------------------


@SUITE.case("arithmetic values evaluate before units convert")
def arithmetic_values(context):
    ran, added, _ = _build(context, "arithmetic.md")
    h.ok(ran, "arithmetic.md reported errors: %s" % context.lm.LastSummary)
    h.equal(len(added), 3, "one cube per part")
    # 2/2, 2in/2, (12.7 + 12.7)mm, 25.4mm * 1, (3 - 1) / 2 and -(-1) are all one inch.
    for name, x in (("Divide", 400.0), ("Units Inside", 405.0), ("Parentheses And Negatives", 410.0)):
        h.bbox_equal(h.by_name(added, name)["bbox"], [x - 0.5, -0.5, 0.0, x + 0.5, 0.5, 1.0],
                     "%s should be a one inch cube" % name)
    h.compare_golden(context, "rhino--arithmetic.json", added)


# ---- Sequenced actions --------------------------------------------------------


@SUITE.case("a pipe used as a cutter grooves a filleted part")
def sequenced_actions(context):
    # The parts are a third of an inch across and the groove pipe is .01 thick, so
    # the list runs at the small-object tolerance its reference model uses.
    previous = context.doc.ModelAbsoluteTolerance
    context.doc.ModelAbsoluteTolerance = 0.001
    try:
        ran, added, ids = _build(context, "sequenced-actions.md")
    finally:
        context.doc.ModelAbsoluteTolerance = previous

    h.ok(ran, "sequenced-actions.md reported errors: %s" % context.lm.LastSummary)
    h.ok("Warnings:" not in context.lm.LastSummary, "sequenced-actions.md warned: %s" % context.lm.LastSummary)
    h.equal(sorted([item["name"] for item in added]), ["Curve_3", "combo_fillet,pipe-subtract"],
            "the rail stays and the pipe is consumed by the cut")

    rail = h.by_name(added, "Curve_3")
    h.bbox_equal(rail["bbox"], [2.8533, 2.1569, 0.1328, 3.1533, 2.4569, 0.1328], "rail at the offset", 1e-3)

    part = h.by_name(added, "combo_fillet,pipe-subtract")
    h.ok(part["solid"], "the grooved part should be a closed solid")
    h.bbox_equal(part["bbox"], [2.8483, 2.1519, 0.04, 3.1583, 2.4619, 0.43], "the groove stays inside the outline", 1e-3)

    # Radius .155 from (3.0033, 2.3069), from z .04 to .43, the top rim rounded .02,
    # a groove of radius .01 around a circle of radius .15 at z .1328.
    brep = _brep(context, _id_named(context, ids, "combo_fillet,pipe-subtract"))
    cx, cy = 3.0033, 2.3069
    h.ok(_inside(brep, cx, cy, 0.1328), "the core is solid")
    h.ok(not _inside(brep, cx + 0.15, cy, 0.1328), "the groove is cut where the pipe ran")
    h.ok(_inside(brep, cx + 0.15, cy, 0.3), "the wall is solid above the groove")
    h.ok(not _inside(brep, cx + 0.153, cy, 0.428), "the top rim is rounded")
    h.ok(_inside(brep, cx + 0.153, cy, 0.38), "the wall is solid below the rim fillet")

    for object_id in ids:
        h.equal(_layer_path(context, object_id), "Capacitor::filletEdge-pipe_subtract", "nested layer path")

    h.compare_golden(context, "rhino--sequenced-actions.json", added)


# ---- Global properties, reuse and the new values --------------------------------

BOARD_LAYER = "Sample Module - 5V-12V 2A::Circuit Board::board"
PAD_LAYER = "Sample Module - 5V-12V 2A::Circuit Board::circuit_connections"


def _ensure_layer(context, path):
    """The layer at a "Parent::Child" path, creating every level that is missing."""
    parent = System.Guid.Empty
    index = -1
    names = path.split("::")
    for level in range(len(names)):
        index = context.doc.Layers.FindByFullPath("::".join(names[:level + 1]), -1)
        if index < 0:
            layer = Rhino.DocObjects.Layer()
            layer.Name = names[level]
            layer.ParentLayerId = parent
            index = context.doc.Layers.Add(layer)
        parent = context.doc.Layers[index].Id
    return index


def _add_box(context, layer_index, name, x0, x1, y0, y1, z0, z1):
    """A closed box drawn the way Rhino's Box command draws it: an extrusion object."""
    box = Rhino.Geometry.Box(Rhino.Geometry.Plane.WorldXY, Rhino.Geometry.Interval(x0, x1),
                             Rhino.Geometry.Interval(y0, y1), Rhino.Geometry.Interval(z0, z1))
    attributes = Rhino.DocObjects.ObjectAttributes()
    attributes.Name = name
    attributes.LayerIndex = layer_index
    return context.doc.Objects.AddExtrusion(Rhino.Geometry.Extrusion.CreateBoxExtrusion(box, True), attributes)


def _box_of(brep):
    box = brep.GetBoundingBox(True)
    return [box.Min.X, box.Min.Y, box.Min.Z, box.Max.X, box.Max.Y, box.Max.Z]


def _center(item):
    box = item["bbox"]
    return ((box[0] + box[3]) / 2.0, (box[1] + box[4]) / 2.0, (box[2] + box[5]) / 2.0)


def _group_size(context, name):
    group = context.doc.Groups.FindName(name)
    return 0 if group is None else len(context.doc.Groups.GroupMembers(group.Index))


def _placed(context, ids):
    """Name, full layer path and rounded bounding box of each object, sorted."""
    placed = []
    for object_id in ids:
        obj = _object(context, object_id)
        box = [round(v, 4) for v in _box_of(_brep(context, object_id))]
        placed.append((str(obj.Attributes.Name), _layer_path(context, object_id), [0.0 if v == 0 else v for v in box]))
    return sorted(placed)


@SUITE.case("the global properties case cuts pads into a selected board and builds them again as solids")
def global_properties_case(context):
    # The board is drawn first, like a board already in the model. Its pockets are
    # .004 deep, below the template's .01 tolerance, so the case runs at the .001
    # tolerance of the model it comes from.
    board_id = _add_box(context, _ensure_layer(context, BOARD_LAYER), "Test Board", -1, 1, -0.5, 0.5, -0.05, 0.05)
    previous = context.doc.ModelAbsoluteTolerance
    context.doc.ModelAbsoluteTolerance = 0.001
    try:
        ran, added, ids = _build(context, "global-properties.md")
    finally:
        context.doc.ModelAbsoluteTolerance = previous

    summary = context.lm.LastSummary
    h.ok(ran, "global-properties.md reported errors: %s" % summary)
    h.ok("Warnings:" not in summary, "global-properties.md warned: %s" % summary)
    h.contains(summary, "Objects changed: 1", "the board is edited in place")

    # The board keeps its id, name and layer; the extrusion object becomes a brep.
    board = h.not_none(_object(context, board_id), "the board keeps its object id")
    h.equal(str(board.ObjectType), "Brep", "the edited board is a brep object")
    h.equal(str(board.Attributes.Name), "Test Board", "the board keeps its name")
    h.equal(_layer_path(context, board_id), BOARD_LAYER, "the board stays on its layer")
    brep = _brep(context, board_id)
    h.ok(brep.IsSolid, "the board is a closed solid")
    h.equal(int(brep.Faces.Count), 50, "board faces: 6 of the box, 5 per pocket, 1 per hole")
    h.bbox_equal(_box_of(brep), [-1, -0.5, -0.05, 1, 0.5, 0.05], "the pockets stay inside the outline", 1e-4)

    # Pockets .1 square and .004 deep on both faces, a hole of radius .015 through
    # each pair. The floors must stay at .046 and -.046.
    for x in (-0.8, 0.8):
        for y in (-0.35, 0.35):
            side = 0.03 if x > 0 else -0.03
            where = " at %s, %s" % (x, y)
            h.ok(not _inside(brep, x, y, 0.048), "top pocket is cut" + where)
            h.ok(not _inside(brep, x, y, -0.048), "bottom pocket is cut" + where)
            h.ok(not _inside(brep, x, y, 0.0), "the pin hole goes through" + where)
            h.ok(_inside(brep, x + side, y, 0.045), "the top pocket floor stays at .046" + where)
            h.ok(_inside(brep, x + side, y, 0.0), "the board is solid around the hole" + where)
            h.ok(_inside(brep, x + side, y, -0.045), "the bottom pocket floor stays at -.046" + where)

    # Second element: the same pads as solids on their own layer, a hole through each.
    h.equal(len(added), 8, "eight pads; the hole cutters are consumed")
    for object_id in ids:
        h.equal(_layer_path(context, object_id), PAD_LAYER, "pad layer path")
    corners = [(-0.8, -0.35), (-0.8, 0.35), (0.8, -0.35), (0.8, 0.35)]
    for name, low, high in (("Pin Top Connection", 0.046, 0.05), ("Pin Bottom Connection", -0.05, -0.046)):
        pads = [item for item in added if item["name"] == name]
        h.equal(sorted([(round(_center(item)[0], 4), round(_center(item)[1], 4)) for item in pads]), corners,
                name + " centers")
        for item in pads:
            h.equal(item["faces"], 7, name + ": a box with one hole")
            h.ok(item["solid"], name + " is a closed solid")
            h.close(item["bbox"][2], low, name + " bottom", 1e-4)
            h.close(item["bbox"][5], high, name + " top", 1e-4)
    for object_id in ids:
        pad = _brep(context, object_id)
        cx, cy, cz = _center({"bbox": _box_of(pad)})
        h.ok(not _inside(pad, cx, cy, cz), "a hole goes through every pad")
        h.ok(_inside(pad, cx + 0.03, cy, cz), "the pad is solid around its hole")
    h.equal(_group_size(context, "pin-top-connections"), 4, "top pads in their Rhino group")
    h.equal(_group_size(context, "pin-bottom-connections"), 4, "bottom pads in their Rhino group")

    h.compare_golden(context, "rhino--global-properties.json", added + [h.fingerprint(context.doc, board)])


@SUITE.case("a solid thinner than about twice the tolerance warns before its boolean")
def thin_parts_warn(context):
    text = ("# Element: BooleanDifference\n\n## Plate\n\n- width: 2\n- height: 2\n- depth: .5\n- position: %s, 0\n\n"
            "## Pocket\n\n- shape: square\n- width: .5\n- depth: -.004\n- position: %s, 0\n- z-position: .5\n"
            "- actions: subtract\n")
    previous = context.doc.ModelAbsoluteTolerance
    try:
        context.doc.ModelAbsoluteTolerance = 0.01
        context.lm.RunText(text % (1000, 1000))
        h.contains(context.lm.LastSummary, "close to the model's absolute tolerance",
                   "a .004 pocket at a tolerance of .01 should warn")
        context.doc.ModelAbsoluteTolerance = 0.001
        context.lm.RunText(text % (1010, 1010))
        h.ok("close to the model's absolute tolerance" not in context.lm.LastSummary,
             "a .004 pocket at a tolerance of .001 should not warn: %s" % context.lm.LastSummary)

        # An outline is as thin as the smaller extent of its points: a slot .005 wide.
        context.doc.ModelAbsoluteTolerance = 0.01
        context.lm.RunText("# Element: BooleanDifference\n\n## Plate\n\n- width: 2\n- height: 2\n- depth: .5\n"
                           "- position: 1020, 0\n\n## Slot\n\n- points: (-.5, 0), (.5, 0), (.5, .005), (-.5, .005)\n"
                           "- depth: through\n- position: 1020, 0\n- actions: subtract\n")
        h.contains(context.lm.LastSummary, "a size of 0.005 is close to the model's absolute tolerance",
                   "a .005 wide outline at a tolerance of .01 should warn")
    finally:
        context.doc.ModelAbsoluteTolerance = previous


@SUITE.case("x-, y- and z-position place a part on any orientation, and a negative depth turns it around")
def axis_positions(context):
    ran, added, ids = _build(context, "axis-positions.md")
    h.ok(ran, "axis-positions.md reported errors: %s" % context.lm.LastSummary)
    h.ok("Warnings:" not in context.lm.LastSummary, "axis-positions.md warned: %s" % context.lm.LastSummary)
    expected = {
        "Top Lifted":           [599.5, -0.5, 5, 600.5, 0.5, 6],
        "Bottom Lifted":        [604.5, -0.5, 4, 605.5, 0.5, 5],
        "Front Pushed":         [609.5, 3, 1.5, 610.5, 4, 2.5],
        "Back Pushed":          [614.5, 2, 1.5, 615.5, 3, 2.5],
        "Right Pushed":         [620, -0.5, 1.5, 621, 0.5, 2.5],
        "Left Pushed":          [624, -0.5, 1.5, 625, 0.5, 2.5],
        "Negative Depth":       [629.5, -0.5, 0, 630.5, 0.5, 1],
        "Override By Position": [634.5, -0.5, 2, 635.5, 0.5, 3],
        "Later Line Wins":      [639.5, -0.5, 4, 640.5, 0.5, 5],
        "Cleared":              [644.5, -0.5, 0, 645.5, 0.5, 1],
    }
    h.equal(sorted([item["name"] for item in added]), sorted(expected.keys()), "one cube per part")
    for name in sorted(expected.keys()):
        item = h.by_name(added, name)
        h.equal(item["faces"], 6, name + " is a box")
        h.bbox_equal(item["bbox"], expected[name], name, 1e-4)
    h.compare_golden(context, "rhino--axis-positions.json", added)


@SUITE.case("depth: through cuts the full extent of the kept solids along the cutter's axis")
def through_cuts(context):
    ran, added, ids = _build(context, "through-cuts.md")
    h.ok(ran, "through-cuts.md reported errors: %s" % context.lm.LastSummary)
    h.ok("Warnings:" not in context.lm.LastSummary, "through-cuts.md warned: %s" % context.lm.LastSummary)
    h.equal(sorted([item["name"] for item in added]), ["Stack Lower", "Stack Upper"], "the cutters are consumed")

    lower = h.by_name(added, "Stack Lower")
    upper = h.by_name(added, "Stack Upper")
    h.equal(lower["faces"], 11, "lower plate: box, round hole and a four-wall slot")
    h.equal(upper["faces"], 7, "upper plate: box and round hole")
    h.bbox_equal(lower["bbox"], [698, -2, 0, 702, 2, 1], "lower plate", 1e-4)
    h.bbox_equal(upper["bbox"], [698, -2, 3, 702, 2, 4], "upper plate", 1e-4)

    lower_brep = _brep(context, _id_named(context, ids, "Stack Lower"))
    upper_brep = _brep(context, _id_named(context, ids, "Stack Upper"))
    h.ok(not _inside(lower_brep, 700, 0, 0.5), "the round hole goes through the lower plate")
    h.ok(not _inside(upper_brep, 700, 0, 3.5), "and through the upper plate, whatever its own z")
    h.ok(not _inside(lower_brep, 701.25, 0, 0.5), "the slot is cut")
    h.ok(not _inside(lower_brep, 701.25, 1.9, 0.5), "the slot runs the full depth in y")
    h.ok(_inside(lower_brep, 701.25, 0, 0.9), "the lower plate is solid above the slot")
    h.ok(_inside(upper_brep, 701.25, 0, 3.5), "the slot misses the upper plate")
    h.compare_golden(context, "rhino--through-cuts.json", added)


@SUITE.case("repeated headers and group references rebuild parts with the values of their new place")
def references(context):
    ran, added, ids = _build(context, "references.md")
    h.ok(ran, "references.md reported errors: %s" % context.lm.LastSummary)
    h.ok("Warnings:" not in context.lm.LastSummary, "references.md warned: %s" % context.lm.LastSummary)

    first = "Test_References::first"
    second = "Test_References::second"
    expected = sorted([
        ("Block A", first, [799.5, -0.5, 0.0, 800.5, 0.5, 1.0]),
        ("Corner", first, [804.5, -0.5, 0.0, 805.5, 0.5, 1.0]),
        ("Corner", first, [804.5, 4.5, 0.0, 805.5, 5.5, 1.0]),
        ("Corner", first, [804.5, 9.5, 0.0, 805.5, 10.5, 1.0]),
        ("Peg", first, [809.75, -0.25, 0.0, 810.25, 0.25, 2.0]),
        # Rebuilt: 2 deep from the update of Blocks, at z 10 and on the second layer
        # from the element's own defaults, and one corner 2 wide from its site line.
        ("Block A", second, [799.5, -0.5, 10.0, 800.5, 0.5, 12.0]),
        ("Corner", second, [804.5, 4.5, 10.0, 805.5, 5.5, 12.0]),
        ("Peg", second, [809.75, -0.25, 10.0, 810.25, 0.25, 12.0]),
        ("Corner", second, [804.0, 9.5, 10.0, 806.0, 10.5, 12.0]),
    ])
    h.equal(_placed(context, ids), expected, "every part where its values put it")
    h.compare_golden(context, "rhino--references.json", added)


@SUITE.case("a selected solid that a union merges into keeps its object")
def select_with_union_keeps_the_object(context):
    plate_id = _add_box(context, _ensure_layer(context, "Test_Select_Union"), "Hand Plate", 898, 902, -2, 2, 0, 1)
    before = context.object_ids()
    ran = context.lm.RunText(
        "# Element: Boolean\n\n## Plate\n\n- LayerName: Test_Select_Union\n- actions: select\n\n"
        "## Boss\n\n- shape: circle\n- radius: .5\n- depth: 1\n- position: 900, 0\n- z-position: 1\n- actions: union\n")
    h.ok(ran, "the select and union list reported errors: %s" % context.lm.LastSummary)
    h.equal(len(context.added_since(before)), 0, "the boss merges into the plate; nothing is added")
    h.contains(context.lm.LastSummary, "Objects changed: 1", "the plate is edited in place")

    plate = h.not_none(_object(context, plate_id), "the plate keeps its object id")
    h.equal(str(plate.Attributes.Name), "Hand Plate", "the plate keeps its name")
    brep = _brep(context, plate_id)
    h.equal(int(brep.Faces.Count), 8, "box faces with the boss's wall and top")
    h.bbox_equal(_box_of(brep), [898, -2, 0, 902, 2, 2], "plate and boss together", 1e-4)


@SUITE.case("select needs a layer with objects on it, and a through cutter needs something to cut")
def select_needs_a_layer_with_solids(context):
    before = context.object_ids()
    ran = context.lm.RunText(
        "# Element: Boolean\n\n## Plate\n\n- LayerName: Test_Select_Missing::Layer\n- actions: select\n\n"
        "## Cut\n\n- radius: .1\n- depth: through\n- position: 0, 0\n- actions: subtract\n")
    h.ok(not ran, "a missing layer is an error")
    h.contains(context.lm.LastSummary, "no layer 'Test_Select_Missing::Layer' in the model", "missing layer")
    h.contains(context.lm.LastSummary, "has no kept solid to go through", "through cutter with nothing to cut")
    h.equal(context.doc.Layers.FindByFullPath("Test_Select_Missing::Layer", -1), -1, "select never creates a layer")

    _ensure_layer(context, "Test_Select_Empty")
    ran = context.lm.RunText("# Element: Boolean\n\n## Plate\n\n- LayerName: Test_Select_Empty\n- actions: select\n")
    h.ok(not ran, "an empty layer is an error")
    h.contains(context.lm.LastSummary, "no visible, unlocked object on layer 'Test_Select_Empty'; nothing to select.", "empty layer")
    h.equal(len(context.added_since(before)), 0, "nothing is added")


# ---- Steps, targets and the selection -------------------------------------------


def _objects_on(context, path):
    index = context.doc.Layers.FindByFullPath(path, -1)
    if index < 0:
        return []
    return list(context.doc.Objects.FindByLayer(context.doc.Layers[index]) or [])


def _selected_ids(context):
    return sorted([str(obj.Id) for obj in context.doc.Objects.GetSelectedObjects(False, False)])


@SUITE.case("steps inlay a stripe: a ring cuts the blank round, one copy recesses the knob, the other moves to its layer")
def steps_inlay(context):
    ran, added, ids = _build(context, "steps.md")
    summary = context.lm.LastSummary
    h.ok(ran, "steps.md reported errors: %s" % summary)
    h.ok("Warnings:" not in summary, "steps.md warned: %s" % summary)
    h.contains(summary, "Objects added: 2", "only the knob and the stripe are left")
    h.ok("Objects changed" not in summary, "nothing that was in the model before the run is changed: %s" % summary)
    h.equal(sorted([item["name"] for item in added]), ["Knob", "Stripe"], "objects left by the list")

    knob_id = _id_named(context, ids, "Knob")
    knob = _brep(context, knob_id)
    h.ok(knob.IsSolid, "the knob is a closed solid")
    h.equal(int(knob.Faces.Count), 9, "side, bottom, top, the fillet and five recess faces")
    h.bbox_equal(_box_of(knob), [1098, -2, 0, 1102, 2, 3], "knob box", 1e-4)
    h.equal(_layer_path(context, knob_id), "Test_Steps::knob", "knob layer")

    stripe_id = _id_named(context, ids, "Stripe")
    stripe = _brep(context, stripe_id)
    h.ok(stripe.IsSolid, "the stripe is a closed solid")
    h.equal(int(stripe.Faces.Count), 6, "the stripe's top, bottom, straight edge, two short sides and round edge")
    h.bbox_equal(_box_of(stripe), [1098.8, -1.5, 2.9, 1101.2, -0.6, 3], "stripe box", 1e-4)
    h.equal(_layer_path(context, stripe_id), "Test_Steps::inlay", "stripe layer")

    # The recess has the stripe's shape: the stripe sits in it, flush with the top.
    h.ok(not _inside(knob, 1100, -1, 2.95), "the recess is cut where the stripe sits")
    h.ok(_inside(knob, 1100, -1, 2.85), "the recess floor is at z 2.9")
    h.ok(_inside(knob, 1100, 0, 2.95), "the top stays outside the recess")
    h.ok(_inside(stripe, 1100, -1, 2.95), "the stripe is solid in its middle")
    h.ok(_inside(stripe, 1101.15, -0.7, 2.95), "the stripe keeps its straight sides near its top edge")
    h.ok(not _inside(stripe, 1101.15, -1.2, 2.95), "the circle trims the stripe's lower corners")

    h.equal(len(_objects_on(context, "Test_Steps::guides")), 0, "no trim curve, ring or scrap is left")
    h.equal(len(_objects_on(context, "Test_Steps::blank")), 0, "no second stripe is left on the blank layer")
    h.compare_golden(context, "rhino--steps.json", added)


@SUITE.case("select reaches cubes by header, container, group index and layer, and deselect takes some back")
def selections(context):
    ran, added, ids = _build(context, "selections.md")
    summary = context.lm.LastSummary
    h.ok(ran, "selections.md reported errors: %s" % summary)
    h.ok("Warnings:" not in summary, "selections.md warned: %s" % summary)
    h.contains(summary, "Objects added: 6", "six cubes")
    h.ok("Objects changed" not in summary, "the cubes were made by this run, so none counts as changed")

    def cube(x):
        return [x - 0.5, -0.5, 0.0, x + 0.5, 0.5, 1.0]

    expected = sorted([
        ("Solo", "Test_Selections::own-name", cube(1200.0)),
        ("Pair Left", "Test_Selections::by-container", cube(1205.0)),
        ("Pair Right", "Test_Selections::kept", cube(1210.0)),
        ("Row", "Test_Selections::kept", cube(1215.0)),
        ("Row", "Test_Selections::by-index", cube(1220.0)),
        ("Row", "Test_Selections::kept", cube(1225.0)),
    ])
    h.equal(_placed(context, ids), expected, "every cube on the layer of the last way it was selected")
    h.equal(_group_size(context, "row"), 3, "the Rhino group row")
    h.compare_golden(context, "rhino--selections.json", added)


@SUITE.case("a select part finds an object in the model by its object name")
def select_finds_objects_by_name(context):
    block_id = _add_box(context, _ensure_layer(context, "Test_By_Name"), "Hand Block", 1300, 1301, 0, 1, 0, 1)
    before = context.object_ids()
    ran = context.lm.RunText(
        "# Element: Boolean\n\n## Hand Block\n\n- actions: select\n\n"
        "## Move It\n\n- actions: changeLayer\n- value: Test_By_Name::moved\n")
    summary = context.lm.LastSummary
    h.ok(ran, "the list reported errors: %s" % summary)
    h.ok("Warnings:" not in summary, "the list warned: %s" % summary)
    h.equal(len(context.added_since(before)), 0, "nothing is added")
    h.contains(summary, "Objects changed: 1", "the block was in the model before the run")

    block = h.not_none(_object(context, block_id), "the block keeps its object id")
    h.equal(str(block.Attributes.Name), "Hand Block", "the block keeps its name")
    h.equal(_layer_path(context, block_id), "Test_By_Name::moved", "the sequence moved what the select part selected")


@SUITE.case("offset puts a closed curve outside or inside and an open curve left or right")
def offset_sides(context):
    attributes = Rhino.DocObjects.ObjectAttributes()
    attributes.Name = "Offset Probe Line"
    line_id = context.doc.Objects.AddLine(
        Rhino.Geometry.Line(Rhino.Geometry.Point3d(1400, 0, 0), Rhino.Geometry.Point3d(1401, 0, 0)), attributes)
    attributes = Rhino.DocObjects.ObjectAttributes()
    attributes.Name = "Offset Probe Circle"
    circle_id = context.doc.Objects.AddCircle(
        Rhino.Geometry.Circle(Rhino.Geometry.Point3d(1410, 0, 0), 1), attributes)

    def element(source, header, value):
        return ("# Element: Boolean\n\n## %s\n\n- actions: select\n\n"
                "## %s\n\n- actions: offset\n- value: %s\n\n" % (source, header, value))

    before = context.object_ids()
    ran = context.lm.RunText(
        element("Offset Probe Line", "Line Left", ".5") +
        element("Offset Probe Line", "Line Right", "-.5") +
        element("Offset Probe Circle", "Circle Out", ".25") +
        element("Offset Probe Circle", "Circle In", "-.25"))
    summary = context.lm.LastSummary
    h.ok(ran, "the offset list reported errors: %s" % summary)
    h.ok("Warnings:" not in summary, "the offset list warned: %s" % summary)
    added = context.added_since(before)
    h.equal(len(added), 4, "one new curve per offset")

    # Seen from the top, left of a line drawn toward +x is +y.
    h.bbox_equal(h.by_name(added, "Line Left")["bbox"], [1400, 0.5, 0, 1401, 0.5, 0], "a positive offset goes left", 1e-4)
    h.bbox_equal(h.by_name(added, "Line Right")["bbox"], [1400, -0.5, 0, 1401, -0.5, 0], "a negative offset goes right", 1e-4)
    h.bbox_equal(h.by_name(added, "Circle Out")["bbox"], [1408.75, -1.25, 0, 1411.25, 1.25, 0], "a positive offset grows a closed curve", 1e-4)
    h.bbox_equal(h.by_name(added, "Circle In")["bbox"], [1409.25, -0.75, 0, 1410.75, 0.75, 0], "a negative offset shrinks it", 1e-4)
    for item in added:
        h.equal(item["type"], "Curve", "%s is a curve" % item["name"])

    h.not_none(_object(context, line_id), "the line is still there")
    h.not_none(_object(context, circle_id), "the circle is still there")


@SUITE.case("steps say what they cannot do, change nothing, and the rest of the list still runs")
def steps_report_what_they_cannot_do(context):
    before = context.object_ids()
    ran = context.lm.RunText(
        "# Element: Boolean\n\n"
        "## Report Probe\n\n- LayerName: Test_Step_Reports\n- width: 1\n- height: 1\n- depth: 1\n- position: 1500, 0\n\n"
        "## Report Curve\n\n- LayerName: Test_Step_Reports\n- shape: circle\n- radius: .5\n- position: 1505, 0\n- actions: curve\n\n"
        "## Nothing Named\n\n- select: Nobody Has This Name\n- actions: delete\n\n"
        "## Past The End\n\n- select: Report Probe[3]\n- actions: delete\n\n"
        "## Offset Nothing\n\n- actions: deselectAll\n- actions: offset\n- value: 1\n\n"
        "## Cut With A Curve\n\n- select: Report Probe\n- actions: booleanDifference\n- value: Report Curve\n\n"
        "## Paste First\n\n- actions: paste\n- actions: delete\n\n"
        "## Still Runs\n\n- select: Report Probe\n- actions: changeLayer\n- value: Test_Step_Reports::moved\n")
    summary = context.lm.LastSummary
    h.ok(not ran, "the steps that cannot run are errors")

    h.contains(summary, "Part 'Nothing Named' (line 21): nothing is named 'Nobody Has This Name': no header in this list built it, "
               "no object in the model has that name, and no layer is called that; the rest of its steps are skipped.",
               "a target nothing has")
    h.contains(summary, "Part 'Past The End' (line 26): 'Report Probe' has 1 object, counting from 0; [3] is not one of them; "
               "the rest of its steps are skipped.", "an index past the end")
    h.contains(summary, "Part 'Offset Nothing' (line 32): nothing is selected for 'offset'.", "offset with nothing selected")
    h.contains(summary, "Part 'Cut With A Curve' (line 38): 'Report Curve' holds no closed solid to cut with.",
               "a cut whose target is only a curve")
    h.contains(summary, "Part 'Paste First' (line 43): nothing is copied for 'paste'; write 'copy' before it; "
               "the rest of its steps are skipped.", "paste before copy")

    added = context.added_since(before)
    h.equal(sorted([item["name"] for item in added]), ["Report Curve", "Report Probe"], "nothing was deleted or made")
    probe = h.by_name(added, "Report Probe")
    h.equal(probe["faces"], 6, "the probe was not cut")
    h.bbox_equal(probe["bbox"], [1499.5, -0.5, 0, 1500.5, 0.5, 1], "the probe stays where it was built")
    h.equal(probe["layer"], "moved", "the sequence after the failures still ran")


@SUITE.case("a step that fails stops its header before the steps after it")
def a_failed_step_stops_its_header(context):
    before = context.object_ids()
    ran = context.lm.RunText(
        "# Element: Boolean\n\n"
        "## Stop Probe\n\n- LayerName: Test_Step_Stop\n- width: 1\n- height: 1\n- depth: 1\n- position: 1520, 0\n\n"
        "## Stop Here\n\n- select: Stop Probe\n- actions: offset\n- value: 1\n- actions: delete\n")
    summary = context.lm.LastSummary
    h.ok(not ran, "the failed offset is an error")
    h.contains(summary, "Part 'Stop Here' (line 14): the selected object is not a curve, which 'offset' needs; "
               "the rest of its steps are skipped.", "the offset finds no curve")
    added = context.added_since(before)
    h.equal([item["name"] for item in added], ["Stop Probe"], "the delete after the failed step never ran")


@SUITE.case("a list that selects leaves its selection in the viewport; one that does not leaves the viewport alone")
def the_run_leaves_its_selection(context):
    try:
        before = context.object_ids()
        ran = context.lm.RunText(
            "# Element: Boolean\n\n"
            "## Leave Probe\n\n- LayerName: Test_Step_Selection\n- width: 1\n- height: 1\n- depth: 1\n- position: 1540, 0\n\n"
            "## Other Probe\n\n- LayerName: Test_Step_Selection\n- width: 1\n- height: 1\n- depth: 1\n- position: 1545, 0\n\n"
            "## Leave It\n\n- actions: deselectAll\n- select: Leave Probe\n")
        h.ok(ran, "the selecting list reported errors: %s" % context.lm.LastSummary)
        probe_id = _id_named(context, context.added_ids_since(before), "Leave Probe")
        h.equal(_selected_ids(context), [str(probe_id)], "the viewport shows what the list left selected")

        context.select_only([probe_id])
        ran = context.lm.RunText(
            "# Element: Boolean\n\n"
            "## Quiet Probe\n\n- LayerName: Test_Step_Selection\n- width: 1\n- height: 1\n- depth: 1\n- position: 1550, 0\n")
        h.ok(ran, "the quiet list reported errors: %s" % context.lm.LastSummary)
        h.equal(_selected_ids(context), [str(probe_id)], "a list without select leaves the viewport's selection as it was")
    finally:
        context.doc.Objects.UnselectAll()


# ---- Shipped examples -----------------------------------------------------------


@SUITE.case("the fillet and pipe example builds one grooved solid and its guide curve")
def filleted_post_example(context):
    before = context.object_ids()
    ran = context.lm.RunText(h.read_text(context.example("filleted-post.md")))
    added = context.added_since(before)
    ids = context.added_ids_since(before)
    h.ok(ran, "filleted-post.md reported errors: %s" % context.lm.LastSummary)
    h.ok("Warnings:" not in context.lm.LastSummary, "filleted-post.md warned: %s" % context.lm.LastSummary)
    h.equal(sorted([item["name"] for item in added]), ["Base Plate", "Groove Path"],
            "the post merges into the plate and the groove pipe is consumed")

    # A 3 by 3 plate .25 thick, and a post of radius .5 from .125 up to 2.625.
    solid = h.by_name(added, "Base Plate")
    h.ok(solid["solid"], "the merged part should be a closed solid")
    h.bbox_equal(solid["bbox"], [-1.5, -1.5, 0.0, 1.5, 1.5, 2.625], "plate and post together", 1e-3)

    brep = _brep(context, _id_named(context, ids, "Base Plate"))
    h.ok(_inside(brep, 0.0, 0.0, 1.5), "the post is solid at its center")
    h.ok(not _inside(brep, 0.5, 0.0, 1.5), "the groove is cut around the post")
    h.ok(_inside(brep, 0.45, 0.0, 1.0), "the post wall is solid below the groove")
    h.ok(not _inside(brep, 0.49, 0.0, 2.615), "the post's top rim is rounded")
    h.ok(not _inside(brep, 1.49, 0.0, 0.24), "the plate's top edges are rounded")
    h.ok(_inside(brep, 1.0, 1.0, 0.1), "the plate is solid away from its edges")

    h.equal(_layer_path(context, _id_named(context, ids, "Base Plate")), "Assembly::Parts", "solid layer path")
    h.equal(_layer_path(context, _id_named(context, ids, "Groove Path")), "Assembly::Guides", "guide layer path")


@SUITE.case("the plate example cuts pockets, a recess and holes, then builds the feet from the same headers")
def plate_with_feet_example(context):
    before = context.object_ids()
    ran = context.lm.RunText(h.read_text(context.example("plate-with-feet.md")))
    added = context.added_since(before)
    ids = context.added_ids_since(before)
    h.ok(ran, "plate-with-feet.md reported errors: %s" % context.lm.LastSummary)
    h.ok("Warnings:" not in context.lm.LastSummary, "plate-with-feet.md warned: %s" % context.lm.LastSummary)
    h.equal(sorted([item["name"] for item in added]), ["Foot Pocket"] * 4 + ["Plate"],
            "the plate and four feet; every cutter is consumed")

    plate = h.by_name(added, "Plate")
    h.equal(plate["faces"], 35, "plate: 6 box faces, 4 pockets and the recess of 5, 4 hole walls")
    h.bbox_equal(plate["bbox"], [-5, -3, 0, 5, 3, 1], "plate outline", 1e-4)
    plate_id = _id_named(context, ids, "Plate")
    h.equal(_layer_path(context, plate_id), "Shop::Plate", "plate layer path")
    brep = _brep(context, plate_id)
    h.ok(not _inside(brep, 4, 2, 0.1), "a foot pocket is cut into the underside")
    h.ok(_inside(brep, 4.4, 2, 0.3), "the plate is solid above the pocket, beside the hole")
    h.ok(not _inside(brep, 4, 2, 0.5), "the screw hole goes through")
    h.ok(not _inside(brep, 0, 0, 0.95), "the label recess is cut into the top")
    h.ok(_inside(brep, 0, 0, 0.85), "the recess is .1 deep")

    corners = [(-4.0, -2.0), (-4.0, 2.0), (4.0, -2.0), (4.0, 2.0)]
    feet = [item for item in added if item["name"] == "Foot Pocket"]
    h.equal(sorted([(round(_center(item)[0], 4), round(_center(item)[1], 4)) for item in feet]), corners, "feet centers")
    for item in feet:
        h.equal(item["faces"], 7, "a foot is a box with one screw hole")
        h.close(item["bbox"][2], 0.0, "feet stand on z 0", 1e-4)
        h.close(item["bbox"][5], 0.25, "feet fill the pocket depth", 1e-4)
    for object_id in ids:
        if object_id != plate_id:
            h.equal(_layer_path(context, object_id), "Shop::Feet", "feet layer path")
    h.equal(_group_size(context, "feet"), 4, "the feet are one Rhino group")


@SUITE.case("the inlaid stripe example recesses a knob and leaves the stripe in it")
def inlaid_stripe_example(context):
    before = context.object_ids()
    ran = context.lm.RunText(h.read_text(context.example("inlaid-stripe.md")))
    added = context.added_since(before)
    ids = context.added_ids_since(before)
    summary = context.lm.LastSummary
    h.ok(ran, "inlaid-stripe.md reported errors: %s" % summary)
    h.ok("Warnings:" not in summary, "inlaid-stripe.md warned: %s" % summary)
    h.contains(summary, "Objects added: 2", "the knob and the stripe; the curves, the ring and one copy are used up")
    h.equal(sorted([item["name"] for item in added]), ["Knob", "Stripe"], "objects left by the example")

    knob_id = _id_named(context, ids, "Knob")
    knob = _brep(context, knob_id)
    h.ok(knob.IsSolid, "the knob is a closed solid")
    h.equal(int(knob.Faces.Count), 9, "side, bottom, top, the fillet and five recess faces")
    h.bbox_equal(_box_of(knob), [-2, -2, 0, 2, 2, 3], "knob box", 1e-4)
    h.equal(_layer_path(context, knob_id), "Shop::Knob", "knob layer")

    stripe_id = _id_named(context, ids, "Stripe")
    stripe = _brep(context, stripe_id)
    h.ok(stripe.IsSolid, "the stripe is a closed solid")
    h.equal(int(stripe.Faces.Count), 6, "the stripe is the blank cut round")
    h.bbox_equal(_box_of(stripe), [-1.2, -1.5, 2.9, 1.2, -0.6, 3], "stripe box", 1e-4)
    h.equal(_layer_path(context, stripe_id), "Shop::Stripe", "stripe layer")

    h.ok(not _inside(knob, 0, -1, 2.95), "the recess is cut where the stripe sits")
    h.ok(_inside(stripe, 0, -1, 2.95), "the stripe fills it")
    h.equal(len(_objects_on(context, "Shop::Guides")), 0, "no trim curve or ring is left")



# ---- Inlays, single cuts, positions ---------------------------------------------


@SUITE.case("an inlay cuts the solids it reaches and stays; a failed combined cut falls back to one cutter at a time")
def inlays(context):
    ran, added, ids = _build(context, "inlays.md")
    summary = context.lm.LastSummary
    h.ok(ran, "inlays.md reported errors: %s" % summary)
    h.equal(sorted([item["name"] for item in added]),
            ["Fallback Plate", "Inlaid Plate", "Lone Inlay", "Stray Inlay", "Strip", "Swallower"],
            "the plates, every inlay, and the cutter that failed alone; the hole cutter is consumed")

    # A 3 by .5 strip, .1 deep, flush with the top of a 4 by 4 by 1 plate.
    plate = h.by_name(added, "Inlaid Plate")
    strip = h.by_name(added, "Strip")
    plate_brep = _brep(context, _id_named(context, ids, "Inlaid Plate"))
    strip_brep = _brep(context, _id_named(context, ids, "Strip"))
    h.bbox_equal(plate["bbox"], [1898, -2, 0, 1902, 2, 1], "the plate keeps its box")
    h.equal(plate["faces"], 11, "the plate: six faces and the five of its pocket")
    h.close(_volume(plate_brep), 16 - 0.15, "the plate loses the strip's volume", 1e-6)
    h.bbox_equal(strip["bbox"], [1898.5, -0.25, 0.9, 1901.5, 0.25, 1], "the strip as written")
    h.equal(strip["faces"], 6, "the strip is uncut")
    h.close(_volume(plate_brep) + _volume(strip_brep), 16, "plate and strip fill the plate's box", 1e-6)
    h.equal(_layer_path(context, _id_named(context, ids, "Strip")), "Test_Inlays::strip", "the strip on its own layer")
    h.equal(_layer_path(context, _id_named(context, ids, "Inlaid Plate")), "Test_Inlays::plate", "the plate on its layer")
    h.ok(not _inside(plate_brep, 1900, 0, 0.95) and _inside(strip_brep, 1900, 0, 0.95), "the strip fills the pocket")

    warnings = _warnings(summary)
    h.equal(len(warnings), 3, "three warnings: %s" % summary)
    h.contains(" ".join(warnings), "Part 'Stray Inlay' (line 29): reaches none of the element's kept solids, so it cuts nothing; the inlay is added as written.",
               "an inlay that reaches nothing warns and is added")
    h.contains(" ".join(warnings), "subtract parts but nothing to subtract from; cutters are added as solids.",
               "an inlay with no kept solid in its element is added with the cutters' warning")
    h.contains(" ".join(warnings), "Part 'Swallower' (line 71): could not cut 'Fallback Plate', together with the other cutters or on its own",
               "the cutter that fails alone is named")
    h.ok("boolean difference failed" not in summary, "the plate is not left for manual work")

    # The hole still cuts: 16 - .25, with four walls.
    fallback = h.by_name(added, "Fallback Plate")
    fallback_brep = _brep(context, _id_named(context, ids, "Fallback Plate"))
    h.equal(fallback["faces"], 10, "the fallback plate: six faces and four hole walls")
    h.close(_volume(fallback_brep), 15.75, "the fallback plate has its hole", 1e-6)
    h.bbox_equal(h.by_name(added, "Swallower")["bbox"], [1927, -3, -1, 1933, 3, 2], "the failed cutter, added as written")
    h.equal(_layer_path(context, _id_named(context, ids, "Swallower")), "Test_Inlays::manual", "on its own layer")

    h.compare_golden(context, "rhino--inlays.json", added)


@SUITE.case("positions build one copy per place, owned in order and grouped")
def patterns(context):
    ran, added, ids = _build(context, "patterns.md")
    summary = context.lm.LastSummary
    h.ok(ran, "patterns.md reported errors: %s" % summary)
    h.ok("Warnings:" not in summary, "patterns.md warned: %s" % summary)
    h.equal(len(added), 12, "five posts, three cones, the plate, two rings and the tube")
    pi = 3.14159265358979

    posts = sorted([item for item in added if item["name"] == "Posts"], key=lambda item: item["bbox"][0])
    h.equal(len(posts), 5, "five posts from one part")
    for index, item in enumerate(posts):
        x = 2000 + 2 * index
        h.bbox_equal(item["bbox"], [x - 0.25, -0.25, 0, x + 0.25, 0.25, 1], "post %d" % index)
    # Posts[2] is the third copy, so the step moved the post at x = 2004.
    layers = []
    for object_id in ids:
        obj = _object(context, object_id)
        if str(obj.Attributes.Name) == "Posts":
            box = obj.Geometry.GetBoundingBox(True)
            layers.append((round(box.Center.X, 4), _layer_path(context, object_id)))
    h.equal(sorted(layers), [(2000.0, "Test_Patterns"), (2002.0, "Test_Patterns"), (2004.0, "Test_Patterns::Picked"),
                             (2006.0, "Test_Patterns"), (2008.0, "Test_Patterns")], "Posts[2] is the third post")
    h.equal(_group_size(context, "posts"), 5, "all five posts in one Rhino group")

    cones = sorted([item for item in added if item["name"] == "Cones"], key=lambda item: item["bbox"][0])
    h.equal(len(cones), 3, "three revolved cones")
    for index, item in enumerate(cones):
        x = 2000 + 2 * index
        h.bbox_equal(item["bbox"], [x - 0.5, 4.5, 0, x + 0.5, 5.5, 1], "cone %d" % index, 1e-6)
    for object_id in ids:
        if str(_object(context, object_id).Attributes.Name) == "Cones":
            h.close(_volume(_brep(context, object_id)), pi * 0.25 / 3, "a cone's volume", 1e-6)

    # Five holes of radius .2 through a 10 by 2 by .5 plate from one cutter part.
    plate = h.by_name(added, "Perforated Plate")
    h.equal(plate["faces"], 11, "the plate: six faces and five hole walls")
    h.close(_volume(_brep(context, _id_named(context, ids, "Perforated Plate"))), 10 - 5 * pi * 0.04 * 0.5,
            "the plate loses five holes", 1e-6)

    rings = [item for item in added if item["name"] == "Rings"]
    h.equal(len(rings), 2, "two ring curves")
    h.ok(all(item["closed"] for item in rings), "the rings are closed curves")
    h.bbox_equal(h.by_name(added, "Ring Tube")["bbox"], [1999.45, 19.45, -0.05, 2000.55, 20.55, 0.05],
                 "the tube follows the first ring", 1e-4)

    h.compare_golden(context, "rhino--patterns.json", added)


MM = 1 / 25.4


@SUITE.case("the knob and spring example builds in millimeters on its declared layers")
def knob_and_spring_example(context):
    tolerance = context.doc.ModelAbsoluteTolerance
    before = context.object_ids()
    ran = context.lm.RunText(h.read_text(context.example("knob-and-spring.md")))
    added = context.added_since(before)
    ids = context.added_ids_since(before)
    summary = context.lm.LastSummary
    h.ok(ran, "knob-and-spring.md reported errors: %s" % summary)
    h.ok("Warnings:" not in summary, "knob-and-spring.md warned: %s" % summary)
    h.equal(context.doc.ModelAbsoluteTolerance, tolerance, "the document's tolerance is left as it was")
    h.equal(sorted([item["name"] for item in added]), ["Base Plate", "Knob", "Spring"], "the spring's path is deleted")
    pi = 3.14159265358979

    # 60 by 40 by 5 mm at x = 300 mm, corners rounded at 6, top edges chamfered 1, four holes of 2.5.
    plate = h.by_name(added, "Base Plate")
    h.bbox_equal(plate["bbox"], [270 * MM, -20 * MM, 0, 330 * MM, 20 * MM, 5 * MM], "plate box", 1e-4)
    h.equal(plate["faces"], 22, "plate: eight sides, two caps, eight chamfers, four holes")
    area = 60 * 40 - (4 - pi) * 36
    chamfer = 0.5 * (2 * (60 - 12) + 2 * (40 - 12)) + 0.5 * 2 * pi * (6 - 1.0 / 3)
    holes = 4 * pi * 2.5 * 2.5 * 5
    h.close(_volume(_brep(context, _id_named(context, ids, "Base Plate"))), (area * 5 - chamfer - holes) * MM ** 3,
            "plate volume", (area * 5) * MM ** 3 * 1e-3)

    # A cylinder of radius 12 and height 10 under a half ball of radius 12, standing on the plate.
    knob = h.by_name(added, "Knob")
    h.bbox_equal(knob["bbox"], [288 * MM, -12 * MM, 5 * MM, 312 * MM, 12 * MM, 27 * MM], "knob box", 1e-4)
    knob_brep = _brep(context, _id_named(context, ids, "Knob"))
    h.equal(_surface_kinds(knob_brep), {"plane": 1, "cylinder": 1, "sphere": 1}, "knob faces")
    h.close(_volume(knob_brep), 2592 * pi * MM ** 3, "knob volume", 1e-6)

    # Six turns of radius 8 and pitch 4 from z = 5, piped at radius 1.
    spring = h.by_name(added, "Spring")
    h.ok(spring["solid"], "the spring is a closed solid")
    h.equal(spring["faces"], 3, "the spring: the pipe and two flat ends")
    length = 6 * ((16 * pi) ** 2 + 16) ** 0.5
    h.close(_volume(_brep(context, _id_named(context, ids, "Spring"))), pi * length * MM ** 3, "spring volume",
            pi * length * MM ** 3 * 0.01)
    h.close(spring["bbox"][0], 331 * MM, "spring reaches 9 mm left of its axis", 1e-3)
    h.close(spring["bbox"][3], 349 * MM, "spring reaches 9 mm right of its axis", 1e-3)

    h.equal(_layer_path(context, _id_named(context, ids, "Knob")), "Workshop::Knobs", "knob layer")
    h.equal(_layer_rgb(context, "Workshop"), (128, 128, 128), "Workshop color")
    h.equal(_layer_rgb(context, "Workshop::Plates"), (70, 130, 180), "Plates color")
    h.equal(_layer_rgb(context, "Workshop::Knobs"), (255, 140, 0), "Knobs color")
    h.equal(_layer_rgb(context, "Workshop::Springs"), (192, 192, 192), "Springs color")


@SUITE.case("the bracket example draws a rounded end, fillets edge by edge, and inlays a label")
def bracket_example(context):
    before = context.object_ids()
    ran = context.lm.RunText(h.read_text(context.example("bracket.md")))
    added = context.added_since(before)
    ids = context.added_ids_since(before)
    summary = context.lm.LastSummary
    h.ok(ran, "bracket.md reported errors: %s" % summary)
    h.ok("Warnings:" not in summary, "bracket.md warned: %s" % summary)
    h.equal(sorted([item["name"] for item in added]), ["Bracket", "Label Strip"], "the hole cutters are consumed")
    pi = 3.14159265358979

    # A 6 by 2 body with a half circle of radius 1 on its end, .5 deep, at x = -20.
    bracket = h.by_name(added, "Bracket")
    h.bbox_equal(bracket["bbox"], [-20, 0, 0, -13, 2, 0.5], "bracket box", 1e-6)
    h.equal(bracket["faces"], 16, "bracket: four sides, two caps, three fillets, two holes, a pocket of five")
    # Fillets of .1 on the two long top edges and the arc, the flat end sharp. A fillet takes
    # (1 - pi/4) * r * r per unit of length; round the arc its strip runs at about 1 - .0223.
    strip = (1 - pi / 4) * 0.01
    fillets = strip * 12 + strip * pi * (1 - 0.1 * (10 - 3 * pi) / (12 - 3 * pi))
    expected = (12 + pi / 2) * 0.5 - 2 * pi * 0.04 * 0.5 - 2 * 0.5 * 0.05 - fillets
    brep = _brep(context, _id_named(context, ids, "Bracket"))
    h.close(_volume(brep), expected, "bracket volume", expected * 1e-3)
    h.ok(_inside(brep, -19.98, 1, 0.49), "the flat end stays sharp")
    h.ok(not _inside(brep, -17, 0.01, 0.49), "the long top edge is round")
    h.ok(not _inside(brep, -19, 1, 0.25), "a hole goes through")
    h.ok(not _inside(brep, -15, 1, 0.48), "the label pocket is cut")

    label = h.by_name(added, "Label Strip")
    h.bbox_equal(label["bbox"], [-16, 0.75, 0.45, -14, 1.25, 0.5], "the label strip as written", 1e-6)
    h.equal(label["faces"], 6, "the label strip is uncut")
    h.equal(_layer_path(context, _id_named(context, ids, "Label Strip")), "Shop::Labels", "label layer")
