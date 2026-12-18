The mount holds two shells, not three: the slide is on a layer of its own.
This script finds the solids by what they are. The mount is stretched about
its middle, so that its outside walls stand 0.015 further out on each side,
and everything from the arch up is lifted by 0.015: the arch of each shell,
the arch of its opening, and the tab with its hole. The walls are not moved
face by face, because a wall that moves bends the arch beside it, and where
the tab stands on the arch that leaves an edge loose. The outside walls of
the two shells of the housing have nothing in their way and are moved out by
the same 0.015 on each side. Nothing inside the housing is touched.

```python
def resolve(context):
    G = Rhino.Geometry
    grow = 0.015

    def solids(doc):
        return [item for item in context.objects(doc) if isinstance(item.Geometry, G.Brep) and item.Geometry.IsSolid]

    def box_of(items):
        box = G.BoundingBox.Unset
        for item in items:
            box.Union(item.Geometry.GetBoundingBox(True))
        return box

    def tight(face):
        # The box of the face itself: the box of its surface can reach past its edges.
        return face.DuplicateFace(False).GetBoundingBox(True)

    def put_back(doc, item, brep, what):
        if not brep.IsValid or not brep.IsSolid:
            context.cannot("%s left %s open or not valid" % (what, item.Name or "a solid"))
        if not doc.Objects.Replace(item.Id, brep):
            context.cannot("%s could not be put back" % (item.Name or "a solid"))

    def arches_of(brep, tolerance):
        # The round faces of a large radius that run along y: the arch outside and the arch
        # of the opening. Each as (face index, True for an outside face).
        arches = []
        for face in brep.Faces:
            found, cylinder = face.TryGetCylinder(tolerance)
            if not found or abs(cylinder.Axis.Y) < 0.999 or cylinder.Radius < 1.0:
                continue
            u = face.Domain(0).Mid
            v = face.Domain(1).Mid
            away = face.PointAt(u, v) - cylinder.Center
            away = away - cylinder.Axis * (away * cylinder.Axis)
            arches.append((face.FaceIndex, face.NormalAt(u, v) * away > 0))
        return arches

    def widen(doc, item, tolerance):
        # Moves the flat faces on the low and on the high x end of a solid out by `grow`.
        brep = item.Geometry.DuplicateBrep()
        count = 0
        for side in (-1.0, 1.0):
            end = brep.GetBoundingBox(True)
            limit = end.Max.X if side > 0 else end.Min.X
            faces = System.Collections.Generic.List[G.ComponentIndex]()
            for face in brep.Faces:
                box = tight(face)
                if face.IsPlanar(tolerance) and abs(box.Max.X - box.Min.X) < tolerance and abs(box.Max.X - limit) < tolerance:
                    faces.Add(G.ComponentIndex(G.ComponentIndexType.BrepFace, face.FaceIndex))
            if faces.Count == 0:
                context.cannot("no outside wall was found on %s" % (item.Name or "a solid"))
            if not brep.TransformComponent(faces, G.Transform.Translation(side * grow, 0.0, 0.0), tolerance, 0.0, False):
                context.cannot("an outside wall of %s could not be moved" % (item.Name or "a solid"))
            count += faces.Count
        put_back(doc, item, brep, "moving the outside walls")
        return count

    # ---- the mount: stretched about its middle, then lifted from the arch up ----
    mount = context.master
    tolerance = min(context.tolerance(mount), 0.001)
    units = context.units(mount)
    parts = solids(mount)
    before = box_of(parts)
    half = (before.Max.X - before.Min.X) / 2.0
    middle = (before.Max.X + before.Min.X) / 2.0
    factor = (half + grow) / half
    stretch = G.Transform.Scale(G.Plane(G.Point3d(middle, 0.0, 0.0), G.Vector3d.XAxis, G.Vector3d.YAxis), factor, 1.0, 1.0)
    lift = G.Transform.Translation(0.0, 0.0, grow)

    lifted = 0
    for item in parts:
        brep = item.Geometry.DuplicateBrep()
        # The faces to lift are picked first, while the arches are still round faces.
        arches = arches_of(brep, tolerance)
        outside = [index for index, is_outside in arches if is_outside]
        faces = System.Collections.Generic.List[G.ComponentIndex]()
        if outside:
            spring = min(tight(brep.Faces[index]).Min.Z for index in outside)
            every_arch = [index for index, is_outside in arches]
            for face in brep.Faces:
                if face.FaceIndex in every_arch or tight(face).Min.Z >= spring - tolerance:
                    faces.Add(G.ComponentIndex(G.ComponentIndexType.BrepFace, face.FaceIndex))
        if not brep.Transform(stretch):
            context.cannot("%s could not be stretched" % (item.Name or "a solid"))
        # The faces beside the lifted ones are all flat, so they follow without bending.
        if faces.Count > 0 and not brep.TransformComponent(faces, lift, tolerance, 0.0, False):
            context.cannot("the arch of %s could not be lifted" % (item.Name or "a solid"))
        lifted += faces.Count
        put_back(mount, item, brep, "the stretch")

    after = box_of(solids(mount))
    context.say("Mount: stretched its %d solids about x = %.4f by %.5f, so the outside walls stand %.3f %s further out on each side: x %.4f to %.4f is now %.4f to %.4f. The openings grow by the same share." % (len(parts), middle, factor, grow, units, before.Min.X, before.Max.X, after.Min.X, after.Max.X))
    context.say("Mount: lifted the arch of both shells, the arch of their openings and the tab with its hole by %.3f %s (%d faces): the top is at z %.4f, was %.4f." % (grow, units, lifted, after.Max.Z, before.Max.Z))

    # ---- the housing: its outside walls follow, its inside stays ----------------
    housing = context.part("housing.3dm")
    tolerance = min(context.tolerance(housing), 0.001)
    shells = [item for item in solids(housing) if context.layer_of(housing, item).endswith("-shell")]
    if len(shells) == 0:
        context.cannot("the shells of the housing were not found")
    wide_before = box_of(shells)
    walls = 0
    for item in shells:
        walls += widen(housing, item, tolerance)
    wide_after = box_of([housing.Objects.FindId(item.Id) for item in shells])
    context.say("Housing: moved %d outside wall faces of its %d shells out by %.3f %s on each side: x %.4f to %.4f is now %.4f to %.4f. The hollow, the posts and the standoffs are as they were." % (walls, len(shells), grow, context.units(housing), wide_before.Min.X, wide_before.Max.X, wide_after.Min.X, wide_after.Max.X))
```
