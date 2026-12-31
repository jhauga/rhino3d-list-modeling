# Roadmap

## Goal

Publish the plugin to the Rhino package marketplace (yak) under the package
name `list-modeling`, once the alpha has been verified on real models.

Until then, the plugin is developed against one complete model, the
electronics module in `tests/progress.3dm`. Each release adds the syntax that
the module's next parts need.

## Current state: 0.0.0-alpha.3.7.0

The simple use case works end to end: a list of rectangular, round, elliptic
or polygonal parts with an orientation, dimensions, a position and an action
becomes solids, cutters and curves on named layers, run from a file, from the
panel, from step-by-step prompts, or from a script. A selection can be turned
back into a list.

The second alpha adds the first tooling and the first part made along a curve:
`filletEdge` rounds the edges of an extruded part, and the `pipe` action builds
a tube along a curve part or a named curve in the model, which can also cut a
groove. Layers can be nested, every number can be written as arithmetic, and
`actions` reads as how a part is made followed by what its solid does.

The third alpha is about how values travel through a list. Headers nest to any
depth and a value on a container reaches every part below it. A header written
again continues or rebuilds what it named, and group references build a
group's parts again in another element with the values of their new place.
Squares, world coordinates, negative depths, through cuts and the `select`
action, which edits solids already in the model in place, come with it.

The fourth alpha lets a header hold steps as well as describe a part: actions
that run in order on what is selected, the way a person works in Rhino. A list
can select objects by the header that built them, by object name or by layer,
then offset curves, extrude them into solids with holes, cut solids with other
solids, copy and paste, move objects to a layer and delete construction
geometry. With steps, the module's board and both of its capacitors are built
from a list on an empty document, and an on-request test suite compares that
list with the model. The panel gains line numbers, a Wrap Words switch and
Generate from Selection in its menu.

The fifth alpha finishes the module. A `# Document` block gives a list its
units, the tolerance it runs at and its layer tree, so a list runs the same in
any new document. Parts can be drawn from points with lines, arcs and Bezier
curves, have their corners rounded, be turned into solids of revolution, wind
along a helix, be chamfered as well as filleted with several edge blocks in
order, be inlaid in the solids they cut, and be built at several places from
one header; edge blocks on a selected solid reach the edges a cut made. With
that, `tests/progress.md` rebuilds the whole module, and the progress suite
grades every object against the model: 120 of 126 match it exactly or but for
a face count, and the other six, sculpted by hand, are stand-ins. Treat every
build as experimental.

The sixth alpha adds a way in from outside Rhino. List From Image is a
command line tool that hands a sketch, a drawing, a screenshot or a model
file to an AI command line tool the person already has, and gets back a
list, checked with the plugin's own parser and sent back once for repair
when it has errors. It reads pictures, SVG, PDF, Rhino models, meshes, STEP
and G-code, takes a whole job from a folder with a `prompt.md`, and knows
four AI tools, two of them tried on a live install. Its lists are first
drafts: they parse, and a part with a few features usually builds as drawn,
while a finished model still needs a person's eye. The guide it sends to the
AI is where what was learned about robust lists is kept. See
[list-from-image.md](list-from-image.md).

The seventh alpha makes that tool the command line of the whole plugin. It is
now the command `listModeling`, and List From Image is one of its three jobs.
With `--run` it starts Rhino, has the plugin build a list in a new model and
saves the model, so a list becomes a `.3dm` from a terminal or a script. With
`--new` it makes a config folder with a prefilled `prompt.md`. A list names
its model with `FileName` in the `# Document` block, and the plugin offers
Save As under that name when a person runs the list in a model with another
name. An image can be given as a pattern or as a folder. The documentation
site has a top bar, a page for the command, and a quickstart and a cheatsheet
for each feature page. See [command-line.md](command-line.md).

