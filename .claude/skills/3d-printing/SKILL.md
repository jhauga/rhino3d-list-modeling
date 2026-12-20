---
name: 3d-printing
description: 'Design 3D printed parts in Rhino 8 and in this repository''s List Modeling lists, together with the rhino3d-modeling skill. Covers what prints on FDM and resin printers (clearances by process, holes that print small, elephant''s foot, overhangs, orientation), which joint suits a screw size and a process (clearance holes, pilot holes for thread-forming screws, heat-set inserts, nut pockets, and modeled ISO threads from M5 or #10 up on FDM), a tested Rhino script for threads, molded part features (nominal wall, ribs, gussets, bosses, snap fits, doghouses, locators, clip towers) with 15 STL assets, and exporting and checking STL or 3MF from Rhino. Use it for resolve runs of an assembly report (listModeling --resolve) that add screw holes, threads, bosses or ribs, for a list of a printed part, and whenever the user mentions a thread, a threaded or tapped hole, a screw boss, an insert, a molded feature, an STL check, or printing a part from Rhino. Slicing, G-code and printers are left to the person.'
---

# 3D Printing for Rhino and List Modeling

Design parts in Rhino 8 that print, fit and fasten: which joint suits a
screw and a process, threads that print, molded-style features, and an STL or
3MF that is checked before anyone slices it. It works beside
`rhino3d-modeling`, which holds the fits, the fastener sizes and the List
Modeling syntax.

## 1. When to use it

- A printed part modeled in Rhino, or built from a List Modeling list.
- Screws, inserts, nuts and threads in printed parts: which joint, and how to
  model it.
- Molded-style features in a printed part: walls, ribs, gussets, bosses, snap
  fits, doghouses, locators, clip towers, lids and grooves.
- Exporting a part from Rhino as STL or 3MF, and checking the mesh.
- The resolve runs of this repository (`listModeling --resolve`), whose
  entries add screw holes, threads, bosses or corner blocks to printed parts.

## 2. How the work splits with rhino3d-modeling

| Topic | Skill | Where |
| --- | --- | --- |
| Clearance per fit (press to printed in place), FDM and resin | rhino3d-modeling | `references/3d-printing-fits.md` |
| Fastener sizes: clearance holes, tap drills, pilot holes, inserts, nut pockets, counterbores | rhino3d-modeling | `references/fasteners.md`, `scripts/fit-calc.mjs` |
| Rhino objects, commands, arrays, assemblies, List Modeling lists | rhino3d-modeling | `SKILL.md`, its references |
| Changing solids that already exist, in Rhino | rhino3d-modeling | `references/changing-solids.md` |
| The lists of a resolve entry (`listModeling --resolve`) | rhino3d-modeling | `references/list-modeling-repo.md` section 10 |
| Fits by material (PLA, PETG, ABS, ASA, nylon, TPU), and a TPU part that grips a rigid one | 3d-printing | `references/fits-by-material.md` |
| Which joint suits a screw size and a process | 3d-printing | `references/fasteners-and-threads.md` section 1 |
| Printed threads, and the Rhino thread script | 3d-printing | section 6, `references/rhino.md` section 7 |
| Thread tables, inch and metric, and fastener types | 3d-printing | `references/fasteners-and-threads.md` |
| Molded features and the STL assets | 3d-printing | section 8, `references/plastic-part-design.md` |
| Export and mesh checks from Rhino | 3d-printing | `references/rhino.md`, `scripts/check-stl.py` |

Where both skills give a number, they agree, or the text says why not
(`fasteners-and-threads.md` section 1 explains the two pilot hole figures
and the insert boss). A tool test of this repository,
`tools/listModeling/test/skills.test.mjs`, compares the shared tables.

## 3. Workflow in Rhino

1. **Requirements.** What the part does, the parts it meets, the process
   (FDM or resin), the nozzle (0.4 mm unless told), the material, and every
   fastener by name and size. Ask for what is missing; never guess the
   process for a fit that matters.
2. **Sizes.** Fits and fasteners from `rhino3d-modeling`'s `fit-calc.mjs`
   (`node .claude/skills/rhino3d-modeling/scripts/fit-calc.mjs screw M3`),
   the joint from section 5, threads from section 6, features from
   `references/plastic-part-design.md`.
3. **Model** each part as one closed NURBS solid in millimeters, lowest face
   on z = 0, cutters running past the faces they cut, every boolean checked
   (`references/rhino.md` section 3).
4. **Export** from a headless millimeter document that holds only the part,
   binary STL or 3MF, with a fine mesh (`references/rhino.md` section 4).
