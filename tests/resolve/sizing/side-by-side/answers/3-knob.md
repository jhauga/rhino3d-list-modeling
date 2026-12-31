The knob sits in the hole of the lid; in resin it slides with 0.1 mm a side, so the knob is made smaller and carries the fit. The hole of the lid stays as step 2 left it.

<said>
- Knob: the radius is 4.9 mm, 0.1 mm smaller on each side than the hole of the lid, so it turns in the hole; the knob carries that fit.
</said>
<list part="parts/knob.3dm">
<!-- The knob slides in the hole: radius 5 - 0.1 = 4.9. -->

# Document

- units: mm
- tolerance: 0.01
- FileName: knob
- layers:
  - Knob: #c04040
- materials:
  - Red Resin
    - color: #c04040
    - roughness: 0.6

# Element: Boolean

## Knob

- LayerName: Knob
- LayerMaterial: Red Resin
- shape: circle
- radius: 4.9
- depth: 9
- position: 24, 14
- z-position: 20
</list>
<fits>
- parts/knob.3dm in parts/lid.3dm: slide, 0.1 mm a side, carried by parts/knob.3dm
</fits>
