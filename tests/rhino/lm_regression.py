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


# ---- Threads -------------------------------------------------------------------

MM3_PER_IN3 = 16387.064


def _thread_volume(major, pitch, length, inside, clearance):
    """
    The volume of a thread worked out by hand: the core cylinder at the root radius, and
    the ISO ridge outside it (a trapezoid 0.75 P wide at the root and P / 8 at the crest,
    5/8 H deep), which a screw motion sweeps through area x 2 pi x its centroid's radius
    in each pitch. For the M8 cutter of the 3d-printing skill this gives 538.08 mm3, and
    its tested Python script measured 538.09.
    """
    pi = 3.14159265358979
    crest = major / 2.0 + (clearance / 2.0 if inside else -clearance / 2.0)
    depth = 0.625 * 0.8660254037844386 * pitch
    root = crest - depth
    wide, narrow = 0.75 * pitch, 0.125 * pitch
    area = (wide + narrow) / 2.0 * depth
    centroid = root + depth * (wide + 2 * narrow) / (3 * (wide + narrow))
    return pi * root * root * length + area * 2 * pi * centroid * length / pitch


@SUITE.case("a thread line builds an ISO or inch thread as a shank or as the cutter of a threaded hole")
def threads(context):
    ran, added, ids = _build(context, "threads.md")
    summary = context.lm.LastSummary
    h.ok(ran, "threads.md reported errors: %s" % summary)
    h.ok("Warnings:" not in summary, "threads.md warned: %s" % summary)
    h.equal(sorted(item["name"] for item in added), ["Block M3", "Block M8", "Shank 1/4-20", "Shank 2-56", "Shank M3"],
            "one object per shank and per block; the cutters are consumed")
    mm = 1 / 25.4

    # name: (expected volume in cubic inches, the thread's crest diameter, its length, the bottom)
    expected = {
        "Shank M3": (_thread_volume(3.0, 0.5, 10.0, False, 0) / MM3_PER_IN3, 3 * mm, 10 * mm, 0),
        "Shank 2-56": (_thread_volume(0.086, 1 / 56.0, 0.5, False, 0), 0.086, 0.5, 0),
        "Shank 1/4-20": (_thread_volume(0.25, 0.05, 0.75, False, 0), 0.25, 0.75, 0),
    }
    measured_volumes = dict((name, _volume(_brep(context, _id_named(context, ids, name)))) for name in expected)
    ratios = ", ".join("%s %.5f" % (name, measured_volumes[name] / expected[name][0]) for name in sorted(expected))
    m8_taken = 20 * 20 * 10 - _volume(_brep(context, _id_named(context, ids, "Block M8"))) * MM3_PER_IN3
    m3_taken = 10 * 10 * 6 - _volume(_brep(context, _id_named(context, ids, "Block M3"))) * MM3_PER_IN3
    ratios += ", M8 hole %.5f, M3 hole %.5f" % (m8_taken / (538.09 * 10 / 12), m3_taken / _thread_volume(3.0, 0.5, 6.0, True, 0.6))
    for name in sorted(expected.keys()):
        volume, crest, length, bottom = expected[name]
        item = h.by_name(added, name)
        brep = _brep(context, _id_named(context, ids, name))
        h.ok(item["solid"] and brep.IsValid and brep.IsSolid, "%s is one valid closed solid" % name)
        h.close(measured_volumes[name], volume, "%s volume (measured over worked: %s)" % (name, ratios), volume * 3e-3)
        box = brep.GetBoundingBox(True)
        h.close(box.Max.Z - box.Min.Z, length, "%s is cut square to its depth" % name, 1e-4)
        h.close(box.Min.Z, bottom, "%s starts at its position" % name, 1e-4)
        h.close(box.Max.X - box.Min.X, crest, "%s is as wide as its crest" % name, crest * 5e-3)

    # The M8 hole: the block less the cutter, 0.3 mm over size across, for the 10 mm of it
    # inside the block. The skill's script measured that cutter at 538.09 mm3 over 12 mm.
    block = _brep(context, _id_named(context, ids, "Block M8"))
    h.ok(block.IsValid and block.IsSolid, "the block with the M8 hole is one valid closed solid")
    measured = (20 * 20 * 10 - 538.09 * 10 / 12) / MM3_PER_IN3
    h.close(_volume(block), measured, "the M8 hole takes what the skill's script measured", measured * 1e-3)
    h.close(_thread_volume(8.0, 1.25, 12.0, True, 0.3), 538.09, "the worked volume of the M8 cutter is the measured one", 0.05)
    h.ok(not _inside(block, 2110, 0, 5 * mm), "the M8 hole is open on its axis")
    h.ok(_inside(block, 2110 + 4.3 * mm, 0, 5 * mm), "the block is solid just outside the cutter's crest")

    # A through cutter: the M3 hole, 0.6 mm over size across, runs the whole 6 mm of the block.
    small = _brep(context, _id_named(context, ids, "Block M3"))
    h.ok(small.IsValid and small.IsSolid, "the block with the M3 hole is one valid closed solid")
    left = (10 * 10 * 6 - _thread_volume(3.0, 0.5, 6.0, True, 0.6)) / MM3_PER_IN3
    h.close(_volume(small), left, "the M3 hole takes the cutter's volume", left * 1e-3)

    # A size the list does not know is an error that says how to write it, and nothing is built.
    before = context.object_ids()
    h.ok(not context.lm.RunText("# Element: Boolean\n\n## Odd\n\n- thread: M7\n- depth: .5\n- position: 2130, 0\n"),
         "a thread of an unknown size reports an error")
    h.contains(context.lm.LastSummary, "write its pitch after an x, as M7x1", "the error says what to write")
    h.equal(len(context.added_ids_since(before)), 0, "nothing is built")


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


# ---- Import: a file placed as a block ---------------------------------------
#
# A model a case links is written by the case, with Rhino's own file writer, under
# tests/artifacts/imports. Such a file holds no detail of the machine, and git ignores
# the folder. The lists are written there too and run from their file, so a relative
# path starts at that folder. The meshes and the STEP file are tracked fixtures.

MM = 1.0 / 25.4


def _imports_dir(context):
    import os
    folder = os.path.join(context.artifacts_dir, "imports")
    if not os.path.isdir(folder):
        os.makedirs(folder)
    return folder


def _import_file(context, name):
    import os
    return os.path.join(_imports_dir(context), name)


def _slashes(path):
    return path.replace("\\", "/")


def _write_model(path, boxes, units=None):
    """
    Writes a Rhino model with one box for each entry of boxes:
    (x0, x1, y0, y1, z0, z1, layer name, layer is shown).
    """
    file3dm = Rhino.FileIO.File3dm()
    file3dm.Settings.ModelUnitSystem = units if units is not None else Rhino.UnitSystem.Millimeters
    layers = {}
    for box in boxes:
        name = box[6]
        if name not in layers:
            file3dm.AllLayers.AddLayer(name, System.Drawing.Color.Black)
            layers[name] = file3dm.AllLayers.Count - 1
            if not box[7]:
                file3dm.AllLayers.FindIndex(layers[name]).IsVisible = False
        attributes = Rhino.DocObjects.ObjectAttributes()
        attributes.LayerIndex = layers[name]
        attributes.Name = "box on %s" % name
        brep = Rhino.Geometry.Box(Rhino.Geometry.Plane.WorldXY, Rhino.Geometry.Interval(box[0], box[1]),
                                  Rhino.Geometry.Interval(box[2], box[3]), Rhino.Geometry.Interval(box[4], box[5])).ToBrep()
        file3dm.Objects.AddBrep(brep, attributes)
    h.ok(file3dm.Write(path, 8), "the test model could not be written: %s" % path)
    return path


def _copy_file(source, target):
    import shutil
    shutil.copyfile(source, target)
    return target


def _runner_call(context, name, arguments):
    """Calls a static method of the plugin's ListRunner, which gives the whole report."""
    runner = context.lm.GetType().Assembly.GetType("ListModeling.Core.Runtime.ListRunner")
    h.not_none(runner, "the plugin has no ListRunner")
    for method in runner.GetMethods():
        if method.Name == name and method.IsStatic and len(method.GetParameters()) == len(arguments):
            return method.Invoke(None, System.Array[System.Object](arguments))
    raise h.Failure("ListRunner has no static %s that takes %d arguments" % (name, len(arguments)))


def _report_of(context, report, before):
    return {
        "errors": [str(line) for line in report.Errors],
        "warnings": [str(line) for line in report.Warnings],
        "messages": [str(line) for line in report.Messages],
        "added": context.added_since(before),
        "ids": context.added_ids_since(before),
        "modified": int(report.ObjectsModified),
    }


def _run_import_list(context, name, text):
    """Writes a list into the imports folder and runs it from that file."""
    path = _import_file(context, name)
    h.write_text(path, text)
    before = context.object_ids()
    report = _runner_call(context, "RunFile", [context.doc, path])
    return _report_of(context, report, before)


def _blocks(context):
    """The block definitions of the model that are not deleted, by name."""
    found = {}
    for definition in context.doc.InstanceDefinitions.GetList(True):
        found[str(definition.Name)] = definition
    return found


def _instance_xform(context, object_id):
    return context.doc.Objects.FindId(object_id).Geometry.Xform


def _apply(xform, x, y, z, w=1.0):
    """A point (w = 1) or a direction (w = 0) through a transform."""
    return (xform.M00 * x + xform.M01 * y + xform.M02 * z + xform.M03 * w,
            xform.M10 * x + xform.M11 * y + xform.M12 * z + xform.M13 * w,
            xform.M20 * x + xform.M21 * y + xform.M22 * z + xform.M23 * w)


def _tuple_close(actual, expected, message, tolerance=1e-6):
    """Compares two plain sequences of numbers, value by value."""
    h.equal(len(actual), len(expected), message + ": how many values")
    for index in range(len(expected)):
        if abs(float(actual[index]) - float(expected[index])) > tolerance:
            raise h.Failure("%s: expected %s, got %s (tolerance %s)" % (message, list(expected), list(actual), tolerance))


def _box_around(cx, cy, cz, sx, sy, sz):
    return [cx - sx / 2.0, cy - sy / 2.0, cz - sz / 2.0, cx + sx / 2.0, cy + sy / 2.0, cz + sz / 2.0]


