<!-- A small list that tests/fixtures/imports.md imports as a block: four feet
     under the corners of a plate of 120 by 80. The box around what it builds
     runs from -54 to 54, from -34 to 34 and from 0 to 6, so its center is
     0, 0, 3. -->

# Document

- units: mm

# Element: Boolean

## Feet

- LayerName: Test_Imports::Feet
- shape: circle
- radius: 4
- depth: 6
- positions:
  - -50, -30
  - 50, -30
  - 50, 30
  - -50, 30
