<!-----------------------------------------------------------------------------
--- Progress ------------------------------------------------------------------

Markdown file that will build the entirety of progress.3dm, the goal of
which is an electronic component module:
  - Buck Boost Converter Module - 1.25V-30V 3A.
Runs in any new Rhino document: the Document block below gives the units,
the absolute tolerance the run works at and the layers, so the document's
own settings do not matter.
-------------------------------------------------------------------------------
------------------------------------------------------------------------------>
# Document

- units: inches
- tolerance: 0.0001
- layers:
  - Model - Buck Boost Converter Module - 1.25V-30V 3A: 0, 255, 0
    - Circuit Board: 0, 0, 191
      - board: 0, 0, 191
      - labels: 0, 0, 0
      - annulars: 0, 0, 0
      - circuit_connections: 230, 230, 230
    - Pins: 230, 230, 230
      - pins: 230, 230, 230
      - solder: 217, 225, 227
    - capacitors: 190, 190, 190
      - smd-capacitors: 170, 141, 96
        - ceramic: 170, 141, 96
        - pins: 230, 230, 230
        - border: 255, 255, 255
      - Input Capacitor (C inp.): 190, 190, 190
        - shell: 190, 190, 190
        - label: 48, 45, 45
        - paint: 57, 52, 52
        - mount: 105, 105, 105
        - pins: 230, 230, 230
        - solder: 219, 234, 232
        - border: 255, 255, 255
      - Output Capacitor (C out.): 0, 0, 0
        - shell: 190, 190, 190
        - label: 48, 45, 45
        - paint: 34, 25, 25
        - mount: 105, 105, 105
        - pins: 230, 230, 230
        - solder: 219, 234, 232
        - border: 255, 255, 255
    - Diode: 105, 105, 105
      - ceramic: 59, 65, 76
      - pins: 230, 230, 230
      - solder: 219, 228, 228
    - Controller: 0, 0, 0
      - chip: 60, 64, 81
      - label: 121, 117, 136
      - back-plate: 190, 190, 190
        - plate: 190, 190, 190
        - offset-ceramic: 248, 248, 248
        - thermal-paste: 225, 237, 253
      - pins: 230, 230, 230
      - solder: 221, 227, 228
    - Potentiometer: 0, 143, 255
      - shell: 0, 143, 255
      - knob: 255, 191, 0
      - pins: 221, 230, 243
      - border: 255, 255, 255
    - Inductor: 30, 27, 46
      - coil: 255, 127, 0
      - shell: 30, 27, 46
        - body: 30, 27, 46
        - slit: 9, 8, 14
      - label: 105, 105, 105
      - pins: 230, 230, 230
      - thermal-paste: 237, 254, 255
      - border: 255, 255, 255
    - Resistors: 0, 0, 0
      - 816: 105, 105, 105
        - ceramic: 105, 105, 105
        - label: 145, 146, 159
        - pins: 230, 230, 230
        - border: 255, 255, 255
      - 271: 105, 105, 105
        - ceramic: 105, 105, 105
        - label: 145, 146, 159
        - pins: 230, 230, 230
        - border: 255, 255, 255
    - LED: 0, 0, 0
      - light: 250, 175, 181
      - pins: 230, 230, 230
      - solder: 217, 227, 228
      - border: 255, 255, 255

# Element: BooleanDifference

## Circuit Board

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Circuit Board::board
- LayerColor: #0000bf
- orientation: top
- height: 0.84in
- width:  1.68in
- depth:  0.04in
- position: 0, 0
- actions: extrude

## Mount Holes

### group:holes

- orientation: top
- shape: circle
- radius: 0.05in
- depth:  1in
- position: 0.62, -0.35
- actions: subtract

### group:holes

- orientation: top
- shape: circle
- radius: 0.05in
- depth:  1in
- position: -0.62, 0.35
- actions: subtract

# Element: BooleanDifference

## Circuit Board

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Circuit Board::board
- actions: select

## Pin Connections

- actions: subtract

### Pin Top Connection

- orientation: top
- shape: square
- width: .1
- depth: -.004
- z-position: .04

#### group:pin-top-connections

- position: -.79, .37

#### group:pin-top-connections

- position: .79, .37

#### group:pin-top-connections

- position: -.79, -.37

#### group:pin-top-connections

- position: .79, -.37

### Pin Bottom Connection

- orientation: top
- shape: square
- width: .1
- depth: .004
- z-position: 0

#### group:pin-bottom-connections

- position: -.79, .37

#### group:pin-bottom-connections

- position: .79, .37

#### group:pin-bottom-connections

- position: -.79, -.37

#### group:pin-bottom-connections

