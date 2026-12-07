<!-- A knob turned from an outline, a spring along a helix, and a base plate
     with rounded, chamfered corners and four holes from one part. The list is
     written in millimeters and declares its layers, so it runs the same in an
     inch file and a millimeter file. -->

# Document

- units: mm
- tolerance: 0.01
- layers:
  - Workshop: #808080
    - Plates: Steel Blue
    - Knobs: Dark Orange
    - Springs: Silver

# Element: BooleanDifference

## Base Plate

- LayerName: Workshop::Plates
- orientation: top
- height: 40
- width: 60
- cornerRadius: 6
- depth: 5
- position: 300, 0
- chamferEdge:
  - select: 1
  - distance: 1

## Mounting Holes

- orientation: top
- shape: circle
- radius: 2.5
- depth: through
- positions: (276, -14), (324, -14), (276, 14), (324, 14)
- actions: subtract

# Element: Boolean

## Knob

- LayerName: Workshop::Knobs
- orientation: top
- points:
  - 0, 5
  - 12, 5
  - 12, 15
  - arc: 8.4852814, 23.4852814, 0, 27
- position: 300, 0
- actions: revolve

## Spring Path

- LayerName: Workshop::Springs
- orientation: top
- shape: helix
- radius: 8
- turns: 6
- pitch: 4
- position: 340, 0
- z-position: 5
- actions: curve

## Spring

- LayerName: Workshop::Springs
- curve: Spring Path
- radius: 1
- actions: pipe

## Spring Path Cleanup

- select: Spring Path
- actions: delete
