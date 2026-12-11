<!-- explain-like-i-am-5 -->
# List From Image

List From Image turns a picture of a part into a List Modeling list. You give
it a sketch, a drawing, a screenshot or a model file. It asks an AI tool you
already have, and gives you back the list: the Markdown text the plugin turns
into geometry in Rhino.

The list is a starting point that you can run, read and correct. That is
usually quicker than writing a list from an empty page.

It is a command line tool (a program you start by typing in a terminal such
as PowerShell). It is part of this repository, in the folder
`tools/listFromImage`.

## What it does

1. You name one or more files that show one part or one assembly.
2. The tool hands them to an AI command line tool, together with the syntax
   reference of the list, three example lists, and your description when you
   wrote one.
3. The AI answers with a list.
4. The tool checks the list with the plugin's own parser.
5. The tool prints the list, or writes it to a file.
6. You run the list in Rhino with the plugin, like any other list.

Example: you have a pencil sketch of a bracket and you know it is 3 mm thick.
One command later you have a list that builds a bracket of that thickness,
with its holes, on its own layer.

## What is sent, and to whom

Read this before the first run, because your files leave your computer.

- The files you name go to the AI service behind the AI tool you chose, under
  your own account with that service. They go nowhere else.
- With them go the syntax reference, three example lists from this
  repository, and your description.
- For a Rhino model, a mesh, a STEP file or a G-code file, the file itself
  stays on your computer. What is sent is a written summary of it and, for a
  model or a mesh, four pictures drawn from it.
- The name of each file is sent (`bracket-top.png`), because a name often
  says which view a picture is. The folder it sits in is not.
- The tool never gives the AI tool permission to write files or to run
  commands.
- It copies your files to a new temporary folder under plain names and
  starts the AI tool there, so the AI tool works in a folder that holds
  nothing but those copies. The folder is removed when the run ends.
- What the AI answers is treated as text. Nothing in it is ever run.

## What it costs

Every call uses your own plan or credit with the AI service. The tool adds
nothing to that and has no account of its own.

- Each call sends about 70,000 characters of reference text, plus your files.
- A small, quick model answers in seconds. A large model at a high effort can
  take five to ten minutes for a part with several features.
- When the check finds an error, the list goes back to the AI once. That is a
  second call.
- `--dry-run` shows what would be sent and calls nothing, so it costs nothing.

## Before you start

You need:

- **Node.js 20 or later** (the program that runs the tool). Reading a Rhino
  model needs Node.js 22 or later.
- **One AI command line tool, installed and signed in**: `claude`, `copilot`,
  `codex` or `gemini`.
- **This repository on your computer.** The tool reads `docs/syntax.md` and
  the lists in `examples/` from it on every run.

Worth having, but the tool works without them:

- **The .NET SDK, version 8 or later**, to check each list. It is the same
  SDK that builds the plugin.
- **ImageMagick**, so the AI also gets a picture of an SVG drawing.
- **`pdftoppm`** (part of Poppler) or ImageMagick with Ghostscript, to turn
  the pages of a PDF into pictures for an AI tool that cannot read a PDF.

## Getting started

Do this once.

1. Open a terminal in the folder of this repository.
2. Type this command:

   ```text
   node tools/listFromImage --version
   ```

   You should see a version number. If the terminal says that `node` is not
   recognized, install Node.js first.
3. Save which AI tool, which model and which effort to use:

   ```text
   node tools/listFromImage -a claude -m opus5.5 -e extra
   ```

   You should see the saved settings and the file they are kept in:

   ```text
   Saved settings (C:\Users\<user>\AppData\Roaming\list-from-image\settings.json):
     AI tool: claude
     model:   opus5.5
     effort:  extra
   ```

4. To have every list checked, build the checker:

   ```text
   dotnet build tools/listCheck/ListCheck.csproj -c Release
   ```

5. To read Rhino models (`.3dm`), go to the folder `tools/listFromImage`.
6. There, type `npm install`. It fetches the one package that reads a model.

What the three settings mean:

| Setting | Flag | Values |
| --- | --- | --- |
| AI tool | `-a`, `--ai-tool` | `claude`, `copilot`, `codex` or `gemini` |
| Model | `-m`, `--model` | A short name such as `opus5.5` or `sonnet`, or the full name your AI tool uses. Left out, the AI tool uses its own default. |
| Effort | `-e`, `--effort` | `low`, `medium`, `high`, `extra` or `max`: how long the model thinks before it answers. Higher reads a sketch better, takes longer and costs more. Left out, the AI tool uses its own default. |