- position: .79, -.37

### Pin Holes

- shape: circle
- radius: .015
- depth: through
- z-position: .04

#### group:pin-holes

- position: -.79, .37

#### group:pin-holes

- position: .79, .37

#### group:pin-holes

- position: -.79, -.37

#### group:pin-holes

- position: .79, -.37

# Element: BooleanDifference

## Pin Connections

- actions:
- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Circuit Board::circuit_connections
- LayerColor: #e6e6e6

## Pin Circuits

- actions: extrude

### Pin Top Connection

### Pin Bottom Connection

#### group:pin-top-connections[*]

#### group:pin-bottom-connections[*]

## Pin Through Holes

- actions: subtract

### Pin Holes

#### group:pin-holes[*]

# Element: BooleanDifference

## Circuit Board

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Circuit Board::board
- actions: select

## Board Holes

- orientation: top
- shape: circle
- radius: .004
- depth: through
- actions: subtract

### Grid Holes

- positions:
  - -.4307, .159
  - -.4307, .2198
  - -.4307, .2802
  - -.4307, .341
  - -.3368, .159
  - -.3368, .2198
  - -.3368, .2802
  - -.3368, .341
  - -.2429, .159
  - -.2429, .2198
  - -.2429, .2802
  - -.2429, .341
  - -.149, .159
  - -.149, .2198
  - -.149, .2802
  - -.149, .341

### Chip Holes

- positions: (-.0707, -.124), (-.0707, -.154), (-.0707, -.184)

## Via Cuts

- orientation: top
- shape: circle
- actions: subtract
- positions:
  - -.59, -.335
  - -.59, -.365
  - -.635, -.335
  - -.635, -.365
  - .784, -.149
  - .784, -.179
  - .829, -.149
  - .829, -.179

### Via Bottom Pocket

- radius: .009
- depth: .0023432
- z-position: 0

### Via Top Pocket

- radius: .009
- depth: -.0023432
- z-position: .04

### Via Hole

- radius: .005
- depth: through

## Back Pad Pocket

- orientation: top
- height: .36
- width: .37
- depth: -.002
- position: -.285, .26
- z-position: .04
- actions: subtract

## Border Pockets

- orientation: top
- depth: -.002
- z-position: .04
- actions: subtract

### Resistor And LED Border Pockets

- points: (-.031, .43), (-.021, .43), (-.021, .3396), (.021, .3396), (.021, .43), (.031, .43), (.031, .3296), (-.031, .3296)
- positions: (.5179, 0), (.5901, 0)

### Output Capacitor Strip Pocket

- height: .003182
- width: .136
- depth: -.001
- position: .782, -.1525812

### Potentiometer Border Pocket

- points:
  - .064, .43
  - .074, .43
  - .074, .244
  - .106, .244
  - .106, .254
  - .424, .254
  - .424, .244
  - .456, .244
  - .456, .43
  - .466, .43
  - .466, .234
  - .414, .234
  - .414, .244
  - .116, .244
  - .116, .234
  - .064, .234

### Resistor 271 Border Pocket

- points: (-.031, .43), (-.021, .43), (-.021, .3404), (.021, .3404), (.021, .43), (.031, .43), (.031, .3304), (-.031, .3304)
- position: .0011, 0

# Element: BooleanDifference

## Circuit Board

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Circuit Board::board
- actions: select

## Circuit Connections

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Circuit Board::circuit_connections
- orientation: top
- depth: -.001
- z-position: .04
- actions: extrude, inlay

### Traces

#### group:traces

- points:
  - -.0625, .1632
  - -.0625, .2882
  - .0625, .2882
  - .0625, .1632
  - .155, .1632
  - .155, -.115
  - .0625, -.115
  - .0625, -.24
  - -.0625, -.24
  - -.0625, -.115
  - -.155, -.115
  - -.155, .1632
- positions: (-.65, 0), (.65, 0)

### Diode Pads

#### group:diode-pads

- height: .0733
- width: .0537
- positions: (-.42315, -.37535), (-.32545, -.37535)

### Controller Pads

#### group:controller-pads

- height: .0838
- width: .0376
- positions:
  - -.3894, -.0919
  - -.3322, -.0919
  - -.275, -.0919
  - -.2178, -.0919
  - -.1606, -.0919

### Inductor Pad

- height: .5142
- width: .164
- position: .22, -.14

### Inductor Borders

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Inductor::border

#### group:inductor-borders

- points:
  - .1379966, .104
  - .1379966, .098
  - -.018, .098
  - -.018, -.378
  - .1379966, -.378
  - .1379966, -.384
  - -.024, -.384
  - -.024, .104

#### group:inductor-borders

