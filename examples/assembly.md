<!-- An assembly made from other lists: a plate with feet carries two brackets,
     and a spacer of this list's own lies between them. Each imported list is
     built as a block and placed by the center of the box around it, so where
     it sits in its own file does not matter. The paths start at the folder of
     this file. The brackets share one Import line, written on the header
     above them, and the back one is turned half way round. -->

# Element: Boolean

## Plate

- Import: plate-with-feet.md
- LayerName: Assembly::Plate
- position: 0, 0
- z-position: .5

## Brackets

- Import: bracket.md
- LayerName: Assembly::Brackets
- z-position: 1.25

### Front Bracket

- position: 0, -2

### Back Bracket

- position: 0, 2
- rotation: 180

## Spacer

- LayerName: Assembly::Spacer
- LayerColor: Dark Gray
- width: 7
- height: 2
- depth: .5
- position: 0, 0
- z-position: 1
