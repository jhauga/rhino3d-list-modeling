<!-- A stand-in for a bought frame: a plate with a window that the printed panel sits in. The
     window is the panel's exact size. Inches. -->

# Document

- units: in
- tolerance: 0.001
- FileName: frame
- layers:
  - Frame: #6b6b6b

# Element: BooleanDifference

## Frame

- LayerName: Frame
- width: 6
- height: 4
- depth: 0.5
- position: 0, 0
- z-position: 0

## Window

- width: 5
- height: 3
- depth: 0.7
- position: 0, 0
- z-position: -0.1
- actions: subtract
