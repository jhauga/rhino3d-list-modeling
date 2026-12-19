# Changing Solids That Already Exist

How to change a part that is already modeled: grow a wall, take a tab off,
fill a hole, add a block, cut a screw hole where a person placed a screw.
This is the work of editing a part in Rhino, by hand or with a script. A
resolve run (`listModeling --resolve`) changes no part: it writes lists
(section 6).

Each way below says whether it was **tried** and on what. The trials ran on
2026-12-18 in Rhino 8.38 with Python 3.9, headless, on copies of a printed
wall mount and its housing (inches, tolerance 0.001: an arched back shell
whose rounded tab carries a screw hole, front and back housing shells with
screw holes) and on the resolve suite's stand-ins (inches, tolerance 0.01).
A way marked **not tried** is advice only.

## Contents

1. Reading a change
2. Measure first
3. Procedure families
4. A person's way as a source of ideas
5. Checks after a change
6. A resolve run writes lists

## 1. Reading a change

Name the kind of change before choosing a way, and the parts that must
follow it:

| Kind | Examples | Family in section 3 |
| --- | --- | --- |
| Grow or shrink | walls longer by 0.015, a lid 2 mm thicker | Grow or shrink a wall |
| Take off | a tab, a boss, a rib, a mounting ear | Take a feature off |
| Fill | a hole no longer needed, a cutout for a part that is gone | Fill a hole or a cutout |
| Add | a corner block, a boss, a standoff, a rib | Add a feature |
| Move | a hole pattern, a mount, a slot | Move holes or mounts |
| Replace | a button becomes a slide switch | Swap a component |
| Fasten | screw holes, inserts, threads | Screw holes and threads |
| Make room | a board too close to a display | When parts must follow |

A change to one part often moves another: a wall that grows can run into
the part around it; a part that moves needs its holes moved with it. List
those parts first, and check them last (section 5).

## 2. Measure first

Never cut from a guess. Before changing anything, read:

