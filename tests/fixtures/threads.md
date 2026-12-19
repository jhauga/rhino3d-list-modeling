<!-- Threads: ISO and inch threads built along a part's depth axis from its
     position, as threaded shanks (kept parts) and as the cutters of threaded
     holes (subtract parts). The model is in inches; the ISO sizes and the
     millimeter values carry their unit. -->

# Document

- tolerance: 0.0001

# Element: Boolean

## Shank M3

- LayerName: Test_Threads
- thread: M3
- depth: 10mm
- position: 2100, 0

## Shank 2-56

- LayerName: Test_Threads
- thread: #2-56
- depth: .5
- position: 2101, 0

## Shank 1/4-20

- LayerName: Test_Threads
- thread: 1/4-20
- radius: .125
- depth: .75
- position: 2102, 0

# Element: BooleanDifference

## Block M8

- LayerName: Test_Threads
- width: 20mm
- height: 20mm
- depth: 10mm
- position: 2110, 0

## Tapped M8

- thread: M8
- z-position: -1mm
- depth: 12mm
- position: 2110, 0
- actions: subtract

# Element: BooleanDifference

## Block M3

- LayerName: Test_Threads
- width: 10mm
- height: 10mm
- depth: 6mm
- position: 2120, 0

## Tapped M3

- thread: M3
- thread clearance: 0.6mm
- depth: through
- position: 2120, 0
- actions: subtract
