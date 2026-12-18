<!-- A stand-in for a prototype circuit board: one board with a mounting hole
     in each corner. It has the size of the part it stands for. Inches. -->

# Document

- units: in
- tolerance: 0.001
- FileName: circuitBoard
- layers:
  - Prototype Board: #808080
    - board: #1e6b3a

# Element: BooleanDifference

## Board

- LayerName: Prototype Board::board
- orientation: top
- width: 2.75
- height: 3.54
- depth: 0.063
- position: 0, 0
- z-position: 0

## Mounting Holes

- shape: circle
- radius: 0.06
- positions: (-1.225, -1.62), (1.225, -1.62), (-1.225, 1.62), (1.225, 1.62)
- depth: through
- actions: subtract
