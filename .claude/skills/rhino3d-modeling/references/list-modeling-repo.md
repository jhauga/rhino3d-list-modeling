# List Modeling: List From Image, Assemble and Resolve

How the two AI features of this repository work, how to give them what
they need to get sizes and fits right, how to read what they write, and
ready-made list recipes for fits and fasteners. Everything here was read
from the repository at version `0.0.0-alpha.3.2.0`; the source wins where
it has moved on.

## Contents

1. The two features
2. Where things live
3. Running them
4. What the AI is told, and the rules for changing it
5. Descriptions that get fits right
6. Fit and fastener recipes in list syntax
7. Reviewing a list the AI wrote
8. Assemble: placing parts
9. Tests and house rules
10. Resolve: lists for the changes of an assembly report

## 1. The two features

Both are jobs of `listModeling`, the Node.js command line tool in
`tools/listModeling`. Both send files and a description to an AI command
line tool (`claude`, `copilot`, `codex` or `gemini`), get back a List
Modeling list (Markdown the plugin turns into geometry), check it with the
plugin's own parser, repair it once when it has errors, and write it.

- **List From Image**: every file is a view of **one** part (a sketch, a
  drawing, a screenshot, a PDF, an SVG, a `.3dm`, a mesh, a STEP or G-code
  file). The list models the part again as shapes of its own.
- **Assemble** (`assemble: true` or `--assemble`): every file is a **part of
  an assembly**. `type` says what the list is: `model` (a new part that fits
  the parts, with no `Import`), `assembly` (the parts placed together with
  `Import` lines, nothing new designed) or `both` (the new part, then the
  parts placed around it). `sketch` names rough pictures of the idea.
  At least one part must be a 3D model (`.3dm`, mesh, STEP or a list).

Neither runs Rhino by itself. `listModeling --run <list>` builds a finished
list in Rhino and saves the model; the `ListModeling` command and the panel
do the same inside Rhino.

## 2. Where things live

| Path | What it is |
| --- | --- |
| `docs/list-from-image.md`, `docs/assemble.md` | The user pages, each with a quickstart and a cheatsheet |
| `docs/syntax.md` | The full list syntax; sent to the AI whole on every run |
| `docs/command-line.md` | Every option, exit codes, `--run`, `--new`, the checker |
| `tools/listModeling/prompts/guide.md` | What the AI is told about writing a list |
| `tools/listModeling/prompts/assemble*.md` | What the AI is told in an assembly run, by `type` |
| `tools/listModeling/prompts/fit.md` | What the AI is told about fits and fasteners; its two tables come from this skill's `scripts/fit-calc.mjs` |
| `tools/listModeling/test/fit.test.mjs` | Fails when a number of `fit.md` differs from `scripts/fit-calc.mjs` |
| `tools/listModeling/prompts/materials.md` | What the AI is told about render materials; sent only when a run asks for them (`create-materials`) |
| `tools/listModeling/src/prompt.mjs` | Builds the prompt: which texts, in which order |
| `tools/listModeling/src/configFolder.mjs` | Reads `prompt.md`; the table of known keys |
| `tools/listModeling/src/assemble.mjs` | Parts and sketches, list parts, the paths after `Import` |
| `tools/listModeling/src/prepare/` | Summaries of `.3dm`, mesh, STEP, G-code, SVG and PDF inputs |
| `tools/listModeling/test/` | The `tool` suite (`node --test`), with a stand-in AI tool |
| `tools/listCheck/` | The checker: the plugin's parser as a console program |
| `examples/*.md` | Example lists; `bracket`, `plate-with-feet` and `knob-and-spring` are sent with every run, `assembly` with assembly runs, `lamp-base` with runs that ask for materials; `fit-coupon` (the coupon of `references/3d-printing-fits.md` section 7) is never sent |
| `tests/listModeling/configFiles/` | The `image` suite's config folders, including `ideation` (a slide with 0.008 in per side) and `assemble-model`, `assemble-assembly`, `assemble-both` |

## 3. Running them

```text
node tools/listModeling --version
node tools/listModeling -a claude -m sonnet -e medium          (save the AI tool, model and effort)
node tools/listModeling C:\Projects\sample\bracket.png -p "A 3 mm steel bracket, 80 x 30 mm, two 6 mm holes."
node tools/listModeling --config C:\Projects\sample\bracket --dry-run   (shows what would be sent; costs nothing)
node tools/listModeling --config C:\Projects\sample\shelf --assemble
node tools/listModeling --config C:\Projects\sample\bracket --process fdm --dry-run   (Fit text: yes)
node tools/listModeling --config C:\Projects\sample\bracket --create-materials --dry-run   (Materials: yes)
node tools/listModeling --run C:\Projects\sample\lists\bracket.md
dotnet build tools/listCheck/ListCheck.csproj -c Release           (once, so lists get checked)
dotnet tools/listCheck/bin/Release/net8.0/ListCheck.dll [--json] <list.md>
```

`prompt.md` keys (case, spaces, hyphens and underscores ignored):

| Key | Values | Notes |
| --- | --- | --- |
| `ai-tool`, `model`, `effort`, `timeout` | as on the command line | command line flags win over `prompt.md` |
| `process` | `fdm`, `resin` or `none` (any case); also `--process` | never saved; `fdm` or `resin` sends `prompts/fit.md` and a `Made by:` line after the description; any other value is exit code 2; `--new` writes no `process` line |
| `create-materials` | `true` or `false` (`yes`, `no`); also `--create-materials` | never saved; `true` sends `prompts/materials.md` and `examples/lamp-base.md`, and the list must declare and set its render materials; any other word is exit code 2; `--new` writes the line, `false` unless the option is given |
| `image` | a file, a pattern (`img/*.png`) or a folder (`img/`); one per bullet for several | paths start at the config folder; 20 files at most |
| `output` | a list file, or `stdout` | left out: printed |
| `prompt` | the description; may continue on indented lines | where sizes, units and fits go |
| `assemble` | `true` or `false` | Assemble only |
| `type` | `model`, `assembly`, `both` | Assemble only; default `model` |
| `sketch` | like `image` | Assemble only |

