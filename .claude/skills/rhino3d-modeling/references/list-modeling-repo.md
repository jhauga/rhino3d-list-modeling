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
10. Resolve: changing parts from an assembly report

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
| `tools/listModeling/src/prompt.mjs` | Builds the prompt: which texts, in which order |
| `tools/listModeling/src/configFolder.mjs` | Reads `prompt.md`; the table of known keys |
| `tools/listModeling/src/assemble.mjs` | Parts and sketches, list parts, the paths after `Import` |
| `tools/listModeling/src/prepare/` | Summaries of `.3dm`, mesh, STEP, G-code, SVG and PDF inputs |
| `tools/listModeling/test/` | The `tool` suite (`node --test`), with a stand-in AI tool |
| `tools/listCheck/` | The checker: the plugin's parser as a console program |
| `examples/*.md` | Example lists; `bracket`, `plate-with-feet` and `knob-and-spring` are sent with every run, `assembly` with assembly runs; `fit-coupon` (the coupon of `references/3d-printing-fits.md` section 7) is never sent |
| `tests/listModeling/configFiles/` | The `image` suite's config folders, including `ideation` (a slide with 0.008 in per side) and `assemble-model`, `assemble-assembly`, `assemble-both` |

## 3. Running them

```text
node tools/listModeling --version
node tools/listModeling -a claude -m sonnet -e medium          (save the AI tool, model and effort)
node tools/listModeling C:\Projects\sample\bracket.png -p "A 3 mm steel bracket, 80 x 30 mm, two 6 mm holes."
node tools/listModeling --config C:\Projects\sample\bracket --dry-run   (shows what would be sent; costs nothing)
node tools/listModeling --config C:\Projects\sample\shelf --assemble
node tools/listModeling --config C:\Projects\sample\bracket --process fdm --dry-run   (Fit text: yes)
node tools/listModeling --run C:\Projects\sample\lists\bracket.md
dotnet build tools/listCheck/ListCheck.csproj -c Release           (once, so lists get checked)
dotnet tools/listCheck/bin/Release/net8.0/ListCheck.dll [--json] <list.md>
```

`prompt.md` keys (case, spaces, hyphens and underscores ignored):

| Key | Values | Notes |
| --- | --- | --- |
| `ai-tool`, `model`, `effort`, `timeout` | as on the command line | command line flags win over `prompt.md` |
| `process` | `fdm`, `resin` or `none` (any case); also `--process` | never saved; `fdm` or `resin` sends `prompts/fit.md` and a `Made by:` line after the description; any other value is exit code 2; `--new` writes no `process` line |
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
`prompts/fit.md` when the run sends it, then `docs/syntax.md` whole, then
the example lists, then the inputs and the description, then for `process`
`fdm` or `resin` the line `Made by: FDM printing` or `Made by: resin
printing`.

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
- The prompt is long (about 75,000 characters, 85,000 for Assemble, about
  3,000 more with `fit.md`). Add short, rule-like text; a table of numbers is
  better than a paragraph.
- The AI writes plain ASCII: no plus-minus, degree or multiplication signs,
  no dash but the hyphen. The same holds for every text in this repository.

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
- [ ] Then run it (`--run`, or the panel) and look: the checker reads words,
      only Rhino shows whether a cut worked.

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

## 10. Resolve: changing parts from an assembly report

Written for `0.0.0-alpha.3.4.0`. `listModeling --assembly-report <folder>`
writes `assembly-report.md` beside an assembly: a person lists, by section,
each change (`master`, `issue`, `do`, `affected parts`, and a `process`
line for the whole report). `listModeling --resolve <folder>` asks the AI
tool for one Rhino script per entry not yet marked `resolved`, runs each in
one Rhino, backs a model up before replacing it, and writes a record in
`resolved/<stamp>/` (`resolution.md`, the prompts, the scripts, the survey
of each try).

```text
node tools/listModeling --assembly-report C:\Projects\sample\shelf
node tools/listModeling --resolve C:\Projects\sample\shelf --dry-run   (the prompts; no AI call)
node tools/listModeling --resolve C:\Projects\sample\shelf
```

| Path | What it is |
| --- | --- |
| `docs/resolve.md`, `docs/resolve_quickstart.md`, `docs/resolve_cheatsheet.md` | The user pages |
| `tools/listModeling/src/assemblyReport.mjs` | The report template, with its `process` line |
| `tools/listModeling/src/resolveReport.mjs` | The run: which entries run, wait or are marked by hand, tries, repair rounds, the give-up round |
| `tools/listModeling/src/resolvePrompt.mjs` | The prompt of a try, a repair round and a retry |
| `tools/listModeling/src/resolveRecord.mjs` | The record `resolution.md` and its outcomes |
| `tools/listModeling/src/resolveNotes.mjs` | Reads a person's retry notes from the records |
| `tools/listModeling/rhino/resolve_report.py` | The driver inside Rhino: surveys, runs a script with a `context`, checks and writes |
| `tools/listModeling/rhino/resolve_shapes.py` | `close_opening` and `thread` for the `context` |
| `tools/listModeling/prompts/resolve.md` | What the AI is told: the `context` calls and the rules |
| `tools/listModeling/prompts/procedures.md` | The families of `references/changing-solids.md`, short, for a script |
| `tools/listModeling/prompts/fit.md` | Sent too; its Threads section holds the `3d-printing` skill's joint rule |
| `tests/resolve/` | The `resolve` suite: lists for the stand-in parts, the report, the stand-in AI's answers in call order, `check.mjs` |

The prompt of a try: `resolve_guide` (`resolve.md`), `procedures`
(`procedures.md`), `fit_guide` (`fit.md`), the assembly, the parts with
their object ids, the views to open, the report, what was done earlier in
the run, the entry, and the process line. A repair round adds the script
that failed and what went wrong; a give-up round (after `context.cannot`)
adds why it gave up and asks for another procedure; a retry adds the
earlier try, the person's notes, the entries the notes name, and what
changed in the parts since.

Retry notes: a person writes bullets under an entry of a run's
`resolution.md` (`retry: true`, `do:`, `user-support:`, `user-resolved:
true`, `history:` linking a heading under `## User Resolved` with a command
history and pictures). An entry that could not be done or failed waits
until its notes ask for a retry; `user-resolved: true` marks it resolved by
hand with no AI call. A person's way reaches the AI as one idea among the
procedures, never as the rule (section 4 of `references/changing-solids.md`).

Rules for changing the resolve texts:

- `prompts/guide.md` is not part of a resolve run and is not changed for
  it. Advice for resolve scripts goes in `resolve.md` (the context and the
  rules), `procedures.md` (how to change solids) or `fit.md` (numbers).
- The family headings of `procedures.md` are the family headings of
  section 3 of `references/changing-solids.md`; a tool test fails when they
  differ. Change a family in both.
- Every `Rhino.` name in `procedures.md` and `resolve.md` must exist in
  RhinoCommon; the `resolve` suite checks it by reflection inside Rhino.
- No text names a plug-in. The driver refuses commands of plug-ins that do
  not ship with Rhino (they may open a window nobody answers) and commands
  that open or save models.
- `fit.md`'s numbers stay those of `scripts/fit-calc.mjs`
  (`test/fit.test.mjs`); its Threads section follows the `3d-printing`
  skill (`references/fasteners-and-threads.md` section 1).
- `-Suite resolve` runs the stand-in report in a real Rhino with a stand-in
  AI; it runs only when named. A live run with a real AI tool costs money
  for every call.
