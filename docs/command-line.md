# Command Line

`listModeling` is the command line tool of List Modeling (a program you start
by typing in a terminal such as PowerShell). It does the work that happens
outside Rhino: it writes a list from a picture or from the parts of an
assembly, it has Rhino build a list and save the model, and it makes a folder
for a run you want to repeat. It also turns the changes to an assembly that
you wrote down in a report into lists of the changed parts, checked in Rhino.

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
| An assembly report (WIP) | `listModeling --assembly-report [folder]` | [An assembly report](#an-assembly-report) |
| An assembly resolved (WIP) | `listModeling --resolve [folder] [--close]` | [Resolving a report](#resolving-a-report) |

One call does one job. `--new` wins over everything else on the line.
`--assembly-report`, `--run` and `--resolve` each stand for one job and do
not go together. A call with none of the four makes a list from a picture.

The first job has a second form. With `--assemble`, or with the line
`assemble: true` in a `prompt.md`, the files are the parts of an assembly and
no longer views of one part:

```text
node tools/listModeling --assemble C:\Projects\sample\shelf
```

The list is then a new part that fits the parts, the parts put together, or
both. [Assemble](assemble.md) explains it.

## What each job needs

| Job | Needs |
| --- | --- |
| A list from a picture | Node.js 20 or later, one AI command line tool that is installed and signed in, and this repository on your computer. [Before you start](list-from-image.md#before-you-start) has the details. |
| A model from a list | Node.js 20 or later, Rhino 8 on Windows, the List Modeling plugin installed in that Rhino, and the list checker built once. No AI tool is used. |
| A new config folder | Node.js 20 or later. Nothing else: no AI tool is called and Rhino is not started. |
| An assembly report | Node.js 20 or later, and a folder that is there. No AI tool is called and Rhino is not started. Listing the parts of the assembly in the report needs Node.js 22 or later and `npm install` in `tools/listModeling`. |
| An assembly resolved | Node.js 20 or later, Rhino 8 on Windows, the List Modeling plugin installed in that Rhino, the list checker built once, one AI command line tool that is installed and signed in, and a report in the folder of the assembly. The checker reads every list the AI writes before Rhino builds it, so a run without it stops before Rhino starts. [Before you start](resolve.md#before-you-start) has the details. |

The list checker is a small program in this repository that reads a list with
the plugin's own parser. It needs the .NET SDK, version 8 or later. Build it
once:

```text
dotnet build tools/listCheck/ListCheck.csproj -c Release
```

An assembly run needs what a list from a picture needs. When one of its parts
is a list, it needs the checker too, because that list is read before the AI
is asked.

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
6. The command prints the full path of the model and ends. The Rhino that
   built it closes, and a new Rhino opens the model, so you can look at it.
   The new Rhino is started as a double click on a model starts it, so a
   linked block opens there as it should. When the list had errors, the
   Rhino that built it stays open instead, showing them.

What you see in the terminal:

```text
The checker found nothing wrong with the list.
Starting Rhino (C:\Program Files\Rhino 8\System\Rhino.exe). It builds the list in a new model, which can take a minute.
Rhino built the list (List Modeling 0.0.0-alpha.3.7.0):
  Source: bracket.md
  Objects added: 2
The model was saved as C:\Projects\sample\lists\bracket.3dm
The Rhino that built it was closed. A new Rhino opens the model (process id 12345).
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
  changes the limit, and `--timeout none` takes it away.
- `--dry-run` starts nothing and asks nothing. It prints the list file, what
  the checker found, the name and the path the model would get, the Rhino
  program and the command that would start it.

```text
node tools/listModeling --run C:\Projects\sample\lists\bracket.md --close
```

### A list that imports files

A list can bring files into the model with [`Import`](syntax.md#import)
lines: Rhino models, meshes, STEP files and other lists. `--run` builds such
a list like any other.

- A path that does not start at a drive starts at the folder of the list
  file. So `- Import: parts/shelf.3dm` in `C:\Projects\sample\shelf\shelf-assembly.md`
  names `C:\Projects\sample\shelf\parts\shelf.3dm`.
- The checker looks for every file before Rhino is started. A file that is
  not there is an error, with the line of its `Import` and the full path that
  was looked for:

  ```text
  The checker found 1 error in the list:
    error, line 9: Import: "C:\Projects\sample\shelf\parts\shelf.3dm" was not found.
  The list has errors, so Rhino is not started and nothing is built.
  ```

- A list that is imported is read and checked too. Its errors stop the run
  the same way, and the message names the file and the first of them.
- In the saved model each file is a block. A Rhino model stays linked to its
  file, so keep the files where they are, or move them together with the
  list.
- `--dry-run` shows what the checker found, missing files included, and
  starts nothing.

### Rebuilding a model: `--into`

`--run <list> --into <model.3dm>` builds a list as that model's own list,
the way pasting it into the model's **Embedded List** box would, and puts
the result in place of the model. The script a resolve run writes uses it
for each part.

```text
node tools/listModeling --run C:\Projects\sample\lists\bracket.md --into C:\Projects\sample\parts\bracket.3dm --close
```

1. The checker reads the list with its `Import` paths starting at the
   folder of the model, as they do when the list is pasted into it. An error
   stops the call before anything is copied. Exit code 3.
2. A model Rhino has open (a `.rhl` lock file beside it) stops the call.
   Exit code 2.
3. The model is copied into a dated folder beside it, such as
   `C:\Projects\sample\parts\.backup\2026-03-01-142530\bracket.3dm`. Nothing
   is asked: the copy is the safety, so a script can run it.
4. Rhino builds the list in a new model with the old model's units and
   tolerance, and keeps the list in it as its embedded list.
5. Only a list that built without an error is saved over the model. A build
   with errors leaves the model as it was, and its copy as well.

The model keeps its coordinates, so an assembly that links it shows the new
part where the old one was. A model that is not there yet is made new, with
no copy, in the list's units. `--close`, the time limit and the hand-over to
a plain Rhino work as for `--run`. With `--dry-run`, the call shows the
model, the folder the `Import` paths start at and where the copy would go.
`--into` goes only with `--run`.

### When the model is not saved

| What happened | What the command does |
| --- | --- |
| The list has errors | Shows them and stops before Rhino is started. Exit code 3. |
| A file the list imports is missing | The same: it is an error of the list. Exit code 3. |
| The plugin is not installed in Rhino | Says where the install steps are. Exit code 2. |
| The plugin in Rhino is older than the command | Names both versions. Build or install the plugin again and restart Rhino. Exit code 2. |
| The list ran in Rhino with errors | Shows the plugin's summary. The model is not saved, because it is not what the list describes. Exit code 1. |
| The model could not be saved | Says so, with the path. Exit code 1. |
| Rhino ended without reporting | Says so. Exit code 1. |
| The time is up | Says so, with the process id of the Rhino it started. Rhino is left open so that you can see what it waits for. With `--close`, that Rhino is stopped. Exit code 1. |

### What `--run` does not do

- It runs on Windows. It has not been tried on Rhino for Mac.
- It always builds in a new model from your default template, which keeps
  the template's units and tolerance (with `--into`, the old model's). It
  does not build into a model you have open, and it does not take a template
  by name. A list without a `units` line is read in the units of that
  template.
- It takes a list file and nothing from the other jobs: an image, `--config`,
  `--assemble`, `--list-file`, `--prompt`, `--ai-tool`, `--model`, `--effort`,
  `--process`, `--no-check` and `--repair-rounds` do not go with it.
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

The new `prompt.md` holds the keys of a list from a picture, and the ones the
command knows a value for are filled in:

```text
# Bracket

- ai-tool: claude
- model: opus5.5
- effort: extra
- timeout:
- assemble: false
- create-materials: false
- image:
- output:
- prompt:
```

- The title is the folder's name as words: `steel bracket` gives
  `Steel Bracket`, and `imageModel` gives `Image Model`.
- `ai-tool`, `model` and `effort` come from your saved settings. With nothing
  saved, the three lines are there with nothing after the colon.
- `timeout` is empty unless `--timeout` is given. Empty, one AI call may take
  900 seconds. Write a number of seconds, or `none` for no limit.
- `assemble: false` is always written. It says that the files of `image` are
  views of one part. For an assembly, change the line to `assemble: true` by
  hand, and add the lines `type` and `sketch` when you want them:
  [Assemble](assemble.md#the-config-folder-and-its-promptmd) explains the
  three.
- `create-materials: false` is always written too. Changed to `true`, it
  asks for a list that also declares render materials and sets them:
  [Materials](list-from-image.md#materials) explains it. `--create-materials`
  given with `--new` writes `true`.
- There is no `process` line. When the parts must fit each other or a
  screw, add `- process: fdm` or `- process: resin` by hand:
  [Parts that must fit](list-from-image.md#parts-that-must-fit) explains it.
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
- timeout:
- assemble: false
- create-materials: false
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
| `--timeout` | `timeout`, as a number of seconds or `none`. |
| `--create-materials` | `create-materials: true`. Without the option the line says `false`. |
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
| A `--timeout` that is not a number of seconds above 0, or `none` | The `timeout` line is left empty. |
| `--config`, `--run`, `--assembly-report`, `--resolve`, `--close`, `--no-check`, `--repair-rounds` or `--dry-run` | It has no place in a `prompt.md` and is left out. |
| `--assemble` | The line stays `assemble: false`. A new folder is never one of an assembly until you change the line. |
| `--process`, with any value | It is left out. Add the line `process` by hand when the parts must fit. |
| A value that would not read back the way it was given | The file is written, and the warning names the line to look at. |

An option the command does not know is a wrong call with `--new`, as
everywhere.

## An assembly report

> **Work in progress (WIP).** Resolving a report does not yet work well
> enough to rely on. Runs can take hours, some entries cannot be done, and
> some lists give parts that do not fit as asked. Check every list and every
> part. See [Resolve](resolve.md).

A report is a text file named `assembly-report.md` that lists changes to an
assembly, one entry for each change. `--assembly-report` writes one that is
ready to fill in:

```text
node tools/listModeling --assembly-report C:\Projects\sample\shelf
```

- The folder has to be there. Without a folder, the command uses the folder
  you are in.
- The report gets the lines `ai-tool`, `model` and `effort` from `-a`, `-m`
  and `-e` when you give them, and from your saved settings otherwise.
  `timeout` is `none` unless `--timeout` gives a number, and `process` is
  `fdm`.
- The line `assembly` names `assembly.3dm` when the folder holds one, or the
  only Rhino model in the folder. A note then lists the parts that model
  links, as an entry writes them.
- Lines that start with `()->` are notes for you, and a run does not read
  them. They say what each line means, and what the keys below hold. An
  example entry sits inside an HTML comment, so it is no entry until you
  write one.
- A report that is there is never written over. `--dry-run` prints the text
  and writes nothing.
- The command prints the path of the file. No AI tool is called and Rhino is
  not started.

These keys are not written as lines, only explained in the notes. Add the
ones you want:

| Key | What it holds |
| --- | --- |
| `output` | The folder a run writes its lists into, as a path from the folder of the report. Without it, the lists go into the folder the command is run in. |
| `goal` | What every change must keep true, such as `every printed part fits the parts it touches once printed`. Bullets nested under it go on with it. The AI gets it with each entry. |
| `printed parts` | The parts that are printed, each in a bullet nested under it as `parts/cover.3dm: tpu`. The materials are `pla`, `petg`, `abs`, `asa`, `tpu`, `nylon` and `resin`. A part that is not named is bought and keeps its true size, and `printed parts: none` says every part is bought. Without the line, the AI decides which parts are bought, and a part a list changes counts as printed in PLA. |
| `list` | Nested under a master, an affected part or an `add` line: the list that builds that part, as a path from the folder of the report. The part starts from it in place of the list its model carries. |
| `create-materials` | `true` has every list of a run declare render materials and set them on its layers and parts. A render material is how a part looks in Rhino, not what it is printed from. Without the line it is `false`. See [Render materials](resolve.md#render-materials). |

[The report](resolve.md#the-report) on the Resolve page says what an entry
holds.

## Resolving a report

> **Work in progress (WIP).** See the note under [An assembly report](#an-assembly-report).

`--resolve` carries out the entries of a report. For each entry an AI tool
writes the List Modeling lists of the parts the entry changes, a Rhino the
command starts checks them, and the lists that pass every check are written
into a folder. No part is changed:

```text
node tools/listModeling --resolve C:\Projects\sample\shelf --dry-run
node tools/listModeling --resolve C:\Projects\sample\shelf
```

- It takes the folder that holds `assembly-report.md`, the report file
  itself, or nothing, for the folder you are in.
- The first call above shows what would happen and starts nothing. The
  second one does the work.
- The AI answers with one whole list for each part the entry changes, and
  with a list of the assembly when parts move, are added or are swapped.
- Each part starts from a list: the one a `list` line of the report names,
  else the one its model carries in the Embedded List panel. Rhino builds
  that list out of sight first and tells the AI what it builds of the part,
  object by object. A part with neither gets its list written from the
  numbers Rhino measured and the views.
- Every list is checked before it is written (see
  [The checks](#the-checks)). Lists that fail a check go back to the AI with
  the numbers, 3 times by default; `--repair-rounds` changes that.
- No part is changed and nothing is backed up. The lists go into the
  report's `output` folder, or into the folder the command is run in when the
  report has no `output` line. See [Where the lists go](#where-the-lists-go).
- A finished entry gets a line `resolved` in the report, which names its
  lists, and the record of the run is in a folder `resolved` beside the
  report, or in the folder of `path` when the report has a `path` line.
- With `- do: 3d-printing`, the run also sizes the printed parts for
  printing: Rhino measures once which part surrounds which, and each printed
  part gets one step, from the outside in. `- status: reset` first moves what
  earlier runs wrote into `.archive`, and `- script: true` writes a script
  that rebuilds each part with `--run --into`. See
  [Getting printed parts ready](resolve.md#getting-printed-parts-ready).
- An entry that failed or could not be done is not tried again on its own.
  It waits until notes under it in the record say `retry: true`, or
  `user-resolved: true` when you made the change yourself.
- Rhino keeps its window empty while it works. At the end it closes, and a
  new Rhino opens the assembly as the new lists build it, when an assembly
  list was written, or the assembly as it is. `--close` opens no new Rhino.
- These options go with it: `-a`, `-m`, `-e`, `--timeout`, `--process`,
  `--repair-rounds`, `--close` and `--dry-run`.

### The checks

The checks run in this order, each only when the ones before it passed:

1. **Form.** The answer holds the tags of the guide, one list for each part
   it may change, in plain ASCII. Nothing outside the tags is read.
2. **ListCheck.** The checker reads every list with the plugin's parser.
3. **Build.** Rhino builds each list in a model of its own, out of sight. An
   error, or a list that builds nothing, fails.
4. **Comparison.** Each built part is compared, object by object, with the
   part it replaces. A part an earlier entry of the run wrote a list for is
   compared with what that list builds, and a new part with the master it is
   drawn from, when it has one. Every object that comes out different, is
   not built or is new must be named in what the AI said it changed, by its
   name or its layer. An object is the same within 2 x the tolerance for its
   extents, 1 percent for its volume and 0.1 mm for its surfaces.
5. **Placed together.** The changed parts are placed in the assembly, or by
   the assembly list, as their lists build them. An overlap that is new, or
   deeper than before, fails unless a grip or press fit declares it, and each
   fit the AI declares must measure within 0.05 mm of its amount.

When the comparison finds a difference, pictures of the built part beside
the part go back with the numbers. An answer that gives up gets one more
round, which asks for another way. Lists are written only when every check
passes.

### Where the lists go

- The lists go into the report's `output` folder. Without one, they go into
  the folder of `path` when the report has a `path` line, else into the
  folder the command is run in. Every relative path of a report with a
  `path` line starts there.
- A list is named after its part: `parts/housing.3dm` gives `housing.md`,
  and the assembly's list is named after the assembly, such as
  `assembly.md`. A bullet under `output`, such as
  `  - parts/housing.3dm: housing-list.md`, names it instead.
- When that name is taken in the output folder, the list gets
  `housing-1.md`, then `housing-2.md` and so on. A file that is there is never
  written over.
- A part keeps its name for the whole run. A later entry that changes the
  same part starts from the list an earlier entry wrote, and writes the same
  file again.
- An object a starting list does not build can be kept as a frozen copy: a
  list imports `housing-kept/strain-relief.3dm`, which lands where the object
  is. The run writes that file beside the part, such as
  `parts/housing-kept/`, only when a list imports it.
- Every list starts its `Import` paths at the folder of the model it is for:
  a part's list at the part's folder, and the assembly list at the
  assembly's. That is where the Embedded List panel starts them when the
  list is pasted into that model, and the run checks each list that way.
- The marker in the report names the record and the lists:
  `- resolved: 2026-12-20 14:05, resolved/2026-12-20-133012/resolution.md, lists: housing.md, mount.md`,
  with ` (hand steps left)` at the end when steps are left for a person.
- The record keeps a copy of each list as `entry-1.housing.md`, and the
  models it built to check them in `built/entry-1/`.

To use a list, open the part in Rhino, select everything and delete it,
then paste the list into the Embedded List panel and run it, or use Import
File to Embedded List. `--run <list>` builds it into a new model instead,
but it starts `Import` paths at the folder of the list, so it does not find
a frozen copy. `--run <list> --into <part>` starts them at the part's folder
and replaces the part after a copy into `.backup` (see
[Rebuilding a model](#rebuilding-a-model---into)); the script a report with
`script: true` gets is a line of it for each part. An
assembly list places every part with `Import` lines, so build the changed
parts from their lists first. A new part has to be built from its list before
the assembly list can place it; the record names that as a step for a person.

### A dry run of a report

`--dry-run` starts nothing and writes nothing. It shows these lines, in this
order, with the entries after `Printed`, and ends with the prompt of the
first entry left to do:

| Line | What it says |
| --- | --- |
| `Report` | The report file. |
| `Folder` | The folder of the report, and that a run changes no part: it writes lists, its record and the `resolved` lines of the report. |
| `Assembly` | The model of the assembly, or that it is not named or not found. |
| `Output` | The folder the lists go into, from the report's `output` line or the folder the command is run in, and the rule for their names. |
| `Goal`, `Printed` | The goal of the report, and the printed parts with their materials. |
| `lists:`, under each entry | The name each list of the entry would get, with its part. An entry whose affected parts are `unknown` adds a list for any other part the change reaches; a new part named in words gets a list named after the `.3dm` file the AI gives it. |
| `AI tool`, `Model`, `Effort`, `Timeout`, `Repair`, `Process`, `Fit text`, `Materials` | What the run would use, and where each value comes from. `Materials` says `yes, prompts/materials.md is sent with every entry`, or `no`. |
| `Checker` | The checker that reads every list, or that it is not built, with the command that builds it. A real run then stops before anything is started. |
| `Checks` | Each list is built in Rhino, compared with the part it replaces, and placed among the other parts. A real run also builds the list each part starts from, which a dry run cannot. |
| `Rhino`, `Command` | The Rhino program, and the command that would start it. |
| `Close` | Whether Rhino is closed when the last entry is done, or a new Rhino opens the assembly as the new lists build it. |
| `Record` | The file the record would be written to. |
| `Asked` | The command line of the AI tool, which gets the prompt on standard input. |

An entry of a dry run looks like this:

```text
Entry 1 (line 15), section "Mount": to do
  master:   parts/mount.3dm
  issue:    the outside walls are longer
  affected: parts/housing.3dm, found in the folder of the report as parts/housing.3dm
  lists:    mount.md (for parts/mount.3dm)
            housing.md (for parts/housing.3dm)
            A list is written only when it passes every check; the assembly list only when parts move, are added or swapped.
```

[Resolve](resolve.md) explains all of it: what is sent, how a report is
written, what is checked, how to use the lists, what to do when an entry
fails, and how to try it again.

## Options

| Option | What it does |
| --- | --- |
| `-i`, `--image <path>` | A picture, drawing or model file. May be repeated. Also a pattern such as `img/*.png`, or a folder, which stands for every file in it. See [What can be given as an image](list-from-image.md#what-can-be-given-as-an-image). |
| `-l`, `--list-file <path>` | Write the list to this file. `-o` and `--output` mean the same. `stdout` means print it. |
| `-p`, `--prompt <text>` | What the picture shows, sizes, anything that helps. |
| `-c`, `--config <folder>` | Read everything from the folder's `prompt.md`. |
| `--assemble [folder]` | The files of `image` are the parts of an assembly. Names the config folder as `--config` does, or stands alone beside `--config`. |
| `-a`, `--ai-tool <name>` | `claude`, `copilot`, `codex` or `gemini`. |
| `-m`, `--model <name>` | The model. |
| `-e`, `--effort <level>` | `low`, `medium`, `high`, `extra` or `max`. |
| `-n`, `--new <folder-name>` | Make a config folder: an empty `img` folder and a prefilled `prompt.md`. |
| `-r`, `--run <list-file>` | Build the list in Rhino and save the model beside the list. |
| `--into <model.3dm>` | With `--run`: build the list as that model's own list, with its `Import` paths starting at the model's folder, and replace the model after a copy into a dated `.backup` folder beside it. |
| `--assembly-report [folder]` | Write a prefilled `assembly-report.md` into the folder, or into the current folder when none is named. A report that is there is never written over. |
| `--resolve [folder]` | Carry out the entries of the folder's `assembly-report.md`: the AI tool writes the lists of the parts each entry changes, a Rhino the command starts checks them, and the lists that pass are written into the report's output folder. No part is changed. Also takes the report file itself, or stands alone for the current folder. |
| `--close` | With `--run`: close Rhino when the model is saved. With `--resolve`: close Rhino when the last entry is done. |
| `--timeout <seconds>` | How long one AI call may take. The default is 900, and `none` sets no limit. A `prompt.md` can set it with `timeout`. With `--run`: how long Rhino may take. The default is 300. With `--resolve`: how long each AI call and each wait on Rhino may take. The default is `none`, and a report can set it with `timeout`. |
| `--process <how>` | How the parts are made: `fdm`, `resin` or `none`. With `fdm` or `resin` the AI also gets a text on fits and fasteners. A `prompt.md` or a report can set it with `process`. A resolve run always sends that text. |
| `--create-materials` | The list also makes render materials and sets them on its layers and parts. A `prompt.md` or a report can set it with `create-materials: true`. The option turns it on for one run and is never saved. With `--resolve`: every list the run writes does, and the AI is told the render materials each part has now. A dry run shows `Materials: yes` or `Materials: no`. |
| `--no-check` | Do not check the list with the parser. Not with `--resolve`, which checks every list. |
| `--repair-rounds <n>` | How often a list with errors goes back to the AI. The default is 1. With `--resolve`: how often lists that failed their checks go back. The default is 3. |
| `--dry-run` | Print what would be sent and the command that would run. Call nothing. With `--resolve`, Rhino is not started either. |
| `-h`, `--help` | The help and the saved settings. |
| `-v`, `--version` | The version. |

## Exit codes

An exit code is the number a command hands back when it ends. A script can
read it.

| Code | Meaning |
| --- | --- |
| `0` | A list was produced. With `--new`: the folder was made. With `--run`: the model was saved. With `--assembly-report`: the report was written. With `--resolve`: every entry left to do was done, also when steps are left for a person, or no entry was left to do, or every entry not done waits for notes or was done by hand. |
| `1` | The run failed: the AI tool failed, took too long, or answered with something that is not a list. With `--run`: Rhino did not build or save the model, or you cancelled the call. With `--resolve`: an entry was not done or could not be done, Rhino or the AI tool failed, the List Modeling plugin is not installed in that Rhino, the AI tool is not signed in, or you stopped the run with Ctrl+C. |
| `2` | The call was wrong: an unknown option, a file that is missing or of a kind that is not supported, an AI tool that is not installed, a config folder without a `prompt.md`. With `--new`: no folder name, or a folder that exists. With `--run`: no checker, no Rhino, no plugin, or a model that exists with nobody at the terminal. In an assembly run: no 3D model among the parts, two parts with one file name, a list named as a sketch, an `assemble` or `type` line with a word it cannot take, or a part that is a list while the checker is not built. With `--assembly-report`: a folder that is not there, or a report that is there already. With `--resolve`: no report, no Rhino, no checker, or a report with a problem: no `assembly`, a part that is not found or not a Rhino model, a list a `list` line names that is not found, an `output` line that names a file, a printed part without a material it knows, or a master that is not in the assembly and that its entry does not add; a `status`, `do` or `script` word it does not know, a `script-name` with another ending, `do: 3d-printing` with `process: none`, a part to size that the assembly does not place, or a `path` that is not there, is a file, or is written for another system. With `--run --into`: a model Rhino has open, or a name that is not a `.3dm`. |
| `3` | The list was written, but the check still finds errors in it. With `--run`: the list has errors, or a file it imports is missing, so it was not built. In an assembly run: a part that is a list has errors or holds no part, so the AI was not asked. |

One AI call may take 900 seconds (15 minutes). After that it is stopped and
the run fails. `--timeout <seconds>`, or the line `timeout` of a `prompt.md`,
changes the limit, and `none` takes it away. With `--run` the limit is for
Rhino, and it is 300 seconds. A resolve run has no limit unless you give
one.

While an AI tool works, the command says so after 1, 2 and 5 minutes, and
then every 5 minutes, with a line such as
`claude is still working (5 minutes so far, about 31,000 tokens of thinking, 2 files read; it is stopped after 15 minutes). Ctrl+C stops the run.`
With Claude Code, a request it makes again is said at once, such as
`claude: its service sent nothing for 5 minutes. It asks again in 2 seconds (retry 1 of 10).`,
and a call that writes nothing at all for 10 minutes is stopped and made
once more. A second such stall fails the run.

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

The five jobs share one entry point, `src/run.mjs`. It reads the arguments,
then hands over in this order: `--help`, `--version`, `--new`
(`src/newFolder.mjs`), `--assembly-report` (`src/newReport.mjs`), `--run`
(`src/runList.mjs`), `--resolve` (`src/resolveReport.mjs`), and otherwise the
run that makes a list. Every side effect comes in through `overrides`, so each
job is tested without Rhino and without an AI tool.
[For developers](list-from-image.md#for-developers) on the List From Image
page has the tree of the tool and the run that makes a list.

A value an option cannot take (an empty image path, `-l` and `-o` that differ,
an empty `--config`, a bad `--timeout`, `--repair-rounds` or `--process`) is
collected while the arguments are read, in `flags.problems`. Every job but
`--new` stops at the first one through `checkValues`; `--new` turns each into
a warning.

`--process` is read by `readProcess` of `src/resolve.mjs`, which takes `fdm`,
`resin` or `none` in any case; `flags.process` is there only when the option
was given. `resolveRequest` puts the option over the `process` line of the
`prompt.md` and returns `process` (`none` by default) with `processSource`.
Whether the run sends `prompts/fit.md` is decided by `sendsFitText` of
`src/prompt.mjs`; [For developers](list-from-image.md#for-developers) on the
List From Image page has the prompt order.

`--create-materials` takes no value; `flags.createMaterials` is there only
when the option was given. `resolveRequest` puts it over the
`create-materials` line of the `prompt.md` and returns `createMaterials`
(`false` by default) with `createMaterialsSource`. A resolve run settles the
same option against the line of the report in `settle` of
`src/resolveReport.mjs`. `--new` writes it into the new `prompt.md`.
Given with no image and no config folder, or beside `--run` or
`--assembly-report`, it is a wrong call, as the other options of a run are.

`--assemble` is no job of its own: it is the run that makes a list, with
`src/assemble.mjs` deciding what each file is. The option names a folder or
stands alone, and `parseArgs` has no option whose value may be left out. So a
bare `--assemble` (the last word, or one before a word that starts with a
dash) is given an empty value before the line is parsed, in `withBareOptions`
of `src/cli.mjs`. `flags.assemble` is there only when the option was given.
`--assembly-report` and `--resolve` name a folder or stand alone in the same
way.

### The list checker

`tools/listCheck` compiles the plugin's `Core/Syntax` folder into a console
program, so the command reads a list with the parser Rhino uses:

```text
dotnet tools/listCheck/bin/Release/net8.0/ListCheck.dll [--json] [--base <folder>] <file | ->
dotnet tools/listCheck/bin/Release/net8.0/ListCheck.dll --file-name <text>
```

It prints one line for each diagnostic and one summary line, and exits with
0 without errors, 1 with errors and 2 when the list cannot be read or the
call was wrong.

The checker looks on the disk for the files a list imports. A file that is
missing is an error, and a list that is imported is read and checked too
(`Core/Syntax/ImportCheck.cs`). A relative path starts at the folder `--base`
names, and without `--base` at the folder of the list file. A list on standard
input without `--base` has no folder: its relative paths are not looked for,
and one info line says so.

A material file (`.rmtl`) that a list names under `materials` is looked for
the same way (`Core/Syntax/MaterialCheck.cs`), and a missing one is an error.
The checker only looks for the file. Whether Rhino can load it shows when the
list runs.

With `--json` the report is one object:

```text
{ "file": "shelf-assembly.md", "errors": 0, "warnings": 0, "infos": 0, "fileName": null, "diagnostics": [],
  "elements": 1, "parts": 2,
  "imports": [ { "line": 9, "header": "Shelf", "path": "parts/shelf.3dm", "kind": "model", "resolved": "<full path>", "found": true } ],
  "materials": [ { "line": 5, "name": "Oak", "file": "finishes/oak.rmtl", "resolved": "<full path>", "found": true } ],
  "materialUses": [ { "line": 10, "header": "Shelf", "name": "Oak", "on": "layer", "declared": true } ] }
```

| Member | Holds |
| --- | --- |
| `diagnostics` | One entry for each diagnostic: `level` (`error`, `warning` or `info`), `line` (0 when it belongs to no line) and `message`. |
| `fileName` | The model the list names with `FileName`, ending in `.3dm`, or `null`. |
| `elements`, `parts` | How many elements the list has, and how many parts they hold. Import parts and sequences are counted. |
| `imports` | One entry for each part that imports a file: the `line` of its `Import` line, its `header`, the `path` as written, the `kind` (`model`, `mesh`, `step`, `list`, or `null` for an ending that cannot be imported), the full path as `resolved` (or `null`), and `found` (`true`, `false`, or `null` when the file was not looked for). |
| `materials` | One entry for each material the list declares: the `line` of its line, its `name`, the `file` as written (or `null` for a material made from values), the full path as `resolved` (or `null`), and `found` (`true`, `false`, or `null` when there is no file or it was not looked for). |
| `materialUses` | One entry for each place a material is set, for each part it reaches: the `line` of the `LayerMaterial` or `set-material` line, the `header` of the part, the `name` of the material, `on` (`layer` or `objects`), and `declared` (whether the list declares that material). |

`--file-name` reads no list: it prints `{"fileName":"bracket.3dm"}` for a
name, or `{"problem":"..."}` with exit code 1 for one that cannot be a file
name.

Who calls it, in `src/check.mjs`:

| Caller | Call | Why |
| --- | --- | --- |
| `--run` | `checkList` with `baseFolder`, the folder of the list file | The files are looked for where Rhino will look for them. |
| A list from a picture | `checkList` with `baseFolder`, the folder the list is written to | A list that goes to a file has a folder. One that is printed has none, and its relative paths are not looked for. |
| An assembly run, for a part that is a list | `checkListFile` | The checker reads the file itself, so a list that imports itself is found. |
| An assembly run, for the answer | `checkList` without a folder | The answer names parts by file name. The command judges those names itself (`judgeImports`), then writes the path of each part in their place (`resolveImports`): relative to the folder of the list file, or the full path when the list is printed or the part is on another drive. |
| A resolve run, for each list of an answer | `checkList` with `baseFolder`, the output folder | The lists are written there, so their `Import` paths start there. An `Import` of a part that has no model yet, only a list of this run, is not counted as missing: the checks import the model built from that list in its place. |

When a run asks for materials, `judgeMaterials` of `src/check.mjs` adds to
what the checker says, from `materials` and `materialUses`: an error for a
list that declares no material (unless it holds nothing but `Import` parts),
an error for each material that is set and not declared, and a warning for
each material that is declared and never set. The run that makes a list, an
assembly run and a resolve run all use it.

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
{ "done": true, "pluginFound": true, "pluginVersion": "0.0.0-alpha.3.7.0", "ran": true, "summary": "...", "saved": true, "model": "<full path>", "problem": "" }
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

The list is given to the checker with `--base` and the folder of the list
file, so a file the list imports is looked for where the plugin will look for
it. `RunFile` starts the relative `Import` paths of a list at the folder of
its file as well.

### How `--resolve` talks to Rhino

```text
src/resolveReport.mjs    the flow: the report, the settings, each entry and its checks, the lists written, the summary, the dry run
src/assemblyReport.mjs   reads a report: its settings, its entries, its paths and the lists it names
src/newReport.mjs        --assembly-report: the text of a new report
src/resolvePrompt.mjs    the prompt of an entry, of a repair round, of a give-up round and of a try again
src/resolveAnswer.mjs    takes an answer apart (its tags and fits) and judges the build, the comparison and the placing
src/resolveLists.mjs     the output folder, the name of each list, the path of a frozen copy
src/resolveNotes.mjs     earlier records: the last try of an entry, the notes under it, what changed since
src/rhinoSession.mjs     starts Rhino once, sends requests, waits for replies
src/resolveRecord.mjs    the record of a run and the marker in the report
src/resolveSize.mjs      do: 3d-printing: the size order from the order reply, and the text and entry of each step
src/resolveArchive.mjs   status: reset: what moves into .archive, and the report's status line
src/resolveScript.mjs    script: true: the text of the .bat or .sh that rebuilds the parts
prompts/resolve.md       what the AI is told about writing the lists of an entry
prompts/size.md          what a size step adds: the 3d-printing skill, who carries a fit, leave-outs
rhino/resolve_report.py  runs inside Rhino: measures, builds lists out of sight, compares, places; changes no model
rhino/into_list.py       --run --into: builds a list as a model's own list, in the old model's units, and saves over it
```

With `do: 3d-printing`, `sizeLoop` of `src/resolveReport.mjs` sends one
`order` request, plans the steps with `planSizeSteps` of
`src/resolveSize.mjs`, and runs each step through `resolveEntry` as an entry
with the issue `size for printing`. A step's `place` requests name its
`pairs` and its `leaveOut`, so only the parts it touches are measured. The
session keeps what it opens and meshes for the whole run (`KEPT` in the
script), and every reply carries `timings`. The command adds up how long it
waited on each request (`run.rhinoMs`, `run.rhinoRequests`) for the time
lines of the terminal and the record.

Rhino is found and started as for `--run`, once for the whole run, with
`rhino/resolve_report.py`. That script's first line is `#! python3`, so it runs
under Python 3.9 and not under IronPython. It loads the List Modeling plugin
first and builds every list with the plugin's own runner
(`ListRunner.RunText`), so a list builds as it does in the panel. A Rhino
without the plugin ends the run before its first entry.

The command and the script share a new temporary folder,
`list-modeling-resolve-<random>`, whose path the command puts in
`_LIST_MODELING_RESOLVE_SESSION`. Every file in it is written beside its name
and renamed, so neither side reads half a file.

| File | Written by | Holds |
| --- | --- | --- |
| `session.json` | the command, before Rhino starts | `root` (the real path of the report's folder), `record` (the record folder), `stamp` (the date the run started, `MM-DD-YY`), `viewSize`, `pluginId` |
| `ready.json` | the script, once it runs | `python`, `rhino`, `pluginLoaded`, `pluginVersion`, `pluginProblem`, `processId` |
| `request-<n>.json` | the command, one at a time | `kind`: `survey`, `build`, `compare`, `place`, `order`, `views`, `freeze`, `kept`, `show`, `note` or `stop`, and its fields |
| `reply-<n>.json` | the script | `kind`, `ok`, `problem` (a traceback when the script itself failed), `seconds`, and the fields of its kind |

| Request | Fields | What the script does | Reply |
| --- | --- | --- | --- |
| `survey` | `assembly`, `parts`, `lists` (the text and folder of each list the report names, by part), `coverage`, `coverageFolder`, `views` (`folder`, `master`), and `materials` (`true`, only in a run that asks for materials) | Opens the assembly and each part with no window (`RhinoDoc.OpenHeadless`) and describes them. Each part gets the list it starts from: the one the request gives, else the one its model carries. With `coverage`, that list is built into a model of its own in `coverageFolder` and compared with the part, as `compare` does. For the views it opens the assembly and the master in the window, captures them shaded, and leaves an empty document behind. | `assembly` (`units`, `tolerance`, `placements` with `block`, `file`, `linked`, `layer`, `name`, `xform`, `box`, its own objects, and its `list`), `parts` (`units`, `tolerance`, `layers`, `objects` (at most 60), `count`, `solids`, `list` with its `source` (`report`, `embedded` or `none`) and `text`, and `coverage` with `build` and `compare`; with `materials` in the request also `materials`: its `list` (each render material's `name` and `type`, and for a Physically Based one its `values`), its `layers` (`path`, `material`) and its `objects` that have a material of their own (`layer`, `name`, `material`)), `views`, `viewProblem`, `times` |
| `build` | `items`, each with `name`, `text`, `baseFolder`, `out`, and `like` (a model whose units and tolerance it takes) or `units` | Builds each list in a new model with no window (`RhinoDoc.CreateHeadless`), gives that model the list, and writes it to `out`. | `built`, one for each item: `errors`, `warnings`, `messages`, `objects`, `otherObjects`, `units`, `tolerance`, `written`, `seconds` |
| `compare` | `pairs`, each with `part`, `built`, and `limits` when they differ from the default | Pairs the objects of the two models by layer and name, then by the nearest center, and measures each pair: how far apart their boxes, their volumes and their surfaces are. By default an object is the same within 2 x the part's tolerance for its extents, 1 percent for its volume and 0.1 mm for its surfaces. | `compared`, one for each pair: `units`, `limits`, `counts`, and `objects`, each `same`, `different` (with `extents`, `volumeChange` and `surface`), `not built` or `extra` |
| `place` | `assembly`, or `assemblyList` (`text`, `baseFolder`, `like`, `out`); `swap` (a part and the built model that takes its place), `add`, `measure`, `measureAll`, `pairs` (only these pairs of files are measured), `leaveOut` (a part and the names or layers of its objects to leave out), `fits` (`line`, `a`, `b`, `kind`, `amount`); `baseline` for the parts as they are before the change | Places the parts as the assembly or the built assembly list does, with the built models swapped in and new parts added where they were drawn. Measures each overlap between a part it measures and a part near it (or only the `pairs`), and the narrowest gap, or the deepest overlap, of each fit, without the objects left out. | `units`, `tolerance`, `margin`, `placed`, `overlaps` (`a`, `b`, `gap`, `at`, `overlap`), `fits` (with `gap`, `at`, `found`), `leftOut` (how many objects each word took out), `pairsMeasured`, `assemblyList` (what its build said), `times`, `timings` |
| `order` | `assembly`, `measure` (the parts to size), `margin`, `samples` | For a size loop, once: meshes every placed part, and for each pair whose boxes meet (grown by the margin, 1 mm by default) casts rays along the six axes from points over each part (`samples`, 400 by default) and counts the share that hits the other. A point where the parts touch casts from just inside its own part, leaving out the directions toward the contact. It also finds the pairs that touch or overlap, with a capped number of points. | `units`, `tolerance`, `margin`, `parts` (`label`, `file`, `measured`, `objects`, `box`), `surround` (`outer`, `inner`, `share`, `points`, `leftOut`), `pairs` (`a`, `b`, `gap`, `at`, `overlap`, `crossing`), `timings`, `seconds` |
| `views` | `items`, each with `part`, `built`, `folder`, `prefix`, `names` | Puts the part and the built model side by side in one model and captures it from the views named. | `views` |
| `freeze` | `part`, `object` (`name` and `layer`, or `id`), `out` | Writes one object of a part alone into a model of its own, where it is, in the part's units. | `out`, `box`, `units` |
| `kept` | `part`, `objects` (`name`, `layer`), `files` | Gives a number for each object of the part and for each frozen copy file (Rhino's `DataCRC` of the geometry), so a copy that is still the same object is used again and one that differs keeps its name. | `objects`, `files` |
| `show` | `model`, `notes` | Opens a model in the window and writes the notes in Rhino's command line. | `shown` |
| `note` | `text` | Writes the line in Rhino's command line, for a person who looks at the window. | the common fields |
| `stop` | `close`, `open` | Ends the script, then closes Rhino, or opens the model `open` names in the window. | the common fields |

The script looks for a request every 0.2 seconds and calls `RhinoApp.Wait()`
between looks, so Rhino stays usable. It handles every request inside `try`:
an error of its own is a reply with a traceback, never a window. It ends when
a `stop` request comes or when the folder is gone. It times nothing: the
command waits for each reply as long as the time limit allows, which is
without end by default. A Rhino that has not said it is ready after 300
seconds is given up on when the run has no limit.

The script never writes a part or the assembly: it opens them to read, and
writes only the models it builds, the frozen copies and the pictures, where a
request says. The models built to check the lists are kept in the record:
`built/entry-<n>/coverage/` for the starting lists, and
`built/entry-<n>/try-<k>/` for the lists of each try.

For each entry, `resolveEntry` of `src/resolveReport.mjs` asks for a
`survey`, builds the prompt and calls the AI tool. An entry whose affected
parts are `unknown` gets a first `survey` of the assembly alone, which says
what it links now. `planEntry` decides which parts the entry may write a list
for: the master, the affected parts it names, every part the assembly links
when they are `unknown`, a new part an `add` line names by its path, a new
`.3dm` path inside the folder of the report for a part added in words, and
the assembly when the entry may change it. `readResolveAnswer` of
`src/resolveAnswer.mjs` takes the answer apart by those rules.

`checkAnswer` then runs the checks in order, each only when the ones before
passed: it writes the frozen copies the lists import (`freeze`), reads each
list with the checker, builds the lists (`build`), compares each built part
with its part (`compare`), and places them twice (`place`): once with the
parts as they are before the change, which is kept until an entry writes its
lists, and once with the built ones. Each part a list of this run builds is
imported by the checks as the model built from that list: an `Import` line
that names it is pointed at that model before the build. `judgeBuild`,
`judgeCompare` and `judgePlace` turn the replies into the problems that go
back to the AI. An overlap that was there before counts only when it is
deeper by more than the tolerance and half the measuring margin. When every
check passes, `writeLists` writes each list under the name `listFileName` of
`src/resolveLists.mjs` gives it, and a copy into the record.

### Environment variables

| Variable | Purpose |
| --- | --- |
| `_LIST_MODELING_RHINO` | The program to start in place of the installed Rhino, as a path. A value that ends in `.mjs`, `.cjs` or `.js` is started with Node, which is how the tests put a stand-in there. On a system other than Windows, `--run` and `--resolve` go on only when this is set. |
| `_LIST_MODELING_RUN_REQUEST` | Set by the command for the Rhino it starts: the path of the request file. |
| `_LIST_MODELING_RESOLVE_SESSION` | Set by the command for the Rhino of a resolve run: the folder the two sides share. |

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
`test/expandImages.test.mjs` covers patterns and folders as images,
`test/assemble.test.mjs` covers an assembly run, from the switch to the paths
in the list, and `test/materials.test.mjs` covers `create-materials` in the
run that makes a list and in an assembly run.

`--resolve` has a stand-in of its own, `test/fakes/fake-rhino-resolve.mjs`,
which reads the session, says it is ready and answers each request.
`_LIST_MODELING_FAKE_RHINO` gives it words with commas between them, and a
request takes the first word left that is meant for its kind: `survey` or
`survey-not-built`; `built`, `build-error` or `build-empty`; `same`,
`different` or `missing` for a comparison; `placed`, `overlap` or `fit-off`
for the parts placed together; and for any kind `driver-error`, `no-reply`,
`end` or `bad-reply`. As a first word, `not-ready` or `end-at-start`. A
request with no word left gets the answer that passes.
`_LIST_MODELING_FAKE_RHINO_MATERIALS` names a JSON file with the render
materials every part tells in a survey that asks for them; without it a part
tells none.
`test/resolveRun.test.mjs` runs whole resolve runs against it and the
stand-in AI, and `test/resolveRetry.test.mjs` runs whole runs over the
record of an earlier run and the notes a person wrote in it.
`test/assemblyReport.test.mjs` covers the report, its settings, its paths
and the lists it names, `test/newReport.test.mjs` covers
`--assembly-report`, `test/resolveAnswer.test.mjs` the answer, the judging
of its checks and the names of the lists, `test/resolvePrompt.test.mjs` the
prompts, `test/rhinoSession.test.mjs` the files the two sides share,
`test/resolveRecord.test.mjs` the record and the marker, and
`test/resolveNotes.test.mjs` how earlier records and their notes are read.

The `run` suite of `tests/run-tests.ps1` calls `--run` for real, in a Rhino it
starts and closes. The `resolve` suite, on request, builds stand-in parts of
an assembly from lists and calls `--resolve` on them for real, with a
stand-in AI that gives whole answers kept in the repository, and checks that
no model changes. Both are described in
[tests/README.md](https://github.com/jhauga/rhino3d-list-modeling/blob/main/tests/README.md).
