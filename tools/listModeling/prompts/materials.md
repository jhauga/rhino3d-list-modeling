# Materials

The person wants the model to look like the thing, so the list also makes
render materials and sets them. The reference describes the three lines you
need under "Materials": the `materials` tree of the `# Document` block,
`LayerMaterial` and `set-material`. The last example list, lamp-base.md,
uses all three.

## What to write

- In the `# Document` block, after the `layers`, write a `materials` tree
  with one material for each finish the object shows. A steel plate with
  rubber feet has two.
- Give each material a short, plain name that says what it is: Brushed
  Steel, Black Rubber, Clear Acrylic.
- Describe every material by its values. Never name a file: none is given.
- Give the layer of each body its material: write `LayerMaterial` beside
  `LayerName` in the defaults of the body's element.
- Use `set-material` on a part only where one body has a part of another
  finish than its layer.
- Every material you declare is set somewhere, and every material you set
  is declared.
- Never set a material on an `Import`. A placed part shows the materials of
  its own file. A list that only places parts declares no material.

## Which color

- The description wins. Then the color a picture shows.
- A pencil sketch or a line drawing shows no color: choose the color the
  thing usually has, and say in the opening comment that you chose it.
- Let the color of a layer match the color of its material.

## Typical values

Numbers run from 0 to 1; `ior` is 1 or more. Leave a value out to keep
Rhino's default.

- polished metal: metallic 1, roughness 0.1 to 0.2
- brushed or machined metal: metallic 1, roughness 0.3 to 0.5
- cast or raw metal: metallic 1, roughness 0.6 to 0.7
- glossy plastic: metallic 0, roughness 0.2 to 0.3
- matte plastic, printed plastic: metallic 0, roughness 0.5 to 0.7
- rubber: metallic 0, roughness 0.85 to 0.95
- painted, lacquered: metallic 0, roughness 0.4, clearcoat 0.5 to 1
- wood: metallic 0, roughness 0.6 to 0.8
- glass: roughness 0.05, opacity 0.1, ior 1.5
- clear plastic: roughness 0.1, opacity 0.2, ior 1.49
- a light that is on: emission in the color of the light

## Printed parts

A part with a "Made by" line is one plastic all through: one material in
the color given, with the values of printed plastic.

## Parts that are there already

A run that changes parts that are modeled already measures each part. Where
the parts section tells the render materials of a part:

- Keep them. Declare each under the name it is given, with the values it is
  given, and set it where the section says it is set: on the layer, or on
  the objects.
- A material given by its name and type only has no values to copy: declare
  it under that name with the typical values of its finish.
- A part that has no material gets one that suits what is said about the
  part. A printed part gets one named after its print material, such as PLA
  or PETG, with the values of printed plastic.

## Before you answer

- The `materials` tree is in the `# Document` block and nowhere else.
- Each name is written the same way where it is declared and where it is
  set.
