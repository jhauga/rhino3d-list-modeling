# -*- coding: utf-8 -*-
"""
Shapes for the scripts of "listModeling --resolve". rhino/resolve_report.py imports this
file from its own folder and offers its functions on the context a script gets:

    context.close_opening(brep, tolerance, removed=None)   close_opening below
    context.thread(start, end, diameter, pitch, ...)       iso_thread below

RhinoCommon only, Python 3 in Rhino 8. Nothing here opens a window, saves a file or asks
for anything.

iso_thread is the same text as the function of the same name in the 3d-printing skill's
scripts/rhino-thread.py, between the "thread" marker lines. A tool test compares them, so
change both together.
"""

import math

import Rhino.Geometry as rg
import System
from System.Collections.Generic import List


# --- thread: begin ---
def iso_thread(start, end, diameter, pitch, inside=False, clearance=0.0, tolerance=0.001):
    """An ISO metric thread (60-degree flanks, ISO 68-1 profile) as one closed solid
    from the point start to the point end, in the units of the numbers given.

    inside False: the outside of a bolt, crest diameter = diameter - clearance.
    inside True: the cutter of a threaded hole, crest diameter = diameter + clearance;
    subtract it from the part, and let it run past the part's faces.
    clearance is the diametral clearance this part takes (0.6 mm for a printed pair is
    0.3 on the bolt and 0.3 on the hole; a printed hole for a metal bolt takes it all).
    The thread is right-handed. It is swept over whole turns past both ends, then cut
    to length, so its ends are flat and clean. Returns a Brep, or raises ValueError.
    """
    start = rg.Point3d(start)
    end = rg.Point3d(end)
    axis = end - start
    length = axis.Length
    if diameter <= 0 or pitch <= 0 or length <= 2 * tolerance:
        raise ValueError("thread: the diameter, the pitch and the length must be more than 0")
    crest = diameter / 2.0 + (clearance / 2.0 if inside else -clearance / 2.0)
    depth = 0.625 * 0.8660254037844386 * pitch      # 5/8 H, H = 0.866 P
    root = crest - depth
    if root <= tolerance:
        raise ValueError("thread: the pitch is too coarse for the diameter")
    tan30 = math.tan(math.radians(30.0))
    crest_half = pitch / 16.0                       # crest flat P/8
    sink = 0.1 * pitch                              # the ridge reaches into the core
    root_half = 0.375 * pitch + sink * tan30        # flank carried down past the root
    # Build along +Z from z = 0, then move onto the axis from start to end.
    turns = int(math.ceil(length / pitch)) + 4
    z0 = -2.0 * pitch
    helix = rg.NurbsCurve.CreateSpiral(rg.Point3d(0, 0, z0), rg.Vector3d.ZAxis,
                                       rg.Point3d(root, 0, z0), pitch, turns, root, root)
    if helix is None:
        raise ValueError("thread: no helix")
    # Right-handed: seen from +Z the helix turns counterclockwise as it rises.
    t0 = helix.Domain.T0
    ahead = helix.PointAt(t0 + 0.01 * (helix.Domain.T1 - t0) / turns)
    if ahead.Y < 0:
        helix.Transform(rg.Transform.Mirror(rg.Plane.WorldZX))
    r_low = root - sink
    profile = rg.PolylineCurve([
        rg.Point3d(r_low, 0, z0 - root_half),
        rg.Point3d(crest, 0, z0 - crest_half),
        rg.Point3d(crest, 0, z0 + crest_half),
        rg.Point3d(r_low, 0, z0 + root_half),
        rg.Point3d(r_low, 0, z0 - root_half),
    ])
    sweep = rg.SweepOneRail()
    sweep.SweepTolerance = tolerance
    sweep.ClosedSweep = False
    sweep.SetRoadlikeUpDirection(rg.Vector3d.ZAxis)
    swept = sweep.PerformSweep(helix, profile)
    if not swept or len(swept) != 1:
        raise ValueError("thread: the sweep along the helix failed")
    ridge = swept[0].CapPlanarHoles(tolerance)
    if ridge is None or not ridge.IsSolid:
        raise ValueError("thread: the swept ridge could not be closed")
    if ridge.SolidOrientation == rg.BrepSolidOrientation.Inward:
        ridge.Flip()
    core_low, core_high = z0, z0 + (turns + 1) * pitch
    core = rg.Cylinder(rg.Circle(rg.Plane(rg.Point3d(0, 0, core_low), rg.Vector3d.ZAxis), root),
                       core_high - core_low).ToBrep(True, True)
    joined = rg.Brep.CreateBooleanUnion([core, ridge], tolerance)
    if not joined or len(joined) != 1:
        raise ValueError("thread: the ridge did not join the core")
    keep = rg.Cylinder(rg.Circle(rg.Plane.WorldXY, crest + pitch), length).ToBrep(True, True)
    cut = rg.Brep.CreateBooleanIntersection(joined[0], keep, tolerance)
    if not cut or len(cut) != 1:
        raise ValueError("thread: the thread could not be cut to length")
    solid = cut[0]
    solid.Transform(rg.Transform.PlaneToPlane(rg.Plane.WorldXY, rg.Plane(start, axis)))
    if not solid.IsValid or not solid.IsSolid:
        raise ValueError("thread: the result is not one valid closed solid")
    return solid
