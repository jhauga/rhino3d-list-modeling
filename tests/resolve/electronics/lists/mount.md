<!-- A stand-in for the mount of a desk display: two shells with an arched top
     that stand on a slide, and a tab with a hole on top of the back shell.
     It has the outer size of the part it stands for and the features the
     resolve suite changes: the outside walls, the arch, and the tab.
     Inches. The housing sits in the opening of the shells. -->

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
  - -2.5977, 0.258
  - 2.5977, 0.258
  - 2.5977, 3.3
  - arc: 0, 3.9798, -2.5977, 3.3

## Front Opening

- y-position: -0.8
- depth: 1.3
- points:
  - -2.4377, 0.2
  - 2.4377, 0.2
  - 2.4377, 3.2
  - arc: 0, 3.82, -2.4377, 3.2
- actions: subtract

# Element: BooleanDifference

- orientation: front

## Back Shell

- LayerName: Mount Housing::shells::back-shell
- y-position: 0.3943
- depth: 1.1443
- points:
  - -2.5977, 0.258
  - 2.5977, 0.258
  - 2.5977, 3.3
  - arc: 0, 3.9798, -2.5977, 3.3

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
  - -2.4706, 0.2
  - 2.4706, 0.2
  - 2.4706, 3.2
  - arc: 0, 3.82, -2.4706, 3.2
- actions: subtract

## Tab Hole

- shape: circle
- radius: 0.133
- position: 0, 4.2613
- y-position: 1.0886
- depth: 0.5
- actions: subtract
