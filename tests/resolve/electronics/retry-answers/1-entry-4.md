<said>
- Started from the housing as it is, as the notes ask: its Front Shell and Back Shell get a block in each bottom corner, with an M2 x 3 heat-set insert in the back and a 2.4 mm clearance hole with a 4.2 mm counterbore in the front, like the posts.
- Drew the Corner Screws and their Corner Screw Heads with the M2 thread.
- The Strain Relief is built again.
</said>
<list part="parts/housing.3dm">
<!-- The housing of the stand-in desk display: a front shell and a back shell
     that meet at y = 0, each a hollow with an arched top, with the standoffs of
     the circuit board. Inches.
     Changed by entry 4.
     The Strain Relief on the floor of the back shell was made by hand; this list
     builds it as it is.
     Entry 4: a block in each bottom corner of both shells, with the same screw
     joint as the posts.
-->

# Document

- units: in
- tolerance: 0.001
- FileName: housing
- layers:
  - Housing: #808080
    - front-shell: #d9d2c5
    - back-shell: #b8b0a2
    - standoffs: #c9a227
    - screws: #c0c0c0

# Element: BooleanDifference

- orientation: front

## Front Shell

- LayerName: Housing::front-shell
- y-position: -0.617
- depth: 0.617
- points:
  - -2.4295, 0.308
  - 2.4295, 0.308
  - 2.4295, 3.15
  - arc: 0, 3.7463, -2.4295, 3.15

## Front Cavity

- y-position: -0.537
- depth: 0.6
- points:
  - -2.3495, 0.388
  - 2.3495, 0.388
  - 2.3495, 3.11
  - arc: 0, 3.6663, -2.3495, 3.11
- actions: subtract

## Display Window

- shape: rectangle
- width: 2.85
- height: 1
- position: 0, 1.8988
- y-position: -0.667
- depth: 0.2
- actions: subtract

## Button Hole

- shape: circle
- radius: 0.07
- position: 0, 1.0066
- y-position: -0.667
- depth: 0.2
- actions: subtract

# Element: BooleanDifference

- orientation: front

## Front Shell Fittings

- select: Front Shell

## Front Screw Posts

- shape: circle
- radius: 0.12
- positions: (-2.149, 2.4463), (2.149, 2.4463)
- y-position: -0.56
- depth: 0.56
- actions: union

## Front Corner Blocks

- shape: rectangle
- width: 0.24
- height: 0.24
- positions: (-2.2495, 0.488), (2.2495, 0.488)
- y-position: -0.56
- depth: 0.56
- actions: union

## Button Collar

- shape: rectangle
- width: 0.4
- height: 0.4
- position: 0, 1.0066
- y-position: -0.56
- depth: 0.161
- actions: union

## Front Screw Holes

- shape: circle
- radius: 0.048
- positions: (-2.149, 2.4463), (2.149, 2.4463)
- y-position: -0.667
- depth: 0.72
- actions: subtract

## Front Corner Holes

- shape: circle
- radius: 0.0472
- positions: (-2.2395, 0.498), (2.2395, 0.498)
- y-position: -0.667
- depth: 0.72
- actions: subtract

## Front Corner Counterbores

- shape: circle
- radius: 0.0827
- positions: (-2.2395, 0.498), (2.2395, 0.498)
- y-position: -0.667
- depth: 0.14
- actions: subtract

## Collar Pocket

- shape: rectangle
- width: 0.24
- height: 0.24
- position: 0, 1.0066
- y-position: -0.537
- depth: 0.2
- actions: subtract

# Element: BooleanDifference

- orientation: front

## Back Shell

- LayerName: Housing::back-shell
- y-position: 0
- depth: 0.617
- points:
  - -2.4295, 0.308
  - 2.4295, 0.308
  - 2.4295, 3.15
  - arc: 0, 3.7463, -2.4295, 3.15

## Back Cavity

- y-position: -0.05
- depth: 0.587
- points:
  - -2.3495, 0.388
  - 2.3495, 0.388
  - 2.3495, 3.11
  - arc: 0, 3.6663, -2.3495, 3.11
- actions: subtract

# Element: BooleanDifference

- orientation: front

## Back Shell Fittings

- select: Back Shell

## Back Screw Posts

- shape: circle
- radius: 0.12
- positions: (-2.149, 2.4463), (2.149, 2.4463)
- y-position: 0
- depth: 0.56
- actions: union

## Back Corner Blocks

- shape: rectangle
- width: 0.24
- height: 0.24
- positions: (-2.2495, 0.488), (2.2495, 0.488)
- y-position: 0
- depth: 0.56
- actions: union

## Back Screw Holes

- shape: circle
- radius: 0.03
- positions: (-2.149, 2.4463), (2.149, 2.4463)
- y-position: -0.05
- depth: 0.5
- actions: subtract

## Corner Insert Holes

- shape: circle
- radius: 0.063
- positions: (-2.2395, 0.498), (2.2395, 0.498)
- y-position: -0.05
- depth: 0.21
- actions: subtract

# Element: BooleanDifference

- orientation: front

## Standoffs

- LayerName: Housing::standoffs
- shape: circle
- radius: 0.09
- positions: (-1.8, 1.9), (1.8, 1.9), (-1.8, 2.85), (1.8, 2.85)
- y-position: -0.537
- depth: 0.587

## Standoff Holes

- shape: circle
- radius: 0.035
- positions: (-1.8, 1.9), (1.8, 1.9), (-1.8, 2.85), (1.8, 2.85)
- depth: through
- actions: subtract

# Element: Boolean

## Strain Relief

- LayerName: Housing::back-shell
- orientation: front
- shape: rectangle
- width: 0.4
- height: 0.2
- position: 1.4, 0.488
- y-position: 0.3
- depth: 0.2

# Element: Boolean

- orientation: front

## Corner Screws

- LayerName: Housing::screws
- thread: M2
- depth: 0.63
- positions: (-2.2395, 0.498), (2.2395, 0.498)
- y-position: -0.527

## Corner Screw Heads

- LayerName: Housing::screws
- shape: circle
- radius: 0.0748
- depth: 0.0787
- positions: (-2.2395, 0.498), (2.2395, 0.498)
- y-position: -0.6057
</list>
<hand_steps>
- Press the two M2 x 3 heat-set inserts into the corner blocks of the back shell with a soldering iron.
</hand_steps>
