# Element: Boolean

## Posts

### group:posts

- LayerName: Test_Patterns
- orientation: top
- shape: circle
- radius: 0.25
- depth:  1
- positions:
  - 2000, 0
  - 2002, 0
  - 2004, 0
  - 2006, 0
  - 2008, 0
- actions: extrude

## Pick Third

- select: Posts[2]
- actions: changeLayer
- value: Test_Patterns::Picked

# Element: Boolean

## Cones

- LayerName: Test_Patterns
- orientation: top
- points: (0, 0), (0.5, 0), (0, 1)
- positions: (2000, 5), (2002, 5), (2004, 5)
- actions: revolve

# Element: BooleanDifference

## Perforated Plate

- LayerName: Test_Patterns
- orientation: top
- height: 2
- width:  10
- depth:  0.5
- position: 2004, 10
- actions: extrude

## Holes

- orientation: top
- shape: circle
- radius: 0.2
- depth:  through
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
- radius: 0.5
- positions: (2000, 20), (2004, 20)
- actions: curve

## Ring Tube

- LayerName: Test_Patterns
- orientation: top
- curve: Rings
- radius: 0.05
- actions: pipe