@SUITE.case("Import links a Rhino model as a block and places its center, converting its units")
def import_links_a_model(context):
    h.equal(str(context.doc.ModelUnitSystem), "Inches", "the import cases assume an inch document")
    # A box of 10 by 20 by 30 mm, away from the origin of its file: center 10, 15, 20.
    _write_model(_import_file(context, "box-mm.3dm"), [(5, 15, 5, 25, 5, 35, "Parts", True)])

    result = _run_import_list(context, "linked.md", (
        "# Document\n\n- units: mm\n\n# Element: Boolean\n\n## Linked Box\n\n"
        "- Import: box-mm.3dm\n- LayerName: Test_Imports::Linked\n- position: 2540, 0\n- z-position: 254\n"))
    h.equal(result["errors"], [], "the list should run without an error")
    h.equal(result["warnings"], [], "and without a warning")

    h.equal(len(result["added"]), 1, "one instance is added, and nothing loose")
    item = result["added"][0]
    h.equal(item["type"], "InstanceReference", "what is added is a block instance")
    h.equal(item["name"], "Linked Box", "the instance is named after its header")
    h.equal(_layer_path(context, result["ids"][0]), "Test_Imports::Linked", "the instance is on the part's layer")
    # 2540 mm is 100 in, 254 mm is 10 in; the box measures 10, 20 and 30 mm.
    h.bbox_equal(item["bbox"], _box_around(100, 0, 10, 10 * MM, 20 * MM, 30 * MM), "the linked box", 1e-4)

    definition = h.not_none(_blocks(context).get("box-mm.3dm"), "a block named after the file")
    h.equal(str(definition.UpdateType), "Linked", "a Rhino model is linked")
    h.ok(str(definition.Description).startswith("List Modeling import: "), "the description marks the block: %s" % definition.Description)
    h.ok(str(definition.Description).lower().endswith("box-mm.3dm"), "and names the file: %s" % definition.Description)
    h.contains(result["messages"], "Imported box-mm.3dm: 0.3937 x 0.7874 x 1.1811, center at 100, 0, 10.", "the report says what was placed")


@SUITE.case("an import is centered on what its file shows: an object on a hidden layer does not move it")
def import_center_ignores_hidden_layers(context):
    _write_model(_import_file(context, "box-hidden-layer.3dm"), [
        (5, 15, 5, 25, 5, 35, "Parts", True),
        (1000, 1010, 0, 10, 0, 10, "Spare", False),
    ])
    result = _run_import_list(context, "hidden-layer.md", (
        "# Document\n\n- units: mm\n\n# Element: Boolean\n\n## Shown Box\n\n"
        "- Import: box-hidden-layer.3dm\n- position: 2540, 2540\n- z-position: 254\n"))
    h.equal(result["errors"], [], "the list should run without an error")
    h.equal(len(result["ids"]), 1, "one instance")

    # The center of the box on the shown layer, in the model's units, lands on the place.
    xform = _instance_xform(context, result["ids"][0])
    _tuple_close(_apply(xform, 10 * MM, 15 * MM, 20 * MM), (100, 100, 10), "the shown box is centered on the place", 1e-6)
    h.contains(result["messages"], "Imported box-hidden-layer.3dm: 0.3937 x 0.7874 x 1.1811, center at 100, 100, 10.",
               "the size in the report is that of the shown box")


@SUITE.case("Import reads a mesh file in the list's units, as an embedded block centered on its place")
def import_reads_meshes(context):
    import os
    images = os.path.join(context.tests_dir, "listModeling", "images")
    _copy_file(os.path.join(images, "plate.stl"), _import_file(context, "mm-plate.stl"))
    _copy_file(os.path.join(images, "plate.obj"), _import_file(context, "mm-plate.obj"))

    result = _run_import_list(context, "meshes-mm.md", (
        "# Document\n\n- units: mm\n\n# Element: Boolean\n\n"
        "## Stl Plate\n\n- Import: mm-plate.stl\n- LayerName: Test_Imports::Meshes\n- position: 5080, 0\n- z-position: 2.5\n\n"
        "## Obj Plate\n\n- Import: mm-plate.obj\n- LayerName: Test_Imports::Meshes\n- position: 5080, 254\n- z-position: 2.5\n"))
    h.equal(result["errors"], [], "the list should run without an error")
    h.equal(len(result["added"]), 2, "two instances")

    # Each plate is 120 by 80 by 5 mm; 5080 mm is 200 in.
    stl = h.by_name(result["added"], "Stl Plate")
    obj = h.by_name(result["added"], "Obj Plate")
    h.equal(stl["type"], "InstanceReference", "the STL is placed as a block instance")
    h.bbox_equal(stl["bbox"], _box_around(200, 0, 2.5 * MM, 120 * MM, 80 * MM, 5 * MM), "the STL plate", 1e-4)
    h.bbox_equal(obj["bbox"], _box_around(200, 10, 2.5 * MM, 120 * MM, 80 * MM, 5 * MM), "the OBJ plate", 1e-4)

    blocks = _blocks(context)
    for name in ("mm-plate.stl", "mm-plate.obj"):
        definition = h.not_none(blocks.get(name), "a block named %s" % name)
        h.equal(str(definition.UpdateType), "Static", "%s is an embedded block" % name)
        h.ok(str(definition.Description).endswith(" (mm)"), "the description says the unit the mesh was read in: %s" % definition.Description)
        members = definition.GetObjects()
        h.equal(len(members), 1, "%s holds one mesh" % name)
        h.equal(str(members[0].ObjectType), "Mesh", "%s holds a mesh" % name)
        h.ok(members[0].Geometry.IsClosed, "the mesh of %s is one closed skin" % name)


@SUITE.case("a mesh file in a list without units is read in the model's units, as a block of its own")
def import_mesh_without_units(context):
    import os
    images = os.path.join(context.tests_dir, "listModeling", "images")
    _copy_file(os.path.join(images, "plate.stl"), _import_file(context, "unit-plate.stl"))

    in_mm = _run_import_list(context, "unit-mm.md", (
        "# Document\n\n- units: mm\n\n# Element: Boolean\n\n## Plate In Millimeters\n\n- Import: unit-plate.stl\n- position: 7620, 0\n"))
    h.equal(in_mm["errors"], [], "the list in millimeters should run")
    in_model = _run_import_list(context, "unit-model.md", (
        "# Element: Boolean\n\n## Plate In Model Units\n\n- Import: unit-plate.stl\n- position: 600, 0\n"))
    h.equal(in_model["errors"], [], "the list without units should run")

    h.bbox_equal(in_mm["added"][0]["bbox"], _box_around(300, 0, 0, 120 * MM, 80 * MM, 5 * MM), "read in millimeters", 1e-4)
    h.bbox_equal(in_model["added"][0]["bbox"], _box_around(600, 0, 0, 120, 80, 5), "read in inches", 1e-4)

    # One file, two units: two blocks. The second takes the next free name, and says so.
    blocks = _blocks(context)
    h.ok(str(blocks["unit-plate.stl"].Description).endswith(" (mm)"), "the first block is the one in millimeters")
    second = h.not_none(blocks.get("unit-plate.stl (2)"), "a second block for the other unit")
    h.ok(str(second.Description).endswith(" (in)"), "the second block is the one in inches: %s" % second.Description)
    h.contains(in_model["messages"],
               'Import: a block named "unit-plate.stl" is in the model already, so this one is named "unit-plate.stl (2)".',
               "the report says why the name has a number")


@SUITE.case("Import reads a STEP file at its true size, as an embedded block")
def import_reads_step(context):
    step = _slashes(context.fixture("imports/box.step"))
    result = _run_import_list(context, "step.md", (
        "# Document\n\n- units: mm\n\n# Element: Boolean\n\n## Step Box\n\n"
        "- Import: \"%s\"\n- LayerName: Test_Imports::Step\n- position: 10160, 0\n- z-position: 5\n" % step))
    h.equal(result["errors"], [], "the list should run without an error")
    h.equal(len(result["added"]), 1, "one instance is added, and the objects the reader added are gone again")

    # The file holds a box of 30 by 20 by 10 mm; 10160 mm is 400 in.
    h.bbox_equal(result["added"][0]["bbox"], _box_around(400, 0, 5 * MM, 30 * MM, 20 * MM, 10 * MM), "the STEP box", 1e-4)
    definition = h.not_none(_blocks(context).get("box.step"), "a block named box.step")
    h.equal(str(definition.UpdateType), "Static", "a STEP file is an embedded block")
    h.equal([str(member.ObjectType) for member in definition.GetObjects()], ["Brep"], "the block holds the solid of the file")


@SUITE.case("positions place one block several times, and the header owns the instances in order")
def import_positions_and_ownership(context):
    _write_model(_import_file(context, "peg.3dm"), [(0, 1, 0, 1, 0, 4, "Parts", True)], Rhino.UnitSystem.Inches)
    result = _run_import_list(context, "pegs.md", (
        "# Element: Boolean\n\n## Pegs\n\n### group:pegs\n\n- Import: peg.3dm\n- LayerName: Test_Imports::Pegs\n"
        "- positions:\n  - 700, 0\n  - 710, 0\n  - 720, 0\n- z-position: 2\n\n"
        "## Pick Second Peg\n\n- select: Pegs[1]\n- actions: changeLayer\n- value: Test_Imports::Picked Peg\n"))
    h.equal(result["errors"], [], "the list should run without an error")
    h.equal(len(result["added"]), 3, "one instance for each place")
    h.equal(len(_blocks(context)["peg.3dm"].GetObjects()), 1, "all of one block")
    h.contains(result["messages"], "Imported peg.3dm: 1 x 1 x 4, at 3 places.", "the report counts the places")

    centers = sorted([_center(item)[0] for item in result["added"]])
    _tuple_close(centers, [700, 710, 720], "the pegs stand at their places", 1e-6)
    for item in result["added"]:
        h.equal(item["name"], "Pegs", "every instance is named after the header")
        h.equal(item["groups"], 1, "and joins the header's group")

    # Pegs[1] is the second instance: the sequence moved that one and no other.
    picked = _objects_on(context, "Test_Imports::Picked Peg")
    h.equal(len(picked), 1, "the sequence picked one peg")
    h.close(h.fingerprint(context.doc, picked[0])["bbox"][0], 709.5, "and it is the second one", 1e-6)


def _axis_images(context, object_id):
    xform = _instance_xform(context, object_id)
    return [tuple(round(v, 6) + 0.0 for v in _apply(xform, *axis)) for axis in ((1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 1, 0))]