`--run` saves the model beside the list, in a new model from Rhino's default
template. A list's `units` line never changes the model's units, so check
that a model meant for a printer is in millimeters before exporting it.

## 4. What the AI is told, and the rules for changing it

The prompt is `prompts/guide.md`, then for an assembly run the
`prompts/assemble*.md` texts of its `type` (`assemble.md`, then
`assemble-type-<type>.md`, then `assemble-new-part.md` for `model` and
`both`, `assemble-placing.md` for `assembly` and `both`), then
`prompts/fit.md` when the run sends it, then `prompts/materials.md` when
the run asks for materials, then `docs/syntax.md` whole, then the example
lists, then the inputs and the description, then for `process` `fdm` or
`resin` the line `Made by: FDM printing` or `Made by: resin printing`,
then one line on materials (see "Render materials" below).

`fit.md` is sent (`sendsFitText` in `src/prompt.mjs`):

| Run | `process` | `fit.md` |
| --- | --- | --- |
| Assemble, `type: model` or `both` | any, or none | sent |
| Assemble, `type: assembly` | `fdm` or `resin` | sent |
| Assemble, `type: assembly` | `none` or no line | not sent |
| List From Image | `fdm` or `resin` | sent |
| List From Image | `none` or no line | not sent |

What the guide already says about fits and fasteners:

- "Two parts that fit together: build each in the place it has when
  assembled. Make the opening larger than the part that goes into it by the
  clearance on each side, and say in the opening comment which part got the
  clearance."
- Holes are circles with `subtract`, `depth: through` when they go through;
  equal holes share one part with `positions`; a cutter never ends exactly on
  a face.
- `assemble.md`, section "Fit": parts do not run into each other; a part that
  goes into another gets 0.2 mm on each side unless the description says
  otherwise; faces that rest on each other meet to the number.
- `assemble-new-part.md`: a feature that holds, clears or fixes a part is
  named after it (`## Hole for screw.stl`) and takes its size from the
  part's measurements plus the fit.
- `fit.md`, when it is sent: clearance per side by fit and process (the
  table of section 4 of `SKILL.md`, with a resin column), one part nominal,
  the fastener table for M2 to M8 (clearance hole, thread-forming pilot, nut
  pocket, counterbore, heat-set insert hole and boss), the hexagon radius,
  walls (0.8, 1.2, 1.6 mm), cutters 0.5 mm past a face, a 0.4 mm lead-in
  chamfer, and naming fit features. Its numbers win over the texts above it,
  so over the 0.2 mm of `assemble.md`; without a `Made by` line it uses the
  FDM column, and without a named fit, removable.

Rules for changing these texts:

- **`prompts/guide.md` is the owner's to change.** A change to it is kept
  only after a live trial against two cases. Put new advice for the AI in a
  new file beside it, loaded by `prompt.mjs`, as the `assemble*.md` texts
  are.
- `test/prompt.test.mjs` fails when the guide or `fit.md` puts a term in
  backticks that `docs/syntax.md` does not hold. Keep to words the syntax
  reference has.
- The two tables of `fit.md` are this skill's numbers.
  `test/fit.test.mjs` fails on any that differs from `scripts/fit-calc.mjs`,
  so change a number in both together, and in the tables of
  `references/3d-printing-fits.md` and `references/fasteners.md`.
- The prompt is long (about 90,000 characters, 95,000 for Assemble, about
  9,000 more with `fit.md`, about 4,500 more with `materials.md` and its
  example). Add short, rule-like text; a table of numbers is better than a
  paragraph.
- The AI writes plain ASCII: no plus-minus, degree or multiplication signs,
  no dash but the hyphen. The same holds for every text in this repository.

### Render materials (`create-materials`)

A list can make Rhino render materials and set them (`docs/syntax.md`,
"Materials"). A render material is how a part looks. It is not a print
material such as PLA, which `process` and `printed parts` are about.

| Line | Where | What it does |
| --- | --- | --- |
| `- materials:` with one nested line for each material | the `# Document` block only | Declares them. A line is a name with nested values (`color`, `metallic`, `roughness`, `opacity`, `ior`, `clearcoat`, `emission`), a name and a color, or a name and a `.rmtl` file. |
| `- LayerMaterial: <name>` | beside `LayerName`, a shared value | The material of that layer, also when the layer is there already. |
| `- set-material: <name>` | on a part, a shared value | The material of what the part builds. |
| `- set-material: <name>` | in a sequence, after `select` | A step (`setMaterial`): the material of what is selected. |

- A material in the model under that name is used and not made twice;
  written values are set on it again. A material that is not there when it
  is set is an error of the run, and the part is still built.
- A saved model keeps only the materials a layer or an object uses.
- The setting is `create-materials: true` in a `prompt.md` (List From Image
  and Assemble) or in an `assembly-report.md` (Resolve), or
  `--create-materials` for one run. It is false unless someone sets it.
- When it is true: `prompts/materials.md` goes in the tag
  `materials_guide` after the fit text, `examples/lamp-base.md` follows the
  other examples, and the line `Materials: wanted. Declare them in the
  # Document block and set them, as the materials guide says.` follows the
  description. `judgeMaterials` in `src/check.mjs` adds to the checker's
  report: no material declared (an error, unless the list holds nothing but
  `Import` parts), a material set and not declared (an error), a material
  declared and never set (a warning). Errors start a repair round.
- When it is false: the one line `Materials: none. Do not declare or set a
  material.` follows the description, because the syntax reference describes
  materials in every prompt. A resolve prompt leaves it out when a starting
  list already has materials, so they are kept.
- What the text tells the AI: one material for each finish, from values and
  never from a file; the color from the description, then the picture;
  typical values by finish; `LayerMaterial` in the defaults of each body's
  element, `set-material` only for a part of another finish; no material on
  an `Import`; a printed part is one plastic.
