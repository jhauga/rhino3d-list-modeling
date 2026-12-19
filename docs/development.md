# Development

How the repository is laid out, and how its test suites run.

## Project Structure

```text
src/ListModeling/             Plugin source (RhinoCommon, Eto panel)
  Core/Syntax/                Parser, writer, units and colors (no Rhino dependency)
    ImportFiles.cs            Import: the kinds of file, and how a written path becomes a full one
    ImportCheck.cs            Import: looks for the files of a list on the disk, for the checker
    MeshFile.cs               Reads an .stl or .obj file into plain numbers
  Core/Runtime/               Geometry builder and list runner
    ListRunner.Imports.cs     Import: makes the block of a file and places its instances
  Core/Generate/              List generation from a selection
  Commands/                   ListModeling and ListModelingPanel commands
  Views/                      Eto panel with the embedded list editor
  ListModelingScriptObject.cs Object returned by GetPlugInObject
tools/listModeling/           Command line tool (Node.js): a list from a picture or from the parts of an assembly, a model from a list, a new config folder, an assembly report, and a report carried out in Rhino
  src/assemble.mjs            An assembly run: parts and sketches, the list parts, the paths in the list
  src/assemblyReport.mjs      A report of changes to an assembly: its entries, its paths, what a run may write
  src/resolveReport.mjs       A resolve run: one entry after the other, with the AI tool and one Rhino
  src/resolveNotes.mjs        A resolve run: reads earlier records, the last try of an entry and the notes a person wrote under it
  prompts/                    What the AI is told: the guide, the texts of an assembly run, the text on fits and fasteners, and for a resolve run how to write a script and the ways to change solids (procedures.md)
  rhino/run_list.py           The script that builds a list inside Rhino for --run
  rhino/resolve_report.py     The script that measures, runs scripts, checks and saves inside Rhino for --resolve
  rhino/resolve_shapes.py     Helpers resolve_report.py hands to a script: an ISO thread, and closing an opening in a solid
tools/listCheck/              Console program that checks a list with the plugin's parser
tests/                        Unit, tool, smoke, regression, UI and run suites, and three that run on request
  fixtures/imports/           The files the fixture imports.md brings in: a list and a STEP file
  resolve/electronics/        The resolve suite's example: lists of stand-in parts, the list of their assembly, a report, the answers of a stand-in AI for two runs, and a person's notes for the second
  resolve/check.mjs           Reads what a resolve run left and says what holds; --retry for the second run
  resolve/add-notes.mjs       Writes the notes into the record of the first run, as a person would
  resolve/add-screw.py        Places a screw in a part between the two runs, in Rhino
  resolve/shapes-check.py     Checks the helpers of resolve_shapes.py in Rhino
  resolve/built/, ported/     Models of the resolve suite and of a working example; git ignores both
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
model, and the model is saved under `tests/artifacts/`. It does so for three
lists, one of which imports a mesh file.

Three more suites run only when they are named. `progress` grades the list in
`tests/progress.md` against the model it is meant to build. `image` has a
real AI tool make lists from the test images, which costs usage, and builds
them in Rhino. `resolve` builds the stand-in parts of
`tests/resolve/electronics` and their assembly from lists, then calls
`listModeling --resolve` on them twice for real. In the first run Rhino runs
the scripts that a stand-in AI gives from the repository, three entries give
up, and `tests/resolve/check.mjs` reads the report, the record, the backups
and the models that are left. `tests/resolve/add-notes.mjs` then writes a
person's notes into that record and `tests/resolve/add-screw.py` places a
screw, and the second run tries one entry again with the notes, marks one
resolved by hand and lets one wait; `check.mjs --retry` reads what it left.
Last, `tests/resolve/shapes-check.py` checks the helpers of
`rhino/resolve_shapes.py` in Rhino. It calls no AI and starts Rhino fourteen
times. See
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
  which joint suits a screw size, a Rhino script for ISO threads, molded part
  features with STL assets, and exporting and checking STL or 3MF from Rhino.

```text
.claude/skills/rhino3d-modeling/
  SKILL.md                    When to use it, the method, fits, fasteners, the AI features, changing solids
  references/                 Fits, fasteners, Rhino objects and commands, changing solids, this repository
  scripts/fit-calc.mjs        Sizes for a fit or a screw, with the list lines; no dependencies
  scripts/fit-calc.test.mjs   Its own node --test file
  evals/                      Three test cases: prompt.md, case.yaml and graders/ each
