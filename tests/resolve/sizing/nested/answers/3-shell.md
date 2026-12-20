The leave-out now quotes the note that allows it.

<said>
- The shell is as it was; the sleeve carries the grip over it.
- The cable of the board is left out of the checks, as the report's note allows.
</said>
<list part="parts/shell.3dm">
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

- width: 3.6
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
