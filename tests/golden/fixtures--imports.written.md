# Document

- units: mm

# Element: Boolean

## Plate

- Import: ../listModeling/images/plate.stl
- LayerName: "Test_Imports", "Plate"
- LayerColor: Dark Gray
- position: 0, 0
- offset: 2.5

## Feet

- Import: imports/feet.md
- LayerName: "Test_Imports", "Feet"
- position: 0, 0
- offset: -3

## Boxes

- Import: imports/box.step
- LayerName: "Test_Imports", "Boxes"
- positions: (-40, 0), (40, 0)
- offset: 10
- rotation: 90

## Back Wall

- Import: ../listModeling/images/plate.obj
- LayerName: "Test_Imports", "Wall"
- orientation: front
- position: 0, 45
- offset: 37.5

## Pad

- LayerName: "Test_Imports", "Pad"
- orientation: top
- height: 10
- width:  20
- depth:  1
- position: 0, -30
- offset: 5
- rotation: 45
- actions: extrude

## Pick Second Box

- select: Boxes[1]
- actions: changeLayer
- value: Test_Imports::Picked
