# Development

How the repository is laid out, and how its test suites run.

## Project Structure

```text
src/ListModeling/             Plugin source (RhinoCommon, Eto panel)
  Core/Syntax/                Parser, writer, units and colors (no Rhino dependency)
    ImportFiles.cs            Import: the kinds of file, and how a written path becomes a full one
    ImportCheck.cs            Import: looks for the files of a list on the disk, for the checker
    MaterialCheck.cs          Materials: what a list declares and where it sets them, and its material files on the disk, for the checker
    MeshFile.cs               Reads an .stl or .obj file into plain numbers
    ThreadSizes.cs            The thread line: the ISO and inch sizes a list can name, and their pitches
  Core/Runtime/               Geometry builder and list runner
    ListRunner.Imports.cs     Import: makes the block of a file and places its instances, or reads a model's solids
    ListRunner.Materials.cs   Materials: makes or finds the declared materials, and sets them on objects and layers
    ThreadBuilder.cs          The thread line: a thread as one closed solid, after the 3d-printing skill's script
  Core/Generate/              List generation from a selection
  Commands/                   ListModeling and ListModelingPanel commands
  Views/                      Eto panel with the embedded list editor
  ListModelingScriptObject.cs Object returned by GetPlugInObject
tools/listModeling/           Command line tool (Node.js): a list from a picture or from the parts of an assembly, a model from a list, a new config folder, an assembly report, and the lists of a report's changes, checked in Rhino
  src/assemble.mjs            An assembly run: parts and sketches, the list parts, the paths in the list
  src/assemblyReport.mjs      A report of changes to an assembly: its settings, its entries, its paths and the lists it names
  src/resolveReport.mjs       A resolve run: one entry after the other, with the AI tool and one Rhino, and the checks of each answer
  src/resolveAnswer.mjs       A resolve run: takes an answer apart and judges what Rhino measured of its lists
  src/resolveLists.mjs        A resolve run: the output folder, the names of the lists, the frozen copies
  src/resolveNotes.mjs        A resolve run: reads earlier records, the last try of an entry and the notes a person wrote under it
  src/resolveSize.mjs         A resolve run with do: 3d-printing: the size order and the text of each size step
  src/resolveArchive.mjs      A resolve run with status: reset: what moves into .archive, and the report's status line
  src/resolveScript.mjs       A resolve run with script: true: the .bat or .sh that rebuilds each part with --run --into
  prompts/                    What the AI is told: the guide, the texts of an assembly run, the text on fits and fasteners, the text on render materials (materials.md), and for a resolve run how to write the lists of an entry (resolve.md)
  rhino/run_list.py           The script that builds a list inside Rhino for --run
  rhino/resolve_report.py     The script inside Rhino for --resolve: measures the parts, builds lists out of sight, compares and places them; changes no model
  rhino/into_list.py          The script inside Rhino for --run --into: builds a list as a model's own list and saves over the model
tools/listCheck/              Console program that checks a list with the plugin's parser
tests/                        Unit, tool, smoke, regression, UI and run suites, and three that run on request
  fixtures/imports/           The files the fixture imports.md brings in: a list and a STEP file
  resolve/electronics/        The resolve suite's example: lists of nine stand-in parts and a cover, the list of their assembly, a report, the answers of a stand-in AI for two runs, and a person's notes for the second
  resolve/check.mjs           Reads what a resolve run left and says what holds; --retry for the second run, --hash for the models before it
  resolve/add-notes.mjs       Writes the notes into the record of the first run, as a person would
  resolve/add-solid.py        Gives the built housing a solid its list does not build, and that list, in Rhino, as a person would
  resolve/sizing/             Three size kits for do: 3d-printing (nested, side-by-side, named): lists, an assembly, a report, the stand-in AI's answers and a kit.json of what to expect
  resolve/run-sizing.mjs      Runs one size kit: builds it, a dry run, the resolve run, its written script, and opens the assembly again
  resolve/check-sizing.mjs    Reads what a size kit's run left: the order, the steps, the lists, the times, the reset, and the hash of every model
  resolve/open-assembly.py    Opens an assembly in Rhino with _-Open and reports its block definitions and placements
  run/check-into.mjs          The run suite's check of --run --into: the backup, the units and the rebuilt part
  resolve/built/, ported/     The models the suite builds and the lists its runs write, and a place for a copy of a real assembly; git ignores both
docs/                         The documentation site: install, usage, syntax, command line, List From Image, Assemble, Resolve, development, roadmap and sibling compatibility
  _config.yml                 The site's title, description and theme
  _layouts/default.html       The page layout: the theme's own, with the top bar in it
  _includes/                  The top bar, and what is added to the head of every page
  _data/navigation.yml        The links of the top bar; a new page is one more entry
  index.md                    The site's home page
  *_quickstart.md             The short way into a feature page, steps only
  *_cheatsheet.md             The reminder for a feature page, tables only
  assets/                     Images, the top bar's stylesheet and other files the site links to
.github/workflows/pages.yml   Builds docs/ and deploys it to GitHub Pages on every push to main
examples/                     Ready-to-run lists
.claude/skills/rhino3d-modeling/  The modeling skill for AI agents
.claude/skills/3d-printing/   The printing skill for AI agents; with the modeling skill, the only folders of .claude/ that git tracks
manifest.yml                  yak package manifest
```

