# Document

- units: mm
- tolerance: 0.01
- FileName: lamp-base.3dm
- layers:
  - Foot: #b0b5b9
  - Knob: #c0392b
  - Lens: #e8f4f8
- materials:
  - Brushed Steel
    - color: #b0b5b9
    - metallic: 1
    - roughness: 0.35
  - Red ABS
    - color: #c0392b
  - Clear Lens
    - color: white
    - opacity: 0.15
    - ior: 1.5

# Element: BooleanDifference

## Foot

- LayerName: Foot
- LayerMaterial: Brushed Steel
- orientation: top
- shape: circle
- radius: 40
- depth:  12
- position: 0, 0
- actions: extrude

## Lens Seat

- LayerName: Foot
- LayerMaterial: Brushed Steel
- orientation: top
- shape: circle
- radius: 12
- depth:  5
- position: 0, 0
- offset: 8
- actions: subtract

# Element: Boolean

## Knob

- LayerName: Knob
- LayerMaterial: Red ABS
- orientation: top
- shape: circle
- radius: 8
- depth:  10
- position: 25, 0
- offset: 12
- actions: extrude

## Knob Cap

- LayerName: Knob
- LayerMaterial: Red ABS
- orientation: top
- shape: circle
- radius: 5
- depth:  1
- position: 25, 0
- offset: 22
- set-material: Brushed Steel
- actions: extrude

# Element: Boolean

## Lens

- LayerName: Lens
- LayerMaterial: Clear Lens
- orientation: top
- shape: circle
- radius: 11.8
- depth:  4
- position: 0, 0
- offset: 8
- actions: extrude
