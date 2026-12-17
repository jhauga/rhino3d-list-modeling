<!-- explain-like-i-am-5 -->
# Assemble - Quickstart

From the parts of an assembly to a list that puts them together in Rhino,
without the reasons. The [full page](assemble.md) explains what is sent,
what a part can be and what the list can be, and the
[cheatsheet](assemble_cheatsheet.md) is the reminder for later.

## Options

You type the command in a terminal (a window such as PowerShell), in the
folder of this repository. It always starts with `node tools/listModeling`.

| Option | What it does |
| --- | --- |
| `--config <folder>` | Reads everything from the `prompt.md` of that folder. |
| `--assemble <folder>` | The same, and treats the files of `image` as the parts of an assembly. |
| `--dry-run` | Shows what would be sent. Nothing is sent, so it costs nothing. |
| `--run <list-file>` | Builds a list in Rhino and saves the model. |
| `--help` | Shows every option and your saved settings. |

These lines of the `prompt.md` belong to Assemble:

| Line | What it says |
| --- | --- |
| `- assemble: true` | The files of `image` are parts, each a different object. |
| `- type: assembly` | The list puts the parts together. `model` gives a new part that fits them, and `both` gives both. |
| `- sketch: <picture>` | A rough picture of how the parts sit together. You can leave it out. |

When the parts are 3D printed, add `- process: fdm` (or `- process: resin`).
A new part always gets the sizes for parts that fit and for screws; this
line says which kind of printing they are for. See
[Parts that must fit](assemble.md#parts-that-must-fit).

## Before you start

- You need Node.js 20 or later and this repository on your computer. Reading
  a Rhino model needs Node.js 22 or later.
- You need one AI command line tool that is installed and signed in:
  `claude`, `copilot`, `codex` or `gemini`.
- You need at least one part as a 3D model: a Rhino model (`.3dm`), a mesh
  (`.stl`, `.obj`), a STEP file (`.step`, `.stp`) or a list (`.md`).
- A summary of your parts is sent to the AI service behind that tool, under
  your own account, and every call uses your own plan or credit there.

## Make your first assembly list

1. Make a folder, for example `C:\Projects\sample\shelf`.
2. In it, make a folder named `parts`.
3. Put your parts into `parts`, for example `shelf.3dm` and `screw.stl`.
4. In the folder `shelf`, make a text file named `prompt.md` with these lines:

   ```text
   # Shelf

   - ai-tool: claude
   - assemble: true
   - type: assembly
   - image: parts/
   - output: shelf-assembly.md
   - prompt: The shelf lies flat. Four screws stand on it, one near each corner. The numbers of the screw file are millimeters.
   ```

5. Open a terminal in the folder of this repository.
6. Look at what would be sent, without sending it:

   ```text
   node tools/listModeling --config C:\Projects\sample\shelf --dry-run
   ```

   You should see `Dry run: nothing is sent and no AI tool is started.` and,
   under it, `Assemble: 2 parts (1 Rhino model, 1 mesh), no sketch; type: assembly`.
7. Make the list:

   ```text
   node tools/listModeling --config C:\Projects\sample\shelf
   ```

   This can take several minutes. The command ends with
   `The list was written to` and the path of `shelf-assembly.md`.

## Build the list in Rhino

1. Type this in the terminal:

   ```text
   node tools/listModeling --run C:\Projects\sample\shelf\shelf-assembly.md
   ```

2. Answer `Y` when it asks whether to name the model after the list.

Rhino opens and builds the list. You should see the shelf and the screws in
one model, each part as a block. The list is a first draft: check where each
part sits, and change the numbers under its header when it sits wrong.

## If something goes wrong

- `Assemble needs at least one 3D model among the files of image`: every part
  you gave is a picture. Add a model file of at least one part.
- `The part ... is not a valid list`: a part that is a list has errors. The
  lines under the message say which.
- `A list that is a part is read with the list checker`: build the checker
  with the command the message gives.
- A part sits in the wrong place: say where it goes, in numbers, in the
  `prompt` line. [When the list is wrong](assemble.md#when-the-list-is-wrong)
  has more.
