# Element: BooleanDifference

## Bracket

- LayerName: "Shop", "Brackets"
- LayerColor: Steel Blue
- orientation: top
- points:
  - 0, 0
  - 6, 0
  - arc: 7, 1, 6, 2
  - 0, 2
- depth:  0.5
- position: -20, 0
- filletEdge:
  - select: 1
  - radius: [0.1, 0.1, 0, 0.1]
- actions: extrude

## Bracket Holes

- orientation: top
- shape: circle
- radius: 0.2
- depth:  through
- positions: (-19, 1), (-17.5, 1)
- actions: subtract

## Label Strip

- LayerName: "Shop", "Labels"
- LayerColor: Gold
- orientation: top
- height: 0.5
- width:  2
- depth:  -0.05
- position: -15, 1
- offset: 0.5
- actions: inlay