5. **Check** the solid in Rhino and the file with `scripts/check-stl.py`.
6. **Hand over.** Slicing, G-code and printing are the person's: give the
   STL and what to watch for (a fit to test, an orientation, supports).

## 4. Fits by process

Model the clearances of `rhino3d-modeling`'s fit table (per side: FDM press
0 to 0.05, snug 0.10 to 0.15, removable 0.20, sliding 0.30 to 0.40, printed
in place 0.40 to 0.50 mm; resin half or less). The published figures by
process, for comparison:

| Process | Moving and print-in-place parts (mm) | Other fits (mm) | Thinnest wall (mm) |
| --- | --- | --- | --- |
| FDM, 0.4 mm nozzle | At least 0.3 (Prusa); 0.5 (University of Zurich guide) | No general value; print a test | 0.8 recommended; one perimeter, about 0.45, does not print |
| SLA, MSLA | 0.5 (Hubs); 0.4 on a Formlabs Form 4 | Assembly 0.2, push fit 0.1 (Hubs) | Not given |

The published resin figures are larger than `rhino3d-modeling`'s resin fits;
they are general guides for any resin printer, and the fit table assumes a
tuned one. Print the coupon of `rhino3d-modeling`'s
`references/3d-printing-fits.md` when a resin fit matters.

**By material** (`references/fits-by-material.md`): PLA, PETG, ABS, ASA
and nylon take the same clearances. ABS, ASA and nylon shrink more (about
0.7% as printed for ABS and ASA), which the slicer's shrink factor makes up,
so every part is modeled at its true size. TPU prints oversize and has its
own table: a TPU sleeve with no lip grips a rigid part when its opening is
0.1 mm a side smaller, and the TPU part carries the fit whenever it meets a
rigid one. No heat-set insert goes into TPU.

What FDM does to a size:

- **Holes print small.** A vertical hole comes out about 0.1 to 0.3 mm
  under its modeled diameter. Model it larger by what a test coupon shows,
  or let the person set the slicer's hole compensation; for a hole that must
  be exact, print it small and drill it.
- **Elephant's foot.** The first layer spreads, which narrows holes at the
  bed and makes mating faces bind. Chamfer the bed edge of holes and of
  faces that meet another part (about 0.4 to 0.6 mm at 45 degrees).
- **Round things export as facets.** Export with a mesh fine enough that
  round holes and pins stay round (`references/rhino.md` section 4).

## 5. Holes and fasteners

The joint comes first (`references/fasteners-and-threads.md` section 1):

- The part a screw passes through gets a **clearance hole**; only the part
  that holds the thread gets a pilot hole, an insert, a nut or a thread.
- **FDM:** a modeled thread only from M5 or #10 up, and best from M8 with
  the coarse pitch. Under that, a **pilot hole for a thread-forming screw**
  (about 0.8 x d for a screw made for plastics; `fit-calc.mjs` gives a
  slightly larger start for a machine screw), or a **heat-set insert hole**
  or a **nut pocket** when the design asks for one.
- **Resin:** a modeled thread when the design asks for one, with the
  clearance of section 6 and a fit test first.
- **Process not given:** the FDM rule, said out loud.
- **Screws placed in a model** give the place, the axis and the size: measure
  them and cut the hole by the rule; leave them where they are.
- Say which joint was chosen and why.

| Method | Use it when | Size it (mm unless marked) |
| --- | --- | --- |
| Clearance hole | The screw passes through this part | ISO 273 fine, medium, coarse: M3 3.2, 3.4, 3.6; M4 4.3, 4.5, 4.8; M5 5.3, 5.5, 5.8. Printed holes print small, so start from medium. Inch: close or free drill, such as #27 (0.1440 in) or #25 (0.1495 in) for #6 |
| Thread-forming screw into a pilot hole or boss | Few assemblies; the usual joint under M5 on FDM | Screw made for plastics: pilot about 0.8 x d (0.70 to 0.88 by resin); machine screw in FDM: `fit-calc.mjs` (M3 2.6 to 2.8). Boss outside about 2 x d, engagement at least 2 x d, a counterbore at the top |
| Heat-set insert | Metal threads that survive many assemblies | Hole from the insert maker's sheet (CNC Kitchen M3 x 5.7: 4.0; `fit-calc.mjs` models 4.1 for a printed hole), wall at least 1.6, blind depth at least the insert length plus 1 |
| Hex nut pocket | Strong metal threads without an insert tool | ISO 4032 across flats plus the gap (`fit-calc.mjs`: + 0.2, M3 5.7), depth the nut height plus 0.2 |
| Tapped hole | A few assemblies; tapped after printing | Tap drill: M3 2.5, M4 3.3, M5 4.2, M6 5.0; enough perimeters that the tap cuts solid plastic |
| Modeled (printed) thread | FDM from M5 or #10, best M8 and up; resin when asked | Section 6 |

