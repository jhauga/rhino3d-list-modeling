The motherboard rests on the ends of the four standoffs, with the controller
board and the power converter on its far side, and their pins point at the
display. The standoffs stand on the front wall, so making them longer pushes
the motherboard away from the display. The entry gives no number: this script
adds 0.05 inches, which the room behind the boards allows, and moves the
motherboard and the two boards on it in the assembly by the same. No other
part has to change.

```python
def resolve(context):
    G = Rhino.Geometry
    housing = context.master
    tolerance = min(context.tolerance(housing), 0.001)
    units = context.units(housing)
    per_mm = Rhino.RhinoMath.UnitScale(Rhino.UnitSystem.Millimeters, housing.ModelUnitSystem)
    extend = 1.27 * per_mm
    riders = ("esp32.3dm", "buckBoostConverter.3dm")

    def box_of(doc):
        box = G.BoundingBox.Unset
        for item in context.objects(doc):
            box.Union(item.Geometry.GetBoundingBox(True))
        return box

    def moved(box, xform):
        return G.BoundingBox([xform * corner for corner in box.GetCorners()])

    assembly = context.assembly
    in_assembly = context.placement("housing.3dm")
    found, to_housing = in_assembly.TryGetInverse()
    if not found:
        context.cannot("the place of the housing in the assembly could not be turned around")

    # ---- what is where, in the coordinates of the housing ------------------------
    boards = [item for item in context.objects(assembly) if item.Name == "Motherboard"]
    if len(boards) != 1:
        context.cannot("the motherboard was not found in the assembly")
    board = moved(boards[0].Geometry.GetBoundingBox(True), to_housing)
    display = moved(box_of(context.look("lcd.3dm")), to_housing * context.placement("lcd.3dm"))
    carried = G.BoundingBox.Unset
    for name in riders:
        carried.Union(moved(box_of(context.look(name)), to_housing * context.placement(name)))

    standoffs = [item for item in context.objects(housing)
                 if isinstance(item.Geometry, G.Brep) and item.Geometry.IsSolid and context.layer_of(housing, item).endswith("standoffs")]
    if len(standoffs) == 0:
        context.cannot("the standoffs of the motherboard were not found in the housing")

    # The free end of a standoff is the one at the motherboard. Away from the display is
    # the way from its foot to that end.
    first = standoffs[0].Geometry.GetBoundingBox(True)
    away = 1.0 if abs(first.Max.Y - board.Center.Y) < abs(first.Min.Y - board.Center.Y) else -1.0
    # The inside of the wall behind the boards: the largest flat face of a shell that faces
    # them and lies past them. The floor of a blind hole faces them too, and is small.
    largest = None
    for item in context.objects(housing):
        if not isinstance(item.Geometry, G.Brep) or not context.layer_of(housing, item).endswith("-shell"):
            continue
        for face in item.Geometry.Faces:
            found, plane = face.TryGetPlane(tolerance)
            if not found:
                continue
            normal = -plane.Normal if face.OrientationIsReversed else plane.Normal
            if normal.Y * away > -0.999 or (plane.Origin.Y - carried.Center.Y) * away <= 0:
                continue
            area = G.AreaMassProperties.Compute(face.DuplicateFace(False)).Area
            if largest is None or area > largest[0]:
                largest = (area, plane.Origin.Y)
    if largest is None:
        context.cannot("the wall behind the boards was not found")
    wall = largest[1]
    room = (wall - (carried.Max.Y if away > 0 else carried.Min.Y)) * away
    gap = ((carried.Min.Y if away > 0 else carried.Max.Y) - (display.Max.Y if away > 0 else display.Min.Y)) * away
    if room - extend < tolerance:
        context.cannot("the boards have %.4f %s of room behind them, less than the %.4f the standoffs would grow" % (room, units, extend))

    # ---- the housing: each standoff is stretched from its foot --------------------
    for item in standoffs:
        brep = item.Geometry.DuplicateBrep()
        box = brep.GetBoundingBox(True)
        foot = box.Min.Y if away > 0 else box.Max.Y
        length = box.Max.Y - box.Min.Y
        stretch = G.Transform.Scale(G.Plane(G.Point3d(0.0, foot, 0.0), G.Vector3d.XAxis, G.Vector3d.YAxis), 1.0, (length + extend) / length, 1.0)
        if not brep.Transform(stretch) or not brep.IsValid or not brep.IsSolid:
            context.cannot("a standoff could not be made longer")
        if not housing.Objects.Replace(item.Id, brep):
            context.cannot("a standoff could not be put back")
    after = housing.Objects.FindId(standoffs[0].Id).Geometry.GetBoundingBox(True)
    context.say("Housing: made the %d standoffs of the motherboard %.4f %s longer, away from the display: each was %.4f long and is now %.4f, from y %.4f to %.4f. Their holes grew with them." % (len(standoffs), extend, units, first.Max.Y - first.Min.Y, after.Max.Y - after.Min.Y, after.Min.Y, after.Max.Y))

    # ---- the assembly: the motherboard and what stands on it follow ---------------
    step = in_assembly * G.Vector3d(0.0, away * extend, 0.0)
    push = G.Transform.Translation(step)
    count = 0
    for item in context.objects(assembly):
        if isinstance(item, Rhino.DocObjects.InstanceObject):
            source = str(item.InstanceDefinition.SourceArchive or item.InstanceDefinition.Name).lower()
            rides = any(source.endswith(name.lower()) for name in riders)
        else:
            rides = item.Name == "Motherboard"
        if not rides:
            continue
        if assembly.Objects.Transform(item.Id, push, True) == System.Guid.Empty:
            context.cannot("%s could not be moved in the assembly" % (item.Name or "a part"))
        count += 1
    if count != len(riders) + 1:
        context.cannot("expected to move the motherboard and %d boards on it, found %d things" % (len(riders), count))
    context.say("Assembly: moved the motherboard, the controller board and the power converter by %.4f %s with the ends of the standoffs. The gap between their pins and the display was %.4f and is now %.4f; behind them %.4f is left to the back wall, was %.4f." % (extend, units, gap, gap + extend, room - extend, room))
    context.say("No other part changes: the display, the battery holder and the mount stay where they are.")
```
