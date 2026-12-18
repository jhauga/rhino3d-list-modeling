The tab with the hole stands on the arch of the taller shell of the mount.
This script takes the faces of the tab and of its hole out of that shell and
puts the arch back whole where the tab stood, from the surface the arch
already has. The arch is flush there afterwards, so no edge is left to round.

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

    # The arch without the notch of the tab: its surface, as far as the outline of the face goes.
    outline = arch.OuterLoop.To2dCurve().GetBoundingBox(True)
    whole = arch.UnderlyingSurface().Trim(G.Interval(outline.Min.X, outline.Max.X), G.Interval(outline.Min.Y, outline.Max.Y))
    if whole is None:
        context.cannot("the surface of the arch could not be taken")
    pieces = [brep.Faces[index].DuplicateFace(False) for index in range(brep.Faces.Count) if index not in tab and index != arch.FaceIndex]
    pieces.append(whole.ToBrep())

    joined = G.Brep.JoinBreps(pieces, tolerance)
    if joined is None or len(joined) != 1:
        context.cannot("the shell did not close after the tab was taken out")
    shell = joined[0]
    if shell.SolidOrientation == G.BrepSolidOrientation.Inward:
        shell.Flip()
    if not shell.IsValid or not shell.IsSolid:
        context.cannot("the shell is open or not valid after the tab was taken out")
    if not mount.Objects.Replace(item.Id, shell):
        context.cannot("the changed shell could not be put back")

    units = context.units(mount)
    volume_after = G.VolumeMassProperties.Compute(shell).Volume
    context.say("Mount: took the tab with its hole (%d faces) off %s and made the arch whole where it stood. The top of the mount is at z %.4f %s, was %.4f; the shell lost %.4f cubic %s." % (len(tab), item.Name or "the back shell", shell.GetBoundingBox(True).Max.Z, units, top, volume_before - volume_after, units))
    context.say("Mount: the arch is flush where the tab stood, so there is no edge left to round.")
```