Counterbores, countersinks, screw length and the inch sizes are in
`rhino3d-modeling`'s `references/fasteners.md`; full thread tables from M2
to M16 and #0 to 1-1/2 in are in `references/fasteners-and-threads.md`.

## 6. Printed threads in Rhino

- **Size.** On FDM with a 0.4 mm nozzle, threads under about M5 do not
  print. Use M8 or larger with the coarse pitch (M8 x 1.25, M10 x 1.5,
  M12 x 1.75) when a thread must be printed.
- **Clearance.** Give the pair a diametral clearance of 0.6 mm to start:
  the bolt 0.3 under nominal and the hole 0.3 over, both on the diameter.
  That leaves 0.3 mm on each side measured radially, but only about 0.15 mm
  square to the 60-degree flanks, so loosen it if the fit test binds. A
  printed hole for a metal bolt takes the whole 0.6.
- **Ends.** Chamfer the bolt tip and countersink both ends of a threaded
  hole: the bed side clears elephant's foot, the top guides the bolt in.
- **Length.** Whole turns (a multiple of the pitch) end cleanly. The script
  sweeps whole turns past both ends and cuts to length, so any length works.
- **Orientation.** A bolt standing on its head is round all around (good
  for a fit test); a bolt that carries load prints lying down on a flat cut
  along one side. A threaded hole prints vertical.
- **The script.** `scripts/rhino-thread.py` builds an M8 x 1.25 bolt and a
  block with a matching threaded hole in a new millimeter document, checks
  both and writes them to a `.3dm`. Its function `iso_thread(start, end,
  diameter, pitch, inside, clearance, tolerance)` makes the bolt's outside or
  the hole's cutter as one closed solid between two points.
  `references/rhino.md` section 7 has how it works and what a run measured.
- **In a list.** `- thread: M8` on a circle part draws the same thread in a
  List Modeling list: a shank, or the cutter of a threaded hole when the part
  subtracts, with `- thread clearance:` for the clearance across (0.3 mm on a
  hole unless written). ISO M1.6 to M12 and inch #0 to 1/2 in.

## 7. Orientation and parts that assemble

- FDM parts are weaker across layers than along them. Orient a part so its
  main load runs along the layers: snap arms and hooks lie along the bed,
  and pegs that take side loads lie down.
- Overhangs up to 45 to 60 degrees from vertical print without supports.
  Steeper faces need supports, a chamfer, or another orientation. Bridges
  sag past about 5 mm; a horizontal hole gets a teardrop or diamond top.
- **Print-in-place parts** keep the in-place gap between every pair of
  moving surfaces, the first layer included, and no supports in the gaps.
- **Snap fits.** For a straight cantilever the strain at the root is
  1.5 y t / L^2 (y deflection, t thickness at the root, L arm length). Keep
  it under the material's allowable strain (about 60% of it for a snap used
  again and again), and print the arm along the bed.
- **Locators** (a pin and a socket) line parts up before the screws go in;
  give the pin the sliding gap. **Enclosures**: a lip on the lid and a
  groove in the base; standoffs hold a circuit board off the floor.

## 8. Molded features and the assets

`references/plastic-part-design.md` gives the rules for walls, ribs,
gussets, bosses, holes, radii, draft, snap fits, doghouses, locators and clip
towers, and how to print a prototype of a part that will be molded. The 15
STL files in `assets/` show those features at real sizes, in millimeters,
each lying in its print orientation on z = 0:

| File | What it shows |
| --- | --- |
| [wall-with-ribs.stl](assets/wall-with-ribs.stl) | A 2.0 wall with ribs and a connecting rib tied into a side wall |
| [screw-boss-gusseted.stl](assets/screw-boss-gusseted.stl) | A boss for a 2.5 mm thread-forming screw, with gussets and a rib to the side wall |
| [heat-set-insert-boss.stl](assets/heat-set-insert-boss.stl) | A boss for an M3 x 5.7 heat-set insert |
| [corner-gusset-bracket.stl](assets/corner-gusset-bracket.stl) | An L bracket with radii, two gussets and M3 holes |
| [snap-fit-hook.stl](assets/snap-fit-hook.stl) | A cantilever snap hook, printed on its side |
| [snap-fit-catch.stl](assets/snap-fit-catch.stl) | The window the hook catches in |
| [doghouse.stl](assets/doghouse.stl) | A doghouse on a panel for a clip or pin |
| [clip-tower.stl](assets/clip-tower.stl) | A hollow clip tower with a slot for a retaining clip |
| [locator-pin.stl](assets/locator-pin.stl) | A cored locator pin |
| [locator-socket.stl](assets/locator-socket.stl) | The socket boss for the locator pin |
| [pcb-standoffs.stl](assets/pcb-standoffs.stl) | An enclosure floor with four circuit board standoffs |
| [lid-lip.stl](assets/lid-lip.stl) | A lid with a lip that fits the base's groove |
| [base-groove.stl](assets/base-groove.stl) | An open box with a groove in a thickened rim |
| [hex-nut-pocket.stl](assets/hex-nut-pocket.stl) | An M3 nut pocket over a clearance hole |
| [print-in-place-hinge.stl](assets/print-in-place-hinge.stl) | Two leaves and a captive pin that print assembled |

The table in `plastic-part-design.md` has each one's dimensions, the rule
behind them, and its box as Rhino reads it.

- **In Rhino:** `_Import` the STL; an inch model converts it from
  millimeters.
- **In a list:** `- Import: <path>/<file>.stl`, with `- units: mm` in the
  list's `# Document` block, because a mesh file has no unit.
- **An asset is a mesh**, so it is a reference or a placed part, never a
  solid to cut or join. To give a part the feature, model it in NURBS from
  the dimensions in the table.

## 9. In resolve runs

A resolve run (`listModeling --resolve`) asks an AI tool for List Modeling
lists that rebuild each part an entry of an assembly report changes, checks
each list in Rhino against the part and the parts around it, and writes the
lists that pass; it never changes a part. What this skill decides reaches that
AI through `tools/listModeling/prompts/fit.md`: its Materials section (from
`references/fits-by-material.md`), its Threads section (the rule of section 5
and the `thread` line) and its heat-set insert recipe. A thread plug-in named
in a report is not used: a list draws a thread with its `thread` line, which
follows this skill's `iso_thread` (a tool test compares the two profiles).

**Size steps (`do: 3d-printing`).** A report with that line has each printed
part sized in a step of its own, from the outside in. Each step sends this
skill whole: `SKILL.md` and every file of `references/`, with
`tools/listModeling/prompts/size.md`, which points the AI to sections 4, 5
and 7 here, to `references/fits-by-material.md` sections 5 ("Who carries
the fit") and 6 (the TPU sleeve example), to
`references/fasteners-and-threads.md` section 1 when a screw, insert or
thread is involved, and to "Nominal Wall" in
`references/plastic-part-design.md`. The step's text gives the materials of
the part and of each neighbor, printed or bought, so the fit comes from this
skill's table for that pair. A change to those sections changes what size
steps do, and the size kits of the `resolve` suite (`tests/resolve/sizing/`)
use their numbers (a TPU grip of 0.1 mm a side, a resin slide of 0.1 mm, a
PETG slide and a snug pocket of 0.2 mm).

## 10. Scripts and references

Scripts, Python 3:

- [scripts/rhino-thread.py](scripts/rhino-thread.py): run in Rhino 8; builds
  and checks an M8 bolt and a threaded block, and holds `iso_thread`.
- [scripts/check-stl.py](scripts/check-stl.py): standard library only, run
  outside Rhino (`py -3 scripts/check-stl.py --size 40x20x5 part.stl`);
  checks an STL (closed, manifold, outward, shells, size). `--help` lists
  the options.

References:

- [references/fasteners-and-threads.md](references/fasteners-and-threads.md):
  which joint for which screw, inch and metric thread tables, clearance
  holes, tap drills, nuts, cap screws, heat-set inserts, thread-forming
  screws, printed thread geometry, fastener types.
- [references/fits-by-material.md](references/fits-by-material.md): fits
  by material and pair of materials, which part carries the clearance, how
  TPU prints, the TPU sleeve that grips a rigid part worked out, shrinkage,
  and heat-set inserts by material.
- [references/rhino.md](references/rhino.md): scripts, units, headless
  documents, export, checks, the tested plate script, the thread script, and
  the assets in Rhino and in a list.
- [references/plastic-part-design.md](references/plastic-part-design.md):
  molded part features with sizing rules, molding basics and defects,
  printed prototypes for molding, and the asset table.
- [references/glossary.md](references/glossary.md): the terms these files
  use.

Each reference except the glossary ends with the sources of its figures.
