# Assemble

This run is about an assembly: several parts that are put together. Where
this text and the guide above disagree, this text wins. Everything the
guide says about how to write a list still holds.

## What you are given

- **Parts.** Each file under "Parts" is one part of the assembly. Every
  part is a different object. A part is never another view of another
  part. Where the guide speaks of the files under "Inputs", read the files
  under "Parts" and under "Sketches".
- **Sketches.** A file under "Sketches" shows the idea: how the parts
  might sit together, or what the thing to make might look like. A sketch
  is rough. Take the arrangement from it. Where a size in a sketch and a
  size of a part or of the description disagree, the sketch gives way.
- **The description** says what to make. It may name parts by their file
  names.

## The sizes of the parts

- A part that is a Rhino model, a mesh or a STEP file comes with its
  measurements. Take every size of that part from them, and none from a
  picture of it. The pictures drawn from such a part show that part alone.
- The line "Whole model" of a part gives the box around it: its extents,
  its size and its center. These are the numbers to plan with.
- For a STEP file the box is "Box around all points". It can be a little
  larger than the part.
- A part that is a list comes as its text. Work out the box of what it
  builds from its own numbers.
- A part that is a picture, a drawing or a PDF shows what the part looks
  like. Its sizes come from the description. Where the description gives
  none, estimate them from the parts that have measurements, and keep the
  numbers round.

## Units

Write `units` in the `# Document` block.

- A mesh file does not say its unit, and its numbers are read in the unit
  of your list. So when a part is a mesh, the list takes the unit that
  mesh is in: the one the description names for it, or the one its sizes
  make plain.
- Without a mesh among the parts, use the unit of the parts that are Rhino
  models. When they disagree, use millimeters.
- A Rhino model, a STEP file and a list keep their own unit when they are
  imported, and their measurements are given in that unit. Convert them
  to the unit of your list before you plan with them.

## Coordinates

Use one set of coordinates for the whole assembly: the origin at the
middle of the footprint, and `z = 0` at the lowest face. Decide where
every part sits in these coordinates before you write the first header.

## Fit

- Parts do not run into each other. Before you write a place, compare the
  boxes of the parts near it.
- Where one part goes into another (a pin in a hole, a part in a pocket),
  leave room: 0.2 mm on each side, unless the description says otherwise.
- Where one part rests on another, their faces meet: the top of one is
  the bottom of the other, to the number.
