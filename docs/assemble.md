<!-- explain-like-i-am-5 -->
# Assemble

![Eight parts of a stand-in assembly placed one after the other: each part by itself with the lines of the list that place it, then the assembly with that part in orange](assets/assemble.gif)

Assemble makes a list from the parts of an assembly (several parts that are
put together). You give it the parts you already have, as model files, and
say what you want. It asks an AI tool you already have, and gives you back a
List Modeling list: the Markdown text the plugin turns into geometry in Rhino.

If you want the steps without the reasons, read the
[quickstart](assemble_quickstart.md). If you know the feature and want one
fact, read the [cheatsheet](assemble_cheatsheet.md).

The list can be one of three things:

- a **new part** that fits the parts you have, such as the plate they are
  fixed to;
- the **assembly**: a list that brings every part into one model and puts it
  at its place;
- **both**: the new part and the finished assembly in one list.

Assemble is one way to use `listModeling`, the command line tool of this
repository (a program you start by typing in a terminal such as PowerShell).
It works like [List From Image](list-from-image.md), with one difference:
there, several files are views of one part. Here, each file is a part of its
own.

## What it does

1. You make a folder with a file named `prompt.md` in it. The file names the
   parts and says what you want.
2. The tool reads each part. For a model file it measures the part: how big
   it is and where its middle is.
3. The tool hands those measurements to an AI command line tool, together
   with the syntax reference of the list, example lists, and your
   description.
4. The AI answers with a list.
5. The tool checks the list with the plugin's own parser.
6. The tool puts the path of each part into the list, and writes the list to
   a file.
7. You run the list in Rhino with the plugin, like any other list.

Example: you have a shelf as a Rhino model, a bracket as a list, and a screw
as an STL mesh. You write that two brackets carry the shelf, 400 mm apart.
One command later you have a list that places the shelf, both brackets and
the screws in one model.

## What is sent, and to whom

Read this before the first run, because a description of your files leaves
your computer.

- What is sent goes to the AI service behind the AI tool you chose, under
  your own account with that service. It goes nowhere else.
- A Rhino model, a mesh and a STEP file stay on your computer. What is sent
  is a written summary of each, and for a model or a mesh four pictures drawn
  from it.
- A part that is a list is sent as its text.
- A picture, a drawing or a PDF is sent as it is.
- The name of each file is sent (`shelf.3dm`), because the list names a part
  by its file name. The folder it sits in is not.
- Every call uses your own plan or credit with the AI service.
  `--dry-run` shows what would be sent and calls nothing, so it costs
  nothing.