- `test/materials.test.mjs` fails when `materials.md` puts a term in
  backticks that `docs/syntax.md` does not hold, or holds a character
  outside plain ASCII. No real AI tool has read the text yet.

## 5. Descriptions that get fits right

The AI estimates every size nobody gave it, usually in millimeters, and
names each estimate in the list's opening comment. Most wrong fits come from
a description that left the fit out. A good `prompt:` line says:

1. **Units and one overall size.** "Millimeters. The box is 60 x 40 x 25."
2. **The process.** "Printed in PETG on an FDM printer with a 0.4 mm
   nozzle." The AI then has a reason for clearances and walls.
3. **Every joint, with its fit and who carries it.** "The lid slides in
   grooves with 0.35 mm clearance per side, all of it on the lid."
4. **Every fastener by name.** "M3 x 10 socket head screws into M3 x 5.7
   heat-set inserts (4.0 mm hole, 5.7 mm long) in the base." A named
   fastener lets the AI and the reviewer look up the same numbers.
5. **Walls and what must be flush.** "Walls 2.4 mm. The slide is flush with
   the bottom when it is in."
6. **For a mesh part, its unit.** A mesh file has none; say "the numbers of
   plate.stl are inches".

Then add the `process` line, `- process: fdm` or `- process: resin` (or
`--process fdm` for one run). With it the AI also gets `prompts/fit.md`, the
clearance and fastener tables of this skill, and a `Made by` line after the
description. An Assemble run of `type: model` or `both` gets `fit.md` anyway;
there the line picks the column, FDM when it is left out. The description
still wins on any size it gives, so name the fit and who carries it.

A config folder for a new part that fits bought hardware:

```text
# Sensor cover

- assemble: true
- type: model
- process: fdm
- image:
  - "parts/sensor-board.3dm"
  - "parts/m3-screw.stl"
- output: "cover.md"
- prompt: Millimeters. A cover printed in PETG (FDM, 0.4 mm nozzle) that
  sits over sensor-board.3dm, 2 mm walls, 1 mm air gap above the tallest
  part. It is fixed by four M3 screws (m3-screw.stl, numbers in mm) through
  the board's mount holes into M3 x 5.7 heat-set inserts in the cover:
  bosses 8 mm across, insert holes 4.1 mm, 6.7 mm deep. The board fits in a
  pocket with 0.2 mm clearance per side, all of it on the pocket.
```

## 6. Fit and fastener recipes in list syntax

Each recipe below parses with `ListCheck` with no errors and no warnings.
The numbers come from `references/fasteners.md` and
`references/3d-printing-fits.md`. Ways of writing that keep fits readable:

- Write the arithmetic: `radius: (5 + 0.2)mm`, `width: 50 + 2`. With
  `radius`, add the per side clearance once; with `width` and `height`, add
  it twice.
- A cutter that must end past a face runs 0.5 mm past it: a pocket cut down
  from the top starts at `z-position: <top> + 0.5` with a negative depth
  `-(<pocket depth> + 0.5)`.
- A `hexagon` is sized by the circle through its corners:
  `radius: <across flats> / 1.7320508`.
- Values written on a container header (`positions`, `actions`, `shape`)
  reach every part under it, so a counterbore and its clearance hole share
  one set of `positions`.

### Clearance holes with counterbores (M3 socket head)

```markdown
<!-- A 60 x 40 x 6 mm lid held by four M3 socket head screws. Clearance holes
     3.4 mm (ISO 273 medium), counterbores 6.5 mm across and 3.3 mm deep, so
     the heads sit below the top face. -->

# Document

- units: mm
- tolerance: 0.01

# Element: BooleanDifference

## Lid

- LayerName: Box::Lid
- orientation: top
- width: 60
- height: 40
- depth: 6
- position: 0, 0

## Screw Holes

- shape: circle
- positions: (-25, -15), (25, -15), (-25, 15), (25, 15)
- actions: subtract

### Clearance M3

- radius: 3.4 / 2
- depth: through

### Counterbore M3

- radius: 6.5 / 2
- z-position: 6 + 0.5
- depth: -(3.3 + 0.5)
```

### A nut trap on the underside (M4)

```markdown
<!-- A 30 x 20 x 8 mm block with an M4 bolt through it and a hex nut held in a
     pocket on the underside. Pocket 7.2 mm across flats (nut 7.0 + 0.2) and
     3.4 mm deep (nut 3.2 + 0.2). A hexagon is sized by the circle through its
     corners: 7.2 / sqrt(3) = 4.157. -->

# Document

- units: mm
- tolerance: 0.01

# Element: BooleanDifference

## Block

- LayerName: Block
- orientation: top
- width: 30
- height: 20
- depth: 8
- position: 0, 0

## Bolt Hole M4

- shape: circle
- radius: 4.5 / 2
- depth: through
- actions: subtract

## Nut Trap M4

- shape: hexagon
- radius: 7.2 / 1.7320508
- z-position: -0.5
- depth: 3.4 + 0.5
- actions: subtract
```

### A nut slid in from the side (M3)

```markdown
<!-- An M3 nut slid in from the side: a hex pocket around the bolt and a slot
     5.7 mm wide (the pocket's across flats) running out of the +Y face. The
     hexagon has a corner on the height axis (Y), so its flats face X and the
     nut slides along Y. Pocket and slot are 2.6 mm high (nut 2.4 + 0.2),
     centered at z = 4. -->

# Document

- units: mm
- tolerance: 0.01

# Element: BooleanDifference

## Block

- orientation: top
- width: 30
- height: 20
- depth: 8
- position: 0, 0

## Bolt Hole M3

- shape: circle
- radius: 3.4 / 2
- depth: through
- actions: subtract

## Nut Pocket

- z-position: 4 - 2.6 / 2
- depth: 2.6
- actions: subtract

### Hex M3

- shape: hexagon
- radius: 5.7 / 1.7320508
- position: 0, 0

### Slot M3

- width: 5.7
- height: 10 + 1
- position: 0, (10 + 1) / 2
```

