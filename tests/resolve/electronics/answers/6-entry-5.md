The slide switch takes the place of the button, turned the same way, with
the tip of its handle where the tip of the button's plunger was. This script
reads the sizes of both from their models, cuts a slot for the handle through
the front wall and a pocket for the body of the switch behind it, swaps the
part in the assembly, makes a small circuit board that sits on the pins of
the switch, and lays two mock wires on the circuit board.

```python
def resolve(context):
    G = Rhino.Geometry
    housing = context.master
    tolerance = min(context.tolerance(housing), 0.001)
    units = context.units(housing)
    per_mm = Rhino.RhinoMath.UnitScale(Rhino.UnitSystem.Millimeters, housing.ModelUnitSystem)
    fit = 0.25 * per_mm     # the clearance on each side of the switch
    margin = 1.0 * per_mm   # how far a cutter passes an open end

    def box_of(doc, wanted=None):
        box = G.BoundingBox.Unset
        for item in context.objects(doc):
            if wanted is None or wanted(context.layer_of(doc, item)):
                box.Union(item.Geometry.GetBoundingBox(True))
        if not box.IsValid:
            context.cannot("a part of a model that this change needs was not found")
        return box

    def moved(box, xform):
        return G.BoundingBox([xform * corner for corner in box.GetCorners()])

    def cut(brep, cutter, what):
        result = G.Brep.CreateBooleanDifference(brep, cutter, tolerance)
        if result is None or len(result) != 1 or not result[0].IsValid or not result[0].IsSolid:
            context.cannot("%s could not be cut" % what)
        return result[0]

    # ---- the two components, each in its own coordinates ------------------------
    switch = context.look("miniMicroSlideSwitch.3dm")
    button = context.look("button.3dm")
    body = box_of(switch, lambda layer: layer.endswith("Housing"))
    handle = box_of(switch, lambda layer: layer.endswith("Actuator"))
    pins = [item.Geometry.GetBoundingBox(True) for item in context.objects(switch) if context.layer_of(switch, item).endswith("Pins")]
    if len(pins) < 2:
        context.cannot("the pins of the switch were not found")
    pins.sort(key=lambda box: box.Center.X)

    # The switch stands where the button stood, pushed back along its own z until the tip
    # of its handle is where the tip of the plunger was.
    shift = G.Transform.Translation(0.0, 0.0, box_of(button).Max.Z - box_of(switch).Max.Z)
    found, to_housing = context.placement("housing.3dm").TryGetInverse()
    if not found:
        context.cannot("the place of the housing in the assembly could not be turned around")
    button_seat = to_housing * context.placement("button.3dm")
    seat = button_seat * shift          # from the switch to the housing
    found, to_switch = seat.TryGetInverse()
    if not found:
        context.cannot("the place of the switch could not be turned around")

    # ---- the housing: a slot for the handle, a pocket for the body ---------------
    shells = [item for item in context.objects(housing)
              if isinstance(item.Geometry, G.Brep) and item.Geometry.IsSolid and context.layer_of(housing, item).endswith("-shell")]
    axis = button_seat * G.Point3d(0.0, 0.0, 0.0)
    wall = None
    for item in shells:
        box = item.Geometry.GetBoundingBox(True)
        box.Inflate(tolerance)
        if box.Contains(axis):
            wall = item
    if wall is None:
        context.cannot("the shell that holds the button was not found")
    brep = wall.Geometry.DuplicateBrep()

    # The round hole the button looked through: the slot has to take it in whole.
    old_radius = 0.0
    out = seat * G.Vector3d.ZAxis
    for face in brep.Faces:
        found, cylinder = face.TryGetCylinder(tolerance)
        if not found or abs(cylinder.Axis * out) < 0.999:
            continue
        off = cylinder.Center - axis
        off = off - out * (off * out)
        if off.Length < 10 * tolerance:
            old_radius = max(old_radius, cylinder.Radius)

    # Both cutters are drawn in the coordinates of the switch and then set into the housing.
    reach = max(abs(handle.Min.X - body.Center.X), abs(handle.Max.X - body.Center.X)) + fit
    half = max((handle.Max.Y - handle.Min.Y) / 2.0, old_radius) + fit
    front = moved(brep.GetBoundingBox(True), to_switch).Max.Z
    slot = G.Box(G.Plane.WorldXY,
                 G.Interval(body.Center.X - reach, body.Center.X + reach),
                 G.Interval(handle.Center.Y - half, handle.Center.Y + half),
                 G.Interval(body.Max.Z, front + margin)).ToBrep()
    pocket = G.Box(G.Plane.WorldXY,
                   G.Interval(body.Min.X - fit, body.Max.X + fit),
                   G.Interval(body.Min.Y - fit, body.Max.Y + fit),
                   G.Interval(body.Min.Z - margin, body.Max.Z + fit)).ToBrep()
    slot.Transform(seat)
    pocket.Transform(seat)
    volume_before = G.VolumeMassProperties.Compute(brep).Volume
    brep = cut(brep, pocket, "the pocket for the body of the switch")
    brep = cut(brep, slot, "the slot for the handle of the switch")
    if not housing.Objects.Replace(wall.Id, brep):
        context.cannot("%s could not be put back" % (wall.Name or "the shell"))
    context.say("Housing, %s: cut a slot of %.4f x %.4f %s through the front wall where the round hole of the button was (%.4f across), so the handle can slide, and a pocket of %.4f x %.4f for the body of the switch behind it, with %.4f clearance on each side. The shell lost %.4f cubic %s." % (wall.Name, 2.0 * reach, 2.0 * half, units, 2.0 * old_radius, body.Max.X - body.Min.X + 2.0 * fit, body.Max.Y - body.Min.Y + 2.0 * fit, fit, volume_before - G.VolumeMassProperties.Compute(brep).Volume, units))

    # ---- the assembly: the switch for the button ---------------------------------
    context.replace("button.3dm", "miniMicroSlideSwitch.3dm", adjust=shift, layer="Assembly::Slide Switch", label="Slide Switch")
    context.say("Assembly: the slide switch takes the place of the button, turned the same way and set back by %.4f %s, so the tip of its handle is where the tip of the plunger was." % (-shift.M23, units))

    # ---- the new small circuit board, on the pins of the switch ------------------
    circuit = context.part("circuitBoard.3dm")
    plate = box_of(circuit, lambda layer: layer.endswith("board"))
    thickness = plate.Max.Z - plate.Min.Z
    length = body.Max.X - body.Min.X + 6.4 * per_mm
    width = body.Max.Y - body.Min.Y + 4.0 * per_mm
    small = context.new_part("smallCircuitBoard")
    board = G.Box(G.Plane.WorldXY, G.Interval(-length / 2.0, length / 2.0), G.Interval(-width / 2.0, width / 2.0), G.Interval(0.0, thickness)).ToBrep()
    for pin in pins:
        radius = max(pin.Max.X - pin.Min.X, pin.Max.Y - pin.Min.Y) / 2.0 + fit
        hole = G.Cylinder(G.Circle(G.Plane(G.Point3d(pin.Center.X - body.Center.X, pin.Center.Y - body.Center.Y, -margin), G.Vector3d.ZAxis), radius), thickness + 2.0 * margin).ToBrep(True, True)
        board = cut(board, hole, "a pin hole of the small circuit board")
    attributes = Rhino.DocObjects.ObjectAttributes()
    attributes.LayerIndex = context.layer(small, "Small Circuit Board::board")
    attributes.Name = "Board"
    if small.Objects.AddBrep(board, attributes) == System.Guid.Empty:
        context.cannot("the small circuit board could not be added to its model")
    # Its top face lies against the underside of the body, and the pins pass through it.
    on_switch = G.Transform.Translation(body.Center.X, body.Center.Y, body.Min.Z - thickness)
    context.place("smallCircuitBoard.3dm", context.placement("button.3dm") * shift * on_switch, layer="Assembly::Small Circuit Board", label="Small Circuit Board")
    context.say("New part smallCircuitBoard.3dm: a board of %.4f x %.4f x %.4f %s, as thick as the circuit board, with %d holes of %.4f across for the pins of the switch. It is placed in the assembly against the underside of the switch." % (length, width, thickness, units, len(pins), 2.0 * radius))

    # ---- the circuit board: two mock wires on the face toward the switch ---------
    side = "its top face, because it is not placed in the assembly" if not context.placements("circuitBoard.3dm") else "its top face"
    wire = 0.4 * per_mm
    run = 20.0 * per_mm
    layer = context.layer(circuit, "Prototype Board::wires")
    for pin in (pins[0], pins[-1]):
        x = plate.Center.X + pin.Center.X - body.Center.X
        start = G.Point3d(x, plate.Min.Y + 2.0 * per_mm, plate.Max.Z + wire)
        end = G.Point3d(x, plate.Min.Y + 2.0 * per_mm + run, plate.Max.Z + wire)
        pipes = G.Brep.CreatePipe(G.LineCurve(start, end), wire, False, G.PipeCapMode.Flat, True, tolerance, 0.01)
        if pipes is None or len(pipes) != 1 or not pipes[0].IsSolid:
            context.cannot("a mock wire could not be made")
        attributes = Rhino.DocObjects.ObjectAttributes()
        attributes.LayerIndex = layer
        attributes.Name = "Mock Wire"
        if circuit.Objects.AddBrep(pipes[0], attributes) == System.Guid.Empty:
            context.cannot("a mock wire could not be added to the circuit board")
    context.say("Circuit board: laid 2 mock wires of %.4f %s across and %.4f long on %s, from the edge at y %.4f, spaced like the outer pins of the switch (%.4f apart)." % (2.0 * wire, units, run, side, plate.Min.Y, pins[-1].Center.X - pins[0].Center.X))
```
