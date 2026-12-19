<said>
- The Button Hole and the Button Collar of the Front Shell give way to a Switch Slot for the handle and a Switch Cradle with a pocket 0.005 in larger than the switch body on each side.
- Three Mock Wires lie on the face of the circuit board.
- A new Small Circuit Board carries the switch behind its pins.
- The assembly list swaps the Button for the Slide Switch and adds the Small Circuit Board; the Mount and the Housing are placed as their lists build them.
</said>
<list part="parts/housing.3dm">
<!-- The housing of the stand-in desk display: a front shell and a back shell
     that meet at y = 0, each a hollow with an arched top, with the standoffs of
     the circuit board. Inches.
     Changed by entries 1, 3 and 5.
     Entry 1: both shells 0.015 wider on each side and 0.015 higher at the arch;
     the cavities are kept.
     The Strain Relief on the floor of the back shell was made by hand; this list
     builds it as it is.
     Entry 3: the shells join with two M2 x 16 socket head screws into M2 x 3
     heat-set inserts in the back posts, which are the bosses; clearance holes and
     counterbores in the front posts; two floor bosses with inserts take the screws
     of the mount.
     Entry 5: the button hole and its collar give way to a slot and a cradle for
     the mini micro slide switch.
-->

# Document

- units: in
- tolerance: 0.001
- FileName: housing
- layers:
  - Housing: #808080
    - front-shell: #d9d2c5
    - back-shell: #b8b0a2
    - standoffs: #c9a227
    - screws: #c0c0c0

# Element: BooleanDifference

- orientation: front

## Front Shell

- LayerName: Housing::front-shell
- y-position: -0.617
- depth: 0.617
- points:
  - -2.4445, 0.308
  - 2.4445, 0.308
  - 2.4445, 3.15
  - arc: 0, 3.7613, -2.4445, 3.15

## Front Cavity

- y-position: -0.537
- depth: 0.6
- points:
  - -2.3495, 0.388
  - 2.3495, 0.388
  - 2.3495, 3.11
  - arc: 0, 3.6663, -2.3495, 3.11
- actions: subtract

## Display Window

- shape: rectangle
- width: 2.85
- height: 1
- position: 0, 1.8988
- y-position: -0.667
- depth: 0.2
- actions: subtract

# Element: BooleanDifference

- orientation: front

## Front Shell Fittings

- select: Front Shell

## Front Screw Posts

- shape: circle
- radius: 0.12
- positions: (-2.149, 2.4463), (2.149, 2.4463)
- y-position: -0.56
- depth: 0.56
- actions: union

## Switch Cradle

- shape: rectangle
- width: 0.46
- height: 0.28
- position: 0, 1.0066
- y-position: -0.56
- depth: 0.16
- actions: union

## Front Screw Holes

- shape: circle
- radius: 0.0472
- positions: (-2.149, 2.4463), (2.149, 2.4463)
- y-position: -0.667
- depth: 0.72
- actions: subtract

## Front Counterbores

- shape: circle
- radius: 0.0827
- positions: (-2.149, 2.4463), (2.149, 2.4463)
- y-position: -0.667
- depth: 0.14
- actions: subtract

## Switch Slot

- shape: rectangle
- width: 0.23
- height: 0.14
- position: 0, 1.0066
- y-position: -0.667
- depth: 0.2
- actions: subtract

## Cradle Pocket

- shape: rectangle
- width: 0.3525
- height: 0.1557
- position: 0, 1.0066
- y-position: -0.537
- depth: 0.2
- actions: subtract

# Element: BooleanDifference

- orientation: front

## Back Shell

- LayerName: Housing::back-shell
- y-position: 0
- depth: 0.617
- points:
  - -2.4445, 0.308
  - 2.4445, 0.308
  - 2.4445, 3.15
  - arc: 0, 3.7613, -2.4445, 3.15

## Back Cavity

- y-position: -0.05
- depth: 0.587
- points:
  - -2.3495, 0.388
  - 2.3495, 0.388
  - 2.3495, 3.11
  - arc: 0, 3.6663, -2.3495, 3.11
- actions: subtract

# Element: BooleanDifference

- orientation: front

## Back Shell Fittings

- select: Back Shell

## Back Screw Posts

- shape: circle
- radius: 0.12
- positions: (-2.149, 2.4463), (2.149, 2.4463)
- y-position: 0
- depth: 0.56
- actions: union

## Floor Bosses

- orientation: top
- shape: circle
- radius: 0.115
- positions: (-0.9, 0.3), (0.9, 0.3)
- z-position: 0.368
- depth: 0.132
- actions: union

## Insert Holes

- shape: circle
- radius: 0.063
- positions: (-2.149, 2.4463), (2.149, 2.4463)
- y-position: -0.05
- depth: 0.21
- actions: subtract

## Floor Insert Holes

- orientation: top
- shape: circle
- radius: 0.063
- positions: (-0.9, 0.3), (0.9, 0.3)
- z-position: 0.258
- depth: 0.21
- actions: subtract

# Element: BooleanDifference

- orientation: front

## Standoffs

- LayerName: Housing::standoffs
- shape: circle
- radius: 0.09
- positions: (-1.8, 1.9), (1.8, 1.9), (-1.8, 2.85), (1.8, 2.85)
- y-position: -0.537
- depth: 0.587

