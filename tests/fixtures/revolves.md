<!-- Solids of revolution. Each pair of points is a distance from the axis,
     then a height along it, counted from the part's position. The axis is the
     part's depth axis: Z for top and bottom, Y for front and back, X for right
     and left. Segments on the axis are left out. -->

# Element: Boolean

## Washer

- LayerName: Test_Revolves
- orientation: top
- points: (1, 0), (2, 0), (2, .5), (1, .5)
- position: 1500, 0
- actions: revolve

## Cone

- LayerName: Test_Revolves
- orientation: top
- points: (0, 0), (1, 0), (0, 2)
- position: 1510, 0
- actions: revolve

## Spool

- LayerName: Test_Revolves
- orientation: top
- points:
  - .5, 0
  - 1.5, 0
  - 1.5, .25
  - .75, .25
  - .75, 1.25
  - 1.5, 1.25
  - 1.5, 1.5
  - .5, 1.5
- position: 1520, 0
- actions: revolve

## Ball

- LayerName: Test_Revolves
- orientation: top
- points:
  - 0, -1
  - arc: 1, 0, 0, 1
- position: 1530, 0
- actions: revolve

## Front Washer

- LayerName: Test_Revolves
- orientation: front
- points: (1, 0), (2, 0), (2, .5), (1, .5)
- position: 1540, 0
- actions: revolve

## Right Washer

- LayerName: Test_Revolves
- orientation: right
- points: (1, 0), (2, 0), (2, .5), (1, .5)
- position: 1550, 0
- actions: revolve

## Bottom Cone

- LayerName: Test_Revolves
- orientation: bottom
- points: (0, 0), (1, 0), (0, 2)
- position: 1560, 0
- actions: revolve

# Element: BooleanDifference

## Countersunk Plate

- LayerName: Test_Revolves
- orientation: top
- shape: square
- width: 4
- depth: 1
- position: 1570, 0

## Countersink

- orientation: top
- points:
  - 0, -.1
  - .5, -.1
  - .5, .5
  - 1.1, 1.1
  - 0, 1.1
- position: 1570, 0
- actions: revolve, subtract
