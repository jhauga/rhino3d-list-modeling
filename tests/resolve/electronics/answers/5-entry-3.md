The report gives no process, so the joint follows the FDM rule of the Threads
section of the fit text: a thread under M5 does not print, so the part that
holds the thread gets the pilot hole of a thread-forming screw. The clearance
holes of the front shell are 0.096 across, which is the clearance hole of an
M2 screw. This script makes each hole that takes the thread the pilot hole of
a thread-forming M2 screw, 1.75 mm across, and leaves driving the screws as a
step for a person. No other part has to follow.

```python
def resolve(context):
    G = Rhino.Geometry
    housing = context.master
    tolerance = min(context.tolerance(housing), 0.001)
    units = context.units(housing)
    per_mm = Rhino.RhinoMath.UnitScale(Rhino.UnitSystem.Millimeters, housing.ModelUnitSystem)

    pilot = 1.75 * per_mm       # across, for a thread-forming M2 screw (1.7 to 1.8 mm)
    pilot_band = (1.7 * per_mm - tolerance, 1.8 * per_mm + tolerance)
    clearance_low = 1.9 * per_mm  # a hole wider than this lets an M2 screw pass
    margin = 1.0 * per_mm       # how far a cutter passes an open end
    deeper = 0.25 * per_mm      # how far it passes a closed end, so no face lies on a face

    def tight(face):
        return face.DuplicateFace(False).GetBoundingBox(True)

    def holes_along_y(brep):
        # The round holes that run along y, each once: [radius, x, z, low y, high y].
        holes = []
        for face in brep.Faces:
            found, cylinder = face.TryGetCylinder(tolerance)
            if not found or abs(cylinder.Axis.Y) < 0.999:
                continue
            u = face.Domain(0).Mid
            v = face.Domain(1).Mid
            away = face.PointAt(u, v) - cylinder.Center
            away = away - cylinder.Axis * (away * cylinder.Axis)
            if face.NormalAt(u, v) * away > 0:
                continue  # the outside of a post, not a hole
            box = tight(face)
            for hole in holes:
                if abs(hole[0] - cylinder.Radius) < tolerance and abs(hole[1] - cylinder.Center.X) < tolerance and abs(hole[2] - cylinder.Center.Z) < tolerance:
                    hole[3] = min(hole[3], box.Min.Y)
                    hole[4] = max(hole[4], box.Max.Y)
                    break
            else:
                holes.append([cylinder.Radius, cylinder.Center.X, cylinder.Center.Z, box.Min.Y, box.Max.Y])
        return holes

    changed = []
    kept = []
    for item in context.objects(housing):
        if not isinstance(item.Geometry, G.Brep) or not item.Geometry.IsSolid:
            continue
        brep = item.Geometry.DuplicateBrep()
        cut_here = 0
        for radius, x, z, low, high in holes_along_y(brep):
            across = 2.0 * radius
            if across >= clearance_low:
                continue  # a clearance hole, or a hole for something else
            if pilot_band[0] <= across <= pilot_band[1]:
                kept.append((item.Name, across))
                continue
            # A cutter passes an open end by a margin and a closed end by a little.
            open_low = not brep.IsPointInside(G.Point3d(x, low - deeper / 2.0, z), tolerance, False)
            open_high = not brep.IsPointInside(G.Point3d(x, high + deeper / 2.0, z), tolerance, False)
            start = low - (margin if open_low else deeper)
            end = high + (margin if open_high else deeper)
            cutter = G.Cylinder(G.Circle(G.Plane(G.Point3d(x, start, z), G.Vector3d.YAxis), pilot / 2.0), end - start).ToBrep(True, True)
            cut = G.Brep.CreateBooleanDifference(brep, cutter, tolerance)
            if cut is None or len(cut) != 1 or not cut[0].IsValid or not cut[0].IsSolid:
                context.cannot("the pilot hole at x %.4f, z %.4f of %s could not be cut" % (x, z, item.Name or "a solid"))
            brep = cut[0]
            cut_here += 1
            depth = (high if open_high else end) - (low if open_low else start)
            changed.append((item.Name, x, z, across, depth, open_low and open_high))
        if cut_here > 0 and not housing.Objects.Replace(item.Id, brep):
            context.cannot("%s could not be put back" % (item.Name or "a solid"))

    if not changed:
        context.cannot("no hole that takes a thread was found in the housing")
    for name, x, z, across, depth, through in changed:
        context.say("Housing, %s: the hole at x %.4f, z %.4f was %.4f %s across. It is now %.4f (1.75 mm), the pilot hole of a thread-forming M2 screw, %s." % (name, x, z, across, units, pilot, "through" if through else "%.4f deep" % depth))
    if kept:
        context.say("Housing: %d holes are pilot holes already (%.4f %s across) and stay as they are. The clearance holes stay as they are." % (len(kept), kept[0][1], units))
    context.say("No other part follows: the holes stay where they are, and the screws are bought parts.")
    context.say("The joint: the report gives no process, so the FDM rule was taken. An M2 thread is under M5 and does not print, so each hole that holds it is the pilot hole of a thread-forming M2 screw.")
    context.hand_step("Drive a thread-forming M2 screw into each of the %d pilot holes to form its thread. For a resin print, a modeled thread could be cut instead: add - process: resin to the report and run this entry again." % len(changed))
```
