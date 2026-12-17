<!-- A fit test coupon for 3D printing. The plate has five 10 mm holes, opened
     by 0.10, 0.15, 0.20, 0.25 and 0.30 mm on each side, left to right. The peg
     is 10 mm and keeps its true size, with a 0.4 mm chamfer on the edge that
     touches the build plate. Print both flat and try the peg in each hole: the
     hole that gives the fit you want shows the clearance to use. A list never
     changes the units of the model, so check the model is in millimeters
     before you export it for the printer. -->

# Document

- units: mm
- tolerance: 0.01
- layers:
  - Coupon: #808080
    - Plate: Steel Blue
    - Peg: Dark Orange

# Element: BooleanDifference

## Plate

- LayerName: Coupon::Plate
- orientation: top
- width: 85
- height: 20
- depth: 4
- position: 0, 0
- chamferEdge:
  - select: 0
  - distance: 0.4

## Holes

- shape: circle
- depth: through
- actions: subtract

### Hole 0.10

- radius: (5 + 0.10)mm
- position: -32, 0

### Hole 0.15

- radius: (5 + 0.15)mm
- position: -16, 0

### Hole 0.20

- radius: (5 + 0.20)mm
- position: 0, 0

### Hole 0.25

- radius: (5 + 0.25)mm
- position: 16, 0

### Hole 0.30

- radius: (5 + 0.30)mm
- position: 32, 0

# Element: Boolean

## Peg

- LayerName: Coupon::Peg
- orientation: top
- radius: 5
- depth: 12
- position: 0, 25
- chamferEdge:
  - select: 0
  - distance: 0.4
