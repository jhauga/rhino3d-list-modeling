<!-- Outlines from points (lines, an arc, a Bezier curve) and rectangles with
     rounded corners. Points are measured from the part's position on its
     profile plane. Each outline gets one side face per segment, also where a
     line runs into an arc without a kink. -->

# Element: Boolean

## L Plate

- LayerName: Test_Outlines
- orientation: top
- points:
  - 0, 0
  - 4, 0
  - 4, 1
  - 1, 1
  - 1, 3
  - 0, 3
- depth: .5
- position: 1400, 0
- actions: extrude

## Arc Plate

- LayerName: Test_Outlines
- orientation: top
- points:
  - 0, 0
  - 4, 0
  - arc: 5, 1, 4, 2
  - 0, 2
- depth: .5
- position: 1410, 0
- actions: extrude

## Arc Path

- LayerName: Test_Outlines
- orientation: top
- points:
  - 0, 0
  - 4, 0
  - arc: 5, 1, 4, 2
  - 0, 2
  - 0, 0
- position: 1410, 10
- actions: curve

## Bezier Plate

- LayerName: Test_Outlines
- orientation: top
- points:
  - 0, 0
  - 4, 0
  - 4, 2
  - bezier: 3, 3, 1, 3, 0, 2
- depth: .5
- position: 1420, 0
- actions: extrude

## Wedges

- LayerName: Test_Outlines
- points: (0, 0), (2, 0), (0, 1)
- depth: 1

### Wedge Top

- orientation: top
- position: 1430, 0

### Wedge Bottom

- orientation: bottom
- position: 1435, 0

### Wedge Front

- orientation: front
- position: 1440, 0

### Wedge Back

- orientation: back
- position: 1445, 0

### Wedge Right

- orientation: right
- position: 1450, 0

### Wedge Left

- orientation: left
- position: 1455, 0

## Rounded Pad

- LayerName: Test_Outlines
- orientation: top
- height: 2
- width: 4
- cornerRadius: .5
- depth: 1
- position: 1460, 0
- actions: extrude

## Two Round Corners

- LayerName: Test_Outlines
- orientation: top
- height: 2
- width: 4
- cornerRadius: .5, 0
- depth: 1
- position: 1470, 0
- actions: extrude

## Filleted L

- LayerName: Test_Outlines
- orientation: top
- points:
  - 0, 0
  - 4, 0
  - 4, 1
  - 1, 1
  - 1, 3
  - 0, 3
- depth: .5
- position: 1480, 0
- filletEdge:
  - select: 1
  - radius: [.1, .2, .1, .2, .1, .2]
- actions: extrude

# Element: BooleanDifference

## Notched Plate

- LayerName: Test_Outlines
- orientation: top
- shape: square
- width: 4
- depth: 1
- position: 1490, 0

## Triangle Cut

- orientation: top
- points: (-1, -1), (1, -1), (0, 1)
- depth: through
- position: 1490, 0
- actions: subtract
