<!-- explain-like-i-am-5 -->
# Usage - Quickstart

The shortest way to a first model in Rhino, without the reasons. The
[full page](usage.md) explains every route, and the
[cheatsheet](usage_cheatsheet.md) is the reminder for later.

## Options

The plugin adds two commands. You type them in Rhino's command line.

| Command | What it does |
| --- | --- |
| `ListModelingPanel` | Opens or closes the List Modeling panel. |
| `ListModeling` | Asks you to pick one of three routes. |

The three routes of `ListModeling`:

| Route | What it does |
| --- | --- |
| `Import` | You pick a list file, and the plugin builds it. |
| `Steps` | The plugin asks for one value at a time and builds the list at the end. |
| `GenerateFromSelection` | You select objects, and the plugin writes the list that describes them. |

The buttons of the panel:

| Button | What it does |
| --- | --- |
| **Load List** | You pick a list file, and the plugin builds it right away. |
| **Submit List** | Builds the list that is written in the panel. |
| **≡** | Opens a menu. Its items describe selected objects as a list, save the list to a file, bring a file into the panel without building it, wrap long lines, and close the panel. |

## Build your first model

You need Rhino 8 with the plugin loaded (see
[Build and Install](install.md)) and this repository on your computer.

1. In Rhino, type `ListModelingPanel`.
2. Press Enter. The **List Modeling** panel opens.
3. Select **Load List**.
4. Pick the file `examples/circuit-board.md` from the folder of this
   repository.
5. A popup says `Script called from 'List Modeling' is complete`, followed by
   `Objects added: 2`. Close it.

You should see a board with two holes through it, on the layer
`Circuit_Board`, and a box on the layer `Shipping_Box`.

## Change it and build it again

1. Press `Ctrl+Z` once. The board and the box are gone: one run is one undo
   step.
2. Open the **≡** menu.
3. Select **Import File to Embedded List**.
4. Pick `examples/circuit-board.md` again. The list is now in the panel's
   editor. Nothing is built yet.
5. In the editor, find `## Box` and change its `depth` from `.25in` to
   `.5in`.
6. Select **Submit List**.

You should see the same board, and a box that is twice as thick.

## If something goes wrong

- Rhino does not know the command `ListModelingPanel`: the plugin is not
  loaded yet. Go back to [Build and Install](install.md).
- The popup lists warnings or errors: each one names the part and the line of
  the list. [Syntax](syntax.md) explains every line.
- The popup says that an `Import` path `is a relative path, and this list has
  no file to start from`: the list in the panel brings in a file, and the
  model has not been saved yet. Save the model first, or build the list with
  **Load List**.
