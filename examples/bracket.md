<!-- A bracket drawn from points: a straight body with a round end. Its top
     edges are filleted edge by edge, with the flat end left sharp, a row of
     two holes comes from one part, and a label strip is inlaid in its top. -->

# Element: BooleanDifference

## Bracket

- LayerName: Shop::Brackets
- LayerColor: Steel Blue
- orientation: top
- points:
  - 0, 0
  - 6, 0
  - arc: 7, 1, 6, 2
  - 0, 2
- depth: .5
- position: -20, 0
- filletEdge:
  - select: 1
  - radius: [.1, .1, 0, .1]

## Bracket Holes

- orientation: top
- shape: circle
- radius: .2
- depth: through
- positions: (-19, 1), (-17.5, 1)
- actions: subtract

## Label Strip

- LayerName: Shop::Labels
- LayerColor: Gold
- orientation: top
- height: .5
- width: 2
- depth: -.05
- position: -15, 1
- z-position: .5
- actions: extrude, inlay
