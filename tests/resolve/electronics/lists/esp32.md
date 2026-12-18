<!-- A stand-in for a small controller board: a board with a mounting hole in
     each corner, a chip and a connector on top, and two pin headers below. It
     has the size of the part it stands for. Inches. The long side runs along
     Y and the connector sits at the low Y end. -->

# Document

- units: in
- tolerance: 0.001
- FileName: esp32
- layers:
  - Controller Board: #808080
    - board: #101820
    - chip: #b0b0b0
    - connector: #c0c0c0
    - headers: #202020

# Element: BooleanDifference

- orientation: top

## Board

- LayerName: Controller Board::board
- width: 1.1159
- height: 2.0309
- depth: 0.06
- position: 0, -0.00025
- z-position: 0

## Mounting Holes

- shape: circle
- radius: 0.06
- positions: (-0.46, -0.92), (0.46, -0.92), (-0.46, 0.92), (0.46, 0.92)
- depth: through
- actions: subtract

# Element: Boolean

- orientation: top

## Chip

- LayerName: Controller Board::chip
- width: 0.6536
- height: 0.7574
- depth: 0.18
- position: -0.0037, 0.4598
- z-position: 0.06

## Connector

- LayerName: Controller Board::connector
- width: 0.35
- height: 0.2413
- depth: 0.125
- position: 0, -0.93105
- z-position: 0.06

## Headers

- LayerName: Controller Board::headers
- width: 0.1
- height: 1.9
- depth: 0.288
- positions: (-0.5, 0), (0.5, 0)
- z-position: -0.288
