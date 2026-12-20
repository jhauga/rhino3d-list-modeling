<!-- The named kit of the resolve suite: a printed panel in the window of a bought frame, and a
     printed bracket under the frame that holds a bought sensor. The parts lie beside the
     assembly in model/, and the report is in notes/. Each part is placed as a linked block where
     its list drew it, by the center of the box around it. Inches. -->

# Document

- units: in
- tolerance: 0.001
- FileName: assembly
- layers:
  - Assembly: #808080

# Element: Boolean

## Frame

- Import: frame.3dm
- LayerName: Assembly
- position: 0, 0
- z-position: 0.25

## Panel

- Import: panel.3dm
- LayerName: Assembly
- position: 0, 0
- z-position: 0.25

## Bracket

- Import: bracket.3dm
- LayerName: Assembly
- position: 2, 0
- z-position: -0.25

## Sensor

- Import: sensor.3dm
- LayerName: Assembly
- position: 2, 0
- z-position: -0.5
