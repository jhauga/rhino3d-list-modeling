# Document

- units: mm
- tolerance: 0.0254
- FileName: document-fixture.3dm
- layers:
  - Test_Document: #808080
    - Plates: #0000bf
    - Fixtures
      - Clamp (left): 200, 200, 200
  - Test_Recolor: 10, 20, 30

# Element: BooleanDifference

## Doc Plate

- LayerName: "Test_Document", "Plates"
- LayerColor: red
- orientation: top
- height: 25.4
- width:  50.8
- depth:  12.7
- position: 33020, 0
- actions: extrude

## Doc Pocket

- orientation: top
- shape: square
- width:  12.7
- depth:  -0.1016
- position: 33020, 0
- offset: 12.7
- actions: subtract

# Element: Boolean

## Doc Marker

- LayerName: "Test_Undeclared", "Marker"
- LayerColor: red
- orientation: top
- height: 1in
- width:  1in
- depth:  1in
- position: 33274, 0
- actions: extrude
