<said>
- The shells join with two M2 x 16 socket head screws: M2 x 3 heat-set inserts in 3.2 mm holes in the Back Screw Posts of the Back Shell, 2.4 mm clearance holes and 4.2 mm counterbores in the Front Shell.
- The mount joins the housing with two M2 x 8 screws from under the Mount Slide into inserts in two bosses on the floor of the Back Shell.
- Drew the Shell Screws, the Mount Screws and their Screw Heads with the M2 thread.
- The Strain Relief is built again.
</said>
<list part="parts/housing.3dm">
<!-- The housing of the stand-in desk display: a front shell and a back shell
     that meet at y = 0, each a hollow with an arched top, with the standoffs of
     the circuit board. Inches.
     Changed by entries 1 and 3.
     Entry 1: both shells 0.015 wider on each side and 0.015 higher at the arch;
     the cavities are kept.
     The Strain Relief on the floor of the back shell was made by hand; this list
     builds it as it is.
     Entry 3: the shells join with two M2 x 16 socket head screws into M2 x 3
     heat-set inserts in the back posts, which are the bosses; clearance holes and
     counterbores in the front posts; two floor bosses with inserts take the screws
     of the mount.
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
  - -2.4445, 0.308
  - 2.4445, 0.308
  - 2.4445, 3.15
  - arc: 0, 3.7613, -2.4445, 3.15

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
- radius: 0.0472
- positions: (-2.149, 2.4463), (2.149, 2.4463)
- y-position: -0.667
- depth: 0.72
- actions: subtract

## Front Counterbores

- shape: circle
- radius: 0.0827
- positions: (-2.149, 2.4463), (2.149, 2.4463)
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
  - -2.4445, 0.308
  - 2.4445, 0.308
  - 2.4445, 3.15
  - arc: 0, 3.7613, -2.4445, 3.15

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

## Floor Bosses

- orientation: top
- shape: circle
- radius: 0.115
- positions: (-0.9, 0.3), (0.9, 0.3)
- z-position: 0.368
- depth: 0.132
- actions: union

## Insert Holes

- shape: circle
- radius: 0.063
- positions: (-2.149, 2.4463), (2.149, 2.4463)
- y-position: -0.05
- depth: 0.21
- actions: subtract

## Floor Insert Holes

- orientation: top
- shape: circle
- radius: 0.063
- positions: (-0.9, 0.3), (0.9, 0.3)
- z-position: 0.258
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

## Shell Screws

- LayerName: Housing::screws
- thread: M2
- depth: 0.63
- positions: (-2.149, 2.4463), (2.149, 2.4463)
- y-position: -0.527

## Shell Screw Heads

- LayerName: Housing::screws
- shape: circle
- radius: 0.0748
- depth: 0.0787
- positions: (-2.149, 2.4463), (2.149, 2.4463)
- y-position: -0.6057
</list>
<list part="parts/mount.3dm">
<!-- The mount of the stand-in desk display: two shells with an arched top that
     stand on a slide. Inches.
     Changed by entries 1, 2 and 3.
     Entry 1: the shells and their openings 0.015 wider on each side and 0.015
     higher at the arch, so the walls keep their thickness.
     Entry 2: the tab on top of the back shell and its hole are gone.
     Entry 3: two M2 x 8 socket head screws from under the slide into M2 x 3
     heat-set inserts in the floor of the housing: 2.4 mm clearance holes and
     4.2 mm counterbores 2 mm deep, by the fastener tables of the 3d-printing skill. -->

# Document

- units: in
- tolerance: 0.001
- FileName: mount
- layers:
  - Mount Housing: #808080
    - shells
      - front-shell: #c8c8c8
      - back-shell: #a0a0a0
    - Mount Slide: #2e6da4
    - screws: #c0c0c0

# Element: BooleanDifference

## Mount Slide

- LayerName: Mount Housing::Mount Slide
- orientation: top
- width: 5.1954
- height: 2.1476
- depth: 0.258
- position: 0, 0.3943
- z-position: 0

## Slide Screw Holes

- orientation: top
- shape: circle
- radius: 0.0472
- positions: (-0.9, 0.3), (0.9, 0.3)
- z-position: -0.05
- depth: 0.4
- actions: subtract

## Slide Counterbores

- orientation: top
- shape: circle
- radius: 0.0827
- positions: (-0.9, 0.3), (0.9, 0.3)
- z-position: -0.05
- depth: 0.14
- actions: subtract

# Element: BooleanDifference

- orientation: front

## Front Shell

- LayerName: Mount Housing::shells::front-shell
- y-position: -0.75
- depth: 1.1443
- points:
  - -2.6127, 0.258
  - 2.6127, 0.258
  - 2.6127, 3.3
  - arc: 0, 3.9948, -2.6127, 3.3

## Front Opening

- y-position: -0.8
- depth: 1.3
- points:
  - -2.4527, 0.2
  - 2.4527, 0.2
  - 2.4527, 3.2
  - arc: 0, 3.835, -2.4527, 3.2
- actions: subtract

# Element: BooleanDifference

- orientation: front

## Back Shell

- LayerName: Mount Housing::shells::back-shell
- y-position: 0.3943
- depth: 1.1443
- points:
  - -2.6127, 0.258
  - 2.6127, 0.258
  - 2.6127, 3.3
  - arc: 0, 3.9948, -2.6127, 3.3

## Back Opening

- y-position: 0.3443
- depth: 1.0743
- points:
  - -2.4856, 0.2
  - 2.4856, 0.2
  - 2.4856, 3.2
  - arc: 0, 3.835, -2.4856, 3.2
- actions: subtract

# Element: Boolean

- orientation: top

## Mount Screws

- LayerName: Mount Housing::screws
- thread: M2
- depth: 0.315
- positions: (-0.9, 0.3), (0.9, 0.3)
- z-position: 0.09

## Mount Screw Heads

- LayerName: Mount Housing::screws
- shape: circle
- radius: 0.0748
- depth: 0.0787
- positions: (-0.9, 0.3), (0.9, 0.3)
- z-position: 0.0113
</list>
<hand_steps>
- Press the four M2 x 3 heat-set inserts into the back posts and the floor bosses of the housing with a soldering iron.
</hand_steps>