@SUITE.case("orientation turns an import without mirroring it, and rotation spins it about the depth axis")
def import_orientation_and_rotation(context):
    # A box of 1 by 2 by 3 in, so every axis can be told from the others.
    _write_model(_import_file(context, "brick.3dm"), [(0, 1, 0, 2, 0, 3, "Parts", True)], Rhino.UnitSystem.Inches)

    # Where the file's own X, Y and Z end up, and the size of the box that gives.
    expected = [
        ("top", 0, [(1, 0, 0), (0, 1, 0), (0, 0, 1)], (1, 2, 3)),
        ("bottom", 0, [(1, 0, 0), (0, -1, 0), (0, 0, -1)], (1, 2, 3)),
        ("front", 0, [(1, 0, 0), (0, 0, -1), (0, 1, 0)], (1, 3, 2)),
        ("back", 0, [(1, 0, 0), (0, 0, 1), (0, -1, 0)], (1, 3, 2)),
        ("right", 0, [(0, 1, 0), (0, 0, 1), (1, 0, 0)], (3, 1, 2)),
        ("left", 0, [(0, 1, 0), (0, 0, -1), (-1, 0, 0)], (3, 1, 2)),
        ("side", 0, [(0, 1, 0), (0, 0, -1), (-1, 0, 0)], (3, 1, 2)),
        # Counter to the clock as seen from the tip of the depth axis.
        ("top", 90, [(0, 1, 0), (-1, 0, 0), (0, 0, 1)], (2, 1, 3)),
        ("top", -90, [(0, -1, 0), (1, 0, 0), (0, 0, 1)], (2, 1, 3)),
        ("top", 180, [(-1, 0, 0), (0, -1, 0), (0, 0, 1)], (1, 2, 3)),
        ("front", 90, [(0, 0, -1), (-1, 0, 0), (0, 1, 0)], (2, 3, 1)),
        ("right", 90, [(0, 0, 1), (0, -1, 0), (1, 0, 0)], (3, 2, 1)),
    ]
    lines = ["# Element: Boolean", ""]
    for index, (orientation, rotation, _, _) in enumerate(expected):
        lines += ["## Brick %d" % index, "", "- Import: brick.3dm", "- orientation: %s" % orientation,
                  "- position: %d, 40" % (800 + 10 * index), "- offset: 5"]
        if rotation != 0:
            lines.append("- rotation: %d" % rotation)
        lines.append("")
    result = _run_import_list(context, "bricks.md", "\n".join(lines))
    h.equal(result["errors"], [], "the list should run without an error")
    h.equal(len(result["added"]), len(expected), "one instance for each brick")

    for index, (orientation, rotation, images, size) in enumerate(expected):
        what = "%s, rotation %d" % (orientation, rotation)
        object_id = _id_named(context, result["ids"], "Brick %d" % index)
        h.equal(_axis_images(context, object_id), [tuple(float(v) for v in image) for image in images], "where the axes of the file go for %s" % what)
        item = h.by_name(result["added"], "Brick %d" % index)
        h.equal(_size(item), tuple(float(v) for v in size), "the size of the box for %s" % what)

        # The place is where a profile with the same lines would be centered.
        a, b, offset = 800 + 10 * index, 40, 5
        place = {"top": (a, b, offset), "bottom": (a, b, -offset), "front": (a, offset, b), "back": (a, -offset, b),
                 "right": (offset, a, b), "left": (-offset, a, b), "side": (-offset, a, b)}[orientation]
        _tuple_close(_center(item), place, "the center of the box for %s" % what, 1e-6)


@SUITE.case("a file imported by two headers is one block, and running the list again makes no second one")
def import_reuses_blocks(context):
    import os
    images = os.path.join(context.tests_dir, "listModeling", "images")
    _copy_file(os.path.join(images, "plate.stl"), _import_file(context, "twice-plate.stl"))
    _write_model(_import_file(context, "twice-box.3dm"), [(0, 1, 0, 1, 0, 1, "Parts", True)], Rhino.UnitSystem.Inches)
    text = (
        "# Element: Boolean\n\n"
        "## First Plate\n\n- Import: twice-plate.stl\n- position: 1000, 0\n\n"
        "## Second Plate\n\n- Import: ./twice-plate.stl\n- position: 1000, 200\n\n"
        "## First Box\n\n- Import: twice-box.3dm\n- position: 1000, 400\n\n"
        "## Second Box\n\n- Import: TWICE-BOX.3dm\n- position: 1000, 410\n")

    count_before = len(_blocks(context))
    first = _run_import_list(context, "twice.md", text)
    h.equal(first["errors"], [], "the first run should have no error")
    h.equal(len(first["added"]), 4, "four instances")
    h.equal(len(_blocks(context)), count_before + 2, "two files, two blocks")

    second = _run_import_list(context, "twice.md", text)
    h.equal(second["errors"], [], "the second run should have no error")
    h.equal(len(second["added"]), 4, "four more instances")
    blocks = _blocks(context)
    h.equal(len(blocks), count_before + 2, "the second run makes no new block")
    h.ok("twice-plate.stl (2)" not in blocks and "twice-box.3dm (2)" not in blocks, "and no block under another name")
    h.equal(len(blocks["twice-plate.stl"].GetObjects()), 1, "the mesh block holds what was just read, once")
    for line in first["messages"] + second["messages"]:
        h.ok("is in the model already" not in line, "no name was taken: %s" % line)


@SUITE.case("a block of the same name that Import did not make is left alone")
def import_leaves_other_blocks_alone(context):
    import os
    images = os.path.join(context.tests_dir, "listModeling", "images")
    _copy_file(os.path.join(images, "plate.obj"), _import_file(context, "hand-plate.obj"))

    # A block somebody made by hand, under the name the import would take.
    geometry = System.Collections.Generic.List[Rhino.Geometry.GeometryBase]()
    geometry.Add(Rhino.Geometry.Sphere(Rhino.Geometry.Point3d(0, 0, 0), 1).ToBrep())
    attributes = System.Collections.Generic.List[Rhino.DocObjects.ObjectAttributes]()
    attributes.Add(Rhino.DocObjects.ObjectAttributes())
    index = context.doc.InstanceDefinitions.Add("hand-plate.obj", "made by hand", Rhino.Geometry.Point3d.Origin, geometry, attributes)
    h.ok(index >= 0, "the hand made block could not be added")

    result = _run_import_list(context, "hand.md", "# Element: Boolean\n\n## Plate\n\n- Import: hand-plate.obj\n- position: 1200, 0\n")
    h.equal(result["errors"], [], "the list should run without an error")
    blocks = _blocks(context)
    by_hand = blocks["hand-plate.obj"]
    h.equal(str(by_hand.Description), "made by hand", "the hand made block keeps its description")
    h.equal([str(member.ObjectType) for member in by_hand.GetObjects()], ["Brep"], "and what it held")
    made = h.not_none(blocks.get("hand-plate.obj (2)"), "the import takes the next free name")
    h.equal([str(member.ObjectType) for member in made.GetObjects()], ["Mesh"], "and holds the mesh")
    h.contains(result["messages"],
               'Import: a block named "hand-plate.obj" is in the model already, so this one is named "hand-plate.obj (2)".',
               "the report says so")
    h.bbox_equal(result["added"][0]["bbox"], _box_around(1200, 0, 0, 120, 80, 5), "the instance shows the mesh", 1e-4)


@SUITE.case("a file that cannot be imported is an error line of the report, never a window")
def import_errors_come_back_as_lines(context):
    import os
    newer = _slashes(os.path.join(context.root, "tools", "listModeling", "test", "fixtures", "shapes.3dm"))
    h.write_text(_import_file(context, "text.3dm"), "this is not a model\n")
    h.write_text(_import_file(context, "text.step"), "this is not a STEP file\n")
    h.write_text(_import_file(context, "text.stl"), "this is not a mesh\n")
    h.write_text(_import_file(context, "open.obj"), "v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 9\n")
    os.path.isdir(_import_file(context, "folder.3dm")) or os.makedirs(_import_file(context, "folder.3dm"))

    count_before = len(_blocks(context))
    result = _run_import_list(context, "errors.md", (
        "# Element: Boolean\n\n"
        "## Newer Model\n\n- Import: \"%s\"\n- position: 1400, 0\n\n"
        "## Text As Model\n\n- Import: text.3dm\n\n"
        "## Missing\n\n- Import: parts/not-here.stl\n\n"
        "## Folder\n\n- Import: folder.3dm\n\n"
        "## Text As Step\n\n- Import: text.step\n\n"
        "## Text As Mesh\n\n- Import: text.stl\n\n"
        "## Broken Mesh\n\n- Import: open.obj\n\n"
        "## Good Solid\n\n- height: 1\n- width: 1\n- depth: 1\n- position: 1400, 50\n" % newer))

    folder = _imports_dir(context)
    errors = result["errors"]
    h.equal(len(errors), 7, "one error for each file that cannot be imported: %s" % errors)
    h.contains(errors[0], "Part 'Newer Model' (line 3): Import: \"shapes.3dm\" was saved by Rhino 9. This is Rhino 8, which cannot read it.", "a model of a newer Rhino")
    h.contains(errors[1], "Part 'Text As Model' (line 8): Import: \"text.3dm\" is not a Rhino model that can be read.", "text under the ending of a model")
    h.contains(errors[2], "Part 'Missing' (line 12): Import: \"%s\" was not found." % os.path.join(folder, "parts", "not-here.stl"), "a file that is not there")
    h.contains(errors[3], "Part 'Folder' (line 16): Import: \"%s\" is a folder, not a file." % os.path.join(folder, "folder.3dm"), "a folder")
    h.contains(errors[4], "Part 'Text As Step' (line 20): Import: \"text.step\" is not a STEP file that can be read.", "text under the ending of a STEP file")
    h.contains(errors[5], "Part 'Text As Mesh' (line 24): Import: \"text.stl\" could not be read: it holds no \"vertex\" line.", "text under the ending of a mesh")
    h.contains(errors[6], "Part 'Broken Mesh' (line 28): Import: \"open.obj\" could not be read: line 4 names a vertex that is not there: 9.", "a mesh with a face that names no vertex")

    # The rest of the list still runs, and nothing is left half made.
    h.equal([item["name"] for item in result["added"]], ["Good Solid"], "only the solid is added")
    h.equal(len(_blocks(context)), count_before, "no block is left behind by a file that failed")


@SUITE.case("an import under subtract warns and is placed as it is")
def import_cannot_cut(context):
    _write_model(_import_file(context, "cutter.3dm"), [(0, 1, 0, 1, 0, 1, "Parts", True)], Rhino.UnitSystem.Inches)
    result = _run_import_list(context, "cutter.md", (
        "# Element: BooleanDifference\n\n"
        "## Plate\n\n- height: 4\n- width: 4\n- depth: 1\n- position: 1500, 0\n\n"
        "## Cutter\n\n- Import: cutter.3dm\n- position: 1500, 0\n- z-position: 0.5\n- actions: subtract\n"))
    h.equal(result["errors"], [], "the list should run without an error")
    h.equal(len(result["warnings"]), 1, "one warning: %s" % result["warnings"])
    h.contains(result["warnings"][0], "Part 'Cutter' imports a file. An import cannot cut or merge, so subtract is ignored", "the warning says why")

    plate = h.by_name(result["added"], "Plate")
    h.equal(plate["faces"], 6, "the plate is not cut")
    cutter = h.by_name(result["added"], "Cutter")
    h.equal(cutter["type"], "InstanceReference", "the import is placed as it is")
    h.bbox_equal(cutter["bbox"], _box_around(1500, 0, 0.5, 1, 1, 1), "at its place", 1e-6)


