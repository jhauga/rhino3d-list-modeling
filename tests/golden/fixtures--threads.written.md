# Document

- tolerance: 0.0001

# Element: Boolean

## Shank M3

- LayerName: Test_Threads
- orientation: top
- shape: circle
- radius: 1.5mm
- thread: M3
- depth:  10mm
- position: 2100, 0
- actions: extrude

## Shank 2-56

- LayerName: Test_Threads
- orientation: top
- shape: circle
- radius: 0.043in
- thread: #2-56
- depth:  0.5
- position: 2101, 0
- actions: extrude

## Shank 1/4-20

- LayerName: Test_Threads
- orientation: top
- shape: circle
- radius: 0.125
- thread: 1/4-20
- depth:  0.75
- position: 2102, 0
- actions: extrude

# Element: BooleanDifference

## Block M8

- LayerName: Test_Threads
- orientation: top
- height: 20mm
- width:  20mm
- depth:  10mm
- position: 2110, 0
- actions: extrude

## Tapped M8

- orientation: top
- shape: circle
- radius: 4mm
- thread: M8
- depth:  12mm
- position: 2110, 0
- offset: -1mm
- actions: subtract

# Element: BooleanDifference

## Block M3

- LayerName: Test_Threads
- orientation: top
- height: 10mm
- width:  10mm
- depth:  6mm
- position: 2120, 0
- actions: extrude

## Tapped M3

- orientation: top
- shape: circle
- radius: 1.5mm
- thread: M3
- thread clearance: 0.6mm
- depth:  through
- position: 2120, 0
- actions: subtract
