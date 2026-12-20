<!-- A printed bracket under a rail of the frame, with a pocket open at the bottom that the
     bought sensor sits in. The pocket is the sensor's exact size. Inches. -->

# Document

- units: in
- tolerance: 0.001
- FileName: bracket
- layers:
  - Bracket: #d58a3a

# Element: BooleanDifference

## Bracket

- LayerName: Bracket
- width: 2
- height: 1.2
- depth: 0.5
- position: 2, 0
- z-position: -0.5

## Sensor Pocket

- width: 1
- height: 0.6
- depth: 0.3
- position: 2, 0
- z-position: -0.6
- actions: subtract
