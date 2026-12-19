The script before gave up on a box around the tab. This one would cut a wedge
around the tab out of the arch and fill it again from a turned copy, but the
arch of the stand-in is not round about one axis inside and out, so the copy
would not meet the shell. It says what it measured and gives up too, so a
person can say how the tab should come off.

```python
def resolve(context):
    G = Rhino.Geometry
    mount = context.master

    shells = [item for item in context.objects(mount)
              if isinstance(item.Geometry, G.Brep) and item.Geometry.IsSolid and "shell" in context.layer_of(mount, item)]
    if len(shells) != 2:
        context.cannot("expected the two shells of the mount, found %d" % len(shells), final=True)
    taller = max(shells, key=lambda item: item.Geometry.GetBoundingBox(True).Max.Z)
    context.say("Mount: the tab stands on %s, whose inner and outer arches do not turn about one axis." % (taller.Name or "the back shell"))
    context.cannot("a wedge cut out of the arch could not be filled again: its inner and outer arches do not turn about one axis")
```
