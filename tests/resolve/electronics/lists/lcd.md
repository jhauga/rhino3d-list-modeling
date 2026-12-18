<!-- A stand-in for a 16 by 2 character display: a board with a mounting hole
     in each corner, the screen on top of it and a pin header below. It has
     the size of the part it stands for. Inches. The screen looks up along Z. -->

# Document

- units: in
- tolerance: 0.001
- FileName: lcd
- layers:
  - Display: #808080
    - board: #1e4f8f
    - screen: #2b2b2b
    - header: #c9a227

# Element: BooleanDifference

- orientation: top

## Board

- LayerName: Display::board
- width: 3.15
- height: 1.42
- depth: 0.06
- position: 0, 0
- z-position: -0.06

## Mounting Holes

- shape: circle
- radius: 0.06
- positions: (-1.475, -0.61), (1.475, -0.61), (-1.475, 0.61), (1.475, 0.61)
- depth: through
- actions: subtract

# Element: Boolean

- orientation: top

## Screen

- LayerName: Display::screen
- width: 2.8
- height: 0.95
- depth: 0.3
- position: 0, 0
- z-position: 0

## Header

- LayerName: Display::header
- width: 1.6
- height: 0.1
- depth: 0.16
- position: -0.6, 0.62
- z-position: -0.22
