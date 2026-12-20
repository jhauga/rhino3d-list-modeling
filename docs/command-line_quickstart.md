<!-- explain-like-i-am-5 -->
# Command Line - Quickstart

From a list file to a saved Rhino model with one command, without the
reasons. The [full page](command-line.md) explains every job of the command,
and the [cheatsheet](command-line_cheatsheet.md) is the reminder for later.

## Options

You type the command in a terminal (a window such as PowerShell), in the
folder of this repository. It always starts with `node tools/listModeling`.

| Option | What it does |
| --- | --- |
| `--run <list-file>` | Starts Rhino, builds the list in a new model, and saves the model. |
| `--close` | With `--run`: closes Rhino when the model is saved. |
| `--into <model.3dm>` | With `--run`: rebuilds that model from the list, after a copy into a `.backup` folder beside it. |
| `--dry-run` | Shows what a call would do. Nothing is started and nothing is saved. |
| `--new <folder-name>` | Makes a folder for a run you want to repeat. |
| `--help` | Shows every option. |
| `--version` | Shows the version. |

To make a list from a picture, see the
[List From Image quickstart](list-from-image_quickstart.md). To make one from
the parts of an assembly, see the
[Assemble quickstart](assemble_quickstart.md). To change the parts of an
assembly that is built, see the [Resolve quickstart](resolve_quickstart.md).

## Before you start

You need Node.js 20 or later, Rhino 8 on Windows, the List Modeling plugin
loaded in Rhino (see [Build and Install](install.md)), and the .NET SDK,
version 8 or later, for step 3.

## Build a model from a list

1. Open a terminal in the folder of this repository.
2. Type this:

   ```text
   node tools/listModeling --version
   ```

   You should see a version number.
3. Build the list checker. You do this once:

   ```text
   dotnet build tools/listCheck/ListCheck.csproj -c Release
   ```

4. Copy the file `examples/circuit-board.md` to a folder of your own, for
   example `C:\Projects\sample\lists`. The model is saved beside the list.
5. Type this:

   ```text
   node tools/listModeling --run C:\Projects\sample\lists\circuit-board.md
   ```

6. The command asks how to name the model. Type `Y` and press Enter.

Rhino opens and builds the list. You should see a board with two holes and a
box, and the terminal ends with the path of the saved model:

```text
The model was saved as C:\Projects\sample\lists\circuit-board.3dm
The Rhino that built it was closed. A new Rhino opens the model (process id 12345).
C:\Projects\sample\lists\circuit-board.3dm
```

## Name the model in the list

Put this at the top of the list, and the command no longer asks:

```markdown
# Document

- FileName: board
```

The model is then saved as `board.3dm`, beside the list.

## If something goes wrong

- `The list file was not found`: check the path you typed after `--run`.
- `--run reads the list with the list checker`: do step 3.
- `The List Modeling plugin is not installed`: load the plugin in Rhino first.
- `Import: "..." was not found`: the list brings in a file that is not there.
  The path in the message is where the command looked. A path in a list starts
  at the folder of the list file.
- A question that says the model exists already: type `Y` to replace the
  file, or `N` to stop.
- To see what would happen without starting Rhino, add `--dry-run`.
