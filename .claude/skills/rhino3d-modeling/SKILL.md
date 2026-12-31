---
name: rhino3d-modeling
description: 'Expert 3D modeling in Rhino 8 and later, and for this repository''s List Modeling features: building solids with holes, pockets, shells, revolves, pipes, meshes and SubD; making many models at once (arrays, part families, assemblies of imported blocks); and sizing parts that must fit, above all 3D printed parts (clearance, press and sliding fits, heat-set inserts, nut traps, screw clearance and pilot holes, counterbores, elephant''s foot, teardrop holes) and printed parts joined to bought hardware with common fasteners. Use it for List From Image, Assemble and Resolve work (listModeling, prompt.md, tools/listModeling/prompts), when writing, reviewing or fixing a List Modeling list, when preparing a model for STL or 3MF export, and whenever the user mentions Rhino, a .3dm, an assembly, a tolerance, a fit or clearance, a screw size such as M3 or #6-32, an insert, or printing a part, even if they never say "modeling". For script or plugin code, use rhino3d-scripts or rhino3d-plugins alongside it.'
---

# Rhino 3D Modeling

Model real parts in Rhino, and in List Modeling lists, so that they print,
fit together and bolt to the hardware they were made for. This skill is the
modeling knowledge; `rhino3d-scripts` and `rhino3d-plugins` cover code.

## What to read for the task

| Task | Read |
| --- | --- |
| Size two parts that go together, or check a fit | Section 4, then `references/3d-printing-fits.md` |
| A screw, nut, insert or other fastener | Section 5, then `references/fasteners.md`; run `scripts/fit-calc.mjs` |
| Pick commands, object types, arrays, blocks, export checks | Sections 1 to 3 and 7, then `references/rhino-objects-and-commands.md` |
| List From Image, Assemble, `prompt.md`, the AI texts, a list to write or review | Section 6, then `references/list-modeling-repo.md` |
| A list that builds a fit or fastener feature | `references/list-modeling-repo.md`, section 6 (recipes checked by the parser) |
| Change a part that is already modeled, in Rhino | Section 9, then `references/changing-solids.md` |
| A resolve entry (`listModeling --resolve`): lists that build the changed parts | `references/list-modeling-repo.md` section 10, and section 6 for the recipes |
| A resolve size step (`do: 3d-printing`): a printed part sized to fit once printed | `references/list-modeling-repo.md` section 10 ("The size loop"), with the `3d-printing` skill |

Read only what the task needs. The references have tables of contents.

## 1. Pick the right kind of object

Rhino has points, curves, surfaces, polysurfaces, solids, light-weight
extrusions, meshes and SubD objects. For anything that must fit, bolt or
print:

- **Model in closed NURBS solids** (closed polysurfaces and capped
  extrusions). They hold exact sizes, take exact holes, fillets and
  chamfers, and booleans on them are reliable. List Modeling builds only
  these.
- **Use SubD for organic shape** (a grip, a sculpted cover), then `ToNURBS`
  before adding holes and fit features, which need exact geometry.
- **Treat meshes as an export or an input**, not a modeling base. A mesh has
  no true circles, so fit features cut into a mesh are approximate. Do the
  fits in NURBS; mesh last.

A surface has no thickness and an open polysurface has holes in its skin:
neither can be printed until it is closed (`Join`, `Cap`), and `What` or the
Properties panel says "closed".

## 2. How to model a part

The same order works by hand in Rhino and in a list:

1. **Units and tolerance first.** Millimeters with an absolute tolerance of
   0.01, or inches with 0.001. A tolerance coarser than a tenth of the
   smallest clearance in the model ruins that clearance.
2. **Place it on purpose.** Footprint centered on the origin, lowest face at
   z = 0, +Z up. Every part of an assembly shares those coordinates.
3. **Outside in.** The outer solid first, then what is added (union), then
   what is removed (subtract: holes, pockets, slots, the hollow inside), then
   rounded and chamfered edges last.
4. **Cutters overlap.** A cutter passes through or into the solid by a
   margin (0.5 mm is plenty); a face of a cutter never lies exactly on a face
   of the solid. Coplanar faces are the most common reason a boolean fails or
   leaves a skin.
5. **Hollow parts.** Subtract an inner solid smaller by the wall on each
   walled side, or use `Shell`. When the hollow is closed all around, cut the
   opening that leads into it first, then the inner solid.
