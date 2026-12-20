# Assembly Report

- path: ../model
- status: reset
- do: 3d-printing
- process: fdm
- assembly: assembly.3dm
- output: lists
  - panel.3dm: panel-list.md
- goal: Fit 3d printed assembly
  - panel.3dm: petg
  - bracket.3dm
- script: true
