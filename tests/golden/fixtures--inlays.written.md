# Element: BooleanDifference

## Inlaid Plate

- LayerName: "Test_Inlays", "plate"
- orientation: top
- height: 4
- width:  4
- depth:  1
- position: 1900, 0
- actions: extrude

## Strip

- LayerName: "Test_Inlays", "strip"
- orientation: top
- height: 0.5
- width:  3
- depth:  -0.1
- position: 1900, 0
- offset: 1
- actions: inlay

## Stray Inlay

- LayerName: "Test_Inlays", "strip"
- orientation: top
- height: 0.5
- width:  0.5
- depth:  0.1
- position: 1910, 0
- actions: inlay

# Element: BooleanDifference

## Lone Inlay

- LayerName: "Test_Inlays", "strip"
- orientation: top
- height: 0.5
- width:  0.5
- depth:  0.1
- position: 1920, 0
- actions: inlay

# Element: BooleanDifference

## Fallback Plate

- LayerName: "Test_Inlays", "plate"
- orientation: top
- height: 4
- width:  4
- depth:  1
- position: 1930, 0
- actions: extrude

## Center Hole

- orientation: top
- shape: square
- width:  0.5
- depth:  through
- position: 1930, 0
- actions: subtract

## Swallower

- LayerName: "Test_Inlays", "manual"
- orientation: top
- height: 6
- width:  6
- depth:  3
- position: 1930, 0
- offset: -1
- actions: subtract
