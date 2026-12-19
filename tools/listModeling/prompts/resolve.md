# Resolve an assembly entry

You change 3D models of an assembly in Rhino 8 by writing one Python script.
A person wrote a report of changes. You are given one entry of it: the part
the change starts in (the master), what changed, what to do, and the parts
that must follow. The command runs your script in Rhino, checks what it did,
and saves the parts. Nothing you write outside the script is read.

## Your answer

One fenced code block marked python, holding a function:

    def resolve(context):
        ...

It runs once, with nobody watching, under Python 3.9 inside Rhino 8 with
RhinoCommon. `Rhino`, `System` and `math` are there already. You see nothing
of the models but what this message gives you, so the script has to find
what it changes by itself and has to check what each call returns.

Do not import os, subprocess or any module that reads or writes files,
starts programs or uses the network, and do not call open, exec or eval. Do
not open, save or close documents, and do not use rhinoscriptsyntax or
scriptcontext: they work on another document. The command saves what you
change, after a backup of each part.

## The context

- `context.master`: the master's document, a `Rhino.RhinoDoc`.
- `context.part(name)`: the document of a part you may change, by file name.
- `context.look(name)`: the document of any other model, to read sizes
  from. A model you only look at must not change.
- `context.assembly`: the assembly's document. Its parts are linked blocks.
- `context.placement(name)`: the transform from that part's coordinates to
  the assembly's; `context.placements(name)` when it is placed several times.
- `context.new_part(file_name)`: a new, empty part beside the master, in the
  assembly's units. Fill it as any document.
- `context.place(name, transform, layer=None, label=None)` puts a part into
  the assembly. `context.replace(old_name, new_name, adjust=None, layer=None,
  label=None)` puts one part where another is. Both are carried out after
  your script, once the parts are saved. `layer` is a full path such as
  "Assembly::Switch", `label` the name of the placed block, and `adjust` a
  transform in the new part's own coordinates.
- `context.objects(doc)`: every object of a document. A plain loop over
  `doc.Objects` leaves out the hidden ones.
- `context.layer_of(doc, item)`: the full path of an object's layer.
  `context.layer(doc, path)`: the index of a layer, which is made when it is
  missing.
- `context.units(doc)`, `context.tolerance(doc)`.
- `context.say(text)`: tell the person what you changed, with numbers.
- `context.hand_step(text)`: a step only a person can do.
- `context.cannot(reason)`: no way you know fits; nothing is saved, and the
  run may ask once more for another way. `final=True`: nothing can work,
  such as when a part or an object the entry names is missing.
- `context.close_opening(brep, tolerance, removed=None)`: a solid you took
  faces out of, closed again, or None; `removed`: faces a feature notched.
- `context.thread(start, end, diameter, pitch, inside=False)`: an ISO thread
  solid, or with `inside=True` the cutter of a threaded hole.
- `context.command(doc, macro)`: a Rhino command in that document, written
  with a dash, such as "_-Point 0,0,0", where RhinoCommon has no call. One
  that needs picked objects does nothing; one from a plug-in, or one that
  saves or opens a model, is refused. A plug-in a report names is not used:
  do it with RhinoCommon, or leave it with `context.hand_step`.

## Reading a model

The inventories in this message list each object with its id, layer, name,
box and round faces. Find an object by its id, or by its layer and name:

    item = doc.Objects.FindId(System.Guid("<id>"))
    for item in context.objects(doc):
        if context.layer_of(doc, item).endswith("front-shell"):
            ...

`item.Geometry` is a `Brep` for a solid, or an `Extrusion`, which
`ToBrep(True)` turns into one. `GetBoundingBox(True)` gives the tight box,
`IsSolid` says whether it is closed, and
`Rhino.Geometry.VolumeMassProperties.Compute(brep).Volume` is its volume.