[List From Image](list-from-image.md#what-is-sent-and-to-whom) has the rest:
what the tool never lets the AI do, and what a call costs. An assembly run
sends about 95,000 characters of reference text, a little more than a run of
List From Image, because the AI is also told how to place parts. A run of
`type: model` or `type: both` also sends the text on fits and fasteners,
about 9,000 characters more (see [Parts that must fit](#parts-that-must-fit)).
A run that asks for materials also sends a short text on render materials and
one more example list (see [Materials](#materials)).

## Before you start

You need what [List From Image](list-from-image.md#before-you-start) needs:
Node.js, one AI command line tool that is signed in, and this repository on
your computer. Two more things matter here:

- **The checker has to be built** when a part is a list, because the tool
  reads that list before it asks the AI:

  ```text
  dotnet build tools/listCheck/ListCheck.csproj -c Release
  ```

- **Reading a Rhino model** needs Node.js 22 or later and one package. In the
  folder `tools/listModeling`, type `npm install` once.

## The config folder and its `prompt.md`

Assemble always works from a config folder (a folder that holds a file named
`prompt.md`). A folder for a shelf could look like this:

```text
shelf/
  prompt.md
  parts/
    shelf.3dm
    bracket.md
    screw.stl
  sketch/
    shelf-on-wall.png
```

And its `prompt.md`:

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
- prompt: Two brackets carry the shelf, 400 mm apart. Each bracket is fixed to the wall with two screws.
```

Three lines belong to Assemble. The others mean what they mean for
[List From Image](list-from-image.md#the-config-folder-and-its-promptmd).

| Line | Values | Left out | What it says |
| --- | --- | --- | --- |
| `assemble` | `true` or `false`. `yes`, `no`, `on` and `off` work too. | `false` | With `true`, the files of `image` are the parts of an assembly. |
| `type` | `model`, `assembly` or `both` | `model` | What the list is. See [What the list is](#what-the-list-is). |
| `sketch` | Files, patterns and folders, written as for `image` | none | Pictures of the idea: how the parts might sit together. |

- `image` names the parts. It takes one file, a pattern such as `parts/*.stl`,
  or a folder, as it always does.
- A path that does not start at a drive is taken from the config folder.
- With `assemble: false`, or without the line, the run is a List From Image
  run. The lines `type` and `sketch` are then skipped, and a note says so.
- `timeout` works as it does for List From Image. When the AI call is
  stopped before it answers, `- timeout: 1800` gives it 30 minutes, and
  `- timeout: none` sets no limit.
- `process` says how the parts are made: `fdm`, `resin` or `none`. See
  [Parts that must fit](#parts-that-must-fit).
- `create-materials` says whether the list also gives a new part its look:
  `true` or `false`. See [Materials](#materials).

## Running it

1. Open a terminal in the folder of this repository.
2. Look at what would be sent, without sending it:

   ```text
   node tools/listModeling --config C:\Projects\sample\shelf --dry-run
   ```

   You should see a line such as
   `Assemble: 3 parts (1 Rhino model, 1 mesh, 1 list), 1 sketch; type: assembly`,
   and under it everything the AI would be given.
3. Make the list:

   ```text
   node tools/listModeling --config C:\Projects\sample\shelf
   ```

   This can take several minutes. The command ends with
   `The list was written to` and the path.

### The `--assemble` option

`--assemble` on the command line means the same as `assemble: true` in the
`prompt.md`. Use it for a `prompt.md` that does not have the line, or that
says `false`.

| You type | What happens |
| --- | --- |
| `node tools/listModeling --assemble C:\Projects\sample\shelf` | An assembly run of that config folder. |
| `node tools/listModeling --config C:\Projects\sample\shelf --assemble` | The same. Here `--assemble` stands alone. |
| `node tools/listModeling --assemble` | An assembly run of the folder you are in, when it holds a `prompt.md`. |

`--assemble` takes the word after it as its folder. Next to `--config`, write
it last, or before another option.

## What counts as a part

Every file under `image` is a part. A part can be:

| Kind | Files | Can the list bring it in? |
| --- | --- | --- |
| Rhino model | `.3dm` | Yes |
| Mesh | `.stl`, `.obj` | Yes |
| STEP file | `.step`, `.stp` | Yes |
| List | `.md`, `.txt` | Yes |
| Picture, drawing, document | `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.svg`, `.pdf` | No |
| G-code file | `.gcode` | No |

- **At least one part has to be a 3D model**: a Rhino model, a mesh, a STEP
  file or a list. Without one, the command stops and says what it was given
  instead.
- **A part that is a list has to be a valid list.** The tool checks it before
  it asks the AI. A list with errors stops the command, with the errors.
- **Each file name is used once.** The list names a part by its file name, so
  `parts/screw.stl` and `spare/screw.stl` cannot both be parts.
- **A mesh file does not say its unit.** Say in your description what the
  numbers of the file are: millimeters or inches.
- The `prompt.md` itself and the file the list is written to are never parts.
  A folder or a pattern leaves them out.
- Parts and sketches together may be 20 files.

## What the list is

One call to the AI gives one list. The `type` line decides what is in it.

### `type: model`, a new part

The list builds what you ask for and do not have yet: a plate, a case, a
frame. The parts you gave are not in the list. They are what the new part is
measured against, so a hole for a screw gets the size of that screw.

```text
- type: model
- prompt: A wall plate, 3 mm thick, that both brackets are screwed to.
```

You get a list of the wall plate alone, with a hole for every screw.

### `type: assembly`, the parts put together

The list puts the parts you gave into one model, each at its place. Nothing
new is designed. A part that can be brought in gets a header with an
[`Import`](syntax.md#import) line. A part that is only a picture is modeled
in the list, as List From Image would model it.

```markdown
# Document

- units: mm

# Element: Boolean

## Shelf

- Import: parts/shelf.3dm
- LayerName: Assembly::Shelf
- position: 0, 0
- z-position: 209

## Brackets

- Import: parts/bracket.md
- LayerName: Assembly::Brackets
- orientation: front
- positions: (-200, 100), (200, 100)
```

### `type: both`, the new part and the assembly

The list does both. First it builds the new part, at the place it has in the
assembly. Then it brings in the parts you gave and puts each at its place.
Run in Rhino, it builds the finished assembly.

```text
- type: both
- prompt: A wall plate, 3 mm thick, that both brackets are screwed to. The shelf rests on the brackets.
```

## Parts that must fit

A new part has to fit the parts you have: a hole takes a screw, a pocket
takes a nut, a frame goes around a box. Two parts of exactly the same size do
not go together once one of them is printed, so the opening needs a small
gap. That gap is the clearance.

The AI gets a short text on fits and fasteners: how much clearance each kind
of fit needs, and the sizes of the holes, nut pockets and insert holes for
metric screws from M2 to M8. When it gets the text depends on the `type` and
on the `process` line:

| `type` | `process: fdm` or `resin` | `process: none`, or no line |
| --- | --- | --- |
| `model` | the text | the text |
| `both` | the text | the text |
| `assembly` | the text | no text: nothing new is designed |

- `process` says how the parts are made: `fdm` for FDM printing (a printer
  that lays down melted plastic), `resin` for resin printing, or `none`.
  With `fdm` or `resin`, a line after your description says so.
- Without a `process` line, a run of `model` or `both` is told to use the
  sizes for FDM printing.
- `--process fdm` on the command line does the same for one run, and wins
  over the line.
- `--dry-run` shows `Process:` and `Fit text: yes` or `Fit text: no`.

A part you buy keeps its true size, and the clearance goes on the part you
make. The same goes for a part you have as a file: the new part is made to
fit around it. What helps most is in your description:

1. The units, and the unit of every mesh file.
2. Which parts fit together, and how: a press fit, a snug fit, a fit you can
   take apart by hand, or a sliding fit.
3. The clearance per side, when you know it, and which part gets it.
4. Every screw, nut or insert by its name and size, such as "M3 heat-set
   insert".

```text
- type: model
- process: fdm
- prompt: A cover, 2 mm thick, that fits over the top of the box with 0.3 mm of clearance on each side. Four M3 screws go through the cover into heat-set inserts in the box.
```

[Parts that must fit](list-from-image.md#parts-that-must-fit) on the List
From Image page says more: the kinds of fit, an example of a description,
and a test print that shows the clearance your own printer needs.

## Materials

The line `- create-materials: true` in the `prompt.md` asks for a list that
also says how a new part looks in Rhino. It does so with render materials
(named looks: a color with a few values, such as how shiny it is).
`--create-materials` on the command line does the same for one run. Both work
as they do for [List From Image](list-from-image.md#materials).

What gets a material depends on the `type`:

| `type` | What gets a material |
| --- | --- |
| `model` | The new part. |
| `both` | The new part. The parts you gave are left as they are. |
| `assembly` | Nothing. The list only places the parts you gave. |

- A part the list brings in is a block (one object that shows a file). The
  objects in it keep the material settings of their own file. So a part gets
  its materials in the file or the list that builds it, not in the list that
  places it.
- The AI is told to set no material on a part it brings in.
- With `type: assembly`, the check asks for no material, because the list
  builds nothing of its own.
- A render material is not a print material. `process` says how the parts
  are made. `create-materials` says how a new part looks.

```text
- type: both
- create-materials: true
- prompt: A wall plate, 3 mm thick, in white painted steel, that both brackets are screwed to.
```

## Building the list in Rhino

The list is an ordinary list. To build it and save the model from the
terminal:

```text
node tools/listModeling --run C:\Projects\sample\shelf\shelf-assembly.md
```

[A model from a list](command-line.md#a-model-from-a-list) explains that
command. You can also run the list in Rhino with the `ListModeling` command
or the panel; [Usage](usage.md) shows how.

Each part the list brings in becomes a block (one object that shows a file).
A Rhino model stays linked to its file. The paths in the list start at the
folder of the list file, so keep the list and the parts where they are, or
move them together. A list that is printed, because the `prompt.md` has no
`output` line, has no folder: it gets the full path of each part.

## When the list is wrong

The list is a first draft. Look at where each part sits before you trust it.

| Try | Why |
| --- | --- |
| Read the comment at the top of the list | It names what the AI estimated. |
| Say where things go, in numbers | "The brackets are 400 mm apart" says more than "the brackets carry the shelf". |
| Say the unit of a mesh file | A mesh file has none of its own. |
| Add a sketch | A rough picture of the arrangement settles which side is up. |
| Edit the list by hand | A place is two or three numbers under a header. |

The tool tells you two things itself: a part the list does not bring in
(`The list does not import screw.stl.`), and, for `type: model`, a part it
brings in although you asked for a new part only.

## What it does not do

- **It does not check that parts do not run into each other.** Look at the
  model.
- **A part that is brought in cannot cut.** A screw does not cut its own hole
  into another part. A new part gets its holes as ordinary cuts.
- **The whole file is the part.** You cannot pick one layer or one object of
  a model.
- **A model with blocks in it** is measured without what its blocks hold, so
  the AI may be told a size that is too small.
- **The size of a STEP file is approximate**, and the size of a part that is a
  list is worked out by the AI from the list's numbers.
- **`type` and `sketch` are lines of a `prompt.md` only.** There is no option
  for them on the command line.
- **`--new` makes a folder for List From Image.** Its `prompt.md` starts with
  `assemble: false`. Change that line, and add `type`, `sketch` and
  `process`, by hand.
- **It gives no material to a part you gave.** With `create-materials: true`,
  only a new part gets one. See [Materials](#materials).
- **It runs nothing in Rhino.** `--run` does, as for any list.
- **It does not change parts you have.** It writes a list. To change the
  parts of an assembly that is built, such as a wall that has to be thicker
  with the part beside it following, use [Resolve](resolve.md).

## Options

Every option of the command is on the
[Command Line](command-line.md#options) page.