6. **Fillets last and small.** Under half the shortest edge next to them,
   under the wall thickness, and under any corner radius they run along.
7. **One body, one layer**, named after the part (`Box::Lid`), so it can be
   hidden, selected and exported alone.
8. **Check before you trust it:** `What` (closed solid?), `ShowEdges` (no
   naked or non-manifold edges), `Check`, then `Distance` and `Radius` on
   every fit.

## 3. Many models: arrays, families and assemblies

"An array of models" means one of three jobs; settle which before modeling.

**Repeated features in one part** (a hole pattern, ribs, posts):

- Rhino: `Array` (rows, columns, levels), `ArrayLinear`, `ArrayPolar`,
  `ArrayCrv`, `ArraySrf`, and `ArrayHole` / `ArrayHolePolar` for holes
  already in a solid. Array the cutter, then do one boolean.
- List: one part with `positions: (x1, y1), (x2, y2), ...`; every copy is
  its own object and the header owns them in order (`Posts[2]` is the third).
  Values on a container header reach every part under it, so a hole and its
  counterbore share one `positions` line.

**A family of related parts** (the same bracket in four lengths, a set of
spacers):

- Drive every size from a few numbers and write the arithmetic
  (`width: (40 + 2 * 3)mm`), so a variant is an edit of one or two values.
- In a list, one file per variant, or one list with one element per
  variant side by side on its own layer. Name parts and layers after the
  variant (`Spacer 10`, `Spacer 12`).
- In Rhino, blocks (`Block`, `Insert`, `BlockEdit`) for parts that repeat
  unchanged; Grasshopper when the variants are many.

**An assembly** (several parts that go together):

- Rhino: one layer per part, blocks or linked blocks for bought parts,
  `Worksession` for whole files. Check clashes with `Intersect`,
  `BooleanIntersection` on copies, or a `ClippingPlane` section.
- List: `Import: <file>` places a `.3dm`, mesh, STEP file or another list as
  a block, by the center of the box around it. A part 40 high that stands on
  z = 0 has `z-position: 20`. `orientation` turns it, `rotation` spins it,
  `positions` places copies. Imports never cut: the new part gets its holes
  as ordinary subtract parts.
- Assemble writes these lists from the parts you have (section 6).

**How a part looks** (render materials, not print materials):

- Rhino: a render material on a layer, or on an object for the exception.
  It shows in the Rendered display mode.
- List: declare each material once under `materials` in the `# Document`
  block (a name with `color`, `metallic`, `roughness` and, for a clear
  part, `opacity` and `ior`), give a body's layer its material with
  `LayerMaterial` beside `LayerName`, and use `set-material` on a part of
  another finish. After a `select`, `set-material` is a step that sets what
  is selected.

## 4. Parts that fit together

The words first, because they cause most fit mistakes:

- **Clearance** is the gap you design on purpose. **Per side** is the gap on
  one side; **diametral** (total) is twice that. This skill and most printing
  guides give it per side. Always say which.
- `opening = part + 2 x clearance` across a width or diameter;
  `radius = part radius + clearance`; a blind pocket adds the clearance once
  at its bottom.

Starting clearances per side, FDM with a 0.4 mm nozzle (resin: half or less, see the reference):

| Fit | Per side | Feels like |
| --- | --- | --- |
| Press | 0 to 0.05 | Needs force; cracks FDM layers, so prefer crush ribs or glue |
| Snug | 0.10 to 0.15 | In by hand, no play |
| Removable | 0.20 | In and out by hand; the repository's default |
| Sliding or turning | 0.30 to 0.40 | Slides, drawers, hinge pins |
| Printed in place | 0.40 to 0.50 | Moving parts printed already assembled |

The procedure:

1. Name the two parts and what the joint must do.
2. Keep one part nominal: a bought part, the one harder to reprint, or by
   default the one that goes in. Give **all** the clearance to the other.
3. Add clearance only across the directions it fits in. A slide fits across
   its width and thickness, not along its length; a face that ends flush gets
   no gap along it.
4. Compute and write the arithmetic down (`radius: (5 + 0.2)mm`).
5. Check the wall left around the opening (0.8 mm FDM at the least, 1.2 mm
   for strength, 1.6 mm around a heat-set insert). Grow the outside, never
   shrink the clearance, to fix a thin wall.
