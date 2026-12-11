# -*- coding: utf-8 -*-
"""
Image suite, the part that runs inside Rhino: lists made from pictures, drawings and
models by the listFromImage tool are built here, and what they build is tested.

The lists come from a live run of an AI tool, which costs usage and differs from run to
run, so this suite runs only when asked for by name (-Suite image). The live part
(tools/listFromImage/test/live/run-live.mjs) runs first and writes
tests/artifacts/list-from-image/cases.json: one entry for each case, with the list it
wrote and, for a case that is to be built, what to test of the result.

Each such list runs on the test document, emptied first. Its own Document block gives
its units, so a list in millimeters and one in inches both build at their true size.
What is tested, by the kind the case names:

    solids      the list leaves the given number of closed solids, and nothing else
    extents     as solids, and each side of the solid's box is within a share of the
                size the case gives (the size of the model the list was made from)
    two-parts   two closed solids on two layers and nothing else; the larger has at
                least five cylinder faces and is hollow (the middle of its box is
                empty space); the smaller lies inside the larger one's box; and the
                two do not run into each other

A list that warns still passes; its warnings are written to the report. These tests
stand in for "it looks like the picture", which only a person can judge.
"""

import json
import os

import Rhino

import lm_harness as h

SUITE = h.Suite("image", "Lists made from the test images build what each case expects.")

# How far the smaller part may reach out of the larger part's box, in model units.
INSIDE_TOLERANCE = 0.001
# How much of the smaller part's volume the two parts may share.
OVERLAP_SHARE = 0.01
# The fewest cylinder faces the larger part must have: its round holes.
CYLINDER_FACES = 5

# Length of one unit in inches, for a size the cases file gives in the model's units.
INCHES = {"inches": 1.0, "millimeters": 1.0 / 25.4, "centimeters": 1.0 / 2.54,
          "meters": 1.0 / 0.0254, "feet": 12.0}


def _cases_path(context):
    from_env = os.environ.get("LISTMODELING_IMAGE_CASES")
    if from_env:
        return from_env
    return os.path.join(context.artifacts_dir, "list-from-image", "cases.json")


def _read_cases(path):
    handle = open(path, "r")
    try:
        return json.loads(handle.read())["cases"]
    finally:
        handle.close()


def _report(context, lines):
    """Adds lines to the suite's own report, beside the live part's."""
    folder = os.path.join(context.artifacts_dir, "list-from-image")
    if not os.path.isdir(folder):
        os.makedirs(folder)
    handle = open(os.path.join(folder, "rhino.txt"), "a")
    try:
        for line in lines:
            handle.write(line + "\n")
    finally:
        handle.close()
    for line in lines:
        context.log("        " + line)


def _empty(doc):
    """Deletes every object, hidden and locked ones too, so a case starts with nothing."""
    settings = Rhino.DocObjects.ObjectEnumeratorSettings()
    settings.HiddenObjects = True
    settings.LockedObjects = True
    settings.IncludeLights = True
    settings.IncludeGrips = False
    for obj in list(doc.Objects.GetObjectList(settings)):
        doc.Objects.Delete(obj.Id, True)
    doc.Views.Redraw()


def _as_brep(geometry):
    if isinstance(geometry, Rhino.Geometry.Brep):
        return geometry
    if isinstance(geometry, Rhino.Geometry.Extrusion):
        return geometry.ToBrep(True)
    return None


def _visible(doc):
    """What the list left where a person would see it: [(object, layer path, brep or None)]."""
    found = []
    for obj in doc.Objects:
        layer = doc.Layers.FindIndex(obj.Attributes.LayerIndex)
        if not obj.Visible or layer is None or not layer.IsVisible:
            continue
        found.append((obj, str(layer.FullPath), _as_brep(obj.Geometry)))
    return found


def _volume(brep):
    mass = Rhino.Geometry.VolumeMassProperties.Compute(brep)
    if mass is None:
        return 0.0
    return abs(float(mass.Volume))


def _size(brep):
    box = brep.GetBoundingBox(True)
    return [box.Max.X - box.Min.X, box.Max.Y - box.Min.Y, box.Max.Z - box.Min.Z]


def _numbers(values):
    return " x ".join(["%.4f" % value for value in values])


def _run(context, case):
    """Runs the case's list on an empty document and returns what it left, with the report lines."""
    doc = context.doc
    h.equal(str(doc.ModelUnitSystem), "Inches", "the test document is in inches")
    h.ok(os.path.exists(case["list"]), "the list of the case is there: %s" % case["list"])

    _empty(doc)
    ran = context.lm.RunFile(case["list"])
    summary = str(context.lm.LastSummary)
    left = _visible(doc)

    lines = ["", "%s" % case["name"], "  list: %s" % case["list"]]
    for obj, layer, brep in left:
        if brep is not None and brep.IsSolid:
            lines.append("  closed solid on %s, name %r: size %s in, volume %.5f, %d faces"
                         % (layer, str(obj.Attributes.Name or ""), _numbers(_size(brep)),
                            _volume(brep), brep.Faces.Count))
        else:
            lines.append("  %s on %s, name %r, not a closed solid"
                         % (str(obj.ObjectType), layer, str(obj.Attributes.Name or "")))
    if not left:
        lines.append("  nothing was built")
    if "Warnings:" in summary or not ran:
        lines.append("  what the run said:")
        for line in summary.strip().splitlines():
            lines.append("    " + line)
    _report(context, lines)

    h.ok(ran, "the list ran without an error")
    return left


def _only_solids(left, count):
    others = [str(obj.ObjectType) for obj, _, brep in left if brep is None or not brep.IsSolid]
    h.equal(others, [], "nothing but closed solids is left on a visible layer")
    solids = [(obj, layer, brep) for obj, layer, brep in left]
    h.equal(len(solids), count, "the number of closed solids")
    return solids