### Bosses for heat-set inserts (M3 x 5.7)

```markdown
<!-- A 3 mm base plate with four bosses for M3 x 5.7 heat-set inserts. Boss
     8 mm across (insert 4.6 + 2 x 1.6 wall, rounded up), 8 mm tall above the
     plate. Insert hole 4.1 mm (maker's 4.0 + 0.1 for a printed vertical hole)
     and 6.7 mm deep (insert length + 1). Each boss starts 0.5 mm inside the
     plate so the union has no touching faces. -->

# Document

- units: mm
- tolerance: 0.01

# Element: Boolean

## Base

- LayerName: Box::Base
- orientation: top
- width: 60
- height: 40
- depth: 3
- position: 0, 0

## Corners

- positions: (-25, -15), (25, -15), (-25, 15), (25, 15)

### Bosses

- radius: 8 / 2
- z-position: 3 - 0.5
- depth: 8 + 0.5
- actions: union

### Insert Holes M3

- radius: (4.0 + 0.1) / 2
- z-position: 11 + 0.5
- depth: -(6.7 + 0.5)
- actions: subtract
```

### A threaded screw and a threaded hole (the `thread` line)

`- thread: <size>` makes a circle part an ISO or inch thread along its depth:
a threaded shank when it is kept or unioned, the cutter of a threaded hole
when it subtracts (`docs/syntax.md`, Threads). The part that holds the thread
of a printed joint under M5 still gets the insert boss above; this draws the
bought screw, or a thread in a part made another way.

```markdown
<!-- An M4 socket head screw, 16 mm long, drawn with its ISO thread, and a
     20 x 20 x 12 mm block with a threaded hole for it. The hole's cutter is
     0.6 mm larger across, as a printed hole for a metal screw takes. Head
     7 mm across and 4 mm tall (ISO 4762), unioned 0.5 mm into the shank. -->

# Document

- units: mm
- tolerance: 0.01

# Element: BooleanDifference

## Block

- LayerName: Joint::Block
- orientation: top
- width: 20
- height: 20
- depth: 12
- position: 0, 0

## Threaded Hole M4

- thread: M4
- thread clearance: 0.6
- depth: through
- actions: subtract

# Element: Boolean

## Screw M4

- LayerName: Joint::Screw
- orientation: top
- position: 30, 0

### Shank

- thread: M4
- depth: 16

### Head

- radius: 7 / 2
- z-position: 16 - 0.5
- depth: 4 + 0.5
- actions: union
```

### Cutting into a solid drawn by hand (an Import read as solids)

A shape a list cannot write (a sculpted shell) is saved alone in a model and
read back as a solid with `- actions: select` beside its `Import`; the other
parts of the element then cut and join it (`docs/syntax.md`, A model read as
solids). It parses with no error once the file it names is there.

```markdown
<!-- A front shell drawn by hand, saved alone in kept/front-shell.3dm, read as
     a solid centered on the origin, with two M3 clearance holes (3.4 mm, ISO
     273 medium) cut through it. -->

# Document

- units: mm
- tolerance: 0.01

# Element: BooleanDifference

## Front Shell

- LayerName: Housing::Front
- Import: kept/front-shell.3dm
- position: 0, 0
- actions: select

## Screw Holes M3

- shape: circle
- radius: 3.4 / 2
- depth: through
- positions: (-25, 0), (25, 0)
- actions: subtract
```

### Tongue and groove, removable (two printed parts)

```markdown
<!-- Tongue and groove, removable fit, 0.2 mm per side, all of it on the
     groove. Tongue 10 x 3 mm (nominal). Groove 10.4 mm wide (10 + 2 x 0.2)
     and 3.2 mm deep (3 + 0.2 at the bottom), open at both ends. The slide's
     top plate rests on the block, so its faces meet at z = 10. -->

# Document

- units: mm
- tolerance: 0.01
- layers:
  - Slide: #808080
    - Block: Steel Blue
    - Runner: Dark Orange

# Element: BooleanDifference

## Rail Block

- LayerName: Slide::Block
- orientation: top
- width: 50
- height: 30
- depth: 10
- position: 0, 0

## Groove

- width: 50 + 2
- height: 10 + 2 * 0.2
- z-position: 10 + 0.5
- depth: -(3 + 0.2 + 0.5)
- actions: subtract

# Element: Boolean

## Runner Plate

- LayerName: Slide::Runner
- orientation: top
- width: 50
- height: 30
- depth: 4
- z-position: 10
- position: 0, 0

## Runner Tongue

- LayerName: Slide::Runner
- width: 50
- height: 10
- z-position: 10 - 3
- depth: 3 + 0.5
- position: 0, 0
- actions: union
```

### Countersunk holes (M3 flat head), a revolved cutter

```markdown
<!-- A 5 mm plate with two M3 flat head (90 degree) screws. Clearance 3.4 mm,
     countersink 7.1 mm across at the top face. The cutter is one revolved
     outline: the hole, then a 45 degree cone that runs 0.5 mm past the top
     face. Points are (distance from the axis, height above the profile
     plane), and the profile plane is 0.5 mm below the plate. -->

# Document

- units: mm
- tolerance: 0.01

# Element: BooleanDifference

## Plate

- orientation: top
- width: 40
- height: 20
- depth: 5
- position: 0, 0

## Countersunk Holes M3

- orientation: top
- z-position: -0.5
- points: (0, 0), (1.7, 0), (1.7, 5.5 - 1.85), (3.55 + 0.5, 5.5 + 0.5), (0, 5.5 + 0.5)
- positions: (-12, 0), (12, 0)
- actions: revolve, subtract
```

The fit test coupon is in `references/3d-printing-fits.md`, section 7.

## 7. Reviewing a list the AI wrote

Read the opening comment first: it names every estimate. Then:

- [ ] `units` and `tolerance` are in `# Document`, and the sizes are in that
      unit (a 3 inch part written as 3 in a millimeter list is 3 mm).