6. Add a 0.4 to 0.6 mm lead-in chamfer at the mouth, and a small 45 degree
   chamfer on edges that touch the build plate (elephant's foot).
7. Say which part got the clearance and how much per side, in a note or the
   list's opening comment.
8. When the fit matters, print the coupon in `references/3d-printing-fits.md`
   section 7 first and use what it shows.

What printing does to a size: vertical holes come out about 0.1 to 0.3 mm
small (add 0.1 to 0.2 to the diameter, or drill after); horizontal holes sag
at the top (model a teardrop, or drill); the first layers flare; heights
round to whole layers; long parts in warping materials shrink; parts are
weakest between layers, so orient loads along them.

`node .claude/skills/rhino3d-modeling/scripts/fit-calc.mjs fit 10 --fit sliding`
prints the opening for a 10 mm part, with the list lines.

## 5. Joining with fasteners

The part a screw passes through gets a **clearance hole**; only the part
that holds the thread gets a **pilot hole, an insert or a nut**. Model from
the datasheet of the fastener you will buy, not from memory of "an M3".

| Joint | Use when | Model in the printed part |
| --- | --- | --- |
| Heat-set insert | Opened often; a clean metal thread | The maker's hole + 0.1 mm; depth = insert length + 1, or the screw's reach + 0.5 when that is deeper; boss = insert outer diameter + 2 x 1.6 |
| Thread-forming screw | Assembled a few times | A pilot a little over the tap drill (M3: 2.6 to 2.8) |
| Nut trap | Thread where an iron cannot reach | Hex pocket: nut across flats + 0.2, height + 0.2 |
| Screw and nut, or into a bought part | Clamping through | Clearance holes (ISO 273 medium for printed holes) |
| Counterbore or countersink | Head below the surface | Head + 1 mm across, head height + 0.3 deep; flat head: cone 90 degrees, head + 0.4 |

M3 at a glance (FDM, mm): clearance 3.4, tap 2.5, thread-forming pilot 2.6
to 2.8, nut pocket 5.7 across flats (hexagon radius 3.291) x 2.6 deep,
counterbore 6.5 x 3.3, countersink 7.1, M3 x 5.7 heat-set insert hole 4.1
and 6.7 deep in an 8 mm boss.

`node .claude/skills/rhino3d-modeling/scripts/fit-calc.mjs screw M4 --plate 6`
prints every size for one screw, metric M2 to M8 or inch #4-40 to 1/4-20,
with the list parts that cut them. `references/fasteners.md` has the tables
and sources, screw length, and engagement.

A hexagon in CAD and in a list is sized by the circle through its corners:
`radius = across flats / sqrt(3)`, written `radius: 5.7 / 1.7320508`. In a
list, `shape: hexagon` has a corner on the height axis, so its flats face the
width axis.

**A printed part joined to a bought part** (a board, an extrusion, a
bearing, a motor): the bought part is nominal. Take its sizes from its
datasheet or its model, put every clearance on the printed side, say the
unit of any mesh you are given, and drill or ream a printed hole when a
bought pin or bearing needs it exact.

## 6. List From Image and Assemble in this repository

Both are jobs of the `listModeling` command line tool
(`tools/listModeling`). They send files and a description to an AI command
line tool and get back a List Modeling list, checked by the plugin's own
parser (`tools/listCheck`).

- **List From Image**: every file is a view of one part. The list models the
  part again from what the views and the description say.
- **Assemble** (`assemble: true` in `prompt.md`, or `--assemble`): every
  file is a part. `type: model` designs a new part that fits them,
  `type: assembly` places them with `Import` lines, `type: both` does both.

What decides whether the fits come out right is the description (the
`prompt:` line). Help the user write one that gives: units and one overall
size; the process ("FDM, PETG, 0.4 mm nozzle"); every joint with its fit,
its clearance per side and which part carries it; every fastener by name and
size; the walls and what must be flush; and the unit of any mesh file.
Add `- process: fdm` (or `resin`; `--process` for one run): the AI then also
gets `tools/listModeling/prompts/fit.md`, this skill's clearance and fastener
tables, which Assemble `type: model` and `both` send in any case.
Add `- create-materials: true` (`--create-materials` for one run; the same
line in an `assembly-report.md` for Resolve) when the list should also
declare render materials and set them: the AI then gets
`tools/listModeling/prompts/materials.md`, and a list that sets a material
it does not declare goes back for repair. Say each part's finish in the
description.

When reviewing a list the AI wrote: read its opening comment (it names every
estimate), then check units, one element and layer per body, each joint's
arithmetic, each fastener size against `references/fasteners.md`, walls,
cutter overlap and order, and fillet sizes; then build it in Rhino and look.
The checker reads words; only Rhino shows whether a cut worked.

House rules that come with the features:

- `tools/listModeling/prompts/guide.md` is the owner's: a change is kept only
  after a live trial against two cases. New advice for the AI goes in a new
  text beside it, loaded by `src/prompt.mjs`, like the `assemble*.md` texts.
- Terms in backticks in the guide must exist in `docs/syntax.md`
  (`test/prompt.test.mjs` checks it). Use only the syntax the reference
  describes; never invent a key, a shape or an action.
- Plain ASCII in lists and in every repository text: no plus-minus, degree
  or multiplication signs, hyphens only (no em or en dashes), placeholder
  data only (`Jane Doe`, `Acme Corp`, `C:\Projects\sample\`).
- `-Suite tool` and `-Suite unit` need no AI and no Rhino. `-Suite image`
  calls a real AI tool and costs money; run it only when asked. Set
  `_LIST_MODELING_HOME` to a scratch folder before trying runs by hand.

`references/list-modeling-repo.md` has the file map, the prompt order, the
`prompt.md` keys, example descriptions, Assemble placement rules, and list
recipes (counterbores, nut traps, side nut slots, heat-set insert bosses,
tongue and groove, countersinks) that parse with no errors or warnings.

## 7. Ready to print

1. `BoundingBox`: the size and the unit are what they should be.
2. Each part is one closed solid (`What`); `ShowEdges` shows no naked or
   non-manifold edges; `Check` and `SelBadObjects` find nothing.
3. Every fit and fastener feature measured (`Distance`, `Radius`).
4. Export per part (or one 3MF), selected by layer, with the mesh Detailed
   Controls set finer than the smallest clearance (about 0.01 mm maximum
   distance, edge to surface, for small parts). The document's tolerance
   does not control the export mesh.
5. Read the STL back and run `ShowEdges` on it, or let the slicer check it.

## 8. How to answer

When the user asks for sizes, give them so they can be checked:

- State the process, the units and whether clearances are per side.
- A table: feature, nominal, clearance or rule, the size to model, and
  where the number comes from.
- Say which part is nominal and which carries the clearance.
- For a list, write the parts with the arithmetic visible, and an opening
  comment that names every estimate and which part got the clearance.
- Recommend a test print when a fit is tight, sliding, or in a material or
  printer the numbers were not made for. These are starting points, not
  guarantees.

## 9. Changing parts that already exist

An edit in Rhino, by hand or by a script, changes a solid that is already
there: a wall grows, a tab comes off, a hole is filled, a block is added. A
resolve entry changes no solid: it writes lists that build the changed parts
again (`references/list-modeling-repo.md` section 10).

1. **Name the kind of change** (grow, take off, fill, add, move, replace,
   fasten, make room) and the parts that must follow it.
2. **Measure first:** the faces (plane or cylinder, normal, own box, loops,
   neighbours), the base surface a feature sits on, the solid's volume and
   largest edge tolerance, and what holds what. Find a feature by the faces
   wholly beyond its base surface, grown by neighbours inside that footprint;
   a face it shares with the base is a face to rebuild.
3. **Climb the ladder of the family.** Each family in
   `references/changing-solids.md` lists its ways best first, with what was
   tried in Rhino. Taking a feature off, for example: delete and untrim (exact
   when the notched faces are iso-trimmed), over-cut and refill (exact when
   everything in the wedge turns about one axis), split and close from the
   edges (close, not exact), revolve the section back, a boolean, a patch.
   When a way fails, take the next one; do not try the same way again.
4. **A person's way is an idea, not the rule.** A command history a person
   wrote shows one way that worked for them. Use it when the geometry is
   like theirs and no exact way fits; otherwise choose the way that fits
   better.
5. **Check after:** valid and closed, no naked edges, the largest edge
   tolerance under the model's, the volume and box changed by what was
   meant, the faces that should stay still in place, no new overlap with
   other parts.
