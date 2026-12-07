<!-- positions: one part built at several places, in order. The header owns
     the copies in that order, so Posts[2] is the third, and they all join
     the part's group. A revolve, a cutter and a curve take positions too; a
     pipe that names a curve part with copies follows the first. -->

# Element: Boolean

## Posts

### group:posts

- LayerName: Test_Patterns
- orientation: top
- shape: circle
- radius: .25
- depth: 1
- positions:
  - 2000, 0
  - 2002, 0
  - 2004, 0
  - 2006, 0
  - 2008, 0

## Pick Third

- select: Posts[2]
- actions: changeLayer
- value: Test_Patterns::Picked

# Element: Boolean

## Cones

- LayerName: Test_Patterns
- orientation: top
- points: (0, 0), (.5, 0), (0, 1)
- positions: (2000, 5), (2002, 5), (2004, 5)
- actions: revolve

# Element: BooleanDifference

## Perforated Plate

- LayerName: Test_Patterns
- orientation: top
- height: 2
- width: 10
- depth: .5
- position: 2004, 10

## Holes

- orientation: top
- shape: circle
- radius: .2
- depth: through
- positions:
  - 2000, 10
  - 2002, 10
  - 2004, 10
  - 2006, 10
  - 2008, 10
- actions: subtract

# Element: Boolean

## Rings

- LayerName: Test_Patterns
- orientation: top
- shape: circle
- radius: .5
- positions: (2000, 20), (2004, 20)
- actions: curve

## Ring Tube

- LayerName: Test_Patterns
- curve: Rings
- radius: .05
- actions: pipe
