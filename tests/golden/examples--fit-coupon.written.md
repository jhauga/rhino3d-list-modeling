# Document

- units: mm
- tolerance: 0.01
- layers:
  - Coupon: #808080
    - Plate: Steel Blue
    - Peg: Dark Orange

# Element: BooleanDifference

## Plate

- LayerName: "Coupon", "Plate"
- orientation: top
- height: 20
- width:  85
- depth:  4
- position: 0, 0
- chamferEdge:
  - select: 0
  - distance: 0.4
- actions: extrude

## Hole 0.10

- orientation: top
- shape: circle
- radius: 5.1mm
- depth:  through
- position: -32, 0
- actions: subtract

## Hole 0.15

- orientation: top
- shape: circle
- radius: 5.15mm
- depth:  through
- position: -16, 0
- actions: subtract

## Hole 0.20

- orientation: top
- shape: circle
- radius: 5.2mm
- depth:  through
- position: 0, 0
- actions: subtract

## Hole 0.25

- orientation: top
- shape: circle
- radius: 5.25mm
- depth:  through
- position: 16, 0
- actions: subtract

## Hole 0.30

- orientation: top
- shape: circle
- radius: 5.3mm
- depth:  through
- position: 32, 0
- actions: subtract

# Element: Boolean

## Peg

- LayerName: "Coupon", "Peg"
- orientation: top
- shape: circle
- radius: 5
- depth:  12
- position: 0, 25
- chamferEdge:
  - select: 0
  - distance: 0.4
- actions: extrude
