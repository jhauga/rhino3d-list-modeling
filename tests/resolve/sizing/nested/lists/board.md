<!-- A stand-in for a bought circuit board on the tray: the board, a cable that runs up through
     the top of the shell and of the sleeve, and two screws that run down into the tray. The
     report's notes allow the cable and the screws to be left out of the overlap checks. Inches. -->

# Document

- units: in
- tolerance: 0.001
- FileName: board
- layers:
  - Board: #1e6b3a
  - Cable: #b03030
  - Screws: #808080

# Element: Boolean

## Board

- LayerName: Board
- width: 2.4
- height: 0.8
- depth: 0.1
- position: 0, 0
- z-position: 0.98

# Element: Cable

## Cable

- LayerName: Cable
- width: 0.1
- height: 0.1
- depth: 2.42
- position: 1.05, 0
- z-position: 1.08

# Element: Screws

## Screw A

- LayerName: Screws
- width: 0.1
- height: 0.1
- depth: 0.48
- position: -1, 0
- z-position: 0.6

## Screw B

- LayerName: Screws
- width: 0.1
- height: 0.1
- depth: 0.48
- position: 1, 0
- z-position: 0.6
