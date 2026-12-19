<said>
- Grew the Front Shell and the Back Shell of the mount 0.015 in on each side and 0.015 in at the arch, with their openings, so the walls keep their thickness and the housing keeps its gap.
- Grew the Front Shell and the Back Shell of the housing 0.015 in on each side and at the arch; the cavities and the parts inside are kept.
- The housing list builds the Strain Relief, which its starting list did not.
</said>
<list part="parts/mount.3dm">
<!-- The mount of the stand-in desk display: two shells with an arched top that
     stand on a slide. Inches.
     Changed by entry 1.
     Entry 1: the shells and their openings 0.015 wider on each side and 0.015
     higher at the arch, so the walls keep their thickness.
-->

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

# Element: Boolean

## Mount Slide

- LayerName: Mount Housing::Mount Slide
- orientation: top
- width: 5.1954
- height: 2.1476
- depth: 0.258
- position: 0, 0.3943
- z-position: 0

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

## Top Tab

- shape: rectangle
- width: 0.77
- height: 0.7963
- cornerRadius: 0.385, 0.385, 0, 0
- position: 0, 4.24815
- y-position: 1.1386
- depth: 0.4
- actions: union

## Back Opening

- y-position: 0.3443
- depth: 1.0743
- points:
  - -2.4856, 0.2
  - 2.4856, 0.2
  - 2.4856, 3.2
  - arc: 0, 3.835, -2.4856, 3.2
- actions: subtract

## Tab Hole

- shape: circle
- radius: 0.133
- position: 0, 4.2613
- y-position: 1.0886
- depth: 0.5
- actions: subtract
</list>
<list part="parts/housing.3dm">
<!-- The housing of the stand-in desk display: a front shell and a back shell
     that meet at y = 0, each a hollow with an arched top, with the standoffs of
     the circuit board. Inches.
     Changed by entry 1.
     Entry 1: both shells 0.015 wider on each side and 0.015 higher at the arch;
     the cavities are kept.
     The Strain Relief on the floor of the back shell was made by hand; this list
     builds it as it is.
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
- radius: 0.048
- positions: (-2.149, 2.4463), (2.149, 2.4463)
- y-position: -0.667
- depth: 0.72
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

## Back Screw Holes

- shape: circle
- radius: 0.03
- positions: (-2.149, 2.4463), (2.149, 2.4463)
- y-position: -0.05
- depth: 0.5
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
</list>
