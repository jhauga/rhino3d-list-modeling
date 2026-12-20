<!-- A stand-in for a TPU sleeve over a shell: an open box that covers the front, the sides and
     the top of the shell, open at the back and at the bottom. Its opening is the shell's exact
     size, so it does not grip yet. Inches. -->

# Document

- units: in
- tolerance: 0.001
- FileName: sleeve
- layers:
  - Sleeve: #303030

# Element: BooleanDifference

## Sleeve

- LayerName: Sleeve
- width: 4.4
- height: 2.2
- depth: 3.2
- position: 0, -0.1
- z-position: 0

## Sleeve Opening

- width: 4
- height: 2.5
- depth: 3.5
- position: 0, 0.25
- z-position: -0.5
- actions: subtract
