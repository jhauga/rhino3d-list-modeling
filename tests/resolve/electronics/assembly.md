<!-- The assembly of a desk display, made from stand-in parts: a mount that
     holds a housing, and in the housing a display, a button, a controller
     board and a power converter on a motherboard, with a battery holder
     behind it. Each part is a Rhino model in the folder parts beside this
     file, built from its list first, and is placed as a linked block by the
     center of the box around it. Inches.

     The resolve suite copies this list and the lists of the parts into one
     folder, builds them there, and resolves a report against the models. The
     paths below start at that folder. The motherboard is the one solid the
     assembly keeps itself. -->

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
    - Button: #303030

# Element: Boolean

## Mount

- Import: parts/mount.3dm
- LayerName: Assembly::Mount
- position: 0, 0.3943
- z-position: 2.32315

## Housing

- Import: parts/housing.3dm
- LayerName: Assembly::Housing
- position: 0, 0
- z-position: 2.02715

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

## Button

- Import: parts/button.3dm
- LayerName: Assembly::Button
- orientation: back
- position: 0, 1.0066
- y-position: -0.44555

## Motherboard

- LayerName: Assembly::Motherboard
- orientation: front
- width: 3.937
- height: 1.1811
- depth: 0.063
- position: 0, 2.37485
- y-position: 0.05