# --- thread: end ---


# ---- close_opening ---------------------------------------------------------------------------
#
# Tried in Rhino 8.38 on a mount's arched shell and its housing (see the rhino3d-modeling
# skill, references/changing-solids.md): a tab taken off an arch came back exact with its
# notched faces rebuilt from their surfaces and the flat back capped; a hole through the
# arch closed exactly with RemoveHoles of its own two loops; an edge surface and a patch
# are only near the surface they stand in for.

CORNER_DEGREES = 10.0


def _brep_list(items):
    out = List[rg.Brep]()
    for item in items:
        out.Add(item)
    return out


def _join(pieces, tolerance):
    joined = rg.Brep.JoinBreps(_brep_list(pieces), tolerance)
    return list(joined) if joined else []


def _one_face_breps(items):
    """Single-face breps of what was given: faces (BrepFace), or breps, face by face."""
    out = []
    for item in items or []:
        if isinstance(item, rg.BrepFace):
            out.append(item.DuplicateFace(False))
        elif isinstance(item, rg.Brep):
            for face in item.Faces:
                out.append(face.DuplicateFace(False))
    return [b for b in out if b is not None and b.Faces.Count == 1]


def _loop_points(face, count):
    curve = face.OuterLoop.To3dCurve()
    return [curve.PointAt(t) for t in curve.DivideByCount(count, True)]


def _on_surface(surface, points, tolerance):
    for point in points:
        ok, u, v = surface.ClosestPoint(point)
        if not ok or surface.PointAt(u, v).DistanceTo(point) > tolerance:
            return False
    return True


def _rebuilt_faces(removed, tolerance, note):
    """The curved faces that were taken out, each made again from its own surface over the
    box of its outer loop in the surface's parameters, without the notch a feature cut into
    it. Faces that lie on one surface (a fillet a tab split in two) become one face."""
    curved = [b for b in _one_face_breps(removed) if not b.Faces[0].IsPlanar(tolerance)]
    groups = []
    for brep in curved:
        for group in groups:
            if _on_surface(group[0].Faces[0].UnderlyingSurface(), _loop_points(brep.Faces[0], 12), tolerance):
                group.append(brep)
                break
        else:
            groups.append([brep])
    out = []
    for group in groups:
        surface = group[0].Faces[0].UnderlyingSurface()
        us, vs = [], []
        for brep in group:
            for point in _loop_points(brep.Faces[0], 64):
                ok, u, v = surface.ClosestPoint(point)
                if ok:
                    us.append(u)
                    vs.append(v)
        if not us:
            continue
        du, dv = surface.Domain(0), surface.Domain(1)
        trimmed = surface.Trim(rg.Interval(max(min(us), du.Min), min(max(us), du.Max)),
                               rg.Interval(max(min(vs), dv.Min), min(max(vs), dv.Max)))
        face = trimmed.ToBrep() if trimmed is not None else None
        if face is None:
            note("close_opening: a curved face that was taken out could not be made again from its surface.")
            continue
        out.append(face)
        note("close_opening: %d curved face%s made again from %s own surface, without the notch."
             % (len(group), "" if len(group) == 1 else "s", "its" if len(group) == 1 else "their"))
    return out