@SUITE.case("an element that holds only imports gives no warning, whatever its type")
def import_only_elements_are_complete(context):
    _write_model(_import_file(context, "lone.3dm"), [(0, 1, 0, 1, 0, 1, "Parts", True)], Rhino.UnitSystem.Inches)
    for index, kind in enumerate(("Boolean", "BooleanDifference", "BooleanUnion", "Loft")):
        result = _run_import_list(context, "lone-%s.md" % kind.lower(), (
            "# Element: %s\n\n## Lone %s\n\n- Import: lone.3dm\n- position: %d, 0\n" % (kind, kind, 1600 + 10 * index)))
        h.equal(result["errors"], [], "%s: no error" % kind)
        h.equal(result["warnings"], [], "%s: no warning" % kind)
        h.equal(len(result["added"]), 1, "%s: the import is placed" % kind)


@SUITE.case("a relative Import path in list text starts at the folder of the saved model, and is an error without one")
def import_relative_path_in_text(context):
    import os
    images = os.path.join(context.tests_dir, "listModeling", "images")
    text = "# Element: Boolean\n\n## Text Plate\n\n- Import: text-run-plate.stl\n- position: 1700, 0\n"

    # A model that was never saved, and a list that is text: there is no folder to start from.
    unsaved = Rhino.RhinoDoc.CreateHeadless(None)
    try:
        h.equal(str(unsaved.Path or ""), "", "a new model has no path")
        report = _runner_call(context, "RunText", [unsaved, text, "text", None])
        errors = [str(line) for line in report.Errors]
        h.equal(len(errors), 1, "one error: %s" % errors)
        h.contains(errors[0], "Import: \"text-run-plate.stl\" is a relative path, and this list has no file to start from. "
                              "Write the full path, run the list from a file, or save the model first.", "the error says what to do")
        h.equal(len([item for item in unsaved.Objects]), 0, "nothing is placed")

        # The same text with a folder given by the caller is found there.
        _copy_file(os.path.join(images, "plate.stl"), _import_file(context, "text-run-plate.stl"))
        report = _runner_call(context, "RunText", [unsaved, text, "text", _imports_dir(context)])
        h.equal([str(line) for line in report.Errors], [], "with a folder the file is found")
        h.equal(len([item for item in unsaved.Objects]), 1, "and placed, as one instance")
    finally:
        unsaved.Dispose()

    # In the test model: saved (the smoke suite saves it) or not, the text has no folder of its own.
    model = str(context.doc.Path or "")
    before = context.object_ids()
    report = _runner_call(context, "RunText", [context.doc, text, "text", None])
    errors = [str(line) for line in report.Errors]
    h.equal(len(errors), 1, "one error in the test model: %s" % errors)
    if model == "":
        h.contains(errors[0], "is a relative path, and this list has no file to start from", "a model without a path")
    else:
        h.contains(errors[0], "Import: \"%s\" was not found." % os.path.join(os.path.dirname(model), "text-run-plate.stl"),
                   "a saved model: the path starts at its folder")
    h.equal(len(context.added_since(before)), 0, "nothing is placed")


# ---- Import: a model read as solids ---------------------------------------------


@SUITE.case("an Import with actions: select reads a model's closed solids, which the element then cuts")
def import_reads_solids(context):
    # A millimeter model: a 40 x 20 x 10 mm box, a box on a hidden layer, and an open surface.
    file3dm = Rhino.FileIO.File3dm()
    file3dm.Settings.ModelUnitSystem = Rhino.UnitSystem.Millimeters
    file3dm.AllLayers.AddLayer("Shell", System.Drawing.Color.Black)
    file3dm.AllLayers.AddLayer("Hidden", System.Drawing.Color.Black)
    file3dm.AllLayers.FindIndex(1).IsVisible = False
    shown = Rhino.DocObjects.ObjectAttributes()
    shown.LayerIndex = 0
    hidden = Rhino.DocObjects.ObjectAttributes()
    hidden.LayerIndex = 1

    def box(x0, x1, y0, y1, z0, z1):
        return Rhino.Geometry.Box(Rhino.Geometry.Plane.WorldXY, Rhino.Geometry.Interval(x0, x1),
                                  Rhino.Geometry.Interval(y0, y1), Rhino.Geometry.Interval(z0, z1)).ToBrep()
    file3dm.Objects.AddBrep(box(-20, 20, -10, 10, 0, 10), shown)
    file3dm.Objects.AddBrep(box(100, 110, 0, 10, 0, 10), hidden)
    sheet = Rhino.Geometry.PlaneSurface(Rhino.Geometry.Plane.WorldXY, Rhino.Geometry.Interval(0, 5), Rhino.Geometry.Interval(0, 5))
    file3dm.Objects.AddSurface(sheet, shown)
    path = _import_file(context, "shell-mm.3dm")
    h.ok(file3dm.Write(path, 8), "the test model could not be written: %s" % path)

    # 55880 mm is 2200 in.
    result = _run_import_list(context, "solids.md", (
        "# Document\n\n- units: mm\n\n# Element: BooleanDifference\n\n## Kept Shell\n\n"
        "- Import: shell-mm.3dm\n- LayerName: Test_Imports::Solids\n- position: 55880, 0\n- actions: select\n\n"
        "## Screw Hole\n\n- radius: 3\n- depth: through\n- position: 55880, 0\n- actions: subtract\n"))
    h.equal(result["errors"], [], "the list should run without an error")
    h.equal(result["warnings"], ["Part 'Kept Shell' (line 7): 1 object of \"shell-mm.3dm\" is not a closed solid and was left out."],
            "the open surface is left out with one warning; the hidden box without one")

    h.equal(len(result["added"]), 1, "one solid is added: the box, cut")
    item = result["added"][0]
    h.equal(item["type"], "Brep", "what is added is a plain solid, not a block instance")
    h.equal(item["name"], "Kept Shell", "the solid is named after its header")
    h.ok(item["solid"], "the cut box is a closed solid")
    h.equal(_layer_path(context, result["ids"][0]), "Test_Imports::Solids", "the solid is on the part's layer")
    # The center of the box lands on the place: 2200, 0, 0.
    h.bbox_equal(item["bbox"], _box_around(2200, 0, 0, 40 * MM, 20 * MM, 10 * MM), "the box, in inches", 1e-4)
    pi = 3.14159265358979
    h.close(_volume(_brep(context, result["ids"][0])), (40 * 20 * 10 - pi * 9 * 10) * MM * MM * MM, "the box less the hole", 1e-6)
    h.ok(not _inside(_brep(context, result["ids"][0]), 2200, 0, 0), "the hole is open at the center")

    h.equal(_blocks(context).get("shell-mm.3dm"), None, "no block is made for a model read as solids")
    h.contains(result["messages"], "Imported shell-mm.3dm as 1 solid: 1.5748 x 0.7874 x 0.3937, center at 2200, 0, 0.", "the report says what was read")


# ---- Import: another list, run and placed as a block ---------------------------


def _mm_box(values):
    """A box given in millimeters, in the inches of the test model."""
    return [value * MM for value in values]


@SUITE.case("the imports fixture places a mesh, a STEP file and another list, each as a block")
def import_fixture(context):
    before = context.object_ids()
    report = _runner_call(context, "RunFile", [context.doc, context.fixture("imports.md")])
    result = _report_of(context, report, before)
    h.equal(result["errors"], [], "imports.md should run without an error")
    h.equal(len(result["warnings"]), 1, "one warning, for the role on the back wall: %s" % result["warnings"])
    h.contains(result["warnings"][0], "Part 'Back Wall' imports a file. An import cannot cut or merge, so union is ignored", "the warning")

    added = result["added"]
    h.equal(sorted([item["name"] for item in added]), ["Back Wall", "Boxes", "Boxes", "Feet", "Pad", "Plate"],
            "five instances and the pad, and nothing loose from the list that was imported")
    for item in added:
        h.equal(item["type"], "Brep" if item["name"] == "Pad" else "InstanceReference", "what %s is" % item["name"])

    # The list is in millimeters; the model is in inches.
    h.bbox_equal(h.by_name(added, "Plate")["bbox"], _mm_box([-60, -40, 0, 60, 40, 5]), "the plate, centered on the origin", 1e-4)
    # feet.md builds four feet whose box runs from -54, -34, 0 to 54, 34, 6; its center goes to z = -3.
    h.bbox_equal(h.by_name(added, "Feet")["bbox"], _mm_box([-54, -34, -6, 54, 34, 0]), "the feet, under the plate", 1e-4)
    # The plate again, stood on its edge: 120 along X, 80 along Z, 5 along Y.
    h.bbox_equal(h.by_name(added, "Back Wall")["bbox"], _mm_box([-60, 35, 5, 60, 40, 85]), "the back wall", 1e-4)
    h.bbox_equal(h.by_name(added, "Pad")["bbox"], _mm_box([-10, -35, 5, 10, -25, 6]), "the pad, which a rotation does not turn", 1e-4)
    # A box of 30 by 20 by 10, turned a quarter: 20 along X and 30 along Y.
    boxes = sorted([item["bbox"] for item in added if item["name"] == "Boxes"])
    h.bbox_equal(boxes[0], _mm_box([-50, -15, 5, -30, 15, 15]), "the first box", 1e-4)
    h.bbox_equal(boxes[1], _mm_box([30, -15, 5, 50, 15, 15]), "the second box", 1e-4)

    # The sequence picked the second box by its header.
    picked = _objects_on(context, "Test_Imports::Picked")
    h.equal(len(picked), 1, "one box was moved to the picked layer")
    h.close(h.fingerprint(context.doc, picked[0])["bbox"][0], 30 * MM, "and it is the second one", 1e-4)

    blocks = _blocks(context)
    feet = h.not_none(blocks.get("feet.md"), "a block named feet.md")
    h.equal(str(feet.UpdateType), "Static", "a list is an embedded block")
    h.equal(len(feet.GetObjects()), 4, "the block holds the four feet")
    for name in ("plate.stl", "plate.obj", "box.step"):
        h.not_none(blocks.get(name), "a block named %s" % name)
    h.contains(result["messages"], "Imported feet.md: 4.252 x 2.6772 x 0.2362, center at 0, 0, -0.1181.", "the report says what was placed")


@SUITE.case("an imported list runs in its own units, and a second run brings its block up to date")
def import_list_keeps_its_units(context):
    h.write_text(_import_file(context, "inch-block.md"), (
        "# Document\n\n- units: in\n\n# Element: Boolean\n\n## Inch Block\n\n"
        "- LayerName: Test_Imports::Inner\n- width: 1\n- height: 2\n- depth: 3\n- position: 50, 50\n"))
    outer = (
        "# Document\n\n- units: mm\n\n# Element: Boolean\n\n## Placed Block\n\n"
        "- Import: inch-block.md\n- LayerName: Test_Imports::Lists\n- position: 50800, 0\n")

    count_before = len(_blocks(context))
    first = _run_import_list(context, "outer-mm.md", outer)
    h.equal(first["errors"], [], "the list should run without an error")
    h.equal(len(first["added"]), 1, "one instance, and the solid of the inner list is not left loose")
    item = first["added"][0]
    h.equal(item["type"], "InstanceReference", "a block instance")
    # 50800 mm is 2000 in. The inner list is in inches, so its block is 1 by 2 by 3 in.
    h.bbox_equal(item["bbox"], _box_around(2000, 0, 0, 1, 2, 3), "the block at its true size", 1e-6)
    h.equal(_layer_path(context, first["ids"][0]), "Test_Imports::Lists", "the instance is on the outer part's layer")
    h.ok(context.doc.Layers.FindByFullPath("Test_Imports::Inner", -1) >= 0, "the inner list made its layer")

    second = _run_import_list(context, "outer-mm.md", outer)
    h.equal(second["errors"], [], "the second run should have no error")
    blocks = _blocks(context)
    h.equal(len(blocks), count_before + 1, "one block after two runs")
    h.equal(len(blocks["inch-block.md"].GetObjects()), 1, "which holds the solid once")


