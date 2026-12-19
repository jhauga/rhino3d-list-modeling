#! python3
# -*- coding: utf-8 -*-
"""
The in-Rhino check of the resolve suite. tests/run-tests.ps1 starts a Rhino of its own with
this script once, after the resolve run, and reads what it writes.

The request is a JSON file whose path is in the environment variable
_LIST_MODELING_SHAPES_CHECK:

    tool     the folder tools/listModeling
    mount    the stand-in mount as it was built (tests/artifacts/resolve/built-models)
    report   where the result is written: {"checks": [{"name", "result", "detail"}], ...}
    close    true to end Rhino when the report is written

It checks, each as one line PASS, FAIL or SKIP:

    close_opening   the stand-in mount's top tab taken off and the arch made again; a hole
                    drilled through the arch filled so the solid is as it was
    thread          an M8 threaded hole cut into a block; a thread along a slanted axis in
                    an inch model, ending on its two points
    the guard       context.command refuses a command of an installed plug-in that does not
                    ship with Rhino, and lets a command of Rhino through to its next check
    the AI texts    every Rhino. name in prompts/resolve.md and prompts/procedures.md
                    exists in RhinoCommon (a text that is not there is skipped)

Everything runs inside try, because an error outside one ends in a window that waits for a
person.
"""

import json
import math
import os
import re
import sys
import time
import traceback

import Rhino
import Rhino.Geometry as rg
import System
from System.Collections.Generic import List

REQUEST_VARIABLE = "_LIST_MODELING_SHAPES_CHECK"
CHECKS = []


def check(name, result, detail=""):
    CHECKS.append({"name": name, "result": result, "detail": detail})


def run(name, work):
    try:
        work(name)
    except Exception:
        check(name, "FAIL", traceback.format_exc().strip().splitlines()[-1])


def ints(values):
    out = List[System.Int32]()
    for value in values:
        out.Add(int(value))
    return out


def volume(brep):
    mp = rg.VolumeMassProperties.Compute(brep)
    return abs(mp.Volume) if mp else None


def loosest(brep):
    return max([edge.Tolerance for edge in brep.Edges] + [0.0])


def face_box(face):
    return face.DuplicateFace(False).GetBoundingBox(True)


def samples(face, n=6):
    out = []
    du, dv = face.Domain(0), face.Domain(1)
    for i in range(1, n):
        for j in range(1, n):
            u = du.ParameterAt(i / float(n))
            v = dv.ParameterAt(j / float(n))
            if face.IsPointOnFace(u, v) == rg.PointFaceRelation.Interior:
                out.append(face.PointAt(u, v))
    return out


def back_shell(path):
    doc = Rhino.RhinoDoc.OpenHeadless(path)
    settings = Rhino.DocObjects.ObjectEnumeratorSettings()
    settings.HiddenObjects = True
    settings.LockedObjects = True
    for item in doc.Objects.GetObjectList(settings):
        if doc.Layers[item.Attributes.LayerIndex].FullPath.lower().endswith("back-shell"):
            geometry = item.Geometry
            brep = geometry.ToBrep() if isinstance(geometry, rg.Extrusion) else geometry.DuplicateBrep()
            return doc, brep
    doc.Dispose()
    raise RuntimeError("the stand-in mount has no object on a layer ending in back-shell")


def arch_of(brep, tolerance):
    best = None
    for face in brep.Faces:
        found, cylinder = face.TryGetCylinder(tolerance)
        if found and (best is None or cylinder.Radius > best.Radius):
            best = cylinder
    if best is None:
        raise RuntimeError("the back shell has no round face")
    return best


def tab_faces(brep, cylinder, tolerance):
    """The faces wholly above the arch, grown by neighbours inside their footprint, and the
    faces they notch."""
    axis = rg.Line(cylinder.Center, cylinder.Center + cylinder.Axis)
    core = set()
    for face in brep.Faces:
        points = samples(face)
        if points and all(axis.DistanceTo(p, False) > cylinder.Radius + 10 * tolerance for p in points):
            core.add(face.FaceIndex)
    box = rg.BoundingBox.Empty
    for index in core:
        box.Union(face_box(brep.Faces[index]))
    tab = set(core)
    grew = True
    while grew:
        grew = False
        for index in list(tab):
            for other in brep.Faces[index].AdjacentFaces():
                other = int(other)
                if other in tab:
                    continue
                b = face_box(brep.Faces[other])
                if b.Min.X >= box.Min.X - 2 * tolerance and b.Max.X <= box.Max.X + 2 * tolerance \
                        and b.Min.Y >= box.Min.Y - 2 * tolerance and b.Max.Y <= box.Max.Y + 2 * tolerance:
                    tab.add(other)
                    grew = True
    notched = set()
    for index in tab:
        notched |= set(int(i) for i in brep.Faces[index].AdjacentFaces()) - tab
    return tab, notched


