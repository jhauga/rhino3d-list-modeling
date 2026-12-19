The last try gave up twice: a box around the tab and a turned wedge did not
fit this arch. The person's notes ask to take the faces of the tab out with
the face of the arch it notches and to close the shell from the surface the
arch has, as their history shows. That is the delete and close procedure, and
the geometry is like theirs, so this script takes it: it takes the faces of
the tab and of its hole out of the taller shell, with the face of the arch,
and closes the shell with context.close_opening, which makes the arch again
from the surface it already has. The 2-56 screw the person placed stays where
it is. The arch is flush afterwards, so no edge is left to round.

```python
def resolve(context):
    G = Rhino.Geometry
    mount = context.master
    tolerance = min(context.tolerance(mount), 0.001)

    def tight(face):
        # The box of the face itself: the box of its surface can reach past its edges.
        return face.DuplicateFace(False).GetBoundingBox(True)

    shells = [item for item in context.objects(mount)
              if isinstance(item.Geometry, G.Brep) and item.Geometry.IsSolid and "shell" in context.layer_of(mount, item)]
    if len(shells) != 2:
        context.cannot("expected the two shells of the mount, found %d" % len(shells))

    # The tab stands on the taller shell. The other shell ends at the crown of the arch.
    shells.sort(key=lambda item: item.Geometry.GetBoundingBox(True).Max.Z)
    crown = shells[0].Geometry.GetBoundingBox(True).Max.Z
    item = shells[1]
    brep = item.Geometry.DuplicateBrep()
    top = brep.GetBoundingBox(True).Max.Z
    if top - crown < 10 * tolerance:
        context.cannot("no shell of the mount stands higher than the arch, so there is no tab to remove")
    volume_before = G.VolumeMassProperties.Compute(brep).Volume

    # Every face that reaches above the crown belongs to the tab or to its hole.
    tab = [face.FaceIndex for face in brep.Faces if tight(face).Max.Z > crown + tolerance]
    arches = [face.FaceIndex for face in brep.Faces
              if face.FaceIndex not in tab and not face.IsPlanar(tolerance) and abs(tight(face).Max.Z - crown) < 2 * tolerance]
    if len(arches) != 1:
        context.cannot("the arch under the tab was not found (%d faces fit)" % len(arches))
    arch = brep.Faces[arches[0]]

    # The tab comes out with the arch it notched; close_opening makes the arch again from its
    # own surface, without the notch, and closes what is left open.
    kept = System.Collections.Generic.List[System.Int32]()
    for index in range(brep.Faces.Count):
        if index not in tab and index != arch.FaceIndex:
            kept.Add(index)
    shell = context.close_opening(brep.DuplicateSubBrep(kept), tolerance, [arch])
    if shell is None:
        context.cannot("the shell did not close after the tab was taken out")
    if not shell.IsValid or not shell.IsSolid:
        context.cannot("the shell is open or not valid after the tab was taken out")
    if not mount.Objects.Replace(item.Id, shell):
        context.cannot("the changed shell could not be put back")

    units = context.units(mount)
    volume_after = G.VolumeMassProperties.Compute(shell).Volume
    context.say("Mount: took the tab with its hole (%d faces) off %s and made the arch whole where it stood. The top of the mount is at z %.4f %s, was %.4f; the shell lost %.4f cubic %s." % (len(tab), item.Name or "the back shell", shell.GetBoundingBox(True).Max.Z, units, top, volume_before - volume_after, units))
    context.say("Mount: the arch is flush where the tab stood, so there is no edge left to round.")
    screws = [screw for screw in context.objects(mount) if context.layer_of(mount, screw).lower().endswith("screws")]
    context.say("Mount: the %d screw%s the person placed on the layer Screws stay%s where %s." % (len(screws), "" if len(screws) == 1 else "s", "s" if len(screws) == 1 else "", "it is" if len(screws) == 1 else "they are"))
```
