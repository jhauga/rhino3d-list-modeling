<!-- explain-like-i-am-5 -->
# Syntax - Quickstart

Write a first list and see it become a part, without the reasons. The
[full reference](syntax.md) has every line a list can hold, and the
[cheatsheet](syntax_cheatsheet.md) is the reminder for later.

## Options

A list is a text file. A line that starts with `#` is a header, and a line
that starts with `-` gives one value. These are the lines a first part needs:

| Line | What it says |
| --- | --- |
| `# Element: BooleanDifference` | Starts a group of parts that are built together. In this kind, some parts cut holes into the others. |
| `## Plate` | Starts a part. The name becomes the object's name in Rhino. |
| `- width: 80` | How wide the part is. |
| `- height: 40` | How tall its outline is, seen from above. |
| `- depth: 5` | How thick it is: how far the outline is pushed out into a solid. |
| `- position: 20, 0` | Where the middle of the outline is. Left out, it is `0, 0`. |
| `- radius: 5` | Makes the outline a circle of that radius. |
| `- actions: subtract` | Makes the part cut a hole. Left out, the part stays as a solid. |
| `- LayerName: Plate` | The layer the part goes on. It is made when it is not there. |

Two more lines say something about the whole list. They go in a block of
their own at the top:

| Line | What it says |
| --- | --- |
| `# Document` | Starts the block. |
| `- units: mm` | Every number without a unit is in millimeters. |

## Write your first list

This is the whole list. It makes a plate and cuts one round hole through it:

```markdown
# Document

- units: mm

# Element: BooleanDifference

## Plate

- LayerName: Plate
- width: 80
- height: 40
- depth: 5

## Hole

- radius: 5
- depth: through
- position: 20, 0
- actions: subtract
```

1. Make a new text file and name it `plate.md`.
2. Copy the list above into it.
3. Save the file.
4. In Rhino, type `ListModelingPanel`.
5. Press Enter. The **List Modeling** panel opens.
6. Select **Load List**.
7. Pick `plate.md`.

A popup says `Objects added: 1`. You should see a plate, 80 by 40 and 5
thick, on the layer `Plate`, with a round hole through it to the right of its
middle. The hole is not an object of its own: it cut the plate and is gone.

## Change it

1. Press `Ctrl+Z` once in Rhino. The plate is gone.
2. In `plate.md`, change `radius: 5` to `radius: 8`.
3. Save the file.
4. Select **Load List** and pick `plate.md` again.

You should see the same plate with a larger hole.

## Cut a threaded hole

A hole can have a screw thread inside it. One more line, `thread`, does that
on a part that cuts:

```markdown
## Tapped Hole

- thread: M3
- depth: through
- position: -20, 0
- actions: subtract
```

1. Press `Ctrl+Z` once in Rhino. The plate is gone.
2. Add the lines above to the end of `plate.md`.
3. Save the file.
4. Select **Load List** and pick `plate.md` again.

You should see a second hole, to the left of the middle, with a thread inside
it. `M3` is the size of a common small metric screw, 3 mm across; inch sizes
such as `#4-40` work too. The same line on a part that does not cut draws the
screw itself. A thread this small does not print well on a home 3D printer;
[Threads](syntax.md#threads) has the sizes and what to use for printing.

## Place a file you already have

A list can also bring in a file, such as a Rhino model or an STL mesh, and
put it at a place. The line for that is `Import`:

```markdown
## Shelf

- Import: shelf.3dm
- position: 0, 0
- z-position: 20
```

1. Put a Rhino model named `shelf.3dm` in the folder that holds `plate.md`.
2. Add the lines above to the end of `plate.md`.
3. Save the file.
4. Select **Load List** and pick `plate.md` again.

You should see the model of that file above the plate, with the middle of
the model on the place the list names. It is a block: one object that shows
the file. [Import](syntax.md#import) lists the kinds of file and how to turn
them.

## Give the plate a material

A list can also say how a part looks. A render material (a named look in
Rhino: a color, and how shiny or how clear it is) is declared in the
`# Document` block and given to a layer. It says nothing about what the part
is made of. This block declares one material, a brushed steel:

```markdown
# Document

- units: mm
- materials:
  - Brushed Steel
    - color: #b0b5b9
    - metallic: 1
    - roughness: 0.35
```

1. Press `Ctrl+Z` once in Rhino. What the last run built is gone.
2. Change the block at the top of `plate.md` so that it reads as the block
   above.
3. Under `- LayerName: Plate`, add the line `- LayerMaterial: Brushed Steel`.
4. Save the file.
5. Select **Load List** and pick `plate.md` again.
6. Select the small arrow beside the name of the viewport.
7. Select **Rendered**.

The popup now also says `Materials made: 1`. You should see the plate in gray
metal. The name after `LayerMaterial` must be spelled as it is in the block at
the top. To give one part a look of its own, write `- set-material:` and a
material's name on that part. [Materials](syntax.md#materials) has every value
a material can take.

## If something goes wrong

The popup lists warnings and errors, each with the line of the list it
belongs to. A part with an error is left out, and the rest of the list is
still built. A warning means a value could not be read and a default was used
in its place, so the part is built all the same. [Diagnostics](syntax.md#diagnostics)
lists what counts as which.
