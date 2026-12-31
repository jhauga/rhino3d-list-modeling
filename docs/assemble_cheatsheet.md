# Assemble - Cheatsheet

Most needed first. Full version: [Assemble](assemble.md). First time here:
the [quickstart](assemble_quickstart.md).

## One-liners

```text
node tools/listModeling --config C:\Projects\sample\shelf
node tools/listModeling --assemble C:\Projects\sample\shelf
node tools/listModeling --config C:\Projects\sample\shelf --assemble
node tools/listModeling --config C:\Projects\sample\shelf --dry-run
node tools/listModeling --run C:\Projects\sample\shelf\shelf-assembly.md
```

## The `prompt.md` of an assembly

```text
# Shelf

- ai-tool: claude
- model: sonnet
- effort: medium
- assemble: true
- type: assembly
- image: parts/
- sketch: sketch/shelf-on-wall.png
- output: shelf-assembly.md
- prompt: Two brackets carry the shelf, 400 mm apart.
```

| Line | Values | Left out |
| --- | --- | --- |
| `assemble` | `true`, `yes`, `on`; `false`, `no`, `off` | `false` |
| `type` | `model`, `assembly`, `both` | `model` |
| `sketch` | files, patterns and folders, as for `image` | none |
| `process` | `fdm`, `resin`, `none`; also `--process` | `none`. `type: model` and `both` send the text on fits and fasteners anyway; `assembly` only with `fdm` or `resin`. |
| `create-materials` | `true`, `yes`; `false`, `no`; also `--create-materials` | `false`. With `true`, a new part gets render materials. A part that is brought in keeps the material settings of its own file. |

- `--assemble` on the command line means `assemble: true`, also when the
  `prompt.md` says `false`.
- Without `assemble`, the lines `type` and `sketch` are skipped with a note.
- A path that does not start at a drive is taken from the config folder.

## What the list is

| `type` | The list holds | `Import` lines |
| --- | --- | --- |
| `model` | A new part that fits the parts. | none |
| `assembly` | The parts you gave, each at its place. | one header for each part that can be imported |
| `both` | The new part, and the parts you gave around it. | as for `assembly` |

## What a part can be

| Kind | Files | Can be imported |
| --- | --- | --- |
| Rhino model | `.3dm` | yes |
| Mesh | `.stl`, `.obj` | yes |
| STEP file | `.step`, `.stp` | yes |
| List | `.md`, `.txt` | yes |
| Picture, drawing, document | `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.svg`, `.pdf` | no, it is modeled in the list |
| G-code file | `.gcode` | no |

- At least one part is a Rhino model, a mesh, a STEP file or a list.
- A part that is a list is checked first, and has to be free of errors.
- Two parts cannot have the same file name.
- A sketch can be any kind but a list.
- The `prompt.md` and the output file are never parts.

## The forms of `--assemble`

| You type | Meaning |
| --- | --- |
| `--assemble <folder>` | `--config <folder>`, as an assembly |
| `--config <folder> --assemble` | The same. `--assemble` stands alone. |
| `--assemble` | The folder you are in, when it holds a `prompt.md`. |

## Limits

| Limit | Value |
| --- | --- |
| Parts and sketches in one run | 20 files |
| Size of a list that is a part | 256 KB |
| Lists inside each other | 8 |
| Other files | As for [List From Image](list-from-image_cheatsheet.md#limits) |

## Messages

| Message | What to do |
| --- | --- |
| `Assemble needs at least one 3D model among the files of image` | Add a model file of one part. |
| `The part <name> is not a valid list` | Correct the list, or leave it out. |
| `Two parts are named <name>` | Rename one of the two files. |
| `sketch names a list` | Name the list under `image`. |
| `The list does not import <name>.` | A note: the AI left that part out. Ask again, or add it by hand. |
| `The list imports <name>, although type is model.` | A note: the list of a new part also places a part. |

Exit code 2 means the call was wrong, and 3 that a list has errors. All four
codes are in [Exit codes](command-line.md#exit-codes).