- points:
  - .3020034, .104
  - .3020034, .098
  - .458, .098
  - .458, -.378
  - .3020034, -.378
  - .3020034, -.384
  - .464, -.384
  - .464, .104

### Input Capacitor L Border

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::capacitors::Input Capacitor (C inp.)::border
- points: (-.835, -.1499295), (-.825, -.1499295), (-.825, -.1899295), (-.7160124, -.1899295), (-.7160124, -.1999295), (-.835, -.1999295)

### Output Capacitor L Border

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::capacitors::Output Capacitor (C out.)::border

#### group:output-capacitor-borders

- points: (.586, -.1509902), (.586, -.1541722), (.4680603, -.1541722), (.4680603, .0897216), (.4712423, .0897216), (.4712423, -.1509902)

# Element: Boolean

## Back Pad

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Circuit Board::circuit_connections
- orientation: top
- height: .34
- width: .37
- depth: .002
- position: -.285, .25
- z-position: .0385

# Element: Boolean

## Plated Holes

- LayerName: Default
- orientation: top
- points:
  - .004, -.0001568
  - .009, -.0001568
  - .009, .0023432
  - .005, .0023432
  - .005, .0376568
  - .009, .0376568
  - .009, .0401568
  - .004, .0401568
- actions: revolve

### group:plated-holes-left

- positions: (-.635, -.365), (-.635, -.335), (-.59, -.365), (-.59, -.335)

### group:plated-holes-right

- positions: (.784, -.149), (.784, -.179), (.829, -.149), (.829, -.179)

### group:plated-holes-chip

- positions: (-.0707, -.124), (-.0707, -.154), (-.0707, -.184)

### group:plated-holes-grid-1

- positions: (-.4307, .159), (-.4307, .2198), (-.4307, .2802), (-.4307, .341)

### group:plated-holes-grid-2

- positions: (-.3368, .159), (-.3368, .2198), (-.3368, .2802), (-.3368, .341)

### group:plated-holes-grid-3

- positions: (-.2429, .159), (-.2429, .2198), (-.2429, .2802), (-.2429, .341)

### group:plated-holes-grid-4

- positions: (-.149, .159), (-.149, .2198), (-.149, .2802), (-.149, .341)

# Element: Boolean

## Header Pins

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Pins::pins
- orientation: top
- shape: square
- width: .0202
- depth: .4
- z-position: -.18
- positions: (-.79, -.37), (-.79, .37), (.79, -.37), (.79, .37)
- chamferEdge:
  - select: 0, 1
  - distance: .005

## Header Pin Solder

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Pins::solder
- orientation: top
- points:
  - .030056, .04
  - bezier: .019932, .052526, .006956, .053399, 0, .053544
  - 0, .04
- positions: (-.79, -.37), (-.79, .37), (.79, -.37), (.79, .37)
- actions: revolve

# Element: BooleanDifference

## SMD Border Rounded

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::capacitors::smd-capacitors::border
- orientation: top
- height: .079
- width: .049
- cornerRadius: .0115
- position: -.525, -.33

### SMD Border Rounded Piece

- depth: .001
- z-position: .039

### SMD Border Rounded Pocket

- depth: .002
- z-position: .039

## SMD Border Rounded Opening

- orientation: top
- height: .063
- width: .033
- cornerRadius: .0035
- depth: through
- position: -.525, -.33
- actions: subtract

## SMD Border Rounded Cut

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Circuit Board::board
- actions: select
- actions: booleanDifference
- value: SMD Border Rounded Pocket

# Element: BooleanDifference

## SMD Border Square

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::capacitors::smd-capacitors::border
- orientation: top
- height: .0936
- width: .062
- position: .0011, .2527

### SMD Border Square Piece

- depth: .001
- z-position: .039

### SMD Border Square Pocket

- depth: .003
- z-position: .038

## SMD Border Square Opening

- orientation: top
- height: .0736
- width: .042
- depth: through
- position: .0011, .2527
- actions: subtract

## SMD Border Square Cut

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Circuit Board::board
- actions: select
- actions: booleanDifference
- value: SMD Border Square Pocket

# Element: Boolean

## SMD Capacitor Bodies

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::capacitors::smd-capacitors::ceramic
- orientation: top
- height: .03
- width: .03
- depth: .0218
- z-position: .04
- positions: (-.525, -.33), (.0011, .2527)

## SMD Capacitor Pins

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::capacitors::smd-capacitors::pins
- orientation: top
- height: .015
- width: .03
- depth: .0218
- z-position: .04

### group:smd-capacitor-left-pins

- position: -.525, -.3525
- cornerRadius: 0, 0, .002, .002