def main(request):
    # No __pycache__ folder beside the tool's files.
    sys.dont_write_bytecode = True
    tool = request["tool"]
    rhino_folder = os.path.join(tool, "rhino")
    if rhino_folder not in sys.path:
        sys.path.insert(0, rhino_folder)
    sys.modules.pop("resolve_shapes", None)
    import resolve_shapes as shapes

    def tab_off(name):
        doc, brep = back_shell(request["mount"])
        try:
            tolerance = doc.ModelAbsoluteTolerance
            cylinder = arch_of(brep, tolerance)
            tab, notched = tab_faces(brep, cylinder, tolerance)
            if not tab:
                raise RuntimeError("no tab was found above the arch")
            kept = brep.DuplicateSubBrep(ints(i for i in range(brep.Faces.Count) if i not in tab | notched))
            said = []
            result = shapes.close_opening(kept, tolerance, [brep.Faces[i] for i in sorted(notched)], said.append)
            if result is None:
                check(name, "FAIL", "None; " + " ".join(said))
                return
            top = cylinder.Center.Z + cylinder.Radius
            box = result.GetBoundingBox(True)
            problems = []
            if not (result.IsValid and result.IsSolid):
                problems.append("not one valid closed solid")
            if abs(box.Max.Z - top) > 2 * tolerance:
                problems.append("top %.4f, the arch's %.4f" % (box.Max.Z, top))
            if not volume(result) < volume(brep):
                problems.append("no volume came off")
            if loosest(result) > tolerance:
                problems.append("an edge %.6f off" % loosest(result))
            if not any("made again" in line for line in said):
                problems.append("it did not say how it closed the opening")
            check(name, "FAIL" if problems else "PASS",
                  "; ".join(problems) or "%d tab faces off, %.6f taken away, top at the arch" % (len(tab), volume(brep) - volume(result)))
        finally:
            doc.Dispose()

    def hole_filled(name):
        doc, brep = back_shell(request["mount"])
        try:
            tolerance = doc.ModelAbsoluteTolerance
            cylinder = arch_of(brep, tolerance)
            c = cylinder.Center
            angle = math.asin(1.2 / cylinder.Radius)
            axis = rg.Vector3d(math.sin(angle), 0, math.cos(angle))
            middle = 0.5 * (brep.GetBoundingBox(True).Min.Y + brep.GetBoundingBox(True).Max.Y)
            start = rg.Point3d(c.X, middle - 0.3, c.Z) + axis * (cylinder.Radius - 0.4)
            cutter = rg.Cylinder(rg.Circle(rg.Plane(start, axis), 0.1), 0.8).ToBrep(True, True)
            drilled = rg.Brep.CreateBooleanDifference(brep, cutter, tolerance)
            if not drilled or len(drilled) != 1:
                raise RuntimeError("the test hole could not be drilled")
            drilled = drilled[0]
            hole = []
            for face in drilled.Faces:
                found, round_face = face.TryGetCylinder(tolerance)
                if found and abs(round_face.Radius - 0.1) < 1e-4:
                    hole.append(face.FaceIndex)
            kept = drilled.DuplicateSubBrep(ints(i for i in range(drilled.Faces.Count) if i not in hole))
            said = []
            result = shapes.close_opening(kept, tolerance, None, said.append)
            if result is None:
                check(name, "FAIL", "None; " + " ".join(said))
                return
            difference = abs(volume(result) - volume(brep))
            ok = result.IsValid and result.IsSolid and difference < 1e-6 * volume(brep)
            check(name, "PASS" if ok else "FAIL", "volume back to %.6g of the original; %s" % (difference, " ".join(said)))
        finally:
            doc.Dispose()

    def threaded_hole(name):
        doc = Rhino.RhinoDoc.CreateHeadless(None)
        try:
            doc.ModelUnitSystem = Rhino.UnitSystem.Millimeters
            tolerance = 0.01
            block = rg.Box(rg.Plane.WorldXY, rg.Interval(-10, 10), rg.Interval(-10, 10), rg.Interval(0, 10)).ToBrep()
            started = time.time()
            cutter = shapes.iso_thread(rg.Point3d(0, 0, -1), rg.Point3d(0, 0, 11), 8.0, 1.25, True, 0.3, tolerance)
            bolt = shapes.iso_thread(rg.Point3d(30, 0, 0), rg.Point3d(30, 0, 15), 8.0, 1.25, False, 0.3, tolerance)
            cut = rg.Brep.CreateBooleanDifference(block, cutter, tolerance)
            seconds = time.time() - started
            problems = []
            if not cut or len(cut) != 1 or not cut[0].IsSolid or not cut[0].IsValid:
                problems.append("the block with the hole is not one valid closed solid")
            width = cutter.GetBoundingBox(True).Max.X - cutter.GetBoundingBox(True).Min.X
            if abs(width - 8.3) > 0.01:
                problems.append("the cutter is %.3f across, not 8.3" % width)
            width = bolt.GetBoundingBox(True).Max.X - bolt.GetBoundingBox(True).Min.X
            if abs(width - 7.7) > 0.01:
                problems.append("the bolt is %.3f across, not 7.7" % width)
            check(name, "FAIL" if problems else "PASS", "; ".join(problems) or "in %.1f s" % seconds)
        finally:
            doc.Dispose()

    def slanted(name):
        a = rg.Point3d(0.1, 0.2, 0.3)
        b = rg.Point3d(0.5, 0.4, 0.9)
        mm = 1 / 25.4
        bolt = shapes.iso_thread(a, b, 8 * mm, 1.25 * mm, False, 0.3 * mm, 0.001)
        direction = b - a
        direction.Unitize()
        along = [(v.Location - a) * direction for v in bolt.Vertices]
        length = a.DistanceTo(b)
        ok = bolt.IsValid and bolt.IsSolid and abs(min(along)) < 0.001 and abs(max(along) - length) < 0.001
        check(name, "PASS" if ok else "FAIL", "ends at %.5f and %.5f of %.5f" % (min(along), max(along), length))

    def guard(name):
        # The driver runs main() when it is read; without a session it only writes a line.
        os.environ["_LIST_MODELING_RESOLVE_SESSION"] = os.path.join(tool, "no-such-session-folder")
        sys.modules.pop("resolve_report", None)
        import resolve_report as driver
        commands = driver.plugin_commands()
        context = driver.Context(None)
        if commands:
            sample = sorted(commands)[0]
            try:
                context.command(None, "_-" + sample)
                check(name, "FAIL", "a command of a plug-in that does not ship with Rhino was not refused")
                return
            except driver.Refused as refused:
                if "comes from a plug-in" not in str(refused):
                    check(name, "FAIL", str(refused))
                    return
        # A command of Rhino itself passes the guard and reaches the next check, the document.
        try:
            context.command(None, "_-Box 0,0,0 1,1,1 1")
        except driver.Refused as refused:
            check(name, "FAIL", "a command of Rhino was refused: %s" % refused)
            return
        except AttributeError:
            pass
        if commands:
            check(name, "PASS", "%d plug-in commands refused, a command of Rhino let through" % len(commands))
        else:
            check(name, "SKIP", "no installed plug-in outside Rhino's own, so nothing to refuse")

    def names(name, file_name):
        path = os.path.join(tool, "prompts", file_name)
        if not os.path.exists(path):
            check(name, "SKIP", "prompts/%s is not there" % file_name)
            return
        with open(path, "r", encoding="utf-8") as handle:
            text = handle.read()
        found = sorted(set(m.rstrip(".") for m in re.findall(r"\bRhino(?:\.[A-Za-z_][A-Za-z0-9_]*)+\.?", text)))
        missing = []
        for full in found:
            parts = full.split(".")
            target = Rhino
            for part in parts[1:]:
                try:
                    target = getattr(target, part)
                except Exception:
                    target = None
                    break
            if target is None:
                missing.append(full)
        check(name, "FAIL" if missing else "PASS",
              ("not in RhinoCommon: " + ", ".join(missing)) if missing else "%d names" % len(found))

    run("close_opening: the stand-in mount's top tab comes off, the arch made again", tab_off)
    run("close_opening: a hole drilled through the arch is filled as it was", hole_filled)
    run("thread: an M8 x 1.25 threaded hole cut into a 20 mm block, and its bolt", threaded_hole)
    run("thread: along a slanted axis in an inch model, ending on its two points", slanted)
    run("the guard: a command of a plug-in is refused, a command of Rhino is not", guard)
    run("the AI texts: every Rhino. name in prompts/resolve.md exists", lambda n: names(n, "resolve.md"))
    run("the AI texts: every Rhino. name in prompts/procedures.md exists", lambda n: names(n, "procedures.md"))


def write_report(path, report):
    part = path + ".part"
    with open(part, "w", encoding="utf-8") as handle:
        handle.write(json.dumps(report, indent=1))
    if os.path.exists(path):
        os.remove(path)
    os.rename(part, path)


request = {}
problem = ""
started = time.time()
try:
    with open(os.environ[REQUEST_VARIABLE], "r", encoding="utf-8-sig") as handle:
        request = json.load(handle)
    main(request)
except Exception:
    problem = traceback.format_exc()
try:
    write_report(request["report"], {
        "checks": CHECKS,
        "problem": problem,
        "seconds": round(time.time() - started, 1),
        "rhino": str(Rhino.RhinoApp.Version),
    })
except Exception:
    Rhino.RhinoApp.WriteLine("The shapes check could not write its report.")
if request.get("close"):
    try:
        active = Rhino.RhinoDoc.ActiveDoc
        if active is not None:
            active.Modified = False
        Rhino.RhinoApp.Exit()
    except Exception:
        pass
