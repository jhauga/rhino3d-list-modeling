# List Modeling for Rhino

![A buck boost converter module built step by step from tests/progress.md in the List Modeling panel](assets/banner.gif)

A Rhino 8 plugin that models geometry from a Markdown list. Each part in the
list names its layer, color, orientation, height, width, depth, position and
action; a part can be drawn from points, turned into a solid of revolution,
rounded or beveled along its edges, inlaid in another, built at several places,
or run as a pipe along a curve or a helix. Elements combine parts with boolean
operations, and can cut into solids already in the model. Values written once
on a header reach every part below it. Write the list in a file or in the
plugin's dockable panel, run it, and the parts appear on their layers. Select
existing objects and the plugin writes the list for you. A part can also be a
file you already have: an `Import` line brings a Rhino model, a mesh, a STEP
file or another list into the model as a block and places it. A list can also
declare render materials and set them on its layers and parts, so the model
looks like the thing it shows.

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
   open Rhino window. [Build and Install](install.md) has the other install
   routes.

3. **Run.** In Rhino, run the command `ListModelingPanel`. The
   **List Modeling** panel opens.
4. **Check it works.** In the panel choose **Load List** and pick
   `examples/circuit-board.md` from the cloned folder. A popup says
   `Script called from 'List Modeling' is complete`, followed by
   `Objects added: 2`: the board with its two mount holes on the layer
   `Circuit_Board`, and a box on the layer `Shipping_Box`.

## See it work

- [List From Image](list-from-image.md): a hand-drawn sketch becomes a list,
  and Rhino builds the list part by part.
- [Assemble](assemble.md): a list places the parts of an assembly, one after
  the other.
- [Resolve](resolve.md) (work in progress): seven changes from a report; six
  are written as lists, each shown on its part before and as its list builds
  it.

## Pages

- [Build and Install](install.md): building the plugin from source, and the
  three ways to load it into Rhino.
- [Usage](usage.md): the `ListModeling` command and its three routes, the
  panel, scripting, undo and layers, and the known limitations. Also as a
  [quickstart](usage_quickstart.md) and a [cheatsheet](usage_cheatsheet.md).
- [Syntax](syntax.md): the full reference of the list, from its structure and
  properties to steps, targets, fillets, pipes, imports and diagnostics. Also
  as a [quickstart](syntax_quickstart.md) and a [cheatsheet](syntax_cheatsheet.md).
- [Command Line](command-line.md): the `listModeling` command, typed in a
  terminal. It writes a list from a picture or from the parts of an assembly,
  has Rhino build a list and save the model, makes a config folder for a run
  you want to repeat, and writes the lists of the changes a report asks of
  an assembly, checked in Rhino.
  Also as a [quickstart](command-line_quickstart.md) and a
  [cheatsheet](command-line_cheatsheet.md).
- [List From Image](list-from-image.md): the first of those jobs in full. The
  command writes the first draft of a list from a sketch, a drawing, a
  screenshot or a model file. Also as a
  [quickstart](list-from-image_quickstart.md) and a
  [cheatsheet](list-from-image_cheatsheet.md).
- [Assemble](assemble.md): the same command for the parts of an assembly. From
  the model files of the parts you have, it writes the list of a new part
  that fits them, of the parts put together, or of both. Also as a
  [quickstart](assemble_quickstart.md) and a
  [cheatsheet](assemble_cheatsheet.md).
- [Resolve](resolve.md) (work in progress, not yet good enough to rely on):
  the same command for changes to an assembly that is
  built. You list the changes in a report; for each one an AI tool writes the
  list of each part the change reaches, and the command checks each list in
  Rhino and writes the ones that pass into a folder. No part is changed. An
  entry it could not do waits for your notes and is tried again with them.
  With `do: 3d-printing`, it sizes every printed part to fit once printed,
  from the outside in, and can write a script that rebuilds the parts.
  Also as a [quickstart](resolve_quickstart.md) and a
  [cheatsheet](resolve_cheatsheet.md).
- [Development](development.md): how the repository is laid out, and how its
  test suites run.
- [Roadmap](roadmap.md): the goal, the current state, and what is planned, in
  order.
- [Sibling Plugin Compatibility](compatibility.md): the contract with the
  `rhino3d-markdown-notes` plugin.

## On GitHub

- [Examples](https://github.com/jhauga/rhino3d-list-modeling/tree/main/examples):
  ready-to-run lists.
- [Test guide](https://github.com/jhauga/rhino3d-list-modeling/blob/main/tests/README.md):
  the layout of the suites, the golden file workflow and the checks done by
  hand.
- [Changelog](https://github.com/jhauga/rhino3d-list-modeling/blob/main/CHANGELOG.md):
  what each version changed.
- [TODO](https://github.com/jhauga/rhino3d-list-modeling/blob/main/TODO.md):
  the work ahead, task by task.
- [Model From a Parts List](https://gist.github.com/jhauga/615902a81b4200e557ca62bb8e99f7ea):
  a longer walk-through of writing a parts list, with small standalone scripts
  that build one in Rhino and in FreeCAD.
