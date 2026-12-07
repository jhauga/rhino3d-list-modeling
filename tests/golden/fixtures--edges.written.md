# Document

- tolerance: 0.001

# Element: Boolean

## Chamfer Block

- LayerName: Test_Edges
- orientation: top
- shape: square
- width:  10
- depth:  10
- position: 1700, 0
- chamferEdge:
  - select: 1
  - distance: 1
- actions: extrude

## Chamfer Then Fillet

- LayerName: Test_Edges
- orientation: top
- shape: square
- width:  10
- depth:  10
- position: 1720, 0
- chamferEdge:
  - select: 1
  - distance: 1
- filletEdge:
  - select: 0
  - radius: 1
- actions: extrude

## Skipped Edges

- LayerName: Test_Edges
- orientation: top
- height: 2
- width:  4
- depth:  1
- position: 1740, 0
- filletEdge:
  - select: 1
  - radius: [0.2, 0, 0.2, 0]
- actions: extrude

## Fail Then Keep

- LayerName: Test_Edges
- orientation: top
- shape: square
- width:  2
- depth:  2
- position: 1760, 0
- chamferEdge:
  - select: 1
  - distance: 0.2
- filletEdge:
  - select: 0
  - radius: 3
- chamferEdge:
  - select: 0
  - distance: 0.2
- actions: extrude

# Element: BooleanDifference

## Grooved Post

- LayerName: Test_Edges
- orientation: top
- shape: circle
- radius: 1
- depth:  2
- position: 1780, 0
- actions: extrude

## Post Groove Path

- orientation: top
- shape: circle
- radius: 1
- position: 1780, 0
- offset: 1
- actions: curve

## Post Groove

- orientation: top
- curve: Post Groove Path
- radius: 0.1
- actions: pipe, subtract

## Post Groove Cleanup

- select: Post Groove Path
- actions: delete

# Element: Boolean

## Post Rims

- select: Grooved Post
- filletEdge:
  - select: top
    - at: 0.9, 1.1
    - radius: 0.03