### group:smd-capacitor-left-pins

- position: -.525, -.3075
- cornerRadius: .002, .002, 0, 0

### group:smd-capacitor-right-pins

- position: .0011, .2302
- cornerRadius: 0, 0, .002, .002

### group:smd-capacitor-right-pins

- position: .0011, .2752
- cornerRadius: .002, .002, 0, 0

## Resistor 816 Body

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Resistors::816::ceramic
- orientation: top
- height: .03
- width: .03
- depth: .0218
- position: .5179, .3764
- z-position: .04

## Resistor 271 Body

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Resistors::271::ceramic
- orientation: top
- height: .03
- width: .03
- depth: .0218
- position: .0011, .3764
- z-position: .04

## LED Light

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::LED::light
- orientation: top
- height: .03
- width: .03
- depth: .0218
- position: .5901, .3764
- z-position: .04

## Small Part Pins

- orientation: top
- height: .015
- width: .03
- depth: .0218
- z-position: .04

### Resistor 816 Pins

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Resistors::816::pins

#### group:resistor-816-pins

- position: .5179, .3539
- cornerRadius: 0, 0, .002, .002

#### group:resistor-816-pins

- position: .5179, .3989
- cornerRadius: .002, .002, 0, 0

### Resistor 271 Pins

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Resistors::271::pins

#### group:resistor-271-pins

- position: .0011, .3539
- cornerRadius: 0, 0, .002, .002

#### group:resistor-271-pins

- position: .0011, .3989
- cornerRadius: .002, .002, 0, 0

### LED Pins

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::LED::pins

#### group:led-pins

- position: .5901, .3539
- cornerRadius: 0, 0, .002, .002

#### group:led-pins

- position: .5901, .3989
- cornerRadius: .002, .002, 0, 0

## Small Part Borders

- orientation: top
- depth: .001
- z-position: .039

### Resistor 816 Border

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Resistors::816::border
- points: (-.031, .42), (-.021, .42), (-.021, .3396), (.021, .3396), (.021, .42), (.031, .42), (.031, .3296), (-.031, .3296)
- position: .5179, 0

### LED Border

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::LED::border
- points: (-.031, .42), (-.021, .42), (-.021, .3396), (.021, .3396), (.021, .42), (.031, .42), (.031, .3296), (-.031, .3296)
- position: .5901, 0

### Resistor 271 Border

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Resistors::271::border
- points: (-.031, .42), (-.021, .42), (-.021, .3404), (.021, .3404), (.021, .42), (.031, .42), (.031, .3304), (-.031, .3304)
- position: .0011, 0

# Element: BooleanDifference

## Input Capacitor Shell

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::capacitors::Input Capacitor (C inp.)::shell
- LayerColor: #bebebe
- orientation: top
- shape: circle
- radius: 0.15
- depth: 0.39
- position: -0.65, 0.04
- offset: 0.05
- filletEdge:
  - select: 1
  - radius: 0.02
- actions: extrude

## Input Capacitor Groove Path

- LayerName: Default
- shape: circle
- radius: 0.15
- position: -0.65, 0.04
- offset: 0.08
- actions: curve

## Input Capacitor Groove

- curve: Input Capacitor Groove Path
- radius: 0.005
- actions: pipe, subtract

## Input Capacitor Groove Cleanup

- select: Input Capacitor Groove Path
- actions: delete

# Element: Boolean

## Input Capacitor Groove Rims

- select: Input Capacitor Shell
- filletEdge:
  - select: top
    - at: .075, .085
    - radius: .005

# Element: Boolean

## Input Capacitor Subtract Paint

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::capacitors::Input Capacitor (C inp.)::paint
- LayerColor: #393434
- orientation: top
- height: 0.1
- width:  0.3
- depth:  0.001
- position: -0.65, -0.075
- offset: 0.439
- actions: extrude

## Input Capacitor Round Subtract Paint

### Input Extrude Cut Curve 1

- LayerName: Default
- orientation: top
- shape: circle
- radius: 0.13
- position: -0.65, 0.04
- offset: 0.34
- actions: curve

### Input Extrude Cut Curve 2

- select: Input Extrude Cut Curve 1
- actions: offset
- value: 0.2

## Input Capacitor Paint Layers

- actions: deselectAll
- select: Input Capacitor Round Subtract Paint
- actions: extrude
- depth: .2

## Input Capacitor Paint

