<!-- Inlays: a part that cuts the kept solids it reaches and then stays as its
     own object, on its own layer, as it was written. And the fallback when a
     cut with every cutter together fails: the cutters cut one at a time, and
     the one that fails alone is named and added for manual work. Here that
     one would leave nothing of the plate, which no boolean returns. -->

# Element: BooleanDifference

## Inlaid Plate

- LayerName: Test_Inlays::plate
- orientation: top
- height: 4
- width: 4
- depth: 1
- position: 1900, 0

## Strip

- LayerName: Test_Inlays::strip
- orientation: top
- height: .5
- width: 3
- depth: -.1
- position: 1900, 0
- z-position: 1
- actions: extrude, inlay

## Stray Inlay

- LayerName: Test_Inlays::strip
- orientation: top
- height: .5
- width: .5
- depth: .1
- position: 1910, 0
- actions: inlay

# Element: BooleanDifference

## Lone Inlay

- LayerName: Test_Inlays::strip
- orientation: top
- height: .5
- width: .5
- depth: .1
- position: 1920, 0
- actions: inlay

# Element: BooleanDifference

## Fallback Plate

- LayerName: Test_Inlays::plate
- orientation: top
- height: 4
- width: 4
- depth: 1
- position: 1930, 0

## Center Hole

- orientation: top
- shape: square
- width: .5
- depth: through
- position: 1930, 0
- actions: subtract

## Swallower

- LayerName: Test_Inlays::manual
- orientation: top
- height: 6
- width: 6
- depth: 3
- position: 1930, 0
- z-position: -1
- actions: subtract
