# Assembly Report

- assembly: assembly.3dm
- goal: Every printed part fits the parts it touches.
- printed parts:
  - parts/mount.3dm: pla
  - parts/housing.3dm: petg

- master: parts/mount.3dm
  - issue: the wall is longer
  - affected parts:
    - housing.3dm

## Housing

- master: parts/housing.3dm
  - issue: the corner blocks are missing
