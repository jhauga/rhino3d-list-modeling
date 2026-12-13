# Assemble: a new part

()-> NOTE: Two parts of an assembly, a plate and a hollow cube. The list is a new part that fits them.

- ai-tool: claude
- model: sonnet
- effort: medium
- assemble: true
- type: model
- image:
  - "../../images/plate.stl"
  - "../../images/hollow-cube.3dm"
- output: "../../outputFiles/assemble-model-list.md"
- prompt: "The hollow cube stands on the plate, in the middle of it. Make a frame that lies on the plate around the foot of the cube and keeps it in place: a square ring, 1 inch wide and half an inch high. The numbers of the plate file are inches."