The eighth alpha is about parts that exist already. A header with an `Import`
line brings a file into the model as a block and places it by its position
lines: a Rhino model as a linked block, a mesh, a STEP file or another list as
an embedded one. `orientation` turns the file, the new `rotation` spins it,
and `positions` places it several times. The list checker looks for the files
a list imports, so a missing one is found before Rhino starts. On that stands
Assemble, the second form of the command's first job: with `assemble: true` in
a `prompt.md`, or `--assemble`, the files are the parts of an assembly, and
the AI writes the list of a new part that fits them, of the parts put
together, or of both. The texts the AI gets for an assembly have not been
tried with a real AI tool yet, so its lists are first drafts in the fullest
sense. See [assemble.md](assemble.md) and [syntax.md](syntax.md#import).

The ninth alpha is about parts that must fit. A `process` line in a
`prompt.md`, or `--process`, says how the parts are made, and with `fdm` or
`resin` the AI also gets a short text on fits and fasteners: the clearance
per side for each kind of fit, and the hole, nut pocket and insert sizes for
metric screws. An Assemble run that designs a part always gets it. Its
numbers come from the modeling skill for AI agents that is now part of the
repository, and a test keeps the two equal. `examples/fit-coupon.md` is a
test print that shows the clearance a printer needs. The text has not been
tried with a real AI tool yet. See
[list-from-image.md](list-from-image.md#parts-that-must-fit).

The tenth alpha is about changes after an assembly exists. A report,
`assembly-report.md`, lists them: the part a change starts in, what changed,
what to do, and the parts that have to follow. With `--resolve`, the command
starts Rhino once and works through the report. For each entry an AI tool
writes a Python script from Rhino's measurements and pictures of the parts,
the script runs in Rhino, the result is checked, and each changed part is
backed up and replaced, with the assembly brought up to date. A script that
fails goes back to the AI. This is the first job that runs what an AI wrote,
so a guard reads each script first, a run saves only inside the folder of the
report, and every script is kept. `--assembly-report` writes a report to
fill in. The texts the AI gets have not been tried with a real AI tool yet:
the scripts the test suite runs were written by hand, for stand-in parts.
Its first patch makes a long AI call easy to tell from a stuck one: the run
says now and then that the AI tool is still working and how far it has come,
reports each request Claude Code makes again, stops a call that has stalled
and makes it once more, asks Claude Code whether it is signed in before
Rhino starts, keeps each prompt in its record before sending it, writes in
Rhino's command line what it waits for, and stops cleanly on Ctrl+C at any
step. See [resolve.md](resolve.md).

The eleventh alpha lets a resolve run learn from the person. An entry that
failed or could not be done is no longer tried again on its own: it waits
until notes under it in the record ask for a retry, and the next run sends
the last try, the notes, the histories a person kept of working by hand with
their pictures, an entry the notes name, and what changed in the parts since.
An entry the person did by hand is marked so in the report with no AI call.
A script that gives up gets one more try that is told why. The AI now also
gets a text on the ways to change a solid that is already there, tried in
Rhino, and a script gets two helpers for them: one closes an opening left by
faces taken out, and one makes an ISO thread. A script works with Rhino's
own tools: the commands of plug-ins that do not ship with Rhino are refused. A
second skill for AI agents, on 3D printing, joins the modeling skill in the
repository, and a new report says how its parts are made. The retry has not
been tried with a real AI tool yet.

The twelfth alpha has a resolve run write lists in place of changing parts.
For each entry the AI writes the List Modeling list of every part the entry
changes, and a list of the assembly when parts move, are added or are
swapped. Each part starts from a list, the one a `list` line of the report
names or the one the part carries, and Rhino builds it first so the AI
knows what it builds of the part, object by object. Every list the AI writes
is read by the parser, built in Rhino out of sight, compared with the part it
replaces, and placed among the other parts, where new overlaps and declared
fits are measured; what fails goes back to the AI with the numbers, three
times by default. Only lists that pass every check are written, into an
output folder the report names, and no part is changed or backed up any
more. A report can also give a goal, and the parts that are printed with
their materials. The plugin gains a `thread` line for ISO and inch threads,
as a screw or as the cutter of a threaded hole, and an `Import` with
`actions: select` that reads a model's solids so a list can cut them. The
3d-printing skill and the text on fits gain fits by material, TPU included.
See [resolve.md](resolve.md) and [syntax.md](syntax.md#threads).

Its first patch makes the lists work where a person uses them. Each list
starts its `Import` paths at the folder of the model it is pasted into, and
frozen copies are written beside their parts. The Rhino a run works in
closes at the end, and a new Rhino opens the assembly, because a Rhino
started with a script passes a broken start line to the Rhino it starts for
a linked block. A run with a real AI tool on a seven-entry report then wrote
lists for six entries, and each of them, pasted into its part, built what
the checks had built.

The thirteenth alpha gets printed parts ready to print. A report with
`do: 3d-printing` names its printed parts in one of three ways: none, so every
part of the assembly is sized; bullets under its goal; or a nested list of
printed parts with their fits, notes and post process lines. Rhino measures
once which part surrounds which, and the run sizes the printed parts from the
outside in, one step for each, by the fits of the 3d-printing skill for each
pair of materials. A step may change an outer part again, and may leave named
objects out of its checks when a note of the report allows it. A report can
name the folder its paths start at, start over by moving what earlier runs
wrote into `.archive`, and ask for a script that rebuilds each part from its
list with `listModeling --run <list> --into <part>`, after a copy into a
dated `.backup` folder. Three test kits in the resolve suite run the loop in
Rhino, run the script and open the assembly again; on a real assembly of seven
parts the loop took Rhino about eight minutes. See
[resolve.md](resolve.md#getting-printed-parts-ready).

The fourteenth alpha gives a model its look. A list declares render materials
in its `# Document` block, each by a color and a few values or as a Rhino
material file, and the plugin makes them when the list runs, with or without
a window. `LayerMaterial` beside `LayerName` gives a layer its material, and
`set-material` gives one to what a part builds, or as a step to what is
selected. The list checker reports the materials a list declares and where
it sets them, and looks for material files on the disk. With
`create-materials: true` in a `prompt.md` or in an assembly report, or
`--create-materials`, the three AI jobs write lists that declare and set
their materials: the AI gets one more text and one more example,
`examples/lamp-base.md`, the check asks that every material that is set is
declared, and a resolve run tells the AI the materials each part has now.
Without the setting the AI is told to write no material. The text has not
been tried with a real AI tool yet. See [syntax.md](syntax.md#materials) and
[list-from-image.md](list-from-image.md#materials).

The Assembly Report feature (`--assembly-report` and `--resolve`) is a work in
progress (WIP). It does not yet work well enough to rely on: a run on a real
assembly can take hours, some entries cannot be done, and some lists give parts
that do not fit as asked. Every list is a draft to check before it is built,
and every part to check before it is printed.

## Expanding the syntax

The syntax was designed so new element types and actions slot in without
changing existing lists. Two directions were planned: surface elements, and
tooling. Tooling started first, with fillets and then chamfers, and solids of
revolution arrived as the `revolve` action; the other surface elements are
next.

### Surface elements

`Loft`, `Revolve`, `Sweep1`, `Sweep2`, `Patch` and `Cap` are already accepted
as element types; today they emit each part's profile curve and a warning.
Making them real needs one thing the syntax does not have yet: a way to place
several profiles at different positions along the depth axis. The `offset`
property already lifts a profile along that axis, so a loft can be written as
a sequence of parts with increasing offsets:

```markdown
# Element: Loft

## Base

* orientation: top
* shape: circle
* width: 10mm
* height: 10mm
* offset: 0

## Neck

* orientation: top
* shape: circle
* width: 4mm
* height: 4mm
* offset: 30mm
```

Revolve needs an axis; the natural form is an `axis` property on the element
or a `curve` part flagged as the axis. Sweeps need a rail, which a `curve`
part can already describe, and the `curve` property that a pipe uses to name
its rail is the way a sweep will name one too. Each of these will be an
element handler in the runner, next to the solid and union handlers.

### Tooling

Fillets shipped first, as a `filletEdge` block on the part rather than an
extra action, because an edge operation needs to say which edges:

```markdown
- filletEdge:
  - select: 0, 1
  - radius: .5, [.5, .25]
```

Loops are counted along the part's own depth, or along a world axis inside a
`top`, `front` or `right` group, and a bracketed radius goes edge by edge.
Fillets are applied to the part's own solid before the boolean step, so the
loop numbers always describe the extrusion the list wrote. The full rules are
in [syntax.md](syntax.md#fillet-edges).

`chamferEdge` followed the same shape, with a `distance` in place of the
radius, and `blendEdge` will too. A header can hold several blocks, applied in
order; a `0` inside a bracketed list skips an edge, `at` picks a loop by its
coordinate inside a face group, and a `select` part's blocks reach edges a cut
made.

The `pipe` action shipped alongside it as the first way to make a part other
than extruding a profile, and `revolve` followed. `actions` reads as how a part
is made (`extrude`, `curve`, `pipe`, `revolve`) followed by what its solid does
(`subtract`, `union`, `inlay`), which leaves room for the next generators, such
as `sweep`, without new syntax.

Threads followed as a `thread` line on a circle part rather than a new
action: the size, such as `M3` or `1/4-20`, gives the diameter and the
pitch, and the part's action says whether it is a screw or the cutter of a
threaded hole. The rules are in [syntax.md](syntax.md#threads).

## Sibling plugin

`rhino3d-markdown-notes` will offer **Export to 'List Modeling'** when this
plugin is installed, running a note as a list in the background while the notes
panel stays open. The contract is written down in
[compatibility.md](compatibility.md) and only needs work on the notes side.

## Planned, in order

1. Verify the alpha in Rhino on Windows: all three command routes, the panel
   round trip, persistence in the `.3dm`, undo, and the boolean retry path.
2. First pre-release package on the yak test server; confirm the `rh8` tag.
3. Verify fillets, chamfers, pipes, outlines and revolves by eye beside the
   reference models, then add Steps prompts and GenerateFromSelection support
   for them.
4. Done: the module in `tests/progress.3dm` is rebuilt from
   `tests/progress.md` in a new document, graded object by object by the
   progress suite. What is left there is sculpted by hand.
5. The `listModeling` command: try List From Image on real sketches and
   drawings by eye, try the `codex` and `gemini` adapters on live installs,
   try `--run` and the Save As offer by hand, try `--resolve` on a real
   assembly with a real AI tool, then start the command from inside Rhino
   with a panel button or a command.
6. Surface elements, starting with `Loft` via `offset`.
7. Tooling: `blendEdge` on the `filletEdge` pattern (`chamferEdge` is done).
8. Sibling integration with `rhino3d-markdown-notes`.
9. Marketplace release.

[TODO.md](https://github.com/jhauga/rhino3d-list-modeling/blob/main/TODO.md) tracks the items above at task granularity.