## Tests

```powershell
powershell -File tests\run-tests.ps1                 # all six everyday suites
powershell -File tests\run-tests.ps1 -Suite unit     # fast, no Rhino needed
powershell -File tests\run-tests.ps1 -Suite tool     # the command line tool, no Rhino and no AI
powershell -File tests\run-tests.ps1 -Suite run      # listModeling --run in a Rhino it starts and closes
powershell -File tests\run-tests.ps1 -Suite resolve  # on request: listModeling --resolve on stand-in models
```

The unit suite runs the syntax layer through xUnit without Rhino. The tool
suite runs the command line tool's own tests with `node --test`, with a
stand-in for the AI tool and one for Rhino, and needs Node.js 20 or later. The
smoke, regression and UI suites run inside Rhino: the runner builds the plugin,
starts Rhino with the freshly built binary, and reads the report it writes. The
UI suite drives the panel by control id, click and keystroke, the way a
Playwright test drives a page. The run suite calls `listModeling --run` for
real: the command starts a Rhino of its own, the plugin builds a list in a new
model, and the model is saved under `tests/artifacts/`. It does so for four
lists: one imports a mesh file, and one declares render materials.

Three more suites run only when they are named. `progress` grades the list in
`tests/progress.md` against the model it is meant to build. `image` has a
real AI tool make lists from the test images, which costs usage, and builds
them in Rhino. `resolve` builds the stand-in parts of
`tests/resolve/electronics` and their assembly from lists, and
`tests/resolve/add-solid.py` gives the housing a solid its list does not
build, as a person would. Then it calls `listModeling --resolve` on them twice
for real, with a stand-in AI that gives whole answers kept in the repository.
In the first run Rhino builds and checks the lists of seven entries: some
answers fail a check or give up and are tried again, and one entry could not
be done. `tests/resolve/check.mjs` reads the report, the record and the lists
written, and finds every model as it was before the run.
`tests/resolve/add-notes.mjs` then writes a person's notes into that record,
and the second run tries that entry again with the notes; `check.mjs
--retry` reads what it left. Then `tests/resolve/run-sizing.mjs` runs the
three size kits of `tests/resolve/sizing` (`nested`, `side-by-side`,
`named`), each built into `tests/resolve/built/sizing/<kit>`: a dry run, a
run with `do: 3d-printing` that sizes the printed parts one step at a time,
checked by `tests/resolve/check-sizing.mjs`, and for two kits the script the
run wrote, after which `tests/resolve/open-assembly.py` opens the assembly in
Rhino to see the rebuilt parts where they were, with no `(2)` definitions.
The `side-by-side` kit runs with `create-materials: true`, and its lists
and prompts are checked for their render materials.
It calls no AI and starts Rhino about forty times.
See
[tests/README.md](https://github.com/jhauga/rhino3d-list-modeling/blob/main/tests/README.md)
for the layout, the golden file workflow and the two checks that have to be
done by hand.

## Skills for AI agents

A skill is instructions and reference files that an AI coding agent, such
as Claude Code, loads when a task matches its description. The repository
has two:

- `.claude/skills/rhino3d-modeling/` holds the modeling knowledge that List
  From Image, Assemble and Resolve rest on: Rhino object types and commands,
  fits for 3D printed parts, fastener sizes, list recipes that cut those
  features, and the ways to change a solid that is already there.
- `.claude/skills/3d-printing/` holds what prints on FDM and resin printers,
  fits by material (TPU included), which joint suits a screw size, a Rhino
  script for ISO threads, molded part features with STL assets, and
  exporting and checking STL or 3MF from Rhino.

```text
.claude/skills/rhino3d-modeling/
  SKILL.md                    When to use it, the method, fits, fasteners, the AI features, changing solids
  references/                 Fits, fasteners, Rhino objects and commands, changing solids, this repository
  scripts/fit-calc.mjs        Sizes for a fit or a screw, with the list lines; no dependencies
  scripts/fit-calc.test.mjs   Its own node --test file
  evals/                      Three test cases: prompt.md, case.yaml and graders/ each
.claude/skills/3d-printing/
  SKILL.md                    When to use it, clearances by process, joints for screws, part features, export
  references/                 Fasteners and threads, fits by material, plastic part design, Rhino, a glossary
  scripts/rhino-thread.py     An ISO thread in Rhino 8, run in the Script Editor
  scripts/check-stl.py        Checks an exported STL
  assets/                     15 STL files of part features
```

- Git tracks these two folders only. The rest of `.claude/` is local working
  material and stays ignored: `.gitignore` ignores `.claude/*` and
  `.claude/skills/*`, and brings the two folders back with `!` rules.
- `scripts/fit-calc.mjs` is the one source of the fit and fastener numbers.
  It prints them (`node .claude/skills/rhino3d-modeling/scripts/fit-calc.mjs screw M3`)
  and exports `FITS`, `METRIC`, `INCH` and `screwSizes(name, process)`.
- `tools/listModeling/prompts/fit.md`, the text on fits and fasteners that
  the AI gets, takes its two tables from that script.
  `tools/listModeling/test/fit.test.mjs` fails on any number that differs,
  with the row and both values, so the tool suite needs the skill folder.
  Change a number in the skill and in `fit.md` together. Its materials
  table is the table of the 3d-printing skill's
  `references/fits-by-material.md`, row by row, and the same test holds the
  two equal.
- `tools/listModeling/test/skills.test.mjs` keeps the two skills in step:
  the clearance holes, tap drills, nuts, heads, inserts, inch screws, pilot
  holes and FDM fits of `3d-printing` against `fit-calc.mjs`, the box of
  each STL asset against its table, the links and plain ASCII of every text,
  and the thread between the `# --- thread: begin ---` and
  `# --- thread: end ---` lines of `scripts/rhino-thread.py`, whose profile
  and steps the plugin's `Core/Runtime/ThreadBuilder.cs` must follow. Change
  the thread in both.
- `tools/listModeling/test/noPlugin.test.mjs` fails when any tracked text
  names the thread plug-in that resolve runs once used. A list makes a
  thread with the plugin's own `thread` line.
- The skill's own test is not part of a suite:
  `node --test .claude/skills/rhino3d-modeling/scripts/fit-calc.test.mjs`.
  Name the file: with Node.js 24, a folder after `--test` is read as a file.
- The AI tool that List From Image, Assemble and Resolve start does not read
  the skills. It works in a temporary folder that holds copies of the inputs
  and nothing else; what it needs from them reaches it as `fit.md`.

## A resolve run in Rhino

The feature is a work in progress (WIP); see [Resolve](resolve.md).

`listModeling --resolve` builds the lists an AI wrote inside one Rhino, out
of sight, with nobody at the screen, and changes no model.
`rhino/resolve_report.py` does that work, under Python 3.9 (`#! python3` on
its first line), with RhinoCommon and the List Modeling plugin. It answers
the requests `survey`, `build`, `compare`, `place`, `views`, `freeze`,
`show`, `note` and `stop`;
[How `--resolve` talks to Rhino](command-line.md#how---resolve-talks-to-rhino)
on the Command Line page has their fields and the files the command and the
script share. These calls were tried in Rhino 8 and open no window:

| For | Call |
| --- | --- |
| The plugin | `PlugIn.LoadPlugIn(id)` when `PlugIn.Find(id)` finds nothing, then `from ListModeling.Core import ListStore` and `from ListModeling.Core.Runtime import ListRunner`. The classes are reached only once the plugin is loaded. |
| A model with no window | `RhinoDoc.OpenHeadless(path)`. It does not become the active document, several can be open at once, and an assembly opened this way loads its linked blocks. |
| The list a model carries | `ListStore.GetText(doc.RuntimeSerialNumber)` on a model opened with no window. |
| A list built out of sight | `RhinoDoc.CreateHeadless(None)`, given the units and the tolerance of the part it replaces, then `ListRunner.RunText(doc, text, name, baseFolder)`. `ListStore.ReplaceText` gives the model the list, and `doc.Write3dmFile(path, FileWriteOptions())` saves it with the list in it. |
| Every object | `doc.Objects.GetObjectList(settings)` with normal, locked and hidden objects on. A plain loop over `doc.Objects` leaves out the hidden ones. |
| Two parts measured against each other | A mesh of each within the model's tolerance (`MeshingParameters.FastRenderMesh` with its `Tolerance` set), points of one surface (the vertices and the face centers) brought to the other with `Mesh.ClosestPoint`, and `IsPointInside` for the sign. `Intersection.MeshMeshFast` finds where two surfaces cross, so an overlap is measured densely only there. |
| A shaded picture | `_-Open` the model in the window, set the projection and the display mode `Shaded` on the active viewport, `ZoomExtents`, `Redraw`, then `ViewCapture` with the grid and the axes off. `_-New _None` afterwards lets go of the model. |

What to know before changing the script:

- Every request is handled inside `try`. An error there becomes a reply with
  its traceback and `"ok": false`, which ends the run. An error outside
  `try` ends in a window that waits for a person.
- The script never saves a part or the assembly. A model it opened with no
  window is let go with `Dispose()`, and one it opened in the window for a
  picture is marked unchanged before `_-New _None`.
- A built model is made in the units and at the tolerance of the part it
  replaces, so the two are compared in the same units. A new part, which has
  no model, is built in the units of the assembly.
- The comparison pairs objects by layer and name first, then by the nearest
  center within half the diagonal of the larger box. A placed block is
  judged by its box only. More than three objects of one layer and name that
  find no partner are given as one, with their count.
- A model that Rhino shows keeps a lock file, `<name>.3dm.rhl`, for a moment
  after it is let go. The script waits for it to go.
- A Rhino model that Rhino saved holds details of the machine it was saved
  on. The models of the resolve suite are built from lists on each machine
  and are never added to the repository.

## Threads in Rhino

The `thread` line of a list (see [Threads](syntax.md#threads)) is read by
`Core/Syntax/ThreadSizes.cs`: ISO coarse sizes from M1.6 to M12 by ISO 261,
any ISO size with its pitch written (`M3x0.35`), and unified inch sizes from
`#0` to `1/2`, UNC and UNF. `Core/Runtime/ThreadBuilder.cs` builds the
thread as one closed solid and follows the 3d-printing skill's tested
`scripts/rhino-thread.py`:

- The ISO profile: a depth of 5/8 of the 60-degree triangle, a crest flat of
  P/8, and the ridge sunk 0.1 x P into the core, so the two join cleanly.
- The helix is interpolated through points on the exact helix, over whole
  turns past both ends. Rhino's own spiral fits the document's tolerance,
  and at an inch document's tolerance it left an M3 thread 2 percent short
  of its volume.
- `SweepOneRail` with `SetRoadlikeUpDirection` sweeps the profile,
  `CapPlanarHoles` closes it, `Brep.CreateBooleanUnion` joins it to its core,
  and `Brep.CreateBooleanIntersection` with a cylinder cuts it to length, so
  both ends are flat. Each boolean is tried with the cylinder's seam turned
  0.37 of a turn, then 0.61, because a seam on the line where the ridge's end
  caps lie made the union fail.
- `Transform.PlaneToPlane` moves the thread onto its axis. A hole's cutter
  is made larger across by the clearance, 0.3 mm unless `thread clearance`
  says otherwise; a shank is made smaller by it, and takes none by default.

## Imports in Rhino

A part with an `Import` line becomes a block and its instances, in
`Core/Runtime/ListRunner.Imports.cs`; with `actions: select` and no target,
a Rhino model is read as solids instead (see
[A model read as solids](syntax.md#a-model-read-as-solids)). A list is often
run with nobody at the screen, by `listModeling --run` or by a test, so
nothing there may open a window: a window in a scripted Rhino waits for a
person and the run never returns. These calls were tried in Rhino 8 and open
none:

| For | Call |
| --- | --- |
| A linked block from a `.3dm` | `doc.InstanceDefinitions.Add(name, description, Point3d.Origin, <empty list>)`, then `ModifySourceArchive(index, FileReference.CreateFromFullPath(path), InstanceDefinitionUpdateType.Linked, true)`. The block is filled at once, in the model's units. |
| An embedded block | `doc.InstanceDefinitions.Add(name, description, Point3d.Origin, geometries, attributes)`. A name that is taken returns -1. The objects may include an instance of another block, so blocks nest. |
| A block brought up to date | `ModifyGeometry(index, geometries, attributes)` for an embedded block, `UpdateLinkedInstanceDefinition(index, path, true, true)` for a linked one. Both work while the block has instances. |
| An instance | `doc.Objects.AddInstanceObject(index, transform, attributes)` |
| A STEP file | `Rhino.FileIO.FileStp.Read(path, doc, new FileStpReadOptions())`. It adds objects to the model: take the ones whose ids were not there before the call. |
| A model read as solids | `Rhino.FileIO.File3dm.Read(path)`, after `ReadArchiveVersion` said Rhino can read it. Of its objects, the visible ones on visible layers that are a closed `Brep`, or an `Extrusion` turned into one with `ToBrep(true)`, are kept and scaled by `RhinoMath.UnitScale` from the file's units to the model's. No block and no link is made. A hidden object is left out, and a visible one that is no closed solid is counted and left out with one warning. |
| A model for a test | `new Rhino.FileIO.File3dm()`, its settings, layers and objects, then `Write(path, 8)`. The file holds no detail of the machine, and Rhino 8 links it. |

These open a window and are never called:

- `ModifySourceArchive` on a `.3dm` saved by a newer Rhino, whatever its last
  argument says. `File3dm.ReadArchiveVersion(path)` tells beforehand: 80 for
  Rhino 8, 0 for a file that is no model. The runner compares it with
  `RhinoApp.ExeVersion` and reports an error instead.
- `ModifySourceArchive` on a mesh file, which is why only a Rhino model is
  linked.
- `FileStp.Write` of a model that holds a mesh.

A mesh file is not given to Rhino's readers at all. Its STL reader takes the
numbers as millimeters whatever its options say, and its OBJ reader takes them
as they are. `Core/Syntax/MeshFile.cs` reads both formats into plain numbers,
by the rules of the tool's `src/prepare/mesh.mjs`, and the runner scales them
from the list's unit. So the plugin and the tool report the same size for a
file.

Two more facts the code leans on:

- A linked block's reference layers carry the visibility of the file's layers,
  so an object on a hidden layer is left out of the box that centers the
  block. The hidden state of a single object does not come through a link.
- `doc.Objects.Count` counts the members of block definitions too.
  Enumerating `doc.Objects` does not.

## Materials in Rhino

A list's `materials` tree, `set-material` and `LayerMaterial` are carried
out in `Core/Runtime/ListRunner.Materials.cs` (see
[Materials](syntax.md#materials)). As for an import, nothing there may open a
window. These calls were tried in Rhino 8 and open none, and a model with no
window takes them as the open model does:

| For | Call |
| --- | --- |
| A new material | `RenderContent.Create(doc, ContentUuids.PhysicallyBasedMaterialType)`, cast to `RenderMaterial`. Its name and values are set between `BeginChange(RenderContent.ChangeContexts.Program)` and `EndChange()`. |
| A value | `SetParameter(name, value)` with a constant of `ParameterNames.PhysicallyBased` (`BaseColor`, `Metallic`, `Roughness`, `Opacity`, `OpacityIor`, `Clearcoat`, `Emission`), a `Color4f` for a color and a `double` for a number. A name typed by hand, such as `"roughness"`, is refused: the real names start with `pbr-`. |
| A value read back | `material.Fields.GetField(name).ValueAsObject()`, which gives a number or a `Color4f`, in IronPython 2.7 and in Python 3 alike. |
| A material by its name | A loop over `doc.RenderMaterials`. Rhino allows several materials with one name, so the runner looks a name up itself (`FindMaterial`) before it makes one. |
| Its kind | `material.TypeId == ContentUuids.PhysicallyBasedMaterialType`; `material.TypeName` for a word to show. |
| A material from a file | `RenderContent.LoadFromFile(path)`, cast to `RenderMaterial`, then its name, then `doc.RenderMaterials.Add(material)`. The material comes named after the file, so the runner gives it the list's name. |
| On a layer | `doc.Layers[index].RenderMaterial = material`. No commit call is needed. |
| On an object | `attributes.RenderMaterial = material`, on new attributes before the object is added, or on a duplicate of an object's attributes given to `doc.Objects.ModifyAttributes`. The object's `MaterialSource` becomes `MaterialFromObject`. |

These open a window, or wait on one, and are never called:

- `RenderMaterial.ImportMaterialAndAssignToLayers`, which never returned in
  a scripted Rhino.
- `RenderContent.LoadFromFile` on a file Rhino cannot load: Rhino shows an
  error box. So the runner reads a `.rmtl` file itself first
  (`MaterialFileProblem`): it is XML whose `material` element names a type
  this Rhino has. Only such a file is given to Rhino, and any other is an
  error line of the run.

Good to know:

- **Rhino checks no value.** It stored a roughness of 5 and took text for a
  number. The range check of the parser is the only one.
- **A save keeps only materials that are in use.** A material set on no layer
  and no object is gone when the saved model is opened again, which is why
  the parser says so for a material that is declared and never set.
- **A `.rmtl` file without textures** is XML that holds no user name and no
  path. A test that needs one makes it in `tests/artifacts/` with
  `material.SaveToFile(path, RenderContent.EmbedFilesChoice.NeverEmbed)`.
- **The survey of a resolve run** reads a part's materials with the same
  calls, in `materials_of` of `tools/listModeling/rhino/resolve_report.py`.