@SUITE.case("a list that imports a list that imports a mesh gives blocks inside blocks")
def import_nested_lists(context):
    import os
    images = os.path.join(context.tests_dir, "listModeling", "images")
    _copy_file(os.path.join(images, "plate.stl"), _import_file(context, "deep-plate.stl"))
    # A plate of 120 by 80 by 5 from the mesh, and a post of this list's own on its middle.
    h.write_text(_import_file(context, "middle.md"), (
        "# Element: Boolean\n\n## Deep Plate\n\n- Import: deep-plate.stl\n- position: 0, 0\n- z-position: 2.5\n\n"
        "## Post\n\n- shape: circle\n- radius: 10\n- depth: 45\n- position: 0, 0\n- z-position: 5\n"))
    result = _run_import_list(context, "nested.md", (
        "# Element: Boolean\n\n## Nested\n\n- Import: middle.md\n- position: 2200, 0\n- z-position: 25\n"))
    h.equal(result["errors"], [], "the list should run without an error")
    h.equal(len(result["added"]), 1, "one instance for the whole of the inner list")

    # The mesh has no unit and neither list names one, so the numbers are inches here:
    # the plate from z = 0 to 5 and the post from 5 to 50; the center of the box is z = 25.
    h.bbox_equal(result["added"][0]["bbox"], [2140, -40, 0, 2260, 40, 50], "the plate and the post, as one block", 1e-4)
    blocks = _blocks(context)
    middle = h.not_none(blocks.get("middle.md"), "a block named middle.md")
    kinds = [str(member.ObjectType) for member in middle.GetObjects()]
    h.equal(len(kinds), 2, "the block holds two things: %s" % kinds)
    h.equal(kinds.count("InstanceReference"), 1, "one of them is an instance of the mesh block: %s" % kinds)
    h.not_none(blocks.get("deep-plate.stl"), "the mesh has a block of its own")
    h.contains(result["messages"], "Imported middle.md: 120 x 80 x 50, center at 2200, 0, 25.", "the box takes in what the inner block holds")



@SUITE.case("a list that would import itself is one error with the chain, and nothing is left half built")
def import_circles(context):
    count_before = len(_blocks(context))

    # A list that names itself. The rest of it still builds.
    result = _run_import_list(context, "self.md", (
        "# Element: Boolean\n\n## Again\n\n- Import: self.md\n- position: 2300, 0\n\n"
        "## Beside\n\n- width: 1\n- height: 1\n- depth: 1\n- position: 2300, 20\n"))
    h.equal(len(result["errors"]), 1, "one error: %s" % result["errors"])
    h.contains(result["errors"][0], "Part 'Again' (line 3): Import: \"self.md\" would import itself: self.md, self.md.", "the chain of a list that names itself")
    h.equal([item["name"] for item in result["added"]], ["Beside"], "the solid beside it is built")

    # Two lists that import each other.
    h.write_text(_import_file(context, "pair-b.md"), "# Element: Boolean\n\n## Back To A\n\n- Import: pair-a.md\n")
    result = _run_import_list(context, "pair-a.md", "# Element: Boolean\n\n## On To B\n\n- Import: pair-b.md\n- position: 2300, 40\n")
    h.equal(len(result["errors"]), 1, "one error: %s" % result["errors"])
    h.contains(result["errors"][0], "pair-b.md: Part 'Back To A' (line 3): Import: \"pair-a.md\" would import itself: pair-a.md, pair-b.md, pair-a.md.",
               "the chain of two lists, with the name of the list the error is in")
    h.equal(result["added"], [], "nothing is placed")
    h.equal(len(_blocks(context)), count_before, "and no block is left behind")


@SUITE.case("more than eight lists inside each other is an error that names the ninth")
def import_depth(context):
    for level in range(2, 9):
        h.write_text(_import_file(context, "deep-%d.md" % level),
                     "# Element: Boolean\n\n## Level %d\n\n- Import: deep-%d.md\n" % (level, level + 1))
    h.write_text(_import_file(context, "deep-9.md"), "# Element: Boolean\n\n## Bottom\n\n- width: 1\n- height: 1\n- depth: 1\n")

    result = _run_import_list(context, "deep-1.md", "# Element: Boolean\n\n## Level 1\n\n- Import: deep-2.md\n- position: 2400, 0\n")
    h.equal(len(result["errors"]), 1, "one error: %s" % result["errors"])
    h.ok(result["errors"][0].endswith("Part 'Level 8' (line 3): Import: more than 8 lists inside each other, at \"deep-9.md\"."),
         "the error names the list that is one too deep: %s" % result["errors"][0])
    h.equal(result["added"], [], "nothing is placed")

    # Eight are allowed: the same chain, started one list further down.
    result = _run_import_list(context, "deep-2.md", h.read_text(_import_file(context, "deep-2.md")).replace(
        "- Import: deep-3.md\n", "- Import: deep-3.md\n- position: 2400, 20\n"))
    h.equal(result["errors"], [], "eight lists inside each other run")
    h.equal(len(result["added"]), 1, "and the outermost places one instance")
    h.bbox_equal(result["added"][0]["bbox"], _box_around(2400, 20, 0, 1, 1, 1), "the cube of the innermost list", 1e-6)


@SUITE.case("the errors and warnings of an imported list come with its name in front, and what it built is still placed")
def import_list_with_errors(context):
    h.write_text(_import_file(context, "half-good.md"), (
        "# Element: Boolean\n\n## Good\n\n- width: 2\n- height: 2\n- depth: 2\n\n"
        "## Bad\n\n- width: 2\n- height: tall\n- depth: 2\n- position: 5, 0\n\n"
        "## Odd\n\n- orientation: sideways\n- width: 1\n- height: 1\n- depth: 1\n- position: 0, 5\n"))
    result = _run_import_list(context, "imports-half-good.md", "# Element: Boolean\n\n## Half\n\n- Import: half-good.md\n- position: 2500, 0\n")

    h.equal(sorted(result["errors"]), sorted([
        "half-good.md: Error (line 9): Part 'Bad' is missing: height.",
        "half-good.md: Error (line 12): Cannot read height 'tall'.",
    ]), "the errors of the inner list, each with its name")
    h.equal(result["warnings"], ["half-good.md: Warning (line 18): Unknown orientation 'sideways'; using top."], "its warning too")
    for line in result["messages"]:
        h.ok(not line.startswith("half-good.md:"), "its info lines are dropped: %s" % line)
    # The two parts that could be built are the block: a cube of 2 and a cube of 1 beside it.
    h.equal(len(result["added"]), 1, "what the inner list built is placed")
    h.equal(_size(result["added"][0]), (2.0, 6.5, 2.0), "the box around the two cubes")

    # A list that builds nothing at all, with no error of its own, is an error of the part that imports it.
    h.write_text(_import_file(context, "only-layers.md"), "# Document\n\n- layers:\n  - Test_Imports\n")
    result = _run_import_list(context, "imports-nothing.md", "# Element: Boolean\n\n## Nothing\n\n- Import: only-layers.md\n")
    h.equal(result["errors"], ["Part 'Nothing' (line 3): Import: \"only-layers.md\" built nothing."], "a list that builds nothing")
    h.equal(result["added"], [], "nothing is placed")


@SUITE.case("an imported list makes no Rhino group, and what it changes in the model stays changed with a warning")
def import_list_groups_and_edits(context):
    h.write_text(_import_file(context, "grouped.md"), (
        "# Element: Boolean\n\n## Pins\n\n### group:lm-inner-pins\n\n- width: 1\n- height: 1\n- depth: 1\n- position: 0, 0\n\n"
        "### group:lm-inner-pins\n\n- width: 1\n- height: 1\n- depth: 1\n- position: 3, 0\n\n"
        "# Element: Boolean\n\n## Move What Was There\n\n- select: Test_Imports::Marker\n- actions: changeLayer\n- value: Test_Imports::Moved\n"))

    # A solid of an earlier run lies on the layer the inner list reaches for.
    marker = _run_import_list(context, "marker.md", (
        "# Element: Boolean\n\n## Marker\n\n- LayerName: Test_Imports::Marker\n- width: 1\n- height: 1\n- depth: 1\n- position: 2600, 30\n"))
    h.equal(marker["errors"], [], "the marker should be built")

    result = _run_import_list(context, "outer-grouped.md", (
        "# Element: Boolean\n\n## Outer Pins\n\n### group:lm-outer-pins\n\n- Import: grouped.md\n- position: 2600, 0\n"))
    h.equal(result["errors"], [], "the list should run without an error")
    h.equal(result["warnings"], ['Import: "grouped.md" changed 1 object that was in the model before. It is not part of the block.'],
            "one warning for what the inner list changed")
    h.equal(result["modified"], 1, "the changed object is counted once, as changed")

    h.equal(len(result["added"]), 1, "one instance")
    h.equal(_size(result["added"][0]), (4.0, 1.0, 1.0), "the two pins as one block")
    groups = context.group_names()
    h.ok("lm-inner-pins" not in groups, "the group of the inner list is not a Rhino group: %s" % groups)
    h.ok("lm-outer-pins" in groups, "the group of the outer list is one: %s" % groups)
    h.equal(len(_objects_on(context, "Test_Imports::Moved")), 1, "the marker was moved, and stays moved")
    h.equal(len(_objects_on(context, "Test_Imports::Marker")), 0, "and is no longer where it was")


