<!-- A document block: numbers without a unit are millimeters, the run works
     at a tolerance finer than the inch template's, and the layer tree is made
     before anything is built. 1300 inches is 33020 mm, 1310 inches 33274 mm.
     The pocket is 0.004 inches deep: thinner than the template's tolerance of
     0.01, but four times the 0.001 inches (0.0254 mm) this list works at.
     FileName names the model the list builds; it changes nothing that is
     built, and a run by a script saves nothing. -->

# Document

- units: mm
- tolerance: 0.0254
- FileName: document-fixture
- layers:
  - Test_Document: #808080
    - Plates: #0000bf
    - Fixtures
      - Clamp (left): 200, 200, 200
  - Test_Recolor: 10, 20, 30

# Element: BooleanDifference

## Doc Plate

- LayerName: Test_Document::Plates
- LayerColor: red
- orientation: top
- height: 25.4
- width: 50.8
- depth: 12.7
- position: 33020, 0
- actions: extrude

## Doc Pocket

- shape: square
- width: 12.7
- depth: -0.1016
- position: 33020, 0
- z-position: 12.7
- actions: subtract

# Element: Boolean

## Doc Marker

- LayerName: Test_Undeclared::Marker
- LayerColor: red
- orientation: top
- height: 1in
- width: 1in
- depth: 1in
- position: 33274, 0
- actions: extrude