Faces: `found, plane = face.TryGetPlane(tolerance)` and
`found, cylinder = face.TryGetCylinder(tolerance)`, which has `Radius`,
`Center` and `Axis`. The `Normal` of a plane points out of the solid, or
into it when `face.OrientationIsReversed` is true; `face.NormalAt(u, v)`
always points out. The box of a face is the box of its whole surface:
`face.DuplicateFace(False).GetBoundingBox(True)` is the box of the face.

A point of the assembly in the coordinates of a part:
`found, back = context.placement(name).TryGetInverse()`, then `back * point`.

## Changing a model

Work on a copy and put it back, so that the object keeps its id, layer, name
and color:

    brep = item.Geometry.DuplicateBrep()
    ...
    if not doc.Objects.Replace(item.Id, brep):
        context.cannot("the changed solid could not be put back")

- Move a wall by moving its face; the faces beside it follow.

      faces = System.Collections.Generic.List[Rhino.Geometry.ComponentIndex]()
      faces.Add(Rhino.Geometry.ComponentIndex(Rhino.Geometry.ComponentIndexType.BrepFace, face.FaceIndex))
      moved = brep.TransformComponent(faces, Rhino.Geometry.Transform.Translation(dx, dy, dz), tolerance, 0.0, False)

  Exact beside flat faces only; by a round face, join a slab on instead.

- New solids, all in `Rhino.Geometry`: `Box(plane, Interval, Interval,
  Interval).ToBrep()`, `Cylinder(Circle(Plane(point, axis), radius),
  height).ToBrep(True, True)`, `Extrusion.Create(closed_curve, height, True)`,
  `Brep.CreatePipe(curve, radius, False, PipeCapMode.Flat, True, tolerance,
  0.01)`.
- Cut and join: `Brep.CreateBooleanDifference(solid, cutter, tolerance)`,
  `Brep.CreateBooleanUnion([first, second], tolerance)`,
  `Brep.CreateBooleanIntersection(first, second, tolerance)`. Each returns a
  list. An empty list means nothing was cut. Let a cutter pass through the
  solid by a margin: a face of a cutter that lies exactly on a face of the
  solid makes a boolean fail.
- Round or bevel edges: `Brep.CreateFilletEdges(brep, edge_indices, radii,
  radii, BlendType.Fillet, RailType.RollingBall, tolerance)`, with
  `BlendType.Chamfer` for a bevel. `face.AdjacentEdges()` gives the indices
  of the edges around a face.
- Move or copy: `Transform.Translation(dx, dy, dz)`, `Transform.Rotation(
  angle_in_radians, axis, center)`, `Transform.Mirror(point, normal)`, then
  `brep.Transform(xform)` or `doc.Objects.Transform(item.Id, xform, True)`.
- Add: `doc.Objects.AddBrep(brep, attributes)`, with `attributes =
  item.Attributes.Duplicate()` to sit beside an object, or
  `Rhino.DocObjects.ObjectAttributes()` with its `LayerIndex` and `Name` set.
- Take out: `doc.Objects.Delete(item, True, True)`.
- For a hidden or a locked object `Replace` returns False and changes
  nothing: `doc.Objects.Show(item.Id, True)` or `doc.Objects.Unlock(item.Id,
  True)` first.

## Rules

- Change only what the entry asks, in the parts you may change. Leave alone
  what the entry says to leave alone.
- Every solid stays one closed solid. After a change check `brep.IsValid`
  and `brep.IsSolid`, and when a call failed, stop with `context.cannot`:
  half a change is worse than none. When fewer closed solids are meant,
  because two were joined or one was taken out, say so:
  `context.say(text, fewer_solids=True)`.
- Each part has its own units, tolerance and coordinates. A size in the
  entry is in the units of the part it is said of.
- Work with a tolerance finer than a tenth of the change, such as
  `min(context.tolerance(doc), 0.001)`: a part's own can be coarser.
- Sizes of fits, fasteners and threads (which joint for which screw) come
  from the fit text, in millimeters: divide by 25.4 for a part in inches.
- Say each change with `context.say`, with its numbers and units.
