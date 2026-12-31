<!-- explain-like-i-am-5 -->
# List From Image - Quickstart

From a picture of a part to a list you can build in Rhino, without the
reasons. The [full page](list-from-image.md) explains what is sent, what it
costs and how to fix a wrong list, and the
[cheatsheet](list-from-image_cheatsheet.md) is the reminder for later.

## Options

You type the command in a terminal (a window such as PowerShell), in the
folder of this repository. It always starts with `node tools/listModeling`.

| Option | What it does |
| --- | --- |
| `-i <path>` | A picture, a drawing or a model file. A path without `-i` works too. |
| `-l <path>` | Writes the list to this file. Without it, the list is printed. |
| `-p "<text>"` | What the picture shows, and its sizes. |
| `-a <name>` | The AI tool to ask: `claude`, `copilot`, `codex` or `gemini`. |
| `--process fdm` | Says the part is 3D printed, so the AI also gets the sizes for parts that fit and for screws. `resin` works too. See [Parts that must fit](list-from-image.md#parts-that-must-fit). |
| `--create-materials` | Asks for a list that also gives the part its look in Rhino, such as brushed steel or red plastic. See [Materials](list-from-image.md#materials). |
| `--dry-run` | Shows what would be sent. Nothing is sent, so it costs nothing. |
| `--help` | Shows every option and your saved settings. |

This page is for pictures of one part. For several parts that belong
together, see the [Assemble quickstart](assemble_quickstart.md).

## Before you start

- You need Node.js 20 or later and this repository on your computer.
- You need one AI command line tool that is installed and signed in:
  `claude`, `copilot`, `codex` or `gemini`.
- Your picture is sent to the AI service behind that tool, under your own
  account, and every call uses your own plan or credit there.

## Make your first list

1. Open a terminal in the folder of this repository.
2. Type this:

   ```text
   node tools/listModeling --version
   ```

   You should see a version number.
3. Save which AI tool to use. You do this once:

   ```text
   node tools/listModeling -a claude
   ```

   You should see `Saved settings` and `AI tool: claude`.
4. Look at what would be sent, without sending it:

   ```text
   node tools/listModeling C:\Projects\sample\sketches\bracket.png --dry-run
   ```

   You should see `Dry run: nothing is sent and no AI tool is started.` and
   your picture under `Inputs:`.
5. Make the list. Say what the picture shows and how big the part is:

   ```text
   node tools/listModeling C:\Projects\sample\sketches\bracket.png -p "A steel bracket, 3 mm thick, 80 mm long and 30 mm wide." -l C:\Projects\sample\lists\bracket.md
   ```

   This can take several minutes. The command ends with
   `The list was written to` and the path.

## Build the list in Rhino

1. In Rhino, type `ListModeling`.
2. Pick **Import**.
3. Pick the file `bracket.md`.

You should see the part the list describes. The list is a first draft: open
it, read the comment at its top, and correct what the AI estimated.

## If something goes wrong

- `No AI command line tool was found`: install one of the four tools and
  sign in to it.
- `The image was not found`: check the path of the picture.
- The part looks wrong: give sizes and units with `-p`, or give several
  views. [When the list is wrong](list-from-image.md#when-the-list-is-wrong)
  has the steps, cheapest first.