- Given **without** an image, the three flags are saved for later runs.
  Giving one of them changes only that one.
- Given **with** an image, they apply to that run and nothing is saved.
- To remove a saved setting, give it an empty value in the long form:
  `--model=`, `--effort=` or `--ai-tool=`.
- When no AI tool is chosen anywhere, the first one found on your computer is
  used, in the order `claude`, `codex`, `copilot`, `gemini`, and the tool
  says which.
- The tool keeps no list of models. When the AI tool turns a name down, its
  own message is shown, with the name that was sent.
- `node tools/listFromImage --help` shows every option and the saved
  settings.

### Three ways to call it

| From | Type |
| --- | --- |
| The folder of this repository | `node tools/listFromImage` |
| Any folder | `node` and the full path, such as `node C:\Projects\list-modeling\tools\listFromImage` |
| Any folder, after `npm link` | `listFromImage` |

For the third way, go to `tools/listFromImage` and type `npm link` once. It
puts the command `listFromImage` on your computer;
`npm uninstall -g list-from-image` takes it away again. The examples below
use the first way.

## The simplest call

```text
node tools/listFromImage C:\Projects\sample\sketches\bracket.png
```

While it works, the tool says what it is doing:

```text
Asking claude for the list (model claude-opus-5-5, effort xhigh). This can take several minutes.
claude answered after 212 seconds (claude-opus-5-5, 2 turns, $0.5120).
The checker found nothing wrong with the list.
```

The seconds and the cost are whatever your AI tool reports for that call.
Then the list is printed:

```markdown
<!-- A flat bracket with two round holes.
     Nothing gave a size, so every number is estimated from the
     proportions of the sketch: 80 long, 30 wide, 3 thick, holes 6
     across and 25 from the middle. Units: millimeters. -->

# Document

- units: mm
- tolerance: 0.01
- layers:
  - Bracket: Steel Blue

# Element: BooleanDifference

## Bracket Body

- LayerName: Bracket
- orientation: top
- width: 80
- height: 30
- depth: 3
- position: 0, 0

## Holes

- orientation: top
- shape: circle
- radius: 3
- depth: through
- positions: (-25, 0), (25, 0)
- actions: subtract
```

Every list begins with a comment that says what was modeled and which sizes
the AI had to estimate. Read it first: it tells you what to check.

Only the list is printed as output. The progress lines are kept apart from
it, so the list can be sent to a file or to another program as it is.

## Writing to a file

```text
node tools/listFromImage -i C:\Projects\sample\sketches\bracket.png -l C:\Projects\sample\lists\bracket.md
```

- `-l` (or `--list-file`, `-o`, `--output`) names the file.
- Folders in the path that do not exist are made.
- A file that is already there is replaced.
- The tool ends with `The list was written to` and the path.

To build it in Rhino:

1. Type `ListModeling` in Rhino.
2. Pick **Import**.
3. Pick the file.

The **Load List** button of the List Modeling panel does the same. See
[usage.md](usage.md).

## Adding a description

A picture rarely says how big something is. Say it in words with `-p`:

```text
node tools/listFromImage C:\Projects\sample\sketches\bracket.png -p "A steel bracket, 3 mm thick, with two 6 mm holes. 80 mm long and 30 mm wide."
```

- Where your description and the picture disagree, the description wins.
- Give at least one overall size and the units. Without a size the AI
  estimates every number from the proportions of the picture, and it usually
  picks millimeters.
- Say what the picture cannot show: a wall thickness, the depth of a pocket,
  whether a hole goes all the way through, how much play two parts need.
- A long description, or one with quotation marks in it, is easier to keep
  in a config folder (below) than on the command line.

## Several pictures of one part

Name every view. They are read as views of **one** part and give **one**
list.

```text
node tools/listFromImage -i C:\Projects\sample\sketches\bracket-top.png -i C:\Projects\sample\sketches\bracket-side.png -l C:\Projects\sample\lists\bracket.md
```

A path written without `-i` is an image too. Different kinds can be mixed: a
screenshot together with the model it was taken from gives the AI the look
and the exact numbers.

## The config folder and its `prompt.md`

When you make lists for the same part more than once, keep everything in a
folder. Put a file named `prompt.md` in it:

