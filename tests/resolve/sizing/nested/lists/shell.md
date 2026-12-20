<!-- A stand-in for a PLA shell: a hollow box open at the bottom, with a back plate that sticks
     out past the sleeve behind it, below it, above it and at its sides. A box around each part
     cannot tell that the sleeve goes over the shell; the order request measures it. Inches. -->

# Document

- units: in
- tolerance: 0.001
- FileName: shell
- layers:
  - Shell: #c8c8c8

# Element: BooleanDifference

## Body

- LayerName: Shell
- width: 4
- height: 2
- depth: 3
- position: 0, 0
- z-position: 0

## Cavity

- width: 3.6
- height: 1.6
- depth: 3.3
- position: 0, 0
- z-position: -0.5
- actions: subtract

# Element: Boolean

## Back Plate

- LayerName: Shell
- width: 4.6
- height: 0.2
- depth: 3.6
- position: 0, 1.1
- z-position: -0.3