- actions: deselectAll
- select: Input Capacitor Subtract Paint
- actions: booleanDifference
- value: Input Capacitor Round Subtract Paint
- actions: copy
- actions: paste
- actions: deselectAll
- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::capacitors::Input Capacitor (C inp.)::shell
- actions: select
- actions: booleanDifference
- value: Input Capacitor Subtract Paint[0]
- actions: deselectAll
- select: Input Capacitor Subtract Paint
- actions: changeLayer
- value: Model - Buck Boost Converter Module - 1.25V-30V 3A::capacitors::Input Capacitor (C inp.)::paint

# Element: BooleanDifference

## Input Capacitor Mount

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::capacitors::Input Capacitor (C inp.)::mount
- orientation: top
- points:
  - -.84, -.1449295
  - -.84, .1544683
  - arc: -.8396194, .1563817, -.8385355, .1580038
  - -.8009671, .1955722
  - -.5512833, .1955722
  - arc: -.5018155, .1494875, -.4723029, .0886609
  - -.4723029, -.1499295
  - -.835, -.1499295
  - arc: -.8385355, -.1484651, -.84, -.1449295
- depth: .0284159
- z-position: .04
- filletEdge:
  - select: 1
  - radius: [0, 0, 0, .002, .002, .002, .002, .002]

## Input Capacitor Mount Cuts

- orientation: top
- actions: subtract

### Input Capacitor Seat

- shape: circle
- radius: .15
- depth: .03
- position: -.65, .04
- z-position: .05

### Input Capacitor Channel

- orientation: front
- points: (-.7125, .05), (-.5875, .05), (-.5725558, .08), (-.7274442, .08)
- depth: .2
- y-position: -.16

### Input Capacitor Front Pocket

- height: .26
- width: .2413065
- depth: .0145337
- position: -.64988455, -.03
- z-position: .03

### Input Capacitor Back Pocket

- height: .1776536
- width: .2413065
- depth: .018
- position: -.64988455, .1211732
- z-position: .03

### Input Capacitor Notch

- height: .17
- width: .1252307
- depth: .0165841
- position: -.64988455, .125
- z-position: .0634159

### Input Capacitor Recesses

- shape: circle
- radius: .0244532
- depth: .0165841
- positions: (-.7897172, -.0996646), (-.5102828, -.0996646)
- z-position: .0634159

# Element: Boolean

## Input Capacitor Band Border

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::capacitors::Input Capacitor (C inp.)::border
- orientation: top
- points:
  - -.47, .0007421
  - -.47, .0792746
  - arc: -.5000289, .147024, -.5512833, .1955722
  - -.5340475, .1955722
  - arc: -.4692626, .1105538, -.46, .0007421
  - -.46, -.1999295
  - -.5839876, -.1999295
  - -.5839876, -.1899295
  - -.47, -.1899295
  - -.47, -.0323883
  - arc: -.4711335, -.0351448, -.4723029, -.0378694
  - -.4723029, -.0086274
  - arc: -.4710949, -.003977, -.47, .0007421
- depth: .001
- z-position: .0400092

# Element: Boolean

## Input Capacitor Solder

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::capacitors::Input Capacitor (C inp.)::solder
- orientation: top
- depth: .0031381
- z-position: .040935

### group:input-capacitor-solder

- points:
  - -.704377, -.1546577
  - arc: -.6949685, -.1766328, -.6709179, -.1903005
  - arc: -.6293326, -.1903433, -.5998841, -.169864
  - arc: -.5968332, -.1629506, -.5957174, -.15531
  - arc: -.6054067, -.1337105, -.6291846, -.1203195
  - arc: -.6707699, -.1202768, -.7002184, -.140756
  - arc: -.7031779, -.147366, -.704377, -.1546577

### group:input-capacitor-solder

- points:
  - -.704377, .185419
  - arc: -.6949685, .2022248, -.6709179, .2126774
  - arc: -.6293326, .2127101, -.5998841, .1970483
  - arc: -.5968332, .1917612, -.5957174, .1859179
  - arc: -.6054067, .1693993, -.6291846, .1591584
  - arc: -.6707699, .1591257, -.7002184, .1747875
  - arc: -.7031779, .1798426, -.704377, .185419

# Element: BooleanDifference

## Output Capacitor Shell

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::capacitors::Output Capacitor (C out.)::shell
- LayerColor: #bebebe
- orientation: top
- shape: circle
- radius: 0.155
- depth: 0.39
- position: 0.65, 0.04
- offset: 0.05
- filletEdge:
  - select: 1
  - radius: 0.02
- actions: extrude

## Output Capacitor Groove Path

- LayerName: Default
- shape: circle
- radius: 0.155
- position: 0.65, 0.04
- offset: 0.075
- actions: curve

## Output Capacitor Groove

- curve: Output Capacitor Groove Path
- radius: 0.005
- actions: pipe, subtract

## Output Capacitor Groove Cleanup