```text
# Bracket

- ai-tool: claude
- model: opus5.5
- effort: extra
- image:
  - "drawings/bracket-top.png"
  - "drawings/bracket-side.png"
- output: "lists/bracket.md"
- prompt: "A steel bracket, 3 mm thick, with two 6 mm holes."
```

Then one short command does the whole run:

```text
node tools/listFromImage --config C:\Projects\sample\bracket
```

How the file is read:

- Every setting is a bullet of the form `key: value`. The keys are
  `ai-tool`, `model`, `effort`, `image`, `output` and `prompt`. Each one can
  be left out.
- `image` takes one path on its line, or one path on each bullet under it.
- `prompt` can go on over the indented lines under it.
- `output` names the list file. Left out, or written as `stdout`, the list
  is printed.
- A path that does not start at a drive is taken **from the config folder**,
  not from the folder you are in. So the folder can be moved or shared with
  its drawings inside. A full path is used as it is, and `~` stands for your
  home folder.
- Quotes around a value are optional and are taken off.
- Headers and blank lines are skipped. So is a line that starts with `()->`
  or `<!--`, which you can use for notes to yourself.
- A key the tool does not know is skipped, with a note that names its line.
- One `prompt.md` is one run and one list.

A flag on the command line wins over the same setting in `prompt.md`, for
that run. This is the whole order, value by value: the command line first,
then `prompt.md`, then the saved settings, then the AI tool's own default.

## What can be given as an image

| Kind | Files | What the AI gets |
| --- | --- | --- |
| Picture | `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp` | The picture itself. |
| Vector drawing | `.svg` | The drawing's source as text, which holds its real coordinates. Also a picture of it, when ImageMagick is installed. |
| Document | `.pdf` | The file itself for `claude` and `copilot`. For the other AI tools, one picture for each page, made with `pdftoppm` or ImageMagick. |
| Rhino model | `.3dm` | A written inventory: the units, the tolerance, the layers and, for each object, its size, its place, its faces, its holes and rounded edges, and its volume. Also four pictures drawn from the model: top, front, right and a perspective. |
| Mesh | `.stl`, `.obj` | The same inventory and the same four pictures. These files do not say their units, so say them in your description. |
| CAD and print files | `.step`, `.stp`, `.gcode` | A written summary of sizes: the box around the part and the radii of its round faces for STEP, the box around the printed moves and the layers for G-code. |

Good to know:

- A Rhino model needs Node.js 22 or later and the `npm install` of "Getting
  started". Only objects on visible layers are listed. In a model with more
  than 60 objects, the 60 largest are listed and a line says how many were
  left out.
- The STEP and G-code summaries have been tried on small samples only, not on
  files from every program. Look at the sizes in the list before you trust
  them.
- A PDF for `codex` or `gemini` needs `pdftoppm` or ImageMagick. When
  neither is installed, the run stops and asks you to export the page as a
  PNG picture.
- A `.webp` picture is accepted, but none has been tried with an AI tool yet.
- The kind of a file is told by its ending and confirmed by how the file
  begins. A file whose content does not match its ending stops the run, with
  a message that says what the file really is.

The limits:

| Limit | Value |
| --- | --- |
| Files in one run | 20 |
| Size of a picture or a PDF | 20 MB |
| Text of an SVG drawing | 256 KB |
| Pages of a PDF | 20 |
| Size of a model, a mesh, a STEP file or a G-code file | 100 MB |

Past a limit the run stops and says which one. Nothing is ever cut short
without telling you.

## What each AI tool has been tried with

| AI tool | Tried on a real install | What was tried |
| --- | --- | --- |
| `claude` | Yes | Pictures, PDF, SVG, Rhino models, meshes, a STEP summary, the model name and the effort. |
| `copilot` | Yes | A picture and a PDF, on its default model. The model and effort flags are sent the way its help describes them and have not been tried. |
| `codex` | No | Not verified on a live install. Written from its documentation. It gets pictures only, so the pages of a PDF are turned into pictures first. The effort `max` is sent as its highest level. |
| `gemini` | No | Not verified on a live install. Written from its documentation. It has no effort setting, so an effort is not sent and a note says so. |

If your AI tool changed its options since this was written and a call
fails, the tool shows the AI tool's own message. The developer section below
names a setting that adds options without waiting for a new release.

## The check and the repair

A list can look right and still hold a line the plugin cannot read. So the
tool reads every list with the plugin's own parser before it gives it to you.

