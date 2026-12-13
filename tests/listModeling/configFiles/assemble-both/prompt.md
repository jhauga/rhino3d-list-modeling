# Assemble: a new part and the assembly

()-> NOTE: Two parts of an assembly, a plate and a hollow cube. The list builds a new part and puts all three together.

- ai-tool: claude
- model: sonnet
- effort: medium
- assemble: true
- type: both
- image:
  - "../../images/plate.stl"
  - "../../images/hollow-cube.3dm"
- output: "../../outputFiles/assemble-both-list.md"
- prompt: "The hollow cube stands on the plate, in the middle of it. Make a frame that lies on the plate around the foot of the cube and keeps it in place: a square ring, 1 inch wide and half an inch high. The numbers of the plate file are inches."
