<!-- explain-like-i-am-5 -->
# List From Image

![A hand-drawn sketch of a housing and a slide, the start of the list made from it, and the model Rhino builds from that list part by part](assets/list-from-image.gif)

List From Image turns a picture of a part into a List Modeling list. You give
it a sketch, a drawing, a screenshot or a model file. It asks an AI tool you
already have, and gives you back the list: the Markdown text the plugin turns
into geometry in Rhino.

If you want the steps without the reasons, read the
[quickstart](list-from-image_quickstart.md). If you know the feature and want
one fact, read the [cheatsheet](list-from-image_cheatsheet.md).

The list is a starting point that you can run, read and correct. That is
usually quicker than writing a list from an empty page.

It is one job of `listModeling`, the command line tool of this repository (a
program you start by typing in a terminal such as PowerShell). The tool is in
the folder `tools/listModeling`. Its other jobs, such as building a list in
Rhino and making a config folder, are on the [Command Line](command-line.md)
page.

Here every file you name is a view of **one** part. When your files are
several parts that belong together, use [Assemble](assemble.md): the same
command, with each file read as a part of its own.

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
  repository, and your description. When the part must fit something, a
  short text on fits and fasteners goes too (see
  [Parts that must fit](#parts-that-must-fit)). When you ask for materials,
  a short text on them and a fourth example list go too (see
  [Materials](#materials)).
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

- Each call sends about 90,000 characters of reference text, plus your files.
  The text on fits and fasteners adds about 9,000, and the text on materials
  with its example list about 4,500.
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
   node tools/listModeling --version
   ```

   You should see a version number. If the terminal says that `node` is not
   recognized, install Node.js first.
3. Save which AI tool, which model and which effort to use:

   ```text
   node tools/listModeling -a claude -m opus5.5 -e extra
   ```

   You should see the saved settings and the file they are kept in:

   ```text
   Saved settings (C:\Users\<user>\AppData\Roaming\list-modeling\settings.json):
     AI tool: claude
     model:   opus5.5
     effort:  extra
   ```

4. To have every list checked, build the checker:

   ```text
   dotnet build tools/listCheck/ListCheck.csproj -c Release
   ```

5. To read Rhino models (`.3dm`), go to the folder `tools/listModeling`.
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
- `node tools/listModeling --help` shows every option and the saved
  settings.

### Three ways to call it

The command can be started in three ways, which
[Command Line](command-line.md#three-ways-to-call-it) lists; the examples
below use the first one, `node tools/listModeling`, typed in the folder of
this repository.

## The simplest call

```text
node tools/listModeling C:\Projects\sample\sketches\bracket.png
```

While it works, the tool says what it is doing:

```text
Asking claude for the list (model claude-opus-5-5, effort xhigh). This can take several minutes.
claude is still working (1 minute so far, about 6,400 tokens of thinking, 1 file read; it is stopped after 15 minutes). Ctrl+C stops the run.
claude is still working (2 minutes so far, about 14,900 tokens of thinking, 1 file read; it is stopped after 15 minutes). Ctrl+C stops the run.
claude answered after 212 seconds (claude-opus-5-5, 2 turns, $0.5120).
The checker found nothing wrong with the list.
```

A line says that the AI tool is still working after 1, 2 and 5 minutes, and
then every 5 minutes. With Claude Code the line also says how much it has
thought and how many files it has read, and a request that Claude Code makes
again because its service failed or sent nothing is said at once. The
seconds and the cost are whatever your AI tool reports for that call.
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
node tools/listModeling -i C:\Projects\sample\sketches\bracket.png -l C:\Projects\sample\lists\bracket.md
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
node tools/listModeling C:\Projects\sample\sketches\bracket.png -p "A steel bracket, 3 mm thick, with two 6 mm holes. 80 mm long and 30 mm wide."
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
node tools/listModeling -i C:\Projects\sample\sketches\bracket-top.png -i C:\Projects\sample\sketches\bracket-side.png -l C:\Projects\sample\lists\bracket.md
```

A path written without `-i` is an image too. Different kinds can be mixed: a
screenshot together with the model it was taken from gives the AI the look
and the exact numbers.

Files that show different parts are not views. Name them as the parts of an
assembly, with [Assemble](assemble.md).

When the views are in one folder, you do not have to name them one by one. A
pattern takes every file whose name fits it, and a folder takes every file in
it:

```text
node tools/listModeling -i "C:\Projects\sample\sketches\*.png" -l C:\Projects\sample\lists\bracket.md
node tools/listModeling -i C:\Projects\sample\sketches -l C:\Projects\sample\lists\bracket.md
```

[What can be given as an image](#what-can-be-given-as-an-image) has the rules
for both.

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
node tools/listModeling --config C:\Projects\sample\bracket
```

You do not have to make the folder by hand. This command makes it, with an
empty folder `img` for the pictures and a `prompt.md` that already holds your
saved AI tool, model and effort:

```text
node tools/listModeling --new C:\Projects\sample\bracket
```

1. Put the pictures in the new folder `img`.
2. Open `prompt.md` and change the line `- image:` to `- image: img/`. That
   takes every file in `img`.
3. Write what the pictures show after `- prompt:`.
4. Run the folder with `--config`, as above.

[A new config folder](command-line.md#a-new-config-folder) has everything
`--new` can fill in for you.

The `prompt.md` that `--new` writes also holds the line `- assemble: false`.
It says that the files of `image` are views of one part, which is what this
page is about. Leave it as it is. Changed to `assemble: true`, it makes the
folder one of an [assembly](assemble.md).

It also holds the line `- create-materials: false`. Changed to `true`, it
asks for a list that also gives the part its look: see
[Materials](#materials).

How the file is read:

- Every setting is a bullet of the form `key: value`. The keys are
  `ai-tool`, `model`, `effort`, `timeout`, `process`, `create-materials`,
  `image`, `output` and `prompt`. Each one can be left out.
- Three more keys belong to [Assemble](assemble.md): `assemble`, `type` and
  `sketch`. Without `assemble: true`, the lines `type` and `sketch` are
  skipped, with a note.
- `image` takes one path on its line, or one path on each bullet under it.
  A path can also be a pattern such as `img/*.png`, or a folder such as
  `img/`, which stands for every file in it.
- `prompt` can go on over the indented lines under it.
- `output` names the list file. Left out, or written as `stdout`, the list
  is printed.
- `timeout` is how long the AI call may take, in seconds, as `--timeout`
  sets it: `- timeout: 1800` gives it 30 minutes. `- timeout: none` sets no
  limit. Left out or empty, the limit is 900 seconds (15 minutes).
- `process` says how the part is made: `fdm`, `resin` or `none`. See
  [Parts that must fit](#parts-that-must-fit). `--new` does not write this
  line; add it by hand.
- `create-materials` says whether the list also gives the part its look:
  `true` or `false`. See [Materials](#materials).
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

## Parts that must fit

A part often has to fit something else: another printed part, or a screw, a
nut or an insert that you buy. Two printed parts of exactly the same size do
not go together, so the opening needs a small gap. That gap is the
clearance.

Say how the part is made, and the AI gets a short text on fits and fasteners
with its question. In `prompt.md`:

```text
- process: fdm
```

| `process` | Means |
| --- | --- |
| `fdm` | FDM printing: a printer that lays down melted plastic, layer by layer. |
| `resin` | Resin printing: a printer that hardens liquid resin with light. |
| `none` | Nothing is said about how the part is made. The same as leaving the line out. |

- `--process fdm` on the command line does the same for one run, and wins
  over the line. Nothing is saved.
- With `fdm` or `resin`, the text tells the AI how much clearance each kind
  of fit needs, and the sizes of the holes, nut pockets and insert holes for
  metric screws from M2 to M8. A line after your description says how the
  part is made.
- With `none`, or without the line, the AI gets neither.
- `--dry-run` shows `Process:` and `Fit text: yes` or `Fit text: no`.
- Any other value, such as `sla`, stops the run with exit code 2.

What you write in the description matters more than the line. Say:

1. The units, and one overall size.
2. Which parts fit together, and how: a press fit (pushed in with force), a
   snug fit (in by hand, with no play), a fit you can take apart by hand, or
   a sliding fit.
3. The clearance, when you know it, and which part gets it. Give it per side:
   the gap between one face of the part and the opening. The opening is wider
   than the part by twice that.
4. Every screw, nut or insert by its name and size, such as "M3 heat-set
   insert" or "M4 nut".

An example description:

```text
A lid that slides into a groove in a box, PETG on a 0.4 mm nozzle. The lid
keeps its size; the groove gets 0.3 mm on each side. Four M3 screws hold the
lid down, into heat-set inserts in the box.
```

Good to know:

- When your description names no fit, the text tells the AI to use one you
  can take apart by hand: 0.2 mm on each side for FDM.
- The sizes are starting points, and printers differ. The example list
  [examples/fit-coupon.md](https://github.com/jhauga/rhino3d-list-modeling/blob/main/examples/fit-coupon.md)
  is a test print: a plate with five holes, 0.10 to 0.30 mm larger on each
  side than a 10 mm peg. Print it, try the peg in each hole, and write the
  clearance of the hole you like into your descriptions.
- `--run` saves the model beside the list. Copy the coupon to a folder of
  your own before you build it, so the model is not saved into the
  repository.
- A list never changes the units of the model. Before you export a part for
  the printer, check that the model is in millimeters.

## Materials

A list can also say how the part looks in Rhino: steel that shines, red
plastic, clear glass. Such a look is a render material (a named color with a
few values, such as how shiny and how clear it is). Ask for it with one line
in `prompt.md`:

```text
- create-materials: true
```

A whole `prompt.md` with the line:

```text
# Lamp Base

- ai-tool: claude
- create-materials: true
- image:
  - img/lamp-base.png
- output: lamp-base.md
- prompt: A desk lamp base, 80 mm across. Brushed steel foot, red knob, clear lens.
```

- `--create-materials` on the command line does the same for one run, and
  wins over the line. Nothing is saved.
- `yes` and `no` mean `true` and `false`. Without the line it is `false`.
  Any other word stops the run with exit code 2.
- With `true`, the AI gets a short text on render materials and one more
  example list,
  [examples/lamp-base.md](https://github.com/jhauga/rhino3d-list-modeling/blob/main/examples/lamp-base.md).
  The list it writes declares each material in its `# Document` block and
  gives it to a layer or to a part. [Materials](syntax.md#materials) on the
  Syntax page explains those lines.
- With `false`, or without the line, the AI is told in one line to write no
  material.
- `--dry-run` shows `Materials: yes, prompts/materials.md is sent` or
  `Materials: no`.
- `--new` writes `- create-materials: false` into a new `prompt.md`, and
  `true` when you give `--create-materials` with it.

When you ask for materials, the check looks at them too:

| What the list does | The check says |
| --- | --- |
| Builds a part and declares no material | An error. |
| Sets a material it does not declare | An error, on that line. |
| Declares a material and never sets it | A warning. |

An error sends the list back to the AI, as any other error does (see
[The check and the repair](#the-check-and-the-repair)).

Good to know:

- Say the finish of each part in your description: "brushed steel foot, red
  knob". The description wins over the color a picture shows.
- A pencil sketch or a line drawing shows no color. The AI then chooses the
  color the thing usually has, and says so in the comment at the top of the
  list.
- A render material is not a print material. `process` says how the part is
  made. `create-materials` says how it looks.
- To see the materials in Rhino, set the viewport to **Rendered**.
- This setting has been tried with prepared answers only, not yet with a real
  AI tool. Read the materials of a first list before you rely on them.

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

- A model file given here is something to read sizes from. The list models
  the part again, as shapes of its own. To have a list bring the file itself
  into Rhino, at its place among other parts, see [Assemble](assemble.md).
- A list (`.md`) is not an image. It can be a part of an assembly, and the
  message for a `.md` file says so.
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

### One file, a pattern, or a folder

An image can be named in three ways. All three work after `-i`, as a path
without a flag, and on the `image` line of a `prompt.md`.

| You write | It stands for |
| --- | --- |
| A file: `img/top.png` | That file. |
| A pattern: `img/*`, `img/*.png`, `img/plate-?.jpg` | Every file of the folder whose name fits. |
| A folder: `img/`, `img`, or the full path of a folder | Every file in the folder. It is the same as `img/*`, and a note says so each time. |

The rules:

- `*` stands for any run of characters, also for none. `?` stands for exactly
  one character. Capital and small letters are the same, so `*.png` also
  takes `TOP.PNG`.
- The wildcards work in the file name only. A pattern such as `*/top.png`,
  with a wildcard in a folder name, is turned down, and so is `**`.
- **Every file a pattern or a folder gives must be of a supported kind.**
  Each one is checked like a file you named yourself. One file of another
  kind stops the run, with a message that names the file and shows how to
  narrow the pattern, for example to `img/*.png`. No file is skipped quietly
  to make a call work.
- A pattern or a folder gives files only. A folder inside it is not opened.
- Names that start with a dot, and the files `Thumbs.db` and `desktop.ini`,
  are left out. They are files a system keeps in a folder for itself.
- The files come in the order of their names, without regard to capital and
  small letters, so the same call gives the same order every time.
- A pattern that fits no file stops the run, and so does a folder with no
  file in it.
- A file that is reached twice, by its own path and by a pattern or by two
  patterns, is used once, and a note says so.
- A path that does not start at a drive starts where every such path starts:
  the folder you are in on the command line, the config folder in a
  `prompt.md`.
- The limit of 20 files counts what the patterns and folders give. The
  message says how many each one gave.
- `--dry-run` lists the files a run would use, so you can try a pattern
  without sending anything.

About the terminal you type in: PowerShell and the Windows command prompt
hand a pattern to the command as you typed it, and the command finds the
files. Bash and zsh replace a pattern that is not in quotes with the file
names before the command starts. The files are the same either way, in the
terminal's own order. In quotes, as in `-i "img/*.png"`, the command does the
matching there as well.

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

The number the command hands back when it ends, for each way a call can end,
is in the table of [Exit codes](command-line.md#exit-codes) on the Command
Line page.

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
  as `list-modeling-last-answer.txt` in your temporary folder, and the
  path is shown.
- `--dry-run` prints everything that would be sent and the command that
  would run, and calls nothing. It keeps its temporary folder so you can look
  at the pictures made from a model or a drawing, and says where the folder
  is. Delete the folder when you are done.

## What it does not do

- It does not build geometry. It writes a list; the plugin builds it. The
  same command can have Rhino build a finished list from the terminal, as a
  second call: see [A model from a list](command-line.md#a-model-from-a-list).
- It is not a button or a command inside Rhino. It runs in a terminal.
- It does not talk to an AI service by itself. It needs one of the four AI
  command line tools.
- It makes one list for one part or assembly in each run.
- It does not put a file you gave into the list. Every shape in the list is
  modeled from what the files show. [Assemble](assemble.md) writes a list
  that brings the files in.
- It does not read `.3mf`, `.3ds`, `.dxf`, `.dwg` or `.iges` files.
- It is not made for photos of real objects. A photo may work, but drawings,
  sketches, screenshots and models are what it was tried with.
- It cannot go past the list syntax. A freely sculpted surface comes back as
  the nearest simple shape, and the comment at the top says what was left
  out.
- It does not know your printer. The fit sizes it gives the AI are starting
  points; [Parts that must fit](#parts-that-must-fit) shows how to find your
  own.
- It does not give a material a picture, such as a wood grain, and it names
  no material file. A material it writes is a color with a few values.

## Options

Every option of the command, with what it does, is in the table of
[Options](command-line.md#options) on the Command Line page.

## For developers

The tool is plain Node.js (ES modules) with no required dependency.
`rhino3dm` is an optional dependency, pinned to one exact version and loaded
only when a `.3dm` is given.

```text
tools/
  listModeling/
    bin/listModeling.mjs    entry point; sets the exit code
    src/
      cli.mjs               arguments, help text, version
      settings.mjs          the saved AI tool, model and effort
      configFolder.mjs      reads a config folder's prompt.md
      resolve.mjs           merges flags, prompt.md, saved settings and defaults
      expandImages.mjs      turns a pattern or a folder into the files of the run
      inputs.mjs            file kinds, first bytes, limits, staging
      assemble.mjs          an assembly run: parts and sketches, the list parts, the paths in the list
      prepare/              svg, pdf, model3dm, mesh, digest, render
      prompt.mjs            builds the text sent to the AI tool
      answer.mjs            takes the list out of the answer
      check.mjs             the checker and the repair round
      spawn.mjs             finds and starts a program, timeout, process tree
      tools/                one adapter for each AI tool, and the name rules
      newFolder.mjs         --new: the config folder and its prefilled prompt.md
      runList.mjs           --run: the checker, the name of the model, the outcome
      rhino.mjs             --run and --resolve: finds Rhino, starts it, waits for its report
      ask.mjs               --run: the questions at the terminal
      newReport.mjs         --assembly-report: the prefilled assembly-report.md
      assemblyReport.mjs    --resolve: reads a report, finds its paths, judges what may be written
      resolveReport.mjs     --resolve: the flow, entry by entry
      resolvePrompt.mjs     --resolve: the prompt of an entry and of a repair round
      script.mjs            --resolve: takes the script out of an answer; the guard
      rhinoSession.mjs      --resolve: one Rhino for the run, its requests and replies
      resolveRecord.mjs     --resolve: the record of a run, the marker in the report
      run.mjs               the whole flow; every side effect is passed in
    rhino/run_list.py       --run: the script that runs inside Rhino
    rhino/resolve_report.py --resolve: the script that runs inside Rhino
    prompts/guide.md        what the AI is told about writing a list
    prompts/assemble*.md    what the AI is told in an assembly run, by its type
    prompts/fit.md          what the AI is told about fits and fasteners
    prompts/materials.md    what the AI is told about render materials
    prompts/resolve.md      what the AI is told about writing a script for a resolve run
    test/                   node --test files, a fake AI tool, two fake Rhinos, the live runner
  listCheck/                console program that compiles Core/Syntax
```

`--new`, `--run`, `--assembly-report` and `--resolve` are described for
developers on the [Command Line](command-line.md#for-developers) page. What
follows is the run that makes a list.

One run: arguments, settings, config folder, resolve, turn patterns and
folders into files, classify the inputs, stage them, build the prompt, start
the AI tool with the prompt on standard input, take the list out of the
answer, check, repair, write.

The prompt is `prompts/guide.md`, then `prompts/fit.md` when the run sends
it, then `prompts/materials.md` when the run sends it, then `docs/syntax.md`
whole, then `examples/bracket.md`, `examples/plate-with-feet.md` and
`examples/knob-and-spring.md`, then the inputs and the description. With `process` `fdm` or `resin`, the line
`Made by: FDM printing` or `Made by: resin printing` follows the
description, in a repair round too. The reference and the examples are read
from the repository at run time, found from the script's own location. The
guide is where modeling advice for the AI belongs; `test/prompt.test.mjs`
fails when the guide puts a term in backticks that `docs/syntax.md` does not
hold.

`prompts/fit.md` is sent when `sendsFitText` in `src/prompt.mjs` says so:
with `process` `fdm` or `resin`, and in an assembly run of type `model` or
`both` whatever the process. `process` is read by `readProcess` in
`src/resolve.mjs`, from `--process` first and then from the `prompt.md`, and
is never saved. The two tables of `fit.md` come from the modeling skill's
`scripts/fit-calc.mjs` (see
[Skills for AI agents](development.md#skills-for-ai-agents)).
`test/fit.test.mjs` fails on any number of them that differs from the
skill's, and `test/prompt.test.mjs` checks the terms of `fit.md` in backticks
as it does the guide's.

`createMaterials` is settled by `resolveRequest` in `src/resolve.mjs`, from
`--create-materials` first and then from the `create-materials` line of the
`prompt.md`, and is never saved. When it is true:

- `loadReference` reads `prompts/materials.md`, which `buildPrompt` sends in
  the tag `materials_guide` between the fit text and the syntax reference,
  and `examples/lamp-base.md` follows the other example lists.
- The line `Materials: wanted. Declare them in the # Document block and set
  them, as the materials guide says.` follows the description and the
  `Made by` line, in a repair round too.
- `judgeMaterials` in `src/check.mjs` adds its findings to the checker's
  report, from the report's `materials` and `materialUses`: no material
  declared, a material set and not declared (both errors), and a material
  declared and never set (a warning). A list that holds nothing but `Import`
  parts owes no material.

When it is false, the one line `Materials: none. Do not declare or set a
material.` stands in the same place, because the syntax reference describes
materials in every prompt. `test/materials.test.mjs` covers the setting, and
checks the terms of `materials.md` in backticks against `docs/syntax.md`.

An assembly run ([Assemble](assemble.md)) is the same run with these
differences, all of them in `src/assemble.mjs` and `src/prompt.mjs`:

- The files of `image` are parts and the files of `sketch` are sketches. The
  prompt writes them under `<parts>` and `<sketches>` in place of `<inputs>`,
  and says for each part whether a list can import it.
- A `.md` or `.txt` part is the kind `list`. It is read with the checker
  before anything is staged, and is sent as its text.
- The texts of `prompts/assemble*.md` for the run's `type` stand between the
  guide and the syntax reference: `assemble.md` for every type, then
  `assemble-type-<type>.md`, `assemble-new-part.md` for `model` and `both`,
  and `assemble-placing.md` for `assembly` and `both`. `prompts/fit.md`,
  which `model` and `both` always send, follows them.
- `examples/assembly.md` is a fourth example for `assembly` and `both`.
  `examples/lamp-base.md`, when the run asks for materials, follows it.
- The summary of a model or a mesh has one more line, `Whole model:`, with
  the box around everything the plugin would place and its center.
- The AI writes the file name of a part after `Import`. After the check the
  command writes the path of the part in its place.

The command lines, each started in the staging folder:

```text
claude  -p --tools Read --output-format stream-json --verbose --no-session-persistence --safe-mode [--model <id>] [--effort <level>]
copilot -s --no-custom-instructions --disable-builtin-mcps --no-ask-user --deny-tool shell --deny-tool write --attachment <file> ... [--model <id>] [--reasoning-effort <level>]
codex   exec - --sandbox read-only --skip-git-repo-check [-m <id>] [-c model_reasoning_effort=<level>] -i <picture> ... -o <file>
gemini  [-m <id>]
```

A `.cmd` shim on Windows is started through `cmd.exe /d /s /c`. On a timeout
the process tree is stopped (`taskkill /pid <id> /t /f` on Windows).

Claude Code writes one JSON event a line while it works, and the command
follows them: the thinking tokens it reports, the files it reads, and each
`api_retry` event. A Claude Code call that writes nothing at all for 10
minutes has stalled: it is stopped and made once more, and a second stall
fails the run. Claude Code itself makes a request again when its service
sends nothing for 5 minutes, and says so; the 10 minutes catch a call in
which even that has stopped.

Model names: for `claude`, a family with a version (`opus5.5`, `opus 5.5`,
`claude-opus-5.5`) becomes `claude-opus-5-5`, and a family alone (`sonnet`)
passes as it is. For `copilot` the same name becomes `claude-opus-5.5`. A
name such as `gpt5.1` gets its hyphen (`gpt-5.1`). Anything else is passed on
unchanged, so a full id always works. The effort `extra` is sent as `xhigh`.

Environment variables:

| Variable | Purpose |
| --- | --- |
| `_LIST_MODELING_HOME` | The folder that holds `settings.json`, in place of `%APPDATA%\list-modeling` (or `~/.config/list-modeling`). The tests set it, so no test touches a person's settings. |
| `_LIST_MODELING_TOOL_ARGS` | Extra arguments for the AI tool, split on spaces. The tool itself never passes an option that lets the AI tool write files or run commands; what is added here is the caller's own choice. |
| `_LIST_MODELING_BIN_CLAUDE`, `_COPILOT`, `_CODEX`, `_GEMINI` | The program to start in place of the one on PATH. A value that ends in `.mjs`, `.cjs` or `.js` is started with Node. |

The checker on its own:

```text
dotnet tools/listCheck/bin/Release/net8.0/ListCheck.dll [--json] [--base <folder>] <file | ->
dotnet tools/listCheck/bin/Release/net8.0/ListCheck.dll --file-name <text>
```

It prints one line for each diagnostic and one summary line, and exits with
0 without errors, 1 with errors and 2 when the list cannot be read. With
`--json` the report also holds `fileName`, the model the list names with
`FileName`, or `null`; `elements` and `parts`, two counts; `imports`, one
entry for each part that imports a file; `materials`, one entry for each
declared material; and `materialUses`, one entry for each place a material
is set. `--base` names the folder where the
relative `Import` paths of the list start. `--file-name` reads no list: it
prints `{"fileName":"bracket.3dm"}` for a name, or `{"problem":"..."}` with
exit code 1 for one that cannot be a file name.
[The list checker](command-line.md#the-list-checker) on the Command Line page
has every member of the report.

Tests: `powershell -File tests\run-tests.ps1 -Suite tool` builds the checker
and runs `node --test` in `tools/listModeling`. It starts no AI tool. The
`image` suite makes lists with a real AI tool and builds them in Rhino; it
runs only when it is named. Both are described in
[tests/README.md](https://github.com/jhauga/rhino3d-list-modeling/blob/main/tests/README.md).
