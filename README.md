# List Modeling for Rhino

A Rhino 8 plugin that models geometry from a Markdown list. Each part in the
list names its layer, color, orientation, height, width, depth, position and
action; a part can be drawn from points, turned into a solid of revolution,
rounded or beveled along its edges, inlaid in another, built at several places,
or run as a pipe along a curve or a helix. Elements combine parts with boolean
operations, and can cut into solids already in the model. Values written once on a header reach every part below it. Write the
list in a file or in the plugin's dockable panel, run it, and the parts appear
on their layers. Select existing objects and the plugin writes the list for
you.

Current version: `0.0.0-alpha.2.1.0` (see [CHANGELOG.md](CHANGELOG.md)).

![A buck boost converter module built step by step from tests/progress.md in the List Modeling panel](docs/assets/banner.gif)

## Build and Install

Build from source with the .NET SDK, then load the resulting `.rhp` into Rhino
by whichever install route fits.

### Build

Requirements: the .NET 8 SDK (or newer) and Rhino 8 (service release 8.20 or
later recommended).

```bash
dotnet build src/ListModeling/ListModeling.csproj -c Release
```

The plugin builds to `src/ListModeling/bin/Release/net8.0/ListModeling.rhp`.

Rebuilding while Rhino is open works: a running Rhino keeps the loaded `.rhp`
locked, so the build moves the locked file aside (as `ListModeling.rhp.locked-*`)
and writes a fresh one next to it. The new build loads on the next Rhino
restart, and the set-aside copies are cleaned up by later builds once their
Rhino has exited.

### Install to Rhino

Pick one:

1. **Drag and drop**: drag `ListModeling.rhp` from the build output onto an
   open Rhino window. Rhino loads and registers it in place.
2. **Manual copy**: copy the contents of the build output folder anywhere you
   like, then drag the `.rhp` onto Rhino once to register it from there.
3. **Package (yak)**: build a package and install it with Rhino's
   `_PackageManager`.

   ```bash
   dotnet build src/ListModeling/ListModeling.csproj -c Release
   mkdir dist
   cp -R src/ListModeling/bin/Release/net8.0/. dist/
   rm -f dist/*.locked-*
   cp manifest.yml dist/
   cp docs/assets/icon.png dist/
   cd dist
   "/c/Program Files/Rhino 8/System/Yak.exe" build
   ```

   Restart Rhino after installing a package; newly installed packages are only
   scanned at startup.

## Usage

Two commands and a panel:

| Entry point | What it does |
| --- | --- |
| `ListModeling` | Prompts `Select Route ( Import  Steps  GenerateFromSelection )` |
| `ListModelingPanel` | Toggles the **List Modeling** panel (also in the Panels menu) |

- **Import** picks a `.txt` or `.md` list file and builds it.
- **Steps** asks for each property on the command line, one part at a time,
  then builds the list. A `BooleanDifference` without cutters asks whether to
  hand off to Rhino's own `BooleanDifference` command or to type the cutters
  as a group.
- **GenerateFromSelection** describes the selected objects as a list and puts
  it in the panel.

The panel holds an **Embedded List** text area that is saved inside the
`.3dm`, with line numbers beside it. **Load List** runs a file, **Submit List**
runs the text area (through a temporary file that is removed afterward), and
the menu generates a list from the selected objects, exports or imports the
text, switches Wrap Words on or off (remembered between sessions), or closes
the panel. Every run ends with a popup:
`Script called from 'List Modeling' is complete`, followed by the object
count and any warnings.

See [docs/usage.md](docs/usage.md) for the prompts and panel in detail.

## List From Image

A command line tool beside the plugin writes the first draft of a list from a
picture. Give it a sketch, a drawing, a screenshot or a model file, and it
asks an AI command line tool you already have (`claude`, `copilot`, `codex`
or `gemini`) for the list, checks the answer with the plugin's own parser,
and prints it or writes it to a file.

```text
node tools/listFromImage C:\Projects\sample\sketches\bracket.png -p "A steel bracket, 3 mm thick, with two 6 mm holes." -l C:\Projects\sample\lists\bracket.md
```

