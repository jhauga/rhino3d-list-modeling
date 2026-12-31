# Usage

Three ways in: a command with three routes, a dockable panel, and a scripting
object for Python and other plugins.

If you want the steps without the reasons, read the
[quickstart](usage_quickstart.md). If you know the feature and want one fact,
read the [cheatsheet](usage_cheatsheet.md).

## The `ListModeling` command

Type `ListModeling` and pick a route:

```text
Select Route ( Import  Steps  GenerateFromSelection )
```

Type `I`, `S` or `G`, or click the option.

### Import

Opens a file picker for a `.txt` or `.md` list, parses it, builds the
geometry, and shows a completion popup with the object count and any warnings.
When the list names its model with `FileName`, an offer to save the model
under that name follows (see
[Saving under the list's file name](#saving-under-the-lists-file-name)).

In scripted mode the path is read from the command line instead, which is how
macros and other plugins call it:

```text
-ListModeling Import "C:\Projects\sample\lists\bracket.md"
```

A scripted call shows no popup and makes no offer to save.

### Steps

Builds a list one prompt at a time and runs it at the end. The prompts follow
the property order of the syntax:

```text
Element type <Boolean> ( Boolean  BooleanDifference  BooleanUnion  Loft  Revolve  Sweep1  Sweep2 )
Part name <Part 1>
LayerName (Enter for current layer) <Default>
LayerColor (name, #hex, or r,g,b; Enter for default)
Orientation <Top> ( Top  Bottom  Front  Back  Right  Left )
Shape <Rectangle> ( Rectangle  Circle  Ellipse  Polygon )
Height (inches) <1>
Width (inches) <1>
Action <Extrude> ( Extrude  Subtract  Union  Curve )
Depth (inches) <1>
Position (x,y) <0,0>
Add another part <No> ( Yes  No )
```

Numbers are in the model's units. Press `Enter` to accept a default and `Esc`
to cancel; nothing is built until the last prompt is answered.

When the element type is `BooleanDifference` and no part was given the
`subtract` action, one more prompt decides where the cutters come from:

```text
As BooleanDifference <Input> ( Command  Input )
```

- **Command**: the extruded solids are built and selected, then Rhino's own
  `BooleanDifference` takes over with its usual prompt,
  `Select surfaces or polysurfaces to subtract with`. Pick the cutters in the
  viewport and finish the command as normal.
- **Input**: a group identifier is asked for, then the part prompts repeat for
  each cutter with the action fixed to `subtract`. Everything is built in one
  go, and the cutters are applied together as one group.
- **Esc** at that prompt cancels without building.

The list built by Steps is appended to the document's embedded list, so it can
be reviewed, edited and rerun from the panel.

### GenerateFromSelection

Select solids, surfaces, meshes or curves and the plugin writes a list that
describes them. The model decides the values:

- The thinnest bounding box extent is the depth axis, which picks the
  orientation: Z thin gives `top`, Y thin gives `front`, X thin gives `right`.
- The other two extents are the width and height; the box center on that face
  is the position; the box start along the depth axis is written as `offset`
  when it is not zero.
- A planar cap perpendicular to the depth axis is tested for a circle, an
  ellipse or a regular polygon. Anything else is written as a rectangle.
- Objects on the same layer share one `# Element: Boolean` block, and the
  layer name and color are written on every part. A nested layer is written as
  its full path, in the quoted form `"Shop", "Posts"`.
- Curves become `curve` parts, everything else becomes `extrude` parts.

The generated text uses `-` bullets. It is printed to the command line,
appended to the embedded list, and the panel opens to show it. Values are
rounded to four decimals in model units. The panel menu's
**Generate from Selection** does the same for the objects already selected.

Generation describes each object's outer extent only. Holes and other
subtracted features are not inferred, so a board with mount holes comes back
as a plain board; add the `subtract` parts by hand. Fillets and pipes are not
recognized either: a filleted solid comes back as its plain outline, and a
pipe as the box around it.

## The panel

Run `ListModelingPanel` to toggle the panel, or open **List Modeling** from
the Panels menu. It docks and floats like any Rhino panel.

```text
List Modeling                                            [ ≡ ]
[ Load List ]
Embedded List
+----+-------------------------------------------------------+
|  1 | # Element: Boolean                                    |
|  2 |                                                       |
|  3 | ## Plate                                              |
|  4 |                                                       |
|  5 | - width: 10                                           |
+----+-------------------------------------------------------+
[ Submit List ]
```

- **Load List** picks a `.txt` or `.md` file and runs it immediately.
- **Embedded List** is a plain text editor. Its content is stored with the
  document and saved inside the `.3dm`, so the list travels with the model.
- Line numbers stand beside the editor, one per line of the list, blank lines
  included, level with their lines as the editor scrolls. With Wrap Words on,
  a long line takes several rows and its number stands at its first row.
- **Submit List** writes the editor text to a temporary file, runs that file
  through the same loader as Load List, and deletes the temporary file when
  the run finishes.
- The **≡** menu offers, in this order:
  - **Generate from Selection**: describes the objects selected in the model
    and appends the list to the embedded list, the same way the
    `GenerateFromSelection` route does. The summary and any diagnostics go to
    the command line. With nothing selected, it starts the command's own object
    picker.
  - **Export List to File**: saves the editor text as `.md` or `.txt`.
  - **Import File to Embedded List**: replaces the editor text with a file's
    content without running it.
  - **Wrap Words**: a check item. When it is checked the editor wraps long
    lines, so nothing has to be scrolled sideways. The choice is remembered
    between sessions; it is off at first.
  - **Close Panel**.

Every run ends with the popup `Script called from 'List Modeling' is
complete`, followed by the object count and any warnings or errors.

### Saving under the list's file name

A list can name the model it builds, with a `FileName` line in its
`# Document` block (see [Syntax](syntax.md#the-models-file-name)). When such a
list is run with **Load List**, **Submit List** or the `Import` route, and the
open model is another file or has not been saved yet, the plugin offers to
save it under that name:

1. The completion popup comes first, as after every run.
2. A second popup, titled `List Modeling`, names the model the list asks for
   and the model that is open, and asks whether to run Save As now.
3. **Yes** opens the Save As window with the name filled in. Confirming it
   saves the model under that name, and the open model is that file from then
   on. Cancelling the window changes nothing.
4. **No** changes nothing. The model is as if the list had no `FileName`.

- The Save As window starts in the folder a full path in `FileName` names.
  Without one it starts in the folder of the open model, and for a model that
  was never saved in the folder of the list file. A folder written in front of
  the name is looked for under it. Submit List has no list file, so for a
  model that was never saved the window starts where it last was.
- The window asks before it replaces a file.
- On Rhino for Mac, and whenever the window cannot be opened with the name
  filled in, the name is copied to the clipboard and Rhino's own Save As is
  started, so the name can be pasted. The question says so beforehand.
- Nothing is offered after a run with errors, because the model is then not
  what the list describes, and nothing when the open model already has that
  name.
- A script is never asked. A scripted `-ListModeling`, the scripting object,
  and a run while popups are suppressed write one line to the command line
  instead: the list names a model, and Save As is offered when a person runs
  the list.

## Scripting

The plugin exposes an object through Rhino's standard plugin-object
mechanism. From Python inside Rhino:

```python
import rhinoscriptsyntax as rs

lm = rs.GetPlugInObject("ListModeling")
ok = lm.RunFile(r"C:\Projects\sample\lists\bracket.md")
if not ok:
    print(lm.LastSummary)

text = lm.GenerateFromSelection()   # "" when nothing is selected
lm.SetEmbeddedList(text)            # shows up in the panel
```

| Member | Purpose |
| --- | --- |
| `RunFile(path)` | Parse and run a list file. Returns `True` when no errors occurred. |
| `RunText(text)` | Parse and run list text directly. |
| `GenerateFromSelection()` | List text describing the current selection. |
| `GetEmbeddedList()` / `SetEmbeddedList(text)` | Read or replace the document's embedded list. |
| `LastSummary` | Details of the most recent run. |
| `LastFileName` | The model the list of the most recent run names with `FileName`, ending in `.3dm`; an empty string when it names none. |
| `SaveModelAs(path)` | Saves the active document under a new name, as Save As does: afterwards the document has that name and path. `.3dm` is added when it is missing, a missing folder is made, and a file that is there is replaced without a question. Give a full path. Returns `True` when the document has the new path. |
| `SuppressPopups` | Set to `True` to stop the panel's completion popup while running in the background, then set it back. |
| `Version` | Plugin version string. |

Script calls report to the command line and never show a popup. A run through
the object saves nothing by itself, also when the list has a `FileName`: read
`LastFileName` and call `SaveModelAs` to save. How another
plugin reaches the same object is described in
[docs/compatibility.md](compatibility.md), the contract the sibling
`rhino3d-markdown-notes` plugin uses to export a note straight into List
Modeling.

## A list from a picture

A list does not have to start from an empty page. List From Image, one job of
the `listModeling` command line tool in this repository, writes a first draft
from a sketch, a drawing, a screenshot or a model file by asking an AI command
line tool you already have. Run the draft through **Import** or **Load List**
like any other list. See [list-from-image.md](list-from-image.md).

## A model from a terminal

A list can also be built without opening Rhino by hand. The same command line
tool starts Rhino, has the plugin build the list in a new model, and saves the
model under the name the list gives with `FileName`:

```text
node tools/listModeling --run C:\Projects\sample\lists\bracket.md
```

`listModeling` is typed in a terminal; `ListModeling`, with a capital, is the
command typed in Rhino. See [command-line.md](command-line.md).

## A list that imports files

A header with an `Import` line brings a file into the model and places it: a
Rhino model, a mesh, a STEP file or another list.
[Syntax](syntax.md#import) has the line and its rules. Such a list runs like
any other, by every way on this page. What differs is where a relative path
starts:

| How the list is run | A relative `Import` path starts at |
| --- | --- |
| The `Import` route, also scripted | The folder of the list file |
| **Load List** | The folder of the list file |
| `RunFile(path)` of the scripting object | The folder of the list file |
| `listModeling --run` in a terminal | The folder of the list file |
| **Submit List**, the embedded list | The folder of the open model |
| `RunText(text)` of the scripting object | The folder of the open model |

- The embedded list and list text have no file of their own, so the open
  model stands in. In a model that was never saved, a relative path is an
  error that says so: write the full path, run the list from a file, or save
  the model first.
- A full path is used as it is, by every way.
- A file that is not there is an error for its part. The other parts of the
  list are built.
- `listModeling --run` looks for the files before it starts Rhino, and does
  not start it when one is missing.

What appears in the model:

- **One block for each file.** A block is one definition that Rhino can show
  many times. It is named after the file, such as `shelf.3dm`, and its
  description says `List Modeling import:` and the full path.
- **One block instance for each place.** The instance lies on the layer its
  part names with `LayerName`, and carries the header of the part as its
  object name. A `positions` line with four pairs gives four instances of one
  block.
- **A Rhino model is linked.** Rhino adds the layers of the file to the model
  as reference layers, under a layer named after the block and the file. They
  are Rhino's own, and a layer that is off in the file is off there too. When
  the file changes, run the list again, or update the block in Rhino's Block
  Manager.
- **A mesh, a STEP file and a list are embedded.** Their shapes are stored in
  the model, and the file is read again each time the list runs.
- **Running the list again** brings each block up to date and adds no second
  one. The instances of the earlier run stay where they are, and the run adds
  new ones, as a second run adds any part again.
- **The summary** has one line for each import, with the size of the file and
  where its center went: `Imported shelf.3dm: 800 x 200 x 18, center at 0, 0, 209.`

An import does not cut and is not merged: it is placed as it is. An error or a
warning of a list that is imported stands in the summary behind the name of
that list.

## Undo and layers

Each run is one undo step named after the list source. Layers named in the
list are created on demand with the given color, and a nested path creates
every level it needs, coloring only the last. Existing layers are reused and
keep their color. Layers a `# Document` block declares are made first, parents
included, each with the color written for it, and a declared color is applied
to a layer that already exists. Objects carry the part name as their object
name, and grouped parts that survive the run are placed in a Rhino group named
after the group identifier.

A `# Document` block's `tolerance` is the absolute tolerance the run works at;
the document's own tolerance and units are never changed. When the two
tolerances differ, the command line says which one the run used.

A `select` part edits solids that were already in the model. They keep their
object ids, names, layers and colors, the run's summary counts them as changed,
and the same undo step restores them. Steps work inside the same undo step.

The summary counts as added what the run made and is still there at the end,
so construction curves and cutters that steps used up are left out. It counts
as changed only objects that were in the model before the run and that the
run edited, moved to another layer or removed.

A list that declares or sets a material (see [Materials](syntax.md#materials))
adds a line to the summary, `Materials made: 2`, with the number of materials
the run made, and a line `Materials already in the model: 1` when it used any
that were there. The summary of every other list has neither line. A material
is looked up by its name before it is made, so running a list again makes no
second one. A saved model keeps only the materials a layer or an object uses.

A run keeps its own selection and starts with it empty. When a list uses
`select`, `deselect` or `deselectAll`, the viewport shows what the list left
selected when the run ends; a list without them leaves the viewport's
selection alone.

## Known limitations

- Surface element types (`Loft`, `Revolve`, `Sweep1`, `Sweep2`, `Patch`,
  `Cap`) produce profile curves only. A solid of revolution is the `revolve`
  action.
- Fillets and chamfers are part of the syntax, through `filletEdge` and
  `chamferEdge`; blends are not yet. Edge blocks on pipes and revolved parts
  are ignored with a warning.
- Sculpted surfaces are not syntax: a part shaped by hand from ruled or
  freeform surfaces can only be approximated, for example by its outline
  extruded to its height.
- A revolve always makes a full turn, and a helix always starts on the width
  axis side; partial turns and start angles are planned. An outline from
  `points` is always closed, and `cornerRadius` applies to rectangles and
  squares only.
- Profiles are always centered on the position; there is no corner anchoring.
- A boolean that fails even after the retry leaves the solid and the cutters
  in the document for manual work, with a warning.
- The Steps route reads dimensions in model units only; unit suffixes and
  arithmetic are a file feature.
- The Steps route does not prompt for fillets, chamfers, pipes, squares,
  outlines from points, rounded corners, revolves, helixes, inlays, several
  positions, world coordinates, through cuts, `select`, materials or the
  document block; write those in a list and run it from a file or the panel.
- Lists the plugin writes, from GenerateFromSelection or the Steps route,
  spell every part out in full: containers, repeated headers and group
  references are not kept, and positions are written as `position` and
  `offset`. GenerateFromSelection writes rectangles even when the sides are
  equal, and describes outer extents only: it does not recognize outlines,
  revolved solids, helixes, chamfers or inlays, and writes no document block
  and no material.
- A material a list makes from values is a Physically Based material without
  textures. A material file brings whatever Rhino saved in it. A layer of the
  `layers` tree takes no material there.
- GenerateFromSelection writes numbers in the document's units. Appending its
  output to a list whose document block names other `units` reads them in those
  units, so keep generated parts in a list without a `units` line.
- `select` reads one layer, not its sublayers, and its solids are always kept;
  cutting with or merging selected solids is planned.
- Running a list that edits selected solids a second time edits them again.
- Steps start from an empty selection; starting from what is selected in the
  viewport is planned.
- Lists the plugin writes, from GenerateFromSelection or the Steps route,
  contain no steps.
- An import is placed as it is. It cannot cut or be merged into another part,
  it cannot be mirrored or scaled, and the whole file is the part: one layer
  or one object of it cannot be picked. `rotation` works on an import only.
- Only a Rhino model is linked. A mesh and a STEP file are embedded, and every
  mesh file of a list is read in one unit, the list's `units`.
- GenerateFromSelection does not write an `Import` line for a block instance.
- Line numbers in the panel are shown on Rhino for Windows only. Where the
  editor cannot report its lines, the number column is hidden and the panel
  works without it.
