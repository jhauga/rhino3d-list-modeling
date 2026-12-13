# Command Line

`listModeling` is the command line tool of List Modeling (a program you start
by typing in a terminal such as PowerShell). It does the work that happens
outside Rhino: it writes a list from a picture, it has Rhino build a list and
save the model, and it makes a folder for a run you want to repeat.

If you want the steps without the reasons, read the
[quickstart](command-line_quickstart.md). If you know the feature and want one
fact, read the [cheatsheet](command-line_cheatsheet.md).

It is part of this repository, in the folder `tools/listModeling`.

Two names look alike and are typed in different places. `listModeling`, with a
small first letter, is typed in a terminal. `ListModeling`, with a capital, is
the plugin's command and is typed in Rhino's command line.

## What it does

| Job | The call | Read more |
| --- | --- | --- |
| A list from a picture | `listModeling [options] [image ...]` | [List From Image](list-from-image.md) |
| A model from a list | `listModeling --run <list-file> [--close]` | [A model from a list](#a-model-from-a-list) |
| A new config folder | `listModeling --new <folder-name> [options]` | [A new config folder](#a-new-config-folder) |

One call does one job. `--new` wins over everything else on the line, then
`--run`; a call with neither makes a list from a picture.

## What each job needs

| Job | Needs |
| --- | --- |
| A list from a picture | Node.js 20 or later, one AI command line tool that is installed and signed in, and this repository on your computer. [Before you start](list-from-image.md#before-you-start) has the details. |
| A model from a list | Node.js 20 or later, Rhino 8 on Windows, the List Modeling plugin installed in that Rhino, and the list checker built once. No AI tool is used. |
| A new config folder | Node.js 20 or later. Nothing else: no AI tool is called and Rhino is not started. |

The list checker is a small program in this repository that reads a list with
the plugin's own parser. It needs the .NET SDK, version 8 or later. Build it
once:

```text
dotnet build tools/listCheck/ListCheck.csproj -c Release
```

### Three ways to call it

| From | Type |
| --- | --- |
| The folder of this repository | `node tools/listModeling` |
| Any folder | `node` and the full path, such as `node C:\Projects\list-modeling\tools\listModeling` |
| Any folder, after `npm link` | `listModeling` |

For the third way, go to `tools/listModeling` and type `npm link` once. It
puts the command `listModeling` on your computer;
`npm uninstall -g list-modeling` takes it away again. The examples below
use the first way.

`node tools/listModeling --help` shows every option and the saved settings.

## A model from a list

`--run` builds a list in Rhino from the terminal and saves the model. You do
not open Rhino yourself.

```text
node tools/listModeling --run C:\Projects\sample\lists\bracket.md
```

What happens, in this order:

1. The command reads the list with the checker. Warnings are shown and the
   run goes on. Errors are shown too, and then nothing is built: Rhino is not
   started and the exit code is 3.
2. The command settles the name of the model. See
   [The name of the model](#the-name-of-the-model).
3. The command starts Rhino. Rhino opens a new, empty model from your default
   template.
4. The plugin builds the list in that model, the same way **Load List** does.
5. The model is saved under its name.
6. The command prints the full path of the model and ends. Rhino stays open
   with the model, so you can look at it.

What you see in the terminal:

```text
The checker found nothing wrong with the list.
Starting Rhino (C:\Program Files\Rhino 8\System\Rhino.exe). It builds the list in a new model, which can take a minute.
Rhino built the list (List Modeling 0.0.0-alpha.3.0.0):
  Source: bracket.md
  Objects added: 2
The model was saved as C:\Projects\sample\lists\bracket.3dm
Rhino stays open with the model (process id 12345).
C:\Projects\sample\lists\bracket.3dm
```

Only the last line, the path of the model, is printed as output. The lines
before it are progress lines and are kept apart from it, so a script can take
the path as it is.

### The name of the model

A list names its model with a `FileName` line in its `# Document` block:

```markdown
# Document

- units: mm
- FileName: bracket
```

- `FileName: bracket` and `FileName: bracket.3dm` both name `bracket.3dm`.
  The ending is added once and never twice.
- The model is saved in the folder of the list file. A folder in front of the
  name, as in `FileName: models/bracket`, is a folder under it, and it is made
  when it is not there. A full path is used as it is.
- [Syntax](syntax.md#document-block) has every rule of the line.

A list without that line is named after the list file: `bracket.md` gives
`bracket.3dm`. Before that name is used, the command asks you:

```text
The file name property 'FileName' is missing. Name the Rhino model 'bracket.3dm'?
Input: Y = Yes ; N = No (Cancel) ; I = Input file name here, excluding extension
```

| You type | What happens |
| --- | --- |
| `Y` | The model gets the name in the question. |
| `N` | The call is cancelled. Nothing is built, Rhino is not started, and the exit code is 1. |
| `I` | The command asks for a name. Type it without the ending. |

After `I` you see:

```text
Input the file name
IMPORTANT - exclude the "3dm" extension
```

- The name you type is read by the rules of `FileName`. Typing `bracket.3dm`
  is no mistake: the ending is not doubled.
- A name that cannot be a file name is turned down with the reason, and the
  command asks again.
- Capital or small letters do not matter, and the whole word works too:
  `y` or `yes`, `n` or `no`, `i` or `input`.
- After three answers the command cannot read, or when the input ends, the
  call is cancelled as with `N`.

### A model that is there already

The command never replaces a model without asking. When a file of that name
exists, you see:

```text
The model 'C:\Projects\sample\lists\bracket.3dm' exists already. Replace it?
Input: Y = Yes ; N = No (Cancel) ; I = Input file name here, excluding extension
```

`Y` replaces the file, `N` cancels the call, and `I` asks for another name.

### With nobody at the terminal

A call from a script, from a scheduled task, or with its input coming from
another program has nobody to answer a question. Then no question is asked:

- A list without `FileName` is named after the list file, and a note says so.
- A model that exists stops the call. The message names the file, and the exit
  code is 2. Remove the file, or give the model another name with `FileName`.

### Closing Rhino, the time limit and a dry run

- `--close` closes Rhino when the model is saved. Use it in a script that
  builds several lists one after the other.
- Rhino gets 300 seconds (5 minutes) to build and save. `--timeout <seconds>`
  changes the limit.
- `--dry-run` starts nothing and asks nothing. It prints the list file, what
  the checker found, the name and the path the model would get, the Rhino
  program and the command that would start it.

```text
node tools/listModeling --run C:\Projects\sample\lists\bracket.md --close
```

### When the model is not saved

| What happened | What the command does |
| --- | --- |
| The list has errors | Shows them and stops before Rhino is started. Exit code 3. |
| The plugin is not installed in Rhino | Says where the install steps are. Exit code 2. |
| The plugin in Rhino is older than the command | Names both versions. Build or install the plugin again and restart Rhino. Exit code 2. |
| The list ran in Rhino with errors | Shows the plugin's summary. The model is not saved, because it is not what the list describes. Exit code 1. |
| The model could not be saved | Says so, with the path. Exit code 1. |
| Rhino ended without reporting | Says so. Exit code 1. |
| The time is up | Says so, with the process id of the Rhino it started. Rhino is left open so that you can see what it waits for. With `--close`, that Rhino is stopped. Exit code 1. |

### What `--run` does not do

- It runs on Windows. It has not been tried on Rhino for Mac.
- It always builds in a new model from your default template. It does not
  build into a model you have open, and it does not take a template by name.
  A list without a `units` line is read in the units of that template.
- It takes a list file and nothing from the other jobs: an image, `--config`,
  `--list-file`, `--prompt`, `--ai-tool`, `--model`, `--effort`, `--no-check`
  and `--repair-rounds` do not go with it.
- It does not make the list. To go from a picture to a model, make the list
  first, read it, and then run it.

A list with `FileName` that you run inside Rhino, with **Load List**,
**Submit List** or the `Import` route, builds in the model you have open and
then offers to save it under that name. See
[Usage](usage.md#saving-under-the-lists-file-name).

## A new config folder

A config folder keeps everything one run needs: the pictures, and a file named
`prompt.md` that says which AI tool to use and what the pictures show.
[The config folder and its `prompt.md`](list-from-image.md#the-config-folder-and-its-promptmd)
explains how it is read. `--new` makes one for you:

```text
node tools/listModeling --new bracket
```

It makes this, in the folder you are in:

```text
bracket/
  img/          an empty folder for the pictures and drawings
  prompt.md     the settings of the run, ready to fill in
```

And it tells you what it made and what to type next:

```text
Made C:\Projects\sample\bracket
  img          put the pictures and drawings here
  prompt.md    the settings of the run
Next: listModeling --config "bracket"
```

The new `prompt.md` holds every key, and the ones the command knows a value
for are filled in:

```text
# Bracket

- ai-tool: claude
- model: opus5.5
- effort: extra
- image:
- output:
- prompt:
```

- The title is the folder's name as words: `steel bracket` gives
  `Steel Bracket`, and `imageModel` gives `Image Model`.
- `ai-tool`, `model` and `effort` come from your saved settings. With nothing
  saved, the three lines are there with nothing after the colon.
- Nothing is sent to an AI and nothing is saved. `--new` only writes the
  folder.

### Filling it in from the command line

Give the options of a run together with `--new`, in any order, and their
values go into the file:

```text
node tools/listModeling --new "steel bracket" -i drawings/bracket-top.png -i drawings/bracket-side.png -l bracket.md -p "A steel bracket, 3 mm thick, with two 6 mm holes."
```

```text
# Steel Bracket

- ai-tool: claude
- model: opus5.5
- effort: extra
- image:
  - "drawings/bracket-top.png"
  - "drawings/bracket-side.png"
- output: "bracket.md"
- prompt: "A steel bracket, 3 mm thick, with two 6 mm holes."
```

| Option | Line of the `prompt.md` |
| --- | --- |
| `-a`, `--ai-tool` | `ai-tool`. Given here, it wins over the saved setting. |
| `-m`, `--model` | `model` |
| `-e`, `--effort` | `effort`, written as one of `low`, `medium`, `high`, `extra` or `max`. |
| `-i`, `--image`, and a path without a flag | One line under `image` for each, exactly as typed. |
| `-l`, `--list-file` (or `-o`, `--output`) | `output`. `stdout` leaves the line empty, which means the list is printed. |
| `-p`, `--prompt` | `prompt`. A description of several lines is written on the lines under the key. |

- A folder name with a space goes in quotes. The name can be a path, and
  folders above it that are missing are made.
- Paths are written as you typed them, and no file is looked for. The
  pictures are often not there yet: that is what `img` is for.
- A `prompt.md` reads a path that does not start at a drive **from its own
  folder**, not from the folder you are in. When you gave such a path, a note
  reminds you. Put the files in the new folder, for example in `img`, or
  write full paths.
- An image can be a pattern such as `img/*.png`, or a folder such as `img/`.
  It is written as typed and read when the config folder is used. After you
  put the pictures in `img`, the line `- image: img/` takes all of them.

### What stops `--new`, and what only warns

`--new` never writes into a folder that is there. These calls make nothing and
end with exit code 2:

- No folder name follows `--new`, or the next word is another option.
- `--new` is given twice.
- A folder or a file of that name exists already.
- The folder cannot be made.

A value that cannot be used does not stop the call. It gives a line that
starts with `Warning:`, the folder is made all the same, and the exit code
is 0:

| What was given | What happens to it |
| --- | --- |
| An AI tool the command does not know | The `ai-tool` line is left empty. The saved setting does not fill in for it. |
| An effort that is not one of the five levels | The `effort` line is left empty. |
| An image of a kind that is not supported, or an empty path | It is left out. |
| `-l` and `-o` with different values | The `output` line is left empty. |
| `--config`, `--run`, `--close`, `--timeout`, `--no-check`, `--repair-rounds` or `--dry-run` | It has no place in a `prompt.md` and is left out. |
| A value that would not read back the way it was given | The file is written, and the warning names the line to look at. |

An option the command does not know is a wrong call with `--new`, as
everywhere.

## Options

| Option | What it does |
| --- | --- |
| `-i`, `--image <path>` | A picture, drawing or model file. May be repeated. Also a pattern such as `img/*.png`, or a folder, which stands for every file in it. See [What can be given as an image](list-from-image.md#what-can-be-given-as-an-image). |
| `-l`, `--list-file <path>` | Write the list to this file. `-o` and `--output` mean the same. `stdout` means print it. |
| `-p`, `--prompt <text>` | What the picture shows, sizes, anything that helps. |
| `-c`, `--config <folder>` | Read everything from the folder's `prompt.md`. |
| `-a`, `--ai-tool <name>` | `claude`, `copilot`, `codex` or `gemini`. |
| `-m`, `--model <name>` | The model. |
| `-e`, `--effort <level>` | `low`, `medium`, `high`, `extra` or `max`. |
| `-n`, `--new <folder-name>` | Make a config folder: an empty `img` folder and a prefilled `prompt.md`. |
| `-r`, `--run <list-file>` | Build the list in Rhino and save the model beside the list. |
| `--close` | With `--run`: close Rhino when the model is saved. |
| `--timeout <seconds>` | How long one AI call may take. The default is 900. With `--run`: how long Rhino may take. The default is 300. |
| `--no-check` | Do not check the list with the parser. |
| `--repair-rounds <n>` | How often a list with errors goes back to the AI. The default is 1. |
| `--dry-run` | Print what would be sent and the command that would run. Call nothing. |
| `-h`, `--help` | The help and the saved settings. |
| `-v`, `--version` | The version. |

## Exit codes

An exit code is the number a command hands back when it ends. A script can
read it.

| Code | Meaning |
| --- | --- |
| `0` | A list was produced. With `--new`: the folder was made. With `--run`: the model was saved. |
| `1` | The run failed: the AI tool failed, took too long, or answered with something that is not a list. With `--run`: Rhino did not build or save the model, or you cancelled the call. |
| `2` | The call was wrong: an unknown option, a file that is missing or of a kind that is not supported, an AI tool that is not installed, a config folder without a `prompt.md`. With `--new`: no folder name, or a folder that exists. With `--run`: no checker, no Rhino, no plugin, or a model that exists with nobody at the terminal. |
| `3` | The list was written, but the check still finds errors in it. With `--run`: the list has errors, so it was not built. |

One AI call may take 900 seconds (15 minutes). After that it is stopped and
the run fails. `--timeout <seconds>` changes the limit. With `--run` the limit
is for Rhino, and it is 300 seconds.

## Settings from an earlier version

Before version 0.0.0-alpha.3.0.0 the command had another name, and it kept its
saved settings in a folder of that name.

- Settings saved then are still read. The command says which file it read
  them from, and the next time you save a setting it writes the file of today.
  The earlier file is never changed.
- A variable that still has its earlier name is not read. The command says so
  each time, and names the variable to set in its place.
- After `npm link` under the earlier name, link again. `npm ls -g --depth=0`
  lists the earlier package; take it away with `npm uninstall -g` and its
  name, then type `npm link` in `tools/listModeling`. The entry of this
  version in the
  [changelog](https://github.com/jhauga/rhino3d-list-modeling/blob/main/CHANGELOG.md)
  has the exact names.

## For developers

The three jobs share one entry point, `src/run.mjs`. It reads the arguments,
then hands over in this order: `--help`, `--version`, `--new`
(`src/newFolder.mjs`), `--run` (`src/runList.mjs`), and otherwise the run that
makes a list. Every side effect comes in through `overrides`, so each job is
tested without Rhino and without an AI tool.
[For developers](list-from-image.md#for-developers) on the List From Image
page has the tree of the tool and the run that makes a list.

A value an option cannot take (an empty image path, `-l` and `-o` that differ,
an empty `--config`, a bad `--timeout` or `--repair-rounds`) is collected
while the arguments are read, in `flags.problems`. Every job but `--new` stops
at the first one through `checkValues`; `--new` turns each into a warning.

### How `--run` starts Rhino

```text
src/runList.mjs     the flow: the checker, the name, the questions, the outcome
src/rhino.mjs       finds Rhino, builds the command, starts it, waits for the report
src/ask.mjs         the questions and the reading of answers from standard input
rhino/run_list.py   runs inside Rhino: builds the list, saves the model, reports
```

Rhino is found through `_LIST_MODELING_RHINO` when it is set, then through the
registry value `ExePath` under
`HKLM\SOFTWARE\McNeel\Rhinoceros\8.0\Install`, then at
`C:\Program Files\Rhino 8\System\Rhino.exe`. It is started with no file named,
so it opens a new model from the default template:

```text
"<Rhino.exe>" /nosplash /netcore /runscript="-_RunPythonScript ""<tool folder>\rhino\run_list.py"""
```

The arguments are passed exactly as written (`windowsVerbatimArguments`),
because the doubled quotes are the form Rhino reads for a path with a space.
The process is detached and not waited for: Rhino's exit code says nothing
about the run, and Rhino may stay open after it.

The command and the script talk through two JSON files in a new temporary
folder, `list-modeling-run-<random>`. The command writes the request and puts
its path in `_LIST_MODELING_RUN_REQUEST`:

```text
{ "list": "<full path>", "model": "<full path>", "report": "<full path>", "close": false }
```

The script finds the plugin by its id, takes its scripting object, sets
`SuppressPopups`, calls `RunFile`, and calls `SaveModelAs` when the run had no
error. It writes the report beside its name and renames it, so the command
never reads half a file:

```text
{ "done": true, "pluginFound": true, "pluginVersion": "0.0.0-alpha.3.0.0", "ran": true, "summary": "...", "saved": true, "model": "<full path>", "problem": "" }
```

The command looks for the report until it is there, until Rhino has ended
without one, or until the time is up. With `"close": true` the script ends
Rhino after the report; the command waits 20 seconds for the process and then
stops it by the process id it got when it started it. The temporary folder is
removed when the wait is over.

The script runs under IronPython 2.7, which is what `_RunPythonScript` uses.
It is plain ASCII, and a syntax error in it leaves Rhino waiting in an error
window, which the command sees as "the time is up".

A name typed at the terminal is read by `ListCheck --file-name <text>`, so the
rules of `FileName` live in one place, `Core/Syntax/ModelFileName.cs`.

### Environment variables

| Variable | Purpose |
| --- | --- |
| `_LIST_MODELING_RHINO` | The program to start in place of the installed Rhino, as a path. A value that ends in `.mjs`, `.cjs` or `.js` is started with Node, which is how the tests put a stand-in there. On a system other than Windows, `--run` goes on only when this is set. |
| `_LIST_MODELING_RUN_REQUEST` | Set by the command for the Rhino it starts: the path of the request file. |

The variables of the run that makes a list are in
[For developers](list-from-image.md#for-developers) on the List From Image
page.

### Tests

`test/runList.test.mjs` runs `--run` against `test/fakes/fake-rhino.mjs`, a
stand-in that reads the request and writes a report. A variable of its own,
`_LIST_MODELING_FAKE_RHINO`, tells it how to answer: `saved`,
`plugin-missing`, `old-plugin`, `run-errors`, `save-failed`, `script-failed`,
`saved-no-file`, `bad-report`, `no-report` or `never`. The questions are
answered through `overrides.ask`. `test/newFolder.test.mjs` covers `--new`,
and `test/expandImages.test.mjs` covers patterns and folders as images.

The `run` suite of `tests/run-tests.ps1` calls `--run` for real, in a Rhino it
starts and closes. Both are described in
[tests/README.md](https://github.com/jhauga/rhino3d-list-modeling/blob/main/tests/README.md).
