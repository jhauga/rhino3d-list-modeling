The shells are joined by two screws, high up on the posts. This script joins
a square block into each bottom corner of the hollow of both shells, four
blocks, and gives each a hole like the screw holes its shell already has: a
clearance hole through the front shell, a pilot hole in the back shell, on
one axis. No affected part is named, and none has to follow.

```python
def resolve(context):
    G = Rhino.Geometry
    housing = context.master
    tolerance = min(context.tolerance(housing), 0.001)
    units = context.units(housing)
    per_mm = Rhino.RhinoMath.UnitScale(Rhino.UnitSystem.Millimeters, housing.ModelUnitSystem)

    side = 7.6 * per_mm     # the block is square, seen from the front
    sink = 0.75 * per_mm    # how far a block reaches into the walls it is joined to
    margin = 1.0 * per_mm   # how far a cutter passes an open end

    def tight(face):
        return face.DuplicateFace(False).GetBoundingBox(True)

    def inside_face(brep, direction):
        # Where the largest flat face stands whose outside points along `direction`, leaving
        # out the faces on the box of the solid: those are its outside. The face of a wall
        # toward the hollow points away from that wall.
        box = brep.GetBoundingBox(True)
        best = None
        for face in brep.Faces:
            found, plane = face.TryGetPlane(tolerance)
            if not found:
                continue
            normal = -plane.Normal if face.OrientationIsReversed else plane.Normal
            if normal * direction < 0.999:
                continue
            at = plane.Origin.X * abs(direction.X) + plane.Origin.Y * abs(direction.Y) + plane.Origin.Z * abs(direction.Z)
            low = box.Min.X * abs(direction.X) + box.Min.Y * abs(direction.Y) + box.Min.Z * abs(direction.Z)
            high = box.Max.X * abs(direction.X) + box.Max.Y * abs(direction.Y) + box.Max.Z * abs(direction.Z)
            if abs(at - low) < tolerance or abs(at - high) < tolerance:
                continue
            area = G.AreaMassProperties.Compute(face.DuplicateFace(False)).Area
            if best is None or area > best[0]:
                best = (area, at)
        if best is None:
            context.cannot("a wall of the hollow was not found")
        return best[1]

    def screw_hole(brep):
        # The narrowest round hole along y: (radius, low y, high y, open at low y, open at high y).
        best = None
        for face in brep.Faces:
            found, cylinder = face.TryGetCylinder(tolerance)
            if not found or abs(cylinder.Axis.Y) < 0.999:
                continue
            u = face.Domain(0).Mid
            v = face.Domain(1).Mid
            away = face.PointAt(u, v) - cylinder.Center
            away = away - cylinder.Axis * (away * cylinder.Axis)
            if face.NormalAt(u, v) * away > 0:
                continue
            if best is None or cylinder.Radius < best[0] - tolerance:
                box = tight(face)
                x = cylinder.Center.X
                z = cylinder.Center.Z
                open_low = not brep.IsPointInside(G.Point3d(x, box.Min.Y - tolerance * 5, z), tolerance, False)
                open_high = not brep.IsPointInside(G.Point3d(x, box.Max.Y + tolerance * 5, z), tolerance, False)
                best = (cylinder.Radius, box.Min.Y, box.Max.Y, open_low, open_high)
        if best is None:
            context.cannot("no screw hole was found to copy")
        return best

    shells = [item for item in context.objects(housing)
              if isinstance(item.Geometry, G.Brep) and item.Geometry.IsSolid and context.layer_of(housing, item).endswith("-shell")]
    if len(shells) != 2:
        context.cannot("expected the front and the back shell of the housing, found %d shells" % len(shells))

    volume_before = 0.0
    volume_after = 0.0
    for item in shells:
        brep = item.Geometry.DuplicateBrep()
        volume_before += G.VolumeMassProperties.Compute(brep).Volume
        box = brep.GetBoundingBox(True)
        front = context.layer_of(housing, item).endswith("front-shell")
        radius, hole_low, hole_high, open_low, open_high = screw_hole(brep)

        right = inside_face(brep, -G.Vector3d.XAxis)   # the wall at high x, seen from the hollow
        left = inside_face(brep, G.Vector3d.XAxis)
        floor = inside_face(brep, G.Vector3d.ZAxis)
        # The wall the hollow ends at, and the open side where the two shells meet.
        if front:
            wall = inside_face(brep, G.Vector3d.YAxis)
            span = G.Interval(wall - sink, box.Max.Y)
        else:
            wall = inside_face(brep, -G.Vector3d.YAxis)
            span = G.Interval(box.Min.Y, wall + sink)

        blocks = []
        axes = []
        for inner, toward in ((left, 1.0), (right, -1.0)):
            across = G.Interval(min(inner - toward * sink, inner + toward * side), max(inner - toward * sink, inner + toward * side))
            blocks.append(G.Box(G.Plane.WorldXY, across, span, G.Interval(floor - sink, floor + side)).ToBrep())
            axes.append((inner + toward * side / 2.0, floor + side / 2.0))
        joined = G.Brep.CreateBooleanUnion([brep] + blocks, tolerance)
        if joined is None or len(joined) != 1:
            context.cannot("the corner blocks did not join %s" % (item.Name or "a shell"))
        brep = joined[0]

        start = hole_low - (margin if open_low else 0.0)
        end = hole_high + (margin if open_high else 0.0)
        for x, z in axes:
            cutter = G.Cylinder(G.Circle(G.Plane(G.Point3d(x, start, z), G.Vector3d.YAxis), radius), end - start).ToBrep(True, True)
            cut = G.Brep.CreateBooleanDifference(brep, cutter, tolerance)
            if cut is None or len(cut) != 1:
                context.cannot("the hole of a corner block of %s could not be cut" % (item.Name or "a shell"))
            brep = cut[0]
        if not brep.IsValid or not brep.IsSolid:
            context.cannot("%s is open or not valid with its corner blocks" % (item.Name or "a shell"))
        if not housing.Objects.Replace(item.Id, brep):
            context.cannot("%s could not be put back" % (item.Name or "a shell"))
        volume_after += G.VolumeMassProperties.Compute(brep).Volume
        context.say("Housing, %s: joined a block of %.3f x %.3f %s into each bottom corner of the hollow, from y %.4f to %.4f, each with a hole of %.4f across like the screw holes of this shell (%s), at x %.4f and %.4f, z %.4f." % (item.Name, side, side, units, round(span.Min, 4) + 0.0, round(span.Max, 4) + 0.0, 2.0 * radius, "through" if open_low and open_high else "%.4f deep" % (hole_high - hole_low), axes[0][0], axes[1][0], axes[0][1]))

    context.say("Housing: the holes of the front and the back blocks share their axes, so two more screws join the shells at the bottom. The shells gained %.4f cubic %s." % (volume_after - volume_before, units))
```
