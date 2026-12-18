The outside walls of the mount move out by 0.015 on each side, and its top
moves up by 0.015. The walls of the housing that meet the mount follow.

```python
def resolve(context):
    G = Rhino.Geometry
    mount = context.master
    tolerance = min(context.tolerance(mount), 0.001)

    # The three solids of the mount: the two shells and the slide.
    shells = [item for item in context.objects(mount) if "shell" in context.layer_of(mount, item)]
    front, back, slide = shells[0], shells[1], shells[2]

    for item in (front, back, slide):
        brep = item.Geometry.DuplicateBrep()
        box = brep.GetBoundingBox(True)
        for side in (-1.0, 1.0):
            faces = System.Collections.Generic.List[G.ComponentIndex]()
            for face in brep.Faces:
                edge = face.GetBoundingBox(True)
                if abs(edge.Min.X - edge.Max.X) < tolerance and abs(edge.Max.X - (box.Max.X if side > 0 else box.Min.X)) < tolerance:
                    faces.Add(G.ComponentIndex(G.ComponentIndexType.BrepFace, face.FaceIndex))
            brep.TransformComponent(faces, G.Transform.Translation(side * 0.015, 0.0, 0.0), tolerance, 0.0, False)
        mount.Objects.Replace(item.Id, brep)
    context.say("Moved the outside walls of the mount out by 0.015 inches on each side.")
```
