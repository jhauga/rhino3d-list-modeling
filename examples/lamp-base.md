<!-- A desk lamp base with render materials: a round steel foot with a seat
     for a lens, a red knob with a steel cap, and a clear lens in the seat.
     The list declares its materials in the document block, gives each layer
     its material, and sets the cap's material on the part, because the cap
     has another finish than its layer. The lens is 0.2 mm smaller than its
     seat on each side. -->

# Document

- units: mm
- tolerance: 0.01
- FileName: lamp-base
- layers:
  - Foot: #b0b5b9
  - Knob: #c0392b
  - Lens: #e8f4f8
- materials:
  - Brushed Steel
    - color: #b0b5b9
    - metallic: 1
    - roughness: 0.35
  - Red ABS: #c0392b
  - Clear Lens
    - color: white
    - opacity: 0.15
    - ior: 1.5

# Element: BooleanDifference

- LayerName: Foot
- LayerMaterial: Brushed Steel

## Foot

- shape: circle
- radius: 40
- depth: 12

## Lens Seat

- shape: circle
- radius: 12
- z-position: 8
- depth: 5
- actions: subtract

# Element: Boolean

- LayerName: Knob
- LayerMaterial: Red ABS

## Knob

- shape: circle
- radius: 8
- position: 25, 0
- z-position: 12
- depth: 10

## Knob Cap

- shape: circle
- radius: 5
- position: 25, 0
- z-position: 22
- depth: 1
- set-material: Brushed Steel

# Element: Boolean

- LayerName: Lens
- LayerMaterial: Clear Lens

## Lens

- shape: circle
- radius: 11.8
- z-position: 8
- depth: 4
