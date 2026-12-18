<!-- A stand-in for the housing of a desk display: a front shell and a back
     shell that meet at y = 0, each a hollow with an arched top. It has the
     outer size of the part it stands for and the features the resolve suite
     changes: the outside walls, the screw posts with their holes, the bottom
     corners, the button hole with its collar, and the standoffs of the
     circuit board. Inches.

     The front shell holds the window of the display, the button hole and its
     collar, and two posts with clearance holes for the screws that join the
     shells. The back shell holds the two posts those screws go into, each
     with a pilot hole. The four standoffs of the motherboard are solids of
     their own: they stand on the front wall beside the display and reach
     past the seam of the shells to the board. -->

# Document

- units: in
- tolerance: 0.001
- FileName: housing
- layers:
  - Housing: #808080
    - front-shell: #d9d2c5
    - back-shell: #b8b0a2
    - standoffs: #c9a227

# Element: BooleanDifference

- orientation: front

## Front Shell

- LayerName: Housing::front-shell
- y-position: -0.617
- depth: 0.617
- points:
  - -2.4295, 0.308
  - 2.4295, 0.308
  - 2.4295, 3.15
  - arc: 0, 3.7463, -2.4295, 3.15

## Front Cavity

- y-position: -0.537
- depth: 0.6
- points:
  - -2.3495, 0.388
  - 2.3495, 0.388
  - 2.3495, 3.11
  - arc: 0, 3.6663, -2.3495, 3.11
- actions: subtract

## Display Window

- shape: rectangle
- width: 2.85
- height: 1
- position: 0, 1.8988
- y-position: -0.667
- depth: 0.2
- actions: subtract

## Button Hole

- shape: circle
- radius: 0.07
- position: 0, 1.0066
- y-position: -0.667
- depth: 0.2
- actions: subtract

# Element: BooleanDifference

- orientation: front

## Front Shell Fittings

- select: Front Shell

## Front Screw Posts

- shape: circle
- radius: 0.12
- positions: (-2.149, 2.4463), (2.149, 2.4463)
- y-position: -0.56
- depth: 0.56
- actions: union

## Button Collar

- shape: rectangle
- width: 0.4
- height: 0.4
- position: 0, 1.0066
- y-position: -0.56
- depth: 0.161
- actions: union

## Front Screw Holes

- shape: circle
- radius: 0.048
- positions: (-2.149, 2.4463), (2.149, 2.4463)
- y-position: -0.667
- depth: 0.72
- actions: subtract

## Collar Pocket

- shape: rectangle
- width: 0.24
- height: 0.24
- position: 0, 1.0066
- y-position: -0.537
- depth: 0.2
- actions: subtract

# Element: BooleanDifference

- orientation: front

## Back Shell

- LayerName: Housing::back-shell
- y-position: 0
- depth: 0.617
- points:
  - -2.4295, 0.308
  - 2.4295, 0.308
  - 2.4295, 3.15
  - arc: 0, 3.7463, -2.4295, 3.15

## Back Cavity

- y-position: -0.05
- depth: 0.587
- points:
  - -2.3495, 0.388
  - 2.3495, 0.388
  - 2.3495, 3.11
  - arc: 0, 3.6663, -2.3495, 3.11
- actions: subtract

# Element: BooleanDifference

- orientation: front

## Back Shell Fittings

- select: Back Shell

## Back Screw Posts

- shape: circle
- radius: 0.12
- positions: (-2.149, 2.4463), (2.149, 2.4463)
- y-position: 0
- depth: 0.56
- actions: union

## Back Screw Holes

- shape: circle
- radius: 0.03
- positions: (-2.149, 2.4463), (2.149, 2.4463)
- y-position: -0.05
- depth: 0.5
- actions: subtract

# Element: BooleanDifference

- orientation: front

## Standoffs

- LayerName: Housing::standoffs
- shape: circle
- radius: 0.09
- positions: (-1.8, 1.9), (1.8, 1.9), (-1.8, 2.85), (1.8, 2.85)
- y-position: -0.537
- depth: 0.587

## Standoff Holes

- shape: circle
- radius: 0.035
- positions: (-1.8, 1.9), (1.8, 1.9), (-1.8, 2.85), (1.8, 2.85)
- depth: through
- actions: subtract