- The check needs the .NET SDK and the checker built once, as in "Getting
  started". Without them the list is still written, with a note that says it
  was not checked and how to build the checker.
- When the parser finds nothing, you see
  `The checker found nothing wrong with the list.`
- Warnings and errors are shown with their line numbers.
- When there are errors, the list goes back to the AI once, with the errors
  beside it, and the AI is asked for a corrected list. The corrected list
  replaces the first one only when it has fewer errors.
- `--repair-rounds 0` turns the repair off, and a higher number allows more
  rounds. `--no-check` turns the check off.
- When errors are left after the last round, the list is still written, and
  the tool ends with exit code 3 so a script can tell.

What the check cannot see: whether the shape is right. The parser reads
words and numbers. Only Rhino can tell whether a cut worked, and only you can
tell whether the part looks like your sketch.

## Exit codes

An exit code is the number a command hands back when it ends. A script can
read it.

| Code | Meaning |
| --- | --- |
| `0` | A list was produced. |
| `1` | The run failed: the AI tool failed, took too long, or answered with something that is not a list. |
| `2` | The call was wrong: an unknown option, a file that is missing or of a kind that is not supported, an AI tool that is not installed, a config folder without a `prompt.md`. |
| `3` | The list was written, but the check still finds errors in it. |

One AI call may take 900 seconds (15 minutes). After that it is stopped and
the run fails. `--timeout <seconds>` changes the limit.

## When the list is wrong

The list is a first draft. These steps fix most of what goes wrong, cheapest
first:

1. **Read the comment at the top of the list.** It names every size the AI
   estimated. Put the real numbers in your description and run again.
2. **Give sizes and units.** One overall size already fixes the scale of
   everything else.
3. **Give several views.** A top view and a side view say more than one
   perspective sketch.
4. **Run the list in Rhino and read the plugin's warnings.** They name the
   part and the line. A cutter that reaches nothing, or a rounded edge that
   could not be made, shows up there.
5. **Look at the model.** Some mistakes give no warning. The common one is a
   hollow part that comes out solid. It happens when the list subtracts the
   inner solid before the opening that leads into it. Move the part that
   cuts the opening above the part that cuts the inside, and run the list
   again.
6. **Edit the list by hand.** It is plain text, and
   [syntax.md](syntax.md) explains every line.
7. **Ask again.** The AI gives a different answer each time. A higher effort
   or a larger model reads a hard sketch better.

Two more things help when a run fails outright:

- When the AI answers with something that is not a list, its answer is saved
  as `list-from-image-last-answer.txt` in your temporary folder, and the
  path is shown.
- `--dry-run` prints everything that would be sent and the command that
  would run, and calls nothing. It keeps its temporary folder so you can look
  at the pictures made from a model or a drawing, and says where the folder
  is. Delete the folder when you are done.

## What it does not do

- It does not build geometry. It writes a list; the plugin builds it.
- It is not a button or a command inside Rhino. It runs in a terminal.
- It does not talk to an AI service by itself. It needs one of the four AI
  command line tools.
- It makes one list for one part or assembly in each run.
- It does not read `.3mf`, `.3ds`, `.dxf`, `.dwg` or `.iges` files.
- It is not made for photos of real objects. A photo may work, but drawings,
  sketches, screenshots and models are what it was tried with.
- It cannot go past the list syntax. A freely sculpted surface comes back as
  the nearest simple shape, and the comment at the top says what was left
  out.

## Options

| Option | What it does |
| --- | --- |
| `-i`, `--image <path>` | A picture, drawing or model file. May be repeated. |
| `-l`, `--list-file <path>` | Write the list to this file. `-o` and `--output` mean the same. `stdout` means print it. |
| `-p`, `--prompt <text>` | What the picture shows, sizes, anything that helps. |
| `-c`, `--config <folder>` | Read everything from the folder's `prompt.md`. |
| `-a`, `--ai-tool <name>` | `claude`, `copilot`, `codex` or `gemini`. |
| `-m`, `--model <name>` | The model. |
| `-e`, `--effort <level>` | `low`, `medium`, `high`, `extra` or `max`. |
| `--timeout <seconds>` | How long one AI call may take. The default is 900. |
| `--no-check` | Do not check the list with the parser. |
| `--repair-rounds <n>` | How often a list with errors goes back to the AI. The default is 1. |
| `--dry-run` | Print what would be sent and the command that would run. Call nothing. |
| `-h`, `--help` | The help and the saved settings. |
| `-v`, `--version` | The version. |

