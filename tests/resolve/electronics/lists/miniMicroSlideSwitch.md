<!-- A stand-in for a mini micro slide switch: a body, a handle on top of it
     and three pins below. It has the size of the part it stands for. Inches.
     The pins point down along Z and the handle slides along X. -->

# Document

- units: in
- tolerance: 0.001
- FileName: miniMicroSlideSwitch
- layers:
  - Slide Switch: #808080
    - Housing: #c0c0c0
    - Actuator: #202020
    - Pins: #c9a227

# Element: Boolean

- orientation: top

## Housing

- LayerName: Slide Switch::Housing
- width: 0.3425
- height: 0.1457
- depth: 0.1457
- position: 0, 0
- z-position: 0.1968

## Handle

- LayerName: Slide Switch::Actuator
- shape: square
- width: 0.1181
- depth: 0.2362
- position: 0.0453, 0
- z-position: 0.3425

## Pins

- LayerName: Slide Switch::Pins
- width: 0.0197
- height: 0.0118
- depth: 0.1968
- positions: (-0.0985, 0), (0, 0), (0.0985, 0)
- z-position: 0
