<!-- A stand-in for a tactile push button: a square body, a round plunger on
     top of it and two pins below. It has the size of the part it stands
     for. Inches. The plunger points up along Z. -->

# Document

- units: in
- tolerance: 0.001
- FileName: button
- layers:
  - Button: #808080
    - body: #303030
    - plunger: #101010
    - pins: #c9a227

# Element: Boolean

- orientation: top

## Body

- LayerName: Button::body
- shape: square
- width: 0.23
- depth: 0.13
- position: 0, 0
- z-position: -0.13

## Plunger

- LayerName: Button::plunger
- shape: circle
- radius: 0.061
- depth: 0.15
- position: 0, 0
- z-position: 0

## Pins

- LayerName: Button::pins
- width: 0.01
- height: 0.02
- depth: 0.1869
- positions: (-0.1036, 0), (0.1036, 0)
- z-position: -0.3169
