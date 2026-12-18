<!-- A stand-in for a small power converter module: a board with a mounting
     hole in each corner, an inductor, two capacitors and a trimmer on top,
     and four pins below. It has the length and the width of the part it
     stands for and is lower, so that it stands clear of the back wall of the
     stand-in housing. Inches. -->

# Document

- units: in
- tolerance: 0.001
- FileName: buckBoostConverter
- layers:
  - Power Converter: #808080
    - board: #0b3d91
    - inductor: #3a3a3a
    - capacitors: #c8c8c8
    - trimmer: #1f5fbf
    - pins: #c9a227

# Element: BooleanDifference

- orientation: top

## Board

- LayerName: Power Converter::board
- width: 1.68
- height: 0.84
- depth: 0.04
- position: 0, 0
- z-position: 0

## Mounting Holes

- shape: circle
- radius: 0.06
- positions: (-0.74, -0.32), (0.74, -0.32), (-0.74, 0.32), (0.74, 0.32)
- depth: through
- actions: subtract

# Element: Boolean

- orientation: top

## Inductor

- LayerName: Power Converter::inductor
- shape: square
- width: 0.46
- depth: 0.3
- position: 0.22, -0.14
- z-position: 0.04

## Capacitors

- LayerName: Power Converter::capacitors
- shape: circle
- radius: 0.155
- depth: 0.32
- positions: (-0.65, 0.04), (0.65, 0.04)
- z-position: 0.04

## Trimmer

- LayerName: Power Converter::trimmer
- width: 0.37
- height: 0.17
- depth: 0.3
- position: 0.265, 0.335
- z-position: 0.04

## Pins

- LayerName: Power Converter::pins
- shape: circle
- radius: 0.02
- depth: 0.18
- positions: (-0.79, -0.37), (0.79, -0.37), (-0.79, 0.37), (0.79, 0.37)
- z-position: -0.18
