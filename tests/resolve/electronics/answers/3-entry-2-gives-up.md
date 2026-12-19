The tab with the hole stands on the arch of the taller shell of the mount. A
box around the tab would cut it off, but a face of the box would lie on the
round arch, and a flat cut leaves the arch with a flat where the tab stood. So
this script measures the tab, says what it found, and gives up.

```python
def resolve(context):
    G = Rhino.Geometry
    mount = context.master

    shells = [item for item in context.objects(mount)
              if isinstance(item.Geometry, G.Brep) and item.Geometry.IsSolid and "shell" in context.layer_of(mount, item)]
    if len(shells) != 2:
        context.cannot("expected the two shells of the mount, found %d" % len(shells), final=True)

    shells.sort(key=lambda item: item.Geometry.GetBoundingBox(True).Max.Z)
    crown = shells[0].Geometry.GetBoundingBox(True).Max.Z
    top = shells[1].Geometry.GetBoundingBox(True).Max.Z
    context.say("Mount: the tab stands %.4f %s above the crown of the arch." % (top - crown, context.units(mount)))
    context.cannot("a box around the tab would leave a face on the round arch, so the arch would not stay flush")
```
