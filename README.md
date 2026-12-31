# List Modeling for Rhino

`Ctrl + click` to [read the docs](https://jhauga.github.io/rhino3d-list-modeling/).

![A buck boost converter module built step by step from tests/progress.md in the List Modeling panel](docs/assets/banner.gif)

A Rhino 8 plugin that models geometry from a Markdown list. Each part in the
list names its layer, color, orientation, height, width, depth, position and
action; a part can be drawn from points, turned into a solid of revolution,
rounded or beveled along its edges, inlaid in another, built at several places,
or run as a pipe along a curve or a helix. Elements combine parts with boolean
operations, and can cut into solids already in the model. Values written once on a header reach every part below it. Write the
list in a file or in the plugin's dockable panel, run it, and the parts appear
on their layers. Select existing objects and the plugin writes the list for
you. A part can also be a file you already have: an `Import` line brings a
Rhino model, a mesh, a STEP file or another list into the model as a block and
places it. A list can also declare render materials and set them on its layers
and parts, so the model looks like the thing it shows.

Current version: `0.0.0-alpha.3.7.0` (see [CHANGELOG.md](CHANGELOG.md)).

## Getting Started

1. **Download.** Clone the repository:

   ```shell
   git clone https://github.com/jhauga/rhino3d-list-modeling.git
   cd rhino3d-list-modeling
   ```

   No release carries a built plugin yet, so the source is all there is to
   download.

2. **Install.** The plugin needs Rhino 8, and building it needs the .NET 8
   SDK. Build it:

   ```shell
   dotnet build src/ListModeling/ListModeling.csproj -c Release
   ```

   Then drag `src/ListModeling/bin/Release/net8.0/ListModeling.rhp` onto an
   open Rhino window.
   [Build and Install](https://jhauga.github.io/rhino3d-list-modeling/install.html)
   has the other install routes.

3. **Run.** In Rhino, run the command `ListModelingPanel`. The
   **List Modeling** panel opens.
4. **Check it works.** In the panel choose **Load List** and pick
   `examples/circuit-board.md` from the cloned folder. A popup says
   `Script called from 'List Modeling' is complete`, followed by
   `Objects added: 2`: the board with its two mount holes on the layer
   `Circuit_Board`, and a box on the layer `Shipping_Box`.

## Documentation

The full documentation is on the [site](https://jhauga.github.io/rhino3d-list-modeling/).

| Page | What it covers |
| --- | --- |
| [Build and Install](https://jhauga.github.io/rhino3d-list-modeling/install.html) | Building the plugin from source, and the three ways to load it into Rhino |
| [Usage](https://jhauga.github.io/rhino3d-list-modeling/usage.html) | The `ListModeling` command and its three routes, the panel, scripting, undo and layers, and the known limitations. Also as a [quickstart](https://jhauga.github.io/rhino3d-list-modeling/usage_quickstart.html) and a [cheatsheet](https://jhauga.github.io/rhino3d-list-modeling/usage_cheatsheet.html). |
| [Syntax](https://jhauga.github.io/rhino3d-list-modeling/syntax.html) | The full reference of the list, from its structure and properties to steps, targets, fillets, pipes, imports and diagnostics. Also as a [quickstart](https://jhauga.github.io/rhino3d-list-modeling/syntax_quickstart.html) and a [cheatsheet](https://jhauga.github.io/rhino3d-list-modeling/syntax_cheatsheet.html). |
| [Command Line](https://jhauga.github.io/rhino3d-list-modeling/command-line.html) | The `listModeling` command, typed in a terminal: a list from a picture or from the parts of an assembly, a model from a list, a new config folder, and the lists of the changes a report asks of an assembly, checked in Rhino. Also as a [quickstart](https://jhauga.github.io/rhino3d-list-modeling/command-line_quickstart.html) and a [cheatsheet](https://jhauga.github.io/rhino3d-list-modeling/command-line_cheatsheet.html). |
| [List From Image](https://jhauga.github.io/rhino3d-list-modeling/list-from-image.html) | The first of those jobs in full: the first draft of a list from a sketch, a drawing, a screenshot or a model file. Also as a [quickstart](https://jhauga.github.io/rhino3d-list-modeling/list-from-image_quickstart.html) and a [cheatsheet](https://jhauga.github.io/rhino3d-list-modeling/list-from-image_cheatsheet.html). |
| [Assemble](https://jhauga.github.io/rhino3d-list-modeling/assemble.html) | The same command for the parts of an assembly: from the model files of the parts you have, the list of a new part that fits them, of the parts put together, or of both. Also as a [quickstart](https://jhauga.github.io/rhino3d-list-modeling/assemble_quickstart.html) and a [cheatsheet](https://jhauga.github.io/rhino3d-list-modeling/assemble_cheatsheet.html). |
| [Resolve](https://jhauga.github.io/rhino3d-list-modeling/resolve.html) | **Work in progress (WIP), not yet good enough to rely on.** Changes to an assembly that is built: you list them in a report, an AI tool writes the list of each part a change reaches, and the command checks each list in Rhino and writes the ones that pass into a folder. No part is changed. An entry it could not do waits for your notes and is tried again with them. With `do: 3d-printing`, it sizes every printed part to fit once printed, from the outside in, and can write a script that rebuilds the parts. Also as a [quickstart](https://jhauga.github.io/rhino3d-list-modeling/resolve_quickstart.html) and a [cheatsheet](https://jhauga.github.io/rhino3d-list-modeling/resolve_cheatsheet.html). |
| [Development](https://jhauga.github.io/rhino3d-list-modeling/development.html) | How the repository is laid out, and how its test suites run |
| [Roadmap](https://jhauga.github.io/rhino3d-list-modeling/roadmap.html) | The goal, the current state, and what is planned, in order |
| [Sibling Plugin Compatibility](https://jhauga.github.io/rhino3d-list-modeling/compatibility.html) | The contract with the `rhino3d-markdown-notes` plugin |
| [Examples](https://github.com/jhauga/rhino3d-list-modeling/tree/main/examples) | Ready-to-run lists |
| [Test guide](https://github.com/jhauga/rhino3d-list-modeling/blob/main/tests/README.md) | The layout of the suites, the golden file workflow and the checks done by hand |
| [Model From a Parts List](https://gist.github.com/jhauga/615902a81b4200e557ca62bb8e99f7ea) | A longer walk-through of writing a parts list, with small standalone scripts that build one in Rhino and in FreeCAD |

## [Syntax](https://jhauga.github.io/rhino3d-list-modeling/syntax.html)

A list is a Markdown file made of headers and bullet properties. A level 1
header starts an element, the headers under it name its parts, and each bullet
gives a part one value: its layer, its shape, its size, its position or its
action. This list builds a circuit board and cuts two mount holes through it:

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

## [Roadmap](https://jhauga.github.io/rhino3d-list-modeling/roadmap.html)

The long-term goal is publishing to the Rhino package marketplace as
`list-modeling`. The syntax is built to grow: fillets, chamfers, pipes, outlines
from points and solids of revolution are in, and surface elements (loft, sweep,
patch, cap) and blends come next, as described in
[docs/roadmap.md](docs/roadmap.md).
Task-level work is tracked in [TODO.md](TODO.md).

## License

MIT License - Feel free to use and modify as you wish! The full text is in
[LICENSE](LICENSE).
