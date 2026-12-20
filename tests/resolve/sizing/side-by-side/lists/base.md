<!-- The base of the side-by-side kit: a block with a pocket in its top, which the lip of the lid
     drops into. Millimetres. -->

# Document

- units: mm
- tolerance: 0.01
- FileName: base
- layers:
  - Base: #4a6fa5

# Element: BooleanDifference

## Base

- LayerName: Base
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
