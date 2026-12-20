<!-- The nested kit of the resolve suite: a TPU sleeve over a PLA shell, a PLA tray in the shell,
     and a bought board on the tray. Each part is placed as a linked block where its list drew
     it, by the center of the box around it. Inches. -->

# Document

- units: in
- tolerance: 0.001
- FileName: assembly
- layers:
  - Assembly: #808080

# Element: Boolean

## Sleeve

- Import: parts/sleeve.3dm
- LayerName: Assembly
- position: 0, -0.1
- z-position: 1.6

## Shell

- Import: parts/shell.3dm
- LayerName: Assembly
- position: 0, 0.1
- z-position: 1.5

## Tray

- Import: parts/tray.3dm
- LayerName: Assembly
- position: 0, 0
- z-position: 0.75

## Board

- Import: parts/board.3dm
- LayerName: Assembly
- position: 0, 0
- z-position: 2.05