## Standoff Holes

- shape: circle
- radius: 0.035
- positions: (-1.8, 1.9), (1.8, 1.9), (-1.8, 2.85), (1.8, 2.85)
- depth: through
- actions: subtract

# Element: Boolean

## Strain Relief

- LayerName: Housing::back-shell
- orientation: front
- shape: rectangle
- width: 0.4
- height: 0.2
- position: 1.4, 0.488
- y-position: 0.3
- depth: 0.2

# Element: Boolean

- orientation: front

## Shell Screws

- LayerName: Housing::screws
- thread: M2
- depth: 0.63
- positions: (-2.149, 2.4463), (2.149, 2.4463)
- y-position: -0.527

## Shell Screw Heads

- LayerName: Housing::screws
- shape: circle
- radius: 0.0748
- depth: 0.0787
- positions: (-2.149, 2.4463), (2.149, 2.4463)
- y-position: -0.6057
</list>
<list part="parts/circuitBoard.3dm">
<!-- A stand-in for a prototype circuit board: one board with a mounting hole
     in each corner. It has the size of the part it stands for. Inches.
     Entry 5: three mock wires lie on the face that looks at the mini switch. -->

# Document

- units: in
- tolerance: 0.001
- FileName: circuitBoard
- layers:
  - Prototype Board: #808080
    - board: #1e6b3a
    - wires: #b22222

# Element: BooleanDifference

## Board

- LayerName: Prototype Board::board
- orientation: top
- width: 2.75
- height: 3.54
- depth: 0.063
- position: 0, 0
- z-position: 0

## Mounting Holes

- shape: circle
- radius: 0.06
- positions: (-1.225, -1.62), (1.225, -1.62), (-1.225, 1.62), (1.225, 1.62)
- depth: through
- actions: subtract

# Element: Boolean

- orientation: top

## Mock Wires

- LayerName: Prototype Board::wires
- width: 1.2
- height: 0.02
- depth: 0.02
- positions: (0, 0.9), (0, 1), (0, 1.1)
- z-position: 0.063
</list>
<list part="parts/smallCircuitBoard.3dm">
<!-- A small circuit board that carries the mini micro slide switch: its three
     pins come through the holes. Inches. Made by entry 5. -->

# Document

- units: in
- tolerance: 0.001
- FileName: smallCircuitBoard
- layers:
  - Small Circuit Board: #808080
    - board: #1e6b3a

# Element: BooleanDifference

## Board

- LayerName: Small Circuit Board::board
- orientation: top
- width: 0.6
- height: 0.35
- depth: 0.063
- position: 0, 0
- z-position: 0

## Pin Holes

- shape: circle
- radius: 0.02
- positions: (-0.0985, 0), (0, 0), (0.0985, 0)
- depth: through
- actions: subtract
</list>
<list part="assembly.3dm">
<!-- The assembly of the stand-in desk display. Each part is placed by the center
     of the box around it, from the parts as their lists build them: build the
     changed parts from their lists first. Inches.
     Entry 5: the mini micro slide switch takes the place of the button, behind
     the slot of the housing, with the new small circuit board behind its pins.
-->

# Document

- units: in
- tolerance: 0.001
- FileName: assembly
- layers:
  - Assembly: #808080
    - Mount: #c8c8c8
    - Housing: #d9d2c5
    - Motherboard: #1e6b3a
    - Battery Holder: #1a1a1a
    - LCD: #1e4f8f
    - ESP32: #101820
    - Buck Converter: #0b3d91
    - Slide Switch: #303030
    - Small Circuit Board: #2e8b57

# Element: Boolean

## Mount

- Import: parts/mount.3dm
- LayerName: Assembly::Mount
- position: 0, 0.3943
- z-position: 1.9974

## Housing

- Import: parts/housing.3dm
- LayerName: Assembly::Housing
- position: 0, 0
- z-position: 2.03465

## Battery Holder

- Import: parts/batteryHolder.3dm
- LayerName: Assembly::Battery Holder
- orientation: back
- position: 0, 4.5275
- y-position: 1.0187

## LCD

- Import: parts/lcd.3dm
- LayerName: Assembly::LCD
- orientation: back
- position: 0, 1.8988
- y-position: -0.357

## ESP32

- Import: parts/esp32.3dm
- LayerName: Assembly::ESP32
- orientation: front
- rotation: 90
- position: 0.85655, 2.3748
- y-position: 0.199

## Buck Converter

- Import: parts/buckBoostConverter.3dm
- LayerName: Assembly::Buck Converter
- orientation: front
- position: -1.06, 2.3748
- y-position: 0.203

## Slide Switch

- Import: parts/miniMicroSlideSwitch.3dm
- LayerName: Assembly::Slide Switch
- orientation: back
- position: 0, 1.0066
- y-position: -0.48385

## Small Circuit Board

- Import: parts/smallCircuitBoard.3dm
- LayerName: Assembly::Small Circuit Board
- orientation: front
- position: 0, 1.0066
- y-position: -0.1585

## Motherboard

- LayerName: Assembly::Motherboard
- orientation: front
- width: 3.937
- height: 1.1811
- depth: 0.063
- position: 0, 2.37485
- y-position: 0.05
</list>
<hand_steps>
- Solder the slide switch to the small circuit board before it goes into its cradle.
</hand_steps>