.claude/skills/3d-printing/
  SKILL.md                    When to use it, clearances by process, joints for screws, part features, export
  references/                 Fasteners and threads, plastic part design, Rhino, a glossary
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
  Change a number in the skill and in `fit.md` together.
- `tools/listModeling/test/skills.test.mjs` keeps the two skills in step:
  the clearance holes, tap drills, nuts, heads, inserts, inch screws, pilot
  holes and FDM fits of `3d-printing` against `fit-calc.mjs`, the box of
  each STL asset against its table, the links and plain ASCII of every text,
  and the thread between the `# --- thread: begin ---` and
  `# --- thread: end ---` lines of `scripts/rhino-thread.py`, which must be
  the same text as in `rhino/resolve_shapes.py`. Change the thread in both.
- `tools/listModeling/prompts/procedures.md`, the ways to change solids that
  a resolve run sends, is the short form of the modeling skill's
  `references/changing-solids.md`. `resolvePrompt.test.mjs` checks that it
  is plain ASCII and short, has the families of that file, and names only
  `context` calls a script gets.
- `tools/listModeling/test/noPlugin.test.mjs` fails when any tracked text
  names the thread plug-in that resolve runs once used. Resolve uses Rhino's
  own tools and `context.thread`.
- The skill's own test is not part of a suite:
  `node --test .claude/skills/rhino3d-modeling/scripts/fit-calc.test.mjs`.
  Name the file: with Node.js 24, a folder after `--test` is read as a file.
- The AI tool that List From Image, Assemble and Resolve start does not read
  the skills. It works in a temporary folder that holds copies of the inputs
  and nothing else; what it needs from them reaches it as `fit.md` and, in a
  resolve run, `procedures.md`.

## A resolve run in Rhino

