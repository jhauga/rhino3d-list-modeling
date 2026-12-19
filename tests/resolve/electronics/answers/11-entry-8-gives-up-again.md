The script before gave up because a block would close the slot. A stop
beside the slot would need a height the entry does not give for that place,
so this script gives up as well.

```python
def resolve(context):
    G = Rhino.Geometry
    mount = context.master
    context.say("Mount: no place beside the slot was named for the stop.")
    context.cannot("a stop beside the slot needs a place and a height the entry does not give")
```