@SUITE.case("the assembly example imports two other examples and builds without a warning")
def assembly_example(context):
    before = context.object_ids()
    report = _runner_call(context, "RunFile", [context.doc, context.example("assembly.md")])
    result = _report_of(context, report, before)
    h.equal(result["errors"], [], "assembly.md should run without an error")
    h.equal(result["warnings"], [], "and without a warning")

    added = result["added"]
    h.equal(sorted([item["name"] for item in added]), ["Back Bracket", "Front Bracket", "Plate", "Spacer"], "three instances and the spacer")
    # The plate with feet is 10 by 6 by 1; a bracket is 7 by 2 by .5. They touch and do not overlap.
    h.bbox_equal(h.by_name(added, "Plate")["bbox"], [-5, -3, 0, 5, 3, 1], "the plate stands on z = 0", 1e-6)
    h.bbox_equal(h.by_name(added, "Front Bracket")["bbox"], [-3.5, -3, 1, 3.5, -1, 1.5], "the front bracket lies on the plate", 1e-6)
    h.bbox_equal(h.by_name(added, "Back Bracket")["bbox"], [-3.5, 1, 1, 3.5, 3, 1.5], "the back bracket lies on the plate", 1e-6)
    h.bbox_equal(h.by_name(added, "Spacer")["bbox"], [-3.5, -1, 1, 3.5, 1, 1.5], "the spacer lies between them", 1e-6)

    # The back bracket is turned half way round: its round end points the other way.
    front = _axis_images(context, _id_named(context, result["ids"], "Front Bracket"))
    back = _axis_images(context, _id_named(context, result["ids"], "Back Bracket"))
    h.equal(front[0], (1.0, 0.0, 0.0), "the front bracket lies as in its file")
    h.equal(back[0], (-1.0, 0.0, 0.0), "the back bracket is turned")

    blocks = _blocks(context)
    h.equal(len(blocks["bracket.md"].GetObjects()), 2, "the bracket block holds the bracket and its label strip")
    h.equal(len(blocks["plate-with-feet.md"].GetObjects()), 5, "the plate block holds the plate and its four feet")
    h.equal(_layer_path(context, _id_named(context, result["ids"], "Plate")), "Assembly::Plate", "the plate's layer")


# ---- Materials ------------------------------------------------------------------
#
# A list declares render materials in its document block and sets them with
# set-material and LayerMaterial. Most cases run on a model of their own that has no
# window, so the materials of one case are not in the next. A material file a case
# loads is saved by the case under tests/artifacts/materials, which git ignores.

NOT_IN_MODEL = "Declare it under 'materials' in the '# Document' block."


class _On(object):
    """Stands in for the context where a helper only needs a model."""

    def __init__(self, doc):
        self.doc = doc


def _pbr():
    from Rhino.Render import ParameterNames
    return ParameterNames.PhysicallyBased


def _pbr_type():
    return Rhino.Render.ContentUuids.PhysicallyBasedMaterialType


def _lines(*lines):
    return "\n".join(lines) + "\n"


def _line_of(text, line, occurrence=1):
    """The number of a line of a list that reads exactly like this, counting lines and occurrences from 1."""
    found = [index + 1 for index, written in enumerate(text.split("\n")) if written == line]
    h.ok(len(found) >= occurrence, "the list has %d lines %r, not %d" % (len(found), line, occurrence))
    return found[occurrence - 1]


def _cube(name, x, *more):
    """A part that is a cube of 1 at x, with any further lines."""
    return ("## %s" % name, "", "- width: 1", "- height: 1", "- depth: 1", "- position: %s, 0" % x) + more + ("",)


def _run_on(context, doc, text, base=None, name="materials"):
    """Runs list text on a model through ListRunner.RunText, which gives the whole report."""
    report = _runner_call(context, "RunText", [doc, text, name, base])
    return {
        "errors": [str(line) for line in report.Errors],
        "warnings": [str(line) for line in report.Warnings],
        "messages": [str(line) for line in report.Messages],
        "summary": str(report.Summary()).replace("\r\n", "\n"),
        "added": int(report.ObjectsAdded),
        "modified": int(report.ObjectsModified),
    }


def _materials_named(doc, name):
    return [m for m in doc.RenderMaterials if str(m.Name).strip().lower() == name.lower()]


def _material(doc, name):
    found = _materials_named(doc, name)
    h.equal(len(found), 1, "materials named %r" % name)
    return found[0]


def _number(material, name):
    return float(material.Fields.GetField(name).ValueAsObject())


def _rgb(material, name):
    value = material.Fields.GetField(name).ValueAsObject()
    return (round(float(value.R), 3), round(float(value.G), 3), round(float(value.B), 3))


def _make_material(doc, type_id, name, roughness=None):
    made = Rhino.Render.RenderContent.Create(doc, type_id)
    made.BeginChange(Rhino.Render.RenderContent.ChangeContexts.Program)
    made.Name = name
    if roughness is not None:
        made.SetParameter(_pbr().Roughness, roughness)
    made.EndChange()
    return made


def _own_material(obj):
    """The name of an object's own material, or "(layer)" when it takes the material of its layer."""
    if obj.Attributes.MaterialSource != Rhino.DocObjects.ObjectMaterialSource.MaterialFromObject:
        return "(layer)"
    material = obj.GetRenderMaterial(True)
    return "(none)" if material is None else str(material.Name)


def _own_materials(doc):
    """The own material of every object of a model, by object name, in a stable order."""
    return sorted([(str(obj.Attributes.Name), _own_material(obj)) for obj in doc.Objects])


def _named_in(doc, name):
    found = [obj for obj in doc.Objects if str(obj.Attributes.Name) == name]
    h.equal(len(found), 1, "objects named %r" % name)
    return found[0]


def _layer_material(doc, path):
    index = doc.Layers.FindByFullPath(path, -1)
    h.ok(index >= 0, "layer %s exists" % path)
    material = doc.Layers[index].RenderMaterial
    return None if material is None else str(material.Name)


def _materials_dir(context):
    import os
    folder = os.path.join(context.artifacts_dir, "materials")
    if not os.path.isdir(folder):
        os.makedirs(folder)
    return folder


MATERIAL_LIST = _lines(
    "# Document",
    "",
    "- materials:",
    "  - Brushed Steel",
    "    - color: #b0b5b9",
    "    - metallic: 1",
    "    - roughness: 0.35",
    "  - Clear Lens",
    "    - color: white",
    "    - opacity: 0.15",
    "    - ior: 1.5",
    "    - clearcoat: 0.25",
    "    - emission: 255, 128, 64",
    "  - Red ABS: #c0392b",
    "  - Plain",
    "",
    "# Element: Boolean",
    "",
    "- LayerName: Mat::Foot",
    "- LayerMaterial: Brushed Steel",
    "",
    *(_cube("Foot", 0) + _cube("Lens", 5, "- set-material: Clear Lens")
      + _cube("Knob", 10, "- set-material: Red ABS") + _cube("Marker", 15, "- set-material: Plain")))


def _check_material_list(doc, fresh):
    """The materials MATERIAL_LIST declares, with every written value, and where it sets them."""
    pbr = _pbr()
    steel = _material(doc, "Brushed Steel")
    h.ok(steel.TypeId == _pbr_type(), "a material made from values is Physically Based")
    h.equal(_rgb(steel, pbr.BaseColor), (0.69, 0.71, 0.725), "the steel's color")
    h.close(_number(steel, pbr.Metallic), 1.0, "the steel's metallic")
    h.close(_number(steel, pbr.Roughness), 0.35, "the steel's roughness")
    if fresh is not None:
        for name in (pbr.Opacity, pbr.OpacityIor, pbr.Clearcoat):
            h.close(_number(steel, name), _number(fresh, name), "a value that is not written keeps Rhino's default (%s)" % name)
        h.equal(_rgb(steel, pbr.Emission), _rgb(fresh, pbr.Emission), "an emission that is not written keeps Rhino's default")

    lens = _material(doc, "Clear Lens")
    h.equal(_rgb(lens, pbr.BaseColor), (1.0, 1.0, 1.0), "the lens's color")
    h.close(_number(lens, pbr.Opacity), 0.15, "the lens's opacity")
    h.close(_number(lens, pbr.OpacityIor), 1.5, "the lens's ior")
    h.close(_number(lens, pbr.Clearcoat), 0.25, "the lens's clearcoat")
    h.equal(_rgb(lens, pbr.Emission), (1.0, 0.502, 0.251), "the lens's emission")

    h.equal(_rgb(_material(doc, "Red ABS"), pbr.BaseColor), (0.753, 0.224, 0.169), "a color on the material's own line")
    plain = _material(doc, "Plain")
    h.ok(plain.TypeId == _pbr_type(), "a bare name is a Physically Based material too")
    if fresh is not None:
        h.close(_number(plain, pbr.Roughness), _number(fresh, pbr.Roughness), "with Rhino's defaults")

    h.equal(_layer_material(doc, "Mat::Foot"), "Brushed Steel", "the layer's material")
    feet = [obj for obj in doc.Objects if str(obj.Attributes.Name) == "Foot"]
    h.ok(len(feet) > 0, "the foot is built")
    h.equal(sorted(set([str(foot.GetRenderMaterial(True).Name) for foot in feet])), ["Brushed Steel"],
            "the foot shows the material of its layer")


@SUITE.case("a list makes the materials it declares from their values, makes none twice, and a changed value changes the material")
def materials_from_values(context):
    pbr = _pbr()
    doc = Rhino.RhinoDoc.CreateHeadless(None)
    try:
        fresh = _make_material(doc, _pbr_type(), "Fresh")
        first = _run_on(context, doc, MATERIAL_LIST)
        h.equal(first["errors"], [], "the list runs without an error")
        h.equal(first["warnings"], [], "and without a warning")
        h.equal(first["summary"], "Source: materials\nObjects added: 4\nMaterials made: 4", "the summary of a list with materials")
        _check_material_list(doc, fresh)
        h.equal(_own_materials(doc), [("Foot", "(layer)"), ("Knob", "Red ABS"), ("Lens", "Clear Lens"), ("Marker", "Plain")],
                "set-material is the object's own material; a part without it takes its layer's")
        steel_id = _material(doc, "Brushed Steel").Id

        # The same list again: every material is there already, and none is made twice.
        second = _run_on(context, doc, MATERIAL_LIST)
        h.equal(second["errors"], [], "the second run has no error")
        h.equal(second["warnings"], [], "and no warning")
        h.equal(len([m for m in doc.RenderMaterials]), 5, "the four of the list and the one of this case")
        h.equal(second["summary"], "Source: materials\nObjects added: 4\nMaterials made: 0\nMaterials already in the model: 4",
                "the summary of the second run")
        h.equal([line for line in second["messages"] if "in the model already" in line],
                ["Material 'Plain' (line 15) is in the model already; it is left as it is."], "only a bare name is left as it is")
        _check_material_list(doc, None)

        # Changed values are set on the material that is there.
        changed = MATERIAL_LIST.replace("roughness: 0.35", "roughness: 0.6").replace("color: #b0b5b9", "color: 10, 20, 30")
        third = _run_on(context, doc, changed)
        h.equal(third["errors"], [], "the changed list has no error")
        steel = _material(doc, "Brushed Steel")
        h.ok(steel.Id == steel_id, "it is the same material")
        h.close(_number(steel, pbr.Roughness), 0.6, "the changed roughness")
        h.equal(_rgb(steel, pbr.BaseColor), (0.039, 0.078, 0.118), "the changed color")
        h.close(_number(steel, pbr.Metallic), 1.0, "a value that did not change")

        # A list may declare materials and nothing else.
        only = _run_on(context, doc, _lines("# Document", "", "- materials:", "  - Only: red"))
        h.equal(only["errors"], [], "a list of materials alone has no error")
        h.equal(_rgb(_material(doc, "Only"), pbr.BaseColor), (1.0, 0.0, 0.0), "and makes its material")
    finally:
        doc.Dispose()


