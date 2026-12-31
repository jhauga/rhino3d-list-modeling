The lid's lip is the pocket's exact size; in resin a sliding fit needs about 0.1 mm a side, so the lip shrinks by that much and the lid carries the fit. The plate still sits on the base.

<said>
- Lid: the lip is 0.1 mm smaller on each side than the pocket of the base, 39.8 by 19.8 mm, so it drops in; the lid carries that fit. The knob hole stays; the knob carries its own fit.
</said>
<list part="parts/lid.3dm">
<!-- The lip is 0.1 mm smaller a side than the pocket: 40 - 2 x 0.1 = 39.8, 20 - 2 x 0.1 = 19.8. -->

# Document

- units: mm
- tolerance: 0.01
- FileName: lid
- layers:
  - Lid: #a5a5a5
- materials:
  - Resin
    - color: #a5a5a5
    - roughness: 0.6

# Element: BooleanDifference

## Plate

- LayerName: Lid
- LayerMaterial: Resin
- width: 60
- height: 40
- depth: 8
- position: 0, 0
- z-position: 20

## Knob Hole

- shape: circle
- radius: 5
- depth: 10
- position: 24, 14
- z-position: 19
- actions: subtract

# Element: Boolean

## Lip

- LayerName: Lid
- LayerMaterial: Resin
- width: 39.8
- height: 19.8
- depth: 2
- position: 0, 0
- z-position: 18
</list>
