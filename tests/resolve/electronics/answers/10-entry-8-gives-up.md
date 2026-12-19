The entry asks for a stop at the back end of the mount slide. A block there
would close the slot the housing slides into, so this script measures the
slide and gives up.

```python
def resolve(context):
    G = Rhino.Geometry
    mount = context.master
    slides = [item for item in context.objects(mount) if "slide" in context.layer_of(mount, item).lower()]
    if not slides:
        context.cannot("the mount slide was not found", final=True)
    box = slides[0].Geometry.GetBoundingBox(True)
    context.say("Mount: the slide ends at y %.4f %s." % (box.Max.Y, context.units(mount)))
    context.cannot("a block at the back end of the slide would close the slot the housing slides into")
```