@SUITE.case("a list without materials has the summary it always had")
def materials_leave_other_summaries_alone(context):
    doc = Rhino.RhinoDoc.CreateHeadless(None)
    try:
        plain = _run_on(context, doc, _lines("# Element: Boolean", "", *_cube("Lone", 0)), None, "plain")
        h.equal(plain["summary"], "Source: plain\nObjects added: 1", "no word of materials")
        h.equal(len([m for m in doc.RenderMaterials]), 0, "and no material is made")
    finally:
        doc.Dispose()


OTHER_LIST = _lines(
    "# Document",
    "",
    "- materials:",
    "  - Red ABS",
    "    - color: red",
    "    - roughness: 0.5",
    "  - Twin",
    "    - roughness: 0.4",
    "",
    "# Element: Boolean",
    "",
    *(_cube("Cap", 0, "- set-material: red abs") + _cube("Pin", 5, "- set-material: Twin")))


@SUITE.case("a material of the name that is not Physically Based is left alone, and of two with one name the first is used")
def materials_already_in_the_model(context):
    pbr = _pbr()
    doc = Rhino.RhinoDoc.CreateHeadless(None)
    try:
        plastic = _make_material(doc, Rhino.Render.ContentUuids.PlasticMaterialType, "Red ABS")
        _make_material(doc, _pbr_type(), "Twin", 0.1)
        _make_material(doc, _pbr_type(), "TWIN", 0.9)
        twins = _materials_named(doc, "twin")
        h.equal(len(twins), 2, "Rhino allows two materials with one name")
        first, other = twins[0], twins[1]
        kept = _number(other, pbr.Roughness)

        result = _run_on(context, doc, OTHER_LIST)
        h.equal(result["errors"], [], "the list runs without an error")
        h.equal(result["warnings"],
                ["Material 'Red ABS' (line 4) is in the model and is not a Physically Based material; "
                 "it is left as it is, and the values written for it are not set.",
                 "2 materials in the model are named '%s'; the first is used." % str(first.Name)],
                "one warning for the other type and one for the two of one name")
        h.equal(result["summary"].split("\n")[2:4], ["Materials made: 0", "Materials already in the model: 2"], "nothing is made")

        h.equal(len(_materials_named(doc, "red abs")), 1, "no second Red ABS")
        h.ok(_material(doc, "Red ABS").TypeId == Rhino.Render.ContentUuids.PlasticMaterialType, "and it keeps its type")
        h.close(_number(first, pbr.Roughness), 0.4, "the first of the two takes the written value")
        h.close(_number(other, pbr.Roughness), kept, "the other keeps its own")
        h.ok(_named_in(doc, "Cap").GetRenderMaterial(True).Id == plastic.Id, "a name is matched without regard to case")
        h.ok(_named_in(doc, "Pin").GetRenderMaterial(True).Id == first.Id, "the part gets the first of the two")
    finally:
        doc.Dispose()


FILE_LIST = _lines(
    "# Document",
    "",
    "- materials:",
    "  - Oak: oak-finish.rmtl",
    "  - Missing: no-such.rmtl",
    "  - Broken",
    "    - file: broken.rmtl",
    "  - Sky: no-material.rmtl",
    "  - Odd: unknown-type.rmtl",
    "",
    "# Element: Boolean",
    "",
    "## Shelf",
    "",
    "- LayerName: Mat::Shelf",
    "- LayerMaterial: Oak",
    "- width: 6",
    "- height: 2",
    "- depth: 1",
    "",
    *(_cube("Peg", 10, "- set-material: Missing") + _cube("Stub", 20, "- set-material: Broken")))


@SUITE.case("a material file is loaded once under the list's name, and a file that is missing or holds no material is an error that stops nothing")
def materials_from_files(context):
    import os
    folder = _materials_dir(context)
    saved_path = os.path.join(folder, "oak-finish.rmtl")
    if os.path.exists(saved_path):
        os.remove(saved_path)
    scratch = Rhino.RhinoDoc.CreateHeadless(None)
    try:
        saved = _make_material(scratch, _pbr_type(), "Saved Under Another Name", 0.7)
        saved.SaveToFile(saved_path, Rhino.Render.RenderContent.EmbedFilesChoice.NeverEmbed)
    finally:
        scratch.Dispose()
    h.ok(os.path.isfile(saved_path), "the case saved its material file")
    # Rhino shows an error box for a file it cannot load, so none of these may reach it.
    h.write_text(os.path.join(folder, "broken.rmtl"), "this is not a material\n")
    h.write_text(os.path.join(folder, "no-material.rmtl"), "<xml>\n\t<environment type-id=\"%s\"/>\n</xml>\n" % str(_pbr_type()))
    h.write_text(os.path.join(folder, "unknown-type.rmtl"),
                 "<xml>\n\t<material type-id=\"11111111-2222-3333-4444-555555555555\"/>\n</xml>\n")

    doc = Rhino.RhinoDoc.CreateHeadless(None)
    try:
        # A list that is text, in a model that was never saved: there is no folder to start from.
        nowhere = _run_on(context, doc, FILE_LIST)
        h.contains(nowhere["errors"][0], "Material 'Oak' (line 4): \"oak-finish.rmtl\" is a relative path, and this list has no file "
                                         "to start from. Write the full path, run the list from a file, or save the model first.",
                   "a relative path with no folder says what an import says")
        h.equal(len([m for m in doc.RenderMaterials]), 0, "and no material is loaded")
        h.equal(nowhere["added"], 3, "the parts are still built")

        result = _run_on(context, doc, FILE_LIST, folder)
        errors = result["errors"]
        h.equal(len(errors), 6, "four files and the two parts that wanted them: %s" % errors)
        h.ok(errors[0].startswith("Material 'Missing' (line 5): \"") and errors[0].endswith("no-such.rmtl\" was not found."),
             "a missing file: %s" % errors[0])
        h.ok(errors[1].startswith("Material 'Broken' (line 6): \"") and errors[1].endswith("broken.rmtl\" is not a material file."),
             "a file that is not a material file: %s" % errors[1])
        h.ok(errors[2].startswith("Material 'Sky' (line 8): \"") and errors[2].endswith("no-material.rmtl\" holds no material."),
             "a file with something else in it: %s" % errors[2])
        h.ok(errors[3].startswith("Material 'Odd' (line 9): \"")
             and errors[3].endswith("unknown-type.rmtl\" holds a material of a type this Rhino does not have."),
             "a material of a type Rhino does not have: %s" % errors[3])
        h.equal(errors[4], "Part 'Peg' (line %d): material 'Missing' (set-material, line %d) is not in the model; the part is built without it. %s"
                % (_line_of(FILE_LIST, "## Peg"), _line_of(FILE_LIST, "- set-material: Missing"), NOT_IN_MODEL),
                "the part that wanted the missing material")
        h.contains(errors[5], "Part 'Stub'", "and the part that wanted the broken one")
        h.equal(result["added"], 3, "the rest of the list still builds")
        h.contains(result["summary"], "Materials made: 1", "one material is made")

        oak = _material(doc, "Oak")
        h.close(_number(oak, _pbr().Roughness), 0.7, "the loaded material has the values of its file")
        h.equal([str(m.Name) for m in doc.RenderMaterials], ["Oak"], "it has the list's name, not the file's and not the saved one")
        h.equal(_layer_material(doc, "Mat::Shelf"), "Oak", "and is set on the layer")

        again = _run_on(context, doc, FILE_LIST, folder)
        h.equal([str(m.Name) for m in doc.RenderMaterials], ["Oak"], "a second run loads the file no second time")
        h.ok("Material 'Oak' (line 4) is in the model already; it is left as it is." in again["messages"], "and says so: %s" % again["messages"])
    finally:
        doc.Dispose()


PART_LIST = _lines(
    "# Document",
    "",
    "- materials:",
    "  - Red ABS: red",
    "  - Blue ABS: blue",
    "  - Green ABS: green",
    "",
    "# Element: BooleanDifference",
    "",
    "## Body",
    "",
    "- set-material: Red ABS",
    "",
    "### Plate",
    "",
    "- width: 10",
    "- height: 10",
    "- depth: 2",
    "",
    "### Pocket",
    "",
    "- width: 2",
    "- height: 2",
    "- depth: 1",
    "- z-position: 1.5",
    "- actions: subtract",
    "",
    "### Bare",
    "",
    "- width: 1",
    "- height: 1",
    "- depth: 1",
    "- position: 20, 0",
    "- set-material:",
    "",
    "### Row",
    "",
    "- width: 1",
    "- height: 1",
    "- depth: 1",
    "- positions: (30, 0), (33, 0), (36, 0)",
    "- set-material: Blue ABS",
    "",
    "# Element: Boolean",
    "",
    "## Left",
    "",
    "- width: 2",
    "- height: 2",
    "- depth: 1",
    "- position: 50, 0",
    "- set-material: Green ABS",
    "",
    "## Right",
    "",
    "- width: 2",
    "- height: 2",
    "- depth: 1",
    "- position: 51, 0",
    "- set-material: Blue ABS",
    "- actions: union",
    "",
    "# Element: Boolean",
    "",
    *_cube("Ghost", 60, "- set-material: No Such"))

RECUT_LIST = _lines(
    "# Element: BooleanDifference",
    "",
    "## Recut",
    "",
    "- set-material: Blue ABS",
    "",
    "### Old Plate",
    "",
    "- select: Plate",
    "",
    "### Notch",
    "",
    "- width: 2",
    "- height: 2",
    "- depth: 1",
    "- position: 3, 3",
    "- z-position: 1.5",
    "- actions: subtract")


@SUITE.case("set-material on a part is the material of what it builds: from a container, cleared, on each copy, after a cut and a merge")
def materials_on_parts(context):
    doc = Rhino.RhinoDoc.CreateHeadless(None)
    try:
        result = _run_on(context, doc, PART_LIST)
        h.equal(result["errors"],
                ["Part 'Ghost' (line %d): material 'No Such' (set-material, line %d) is not in the model; the part is built without it. %s"
                 % (_line_of(PART_LIST, "## Ghost"), _line_of(PART_LIST, "- set-material: No Such"), NOT_IN_MODEL)],
                "one error for the material that is not in the model")
        h.equal(result["warnings"], [], "no warning")
        h.equal(_own_materials(doc),
                [("Bare", "(layer)"), ("Ghost", "(layer)"), ("Left", "Green ABS"), ("Plate", "Red ABS"),
                 ("Row", "Blue ABS"), ("Row", "Blue ABS"), ("Row", "Blue ABS")],
                "the container's material, a cleared one, each copy, the merged solid, and the part built without")
        h.equal(int(_named_in(doc, "Plate").Geometry.Faces.Count), 11, "the plate was cut and kept its material")
        merged = _named_in(doc, "Left").Geometry.GetBoundingBox(True)
        h.close(merged.Max.X - merged.Min.X, 3.0, "the two halves were merged and kept the first one's material")
        h.contains(result["summary"], "Materials made: 3", "three materials")

        # A select part takes the material a header above gives it, and a cut keeps it.
        recut = _run_on(context, doc, RECUT_LIST)
        h.equal(recut["errors"], [], "the second list runs without an error")
        h.equal(_own_material(_named_in(doc, "Plate")), "Blue ABS", "the solid that was read has the container's material")
        h.equal(int(_named_in(doc, "Plate").Geometry.Faces.Count), 16, "and was cut again")
        h.equal(recut["modified"], 1, "the plate was in the model before, so it counts as changed")
        h.equal(recut["summary"].split("\n")[1:4], ["Objects added: 0", "Objects changed: 1", "Materials made: 0"],
                "a list that only sets a material speaks of materials too")
    finally:
        doc.Dispose()


