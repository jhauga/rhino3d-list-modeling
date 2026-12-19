<!-- A stand-in for a cover printed in TPU: a band that wraps over the arch of
     the stand-in mount, as it was before the resolve suite grew the mount.
     Its inside is the outside of the mount, 0.1 mm smaller on each side, so
     the band grips it; its wall is 0.08 thick. Inches, in the coordinates of
     the mount. The resolve suite builds it beside the assembly, not in it:
     the report asks for it to be added. -->

# Document

- units: in
- tolerance: 0.001
- FileName: cover
- layers:
  - Cover: #2f2f2f
    - band: #3a3a3a

# Element: Boolean

- orientation: front

## Band

- LayerName: Cover::band
- y-position: 0.2
- depth: 0.4
- points:
  - -2.6738, 1
  - -2.5938, 1
  - -2.5938, 3.3
  - arc: 0, 3.9759, 2.5938, 3.3
  - 2.5938, 1
  - 2.6738, 1
  - 2.6738, 3.3
  - arc: 0, 4.0559, -2.6738, 3.3