def _hole_loops(brep):
    """Inner loops of the faces whose edges are naked: holes whose own faces were taken out."""
    loops = List[rg.ComponentIndex]()
    for loop in brep.Loops:
        if loop.LoopType != rg.BrepLoopType.Inner:
            continue
        if any(trim.Edge is not None and trim.Edge.Valence == rg.EdgeAdjacency.Naked for trim in loop.Trims):
            loops.Add(loop.ComponentIndex())
    return loops


def _open_loops(brep, tolerance):
    curves = [edge.DuplicateCurve() for edge in brep.Edges if edge.Valence == rg.EdgeAdjacency.Naked]
    if not curves:
        return []
    joined = rg.Curve.JoinCurves(curves, tolerance)
    return list(joined) if joined else []


def _sides(loop, tolerance):
    """The sides of a closed loop: its pieces between the corners where it turns."""
    segments = list(loop.DuplicateSegments() or []) or [loop]
    limit = math.radians(CORNER_DEGREES)
    sides = [[segments[0]]]
    for segment in segments[1:]:
        if rg.Vector3d.VectorAngle(sides[-1][-1].TangentAtEnd, segment.TangentAtStart) < limit:
            sides[-1].append(segment)
        else:
            sides.append([segment])
    if len(sides) > 1 and rg.Vector3d.VectorAngle(sides[-1][-1].TangentAtEnd, sides[0][0].TangentAtStart) < limit:
        sides[0] = sides.pop() + sides[0]
    out = []
    for side in sides:
        joined = rg.Curve.JoinCurves(side, tolerance)
        if not joined or len(joined) != 1:
            return None
        out.append(joined[0])
    return out


def _on_loop(brep, loop, tolerance):
    """True when every edge of a piece lies on the loop."""
    for edge in brep.Edges:
        point = edge.PointAt(edge.Domain.Mid)
        ok, t = loop.ClosestPoint(point)
        if not ok or loop.PointAt(t).DistanceTo(point) > tolerance:
            return False
    return True


def _surface_piece(brep, loop, tolerance):
    """A piece of the surface of a face beside the opening, cut out by the loop, when the
    whole loop lies on that surface."""
    seen = set()
    points = [loop.PointAt(t) for t in loop.DivideByCount(48, True)]
    for edge in brep.Edges:
        if edge.Valence != rg.EdgeAdjacency.Naked:
            continue
        index = int(list(edge.AdjacentFaces())[0])
        if index in seen:
            continue
        seen.add(index)
        face = brep.Faces[index]
        if face.IsPlanar(tolerance):
            continue
        surface = face.UnderlyingSurface()
        if not _on_surface(surface, points, tolerance):
            continue
        whole = rg.Brep.CreateFromSurface(surface)
        if whole is None:
            continue
        cutters = List[rg.Curve]()
        cutters.Add(loop)
        split = whole.Faces[0].Split(cutters, tolerance)
        if split is None:
            continue
        for piece_face in split.Faces:
            piece = piece_face.DuplicateFace(False)
            if piece is not None and _on_loop(piece, loop, 10 * tolerance):
                return piece
    return None


