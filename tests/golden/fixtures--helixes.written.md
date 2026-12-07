# Element: Boolean

## Left Hand

- LayerName: Test_Helixes
- orientation: top
- shape: helix
- radius: 2
- turns: 3
- pitch: 0.5
- position: 1600, 0
- actions: curve

## Right Hand

- LayerName: Test_Helixes
- orientation: top
- shape: helix
- radius: 2
- turns: -2.5
- pitch: 0.4
- position: 1610, 0
- actions: curve

## Whole Rise

- LayerName: Test_Helixes
- orientation: top
- shape: helix
- radius: 2
- turns: 4
- depth:  2
- position: 1620, 0
- actions: curve

## Front Helix

- LayerName: Test_Helixes
- orientation: front
- shape: helix
- radius: 1
- turns: 1
- pitch: 1
- position: 1630, 0
- actions: curve

## Coil Path

- LayerName: Test_Helixes
- orientation: top
- shape: helix
- radius: 2
- turns: 3
- pitch: 0.5
- position: 1640, 0
- actions: curve

## Coil

- LayerName: Test_Helixes
- orientation: top
- curve: Coil Path
- radius: 0.1
- actions: pipe

## Coil Cleanup

- select: Coil Path
- actions: delete
