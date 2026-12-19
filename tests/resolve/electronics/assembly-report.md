# Assembly Report

- ai-tool: claude
- model: opus5.5
- effort: high
- timeout: none
- assembly: assembly.3dm
- process: fdm
- goal: Every printed part must fit the parts it touches once printed. Size the printed parts up or down by the 3d-printing skill so they fit together; bought parts keep their true size.
- printed parts:
  - parts/housing.3dm: pla
  - parts/mount.3dm: pla
  - parts/cover.3dm: tpu

## Mount

- master: parts/mount.3dm
  - list: parts/mount.md
  - issue: outside walls length
    - x-size: +0.015 each side
    - z-size: +0.015 from arc
  - affected parts:
    - housing.3dm
      - do: Extend corresponding walls, but do not modify inner parts that house electronic part circuit assemblies

- master: parts/mount.3dm
  - list: parts/mount.md
  - issue: Method of mounting to wall surface has changed to use double sided VHB tape, and top most extrusion with hole no longer needed
    - do: Remove top-most element with hole where surface is kept with flush fillet after removal
  - affected parts:
    - none

## Housing

- master: parts/housing.3dm
  - issue: screw joints: no thread was made in the holes or on the screws
    - do: join the front and back shells, and the mount to the housing, with brass heat-set inserts and common metric screws sized by the fastener tables of the 3d-printing skill. The part that holds the thread gets the insert hole in a boss; the part the screw passes through gets a clearance hole and a counterbore for the head. Draw each screw with its ISO thread
  - affected parts:
    - mount.3dm
      - list: parts/mount.md

- master: parts/housing.3dm
  - issue: Fastening current threaded `front` and `back` parts
    - do: Add bottom corner rectangular element to `front` and `back` so that similar/duplicate thread holes match and can be used to join part

- master: parts/housing.3dm
  - issue: deprecate use of button and use mini micro slide switch instead
    - do: replace button component with mini micro slide switch component handling negative space to fit new component
  - affected parts:
    - add: new small circuit board
    - circuitBoard.3dm
      - list: parts/circuitBoard.md
      - do wire surface facing mini switch with mock wires

- master: parts/housing.3dm
  - issue: circuit with esp32 and buck boost converter too close to lcd
    - do: move the circuit board, with the esp32 and the buck boost converter, further back from the lcd, so that nothing on the board comes closer to the lcd than 0.1 in. Its cradle in the back shell moves with it, and the back shell grows deeper where it has to
  - affected parts:
    - unknown

## Cover

- master: sketch/cover.3dm
  - issue: add the cover to the assembly; it is printed in TPU and goes over the mount
    - do: place it over the mount as its shape shows, and size its inside to grip the mount by the TPU figures of the 3d-printing skill, after the mount's new size
  - affected parts:
    - add: parts/cover.3dm
    - assembly.3dm