- select: Output Capacitor Groove Path
- actions: delete

# Element: Boolean

## Output Capacitor Subtract Paint

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::capacitors::Output Capacitor (C out.)::paint
- LayerColor: #221919
- orientation: top
- height: 0.08
- width:  0.2252
- depth:  0.001
- position: 0.65, -0.07
- offset: 0.439
- actions: extrude

## Output Capacitor Round Subtract Paint

### Output Extrude Cut Curve 1

- LayerName: Default
- orientation: top
- shape: circle
- radius: 0.135
- position: 0.65, 0.04
- offset: 0.34
- actions: curve

### Output Extrude Cut Curve 2

- select: Output Extrude Cut Curve 1
- actions: offset
- value: 0.2

## Output Capacitor Paint Layers

- actions: deselectAll
- select: Output Capacitor Round Subtract Paint
- actions: extrude
- depth: .2

## Output Capacitor Paint

- actions: deselectAll
- select: Output Capacitor Subtract Paint
- actions: booleanDifference
- value: Output Capacitor Round Subtract Paint
- actions: copy
- actions: paste
- actions: deselectAll
- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::capacitors::Output Capacitor (C out.)::shell
- actions: select
- actions: booleanDifference
- value: Output Capacitor Subtract Paint[0]
- actions: deselectAll
- select: Output Capacitor Subtract Paint
- actions: changeLayer
- value: Model - Buck Boost Converter Module - 1.25V-30V 3A::capacitors::Output Capacitor (C out.)::paint

# Element: BooleanDifference

## Output Capacitor Mount

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::capacitors::Output Capacitor (C out.)::mount
- orientation: top
- points:
  - .84, -.1449295
  - .84, .1544683
  - arc: .8396194, .1563817, .8385355, .1580038
  - .8009671, .1955722
  - .5512833, .1955722
  - arc: .5018155, .1494875, .4723029, .0886609
  - .4723029, -.1499295
  - .835, -.1499295
  - arc: .8385355, -.1484651, .84, -.1449295
- depth: .0284159
- z-position: .04
- filletEdge:
  - select: 1
  - radius: [.002, .002, .002, .002, .002, 0, 0, 0]

## Output Capacitor Mount Cuts

- orientation: top
- actions: subtract

### Output Capacitor Seat

- shape: circle
- radius: .15
- depth: .03
- position: .65, .04
- z-position: .05

### Output Capacitor Channel

- orientation: front
- points: (.7125, .05), (.5875, .05), (.5725558, .08), (.7274442, .08)
- depth: .2
- y-position: -.16

### Output Capacitor Front Pocket

- height: .26
- width: .2413065
- depth: .0145337
- position: .64988455, -.03
- z-position: .03

### Output Capacitor Back Pocket

- height: .1776536
- width: .2413065
- depth: .018
- position: .64988455, .1211732
- z-position: .03

### Output Capacitor Notch

- height: .17
- width: .1252307
- depth: .0165841
- position: .64988455, .125
- z-position: .0634159

### Output Capacitor Recesses

- shape: circle
- radius: .0244532
- depth: .0165841
- positions: (.7897172, -.0996646), (.5102828, -.0996646)
- z-position: .0634159

# Element: BooleanDifference

## Output Capacitor Strip

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::capacitors::Output Capacitor (C out.)::border

### group:output-capacitor-borders

- orientation: top
- height: .003182
- width: .126
- depth: .001
- position: .777, -.1525812
- z-position: .039

## Output Capacitor Strip Gaps

- orientation: top
- shape: circle
- radius: .009
- depth: through
- positions: (.784, -.1490067), (.829, -.1490067)
- actions: subtract

# Element: Boolean

## Output Capacitor Solder

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::capacitors::Output Capacitor (C out.)::solder
- orientation: top
- depth: .0031381
- z-position: .040935

### group:output-capacitor-solder

- points:
  - .704377, -.1546577
  - arc: .6949685, -.1766328, .6709179, -.1903005
  - arc: .6293326, -.1903433, .5998841, -.169864
  - arc: .5968332, -.1629506, .5957174, -.15531
  - arc: .6054067, -.1337105, .6291846, -.1203195
  - arc: .6707699, -.1202768, .7002184, -.140756
  - arc: .7031779, -.147366, .704377, -.1546577

### group:output-capacitor-solder

- points:
  - .704377, .185419
  - arc: .6949685, .2022248, .6709179, .2126774
  - arc: .6293326, .2127101, .5998841, .1970483
  - arc: .5968332, .1917612, .5957174, .1859179
  - arc: .6054067, .1693993, .6291846, .1591584
  - arc: .6707699, .1591257, .7002184, .1747875
  - arc: .7031779, .1798426, .704377, .185419