## For developers

The tool is plain Node.js (ES modules) with no required dependency.
`rhino3dm` is an optional dependency, pinned to one exact version and loaded
only when a `.3dm` is given.

```text
tools/
  listFromImage/
    bin/listFromImage.mjs   entry point; sets the exit code
    src/
      cli.mjs               arguments, help text, version
      settings.mjs          the saved AI tool, model and effort
      configFolder.mjs      reads a config folder's prompt.md
      resolve.mjs           merges flags, prompt.md, saved settings and defaults
      inputs.mjs            file kinds, first bytes, limits, staging
      prepare/              svg, pdf, model3dm, mesh, digest, render
      prompt.mjs            builds the text sent to the AI tool
      answer.mjs            takes the list out of the answer
      check.mjs             the checker and the repair round
      spawn.mjs             finds and starts a program, timeout, process tree
      tools/                one adapter for each AI tool, and the name rules
      run.mjs               the whole flow; every side effect is passed in
    prompts/guide.md        what the AI is told about writing a list
    test/                   node --test files, a fake AI tool, the live runner
  listCheck/                console program that compiles Core/Syntax
```

One run: arguments, settings, config folder, resolve, classify the inputs,
stage them, build the prompt, start the AI tool with the prompt on standard
input, take the list out of the answer, check, repair, write.

The prompt is `prompts/guide.md`, then `docs/syntax.md` whole, then
`examples/bracket.md`, `examples/plate-with-feet.md` and
`examples/knob-and-spring.md`, then the inputs and the description. The
reference and the examples are read from the repository at run time, found
from the script's own location. The guide is where modeling advice for the
AI belongs; `test/prompt.test.mjs` fails when the guide puts a term in
backticks that `docs/syntax.md` does not hold.

The command lines, each started in the staging folder:

```text
claude  -p --tools Read --output-format json --no-session-persistence --safe-mode [--model <id>] [--effort <level>]
copilot -s --no-custom-instructions --disable-builtin-mcps --no-ask-user --deny-tool shell --deny-tool write --attachment <file> ... [--model <id>] [--reasoning-effort <level>]
codex   exec - --sandbox read-only --skip-git-repo-check [-m <id>] [-c model_reasoning_effort=<level>] -i <picture> ... -o <file>
gemini  [-m <id>]
```

A `.cmd` shim on Windows is started through `cmd.exe /d /s /c`. On a timeout
the process tree is stopped (`taskkill /pid <id> /t /f` on Windows).

Model names: for `claude`, a family with a version (`opus5.5`, `opus 5.5`,
`claude-opus-5.5`) becomes `claude-opus-5-5`, and a family alone (`sonnet`)
passes as it is. For `copilot` the same name becomes `claude-opus-5.5`. A
name such as `gpt5.1` gets its hyphen (`gpt-5.1`). Anything else is passed on
unchanged, so a full id always works. The effort `extra` is sent as `xhigh`.

Environment variables:

| Variable | Purpose |
| --- | --- |
| `_LIST_FROM_IMAGE_HOME` | The folder that holds `settings.json`, in place of `%APPDATA%\list-from-image` (or `~/.config/list-from-image`). The tests set it, so no test touches a person's settings. |
| `_LIST_FROM_IMAGE_TOOL_ARGS` | Extra arguments for the AI tool, split on spaces. The tool itself never passes an option that lets the AI tool write files or run commands; what is added here is the caller's own choice. |
| `_LIST_FROM_IMAGE_BIN_CLAUDE`, `_COPILOT`, `_CODEX`, `_GEMINI` | The program to start in place of the one on PATH. A value that ends in `.mjs`, `.cjs` or `.js` is started with Node. |

The checker on its own:

```text
dotnet tools/listCheck/bin/Release/net8.0/ListCheck.dll [--json] <file | ->
```

It prints one line for each diagnostic and one summary line, and exits with
0 without errors, 1 with errors and 2 when the list cannot be read.

Tests: `powershell -File tests\run-tests.ps1 -Suite tool` builds the checker
and runs `node --test` in `tools/listFromImage`. It starts no AI tool. The
`image` suite makes lists with a real AI tool and builds them in Rhino; it
runs only when it is named. Both are described in
[tests/README.md](https://github.com/jhauga/rhino3d-list-modeling/blob/main/tests/README.md).
