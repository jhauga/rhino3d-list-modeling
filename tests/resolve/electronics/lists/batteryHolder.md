<!-- A stand-in for a holder of eight AA batteries: a base with a lid on it,
     four mounting holes through both, and two leads that run out along Y. It
     has the size of the part it stands for. Inches. -->

# Document

- units: in
- tolerance: 0.001
- FileName: batteryHolder
- layers:
  - Battery Holder: #808080
    - Base: #1a1a1a
    - Lid: #262626
    - Red Lead: #c00000
    - Black Lead: #000000

# Element: BooleanDifference

- orientation: top

## Base

- LayerName: Battery Holder::Base
- width: 4.9213
- height: 2.7559
- depth: 0.5906
- position: 0, 0
- z-position: 0

## Lid

- LayerName: Battery Holder::Lid
- width: 4.9213
- height: 2.7559
- depth: 0.1968
- position: 0, 0
- z-position: 0.5906

## Mounting Holes

- shape: circle
- radius: 0.1181
- positions: (-2.1, -1), (2.1, -1), (-2.1, 1), (2.1, 1)
- depth: through
- actions: subtract

# Element: Boolean

- orientation: front
- shape: square
- width: 0.063
- y-position: 1.2205
- depth: 5.8661

## Red Lead

- LayerName: Battery Holder::Red Lead
- position: -2.0866, 0.4921

## Black Lead

- LayerName: Battery Holder::Black Lead
- position: -2.0079, 0.4921
