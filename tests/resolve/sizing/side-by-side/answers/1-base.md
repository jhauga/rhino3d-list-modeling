The base is the outer part the lid sits on; the lid carries the fit of its lip, so the base keeps its size.

<said>
- Base: kept as it is; the lid's lip carries the fit in the pocket.
</said>
<list part="parts/base.3dm">
# Document

- units: mm
- tolerance: 0.01
- FileName: base
- layers:
  - Base: #4a6fa5
- materials:
  - Resin
    - color: #4a6fa5
    - roughness: 0.6

# Element: BooleanDifference

## Base

- LayerName: Base
- LayerMaterial: Resin
- width: 60
- height: 40
- depth: 20
- position: 0, 0
- z-position: 0

## Pocket

- width: 40
- height: 20
- depth: 15
- position: 0, 0
- z-position: 10
- actions: subtract
</list>
