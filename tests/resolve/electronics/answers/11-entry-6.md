<said>
- Moved the Motherboard, the ESP32 and the Buck Converter 0.1 in further back, so the board parts stand 0.13 in from the back of the LCD.
- The Standoffs reach 0.1 in further back with the board, and the Back Shell has a Board Pocket 0.05 in deep behind the board.
- The Housing is placed as its list builds it.
</said>
<list part="parts/housing.3dm">
<!-- The housing of the stand-in desk display: a front shell and a back shell
     that meet at y = 0, each a hollow with an arched top, with the standoffs of
     the circuit board. Inches.
     Changed by entries 1, 3, 5 and 6.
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
     Entry 6: the standoffs reach 0.1 further back, with the circuit board, and
     the back wall is pocketed 0.05 deep behind the board.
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

## Board Pocket

- shape: rectangle
- width: 3.9
- height: 1.25
- position: 0, 2.375
- y-position: 0.53
- depth: 0.057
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
- depth: 0.687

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
<list part="assembly.3dm">
<!-- The assembly of the stand-in desk display. Each part is placed by the center
     of the box around it, from the parts as their lists build them: build the
     changed parts from their lists first. Inches.
     Entry 5: the mini micro slide switch takes the place of the button, behind
     the slot of the housing, with the new small circuit board behind its pins.
     Entry 6: the motherboard, the ESP32 and the buck converter 0.1 further back.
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
- y-position: 0.299

## Buck Converter

- Import: parts/buckBoostConverter.3dm
- LayerName: Assembly::Buck Converter
- orientation: front
- position: -1.06, 2.3748
- y-position: 0.303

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
- y-position: 0.15
</list>