def _cap(brep, loop, tolerance, note):
    """One surface for one opening, the closest way first."""
    if loop.IsClosed:
        for factor in (1, 10):
            if loop.IsPlanar(factor * tolerance):
                made = rg.Brep.CreatePlanarBreps(loop, factor * tolerance)
                if made and len(made) == 1:
                    note("close_opening: a flat opening closed with a flat face%s."
                         % ("" if factor == 1 else " (flat within %g)" % (factor * tolerance)))
                    return made[0]
        try:
            piece = _surface_piece(brep, loop, tolerance)
        except Exception:
            piece = None
        if piece is not None:
            note("close_opening: an opening closed with the surface of the face beside it.")
            return piece
    sides = _sides(loop, tolerance)
    if sides is not None and 2 <= len(sides) <= 4:
        made = rg.Brep.CreateEdgeSurface(sides)
        if made is not None:
            note("close_opening: an opening of %d sides closed with an edge surface. It follows its edges, "
                 "not the surface it stands in for: check it." % len(sides))
            return made
    geometry = List[rg.GeometryBase]()
    geometry.Add(loop)
    made = rg.Brep.CreatePatch(geometry, 12, 12, tolerance)
    if made is not None:
        note("close_opening: an opening closed with a patch, which is only near the surface it stands in "
             "for: check it, or take the feature off another way.")
    return made


def close_opening(brep, tolerance, removed=None, say=None):
    """Closes the openings of a solid whose faces were taken out, and gives back one valid
    closed solid, or None.

    brep: the faces that are kept (brep.DuplicateSubBrep of their indices).
    tolerance: the model's absolute tolerance.
    removed: the faces that were taken out (BrepFace items of the old solid, or breps), when
    they include faces a feature notched: a curved one is made again from its own surface
    without the notch (the arch under a tab); flat ones are left to a flat face.
    say: a function that takes a line, such as context.say; it is told which way closed
    each opening.

    The ways, for each opening: a hole whose faces were taken out is closed in its face
    (RemoveHoles of its own loops); a flat opening gets a flat face; an opening that lies on
    the surface of a face beside it gets a piece of that surface; an opening of two to four
    sides gets an edge surface; any other a patch. Then it joins and turns the solid
    outward. It changes no face that was kept: flat faces that lie in one plane are left as
    they are (brep.MergeCoplanarFaces(tolerance) merges them, when that is wanted).
    """
    def tell(lines):
        if say is not None:
            for line in lines:
                say(line)

    if brep is None:
        return None
    tolerance = float(tolerance)
    first = []
    rebuilt = _rebuilt_faces(removed, tolerance, first.append)
    result = None
    for join_tolerance in (tolerance, 10 * tolerance):
        notes = list(first)
        joined = _join([brep.DuplicateBrep()] + [face.DuplicateBrep() for face in rebuilt], join_tolerance)
        if len(joined) != 1:
            continue
        current = joined[0]
        for _ in range(4):
            if current.IsSolid:
                break
            holes = _hole_loops(current)
            if holes.Count > 0:
                closed = current.RemoveHoles(holes, tolerance)
                if closed is not None:
                    notes.append("close_opening: %d hole%s closed in %s face (RemoveHoles)."
                                 % (holes.Count, "" if holes.Count == 1 else "s", "its" if holes.Count == 1 else "their"))
                    current = closed
                    continue
            caps = []
            for loop in _open_loops(current, join_tolerance):
                cap = _cap(current, loop, tolerance, notes.append)
                if cap is None:
                    caps = None
                    break
                caps.append(cap)
            if not caps:
                break
            joined = _join([current] + caps, join_tolerance)
            if len(joined) != 1:
                break
            current = joined[0]
        if current.IsSolid:
            result = current
            if join_tolerance > tolerance:
                notes.append("close_opening: joined at %g, ten times the tolerance." % join_tolerance)
            break
    if result is None:
        tell(first + ["close_opening: the openings did not close into one solid."])
        return None
    note = notes.append
    if result.SolidOrientation == rg.BrepSolidOrientation.Inward:
        result.Flip()
    if not (result.IsValid and result.IsSolid):
        note("close_opening: the result is not one valid closed solid.")
        tell(notes)
        return None
    # An edge that was loose before (a part can come in that way) is not this call's doing.
    before = max([edge.Tolerance for edge in brep.Edges] + [0.0])
    loosest = max([edge.Tolerance for edge in result.Edges] + [0.0])
    if loosest > max(tolerance, before):
        note("close_opening: an edge of the result is up to %.6g off its faces (tolerance %g)." % (loosest, tolerance))
    tell(notes)
    return result