It needs Node.js 20 or later and one of those AI tools, signed in. The files
you name go to the AI service you chose, under your own account, and every
call uses your own usage there. Several pictures of one part give one list,
and a folder with a `prompt.md` can hold a whole job: the pictures, the
description, the AI tool and where the list goes.

[docs/list-from-image.md](docs/list-from-image.md) covers getting started,
the file kinds it reads (pictures, SVG, PDF, Rhino models, meshes, STEP and
G-code), what is sent and to whom, and what to do when a list is wrong.

## Syntax

```markdown
# Element: BooleanDifference

## Circuit Board

* LayerName: Circuit_Board
* LayerColor: Dark Blue
* orientation: top
* height: .84in
* width:  1.68in
* depth:  .04in
* position: 0,0
* actions: extrude

## Mount Holes

### group:holes

- shape: circle
- radius: .05in
- depth:  1in
- position: .62, -.35
- actions: subtract

### group:holes

- shape: circle
- radius: .05in
- depth:  1in
- position: -.62, .35
- actions: subtract
```

- `# Element: <Type>` starts an element: `Boolean`, `BooleanDifference`,
  `BooleanUnion`, or a planned surface type (`Loft`, `Revolve`, `Sweep1`,
  `Sweep2`).
- An optional `# Document` block sets the `units` of numbers written without
  one, the `tolerance` the run works at, and a tree of `layers` with their
  colors, made before anything is built.
- `## <Name>` starts a part; `### group:<id>` nests grouped parts that act as
  one selection. Headers nest to any depth, and a header with deeper headers
  under it is a container whose values every part below it starts from.
- A header written again reuses it: lines under the repeat change its values,
  and a bare repeat builds its parts again. `group:<id>[*]` and `group:<id>[n]`
  build parts of an earlier group again.
- `orientation` picks the face the profile is drawn on and how height, width,
  depth and position map to the axes (`top`, `bottom`, `front`, `back`,
  `right`, `left`).
- Numbers take an optional unit (`in`, `mm`, `cm`, `m`, `ft`); without one
  they are in the model's units. Any number can be arithmetic, such as
  `1.25in/2`.
- `shape` is `rectangle` by default; `square` takes one side, `circle` and
  `polygon:N` take a single `radius` (which implies a circle on its own), and
  `ellipse` uses width and height as its two radii. `points` draws any outline
  from straight lines, arcs and Bezier curves; `cornerRadius` rounds the corners
  of a rectangle or a square; `shape: helix` with `turns` and `pitch` is a curve
  a pipe can follow.
- `x-position`, `y-position` and `z-position` set one world coordinate whatever
  the orientation. A negative `depth` extrudes the other way, and
  `depth: through` cuts through every kept solid of the element. `positions`
  builds one copy of a part at each place it lists.
- `LayerName` is optional everywhere; a part without one is built on the
  current layer. `Shop::Posts`, `"Shop", "Posts"` and a nested bullet all name
  a layer inside another.
- `actions` is how the part is made, `extrude`, `curve`, `pipe` or `revolve`,
  optionally followed by what its solid does, `subtract`, `union` or `inlay`
  (cut the solids it reaches and stay as its own object). `select` takes
  objects already in the model, by layer, by header or by object name, and
  edits its solids in place.
- Steps run in order on what is selected: a header whose own lines hold
  `select`, `deselect`, `deselectAll`, `offset`, `extrude`,
  `booleanDifference`, `copy`, `paste`, `changeLayer` or `delete`, each with
  the `value` it needs, is a sequence that acts on the selection instead of
  building a shape.