- **The faces.** For each face: plane or cylinder (`TryGetPlane`,
  `TryGetCylinder` at the model's tolerance), its normal, its box
  (`face.DuplicateFace(False).GetBoundingBox(True)`, which is the face's
  own box; `face.GetBoundingBox` can be the whole surface's), its loops
  (outer, inner) and its neighbours (`face.AdjacentFaces()`).
- **The base surface of a feature.** A feature on an arch sits on a
  cylinder; its axis, center and radius say which points are "above the
  arch" (distance from the axis greater than the radius).
- **The solid.** `IsValid`, `IsSolid`, volume, box, and the largest edge
  tolerance (`max(e.Tolerance for e in brep.Edges)`). A part can come in
  with an edge tolerance above the model's: the housing tried here had
  0.0052 against 0.001, from a thread a plug-in cut. Note it, so a later
  check does not blame the change.
- **What holds what.** Before changing "the mounts of a board", find what
  holds the board: faces of the part, standoffs, slots, or another part.
  When nothing on the part holds it, there are no mounts to change, and the
  change is a move in the assembly (When parts must follow).

**Finding a feature.** Take the faces that lie wholly on the far side of the
base surface (every sample point of the face above the arch), then add
their neighbours whose boxes lie inside the footprint of those faces (the
feature's sides that reach down into a fillet). A face the feature shares
with the base, such as a back face that is one face with the tab's back, is
not part of the feature: it is a face to rebuild. Taking every face "with
any point above the arch" takes that shared face too, and the feature looks
as wide as the part; a script did exactly that and gave up.

## 3. Procedure families

Each family gives the ways in the order to try them, what each does by hand
and in a script, when it works, how it fails, and what to try next.

### Grow or shrink a wall

1. **Offset the faces.** Pick the outside faces (a ray from each face along
   its outward normal meets nothing of the part; the normal does not point
   along the depth or down). By hand: `OffsetSrf` with `Solid=Yes`, then
   `BooleanUnion`. In a script: `Brep.CreateOffsetBrep(sub, d, True, True,
   tol)` on `brep.DuplicateSubBrep(faces)`, flip the slab if its
   `SolidOrientation` is inward, then `CreateBooleanUnion`. **Tried** on the
   mount's front shell (arc, two round corners, two side walls, 0.015 in):
   valid, grew 0.015 at both sides and the top, volume within 0.2% of area x
   d, no tolerance raised, the inner faces untouched. The slab came out
   facing inward: without the flip, the union returned the slab alone.
2. **Union a slab** on a flat wall: a box as thick as the growth, reaching
   0.01 into the wall. **Tried**: valid, no tolerance raised; flat walls
   only.
3. **Move the faces** (`MoveFace` by hand; `brep.TransformComponent(
   [face.ComponentIndex()], Transform.Translation(n * d), tol, 0, False)`).
   **Tried**: valid, but the round corners beside the walls were stretched
   and the largest edge tolerance rose from 0.000012 to 0.000361. Exact only
   when every neighbour of the moved face is flat; beside a curved face it
   can leave an edge off its face while `IsValid` stays true, so check the
   edge tolerance.
4. **Scale about a plane** (`Scale1D`, `Transform.Scale(plane, sx, sy, sz)`).
   **Tried**: valid and exact at the outside, but every inner feature moved
   with it (no inner face kept its place). Use it only when the whole part
   may grow, never when holes, bosses or pockets must stay where they are.

### Take a feature off

The ladder, best first, from the trials on the mount's rounded tab (a tab on
an arch at the back edge, whose back face is one face with the back plate,
notching the arch face and splitting the back-edge fillet in two):

1. **Delete and untrim.** Delete the feature's faces and the faces it
   notched. Rebuild each notched curved face from its own surface, trimmed
   to the parameter box of its outer loop: `srf = face.UnderlyingSurface()`,
   `ClosestPoint` for the loop's points, `srf.Trim(u_interval,
   v_interval).ToBrep()`. Faces that lie on one surface (the two halves of
   the fillet) become one face over both boxes. `Brep.JoinBreps`, then cap
   the flat openings (`Curve.JoinCurves` of the naked edges,
   `Brep.CreatePlanarBreps`). **Tried**: exact on both mounts (the arch and
   the fillet back on their surfaces with no deviation, largest edge
   tolerance 0.000012, 0.01 s). Works when each notched face is a rectangle
   in its parameter space (an iso-trimmed face: a cylinder strip, a fillet);
   for an irregular outline, fill the opening instead (Fill a hole or a
   cutout, `RemoveHoles`).
2. **Over-cut and refill.** Cut a wedge holding the feature out of the
   whole shell (an annular sector about the arch axis, extruded along it),
   then refill it with the shell rotated about the axis by a clean angle and
   intersected with the wedge; `CreateBooleanUnion`, `MergeCoplanarFaces`.
   **Tried**: exact on the mount (the same volume as the first way to 2e-6).
   On the stand-in, whose inner arch is not concentric with the outer one,
   it took 0.0055 in3 too much until the wedge's inner radius sat between
   the inner and outer surfaces: exact only when every surface inside the
   wedge turns about the same axis. Keep the clean angle clear of other
   features, and keep the wedge out of non-concentric regions (a front
   lip).
3. **Split, delete, close from the edges** (the way a person did it by
   hand, section 4). `Split` the shell with a cutter around the feature,
   delete the feature's pieces, close the opening from its edges:
   `EdgeSrf` from two to four curves, `Join`. In a script:
   `brep.Split(cutter, tol)`, or delete the feature's faces directly, then
   `Brep.CreateEdgeSurface` of the four curves around the notch (the two
   side profiles, the front edge, an arc across the back). **Tried**: valid,
   within 0.00036 in of the arch and 0.0003 of the fillet on the mount
   (approximate, because an edge surface only follows its boundary), exact
   on the stand-in (two straight sides and two arcs make the cylinder).
   Good when the opening has two to four clean sides.
4. **Revolve the section back.** When the base is a surface of revolution,
   revolve the profile at one side of the opening to the other
   (`RevSurface.Create(curve, axis, 0, angle)`, by hand `Revolve`). **Tried**:
   exact on the stand-in (no fillet); on the mount it did not close, because
   the tab's sides are parallel planes, not planes through the axis, so the
   strip landed 0.003 short where the profile is at a smaller radius. Use it
   only when the opening's sides lie in planes through the axis.
5. **Boolean with a cutter that follows the feature.** **Tried**: the
   person's cutter (a loft of two closed side sections, capped) failed as a
   boolean on the mount, as it did by hand: its faces lay on the tab's side
   faces. On the stand-in it worked, but its straight bottom cut a 0.014 flat
   into the arch. A boolean needs a cutter whose faces cross the solid's
   faces, never lie on them; when it fails, `Split` with the same cutter
   (tried: 3 pieces) and close the opening (way 3).
6. **Patch.** `Brep.CreatePatch` of the loop, or `Patch` by hand. **Tried**:
   it joined only at 20 times the model's tolerance and sat 0.046 in off the
   arch. Not for exact parts.
7. **Fillet again** (close with a sharp corner, then `FilletEdge`,
   `Brep.CreateFilletEdges`). **Not tried**: the first way rebuilt the
   existing fillet exactly.
8. **Rebuild from the part's list.** When the part was built from a List
   Modeling list and not edited after, drop the feature's part from the list
   and build it again. **Not tried** in these trials; a resolve run works
   this way (section 6). By hand, check that the model still holds its list
   and that nobody edited the part.
9. **Not for exact parts:** SubD, `ShrinkWrap`, mesh edits.

### Fill a hole or a cutout

1. **Delete the hole's faces, then close its loops.** Faces of the hole:
   those whose box lies within the hole's radius of its axis. Then:
   - on any face, flat or curved: `opened.RemoveHoles(loops, tol)`, with
     only the inner loops whose edges are naked (`BrepLoopType.Inner`, a
     trim whose `Edge.Valence` is `EdgeAdjacency.Naked`). **Tried** on a
     hole drilled radially through the mount's arch: the solid came back
     exactly (volume difference 0, the arch radius as before). With every
     inner loop, it also filled the part's other holes: pass only the
     hole's own loops. **Tried** on the housing's blind threaded hole: clean.
   - on a flat face: rebuild it with `Brep.CreatePlanarBreps` of its other
     loops. **Tried**: clean.
   - a flat cap of the naked loop (`CreatePlanarBreps`). **Tried**: failed at
     the model's tolerance on the threaded hole, whose rim is not flat
     within 0.001; clean at ten times it. A curved opening needs
     `RemoveHoles`.
   By hand: `DeleteHole`, or `ExtractSrf`, `Delete`, `Untrim` and `Join`.
2. **A plug** (a cylinder a little wider than the hole, `CreateBooleanUnion`).
   **Tried** on the housing's blind threaded hole (a thread a plug-in had
   cut): a plug that ends flush on the face's plane is clean; one that
   stops inside the hole's mouth leaves a recess and raised the edge
   tolerance to 0.0072; one that runs through leaves a bump. On a curved
   wall a plug sticks out on both sides. A plug whose round face lies just
   outside the hole's (0.003 wider) can fail near threads and other faces
   close to it; a resolve script that filled a threaded hole this way gave
   up. Prefer way 1.
3. **Then cut the new hole** (Screw holes and threads).

### Add a feature

1. **Union a block that overlaps** the walls it sits on (by 0.05 or more),
   `CreateBooleanUnion`, then `MergeCoplanarFaces`. **Tried**: a corner
   block overlapping a side wall and sharing the bottom plane gave one valid
   solid with no tolerance raised; a resolve run added corner blocks to a
   housing this way.
2. **Holes in the new feature**: cut cylinders that run past both faces.
   **Tried**: removed exactly pi r^2 h.
3. **Check the material around each hole** (the wall left, section 5) and
   the fillet at the joint (`CreateFilletEdges`, under the wall). The
   fillet is **not tried**.
4. A boss or standoff: a cylinder from the face it stands on, overlapping
   it; its hole from `fasteners.md`. **Not tried** here; the same union.

### Move holes or mounts

**Not tried** in these trials. Fill the old ones (Fill a hole or a cutout),
then cut the new ones, or move a feature's faces with `TransformComponent`
when every neighbour is flat. Move a standoff by deleting its faces (Take a
feature off) and adding it again (Add a feature). Moving holes means the
part that meets them moves its holes too.

### Swap a component

**Not tried** in these trials; a resolve run did it with hand steps left:
fill the old cutout (Fill a hole or a cutout), measure the new component
(its body and any lever or connector that must reach out), cut the room it
needs with the clearance of the fit, swap the block in the assembly, and
leave what a script cannot do (a part that needs fixing in place, wiring)
as a step for a person.

### Screw holes and threads

1. **Choose the joint by the screw and the process** (the `3d-printing`
   skill, `references/fasteners-and-threads.md` section 1): on FDM a modeled
   thread only from M5 or #10 up; under that a pilot hole for a
   thread-forming screw (about 0.8 x d; `scripts/fit-calc.mjs` for the sizes
   it holds), or an insert hole or a nut pocket when asked. The part the
   screw passes through gets a clearance hole. Say which joint was chosen.
2. **A screw a person placed** gives the place, the axis and the size. Its
   axis: the long side of its box, or the axis of its shank cylinder; its
   tip: the end inside the part that holds the thread; its size: a section
   across the shank near the tip, or better the screw's name when it has
   one (a layer or object named "2-56 ..."). **Tried**: on the housing's
   2-56 screw the box gave the axis, and a section across the modeled thread
   measured 0.075, between the thread's minor and major sizes, so the name
   (d = 0.086) gave the size; a 0.0688 in pilot (0.8 x 0.086) cut in one
   boolean from past the tip to past the face removed exactly pi r^2 L.
   Leave the screw where it is unless asked to take it out.
3. **A smaller hole where a larger one is**: fill the old one first (Fill a
   hole or a cutout), then cut. **Tried**: every fill above, then the pilot.
4. **A modeled thread**: the `3d-printing` skill's `scripts/rhino-thread.py`
   (`iso_thread`); a list's `thread` line follows its profile and steps.
   **Tried**: an M8 thread cut into a block in 0.7 s, valid and closed.
5. A thread plug-in's commands are not used in a script: they may open a
   window nobody answers.

### When parts must follow

1. **Check clearance between parts** after any change:
   `CreateBooleanIntersection` of a changed part with each neighbour (moved
   into assembly coordinates by its block's transform) should give nothing,
   or only what was there before.
2. **Move a part in the assembly, or change the part.** A board too close to
   a display can move (change its block's transform), when the part around
   it has room or can grow (Grow or shrink a wall). Moving a part moves
   whatever is mounted on it with it. **Not tried** in these trials; the
   resolve suite's stand-in answer for such an entry moves a board and the
   two modules on it in an assembly list.
3. When an entry names another entry's change ("as entry 1 did"), repeat
   that change's way on this part, with this part's measurements.

## 4. A person's way as a source of ideas

A person may write down how they changed a part by hand: a command history
(`DupEdge`, `Loft`, `Cap`, `BooleanDifference` failed, `Split`, `Delete`,
`EdgeSrf`, `Join`) with pictures taken along the way. Read it for its idea,
not its clicks:

- **The principle.** One person's history for taking a tab off said: when a
  boolean fails, cut with `Split`, take the feature's faces out, and close
  the opening from the edges around it with a surface that continues its
  neighbours. That is way 3 of Take a feature off.
- **The ladder still decides.** The same trials showed two exact ways (delete
  and untrim; over-cut and refill) and an edge surface that is within
  0.0004 in of the arch. Use the person's way when the geometry is like
  theirs and nothing exact fits; choose another way when it fits better. A
  person's way is one idea among the procedures, never the first choice by
  default, and never a reason to stop trying the others.
- **Pictures.** A line such as `-- ECHO img/split.png --` in a command
  history marks where a picture was taken. The picture shows what the
  commands left: which pieces were deleted, which curves made the surface.
- **What it does not show.** A history has no numbers for the clicks; take
  sizes from the model (section 2), never from a picture.

## 5. Checks after a change

1. `IsValid` and `IsSolid`; flip a solid whose `SolidOrientation` is inward.
2. No naked edges (`EdgeAdjacency.Naked`).
3. The largest edge tolerance under the model's tolerance, or no higher
   than before the change when the part came in above it.
4. The volume changed by what was meant (area x d for a wall, the feature's
   volume for a take-off, pi r^2 L for a hole), within a few percent.
5. The box: grown where meant, the same elsewhere.
6. The faces that should not move still in place (compare their boxes).
7. `MergeCoplanarFaces(tol)`: keep the merged copy only when it is still
   valid and closed. **Tried**: it merged flat seams and left curved seams
   alone; it returns False when there is nothing to merge.
8. The other parts: no new overlap (When parts must follow).

## 6. A resolve run writes lists

A resolve run (`listModeling --resolve`) changes no solid, runs no script
and does not send this file to the AI. For each entry of an assembly report
it asks for List Modeling lists that build each changed part again, whole,
guided by `tools/listModeling/prompts/resolve.md` (the answer, the starting
list, common changes, fits), the syntax reference `docs/syntax.md` and
`tools/listModeling/prompts/fit.md`. Rhino builds each list out of sight,
compares it with the part and places it among the other parts; only the
lists that pass are written, and a person builds the part from its list.

In a list, the families of section 3 are edits of the list: a wall grows
by its `width`, `height` or `radius`; a feature comes off, or a hole is
filled, when its header goes; a block or a boss is a new `union` part; a
hole moves with its `position`; a component is swapped in the assembly
list; a screw joint follows the fit text, and a bought screw is drawn with
the `thread` line. A shape no list can write (a shell drawn by hand) comes
in as a frozen copy, an `Import` with `- actions: select`, which the other
parts of its element cut and join.

This file stays for work on the solid itself in Rhino: an edit by hand, a
script (with the `rhino3d-scripts` skill), or a change that a list cannot
make. `references/list-modeling-repo.md` section 10 has the run's files,
checks and rules.
