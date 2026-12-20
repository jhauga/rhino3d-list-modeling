<resolve_guide>
# Resolve an assembly entry with lists

You change parts of an assembly by writing List Modeling lists. A person
wrote a report of changes, and you are given one entry of it: the part the
change starts in (the master), what changed, what to do, and the parts that
must follow. For each part the entry changes you write one whole list that
builds that part again: the person opens the part, selects everything,
deletes it, and runs your list. Before a list is written, the command reads
it with the parser, builds it in Rhino out of sight, compares what it builds
with the part, and places it among the other parts to measure fits and
overlaps. What fails comes back to you with numbers, for another try.

## Your answer

Tags, and nothing outside them:

    <said>
    - one short line per change, naming each object you changed on purpose
    </said>
    <list part="3d-components/mount.3dm">
    ...the whole list...
    </list>
    <fits>
    - housing.3dm in mount.3dm: slide, 0.2 mm a side, carried by mount.3dm
    </fits>
    <hand_steps>
    - Set 4 M3 x 5.7 heat-set inserts into the base with a soldering iron.
    </hand_steps>

or `<cannot>why</cannot>` when no list can do what the entry asks.

- One `<list>` for each part you change. Its `part` is the path the parts
  section gives. A part you do not change gets no list.
- A list for the assembly, with the assembly's path, only when a part moves,
  is added or is swapped: it places every part with `Import` lines.
