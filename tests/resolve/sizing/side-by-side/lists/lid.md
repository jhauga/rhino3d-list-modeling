<!-- The lid of the side-by-side kit: a plate that sits on the base, with a lip that drops into
     the pocket of the base, and a round hole near a corner for the knob. The lip is the pocket's
     exact size and the hole the knob's, so neither fits yet. Millimetres. -->

# Document

- units: mm
- tolerance: 0.01
- FileName: lid
- layers:
  - Lid: #a5a5a5

# Element: BooleanDifference

## Plate

- LayerName: Lid
- width: 60
- height: 40
- depth: 8
- position: 0, 0
- z-position: 20

## Knob Hole

- shape: circle
- radius: 5
- depth: 10
- position: 24, 14
- z-position: 19
- actions: subtract

# Element: Boolean

## Lip

- LayerName: Lid
- width: 40
- height: 20
- depth: 2
- position: 0, 0
- z-position: 18
