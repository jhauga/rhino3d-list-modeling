<said>
- Took the Top Tab and the Tab Hole out of the list of the mount: the Back Shell ends at its arch now, as flush as the front one.
- A fillet where the tab was is left out: the arch has no edge there.
</said>
<list part="parts/mount.3dm">
<!-- The mount of the stand-in desk display: two shells with an arched top that
     stand on a slide. Inches.
     Changed by entries 1 and 2.
     Entry 1: the shells and their openings 0.015 wider on each side and 0.015
     higher at the arch, so the walls keep their thickness.
     Entry 2: the tab on top of the back shell and its hole are gone.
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

## Back Opening

- y-position: 0.3443
- depth: 1.0743
- points:
  - -2.4856, 0.2
  - 2.4856, 0.2
  - 2.4856, 3.2
  - arc: 0, 3.835, -2.4856, 3.2
- actions: subtract
</list>