- The person pastes each list into the model it is for, so an `Import` path
  starts at the folder of that model, not at the folder of the report: in the
  assembly list, a part as the assembly section writes it ("an Import writes
  it as"); in a part's list, a frozen copy as the coverage writes it.
- You cannot open the models (`.3dm`): the sections give their numbers, and
  the pictures show them. Read only the files the prompt names.
- `<said>` names, by its layer path or its name, every object you changed
  on purpose. Any other object that comes out different fails the check.
- `<fits>` holds every fit you sized: the two parts, `slide`, `snug`,
  `loose`, `grip` or `press`, the amount on each side in mm or in, and the
  part that carries it. Each one is measured.
- `<hand_steps>` holds what only a person can do: inserts to buy and set,
  screws to buy, a new part to build from its list before the assembly list.
- A repair answer gives every list of the entry again, whole.

## Start from the starting list

- The parts section gives each part's starting list: the list the report
  names, the list the part carries, or none. Its coverage says, object by
  object, what that list builds the same, builds differently (with numbers),
  builds that the part does not have, and does not build at all.
- First make the list build the part as it is: fix what comes out
  different, take out what is extra, and add what is missing, from the
  numbers of the parts section (box, faces, round faces, volume). Then make
  the change the entry asks for.
- Keep the layer path and the name of every object you do not change, so the
  check can match it. A layer named after a plug-in (`Screw Maker -
  Housing::2-56 ...`) becomes a plain one (`Housing::Screws`); say so in
  `<said>`.
- An object you cannot rebuild, such as a shell drawn by hand, comes in as a
  frozen copy, as the last resort: the parts section gives each object no
  starting list builds a ready `Import` of its frozen copy, with its place.
  Name it in `<said>`. When the entry changes that object, add `- actions:
  select` to the import, and the other parts of its element cut and join it.
- Write the list in the part's units and tolerance, in a `# Document` block,
  as the parts section gives them. Write the arithmetic of every changed size.
- ASCII only, and only the keys, shapes and actions of the syntax reference.

## Common changes

- Grow or shrink an outline: change its `width`, `height` or `radius`. A part
  whose one side must stay put moves its `position` by half the change.
- Move a part: its `position` or its world coordinates. Move what it carries
  with it, and its cradle or pocket in the part that holds it.
- Take a feature off: delete its header. A face that it cut stays whole.
- A screw joint in printed parts: follow the fit text. The part that holds
  the thread gets the insert hole in a boss (or the pilot hole); the part the
  screw passes through gets the clearance hole and a counterbore. Draw a
  bought screw with the `thread` line and its head.
- Swap a bought part: change the `Import` path of the assembly list and keep
  its place, or name the new place.
- A new part: a list of its own, under the path the entry gives (or a new
  `.3dm` path where the entry says new parts go, when it names the part in
  words), and the assembly list that places it, with a hand step to build
  the part first.

## Fits

- The goal of the report comes first. The fit text gives the clearances by
  process and material, the fastener sizes and the TPU fits.
- A bought part keeps its true size; the printed part carries the clearance.
  Between two printed parts, the one that receives the other carries it. A
  TPU part carries its fit, a grip too, and is sized after the rigid part.
- Every overlap that a change makes, or makes deeper, fails the check unless
  `<fits>` declares it as `grip` or `press`. A declared fit must measure
  within 0.05 mm of its amount; a clearance fit must not overlap.

## When to give up

`<cannot>why</cannot>` when the entry asks for what no list can do, or a part
it names is missing. The command may ask once more for another way.
</resolve_guide>

<syntax_reference>
# List Syntax

A list is a Markdown file (`.md` or `.txt`) made of headers and bullet
properties. Headers give the structure, bullets give the values, and the
plugin turns each part into geometry.

If you want the steps without the reasons, read the
[quickstart](syntax_quickstart.md). If you know the feature and want one fact,
read the [cheatsheet](syntax_cheatsheet.md).

## Structure

Headers give the structure and bullets give the values:

```text
# Document                 settings for the whole list: units, tolerance, file name, layers
# Element: <Type>          one operation applied across the parts below it
- key: value               a default for every part in the element
## <Name>                  a header: a part, or a container for deeper headers
### <Name>                 a header nested under the one above it
#### group:<identifier>    a part that joins the group with that identifier
- key: value               a property of the header above it
  - key: value             a nested line, read by the property above it
- select: <target>         a step: select the objects the target names
- deselect: <target>       a step: take them out of the selection
- actions: <step>          a step that acts on what is selected
- value: <input>           the input of the step above it
```

- A level 1 header starts an **element**. The word after `Element:` is the
  element type (see [Element types](#element-types)). `# BooleanDifference`
  without the `Element:` prefix also works.
- `# Document` is not an element: its lines hold the units, the tolerance, the
  file name of the model and the layers of the whole list (see
  [Document block](#document-block)).
- Every other header names a **part**, and the name becomes the object name in
  Rhino. A header belongs under the nearest header above it with fewer `#`, at
  any depth, and a level may be skipped.
- A header with any deeper header under it is a **container**: it labels the
  headers nested below it and is never built itself. Its properties are
  defaults for every part nested under it, at every level (see
  [Shared values](#shared-values)).
- A header of the form `group:<identifier>` starts a grouped part, named after
  the nearest header above it that is not a group. All grouped parts with the
  same identifier are treated as one selection: cutters are applied together,
  and surviving objects are put in a Rhino group with that name.
- Properties written between `# Element:` and the first header below it are
  defaults for every part in the element.
- A header written again later in the list reuses it (see
  [Reusing headers](#reusing-headers)).
- A header whose own lines hold **steps** is a **sequence**: instead of building
  a shape, it runs its steps in order on what is selected, the way a person
  selects objects in Rhino and runs a command on them (see [Steps](#steps)).
- Property bullets may use `-`, `*` or `+`; lists written by the plugin use
  `-`. Keys are case-insensitive and ignore spaces and underscores, so
  `LayerName`, `layer name` and `layer_name` are the same key.
- A property can carry **nested lines**, indented under it. `filletEdge`,
  `chamferEdge`, `points`, `positions`, `radius` and `LayerName` read their
  nested lines (see [Fillet edges](#fillet-edges),
  [Outlines from points](#outlines-from-points),
  [Several places](#several-places), [Pipes](#pipes) and
  [Nested layers](#nested-layers)). Under any other property, nested lines are
  read as ordinary properties of the part, so uneven indentation does no harm.

Lines starting with `()->`, `()=>` or `<!--` are comments, and an HTML comment
may span several lines. Block quotes (`> note`) and thematic breaks (`---`) are
skipped without comment, so notes can sit between parts. Code fence lines are
ignored, so a list pasted inside a fenced block still runs. An empty value,
`null` or `none` clears a value set by a header above (see
[Empty values](#empty-values)).

## Document block

A `# Document` block holds settings for the whole list. It is usually written
first:

```markdown
# Document

- units: mm
- tolerance: 0.01
- FileName: bracket
- layers:
  - Shop: #808080
    - Plate: #0000bf
    - Fixtures
      - Clamp (left): 200, 200, 200
```

| Line | Meaning |
| --- | --- |
| `units` | The unit of every number written without one: `in`, `inch`, `inches`, `mm`, `millimeters`, `cm`, `m`, `ft` or `feet`. Without it, plain numbers are in the units of the open document. The document's unit system is never changed. |
| `tolerance` | The absolute tolerance the run works at, for booleans, joins, caps, fillets, pipes and loops, in place of the document's. It is a length: it takes a unit, and a plain number is in the list's units. The document's own setting is not changed; the command line says which tolerance the run used when it differs. |
| `FileName` | The name of the Rhino model the list builds. `bracket` and `bracket.3dm` both name `bracket.3dm`. The line builds nothing and changes nothing that is built: it says under which name the model is to be saved (see [The model's file name](#the-models-file-name)). |
| `layers` | A tree of nested bullets, one layer each, made before anything is built, parents first, in the order written. |

- A layer line is a name, optionally followed by a colon and a color in any form
  `LayerColor` accepts (see [Colors](#colors)). When the text before the colon
  holds characters a key cannot, such as parentheses, the line splits at its last
  colon when what follows reads as a color, and is all name when it does not.
  Quotes around a name are dropped, and `Parent::Child` on one line is the same
  as nesting the child under its parent.
- A written color is applied also to a layer that exists already, so the block
  is how a parent layer gets its color. A line without a color leaves an
  existing layer's color alone. A part's `LayerColor` never recolors a declared
  layer.
- A part's `LayerName` finds a declared layer by its path, as it finds any
  layer.
- A list may hold only a document block, to make layers without building
  anything.
- A second `# Document` block continues the first, and its lines win; an info
  line says so. A line the block does not know is kept and reported with an
  info line, like an unknown property.
- A tolerance of zero or less, or one that cannot be read, warns and the
  document's tolerance is used. An unknown unit warns and leaves plain numbers
  in the document's units.

### The model's file name

`FileName` names the Rhino model the list builds. It does not build or change
anything by itself; it is read by what saves the model.

- The key is read like every key of the block: `FileName`, `filename`,
  `file-name`, `file name` and `file_name` are one key.
- A value that ends in `.3dm`, in any letter case, is kept as written. Any
  other value gets `.3dm` added, so `bracket` and `bracket.3dm` both name
  `bracket.3dm`. Only `.3dm` is recognized: `bracket.v2` names
  `bracket.v2.3dm`.
- One pair of quotes around the value is dropped: `"steel bracket"` names
  `steel bracket.3dm`.
- The value may have a folder in front, relative or full, with either slash,
  as in `models/bracket`. The folder is kept as written.
- A later line wins, and an empty value drops what an earlier line said.
- A value that cannot be a file name warns, and the list runs as if the line
  were not written. That is a value with nothing in front of `.3dm`, one with
  a character a file name cannot hold (`<`, `>`, `"`, `|`, `?`, `*`, or `:`
  anywhere but after a drive letter), and a name Windows keeps for a device,
  such as `CON` or `NUL`.
- The line belongs to the block. Under a header it warns and is not used.

Two things read the name. In Rhino, a run that a person starts offers Save As
under it when the open model is another file (see
[Usage](usage.md#saving-under-the-lists-file-name)). From a terminal,
`listModeling --run` saves the model under it (see
[Command Line](command-line.md#the-name-of-the-model)).

## Shared values

A value written on a container reaches every part nested under it, however
deep. The nearest header wins: a part's own line beats its container, and a
container beats the container above it. Under one header, a later line beats
an earlier one.

```markdown
# Element: BooleanDifference

- LayerName: Shop::Plate

## Plate

- width: 10
- height: 6
- depth: 1

## Pockets

- actions: subtract
- shape: square
- width: 1

### Foot Pocket

- z-position: 0
- depth: .25

#### group:feet

- position: -4, -2

#### group:feet

- position: 4, 2

#### group:feet

- position: 4, -2

#### group:feet

- position: -4, 2
```

Every part of this element is on `Shop::Plate`. The four foot pockets are 1 by 1
squares cut .25 deep into the underside of the plate: the action and the square
come from `Pockets`, the `z-position` and the depth from `Foot Pocket`, and only
the position is each part's own.

### Empty values

A property with nothing after it, or with `null` or `none`, clears what the
headers above it said about that key:

```markdown
## Pockets

- actions: subtract
- width: 1

### Spacer

- actions:
- height: 1
- depth: .25
```

`Spacer` is a plain extruded block, not a cutter. Where a part is first
written, a cleared value goes back to the element's default, or to the built-in
default when the element sets none. In a part built again somewhere else, the
value of its new place shows through instead (see
[Where a rebuilt part's values come from](#where-a-rebuilt-parts-values-come-from)).

## Reusing headers

A header can be written again later in the list, in the same element or in a
later one, to build its parts again or to change its values:

| Written again as | Name seen before as | Meaning |
| --- | --- | --- |
| a header with deeper headers under it | a container | Continues that container. Lines under it are added to the container's, and only the headers listed under it here are built. |
| a header with lines but no deeper headers | a container | Changes the container's values from that line on. Nothing is built here, and an info line says so. |
| a header with nothing under it | a part | Builds that part again. |
| a header with nothing under it | a container | Builds every part of that container again. |
| a header with lines under it | a part | A new part that happens to share the name, as always. |

- Names match regardless of case, extra spaces and header level. When several
  headers share a name, the latest one is reused.
- A change applies from that line on. Parts built earlier keep the values they
  were built with.
- `group:` headers are never matched by name; group references rebuild them.

### Group references

`group:<identifier>[*]` builds every part of that group written before this
line again, and `group:<identifier>[n]` builds one of them, counting from 0 in
the order they were written:

```markdown
#### group:feet[*]

#### group:feet[2]

- depth: .5
```

Lines under a reference apply to that rebuilt part only and win over every
other value. A rebuilt grouped part keeps its group, so it joins the Rhino group
of that name. An unknown group, a number past the end of the group, and
anything between the brackets other than `*` or one number are errors that
skip only that reference.

### Where a rebuilt part's values come from

A rebuilt part keeps its own values and those of the headers it was first
written under. The headers around the place it is rebuilt, and that element's
defaults, fill in only what those leave out. To let the new place decide a
value, clear it on the original container first:

```markdown
# Element: BooleanDifference

## Pockets

- actions:
- LayerName: Shop::Feet

## Feet

- actions: extrude

### Foot Pocket

#### group:feet[*]
```

Following the list under [Shared values](#shared-values), the first header
clears `subtract` on `Pockets` and moves its parts to `Shop::Feet`. `Feet` then
builds every foot pocket again as a solid: the same 1 by 1 square, .25 deep, at
the same positions. Without the cleared line, the rebuilt pockets would still
be cutters.

### What an element builds

Each part is built once per element; a second mention of the same part is
skipped with an info line. When an element rebuilds a container with a bare
header and also references one of its groups, the reference decides which parts
of that group are built:

```markdown
### Foot Pocket

### Holder

#### group:feet[0]

#### group:feet[2]
```

Only the first and the third foot are built, although `### Foot Pocket` on its
own would build every one.

## Properties

| Key | Value | Default | Notes |
| --- | --- | --- | --- |
| `LayerName` | text, or a nested layer path | current layer | Optional on every part. Created if missing; a missing or `null` value builds on the layer that is current when the list runs. On a `select` part with no target, the layer to read; a `select` step without a value reads the nearest one above it. See [Nested layers](#nested-layers). |
| `LayerColor` | color | layer default | Only used when the layer is created. A layer the [Document block](#document-block) declares takes its color from there. See [Colors](#colors). |
| `orientation` | `top`, `bottom`, `front`, `back`, `right`, `left` (`side` = left) | `top` | Decides the axis mapping. |
| `shape` | `rectangle`, `square`, `circle`, `ellipse`, `polygon:N`, `hexagon`, `octagon`, `points`, `helix`, ... | `rectangle` | See [Shapes](#shapes). |
| `points` | pairs on one line, or one pair, `arc` or `bezier` per nested line | | An outline measured from the part's position. See [Outlines from points](#outlines-from-points). |
| `cornerRadius` | one to four numbers with optional units | | Rounds the corners of a rectangle or a square. See [Rounded corners](#rounded-corners). |
| `turns`, `pitch` | a count; a number with optional unit | | A helix's turns and its rise per turn. See [Helixes](#helixes). |
| `thread` | a thread size: `M3`, `M3x0.35`, `#4-40`, `1/4-20` | | Makes a circle part a screw thread along its depth: a threaded shank, or the cutter of a threaded hole when it subtracts. See [Threads](#threads). |
| `thread clearance` | number with optional unit | `0.3mm` on a hole, none on a shank | How much larger across a hole's thread is made, or how much smaller a shank's. See [Threads](#threads). |
| `radius` | number with optional unit, or nested stations | | One value for both plane axes; sets width and height together and implies `circle` when no shape is named. On a pipe, the pipe's radius. |
| `height` | number with optional unit | required unless `radius` is given | Along the height axis of the orientation. A square needs only one of `height` and `width`. Not used by pipes. |
| `width` | number with optional unit | required unless `radius` is given | Along the width axis. Not used by pipes. |
| `depth` | number with optional unit, or `through` | required for `extrude` | Extrusion distance along the depth axis; a negative depth extrudes the other way. `through` cuts through the element's kept solids (see [Through cuts](#through-cuts)). `distance`, `length` and `thickness` mean the same. |
| `position` | two numbers, comma separated | `0, 0` | Center of the profile on the orientation plane. A third value sets `offset`. |
| `positions` | pairs on one line, or one pair per nested line | | One copy of the part at each place, in place of `position`. See [Several places](#several-places). |
| `offset` | number with optional unit | `0` | Optional start along the depth axis. |
| `x-position`, `y-position`, `z-position` | number with optional unit | | One world coordinate of the profile, whatever the orientation. See [World coordinates](#world-coordinates). |
| `filletEdge` | nested `select` and `radius` lines | | Rounds edges of an extruded part or of the solids a select part reads. See [Fillet edges](#fillet-edges). |
| `chamferEdge` | nested `select` and `distance` lines | | Bevels edges the same way. See [Chamfers](#chamfers). |
| `curve` | a part name or an object name | | The curve a pipe follows. See [Pipes](#pipes). |
| `Import` | the path of a file | | Places that file as a block, in place of building a shape. With `actions: select`, reads a Rhino model's solids for the element to cut. See [Import](#import). |
| `rotation` | a number of degrees | `0` | Spins an import about its depth axis. Read on an import only. See [Import](#import). |
| `actions` | `extrude`, `curve`, `pipe`, `revolve` or `select`, then `subtract`, `union` or `inlay`; or step words | `extrude` | See [Actions](#actions). The step words (`select`, `deselect`, `deselectAll`, `offset`, `extrude`, `booleanDifference`, `copy`, `paste`, `changeLayer`, `delete`) run as steps; see [Steps](#steps). |
| `select` | a target, or nothing | | A step that adds the objects a target names to the selection. Alone under a header, it makes a select part. See [Targets](#targets). |
| `deselect` | a target | | A step that takes the objects a target names out of the selection. |
| `value` | a number, a layer or a target | | The input of the step above it, the one Rhino would ask for. See [Steps](#steps). |

### Units

Write a unit directly after the number: `.84in`, `10 mm`, `2cm`, `1.5m`,
`3ft`. A number without a unit is in the model's units, or in the units the
[Document block](#document-block) names. Recognized units are inches,
millimeters, centimeters, meters and feet. Values are converted to the model
units of the open document, so one list works in a millimeter file and an inch
file alike.

### Arithmetic

Any number can be written as arithmetic with `+`, `-`, `*`, `/` and
parentheses. A unit may follow any number or a closing parenthesis, and it
names the unit of the whole value:

```markdown
- radius: 1.25in/2
- width: (40 + 2.5)mm
- position: 10/4, -(3 - 1)
```

- One value uses one unit: `1in + 2mm` is an error.
- Multiplying two lengths gives an area, and dividing one length by another
  gives a ratio. Neither is a length, so both are errors. `2in * 3` and
  `2in / 4` are fine.
- Division by zero is an error.
- Lists written by the plugin carry the result, so `1.25in/2` is written back
  as `0.625in`.
- In a `position`, separate the values with commas when the arithmetic has
  spaces in it.
- Text in parentheses followed by `->` is a shorthand annotation and is
  dropped, so keep `->` out of a value that uses parentheses.

### Orientation and axes

The orientation names the face the profile is drawn on. Height, width and
depth follow the axes of that face, and position is read on that face:

| Orientation | Width axis | Height axis | Depth axis | Position means |
| --- | --- | --- | --- | --- |
| `top` | X | Y | +Z | x, y |
| `bottom` | X | Y | -Z | x, y |
| `front` | X | Z | +Y | x, z |
| `back` | X | Z | -Y | x, z |
| `right` | Y | Z | +X | y, z |
| `left` / `side` | Y | Z | -X | y, z |

The profile is centered on the position, drawn at zero along the depth axis
(or at `offset` when given), and extruded `depth` along the depth axis in the
direction shown. A `bottom` part therefore grows downward from the XY plane. A
negative `depth` extrudes the other way from the same profile, so a pocket can
be cut down from a top face:

```markdown
- orientation: top
- z-position: 1
- depth: -.1
```

### World coordinates

`x-position`, `y-position` and `z-position` set one world coordinate of the
profile, whatever the orientation. Each one lands on the profile's center or on
the plane the profile is drawn on:

| Orientation | `x-position` sets | `y-position` sets | `z-position` sets |
| --- | --- | --- | --- |
| `top`, `bottom` | the center | the center | the profile plane |
| `front`, `back` | the center | the profile plane | the center |
| `right`, `left` / `side` | the profile plane | the center | the center |

`z-position: 1` on a `bottom` part draws the profile at z = 1 and extrudes it
down from there; on a `front` part it puts the center of the profile at z = 1.

These lines and `position` or `offset` write the same coordinates, so the usual
rule decides between them: the line nearest the part wins, and under one header
the later line wins. A `z-position` on a container is therefore overridden by a
third `position` value on a part below it. Lists written by the plugin carry the
result as `position` and `offset`.

### Shapes

| Shape | Uses `width` as | Uses `height` as |
| --- | --- | --- |
| `rectangle` (default) | full width | full height |
| `square` | side length | side length when `width` is not written |
| `circle` | radius | ignored (write the same value, or use `radius`) |
| `ellipse` | radius along the width axis | radius along the height axis |
| `polygon:N` | radius of the circle the polygon is inscribed in | ignored |
| `points` | not used | not used |
| `helix` | radius (write `radius`) | not used |

Circles and polygons are easier to write with `radius`, which fills width and
height with one value relative to the orientation plane:

```markdown
- shape: circle
- radius: .05in
```

Writing `radius` without a `shape` line makes the part a circle. A `radius`
followed by `shape: hexagon` gives a hexagon inscribed in that radius. Word
shapes `triangle`, `pentagon`, `hexagon` and `octagon` set the side count for
you.

A `square` needs one side, written as `width` or as `height`. When both are
written and differ, the run warns and uses the width. `box` and `rect` are
other names for `rectangle`.

### Outlines from points

`points` draws the profile from the places written, so a part can take any
outline made of straight lines, arcs and curves:

```markdown
## Bracket

- orientation: top
- points:
  - 0, 0
  - 40, 0
  - 40, 10
  - arc: 37, 17, 30, 20
  - 0, 20
- depth: 5
```

Short polygons fit on one line: `- points: (0, 0), (40, 0), (40, 20), (0, 20)`.

- A `points` line gives the part the shape `points`; writing `shape: points` is
  allowed but not needed. Width, height and radius are not used.
- Each pair is a place on the profile plane, in the two axes `position` uses
  for the orientation, measured from the part's position. With no position they
  are world coordinates on that plane. Numbers take units and arithmetic.
- A plain pair is a straight line from the point before it.
  `arc: mx, my, ex, ey` is a circular arc from the point before it through
  (mx, my) to (ex, ey). `bezier: ax, ay, bx, by, ex, ey` is a cubic Bezier
  curve from the point before it with control points a and b, ending at e. The
  first line is a plain pair.
- The outline closes itself with a straight line back to the first point. A
  last point that repeats the first is fine.
- An empty `points:` drops the points a header above gave.
- An outline works wherever a profile does: `extrude` with any role, `curve`,
  `revolve`, `depth: through`, edge blocks, and steps on the curve.
- The solid has one side face per segment, also where a line runs into an arc
  without a kink, so edge blocks can name each segment's edge.
- Fewer than three points and no arc or curve, a line that cannot be read, an
  arc whose three points lie on one line, and an outline that starts with an
  arc are errors that skip the part. An outline that crosses itself cannot be
  capped, which the run reports as a solid it could not build.

### Rounded corners

`cornerRadius` rounds the corners of a `rectangle` or a `square`:

```markdown
## Pad

- height: 20
- width: 30
- depth: 2
- cornerRadius: 3, 0
```

One value rounds all four corners. Several values go corner by corner the way
CSS `border-radius` does, seen with the width axis to the right and the height
axis up:

| Value | Top left | Top right | Bottom right | Bottom left |
| --- | --- | --- | --- | --- |
| `a` | a | a | a | a |
| `a, b` | a | b | a | b |
| `a, b, c` | a | b | c | b |
| `a, b, c, d` | a | b | c | d |

`0` leaves a corner sharp, so the pad above has its top left and bottom right
corners rounded. Two radii that do not fit on the side between them warn, and
the corners stay sharp. On any other shape `cornerRadius` warns and is ignored.
A negative radius warns and leaves its corner sharp; more than four values warn
and the rest are ignored.

### Helixes

`shape: helix` is a curve that winds around the part's depth axis, for a pipe
to follow:

```markdown
## Spring Path

- orientation: top
- shape: helix
- radius: 5
- turns: 8
- pitch: 1.5
- actions: curve

## Spring

- curve: Spring Path
- radius: .4
- actions: pipe
```

- `radius` is the distance from the axis, `turns` how many turns (fractions
  allowed), `pitch` the rise per turn. `depth` may give the whole rise in place
  of `pitch`; when both are written, `pitch` wins with a warning.
- The axis is the depth axis through `position`. The curve starts on the width
  axis side of the profile plane and rises along the depth axis. A positive
  `turns` winds counter-clockwise seen from the tip of the depth axis; a
  negative one winds the other way.
- A helix is only a curve: with any action other than `curve` it is an error
  that says to write `actions: curve` and build a pipe along it. A pipe names it
  with `curve:` as it names any curve part, and a sequence can delete the path
  once the pipe is built (see [Pipes](#pipes)).
- A missing radius, turns or rise, zero turns and a zero rise are errors. A unit
  written on `turns` warns and is ignored.

### Threads

`thread` makes a circle part a screw thread along its depth axis: the outside
of a screw, or the cutter that leaves a threaded hole:

```markdown
# Element: BooleanDifference

## Block

- width: 20
- height: 20
- depth: 10

## Tapped Hole

- thread: M3
- depth: through
- actions: subtract

# Element: Boolean

## Screw

- thread: M3
- depth: 8
- position: 30, 0
```

- **Sizes.** ISO metric coarse threads from `M1.6` to `M12` (M1.6, M2, M2.5,
  M3, M3.5, M4, M5, M6, M8, M10 and M12), and any ISO size with its pitch after
  an `x`: `M3x0.35`, `M7x1`. Unified inch threads from `#0` to `1/2`: `#4-40`
  or `4-40`, `#10-32`, `1/4-20`, `1/2-13`. A size with no pitch takes the
  coarse thread (UNC); `#0` has only the fine one. `UNC` or `UNF` may follow
  the size. A pitch per inch that is neither the UNC nor the UNF one of its size
  warns and is made as written. A size the list does not know is an error that
  names the sizes it knows.
- **What it makes.** A kept or `union` part is a threaded shank. A `subtract`
  part is the cutter of a threaded hole: once subtracted, the hole has the
  thread. The thread is right-handed, with the ISO profile (60-degree flanks),
  and both ends are cut square.
- **Size and place.** The thread runs along the depth axis from the profile
  plane through `position`, for its `depth`; `through`, a negative depth and
  `positions` work as on any part. With no `radius`, the part takes the thread's
  outside radius; a `radius` that differs from it warns, and the thread is built
  from its size. The size carries its own unit, so `M3` is 3 mm in an inch
  list.
- **`thread clearance`** is how much larger across a hole's cutter is made, or
  how much smaller a shank is. Without it a hole takes 0.3 mm and a shank none.
  A printed hole for a metal screw takes 0.6 mm.
- **Not with** another shape, or with `curve`, `pipe`, `revolve`, `select` or
  `inlay`: each is an error. A `filletEdge` or `chamferEdge` on a thread warns
  and is ignored. `thread clearance` without a thread gives an info line.
- **Printing.** A thread modeled under about M5 does not print well on an FDM
  printer. There a printed part gets a heat-set insert hole or a nut pocket, and
  the bought screw is drawn with its thread.

### Colors

`LayerColor` and the layer lines of the [Document block](#document-block)
accept .NET color names with or without spaces (`Dark Blue`, `darkblue`,
`Brown`), hex triplets (`#1f2a44`, `#fa0`), and channel lists (`31, 42, 68` or
`rgb(31, 42, 68)`). A value that cannot be read produces a warning and the layer
keeps its color.

### Nested layers

A layer inside another layer can be written three ways, and all three name
the same layer, `Posts` under `Shop`:

```markdown
- LayerName: Shop::Posts

- LayerName: "Shop", "Posts"

- LayerName: Shop
  - Posts
```

- Every level is created on demand. Only the last level takes the
  `LayerColor`; parents created on the way keep Rhino's default color unless
  the [Document block](#document-block) declares them with a color.
- A plain name with no path finds a layer of that name wherever it sits.
- Quotes split levels only when the value is nothing but quoted names and
  commas, so `Bolts, spare` is still one layer with a comma in its name.
- Nested bullets can go several levels deep. Two nested names at the same
  level produce a warning, and the first one is used.
- Lists written by the plugin use the quoted form.

### Actions

`actions` is one or two words: how the part is made, then what its solid does
in the element.

| Word | Kind | Effect |
| --- | --- | --- |
| `extrude` | made by | The profile extruded along the depth axis. The default. |
| `curve` | made by | Only the profile curve; `depth` is not needed. |
| `pipe` | made by | A round tube along a curve. See [Pipes](#pipes). |
| `revolve` | made by | The outline turned a full turn around the depth axis. See [Revolve](#revolve). |
| `select` | made by | The objects already in the model that it names, or those on its layer. See [Editing solids already in the model](#editing-solids-already-in-the-model). |
| `subtract` | role | The solid cuts into every kept solid it reaches in the element and is consumed. |
| `union` | role | The solid merges into the kept solids. |
| `inlay` | role | The solid cuts into every kept solid it reaches, then stays as its own object. See [Inlays](#inlays). |

The same `actions` key also runs **steps** on what is selected, such as
`offset`, `copy` or `delete`. A header whose own lines hold steps is a sequence
rather than a part; see [Steps](#steps).

A part with no role is kept as it is. A role on its own means an extruded
part: `subtract` is the same as `extrude, subtract`. `pipe, subtract` cuts a
groove along a curve:

```markdown
- curve: Ring
- radius: .1
- actions: pipe, subtract
```

A curve cannot cut or merge, so `curve, subtract` produces a warning and keeps
the curve. Two words of the same kind produce a warning and the first one is
used. `surface` is accepted and treated as `curve` for now, with a warning, so
the surface step can be done by hand.

A cutter that reaches none of the element's kept solids cuts nothing. It
produces a warning and is left in the model, so a cutter in the wrong place is
easy to find.

When the cut of a kept solid with all the cutters that reach it fails, also on
the retry with longer cutters, the cutters cut one at a time, in list order,
each with its own retry. A cutter that fails alone is named in a warning and
added to the model for manual work, while the others still cut. Only when every
single cut fails is the solid kept as it was, with its cutters added beside it.

### Revolve

`revolve` turns an outline from `points` a full turn around the part's depth
axis:

```markdown
## Knob

- orientation: top
- position: 10, 10
- points: (0, 0), (6, 0), (6, 2), (4, 8), (0, 8)
- actions: revolve
```

- The first number of each pair is the distance from the axis and is never
  negative; the second is the distance along the axis, counted from the profile
  plane, so `offset` or the world coordinate along the depth axis moves the
  whole solid.
- The axis is the part's depth axis through its `position`: Z for `top` and
  `bottom`, Y for `front` and `back`, X for `right` and `left`. `bottom`,
  `back` and `left` count the second number the other way, as their depth does.
- Segments that lie on the axis are left out, and every other segment gives one
  face: a line square to the axis a flat ring, a line along it a cylinder, a
  slanted line a cone, an arc a sphere or a torus.
- `depth`, `width` and `height` are not used. A role may follow: `revolve,
  subtract` cuts with the revolved solid, `revolve, inlay` inlays it.
- A revolve without `points`, a negative distance from the axis (control points
  included), and an outline that does not close into a solid are errors. Edge
  blocks on a revolved part warn and are ignored.

### Inlays

`inlay` is a role, written after the generator: `actions: extrude, inlay`. The
part cuts every kept solid of its element that it reaches, as `subtract` does,
and is then added to the model as its own object, on its own layer, as it was
written:

```markdown
# Element: BooleanDifference

## Plate

- LayerName: Shop::Plate
- height: 4
- width: 6
- depth: 1

## Stripe

- LayerName: Shop::Stripe
- height: .5
- width: 5
- depth: -.1
- z-position: 1
- actions: extrude, inlay
```

The plate gets a pocket of the stripe's shape and the stripe fills it. An inlay
cannot be `depth: through`, because it stays as it is written. One that reaches
no kept solid warns as a cutter does and is still added.

### Several places

`positions` builds one copy of a part at each place, in order:

```markdown
## Posts

- orientation: top
- radius: 2
- depth: 10
- positions:
  - 10, 10
  - 30, 10
  - 50, 10
```

A short list fits on one line: `- positions: (10, 10), (30, 10), (50, 10)`.

- Each pair is read like `position`. When a part has `positions`, they stand in
  for its `position`; the `x-position`, `y-position` and `z-position` lines
  still give the coordinate along the depth axis for every copy.
- Each copy is its own object. The header owns them in order, so `Posts[2]` is
  the third (see [Targets](#targets)), and all join the part's group.
- `positions` works for kept parts, cutters, inlays, revolved parts and curves.
  A pipe that names a curve part with copies follows the first. On a `select`
  part, a pipe or a sequence it warns and is ignored.
- An empty `positions:` drops the places a header above gave. Copies that differ
  along the depth axis are written as children of one header, each with its own
  `offset`.

### Through cuts

`depth: through` on a subtract part makes the cutter run all the way through
the kept solids of its element:

```markdown
## Screw Hole

- shape: circle
- radius: .2
- depth: through
- position: 4, 2
- actions: subtract
```

- The cutter spans the full extent of the element's kept solids along its depth
  axis, measured after the union step, with a small margin at each end. Its own
  `offset` or depth-axis coordinate is ignored; its position on the profile
  plane is used as usual.
- `through` applies to subtract parts only. On any other part it is an error.
- An element with no kept solid to go through reports an error for the cutter.
- A `filletEdge` on a through cutter would round edges outside the solid, so it
  produces a warning and is ignored.

### Editing solids already in the model

A `select` part takes objects already in the model as kept solids of its
element, so a list can cut into or add onto a model drawn by hand. It finds
them by layer, by the header that built them, or by object name:

```markdown
# Element: BooleanDifference

## Plate

- LayerName: Shop::Plate
- actions: select

## Screw Hole

- shape: circle
- radius: .2
- depth: through
- position: 4, 2
- actions: subtract
```

A header is a select part when its only step is one `select`, written in any
of three forms:

| Written as | Selects |
| --- | --- |
| `- LayerName: Shop::Plate` and `- actions: select` | every object on that layer |
| `- select: Plate` | what the target names (see [Targets](#targets)) |
| `- actions: select` alone | the objects named after the header itself |

- With a `LayerName` and no target, it reads every object on exactly that
  layer, not on its sublayers, that a person could select: visible, unlocked,
  and on a visible, unlocked layer. That layer is never created; a missing
  layer, or one with nothing on it, is an error.
- A written target always wins over a `LayerName`, so a select part in an
  element whose defaults name a layer can still select by header.
- With neither, it selects by its own name: every object an earlier header of
  the run built under that name, or else every object in the model with that
  object name. List Modeling names each object after its header, so this finds
  what an earlier run built. Nothing found is an error.
- Any kind of object can be selected. Its closed solids, box and extrusion
  objects included, become kept solids of the element; everything found also
  joins the run's selection, so a sequence after it can act on it (see
  [Steps](#steps)).
- Dimensions, shape and position are not used; writing them gives an info
  line.
- Solids are edited in place. The result replaces each object and keeps its
  id, name, layer and color. An object the element does not change is left as
  it is, and so is one whose boolean fails. When a cut splits a solid in two,
  the second piece is added beside it with the same attributes.
- The run is still one undo step. Running the list again edits the solids
  again.
- For now a selected solid is always kept: `select, subtract` and
  `select, union` are errors, and so is `select` in a `BooleanUnion` or surface
  element. A `union` part in the same element merges into the selected solid.
- A select part may hold `filletEdge` and `chamferEdge` blocks. They round or
  bevel each solid it reads before the element's booleans, which is how an edge
  a cut made is reached (see [Edges of a selected solid](#edges-of-a-selected-solid)).

## Steps

A header can hold **steps**: actions that run in order on what is selected,
the way a person works in Rhino by selecting objects, running a command and
typing the value it asks for. Such a header is a **sequence**. It builds
nothing from its own shape; its steps act on the selection.

```markdown
# Element: Boolean

## Guide

- shape: circle
- radius: 2
- actions: curve

## Guide Ring

- select: Guide
- actions: offset
- value: .5
```

`Guide` is a part that builds a circle. `Guide Ring` is a sequence: it selects
that circle and offsets it by .5, which adds a second circle of radius 2.5
named `Guide Ring`.

### Step words

Step words are written on `actions` lines, one word per line or several on one
line separated by commas. They match without regard to case, spaces, hyphens
and underscores, so `changeLayer`, `ChangeLayer` and `change layer` are one
word.

| Step | Other names | `value` |
| --- | --- | --- |
| `select` | | a target, optional (see [Targets](#targets)) |
| `deselect` | | a target |
| `deselectAll` | `selNone` | none |
| `offset` | | a distance |
| `extrude` | | a distance, optional when the header has a `depth` |
| `booleanDifference` | | a target: the solids to cut with |
| `copy` | | none |
| `paste` | | none |
| `changeLayer` | `setLayer` | a layer, written as for `LayerName` |
| `delete` | | none |

`difference` and `cut` already mean `subtract`, so `booleanDifference` has no
shorter name.

### `value`

A `value` line is the input of the nearest step above it under the same
header, the one Rhino would ask for when the command runs: a number, a layer
or the objects to use.

- `- select: Plate` is short for `- actions: select` followed by
  `- value: Plate`, and the same goes for `deselect`.
- Numbers take units and arithmetic like every other number.
- A `value` with no step above it, or under a step that takes none, produces a
  warning and is ignored.
- A step that needs a value and has none, a distance that cannot be read or is
  zero, and `depth: through` with an `extrude` step are errors.

### Sequences

A header with no deeper header under it is read from its own lines. It is a
sequence when they hold any of these:

- two or more `actions` lines with a value;
- a word that exists only as a step: every step word except `select` and
  `extrude`;
- a `deselect` line;
- a `select` line beside an `actions` line, or a second `select` line;
- a `value` under a step other than `select`.

Otherwise a lone `select` makes the header a select part (see
[Editing solids already in the model](#editing-solids-already-in-the-model)),
and anything else is a part, as always. A single `actions: extrude` line is
still an extruded part.

- Steps run where they are written and are never passed down. A `select`,
  `deselect` or `value` line or a step word on a container, in an element's
  defaults or under a group reference produces one warning and is ignored. A
  role such as `actions: subtract` on a container still reaches its parts.
- A sequence does not use a shape, dimensions or a position; writing them
  gives an info line. `depth` is read by `extrude`, and `orientation` by
  `extrude` and `offset`.
- A word that builds a part (`curve`, `pipe`, `subtract`, `union`,
  `surface`) cannot be a step in a sequence; it is an error.
- An action word that cannot be read produces a warning, with the closest
  known word when one is near (`deselctAll` suggests `deselectAll`). In a
  sequence it also stops the whole header, because skipping only that step
  would leave the selection in a state the list did not ask for.
- A sequence header written again with nothing under it runs the sequence
  again.

### The selection

- Each run keeps its own selection. It starts empty, whatever is selected in
  the viewport, so the same list always does the same thing.
- `select` adds to it, `deselect` takes out of it, and `deselectAll` empties
  it. A select part adds what it finds.
- It is emptied at every `# Element:` header, and so is what `copy`
  remembered. Inside an element it carries from header to header, so one
  header can select and the next one act.
- When a list used `select`, `deselect` or `deselectAll` anywhere, the
  viewport shows the run's selection when the run ends. A list without them
  leaves the viewport's selection alone.

An element first builds its parts and select parts, booleans included. Then
its sequences run, top to bottom. A sequence therefore sees the element's parts
in their final state, wherever it is written in the element, and cannot reach
an object that a later element builds.

### What each step does

| Step | Acts on | Effect | Selection after |
| --- | --- | --- | --- |
| `select`, `deselect`, `deselectAll` | | change the selection | as named |
| `offset` | selected curves | A new curve beside each, at the distance. The originals stay. | the new curves |
| `extrude` | selected closed planar curves | The curves become solids and are removed. A closed curve inside another makes a hole, so two circles give a ring. | the solids |
| `booleanDifference` | selected closed solids | Each is cut by the target's closed solids. A cut solid keeps its object id; the cutters are removed. | the cut solids |
| `copy` | the selection | Remembers it. Nothing in the model changes, and the computer's clipboard is not used. | unchanged |
| `paste` | what `copy` remembered | A copy of each object in the same place, with the same name, layer and attributes. | the copies |
| `changeLayer` | the selection | Moves it to the layer, creating the layer when needed; the header's `LayerColor` colors a layer created this way. | unchanged |
| `delete` | the selection | Removes it from the model. | empty |

- **Offset direction.** A closed curve grows for a positive distance and
  shrinks for a negative one. An open curve moves to its left for a positive
  distance, as seen from the side its orientation faces (the Top view for
  `top`), and to its right for a negative one. Corners stay sharp. A curve
  that is not planar is an error.
- **Where new objects go.** An offset curve takes the attributes of the curve
  it came from and the name of the step's header. An extruded solid takes the
  attributes of the first curve of its region. When the sequence has a
  `LayerName`, either one goes to that layer instead. New objects start
  outside the Rhino groups of the objects they came from.
- **Extrude.** The direction is the depth axis of the header's orientation when
  the curves' plane is perpendicular to it, otherwise the plane's normal; a
  negative distance goes the other way. The distance is the step's value, or
  the header's `depth`. An open curve, a curve that is not planar, and curves
  that touch or cross so that they enclose no region are errors. Rhino's own
  ExtrudeCrv keeps the curves; here they become the solid, as every other
  `extrude` in a list does.
- **Boolean difference.** Each selected solid is cut by the cutters whose
  bounding boxes reach it. An object that is both selected and a cutter is a
  cutter. A result in several pieces replaces the solid with the first piece
  and adds the others beside it. A cutter that reaches no selected solid stays
  in the model with a warning. A cut that fails is tried once more at a tenth
  of the model's absolute tolerance; when it fails again, nothing changes and
  the header stops with an error.
- **Objects a step cannot use.** A step uses the selected objects it can work
  with and warns once about the others (`offset needs curves; 2 selected
  objects that are not curves are left alone.`). With none it can work with,
  or with nothing selected, it is an error. The same goes for `copy`,
  `changeLayer` and `delete` with nothing selected, and for `paste` with
  nothing copied.
- **Stopping.** A step that reports an error stops its header. Steps already
  done stay done, and the rest of the list still runs.
- Steps do not give the thin-part warning: their solids have no dimensions in
  the list.

### What a header owns

The run keeps which objects belong to which header, so a later step can name
them:

- An object a part builds belongs to the part's name and to the name of every
  header above it, so a container's name reaches everything built under it. A
  grouped part also belongs to `group:<identifier>`.
- A select part owns what it found, without taking it from the header that
  built it.
- An offset curve belongs to the step's header. A pasted copy belongs to the
  headers of its original and comes after it, so `Stripe[0]` is the older one.
  An extruded solid belongs to the headers of the first curve of its region,
  and an extra piece of a cut to those of the solid it came from.
- An object replaced in place keeps its id, so nothing changes hands. A removed
  object leaves every header, the selection and what `copy` remembered.
- Within a header, objects are in the order they were made, which is what an
  index counts.

### A sequence in a list

[examples/inlaid-stripe.md](https://github.com/jhauga/rhino3d-list-modeling/blob/main/examples/inlaid-stripe.md) inlays a stripe in
the flat top of a knob. Its parts build a filleted knob, a plain block for the
stripe, and one circle:

```markdown
## Trim

- LayerName: Shop::Guides

### Trim Inner

- shape: circle
- radius: 1.5
- z-position: 2
- actions: curve

### Trim Outer

- select: Trim Inner
- actions: offset
- value: 1
```

`Trim Outer` offsets the circle outward, so the container `Trim` now owns two
circles. The next sequence turns them into one ring:

```markdown
## Make Ring

- actions: deselectAll
- select: Trim
- actions: extrude
- depth: 2
```

The last one cuts the block round with the ring, keeps a copy of the result,
and cuts the knob with the original, which leaves a recess the copy fits into:

```markdown
## Inlay

- actions: deselectAll
- select: Stripe
- actions: booleanDifference
- value: Trim
- actions: copy
- actions: paste
- actions: deselectAll
- select: Knob
- actions: booleanDifference
- value: Stripe[0]
```

The curves, the ring and one copy of the stripe are used up, so the run adds
two objects: the knob with its recess and the stripe sitting in it.

## Targets

A target names objects. `select`, `deselect` and the value of
`booleanDifference` take one.

| Written as | Means |
| --- | --- |
| `Stripe` | every object the header `Stripe` owns; for a container, every object owned by the headers under it |
| `Stripe[1]` | one of them, counting from 0 in the order the list made them |
| `Stripe[*]` | the same as `Stripe` |
| `group:feet`, `group:feet[2]` | the objects of that group identifier, or one of them |
| `Shop::Plate` or `"Shop", "Plate"` | every object on that layer |

A target is looked up when the list runs, in this order, and the first place
that has anything wins:

1. the headers of this run, matched the way header names always are;
2. objects already in the model whose object name is that text;
3. a layer with that name or path, read like `LayerName`; a plain name finds a
   layer of that name wherever it sits.

- In the model only objects a person could select count: visible, unlocked,
  and on a visible, unlocked layer. Any kind of object counts, not only
  solids.
- A group target that the run did not build reads a Rhino group of that name
  in the model.
- Nothing found is an error that stops the header. So is an index past the
  end, and anything between the brackets other than `*` or one number.
- Objects found in the model by name or by layer come in Rhino's own order, so
  an index is dependable only for objects the same run built.
- A `select` without a value reads the layer of the nearest `LayerName` line
  above it under the same header, or failing that the `LayerName` the header
  inherits. With no `LayerName` at all, it selects by the header's own name.
  A `deselect` without a value reads the `LayerName` the same way, and with
  none it is an error.
- A target that is written always wins over a `LayerName`.
- A container is selected with `select: <its name>` from another header,
  because a container's name written again with lines under it changes the
  container's values (see [Reusing headers](#reusing-headers)).
- Running a list with steps a second time can reach what the first run built:
  a layer target finds everything on the layer, and a name that no header of
  the new run owns finds the objects of that name in the model.

## Fillet edges

`filletEdge` rounds edges of an extruded part. Each `select` line picks edge
loops, and the `radius` line after it gives their radius:

```markdown
## Post

- shape: circle
- radius: 1
- depth: 4
- filletEdge:
  - select: 1
  - radius: .25
- actions: extrude
```

A **loop** is the set of edges lying in one plane across the solid: one round
edge on a cylinder, four edges on a box. A plain `select` counts loops along
the part's own depth: `0` is the loop on the profile plane, at `offset`, and
`1` is the loop at the end of the depth. The post above has its top rim
rounded; `select: 0, 1` would round both rims.

`radius` takes one entry per selected loop, in the same order. Fewer entries
than loops means the last one repeats, so `radius: .25` rounds every selected
loop alike:

```markdown
- filletEdge:
  - select: 0, 1
  - radius: .5, .25
```

### Edge by edge

A bracketed entry gives a loop's edges different radii. Edges are read
clockwise from the top: top, right, bottom, left, looking at the profile with
width to the right and height up. On a four-edge loop the values expand the
way CSS margins do:

| Entry | Top | Right | Bottom | Left |
| --- | --- | --- | --- | --- |
| `[a]` or `a` | a | a | a | a |
| `[a, b]` | a | b | a | b |
| `[a, b, c]` | a | b | c | b |
| `[a, b, c, d]` | a | b | c | d |

```markdown
## Plate

- height: 4
- width: 6
- depth: 1
- filletEdge:
  - select: 0, 1
  - radius: .1, [.5, .25]
- actions: extrude
```

The plate's bottom loop is rounded `.1` all around. On its top loop the two
edges along the width get `.5` and the two along the height get `.25`. A loop
with other than four edges takes the values in clockwise order, repeating the
list. Clockwise is measured by the middle of each edge around the middle of the
loop, so on an outline from points the order starts at the edge nearest the
top and goes round.

Inside a bracketed list, `0` leaves its edge as it is:

```markdown
- filletEdge:
  - select: 1
  - radius: [.5, 0, .5, 0]
```

rounds the two edges along the width and leaves the other two sharp. A plain
`0` for a whole loop is still a warning, since it rounds nothing.

### Face groups

`select: top`, `select: front` and `select: right` open a group that counts
loops along a world axis instead of along the part's depth. Inside the group,
`0` is the loop at the lowest coordinate on that axis and `1` the highest, and
edges are ordered as seen in the matching Rhino view:

| Group | Counts along | Edge order as seen in |
| --- | --- | --- |
| plain `select` | the part's depth | the profile: width right, height up |
| `top` | world Z | the Top view: X right, Y up |
| `front` | world Y | the Front view: X right, Z up |
| `right` | world X | the Right view: Y right, Z up |

`bottom`, `back` and `left` (or `side`) count along the same axes as `top`,
`front` and `right`, with `0` still the lowest loop.

Inside a group, `at: <coordinate>` picks the loop on the plane at that world
coordinate along the group's axis, in place of `0` or `1`. Several coordinates
may be written, with one radius entry per coordinate:

```markdown
- filletEdge:
  - select: top
    - at: 2.4, 2.6
    - radius: .05
```

When two selects name the same edge, the first one wins. That makes it short
to round every edge of a box:

```markdown
- filletEdge:
  - select: top
    - select: 0, 1
    - radius: .1, .2
  - select: front
    - select: 0, 1
    - radius: .05
```

The `top` group takes all eight horizontal edges, `.1` below and `.2` above.
The `front` group's loops also contain four of those edges, which keep their
radius, so it adds only the four upright edges at `.05`.

### Chamfers

`chamferEdge` bevels edges. It reads the same lines as `filletEdge`, with
`distance` in place of `radius`, and the chamfer is even: the same distance on
both faces.

```markdown
## Block

- orientation: top
- height: 10
- width: 20
- depth: 8
- chamferEdge:
  - select: 1
  - distance: [1, 0]
- filletEdge:
  - select: right
    - select: 0, 1
    - radius: [.5, .5, .5, 0, .5, .5]
```

### Several blocks

A header may hold several `filletEdge` and `chamferEdge` blocks. They are
applied in the order written, each to the solid the block before it left, so
the fillet above rounds the chamfered block. A block that fails warns and
leaves the solid as it was before that block; the blocks after it still run.

The blocks a header writes replace all the blocks it got from the headers above
it. An empty `filletEdge:` or `chamferEdge:` drops every inherited block.

### Edges of a selected solid

A select part can hold edge blocks too. They act on every closed solid the part
reads, as it stands, before the element's booleans, and the object keeps its id
and is reported as changed. This reaches edges a cut made: cut in one element,
select the solid in a later one.

```markdown
# Element: BooleanDifference

## Post

- shape: circle
- radius: 1
- depth: 4

## Groove Path

- shape: circle
- radius: 1
- offset: 2
- actions: curve

## Groove

- curve: Groove Path
- radius: .1
- actions: pipe, subtract

## Groove Cleanup

- select: Groove Path
- actions: delete

# Element: Boolean

## Groove Rims

- select: Post
- filletEdge:
  - select: top
    - at: 1.9, 2.1
    - radius: .03
```

A solid read from the model has no depth axis of its own, so its edges are
picked with face groups only; a numbered `select` there is an error.

### When fillets are applied

Edge blocks are applied to a part's own solid as soon as it is extruded, before
the element's union and subtract steps, so loop `0` and loop `1` always mean
the ends of the extrusion. A filleted cutter cuts with its rounded edges. On a
select part they are applied to the solids it reads, also before the booleans.

A radius or distance too large for the edges around it produces a warning, and
the solid is kept as it was before that block. A `filletEdge` or `chamferEdge`
on a curve, pipe or revolved part produces a warning and is ignored.

## Pipes

A pipe is a round tube along a curve. It needs only a `curve` and a `radius`:

```markdown
## Ring

- shape: circle
- radius: 3
- position: 0, 0
- actions: curve

## Tube

- curve: Ring
- radius: .25
- actions: pipe
```

- `curve` names a curve part anywhere in the list, before or after the pipe and
  in any element. When no part has that name, a curve already in the model with
  that object name is used, so a pipe can follow a curve drawn by hand. A name
  found in neither place is an error.
- Height, width, depth and position do not apply to a pipe; the curve places
  it.
- A pipe along an open curve gets flat ends, so every pipe is a closed solid
  that can be kept, merged or used as a cutter.
- The curve part stays in the model. A sequence in the same element can delete
  it; sequences run after the element's booleans, so the groove is already
  cut:

```markdown
## Rail

- shape: circle
- radius: 3
- z-position: .5
- actions: curve

## Groove

- curve: Rail
- radius: .1
- actions: pipe, subtract

## Rail Cleanup

- select: Rail
- actions: delete
```

### A radius that changes

Nested lines under `radius` set the radius at points along the curve, and the
pipe blends between them:

```markdown
- curve: Rail
- radius:
  - 0%: .25
  - 50%: .1
  - 100%: .25
- actions: pipe
```

A percentage is a distance along the curve's length. A bare number is a
parameter of the curve itself; for a circle part that is the angle in radians
from the point on its width axis, `0` to `6.2832`. A station that falls off
the curve is an error that names the curve's range. On a closed curve the
start and the end are the same point, so `0%` and `100%` need the same
radius.

A pipe whose radius is within five times the model's absolute tolerance is
still built, but booleans with it often fail. The run warns when that happens;
a finer `tolerance` in the [Document block](#document-block), or a smaller
absolute tolerance in Document Properties, solves it.

## Import

A header with an `Import` line brings a file into the model as a block (one
definition that Rhino can show many times) and places it. It builds no shape
of its own, and the type of its element does not matter:

```markdown
# Element: Boolean

## Shelf

- Import: parts/shelf.3dm
- LayerName: Assembly::Wood
- position: 0, 0
- z-position: 9

## Screws

- Import: parts/screw.stl
- orientation: front
- rotation: 90
- positions: (-30, 8), (30, 8)
```

| File | Becomes |
| --- | --- |
| `.3dm` | A block linked to the Rhino model. Rhino converts its units. |
| `.stl`, `.obj` | A block of the mesh. A mesh file has no unit: its numbers are read in the list's `units`, or in the model's units when the list names none. |
| `.step`, `.stp` | A block of the STEP file, at its own size. |
| `.md`, `.txt` | A block of what that list builds. It runs with its own `units` and `tolerance`, and may import files itself, up to eight lists inside each other. |

- **The path** is relative or full, with either slash. `~` stands for the home
  folder, and quotes around the path are dropped. A relative path starts at the
  folder of the list file; for a list run as text, such as the panel's embedded
  list, at the folder of the saved model. `Import` names a file that exists.
- **The place** is the point a profile with the same `orientation`, `position`,
  `offset` and world coordinate lines would be centered on. The center of the box
  around the file's solids, surfaces and meshes lands there. `positions` places
  one instance at each pair.
- **`orientation`** turns the file and never mirrors it. **`rotation`** then
  spins it about the depth axis, counter to the clock as seen from the tip of
  that axis:

| Orientation | The file's X goes to | Its Y goes to | Its Z goes to |
| --- | --- | --- | --- |
| `top` | +X | +Y | +Z |
| `bottom` | +X | -Y | -Z |
| `front` | +X | -Z | +Y |
| `back` | +X | +Z | -Y |
| `right` | +Y | +Z | +X |
| `left` / `side` | +Y | -Z | -X |

- **What it reads:** `LayerName` and `LayerColor`, for the layer of the
  instance, and the lines above. A shape, a size or an edge block is not used.
  `subtract`, `union` and `inlay` are ignored with a warning: an import is
  placed as it is and takes no part in the cuts of its element.
- **Like any part,** it is owned by its header: a step can select it, and
  `Screws[1]` is its second instance. One header cannot import and run steps,
  except that `actions: select` reads a model as solids (see
  [A model read as solids](#a-model-read-as-solids)).
- **The block** is named after its file. Running the list again brings that
  block up to date and adds no second one, so instances an earlier run placed
  change with it. A block of that name that no list made is left alone, and the
  new one gets a number: `screw.stl (2)`.

In a linked model, an object on a hidden layer is left out of the box. An object
that is hidden by itself still counts: a link does not carry that state.

### A model read as solids

An `Import` of a Rhino model with `actions: select` brings the model's closed
solids into the element as kept solids, in place of a block, so the other parts
of the element cut and join them. It is for a shape that was drawn by hand and
cannot be written as a list:

```markdown
# Element: BooleanDifference

## Front Shell

- Import: kept/front-shell.3dm
- LayerName: Housing::Front
- position: 0, 0
- actions: select

## Screw Hole

- thread: M3
- depth: through
- actions: subtract
```

- **What it reads:** the closed solids of the model (breps and extrusions),
  converted from the model's units. An object on a hidden layer or hidden by
  itself is left out. Anything else, such as a surface, a mesh or a block
  instance, is left out with one warning. A model with no closed solid is an
  error.
- **Where it goes:** where a linked model would go, by the center of the box
  around the solids it reads, with `orientation`, `rotation`, `position`, `offset`
  and world coordinates. It is placed once: `positions` warns and is ignored.
- **What it adds:** the solids, after the element's cuts and unions, as plain
  objects on the part's layer, named after the header. No block is made.
- **Only a Rhino model** (`.3dm`) can be read this way; any other file is an
  error. The solids are kept, as a select part's are, so the part belongs in a
  `Boolean` or `BooleanDifference` element. A `select` line that names a target
  beside an `Import` is still an error.

This line is not the `Import` route of the `ListModeling` command, which picks
a list file and runs it (see [Usage](usage.md)).

## Element types

| Type | Family | Behavior |
| --- | --- | --- |
| `Boolean`, `Solid` | solid | Kept parts stay separate; union parts merge in; subtract parts cut. |
| `BooleanDifference`, `Difference` | solid | Same as `Boolean`; the name documents intent. On the Steps route, a BooleanDifference with no cutters asks how to get them. |
| `BooleanUnion`, `Union` | union | All extruded parts are unioned first, then cutters are applied. |
| `Loft`, `Revolve`, `Sweep1`, `Sweep2`, `Patch`, `Cap`, `Surface` | surface | Planned. Every part produces its profile curve and a warning is reported. A solid of revolution is the `revolve` action instead (see [Revolve](#revolve)). |

An unknown type produces a warning and is treated like `Boolean`. If the first
part appears before any element header, `# Element: Boolean` is assumed.

## Example

A board with two round mount holes on one layer and a box on another:

```markdown
# Element: BooleanDifference

## Circuit Board

* LayerName: Circuit_Board
* LayerColor: Dark Blue
* orientation: top
* height: .84in
* width:  1.68in
* depth:  .04in
* position: 0,0
* actions: extrude

## Mount Holes

### group:holes

- orientation: top
- shape: circle
- radius: .05in
- depth:  1in
- position: .62, -.35
- actions: subtract

### group:holes

- orientation: top
- shape: circle
- radius: .05in
- depth:  1in
- position: -.62, .35
- actions: subtract

# Element: Boolean

## Box

* LayerName: Shipping_Box
* LayerColor: Brown
* orientation: top
* height: 1in
* width:  2in
* depth:  .25in
* position: 2,2
* actions: extrude
```

The same file lives at [examples/circuit-board.md](https://github.com/jhauga/rhino3d-list-modeling/blob/main/examples/circuit-board.md).
[examples/filleted-post.md](https://github.com/jhauga/rhino3d-list-modeling/blob/main/examples/filleted-post.md) puts fillets, a pipe
groove, nested layers and arithmetic together.
[examples/plate-with-feet.md](https://github.com/jhauga/rhino3d-list-modeling/blob/main/examples/plate-with-feet.md) cuts pockets, a
recess and through holes into a plate with shared values, then builds the feet
again from the same headers as solids on a layer of their own.
[examples/inlaid-stripe.md](https://github.com/jhauga/rhino3d-list-modeling/blob/main/examples/inlaid-stripe.md) uses steps to cut a
stripe round with a ring, copy it, and inlay it in the top of a knob.
[examples/knob-and-spring.md](https://github.com/jhauga/rhino3d-list-modeling/blob/main/examples/knob-and-spring.md) is written in
millimeters with a document block: a plate with rounded, chamfered corners and
holes at several places, a knob turned from an outline, and a spring along a
helix.
[examples/bracket.md](https://github.com/jhauga/rhino3d-list-modeling/blob/main/examples/bracket.md) draws a bracket from points with a
rounded end, fillets its top edges edge by edge, cuts a row of holes from one
part, and inlays a label strip in its face.
[examples/assembly.md](https://github.com/jhauga/rhino3d-list-modeling/blob/main/examples/assembly.md) imports two of the lists above
as blocks, a plate with feet and two brackets, and builds a spacer between them.
[examples/fit-coupon.md](https://github.com/jhauga/rhino3d-list-modeling/blob/main/examples/fit-coupon.md) is a test print for 3D printed
fits: a plate with five holes, each a little larger than a 10 mm peg, and the
peg, in millimeters.

A longer walk-through of writing a parts list, with small standalone scripts
that build one in Rhino and in FreeCAD:
[Model From a Parts List](https://gist.github.com/jhauga/615902a81b4200e557ca62bb8e99f7ea).

## Diagnostics

The parser and the runner report three levels, and the level decides whether the
part is built:

- **Error**: the part cannot be built correctly, so it is skipped. A missing
  dimension, an unreadable number anywhere in the part, arithmetic that is not a
  length, a zero dimension or a negative height or width, a pipe without its
  curve or radius, a curve name that cannot be found, `depth: through` on a part
  that does not cut or with nothing to cut through, a `select` part that finds
  nothing or has a role, and a group reference that cannot be followed are
  errors. So are an outline line that cannot be read or does not enclose an
  area, an arc on a straight line, a revolve without points or with a negative
  distance from the axis, a helix without radius, turns or rise or one asked to
  extrude, an inlay that is `through`, a numbered select in an edge block on a
  select part, and a position in `positions` that cannot be read. So are a step that cannot be read (a missing or unreadable value, a
  zero distance, `depth: through` with `extrude`, a word that builds a part, or
  any action word that cannot be read in a sequence), a target that names
  nothing or an index past its end, a step with nothing selected that it can
  work with, and a cut that fails twice; any of them stops its header. The rest
  of the list still runs. So are an `Import` of a file whose ending cannot be
  imported, of a file that is missing or cannot be read, of a list that would
  import itself or lies more than eight lists deep, of a list that builds
  nothing, and an `Import` on a header that runs steps. The errors of an
  imported list are reported with its file name in front.
- **Warning**: a value could not be read but resolves to a documented default,
  so the part is still built. An unknown color, orientation, shape or action, a
  position with the wrong number of values, extra action words, a square whose
  height differs from its width, a fillet that could not be made, a pipe close
  to the model tolerance, a solid in a boolean thinner than about twice the
  model tolerance, a cutter that reaches none of the kept solids, a boolean that
  failed and left its parts behind, a cutter that failed alone while the others
  cut, and a planned element type are warnings. So are an edge block that
  failed, a `0` for a whole loop, corner radii that do not fit or are written on
  another shape, both `pitch` and `depth` on a helix, `positions` on a part that
  cannot use them, and a document block line whose unit, tolerance or color
  cannot be read.
  So are a `value` with no step above it or under a step that takes none,
  steps written on a container, in an element's defaults or under a group
  reference, selected objects of a kind a step cannot use, and a step's cutter
  that reaches no selected solid. An unknown action word names the closest
  known word when one is near. So are `subtract`, `union` or `inlay` on an
  import, a unit on `rotation`, and an imported list that changed objects
  that were in the model before.
- **Info**: ignored lines, assumed defaults, a repeated container whose lines
  only change its values, a part mentioned twice in one element, a shape,
  dimensions or position written on a sequence, which steps do not use, a
  second document block, an unknown document line, and `turns` or `pitch` on a
  shape other than a helix. So are a shape, a size or an edge block on an
  import, `rotation` on a part that imports nothing, and a block that got a
  number after its name.

Booleans with a solid about as thin as the model's absolute tolerance can fail,
or worse, succeed with the wrong shape. When the run warns about one, a finer
`tolerance` in the [Document block](#document-block), or a smaller absolute
tolerance in Document Properties, solves it.

All three print to the command line. When a person triggered the run, the
completion popup repeats the warnings and errors.
</syntax_reference>

<example_list file="bracket.md">
<!-- A bracket drawn from points: a straight body with a round end. Its top
     edges are filleted edge by edge, with the flat end left sharp, a row of
     two holes comes from one part, and a label strip is inlaid in its top. -->

# Element: BooleanDifference

## Bracket

- LayerName: Shop::Brackets
- LayerColor: Steel Blue
- orientation: top
- points:
  - 0, 0
  - 6, 0
  - arc: 7, 1, 6, 2
  - 0, 2
- depth: .5
- position: -20, 0
- filletEdge:
  - select: 1
  - radius: [.1, .1, 0, .1]

## Bracket Holes

- orientation: top
- shape: circle
- radius: .2
- depth: through
- positions: (-19, 1), (-17.5, 1)
- actions: subtract

## Label Strip

- LayerName: Shop::Labels
- LayerColor: Gold
- orientation: top
- height: .5
- width: 2
- depth: -.05
- position: -15, 1
- z-position: .5
- actions: extrude, inlay
</example_list>

<example_list file="plate-with-feet.md">
# Element: BooleanDifference

## Plate

- LayerName: Shop::Plate
- LayerColor: Steel Blue
- width: 10
- height: 6
- depth: 1

## Pockets

- actions: subtract
- shape: square
- width: 1

### Foot Pocket

- z-position: 0
- depth: .25

#### group:feet

- position: -4, -2

#### group:feet

- position: 4, -2

#### group:feet

- position: -4, 2

#### group:feet

- position: 4, 2

### Label Recess

- shape: rectangle
- width: 4
- height: 2
- z-position: 1
- depth: -.1

### Screw Holes

- shape: circle
- radius: .2
- depth: through

#### group:screws

- position: -4, -2

#### group:screws

- position: 4, -2

#### group:screws

- position: -4, 2

#### group:screws

- position: 4, 2

# Element: BooleanDifference

## Pockets

- actions:
- LayerName: Shop::Feet
- LayerColor: Black

## Feet

- actions: extrude

### Foot Pocket

#### group:feet[*]

## Screws Through Feet

- actions: subtract

### Screw Holes

#### group:screws[*]
</example_list>

<example_list file="knob-and-spring.md">
<!-- A knob turned from an outline, a spring along a helix, and a base plate
     with rounded, chamfered corners and four holes from one part. The list is
     written in millimeters and declares its layers, so it runs the same in an
     inch file and a millimeter file. -->

# Document

- units: mm
- tolerance: 0.01
- layers:
  - Workshop: #808080
    - Plates: Steel Blue
    - Knobs: Dark Orange
    - Springs: Silver

# Element: BooleanDifference

## Base Plate

- LayerName: Workshop::Plates
- orientation: top
- height: 40
- width: 60
- cornerRadius: 6
- depth: 5
- position: 300, 0
- chamferEdge:
  - select: 1
  - distance: 1

## Mounting Holes

- orientation: top
- shape: circle
- radius: 2.5
- depth: through
- positions: (276, -14), (324, -14), (276, 14), (324, 14)
- actions: subtract

# Element: Boolean

## Knob

- LayerName: Workshop::Knobs
- orientation: top
- points:
  - 0, 5
  - 12, 5
  - 12, 15
  - arc: 8.4852814, 23.4852814, 0, 27
- position: 300, 0
- actions: revolve

## Spring Path

- LayerName: Workshop::Springs
- orientation: top
- shape: helix
- radius: 8
- turns: 6
- pitch: 4
- position: 340, 0
- z-position: 5
- actions: curve

## Spring

- LayerName: Workshop::Springs
- curve: Spring Path
- radius: 1
- actions: pipe

## Spring Path Cleanup

- select: Spring Path
- actions: delete
</example_list>

<fit_guide>
# Fits and fasteners

Parts in this run must fit each other or bought hardware. Where a number in
this text differs from a text above it, this text wins. The line "Made by"
after the description names how the parts are made; without it, use the FDM
column.

## Clearance

- Clearance is the gap on one side of a part. An opening is larger than the
  part that goes into it by twice the clearance across a width or a
  diameter. With `radius`, add the clearance once.
- One part keeps its true size: a bought part, else the part that is harder
  to make again, else the part that goes in. All the clearance goes on the
  other part. Say in the opening comment which part got it, and how much on
  each side.
- Add clearance only across the directions a part fits in. Along a face
  that must end flush, add none.
- Use the fit the description names. Without one: removable.

| Fit | FDM, each side | Resin, each side |
| --- | --- | --- |
| press | 0 to 0.05 | 0 to 0.03 |
| snug | 0.1 to 0.15 | 0.05 |
| removable | 0.2 | 0.05 to 0.1 |
| sliding | 0.3 to 0.4 | 0.1 to 0.15 |
| printed in place | 0.4 to 0.5 | 0.15 to 0.25 |

## Materials

The report's "printed parts" line, or the description, may name what each
printed part is made of: pla, petg, abs, asa, tpu, nylon or resin. A part
that a "printed parts" line leaves out is bought and keeps its true size.

- PLA, PETG, ABS, ASA and nylon take the clearance table above; no maker
  gives them other clearances. Resin takes its column.
- Model every part at its true size. ABS and ASA shrink about 0.7 percent
  as printed and nylon about as much, which the slicer's shrink factor for
  the material makes up: for a part of one of these longer than about 50 mm,
  a hand step says to set it. Nylon also grows with moisture: give it the
  upper end of a sliding fit along a long face.
- TPU (flexible, 95A unless named) takes the table below. It prints a
  little oversize, so its openings come out small.
- A TPU part with a rigid part carries the fit, the grip as well as a
  clearance: the rigid part keeps the size its other fits gave it. Size the
  rigid part first, then the TPU part from the rigid part's new size.
- Grip: the TPU part's opening is smaller than the rigid part by the
  table's amount on every side it fits across, and its inside rounds are
  smaller by the same amount. A part that pokes through the TPU part (a
  screw head) gets the loose fit there.
- TPU walls: 1.2 mm at the least, 1.5 to 2.5 mm for a part that grips.
- No heat-set insert goes into TPU: it is too soft to hold one. A screw
  passes through a TPU part in a clearance hole and holds in a rigid part.
- A TPU part that grips gets a hand step: print a 5 mm tall slice of it
  first, pull it onto the rigid part, and take 0.1 mm more off each side when
  it is loose, or give 0.1 mm back when it will not go on.

| Parts | Fit | Each side, mm | How it holds |
| --- | --- | --- | --- |
| TPU sleeve or cover over a rigid part, no lip | grip | 0.1 smaller (0 to 0.15 smaller) | The TPU stretches over the rigid part |
| TPU case whose lip wraps past the rigid part's widest line | snap | 0.2 to 0.3 | The lip holds it on |
| TPU walls that hug a rigid part, no lip | snug | 0.3 to 0.5 | Friction only |
| TPU part that goes on and off freely, or slides on a rigid part | loose | 0.6 or more | Barely holds |
| TPU with TPU | tight, normal, loose | 0.25, 0.40, 0.50 | As named |

## Fasteners

The part a screw passes through gets the clearance hole. Only the part that
holds the thread gets a pilot hole, an insert hole or a nut pocket. Sizes in
millimeters; take the insert, nut or screw the description names when it
gives other sizes.

| Thread | Clearance hole | Thread-forming pilot | Nut pocket across flats x depth | Counterbore across x deep | Heat-set insert hole x depth, boss |
| --- | --- | --- | --- | --- | --- |
| M2 | 2.4 | 1.7 to 1.8 | 4.2 x 1.8 | 4.8 x 2.3 | 3.3 x 4, boss 7 |
| M2.5 | 2.9 | 2.2 to 2.3 | 5.2 x 2.2 | 5.5 x 2.8 | none |
| M3 | 3.4 | 2.6 to 2.8 | 5.7 x 2.6 | 6.5 x 3.3 | 4.1 x 6.7, boss 8 |
| M4 | 4.5 | 3.5 to 3.7 | 7.2 x 3.4 | 8 x 4.3 | 5.8 x 9.1, boss 9.5 |
| M5 | 5.5 | 4.4 to 4.6 | 8.2 x 4.9 | 9.5 x 5.3 | 6.6 x 10.5, boss 10.5 |
| M6 | 6.6 | none | 10.2 x 5.4 | 11 x 6.3 | none |
| M8 | 9 | none | 13.2 x 7 | 14 x 8.3 | none |

- A `hexagon` is sized by the circle through its corners: its `radius` is
  the across flats size divided by 1.7320508, written for a 5.7 pocket as
  `5.7 / 1.7320508`. Its flats face the width axis.
- An insert hole is as deep as in the table, or deeper when the screw
  reaches past the insert: the screw's length minus what it passes through,
  plus 0.5.
- A boss for an insert is at least as wide as the table says.
- Name a part after what it holds: "Clearance M3", "Nut Trap M4",
  "Insert Holes M3".

### A screw joint with a heat-set insert, as a list

The part that holds the thread gets a boss and the insert hole; the part the
screw passes through gets the clearance hole and a counterbore for the head.
Two printed parts, M3 x 5.7 inserts, printed apart:

```markdown
<!-- Base holds the thread: bosses 8 across, insert holes 4.1 across and
     6.7 deep (insert length 5.7 + 1). Lid takes the screw: clearance holes
     3.4, counterbores 6.5 across and 3.3 deep. -->

# Document

- units: mm
- tolerance: 0.01

# Element: Boolean

## Base

- LayerName: Box::Base
- orientation: top
- width: 40
- height: 20
- depth: 3
- position: 0, 0

## Insert Bosses M3

- positions: (-14, 0), (14, 0)

### Boss

- radius: 8 / 2
- z-position: 3 - 0.5
- depth: 8 + 0.5
- actions: union

### Insert Hole M3

- radius: 4.1 / 2
- z-position: 3 + 8 + 0.5
- depth: -(6.7 + 0.5)
- actions: subtract

# Element: BooleanDifference

## Lid

- LayerName: Box::Lid
- orientation: top
- width: 40
- height: 20
- depth: 5
- position: 0, 30

## Screw Holes M3

- shape: circle
- positions: (-14, 30), (14, 30)
- actions: subtract

### Clearance M3

- radius: 3.4 / 2
- depth: through

### Counterbore M3

- radius: 6.5 / 2
- z-position: 5 + 0.5
- depth: -(3.3 + 0.5)
```

- The boss starts 0.5 inside the part it stands on, and each cutter runs
  0.5 past the face it opens.
- A hand step names the inserts and screws to buy and says to set each
  insert with a soldering iron before the parts go together.

## Threads

Which joint holds a thread depends on the screw and on how the part is
made. Without a "Made by" line, take the FDM rule and say so.

- FDM: a modeled thread only from M5 or #10 up, best from M8 with the
  coarse pitch. Under that, the part that holds the thread gets the
  thread-forming pilot of the table above, or an insert hole or a nut pocket
  when the description asks for one. For a screw the table does not hold,
  the pilot is about 0.8 x the screw's diameter, the figure of the
  3d-printing skill for screws made for plastics: a 2-56 screw, 0.086 in
  across, gets about 0.069 in.
- Resin: a modeled thread when the description asks for one, after a print
  of a fit test.
- The part the screw passes through gets the clearance hole either way.
- A screw already placed in a model gives the place, the axis and the size
  of its hole. It stays where it is.
- Say which joint you chose and why, such as "2-56 in an FDM part: a pilot
  hole for a thread-forming screw; a modeled thread under M5 does not print".
- A list draws a thread with the `thread` line on a circle part, along its
  depth: `- thread: M3` on a kept or `union` part is a screw's threaded shank,
  on a `subtract` part the cutter of a threaded hole. Sizes: ISO `M1.6` to
  `M12`, `M3x0.35` for another pitch, and inch `#0` to `1/2`, such as `#4-40`
  or `1/4-20`. The part takes the thread's radius; give it a `depth`. A hole's
  cutter is 0.3 mm larger across unless `thread clearance` says otherwise:
  0.6 mm for a printed hole that takes a metal screw.
- A bought screw the parts hold is drawn as one part with its thread: a
  shank with `thread: M3` and its `depth`, and the head unioned 0.5 mm into
  it, sized from the screw named (an M3 socket head is 5.5 mm across and 3 mm
  tall).

## Walls and edges

- Leave at least 0.8 mm of wall after every opening, 1.2 mm where it
  carries a load, 1.6 mm around an insert.
- A cutter runs 0.5 mm past every face it opens: a pocket cut down from a
  top face starts 0.5 mm above it, with a negative `depth`.
- A part that goes into another gets a 0.4 mm `chamferEdge` on the edge
  that leads in: `select` the loop at that end, with a `distance` of 0.4.
- The holes of the table already allow for a printed hole that runs along
  Z coming out a little small. A hole that runs across Z (along X or Y) sags
  at its top: give it 0.1 mm more on each side.
</fit_guide>

<report file="assembly-report.md">
The whole report, for context

Only one entry of it is yours: the one after this report. The others are done in steps of their own.

# Assembly Report

- assembly: assembly.3dm
- goal: Every printed part fits the parts it touches.
- printed parts:
  - parts/mount.3dm: pla
  - parts/housing.3dm: petg

- master: parts/mount.3dm
  - issue: the wall is longer
  - affected parts:
    - housing.3dm

## Housing

- master: parts/housing.3dm
  - issue: the corner blocks are missing
</report>

<goal>
The goal of the report

Every printed part fits the parts it touches.

Printed parts, with their material:
- parts/mount.3dm: pla
- parts/housing.3dm: petg
Every other part is bought and keeps its true size.
</goal>

<entry>
The entry to resolve

Entry 2 of 2, in the section "Housing".
Master: parts/housing.3dm
Affected parts: none are written, which means none. Change the master only.
Lists you may write: parts/housing.3dm.
A new part goes in parts/, beside the master.
A person pastes each list into the model it is for, so the Import paths of a list start at the folder of that model, not at the folder of the report: in the list of a part, write a frozen copy as the coverage gives it; in the assembly list, write a part as the assembly section gives it.

The entry, word for word:

- master: parts/housing.3dm
  - issue: the corner blocks are missing
</entry>

<starting_lists>
The lists you start from

Each part you may change, with the list it starts from. Write each one again, whole, with the change.

Part parts/housing.3dm
Units: inches. Absolute tolerance: 0.001.
Starting list: the list the part carries, 12 lines:

<starting_list part="parts/housing.3dm">
# Document

- units: in

# Element: Boolean

## housing

- LayerName: Parts
- width: 1
- height: 1
- depth: 1
</starting_list>
</starting_lists>

<coverage>
What each starting list builds of its part

Each list was built in Rhino, out of sight, and its objects matched with the part's by layer and name, then by place. Extents: how far the boxes are apart. Volume: the change from the part's. Surface: the largest distance between the two surfaces. In the part's units.

Part parts/housing.3dm
- "Parts" "housing": built the same (extents 0, volume 0%, surface 0)
</coverage>

<assembly>
The assembly

File: assembly.3dm
Units: inches. Absolute tolerance: 0.001.

It places 1 part. The box is the box around the part where it sits, in the coordinates of the assembly. The placement is the first three rows of the transform that takes the coordinates of the part to those of the assembly.

1. housing.3dm, layer "Assembly", no name
   file: parts/housing.3dm (you may write its list); an Import writes it as parts/housing.3dm
   box: x 0 to 1, y 0 to 1, z 0 to 1  (size 1 x 1 x 1)
   placement: [1, 0, 0, 0] [0, 1, 0, 0] [0, 0, 1, 0]
</assembly>

<parts>
The parts of this entry

Each part below is in its own coordinates and its own units. The numbers were measured in Rhino and are exact. A round face is a hole when the solid is around it, and an outside when the solid is inside it.

Part 1: parts/housing.3dm (you may write its list)
Units: inches. Absolute tolerance: 0.001.
Layers: "Parts" (1)
Objects: 1, of which 1 is a closed solid

1. closed solid (brep), layer "Parts", name "housing"
   box: x 0 to 1, y 0 to 1, z 0 to 1  (size 1 x 1 x 1)
   volume 1, 6 faces
</parts>

<views>
Views

The 6 pictures show the models, shaded.
Open every file named below with your file reading tool before you answer.

  File: <tmp>\list-modeling-resolve-views-<n>\assembly-perspective.png (the assembly, in perspective)
  File: <tmp>\list-modeling-resolve-views-<n>\assembly-top.png (the assembly, from the top)
  File: <tmp>\list-modeling-resolve-views-<n>\assembly-front.png (the assembly, from the front)
  File: <tmp>\list-modeling-resolve-views-<n>\assembly-right.png (the assembly, from the right)
  File: <tmp>\list-modeling-resolve-views-<n>\master-perspective.png (the master alone, in perspective)
  File: <tmp>\list-modeling-resolve-views-<n>\master-front.png (the master alone, from the front)
</views>

<done_in_this_run>
Done earlier in this run

These entries wrote their lists; the lists above start from them.

- Entry 1 (parts/mount.3dm, "the wall is longer"): Grew the mount by 0.015 inches on each side. Lists: mount.md.
</done_in_this_run>

<answer_that_failed>
The answer that failed the checks

Each line starts with its line number and a bar, to find a line by; they are not part of the answer. The line numbers of a list problem count from the first line of that list.

 1 | Here are the lists.
 2 | <said>
 3 | - Added the corner blocks.
 4 | </said>
 5 | <list part="parts/housing.3dm">
 6 | # Element: Boolean
 7 |
 8 | ## housing
 9 |
10 | - width: wide
11 | - height: 1
12 | - depth: 1
13 | </list>
</answer_that_failed>

<what_went_wrong>
What went wrong

The parser found 2 errors in the list of parts/housing.3dm:
- line 3: Part 'housing' is missing: width.
- line 5: Cannot read width 'wide'.

No list was written: the parts are as the sections above show them.
</what_went_wrong>

Write the lists again so that they pass the checks: keep what passed, and change what failed. Answer with every list of the entry again, whole, in the tags of the guide, and nothing outside them.
