<!-- The side-by-side kit of the resolve suite: a lid on a base, side by side, and a knob in a hole
     of the lid. Each part is placed as a linked block where its list drew it, by the center of the
     box around it. Millimetres. -->

# Document

- units: mm
- tolerance: 0.01
- FileName: assembly
- layers:
  - Assembly: #808080

# Element: Boolean

## Base

- Import: parts/base.3dm
- LayerName: Assembly
- position: 0, 0
- z-position: 10

## Lid

- Import: parts/lid.3dm
- LayerName: Assembly
- position: 0, 0
- z-position: 23

## Knob

- Import: parts/knob.3dm
- LayerName: Assembly
- position: 24, 14
- z-position: 24.5