- [ ] Each separate body is its own element on its own layer.
- [ ] Every joint: which part got the clearance, how much per side, and the
      arithmetic agrees (opening = part + 2 x clearance).
- [ ] Every hole for a fastener matches `references/fasteners.md` for the
      size named (clearance, pilot, insert hole, nut pocket, counterbore).
- [ ] Walls left after each opening are at least the minimum wall (0.8 mm
      FDM; 1.6 mm around a heat-set insert).
- [ ] Every cutter passes through or into its solid by a margin, and is in
      the same element. A hollow body closed all around has the cutter that
      leads into it before the inner solid.
- [ ] Fillets are smaller than half the shortest edge, the wall, and any
      `cornerRadius` they run along.
- [ ] With `create-materials`: every material that is set is declared under
      `materials` in `# Document`, every declared one is set, each body's
      layer has a `LayerMaterial`, and no `Import` has a `set-material`.
- [ ] Then run it (`--run`, or the panel) and look: the checker reads words,
      only Rhino shows whether a cut worked. Materials show in the Rendered
      display mode.

A list that parses can still build wrong. The usual one: a hollow body that
comes out solid because its inner solid was subtracted before the opening
that leads into it. Move the opening's cutter above the inner solid.

## 8. Assemble: placing parts

- A part that is a model, mesh or STEP file arrives measured: the line
  "Whole model" gives its box (extents, size, center). Plan with those
  numbers; take no size of such a part from a picture.
- One set of coordinates: origin at the middle of the footprint, z = 0 at
  the lowest face. Decide every part's place before writing.
- An `Import` is placed by the **center of its box**: a part 40 high standing
  on z = 0 has `z-position: 20`. `orientation` turns it, `rotation` spins it
  about the depth axis, `positions` places it several times. Work out the
  turned box before placing the next part beside it.
- An import never cuts. A screw does not make its own hole: the new part
  gets the hole as an ordinary `subtract` part, sized from the measured part
  plus the clearance, and named after it (`## Hole for screw.stl`).
- Parts that rest on each other meet to the number; parts that go into each
  other get the fit (0.2 mm per side by default, or what the description
  says).
- A placed part is a block, and the objects in it keep the material settings
  of their own file. With `create-materials`, only a new part gets
  materials; a list that only places parts owes none.
- Known gaps: a `.3dm` with blocks inside is measured too small; a STEP box is
  approximate; a list part's box is the AI's estimate; nothing checks that
  parts do not run into each other. Check the built model with `Intersect` or
  a section.

## 9. Tests and house rules

- Suites: `powershell -File tests\run-tests.ps1 -Suite unit` (syntax, no
  Rhino), `-Suite tool` (the command line tool, a stand-in AI, no Rhino),
  `-Suite rhino` (inside a Rhino the script starts and stops), `-Suite run`.
  `-Suite image` calls a real AI tool and runs only when named.
- This skill's own test is in no suite:
  `node --test .claude/skills/rhino3d-modeling/scripts/fit-calc.test.mjs`
  (name the file; with Node.js 24 a folder after `--test` fails). It ties
  the M3 line of `SKILL.md` to the script. The tool suite's
  `test/fit.test.mjs` reads the script, so it needs this folder.
- Git tracks this skill's folder and the `3d-printing` skill's folder, and
  nothing else of `.claude/`.
- Before trying anything by hand that saves the AI tool, model or effort, set
  `_LIST_MODELING_HOME` to a scratch folder so the owner's settings are not
  touched.
