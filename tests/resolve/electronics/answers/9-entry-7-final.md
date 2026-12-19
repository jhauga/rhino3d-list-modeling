The entry asks to round the front edge of the mount slide. The slide of the
stand-in is one solid with the floor of the mount, and its front edge runs
under the front shell, so there is no edge of its own to round. Nothing else
can work, so this script gives up for good.

```python
def resolve(context):
    G = Rhino.Geometry
    mount = context.master
    slides = [item for item in context.objects(mount) if "slide" in context.layer_of(mount, item).lower()]
    context.say("Mount: %d solid on a layer of the slide." % len(slides))
    context.cannot("the front edge of the slide lies under the front shell: there is no edge of the slide alone to round", final=True)
```