@SUITE.case("the block an Import places takes the part's material")
def materials_on_an_import(context):
    import os
    _copy_file(os.path.join(context.tests_dir, "listModeling", "images", "plate.stl"), _import_file(context, "material-plate.stl"))
    text = _lines("# Document", "", "- materials:", "  - Red ABS: red", "", "# Element: Boolean", "",
                  "## Placed Plate", "", "- Import: material-plate.stl", "- set-material: Red ABS")
    doc = Rhino.RhinoDoc.CreateHeadless(None)
    try:
        result = _run_on(context, doc, text, _imports_dir(context))
        h.equal(result["errors"], [], "the list runs without an error")
        h.equal(_own_materials(doc), [("Placed Plate", "Red ABS")], "the instance has the material")
    finally:
        doc.Dispose()


STEP_LIST = _lines(
    "# Document",
    "",
    "- materials:",
    "  - Test Mat Rubber",
    "    - color: #1b1b1b",
    "    - roughness: 0.9",
    "  - Test Mat Steel: gray",
    "",
    "# Element: Boolean",
    "",
    "- LayerName: Test_Mat::New",
    "",
    *(_cube("Mat Cube A", 3010) + _cube("Mat Cube B", 3015) + (
        "## Finish By Header",
        "",
        "- select: Mat Cube A",
        "- set-material: Test Mat Rubber",
        "",
        "## Finish By Layer",
        "",
        "- LayerName: Test_Mat::Old",
        "- LayerMaterial: Test Mat Steel",
        "- select: Test_Mat::Old",
        "- set-material: Test Mat Rubber",
        "",
        "## Nothing Selected",
        "",
        "- actions: deselectAll",
        "- set-material: Test Mat Rubber",
        "",
        "## Missing Material",
        "",
        "- select: Mat Cube B",
        "- actions: changeLayer",
        "- value: Test_Mat::Moved",
        "- set-material: Test Mat None",
        "- actions: delete")))


@SUITE.case("the setMaterial step sets what is selected, by header and by layer, in the open model, and stops its header when it cannot")
def materials_step(context):
    doc = context.doc
    old_layer = _ensure_layer(context, "Test_Mat::Old")
    old_box = _add_box(context, old_layer, "Mat Old Box", 3000, 3001, 0, 1, 0, 1)
    before = context.object_ids()

    report = _runner_call(context, "RunText", [doc, STEP_LIST, "materials", None])
    errors = [str(line) for line in report.Errors]
    h.equal(errors,
            ["Part 'Nothing Selected' (line %d): nothing is selected for 'setMaterial'."
             % _line_of(STEP_LIST, "- set-material: Test Mat Rubber", 3),
             "Part 'Missing Material' (line %d): material 'Test Mat None' is not in the model, so 'setMaterial' set nothing; "
             "declare it under 'materials' in the '# Document' block; the rest of its steps are skipped."
             % _line_of(STEP_LIST, "- set-material: Test Mat None")],
            "the two steps that could not run")
    h.equal([str(line) for line in report.Warnings], [], "no warning")

    ids = context.added_ids_since(before)
    h.equal(_own_material(_object(context, _id_named(context, ids, "Mat Cube A"))), "Test Mat Rubber", "a selection by header")
    h.equal(_own_material(_object(context, old_box)), "Test Mat Rubber", "a selection by layer reaches an object from before the run")
    h.equal(int(report.ObjectsModified), 1, "which counts as changed; the cube the run made does not")

    # The step before the one that failed stays done, and the step after it never ran.
    cube_b = _id_named(context, ids, "Mat Cube B")
    h.equal(_own_material(_object(context, cube_b)), "(layer)", "the cube whose material is missing keeps its layer's")
    h.equal(_layer_path(context, cube_b), "Test_Mat::Moved", "the changeLayer before the failed step stays done")

    h.equal(_layer_material(doc, "Test_Mat::Old"), "Test Mat Steel", "a sequence gives its layer its material, in the open model")
    h.equal(str(_object(context, old_box).Attributes.MaterialSource), "MaterialFromObject", "the old box has a material of its own now")
    h.equal(_layer_material(doc, "Test_Mat::New"), None, "a layer nobody gave a material has none")
    h.contains(str(report.Summary()), "Materials made: 2", "the summary")


LAYER_LIST = _lines(
    "# Document",
    "",
    "- materials:",
    "  - Steel: gray",
    "  - Oak: brown",
    "  - Rubber: black",
    "",
    "# Element: Boolean",
    "",
    "- LayerName: Mat::New",
    "- LayerMaterial: Steel",
    "",
    *(_cube("A", 0) + _cube("B", 5)
      + _cube("C", 10, "- LayerName: Mat::There", "- LayerMaterial: Oak")
      + _cube("D", 15, "- LayerName: Mat::Twice", "- LayerMaterial: Steel")
      + _cube("E", 20, "- LayerName: Mat::Twice", "- LayerMaterial: Oak")
      + _cube("F", 25, "- LayerName: Mat::Lost", "- LayerMaterial: No Such")
      + _cube("G", 30, "- LayerName: Mat::Lost", "- LayerMaterial:  No Such") + (
        "# Element: Boolean",
        "",
        "## Finish",
        "",
        "- LayerName: Mat::Seq",
        "- LayerMaterial: Rubber",
        "- select: A",
        "- actions: deselectAll")))


@SUITE.case("LayerMaterial sets a layer's material: a new layer, one that is there, a sequence's, the later of two, and a missing one told once")
def materials_on_layers(context):
    doc = Rhino.RhinoDoc.CreateHeadless(None)
    try:
        on = _On(doc)
        there = _ensure_layer(on, "Mat::There")
        _add_box(on, there, "Old Box", 100, 101, 0, 1, 0, 1)

        result = _run_on(context, doc, LAYER_LIST)
        h.equal(result["errors"],
                ["LayerMaterial (line %d): material 'No Such' is not in the model; layer 'Mat::Lost' keeps the material it has. %s"
                 % (_line_of(LAYER_LIST, "- LayerMaterial: No Such"), NOT_IN_MODEL)],
                "a material that is not in the model is told once for the layer, not once for each part")
        h.equal(result["warnings"],
                ["Layer 'Mat::Twice' is given material 'Steel' on line %d and 'Oak' on line %d; the later one is used."
                 % (_line_of(LAYER_LIST, "- LayerMaterial: Steel", 2), _line_of(LAYER_LIST, "- LayerMaterial: Oak", 2))],
                "two materials for one layer")
        h.equal(result["added"], 7, "every part is built")

        h.equal(_layer_material(doc, "Mat::New"), "Steel", "a new layer, from the element's defaults")
        h.equal(_layer_material(doc, "Mat::There"), "Oak", "a layer that was there")
        h.equal(str(_named_in(doc, "Old Box").GetRenderMaterial(True).Name), "Oak", "an object that was on it shows the material")
        h.equal(_layer_material(doc, "Mat::Twice"), "Oak", "the later of two")
        h.equal(_layer_material(doc, "Mat::Lost"), None, "the layer of the missing material has none")
        h.equal(_layer_material(doc, "Mat::Seq"), "Rubber", "the layer of a sequence, made for it")
        h.equal(sorted(set([own for _, own in _own_materials(doc)])), ["(layer)"], "no object has a material of its own")
    finally:
        doc.Dispose()


@SUITE.case("a model saved with its materials has them when it is opened again")
def materials_survive_a_save(context):
    import os
    path = os.path.join(_materials_dir(context), "saved-with-materials.3dm")
    if os.path.exists(path):
        os.remove(path)
    doc = Rhino.RhinoDoc.CreateHeadless(None)
    try:
        h.equal(_run_on(context, doc, MATERIAL_LIST)["errors"], [], "the list runs without an error")
        h.ok(doc.Write3dmFile(path, Rhino.FileIO.FileWriteOptions()), "the model is saved")
    finally:
        doc.Dispose()

    opened = Rhino.RhinoDoc.OpenHeadless(path)
    h.not_none(opened, "the saved model opens")
    try:
        h.equal(sorted([str(m.Name) for m in opened.RenderMaterials]), ["Brushed Steel", "Clear Lens", "Plain", "Red ABS"],
                "every material is in use, so every one is saved")
        _check_material_list(opened, None)
        h.equal(_own_materials(opened), [("Foot", "(layer)"), ("Knob", "Red ABS"), ("Lens", "Clear Lens"), ("Marker", "Plain")],
                "and the objects have theirs")
    finally:
        opened.Dispose()


@SUITE.case("the lamp base example makes three materials, gives each layer its own and the cap the steel")
def lamp_base_example(context):
    import os
    path = context.example("lamp-base.md")
    doc = Rhino.RhinoDoc.CreateHeadless(None)
    try:
        result = _run_on(context, doc, h.read_text(path), os.path.dirname(path), "lamp-base.md")
        h.equal(result["errors"], [], "lamp-base.md reported errors")
        h.equal(result["warnings"], [], "lamp-base.md warned")
        h.equal(result["summary"], "Source: lamp-base.md\nObjects added: 4\nMaterials made: 3", "the summary of the example")
        h.equal(sorted([str(m.Name) for m in doc.RenderMaterials]), ["Brushed Steel", "Clear Lens", "Red ABS"], "the declared materials")
        for layer, material in (("Foot", "Brushed Steel"), ("Knob", "Red ABS"), ("Lens", "Clear Lens")):
            h.equal(_layer_material(doc, layer), material, "the material of layer %s" % layer)
        h.equal(_own_materials(doc),
                [("Foot", "(layer)"), ("Knob", "(layer)"), ("Knob Cap", "Brushed Steel"), ("Lens", "(layer)")],
                "only the cap, whose finish is not its layer's, has a material of its own")
        for name in ("Foot", "Knob", "Knob Cap", "Lens"):
            h.ok(_named_in(doc, name).Geometry.IsSolid, "%s is a closed solid" % name)
    finally:
        doc.Dispose()