def _test_solids(context, case):
    _only_solids(_run(context, case), int(case["rhino"]["count"]))


def _test_extents(context, case):
    expect = case["rhino"]
    solids = _only_solids(_run(context, case), int(expect.get("count", 1)))
    scale = INCHES.get(str(expect.get("units")))
    h.not_none(scale, "the units of the expected size (%r) are known" % expect.get("units"))
    share = float(expect.get("withinPercent", 5)) / 100.0

    # The sides are compared largest to smallest, so a list that lays the object down
    # another way round still passes when its size is right.
    wanted = sorted([float(value) * scale for value in expect["size"]])
    built = sorted(_size(solids[0][2]))
    _report(context, ["  expected size %s in, within %d percent; built %s in"
                      % (_numbers(wanted), int(share * 100), _numbers(built))])
    for index in range(3):
        h.ok(abs(built[index] - wanted[index]) <= share * wanted[index],
             "side %d of the solid's box: expected %.4f in within %d percent, got %.4f"
             % (index + 1, wanted[index], int(share * 100), built[index]))


def _test_two_parts(context, case):
    tolerance = context.doc.ModelAbsoluteTolerance
    solids = _only_solids(_run(context, case), 2)
    h.ok(solids[0][1] != solids[1][1], "the two solids are on two different layers (both are on %s)" % solids[0][1])

    solids.sort(key=lambda item: _volume(item[2]), reverse=True)
    larger, smaller = solids[0][2], solids[1][2]

    cylinders = len([face for face in larger.Faces if (not face.IsPlanar(tolerance)) and face.IsCylinder(tolerance)])
    outer = larger.GetBoundingBox(True)
    inner = smaller.GetBoundingBox(True)

    # A hollow part has nothing where the middle of its box is. A count of faces or a
    # size cannot tell: an inner solid that cut nothing leaves both as they would be.
    middle_filled = larger.IsPointInside(outer.Center, tolerance, False)
    box_volume = (outer.Max.X - outer.Min.X) * (outer.Max.Y - outer.Min.Y) * (outer.Max.Z - outer.Min.Z)
    filled = 100.0 * _volume(larger) / box_volume if box_volume > 0 else 0.0
    out_by = max(outer.Min.X - inner.Min.X, outer.Min.Y - inner.Min.Y, outer.Min.Z - inner.Min.Z,
                 inner.Max.X - outer.Max.X, inner.Max.Y - outer.Max.Y, inner.Max.Z - outer.Max.Z)

    shared = 0.0
    pieces = Rhino.Geometry.Brep.CreateBooleanIntersection(larger, smaller, tolerance)
    if pieces:
        for piece in pieces:
            shared += _volume(piece)
    smaller_volume = _volume(smaller)

    _report(context, [
        "  larger part on %s: %d cylinder faces; it fills %.1f percent of its box, and the middle of the box is %s"
        % (solids[0][1], cylinders, filled, "solid" if middle_filled else "empty"),
        "  smaller part on %s: reaches %.5f out of the larger part's box" % (solids[1][1], max(out_by, 0.0)),
        "  shared volume %.6f, which is %.3f percent of the smaller part"
        % (shared, 100.0 * shared / smaller_volume if smaller_volume > 0 else 0.0),
    ])

    h.ok(cylinders >= CYLINDER_FACES,
         "the larger part has at least %d cylinder faces (its holes); it has %d" % (CYLINDER_FACES, cylinders))
    h.ok(not middle_filled,
         "the larger part is hollow: the middle of its box is empty space (it fills %.1f percent of its box)" % filled)
    h.ok(out_by <= INSIDE_TOLERANCE,
         "the smaller part lies inside the larger part's box; it reaches %.5f out of it" % out_by)
    h.ok(smaller_volume > 0, "the smaller part has a volume")
    h.ok(shared <= OVERLAP_SHARE * smaller_volume,
         "the two parts do not run into each other; they share %.6f, more than %d percent of the smaller part"
         % (shared, int(OVERLAP_SHARE * 100)))


TESTS = {"solids": _test_solids, "extents": _test_extents, "two-parts": _test_two_parts}


def _make_case(case):
    def run(context):
        kind = str(case["rhino"].get("kind"))
        h.ok(kind in TESTS, "the case names a test this suite knows (%r: %s)" % (kind, case["rhino"].get("why", "")))
        TESTS[kind](context, case)
    return run


def _register():
    """One case here for each case of the live part that is to be built."""
    path = os.environ.get("LISTMODELING_IMAGE_CASES")
    if not path:
        tests = os.environ.get("LISTMODELING_TESTS_DIR") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        path = os.path.join(tests, "artifacts", "list-from-image", "cases.json")

    @SUITE.case("the live part has written its cases")
    def cases_are_there(context):
        h.ok(os.path.exists(_cases_path(context)),
             "there is no %s; run the suite with tests\\run-tests.ps1 -Suite image" % _cases_path(context))
        # A fresh report for this run.
        report = os.path.join(context.artifacts_dir, "list-from-image", "rhino.txt")
        if os.path.exists(report):
            os.remove(report)
        _report(context, ["List From Image: the image suite, in-Rhino part",
                          "Each list was run on an empty inch document. Sizes are in inches."])
        context.artifact("list-from-image/rhino.txt", "What the lists made from the test images built")

    if not os.path.exists(path):
        return
    try:
        cases = _read_cases(path)
    except Exception:
        return
    for case in cases:
        if not case.get("rhino"):
            continue
        if not case.get("passed"):
            continue
        SUITE.cases.append(("%s builds what it should" % case["name"], _make_case(case)))


_register()