# Element: BooleanDifference

## Diode Body

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Diode::ceramic
- orientation: top
- height: .067
- width: .1413983
- depth: .0284159
- position: -.37430085, -.3785
- z-position: .04
- chamferEdge:
  - select: 1
  - distance: [.005, 0, .005, 0]
- filletEdge:
  - select: right
    - select: 0, 1
    - radius: [.002, .002, .002, 0, .002, .002]

## Diode Pins

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Diode::pins
- orientation: front
- depth: .0473626
- y-position: -.4021813
- actions: extrude, inlay

### group:diode-pins

- points:
  - -.4484184, .0413258
  - -.4475064, .0553503
  - -.4444027, .0613786
  - -.4403441, .0613786
  - -.4403441, .0582313
  - -.4440835, .0582313
  - -.4456766, .0551415
  - -.4467662, .04
  - -.45, .04
  - -.4498657, .0411453

### group:diode-pins

- points:
  - -.3001833, .0413258
  - -.3010953, .0553503
  - -.304199, .0613786
  - -.3082576, .0613786
  - -.3082576, .0582313
  - -.3045182, .0582313
  - -.3029251, .0551415
  - -.3018355, .04
  - -.2986017, .04
  - -.298736, .0411453

# Element: Boolean

## Diode Solder

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Diode::solder
- orientation: top
- height: .0486456
- width: .0065893
- depth: .008353
- z-position: .0398779

### group:diode-solder

- position: -.44829465, -.3753329

### group:diode-solder

- position: -.30030705, -.3753329

# Element: BooleanDifference

## Controller Chip

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Controller::chip
- orientation: top
- height: .3
- width: .35
- depth: .18
- position: -.275, .17
- z-position: .04
- filletEdge:
  - select: 1
  - radius: [0, .025, 0, .025]
- filletEdge:
  - select: front
    - select: 0, 1
    - radius: [.005, .005, .005, 0, .005, .005]

## Controller Pins

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Controller::pins
- orientation: right
- points:
  - .0399069, .1819039
  - .0399069, .1769039
  - .0033882, .1769039
  - -.0069853, .1683243
  - -.0689725, .0402671
  - -.0692396, .04
  - -.13, .04
  - -.13, .042
  - -.0725523, .042
  - -.0099628, .1713017
  - .0033882, .1819039
- depth: .03
- actions: extrude, inlay

### group:controller-pins

- x-position: -.4044069

### group:controller-pins

- x-position: -.3472035

### group:controller-pins

- x-position: -.29

### group:controller-pins

- x-position: -.2327965

### group:controller-pins

- x-position: -.1755931

# Element: BooleanDifference

## Controller Back Plate

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Controller::back-plate::plate
- orientation: top
- points: (-.45, .32), (-.1, .32), (-.1201536, .37), (-.4298464, .37)
- depth: .08
- z-position: .04

## Controller Offset Ceramic

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Controller::back-plate::offset-ceramic
- orientation: front
- height: .07
- width: .2996928
- depth: .001
- position: -.275, .08
- y-position: .369
- actions: extrude, inlay

# Element: Boolean

## Controller Thermal Paste

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Controller::back-plate::thermal-paste
- orientation: top
- points: (-.1215038, .366), (-.4284962, .366), (-.4470375, .32), (-.1029625, .32)
- depth: .0015
- z-position: .12

## Controller Solder

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Controller::solder
- orientation: top
- height: .0665688
- width: .0325225
- cornerRadius: .005
- depth: .001
- z-position: .04

### group:controller-solder

- positions:
  - -.38940695, -.098174
  - -.33220345, -.098174
  - -.275, -.098174
  - -.21779655, -.098174
  - -.16059305, -.098174

# Element: BooleanDifference

## Potentiometer Shell

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Potentiometer::shell
- orientation: top
- height: .17
- width: .37
- depth: .4
- position: .265, .335
- z-position: .04

## Potentiometer Shell Cuts

- orientation: top
- actions: subtract

### Potentiometer Underside

- height: .19
- width: .33
- depth: .02
- position: .265, .335
- z-position: .03

### Potentiometer Front

- height: .02
- width: .33
- depth: .41
- position: .265, .25
- z-position: .05

### Potentiometer Knob Hole

- shape: circle
- radius: .04
- depth: .21
- position: .1282843, .3717157
- z-position: .24

### Potentiometer Shaft Hole

- shape: circle
- radius: .0195137
- depth: .0381734
- position: .1282843, .3717157
- z-position: .2118266

# Element: BooleanDifference

