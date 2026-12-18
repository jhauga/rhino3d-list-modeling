# Assembly Report

- assembly: assembly.3dm

## Mount

- master: parts/mount.3dm
  - issue: outside walls length
    - x-size: +0.015 each side
    - z-size: +0.015 from arc
  - affected parts:
    - housing.3dm
      - do: Extend corresponding walls, but do not modify inner parts that house electronic part circuit assemblies

- master: parts/mount.3dm
  - issue: Method of mounting to wall surface has changed to use double sided VHB tape, and top most extrusion with hole no longer needed
    - do: Remove top-most element with hole where surface is kept with flush fillet after removal
  - affected parts:
    - none

## Housing

- master: parts/housing.3dm
  - issue: hole threading
    - do: use boltGen (installed plugin) then scale 2D threads and booleanDiff to make threads for each hole relative to holes radius/diameter
  - affected parts:
    - unknown (maybe none)

- master: parts/housing.3dm
  - issue: Fastening current threaded `front` and `back` parts
    - do: Add bottom corner rectangular element to `front` and `back` so that similar/duplicate thread holes match and can be used to join part

- master: parts/housing.3dm
  - issue: deprecate use of button and use mini micro slide switch instead
    - do: replace button component with mini micro slide switch component handling negative space to fit new component
  - affected parts:
    - add: new small circuit board
    - circuitBoard.3dm
      - do wire surface facing mini switch with mock wires

- master: parts/housing.3dm
  - issue: circuit with esp32 and buck boost converter too close to lcd
    - do: extend mount holes of circuit so as to give more gap for lcd
  - affected parts:
    - unknown
