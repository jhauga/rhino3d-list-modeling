<said>
- Made the Cover from the cover drawn in sketch/: its Band grips the mount as entry 1 grew it, 0.1 mm smaller on each side, by the TPU figures of the 3d-printing skill.
- The assembly list adds the Cover over the mount.
</said>
<list part="parts/cover.3dm">
<!-- The cover of the stand-in desk display, printed in TPU: a band that wraps
     over the arch of the mount. Its inside is the outside of the mount as entry 1
     grew it, 0.1 mm smaller on each side, so the band grips it (TPU, 0 to 0.15 mm
     smaller by the 3d-printing skill); its wall is 0.08 thick. Inches, in the
     coordinates of the mount. Made by entry 7 from the cover drawn in sketch/. -->

# Document

- units: in
- tolerance: 0.001
- FileName: cover
- layers:
  - Cover: #2f2f2f
    - band: #3a3a3a

# Element: Boolean

- orientation: front

## Band

- LayerName: Cover::band
- y-position: 0.2
- depth: 0.4
- points:
  - -2.6888, 1
  - -2.6088, 1
  - -2.6088, 3.3
  - arc: 0, 3.9909, 2.6088, 3.3
  - 2.6088, 1
  - 2.6888, 1
  - 2.6888, 3.3
  - arc: 0, 4.0709, -2.6888, 3.3
</list>
<list part="assembly.3dm">
<!-- The assembly of the stand-in desk display. Each part is placed by the center
     of the box around it, from the parts as their lists build them: build the
     changed parts from their lists first. Inches.
     Entry 5: the mini micro slide switch takes the place of the button, behind
     the slot of the housing, with the new small circuit board behind its pins.
     Entry 6: the motherboard, the ESP32 and the buck converter 0.1 further back.
     Entry 7: the cover over the mount.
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
    - Cover: #2f2f2f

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

## Cover

- Import: parts/cover.3dm
- LayerName: Assembly::Cover
- position: 0, 0.4
- z-position: 2.53545

## Motherboard

- LayerName: Assembly::Motherboard
- orientation: front
- width: 3.937
- height: 1.1811
- depth: 0.063
- position: 0, 2.37485
- y-position: 0.15
</list>
<fits>
- parts/cover.3dm over parts/mount.3dm: grip, 0.1 mm a side, carried by parts/cover.3dm
</fits>