## Potentiometer Knob

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Potentiometer::knob
- orientation: top
- shape: circle
- radius: .0395137
- depth: .0917334
- position: .1282843, .3717157
- z-position: .3882666

## Potentiometer Knob Slot

- orientation: top
- height: .0158055
- width: .1
- depth: .04
- position: .1282843, .37171575
- z-position: .46
- actions: subtract

## Potentiometer Knob Socket

- orientation: top
- shape: circle
- radius: .0195137
- depth: .0533698
- position: .1282843, .3717157
- z-position: .37
- actions: subtract

# Element: Boolean

## Potentiometer Shaft

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Potentiometer::knob
- orientation: top
- shape: circle
- radius: .0195137
- depth: .2115432
- position: .1282843, .3717157
- z-position: .2118266

## Potentiometer Pins

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Potentiometer::pins
- orientation: top

### group:potentiometer-pins

- shape: circle
- radius: .0197565
- depth: .01
- z-position: .04
- positions: (.1825, .335), (.265, .335), (.3475, .335)

## Potentiometer Border

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Potentiometer::border
- orientation: top
- points:
  - .064, .42
  - .074, .42
  - .074, .244
  - .106, .244
  - .106, .254
  - .424, .254
  - .424, .244
  - .456, .244
  - .456, .42
  - .466, .42
  - .466, .234
  - .414, .234
  - .414, .244
  - .116, .244
  - .116, .234
  - .064, .234
- depth: .001
- z-position: .039

# Element: BooleanDifference

## Inductor Strap

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Inductor::pins
- orientation: right
- points:
  - .0771205, .04
  - .0771205, .05125
  - .0649106, .05125
  - .0649106, .085
  - -.3449106, .085
  - -.3449106, .05125
  - -.3571205, .05125
  - -.3571205, .04
- depth: .15
- x-position: .145

## Inductor Bridge Cuts

- orientation: front
- depth: .36
- y-position: -.32
- actions: subtract

### Inductor Bridge Top

- points: (.135, .0851048), (.305, .0833227), (.305, .09), (.135, .09)

### Inductor Bridge Bottom

- points: (.135, .0626048), (.305, .0608227), (.305, .03), (.135, .03)

# Element: BooleanDifference

## Inductor Shell

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Inductor::shell::body

### group:inductor-body

- orientation: top
- height: .46
- width: .46
- cornerRadius: .08
- depth: .28
- position: .22, -.14
- z-position: .06

## Inductor Shell Cuts

- orientation: top
- actions: subtract

### Inductor Cavity

- height: .36
- width: .36
- cornerRadius: .03
- depth: .24
- position: .22, -.14
- z-position: .05

### Inductor Strap Notches

- height: .48
- width: .15
- depth: .035
- position: .22, -.14
- z-position: .05

### Inductor Round Cut

- shape: circle
- radius: .19
- depth: .1
- position: .22, -.14
- z-position: .256448

# Element: BooleanDifference

## Inductor Shell Dimpled

- select: Inductor Shell

## Inductor Core Cap

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Inductor::shell::body

### group:inductor-body

- orientation: top
- shape: circle
- radius: .17
- depth: .05
- position: .22, -.14
- z-position: .29

## Inductor Dimples

- orientation: top
- points:
  - 0, .3255462
  - .0308912, .3255462
  - arc: .0450333, .3314041, .0508912, .3455462
  - .0508912, .35
  - 0, .35
- positions:
  - .0675951, .0124049
  - .3724049, .0124049
  - .0675951, -.2924049
  - .3724049, -.2924049
- actions: revolve, subtract

# Element: BooleanDifference

## Inductor Disc

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Inductor::shell::body

### group:inductor-body

- orientation: top
- shape: circle
- radius: .18
- depth: .02
- position: .22, -.14
- z-position: .0520462

## Inductor Disc Slab

- orientation: top
- height: .38
- width: .15
- depth: .04
- position: .22, -.14
- z-position: .04
- actions: subtract

# Element: Boolean

## Inductor Slit Ring

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Inductor::shell::slit
- orientation: top
- points: (.17, .3248614), (.19, .3248614), (.19, .34)
- position: .22, -.14
- actions: revolve

## Inductor Coil Path

- LayerName: Default
- orientation: top
- shape: helix
- radius: .1657354
- turns: 10
- pitch: .0198145
- position: .22, -.14
- z-position: .0788803
- actions: curve

## Inductor Coil

- LayerName: Model - Buck Boost Converter Module - 1.25V-30V 3A::Inductor::coil
- curve: Inductor Coil Path
- radius: .0077119
- actions: pipe

## Inductor Coil Cleanup

- select: Inductor Coil Path
- actions: delete