- `.claude/constants.md`: published assets live in `docs/assets/`;
  documentation, examples and code comments use placeholder data only
  (`Jane Doe`, `Acme Corp`, `C:\Projects\sample\`); hyphens only, never an
  em or en dash.
- Stop only a Rhino you started, by its process id. Never stop Rhino by name.
- `tests/progress.3dm` and the owner's test images are never edited; no
  `.3dm` saved by Rhino is added to the repository.
- Companion skills in `.claude/skills/`, kept locally and not in git:
  `rhino3d-scripts` before a script Rhino runs, `rhino3d-plugins` before
  plugin code.

## 10. Resolve: lists for the changes of an assembly report

Written for `0.0.0-alpha.3.7.0`. `listModeling --assembly-report <folder>`
writes `assembly-report.md` beside an assembly: a person lists, by section,
each change (`master`, `issue`, `do`, `affected parts`), and for the whole
report how the parts are made and what they must achieve.
`listModeling --resolve <folder>` asks the AI tool, for each entry not yet
marked `resolved`, for List Modeling lists: one whole list for each part the
entry changes. One Rhino, started by the run and kept out of sight until the
end, checks every list with the List Modeling plugin, and the lists that
pass every check are written into the output folder. **No part is ever
changed by the run**: no `.3dm` is edited, backed up or replaced. A report
with `script: true` gets a script that the person runs to rebuild the parts
with `listModeling --run <list> --into <part>` (see "The size loop" below).

Up to `0.0.0-alpha.3.4.0` the AI wrote a Python script that edited the parts
in Rhino. That route is gone, and with it the script guard, the `context`
calls, the backups, `prompts/procedures.md`, `src/script.mjs`,
`rhino/resolve_shapes.py`, `tests/resolve/add-screw.py` and
`tests/resolve/shapes-check.py`. `references/changing-solids.md` stays as
knowledge for work on a solid in Rhino; a run does not send it.

```text
node tools/listModeling --assembly-report C:\Projects\sample\display
node tools/listModeling --resolve C:\Projects\sample\display --dry-run   (starts nothing, writes nothing; shows the first prompt)
node tools/listModeling --resolve C:\Projects\sample\display
node tools/listModeling --resolve C:\Projects\sample\display --repair-rounds 5 --close
dotnet build tools/listCheck/ListCheck.csproj -c Release   (once: without the checker a run stops before Rhino starts)
```

Beside the folder (or the report file), `--resolve` takes only
`--ai-tool`, `--model`, `--effort`, `--timeout`, `--process`,
`--create-materials`, `--repair-rounds` (default 3), `--close` and
`--dry-run`. A real run needs
`dotnet` and the built checker, an AI tool that is signed in, and the
plugin, which the run loads in the Rhino it starts.

### The report

| Key | Where | What it takes |
| --- | --- | --- |
| `ai-tool`, `model`, `effort`, `timeout` | the top | as on the command line; a flag wins |
| `assembly` | the top | the assembly's `.3dm` |
| `process` | the top | `fdm`, `resin` or `none`; `fdm` and `resin` add a `Made by:` line to the prompt |
| `create-materials` | the top | `true` or `false` (`yes`, `no`); the option wins; with `true` every list of the run declares and sets its render materials, and Rhino tells the AI the materials each part has now |
| `output` | the top | the folder the lists go into, from `path`; without it, `path` when the report has a `path` line, else the folder the command is run in; bullets `- <part>.3dm: <list>.md` name a part's list file |
| `path` | the top | the folder every relative path starts at and the only folder a run writes in (the report aside); default the report's folder |
| `status` | the top | `reset` (move earlier runs' records, lists and script into `<path>/.archive/`, then `open`), `open` (default), `resolved` (start nothing) |
| `do` | the top | `3d-printing`: the size loop below |
| `script`, `script-name` | the top | `true` writes a script that rebuilds each part with `--run --into`; the name ends in `.bat`, `.cmd`, `.sh` or nothing; default `assemblyReport.bat` on Windows, `.sh` elsewhere |
| `goal` | the top | what the parts must achieve; bullets under it continue it; with `do`, a bullet `<part>.3dm[: <material>]` is a part to size |
| `printed parts` | the top | bullets `- <part path>: <material>` (`pla`, `petg`, `abs`, `asa`, `tpu`, `nylon`, `resin`), or `none` for every part bought; without the line the AI decides which parts are bought, and a part a list changes counts as PLA; under a part, `NOTE:`, `Fits:` (nested parts to any depth) and `Post Process:` |
| `master`, `issue`, `do`, `affected parts` | an entry | affected parts: paths, `add: <words or path>`, `none` or `unknown` |
| `list` | under a master or an affected part | the list that part starts from, from the folder of the report; a list that is not there stops a real run |
| `resolved` | the last bullet under a master | the marker a run writes; an entry with one is skipped |

### Files

| Path | What it is |
| --- | --- |
| `docs/resolve.md`, `docs/resolve_quickstart.md`, `docs/resolve_cheatsheet.md` | The user pages |
| `tools/listModeling/src/assemblyReport.mjs` | The report grammar: settings, entries, `list:` lines, markers |
| `tools/listModeling/src/newReport.mjs` | The `--assembly-report` template |
| `tools/listModeling/src/resolveReport.mjs` | The run: `readReport`, `carryOut`, `resolveEntry` (tries, repair rounds, the give-up round), `checkAnswer`, `writeLists`, `planEntry`, the dry run |
| `tools/listModeling/src/resolvePrompt.mjs` | The prompt of a try, a repair round and a retry |
| `tools/listModeling/src/resolveAnswer.mjs` | Reads the tags (`readResolveAnswer`, `readFit`) and judges what Rhino measured (`judgeBuild`, `judgeCompare`, `judgePlace`) |
| `tools/listModeling/src/resolveLists.mjs` | The output folder, the names of the lists, the paths of frozen copies |
| `tools/listModeling/src/resolveRecord.mjs` | `resolution.md`, its outcomes, and the report's marker |
| `tools/listModeling/src/resolveNotes.mjs` | Reads earlier records: the last try, its lists, the retry notes |
| `tools/listModeling/src/rhinoSession.mjs` | Starts the Rhino of the run and talks to it through a mailbox folder |
| `tools/listModeling/rhino/resolve_report.py` | The script inside Rhino. Requests: `survey`, `build`, `compare`, `place`, `order`, `views`, `freeze`, `kept`, `show`, `note`, `stop`. It reads the parts and builds lists into models of their own; it never changes a part |
| `tools/listModeling/src/resolveSize.mjs` | The size loop: `planSizeSteps` (the order), `stepText`, `stepEntry`, `quoteAllowed` |
| `tools/listModeling/src/resolveArchive.mjs` | `status: reset`: `planReset`, `applyReset`, the report's status line |
| `tools/listModeling/src/resolveScript.mjs` | The script of `script: true`, batch or sh |
| `tools/listModeling/rhino/into_list.py` | `--run --into`: builds a list as a model's own list in its units and saves over it |
| `tools/listModeling/prompts/size.md` | Sent with each size step: read the `3d-printing` skill, who carries a fit, leave-outs |
| `tools/listModeling/prompts/resolve.md` | What the AI is told: the tags, the starting list, common changes, fits, when to give up |
| `tools/listModeling/prompts/fit.md` | Sent too: clearances by process and by material (TPU included), fasteners, threads |
| `tools/listModeling/prompts/materials.md` | Sent with `create-materials`: how to declare and set render materials, and to keep the ones a part has |
| `tools/listModeling/prompts/assemble-placing.md` | Sent when the assembly may change |
| `tests/resolve/` | The `resolve` suite: the stand-in parts' lists and report, the stand-in AI's answers in call order and a retry answer, `add-solid.py`, `add-notes.mjs`, `check.mjs`; the size kits in `sizing/` with `run-sizing.mjs`, `check-sizing.mjs` and `open-assembly.py` |

### The prompt

Each section is in a tag of its own, in this order: `resolve_guide`
(`resolve.md`), `syntax_reference` (`docs/syntax.md`, whole), three
`example_list` (`bracket`, `plate-with-feet`, `knob-and-spring`),
`fit_guide` (`fit.md`, in every run), `placing_guide`
(`assemble-placing.md`, only when the assembly may change: an `add:`,
`unknown` affected parts, the assembly among them, or a master the assembly
does not place yet), `report` (the whole report), `goal` (with the printed
parts), `entry` (with the lists it may write and where a new part goes),
`starting_lists`, `other_lists` (the lists of other parts, staged as files
to open), `coverage`, `assembly`, `parts` (as Rhino measured them),
`views`, `done_in_this_run`; for a retry `earlier_try`, `person_notes`,
`named_entries` and `changed_since`; the `Made by:` line; the line on
materials; and a closing line that asks for the tags. `prompts/guide.md` is
not sent.

With `create-materials`, `materials_guide` (`materials.md`) follows
`fit_guide`, `lamp-base` is a fourth `example_list`, the survey request
carries `materials: true`, and each part of `parts` also tells its render
materials as the model has them: each with its values when it is Physically
Based, else its name and type; the layers that have one; and the objects
that have one of their own. The AI keeps them, and gives a part that has
none one that suits it (a printed part: one named after its print material).
The checker's report of each list is judged with `judgeMaterials`. Nothing
compares the materials of a built list with those of its part: compare and
placement measure shapes.

A repair round repeats all of it and adds `answer_that_failed` (the answer
with line numbers) and `what_went_wrong`. After an answer that gave up,
`why_it_gave_up` takes the place of `what_went_wrong`, and the closing line
asks for another way.

### The answer

Tags, and nothing outside them is read:

```text
<said>
- Both shells of parts/housing.3dm are 0.4 mm wider on each side.
- Screw Holes M3 are new in the Front Shell.
</said>
<list part="parts/housing.3dm">
...the whole list...
</list>
<fits>
- parts/cover.3dm over parts/mount.3dm: grip, 0.1 mm a side, carried by parts/cover.3dm
</fits>
<hand_steps>
- Set 2 M3 x 5.7 heat-set inserts into the back shell.
</hand_steps>
```

or `<cannot>why</cannot>`.

- One `<list>` for each part the entry changes, whole, with the path the
  parts section gives; a repair answer gives every list again. A list for
  the assembly (`part="assembly.3dm"`) only when a part moves, is added or
  is swapped: it places every part with `Import` lines.
- A part added in words (`add: a cable clip`) gets the `.3dm` path the AI
  chooses, inside the folder of the report.
- `<said>` names every object changed on purpose, by its name, its layer
  path or the last level of that path.
- A line of `<fits>`: `<part> over <part>: <kind>, <amount> mm a side,
  carried by <part>`, each part by its path from the folder of the report;
  `in`, `on` or `around` may stand for `over`, and `in` for `mm`. Kinds:
  `slide`, `snug`, `loose` (clearances), `grip` and `press` (an overlap
  that is meant).
- Form problems: a tag the guide does not name, a tag left open, a list for
  a part the entry may not write, two lists for one part, an empty list, a
  character outside plain ASCII in a list.

### Where a part's list starts

1. A `list:` line in the report.
2. Else the list embedded in the part's `.3dm` (the Embedded List panel
   stores it; `listModeling --run` builds a model without one).
3. Else none: the AI writes the list from the numbers Rhino measured and the
   views.

Within one run, a later entry that changes the same part starts from the
list an earlier entry wrote. The survey builds each starting list out of
sight and matches its objects with the part's, by layer and name, then by
place: the coverage. Each object is built the same, built differently (with
its extents, volume and surface numbers), built but not in the part, or not
built. An object that is not built is offered as a frozen copy: an
`Import` of `<part>-kept/<object>.3dm` with the `position` and `z-position`
that land it where it is. The run writes that file into the output folder
(the `freeze` request) only when an answer imports it. With `- actions:
select` the copy is read as solids that the other parts of its element cut
and join.

### The checks, in order

Each runs only when the ones before passed.

1. **Form**: the tags, as above.
2. **ListCheck**, the plugin's parser. An `Import` of a part that a list of
   this run builds counts as found.
3. **A build** of each list in Rhino, out of sight, into a model of its own.
   Errors, or nothing built, fail.
4. **A comparison** of each built part with the part it replaces, or with the
   list an earlier entry of the run wrote, or, for a new part, with the
   master it is drawn from. Every object that differs, is extra or is not
   built must be named in `<said>`. Limits: extents 2 x the tolerance,
   volume 1 percent, surfaces 0.1 mm (0.004 in).
5. **The parts placed together**: the assembly, or the assembly list, with
   every changed part as its list builds it (an `Import` centers a part by
   its box). Overlaps are judged against the parts as they are before the
   change: one that is new, or deeper by more than the measuring
   resolution, fails unless a `grip` or `press` fit declares it. Each
   declared fit must measure within 0.05 mm of its amount; a clearance fit
   must not overlap.
6. When a comparison failed, views of the built part beside the part go
   with the next round.

A problem goes back to the AI with its numbers, for up to
`--repair-rounds` more tries (default 3). An answer that gives up gets one
round, once, that asks for another way; giving up again ends the entry as
could not be done. Lists are written only when every check passes; an entry
whose last try still fails ends as failed, with nothing written.

### Output, names and the marker

- A list is named after its part: `<part>.md`, or `<part>-1.md`, `-2` and
  so on when the name is taken in the output folder, so an owner's file is
  never written over. A part keeps one name for the whole run: a later
  entry that changes it again rewrites that list. The assembly's list is
  named after the assembly (`assembly.md`). Frozen copies go into
  `<part>-kept/` beside the part.
- Every list starts its `Import` paths at the folder of the model it is
  for (a part's list at the part's folder, the assembly list at the
  assembly's), as the Embedded List panel does when the list is pasted
  into that model; the run checks and builds each list that way.
- The record keeps a copy of each list written, as `entry-<n>.<name>`.
- The report's marker:
  `- resolved: 2026-12-20 14:05, resolved/2026-12-20-133012/resolution.md, lists: housing.md, mount.md`,
  with ` (hand steps left)` at the end when steps are left. An entry a
  person marked resolved gets
  `- resolved: <date> <time>, by hand, resolved/<stamp>/resolution.md`.

Using a list: open the part in Rhino, select everything and delete it,
paste the list into the Embedded List panel and run it (or Import File to
Embedded List); or build it into a new model with `listModeling --run
<list>`, which starts `Import` paths at the list's folder and so does not
find a frozen copy. An assembly list places every part with `Import` lines, so the
changed parts are built from their lists first; a new part is a step for a
person, which the record lists.

At the end the run's Rhino closes and, unless `--close`, a new Rhino opens
the assembly as the new lists build it (a preview from the record's
`built/` folder) when an assembly list was written, else the assembly. A
Rhino started with a `/runscript` passes that start line on, broken, to the
Rhino it starts for a linked block, which then reports "File type not
supported" for the script; the new Rhino has no script.

### The record

`resolved/<yyyy-mm-dd-hhmmss>/` beside the report holds `resolution.md`, a
copy of the report, each try's prompt (`entry-<n>.try-<k>.prompt.md`),
answer (`.answer.md`) and survey (`.survey.json`), the copies of the lists
written, and `built/entry-<n>/`: the models built to check, the starting
lists under `coverage/` and each try under `try-<k>/`. `resolution.md`
gives the settings and `lists go to:`, then for each entry its outcome
(done, done with hand steps, could not be done, failed, not done, skipped,
waiting, done by hand, not reached), the starting lists, the lists (written,
or not written and why), the checks line by line, the fits as measured, the
frozen copies, the steps left for a person, and what went wrong in each
failed try.

Retry notes: a person writes bullets under an entry's outcome in
`resolution.md` (`retry: true`, `do:`, `user-support:`, `history:` linking
a heading under `## User Resolved` with a command history and pictures), or
`user-resolved: true`, which marks it resolved by hand with no AI call. An
entry that could not be done or failed waits until a note asks for a
retry. The prompt of a retry holds the lists of the last try (from its
answers, or the copies the record keeps), what its checks said and its last
round of what went wrong, then the notes, the entries they name with their
lists, and what changed in the parts since. A record from
`0.0.0-alpha.3.4.0` or before still reads; its script is shown as an
earlier script, from a version that edited parts. A person's way reaches the
AI as one way among others, never as the rule.

### The size loop (`do: 3d-printing`)

With `- do: 3d-printing` a run also sizes the printed parts for printing,
after any entries left. The parts to size are every part the assembly
places (no part named), the `.3dm` bullets under `goal`, or the parts under
`printed parts` (nested with `Fits:`). Every other part is bought.

- One `order` request measures, for each pair whose boxes meet, the share
  of rays from one part's surface (six axis directions) that hit the other.
  A surrounds B at a share of 0.5 or more that beats the reverse. The order
  is outside in, then the larger volume, then the name; `Fits:` nesting
  wins over the measure, with a note.
- Each part is one step: an entry with the master the part and the issue
  `size for printing`, through `resolveEntry`, so tries, repair rounds,
  records (`## Step N: size <part> (<material>)`) and retry notes work as
  for an entry. The prompt adds `prompts/size.md`, the `3d-printing`
  skill's `SKILL.md` and references, and the step: neighbors with
  materials, the notes and post process lines that apply, and what earlier
  steps said.
- A step may change a printed neighbor, an outer part already sized too.
  Bought parts never. Each part keeps its coordinates.
- `<leave_out>` lines (`<part>.3dm: <object or layer> - "<quote>"`) leave
  objects out of that step's checks; the quote must be in a note of the
  step.
- A step's `place` measures only its pairs. Meshes are kept for the run.
  The terminal and the record give Rhino and AI time per step and in all,
  and the record lists each Rhino request's seconds.
- `--run <list> --into <part>` (the script's lines) checks the list with
  `Import` paths from the part's folder, copies the part to
  `<part folder>/.backup/<yyyy-mm-dd-hhmmss>/`, builds in the part's units
  and tolerance, keeps the list embedded, and saves only a clean build.

### Threads and solids read from a model

Two features of the plugin that resolve lists lean on (`docs/syntax.md`,
Threads and A model read as solids; recipes in section 6):

- `- thread: <size>` on a circle part: ISO coarse `M1.6` to `M12`, any ISO
  size with its pitch (`M3x0.35`), inch `#0` to `1/2`, UNC or UNF. Kept or
  unioned it is a threaded shank; subtracted, the cutter of a threaded
  hole. `thread clearance` makes a hole larger across (0.3 mm without it,
  0.6 mm for a printed hole and a metal screw) or a shank smaller. A bought
  screw is drawn with it; a printed part under M5 still gets an insert hole,
  a pilot hole or a nut pocket.
- An `Import` of a `.3dm` with `- actions: select` and no target reads the
  model's closed solids as kept solids, so the other parts of the element
  cut and join them. Frozen copies come in this way.

### Rules for changing the resolve texts

- `prompts/guide.md` is not part of a resolve run and is not changed for
  it. Advice for resolve lists goes in `resolve.md`, numbers in `fit.md`,
  and a new key or shape in the plugin and `docs/syntax.md`, which every
  run sends whole.
- `resolve.md` uses only keys, shapes and actions that `docs/syntax.md`
  holds. `test/resolvePrompt.test.mjs` keeps it plain ASCII and at most 150
  lines, naming the five tags and the words "starting list", "frozen copy",
  "thread", "grip", "press" and "give up", with no `context.` and no
  Python; it fails when `prompts/procedures.md` is there.
- `fit.md`'s numbers stay those of `scripts/fit-calc.mjs`, its Threads
  section follows the `3d-printing` skill
  (`references/fasteners-and-threads.md` section 1), and its materials
  table is that skill's `references/fits-by-material.md`
  (`test/fit.test.mjs`). The plugin's `thread` line follows the skill's
  `scripts/rhino-thread.py`, profile and steps (`test/skills.test.mjs`).
- `-Suite resolve` builds the stand-in parts from their lists, runs their
  report in a real Rhino with a stand-in AI, then a retry; it runs only when
  named. A live run with a real AI tool costs money for every call.
