# Command Line - Cheatsheet

Most needed first. Full version: [Command Line](command-line.md). First time
here: the [quickstart](command-line_quickstart.md).

## The five calls

| Job | Type |
| --- | --- |
| A model from a list | `node tools/listModeling --run <list-file> [--close]` |
| A list from a picture | `node tools/listModeling [options] [image ...]` |
| A new config folder | `node tools/listModeling --new <folder-name> [options]` |
| An assembly report (WIP) | `node tools/listModeling --assembly-report [folder]` |
| An assembly resolved (WIP) | `node tools/listModeling --resolve [folder] [--close]` |

With `--assemble <folder>` the second call reads its files as the parts of an
assembly: see the [Assemble cheatsheet](assemble_cheatsheet.md). The last two
calls are in the [Resolve cheatsheet](resolve_cheatsheet.md).

After `npm link` in `tools/listModeling`, `listModeling` alone works from any
folder.

## One-liners

```text
node tools/listModeling --run C:\Projects\sample\lists\bracket.md
node tools/listModeling --run C:\Projects\sample\lists\bracket.md --close
node tools/listModeling --run C:\Projects\sample\lists\bracket.md --dry-run
node tools/listModeling --new C:\Projects\sample\bracket
node tools/listModeling --new "steel bracket" -i img/ -p "A steel bracket, 3 mm thick."
node tools/listModeling --config C:\Projects\sample\bracket
node tools/listModeling --assemble C:\Projects\sample\shelf
node tools/listModeling --assembly-report C:\Projects\sample\shelf
node tools/listModeling --resolve C:\Projects\sample\shelf --dry-run
node tools/listModeling --resolve C:\Projects\sample\shelf
node tools/listModeling -i "C:\Projects\sample\sketches\*.png" -l C:\Projects\sample\lists\bracket.md
node tools/listModeling --help
```

## Options

| Option | What it does |
| --- | --- |
| `-r`, `--run <list-file>` | Build the list in Rhino and save the model beside the list. |
| `--close` | With `--run`: close Rhino when the model is saved. With `--resolve`: when the last entry is done. |
| `-n`, `--new <folder-name>` | Make a config folder: an empty `img` folder and a prefilled `prompt.md`. |
| `-i`, `--image <path>` | A picture, drawing or model file, a pattern such as `img/*.png`, or a folder. May be repeated. |
| `-l`, `--list-file <path>` | Write the list to this file. `-o` and `--output` mean the same. |
| `-p`, `--prompt <text>` | What the picture shows, sizes, anything that helps. |
| `-c`, `--config <folder>` | Read everything from the folder's `prompt.md`. |
| `--assemble [folder]` | The files of `image` are the parts of an assembly. Names the config folder, or stands alone beside `--config`. |
| `--assembly-report [folder]` | Write a prefilled `assembly-report.md` into the folder. Never over one that is there. |
| `--resolve [folder]` | Carry out the entries of the folder's `assembly-report.md` in a Rhino the command starts. |
| `-a`, `-m`, `-e` | The AI tool, the model and the effort. |
| `--timeout <seconds>` | One AI call: 900 by default. Rhino with `--run`: 300 by default. `none`: no limit, which is the default with `--resolve`. |
| `--repair-rounds <n>` | How often a list with errors goes back to the AI: 1 by default. With `--resolve`, a script that failed: 2 by default. |
| `--process <how>` | `fdm`, `resin` or `none`: how the parts are made. `fdm` and `resin` send the text on fits and fasteners. A `prompt.md` sets it with `process`. |
| `--create-materials` | The list also declares render materials and sets them on its layers and parts. A `prompt.md` or a report sets it with `create-materials: true`. |
| `--dry-run` | Print what would happen. Call nothing. |

## The name of the model

| The list says | The model is |
| --- | --- |
| `- FileName: bracket` | `bracket.3dm`, in the folder of the list |
| `- FileName: bracket.3dm` | the same |
| `- FileName: models/bracket` | `models\bracket.3dm` under the folder of the list; the folder is made |
| a full path | that path |
| nothing | named after the list file, after a question |

## The questions of `--run`

| You type | What happens |
| --- | --- |
| `Y` | Take the name in the question, or replace the model that exists. |
| `N` | Cancel. Nothing is built. Exit code 1. |
| `I` | Type another name, without the ending. |

With nobody at the terminal nothing is asked: a missing `FileName` takes the
name of the list file, and a model that exists stops the call.

## A list that imports files

| Fact | Value |
| --- | --- |
| Where a relative `Import` path starts | the folder of the list file |
| A file that is missing | an error with the full path; Rhino is not started; exit code 3 |
| A list that is imported | read and checked too |
| In the saved model | one block for each file; a Rhino model stays linked to its file |

## What `--new` writes

| Option | Line of the `prompt.md` |
| --- | --- |
| `-a`, `-m`, `-e`, or the saved settings | `ai-tool`, `model`, `effort` |
| `--timeout` | `timeout`, seconds or `none`; empty when not given |
| `-i`, and a path without a flag | one line under `image`, as typed |
| `-l` | `output` |
| `-p` | `prompt` |
| nothing: it is always written | `assemble: false` |
| `--create-materials` | `create-materials: true`; without it, `create-materials: false` |

`--assemble` beside `--new` gives a warning, and the line stays `false`.
`--process` beside `--new` gives a warning, and no `process` line is written.

A folder that exists is never written into. A value that cannot be used gives
a warning, and the folder is made all the same.

## Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Done: a list was produced, a folder or a report was made, a model was saved, or every entry of a report was resolved. |
| `1` | The run failed, or you cancelled it, or an entry of a report was not resolved. |
| `2` | The call was wrong, or a report has a problem. |
| `3` | The list has errors. |
