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
- depth:  0.5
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
- depth:  0.5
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
- depth:  0.5
- position: 1420, 0
- actions: extrude

## Wedge Top

- LayerName: Test_Outlines
- orientation: top
- points: (0, 0), (2, 0), (0, 1)
- depth:  1
- position: 1430, 0
- actions: extrude

## Wedge Bottom

- LayerName: Test_Outlines
- orientation: bottom
- points: (0, 0), (2, 0), (0, 1)
- depth:  1
- position: 1435, 0
- actions: extrude

## Wedge Front

- LayerName: Test_Outlines
- orientation: front
- points: (0, 0), (2, 0), (0, 1)
- depth:  1
- position: 1440, 0
- actions: extrude

## Wedge Back

- LayerName: Test_Outlines
- orientation: back
- points: (0, 0), (2, 0), (0, 1)
- depth:  1
- position: 1445, 0
- actions: extrude

## Wedge Right

- LayerName: Test_Outlines
- orientation: right
- points: (0, 0), (2, 0), (0, 1)
- depth:  1
- position: 1450, 0
- actions: extrude

## Wedge Left

- LayerName: Test_Outlines
- orientation: left
- points: (0, 0), (2, 0), (0, 1)
- depth:  1
- position: 1455, 0
- actions: extrude

## Rounded Pad

- LayerName: Test_Outlines
- orientation: top
- height: 2
- width:  4
- cornerRadius: 0.5
- depth:  1
- position: 1460, 0
- actions: extrude

## Two Round Corners

- LayerName: Test_Outlines
- orientation: top
- height: 2
- width:  4
- cornerRadius: 0.5, 0
- depth:  1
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
- depth:  0.5
- position: 1480, 0
- filletEdge:
  - select: 1
  - radius: [0.1, 0.2, 0.1, 0.2, 0.1, 0.2]
- actions: extrude

# Element: BooleanDifference

## Notched Plate

- LayerName: Test_Outlines
- orientation: top
- shape: square
- width:  4
- depth:  1
- position: 1490, 0
- actions: extrude

## Triangle Cut

- orientation: top
- points: (-1, -1), (1, -1), (0, 1)
- depth:  through
- position: 1490, 0
- actions: subtract
