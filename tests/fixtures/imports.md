<!-- Import: a header that brings a file into the model as a block and places
     it by its position lines. The center of the box around the file lands on
     the place; orientation turns the file and rotation spins it about the
     depth axis. A mesh in two formats, a STEP file and another list are
     imported here, each once. An import builds no shape: a size on its own
     lines gives an info line, and a role gives a warning. A sequence selects
     an import by its header, like any part. -->

# Document

- units: mm

# Element: Boolean

## Plate

- Import: ../listModeling/images/plate.stl
- LayerName: Test_Imports::Plate
- LayerColor: Dark Gray
- position: 0, 0
- z-position: 2.5

## Feet

- Import: imports/feet.md
- LayerName: Test_Imports::Feet
- position: 0, 0
- z-position: -3

## Boxes

- Import: "imports/box.step"
- LayerName: Test_Imports::Boxes
- depth: 10
- positions:
  - -40, 0
  - 40, 0
- z-position: 10
- rotation: 90

## Back Wall

- Import: ../listModeling/images/plate.obj
- LayerName: Test_Imports::Wall
- orientation: front
- position: 0, 45
- y-position: 37.5
- actions: union

## Pad

- LayerName: Test_Imports::Pad
- height: 10
- width: 20
- depth: 1
- position: 0, -30
- offset: 5
- rotation: 45

## Pick Second Box

- select: Boxes[1]
- actions: changeLayer
- value: Test_Imports::Picked
