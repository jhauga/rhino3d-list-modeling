# List From Image - Cheatsheet

Most needed first. Full version: [List From Image](list-from-image.md). First
time here: the [quickstart](list-from-image_quickstart.md).

## One-liners

```text
node tools/listModeling C:\Projects\sample\sketches\bracket.png
node tools/listModeling -i C:\Projects\sample\sketches\bracket.png -l C:\Projects\sample\lists\bracket.md
node tools/listModeling C:\Projects\sample\sketches\bracket.png -p "A steel bracket, 3 mm thick, with two 6 mm holes."
node tools/listModeling -i "C:\Projects\sample\sketches\*.png" -l C:\Projects\sample\lists\bracket.md
node tools/listModeling --config C:\Projects\sample\bracket
node tools/listModeling C:\Projects\sample\sketches\bracket.png --dry-run
node tools/listModeling C:\Projects\sample\sketches\bracket.png --create-materials -p "A brushed steel bracket."
node tools/listModeling -a claude -m opus5.5 -e extra
```

## Settings

| Setting | Flag | Values |
| --- | --- | --- |
| AI tool | `-a`, `--ai-tool` | `claude`, `copilot`, `codex` or `gemini` |
| Model | `-m`, `--model` | A short name such as `opus5.5` or `sonnet`, or the full name your AI tool uses. |
| Effort | `-e`, `--effort` | `low`, `medium`, `high`, `extra` or `max` |

- Given without an image, the three flags are saved. Given with an image,
  they apply to that run only.
- `--model=`, `--effort=` or `--ai-tool=` removes a saved setting.
- The order, value by value: the command line, then `prompt.md`, then the
  saved settings, then the AI tool's own default.

## What an image can be

| You write | It stands for |
| --- | --- |
| A file: `img/top.png` | That file. |
| A pattern: `img/*`, `img/*.png`, `img/plate-?.jpg` | Every file of the folder whose name fits. |
| A folder: `img/`, `img`, or a full path | Every file in the folder, as `img/*` would. |

Every file a pattern or a folder gives must be of a supported kind. Names that
start with a dot, `Thumbs.db` and `desktop.ini` are left out.

| Kind | Files |
| --- | --- |
| Picture | `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp` |
| Vector drawing | `.svg` |
| Document | `.pdf` |
| Rhino model | `.3dm` |
| Mesh | `.stl`, `.obj` |
| CAD and print files | `.step`, `.stp`, `.gcode` |

Every file is a view of one part. Files that are different parts, and a list
(`.md`) as a part, belong to [Assemble](assemble_cheatsheet.md).

## The `prompt.md` of a config folder

```text
# Bracket

- ai-tool: claude
- model: opus5.5
- effort: extra
- timeout: 1800
- image: img/
- output: "lists/bracket.md"
- prompt: "A steel bracket, 3 mm thick, with two 6 mm holes."
```

- `node tools/listModeling --new <folder-name>` makes the folder, an empty
  `img` folder and the `prompt.md`.
- `timeout` is the seconds one AI call may take, or `none` for no limit.
  Left out or empty: 900.
- `process` is `fdm`, `resin` or `none`: how the part is made. With `fdm` or
  `resin` the AI also gets the text on fits and fasteners. `--process` does
  the same for one run. See [Parts that must fit](list-from-image.md#parts-that-must-fit).
- `create-materials` is `true` or `false`: whether the list also declares
  render materials and sets them on its layers and parts. `--create-materials`
  does the same for one run. See [Materials](list-from-image.md#materials).
- The `prompt.md` of `--new` also holds `- assemble: false`. It can stay or
  go. `true` makes the folder one of an assembly.
- It also holds `- create-materials: false`, or `true` when
  `--create-materials` is given with `--new`.
- A path that does not start at a drive is taken from the config folder.
- `output` left out, or written as `stdout`, prints the list.

## Limits

| Limit | Value |
| --- | --- |
| Files in one run | 20 |
| Size of a picture or a PDF | 20 MB |
| Text of an SVG drawing | 256 KB |
| Pages of a PDF | 20 |
| Size of a model, a mesh, a STEP file or a G-code file | 100 MB |
| One AI call | 900 seconds; `--timeout <seconds>` or `timeout` in `prompt.md` changes it, and `none` takes it away |

## The check

| Option | What it does |
| --- | --- |
| `--repair-rounds 0` | Turns the repair off. A higher number allows more rounds. |
| `--no-check` | Turns the check off. |
| `--dry-run` | Prints everything that would be sent, and calls nothing. |
| `--create-materials` | The check also asks that a material is declared, and that every material that is set is declared. |

Exit code 3 means the list was written and the check still finds errors in
it. All four codes are in [Exit codes](command-line.md#exit-codes).

## When the list is wrong

| Try | Why |
| --- | --- |
| Read the comment at the top of the list | It names every size the AI estimated. |
| Give sizes and units with `-p` | One overall size fixes the scale of everything else. |
| Give several views | A top view and a side view say more than one perspective sketch. |
| Run the list in Rhino and read the plugin's warnings | They name the part and the line. |
| Edit the list by hand, or ask again | The AI gives a different answer each time. |
