The bought board keeps its size, so the tray makes room for it: its top drops below the board, and it gets clearance holes for the board's two screws, its post process. The shell's cavity is made a little wider too, so the tray slides in.

<said>
- Tray: the top is lowered from 1.0 to 0.97 in, clear of the board, and two clearance holes of 0.16 in across take the board's screws; the tray carries both.
- Body: the cavity of the shell is 0.01 in wider on each side, so the tray slides in; the shell carries that fit.
- The cable of the board is left out of the checks, as the report's note allows.
</said>
<list part="parts/tray.3dm">
<!-- The board keeps its true size: the tray carries the room. Top at 0.97: depth 0.97 - 0.5 = 0.47.
     Screw holes: the screws are 0.1 in square, 0.0707 in from center to corner: radius 0.08. -->

# Document

- units: in
- tolerance: 0.001
- FileName: tray
- layers:
  - Tray: #2e6da4

# Element: BooleanDifference

## Tray

- LayerName: Tray
- width: 3
- height: 1.2
- depth: 0.47
- position: 0, 0
- z-position: 0.5

## Screw Holes

- shape: circle
- radius: 0.08
- depth: 0.7
- positions: (-1, 0), (1, 0)
- z-position: 0.4
- actions: subtract
</list>
<list part="parts/shell.3dm">
<!-- The cavity is 0.01 in wider on each side: 3.6 + 2 x 0.01 = 3.62. The shell carries it. -->

# Document

- units: in
- tolerance: 0.001
- FileName: shell
- layers:
  - Shell: #c8c8c8

# Element: BooleanDifference

## Body

- LayerName: Shell
- width: 4
- height: 2
- depth: 3
- position: 0, 0
- z-position: 0

## Cavity

- width: 3.62
- height: 1.6
- depth: 3.3
- position: 0, 0
- z-position: -0.5
- actions: subtract

# Element: Boolean

## Back Plate

- LayerName: Shell
- width: 4.6
- height: 0.2
- depth: 3.6
- position: 0, 1.1
- z-position: -0.3
</list>
<leave_out>
- parts/board.3dm: Cable - "Ignore the cable of parts/board.3dm"
</leave_out>