- A target names objects for a step: `Knob` is everything the header `Knob`
  built (a container's name reaches everything under it), `Knob[0]` one of
  them, `group:<id>` a group, and `Shop::Plate` a layer.
- `filletEdge` rounds and `chamferEdge` bevels edge loops of an extruded part,
  one size per loop or edge by edge, where `0` skips an edge. A header can hold
  several blocks, applied in order; `at` picks a loop by its coordinate, and a
  `select` part's blocks reach the edges a cut made.
- `pipe` builds a tube of a given `radius` along the part named by `curve`;
  the radius can change along the curve.

```markdown
## Post

- shape: circle
- radius: 1
- depth: 4
- filletEdge:
  - select: 1
  - radius: .25
- actions: extrude

## Knob

- points: (0, 0), (1.5, 0), (1.5, .5), (1, 1.5), (0, 1.5)
- position: 4, 0
- actions: revolve
```

The full reference, including the axis table, the fillet edge order and color
formats, is in [docs/syntax.md](docs/syntax.md). Complete examples are
[examples/circuit-board.md](examples/circuit-board.md),
[examples/filleted-post.md](examples/filleted-post.md),
[examples/plate-with-feet.md](examples/plate-with-feet.md),
[examples/inlaid-stripe.md](examples/inlaid-stripe.md), which uses steps to
inlay a stripe in a knob,
[examples/knob-and-spring.md](examples/knob-and-spring.md), a millimeter list
with a document block, a revolved knob and a spring along a helix, and
[examples/bracket.md](examples/bracket.md), a bracket drawn from points with
fillets edge by edge, a row of holes and an inlaid label.

A longer walk-through of writing a parts list, with small standalone scripts
that build one in Rhino and in FreeCAD:
[Model From a Parts List](https://gist.github.com/jhauga/615902a81b4200e557ca62bb8e99f7ea).

## Scripting

The plugin object is reachable from Python inside Rhino and from other plugins:

```python
import rhinoscriptsyntax as rs

lm = rs.GetPlugInObject("ListModeling")
lm.RunFile(r"C:\Projects\sample\lists\bracket.md")
print(lm.LastSummary)
```

[docs/compatibility.md](docs/compatibility.md) describes the contract used by
the sibling `rhino3d-markdown-notes` plugin to export a note straight into
List Modeling.

## Project Structure

```text
src/ListModeling/             Plugin source (RhinoCommon, Eto panel)
  Core/Syntax/                Parser, writer, units and colors (no Rhino dependency)
  Core/Runtime/               Geometry builder and list runner
  Core/Generate/              List generation from a selection
  Commands/                   ListModeling and ListModelingPanel commands
  Views/                      Eto panel with the embedded list editor
  ListModelingScriptObject.cs Object returned by GetPlugInObject
tools/listFromImage/          Command line tool: pictures, drawings and models in, a list out (Node.js)
tools/listCheck/              Console program that checks a list with the plugin's parser
tests/                        Unit, tool, smoke, regression and UI suites, and two that run on request
docs/                         Syntax, usage, List From Image, roadmap and sibling compatibility
  assets/                     Images and other files the documentation links to
examples/                     Ready-to-run lists
manifest.yml                  yak package manifest
```

## Tests

```powershell
powershell -File tests\run-tests.ps1                 # all five everyday suites
powershell -File tests\run-tests.ps1 -Suite unit     # fast, no Rhino needed
powershell -File tests\run-tests.ps1 -Suite tool     # the List From Image tool, no Rhino and no AI
```

The unit suite runs the syntax layer through xUnit without Rhino. The tool
suite runs the List From Image tool's own tests with `node --test`, with a
stand-in for the AI tool, and needs Node.js 20 or later. The smoke,
regression and UI suites run inside Rhino: the runner builds the plugin, starts
Rhino with the freshly built binary, and reads the report it writes. The UI
suite drives the panel by control id, click and keystroke, the way a Playwright
test drives a page.

Two more suites run only when they are named. `progress` grades the list in
`tests/progress.md` against the model it is meant to build. `image` has a
real AI tool make lists from the test images, which costs usage, and builds
them in Rhino. See [tests/README.md](tests/README.md) for the layout, the
golden file workflow and the two checks that have to be done by hand.

## Roadmap

The long-term goal is publishing to the Rhino package marketplace as
`list-modeling`. The syntax is built to grow: fillets, chamfers, pipes, outlines
from points and solids of revolution are in, and surface elements (loft, sweep,
patch, cap) and blends come next, as described in
[docs/roadmap.md](docs/roadmap.md).
Task-level work is tracked in [TODO.md](TODO.md).

## License

MIT License - Feel free to use and modify as you wish! The full text is in
[LICENSE](LICENSE).