`listModeling --resolve` runs scripts an AI wrote, inside one Rhino, with
nobody at the screen. `rhino/resolve_report.py` does that work, under Python
3.9 (`#! python3` on its first line) and with RhinoCommon only.
[How `--resolve` talks to Rhino](command-line.md#how---resolve-talks-to-rhino)
on the Command Line page has the files the command and the script share.
These calls were tried in Rhino 8 and open no window:

| For | Call |
| --- | --- |
| A model with no window | `RhinoDoc.OpenHeadless(path)`. It does not become the active document, several can be open at once, and an assembly opened this way loads its linked blocks. |
| Saving it | `doc.Write3dmFile(path, FileWriteOptions())`. With the List Modeling plugin loaded, the list a model carries is written back. |
| A new part | `RhinoDoc.CreateHeadless(None)`, then `Write3dmFile`. |
| A linked block brought up to date | `UpdateLinkedInstanceDefinition(index, path, True, True)` in the open assembly, after the part's file was replaced. |
| A command in a part | `RhinoApp.RunScript(doc.RuntimeSerialNumber, macro, False)`. It runs in that document and leaves the active one alone. A command that needs picked objects does nothing there. |
| Every object | `doc.Objects.GetObjectList(settings)` with normal, locked and hidden objects on. A plain loop over `doc.Objects` leaves out the hidden ones. |
| A shaded picture | `_-Open` the model in the window, set the projection and the display mode `Shaded` on the active viewport, `ZoomExtents`, `Redraw`, then `ViewCapture` with the grid and the axes off. `_-New _None` afterwards lets go of the model. |

What to know before changing the script:

- A script error inside `exec` is caught and becomes a reply. An error
  outside `try` ends in a window that waits for a person.
- A command of a plug-in that does not ship with Rhino may open a window,
  so `context.command` refuses it (`plugin_commands()` reads them once from
  Rhino's list of installed plug-ins), together with the commands that
  open, save or leave a model.
- `Replace` and `Delete` return False for a hidden or a locked object until
  it is shown or unlocked.
- `Brep.TransformComponent` moves a face and keeps a solid closed, and it is
  exact only beside flat faces. Beside a round face it can leave an edge
  that no longer lies on its faces, while `IsValid` and `IsSolid` stay True.
  Rhino records it in `edge.Tolerance`, which is what the check after a
  script reads.
- `BrepFace.NormalAt` points out of the solid. The normal of the plane from
  `TryGetPlane` does not until `OrientationIsReversed` is taken into
  account.
- A model that Rhino shows keeps a lock file, `<name>.3dm.rhl`, for a moment
  after it is let go. The script waits for it to go before it writes.
- A Rhino model that Rhino saved holds details of the machine it was saved
  on. The models of the resolve suite are built from lists on each machine
  and are never added to the repository.

`rhino/resolve_shapes.py` holds two helpers that `resolve_report.py` imports
and hands to a script. It runs with `sys.dont_write_bytecode` set, so no
`__pycache__` is written beside it, and a failed import leaves the other
calls of `context` working.

| Call | What it does |
| --- | --- |
| `context.thread(start, end, diameter, pitch, inside=False, clearance=None, tolerance=None)` | A closed ISO thread from `start` to `end`: a closed profile swept on `NurbsCurve.CreateSpiral` with `SweepOneRail` and a roadlike up direction, capped, joined to a core cylinder and cut to length. `inside=True` gives the cutter of a threaded hole, to subtract from the part. The clearance is diametral, 0.3 mm in the master's units by default, and the tolerance is the master's. |
| `context.close_opening(brep, tolerance, removed=None)` | Closes a solid whose faces were taken out. It rebuilds a removed round face from its underlying surface when `removed` holds it, fills inner loops with `RemoveHoles`, then tries a flat cap, a piece of a neighbouring surface, an edge surface for two to four sides, and a patch, and joins at the tolerance, then at 10 times it. It does not merge coplanar faces, which can change the volume. |
| `context.cannot(reason, final=False)` | Ends the script as given up. The run asks once more for another way, unless `final=True` says nothing else can work. |

How the families of changes were tried, and the calls each relies on, is in
the modeling skill's `references/changing-solids.md`.

## Imports in Rhino

A part with an `Import` line becomes a block and its instances, in
`Core/Runtime/ListRunner.Imports.cs`. A list is often run with nobody at the
screen, by `listModeling --run` or by a test, so nothing there may open a
window: a window in a scripted Rhino waits for a person and the run never
returns. These calls were tried in Rhino 8 and open none:

| For | Call |
| --- | --- |
| A linked block from a `.3dm` | `doc.InstanceDefinitions.Add(name, description, Point3d.Origin, <empty list>)`, then `ModifySourceArchive(index, FileReference.CreateFromFullPath(path), InstanceDefinitionUpdateType.Linked, true)`. The block is filled at once, in the model's units. |
| An embedded block | `doc.InstanceDefinitions.Add(name, description, Point3d.Origin, geometries, attributes)`. A name that is taken returns -1. The objects may include an instance of another block, so blocks nest. |
| A block brought up to date | `ModifyGeometry(index, geometries, attributes)` for an embedded block, `UpdateLinkedInstanceDefinition(index, path, true, true)` for a linked one. Both work while the block has instances. |
| An instance | `doc.Objects.AddInstanceObject(index, transform, attributes)` |
| A STEP file | `Rhino.FileIO.FileStp.Read(path, doc, new FileStpReadOptions())`. It adds objects to the model: take the ones whose ids were not there before the call. |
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
