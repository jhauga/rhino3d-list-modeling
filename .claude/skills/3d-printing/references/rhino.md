# Rhino for 3D Printing

How to model, export and check printed parts in Rhino 8: scripts, units,
headless documents, STL and 3MF export, the checks, a tested plate script,
and the modeled thread of `scripts/rhino-thread.py`. Everything here was run
on Rhino 8.38 with Python 3.9. For scripting in depth use the
`rhino3d-scripts` skill; for modeling, fits and fastener sizes use
`rhino3d-modeling`.

## Contents

1. Run a script
2. Units and a document of its own
3. Solids that print
4. Export STL and 3MF
5. Check the solid and the mesh
6. A plate with a clearance hole
7. A modeled thread
8. The assets in Rhino and in a list
9. Sources

## 1. Run a script

- A file whose first line is `#! python3` runs under Python 3 (CPython 3.9 in
  Rhino 8). Without that line, `_-RunPythonScript` runs it under IronPython
  2.7. Rhino 9 moves to CPython 3.13.
- `_-RunPythonScript "<path>"` runs a file from the command line or a macro;
  `_-ScriptEditor _R "<path>"` does the same through the ScriptEditor.
- A Rhino started as `Rhino.exe /nosplash /runscript="-_RunPythonScript
  <path>"` runs the script with nobody at it. This repository's test runner,
  `tests/run-tests.ps1`, starts Rhino that way and stops it by its process
  id when it does not close.
- In a Rhino that runs unattended, an error that leaves the script can end
  in a window that waits for a person. Keep the work inside `try`, write
  what went wrong to a file, and end with `Rhino.RhinoApp.Exit()` after
  setting `doc.Modified = False`.

## 2. Units and a document of its own

- Build parts for export in a separate document with no window:
  `doc = Rhino.RhinoDoc.CreateHeadless(None)`, then
  `doc.ModelUnitSystem = Rhino.UnitSystem.Millimeters` and
  `doc.ModelAbsoluteTolerance = 0.01`. The open model, its objects and its
  units stay as they are. `doc.Write3dmFile(path,
  Rhino.FileIO.FileWriteOptions())` saves it; `doc.Dispose()` ends it.
- Changing the units of a model that holds work, for example with
  `AdjustModelUnitSystem(..., False)`, changes the meaning of every number
  already in it. Convert a copy, or build in a document of its own.
- STL has no unit. Rhino's STL reader takes the numbers as millimeters and
  converts them to the model's units; `FileStlReadOptions.STLModelUnits`
  does not change that. Every asset of this skill is in millimeters.

## 3. Solids that print

`rhino3d-modeling` sections 1 and 2 give the modeling order. What printing
adds:

- Model each part as one closed NURBS solid (a closed polysurface or a
  capped extrusion), in millimeters, lowest face on z = 0.
- A cutter runs past the faces it cuts (0.5 mm is plenty); a face of a
  cutter never lies on a face of the solid.
- After every boolean, take the result only when it is one solid that is
  valid and closed (`len(result) == 1`, `brep.IsValid`, `brep.IsSolid`).
  A boolean can fail at one exact size, when two edges meet exactly: move a
  value by a small amount and try again.
- The largest edge tolerance (`max(e.Tolerance for e in brep.Edges)`) stays
  under the document's tolerance. A solid can be valid and closed and still
  have an edge that sits off its face; this number shows it.
- Threads, bosses, ribs and inserts: sizes from `fasteners-and-threads.md`,
  `plastic-part-design.md` and `rhino3d-modeling`'s `fit-calc.mjs`.

## 4. Export STL and 3MF

- `Rhino.FileIO.FileStl.Write(path, doc, options)` writes every object of
  the document it is given; selecting objects first does not limit it. Hand
  it a headless document that holds only the part.
- `FileStlWriteOptions`: `BinaryFile = True`, and `MeshingParameters`.
  `MeshingParameters.QualityRenderMesh` is finer than the default render
  mesh. For small round features set the maximum distance, edge to surface,
  to about 0.01 mm.
- `Rhino.FileIO.File3mf.Write` writes 3MF, which keeps units and can hold
  several placed parts; its options include `MoveOutputToPositiveXYZOctant`.
- By hand: select the part by its layer, `_Export`, choose STL (binary),
  and set the mesh with Detailed Controls. The document's tolerance does not
  control the export mesh.
- The mesh is slightly smaller than the solid: the M8 bolt of section 7 has
  a volume of 1346.00 mm3 as a solid and 1345.43 mm3 as a
  `QualityRenderMesh` STL (13,300 facets). Measure fits on the mesh when
  they are tight.

## 5. Check the solid and the mesh

The solid, in a script: `brep.IsValid`, `brep.IsSolid`,
`brep.SolidOrientation` (flip an inward solid), the largest edge tolerance
(section 3), and `brep.GetVolume()` against what was meant. In the app:
`What`, `ShowEdges` (naked and non-manifold edges), `Check`, `SelBadObjects`.

The mesh:

- `mesh.IsClosed` and `mesh.GetNakedEdges()` (None or empty when closed).
- Count faces per edge: every `mesh.TopologyEdges.GetConnectedFaces(i)` has
  two faces on a closed, manifold mesh. From Python 3, `mesh.IsManifold(True)`
  gave results that disagree with that count (False on meshes whose every
  edge has two faces), so count instead.
- Then run the skill's checker on the STL file:
  `py -3 .claude/skills/3d-printing/scripts/check-stl.py --size 40x20x5
  part.stl` (closed, manifold, outward, shells, size).

## 6. A plate with a clearance hole

Tested on Rhino 8.38 with other work open: a closed 40.00 x 20.00 x 5.00 mm
STL of 164 facets, which `check-stl.py` passes; the open model kept its
units and its objects.

```python
#! python3
# Plate with an M3 clearance hole, written as binary STL in millimeters.
# Rhino 8: _-RunPythonScript "plate_with_hole_rhino.py"
import os

import Rhino
import Rhino.Geometry as rg

OUT = os.path.join(os.environ.get("_RHINO_OUT", "."), "plate.stl")
# FileStl.Write exports every object in the document it gets, selected or not, so build the
# part in a separate document in millimeters; the open model and its units stay untouched.
doc = Rhino.RhinoDoc.CreateHeadless(None)
doc.ModelUnitSystem = Rhino.UnitSystem.Millimeters
tol = doc.ModelAbsoluteTolerance

# 40 x 20 x 5 mm plate with its bottom face on z = 0
plate = rg.Box(rg.Plane.WorldXY, rg.Interval(-20, 20), rg.Interval(-10, 10),
               rg.Interval(0, 5)).ToBrep()
# 3.4 mm through hole (ISO 273 medium series for M3); the cutter is longer than the plate
axis = rg.Plane(rg.Point3d(10, 0, -1), rg.Vector3d.ZAxis)
cutter = rg.Cylinder(rg.Circle(axis, 1.7), 7).ToBrep(True, True)
parts = rg.Brep.CreateBooleanDifference(plate, cutter, tol)
if not parts or len(parts) != 1 or not parts[0].IsSolid:
    raise RuntimeError("the boolean did not give one closed solid")

doc.Objects.AddBrep(parts[0])
options = Rhino.FileIO.FileStlWriteOptions()
options.BinaryFile = True
options.MeshingParameters = rg.MeshingParameters.QualityRenderMesh  # finer than the default
written = Rhino.FileIO.FileStl.Write(OUT, doc, options)
doc.Dispose()
if not written:
    raise RuntimeError("STL export failed")
print("wrote", OUT)
```

`_RHINO_OUT` is an optional environment variable for the output folder.

## 7. A modeled thread

`scripts/rhino-thread.py` builds an M8 x 1.25 bolt with a hex head and a
20 x 20 x 10 mm block with a matching threaded hole, countersunk at both
ends, in a new millimeter document with no window. It checks every solid,
prints what it measured, and writes the bolt, the block and the thread
cutter (on a hidden layer) to one `.3dm`: `rhino-thread-test.3dm` in the
Documents folder, or the path in `OUT_FILE` at the top, or in the
environment variable `_RHINO_THREAD_OUT`. It asks for nothing: change the
values at the top of the file. Run it with `_-RunPythonScript
"<path>\rhino-thread.py"`.

Measured on Rhino 8.38 (0.7 s for all of it, with no window):

| Solid | Valid and closed | Size (mm) | Volume (mm3) | Largest edge tolerance |
| --- | --- | --- | --- | --- |
| Bolt | yes | 13.00 x 15.01 x 20.30 | 1346.00 | 0.0003 |
| Threaded block | yes | 20.00 x 20.00 x 10.00 | 3515.97 | 0.0006 |
| Thread cutter | yes | 8.30 x 8.30 x 12.00 | 538.09 | 0.0001 |

Sections through the bolt in four half planes, a quarter turn apart: crest
radius 3.850 and root radius 3.173 (M8 less 0.15 on the radius, and the
ISO depth 0.677), crests 1.25 apart, each section 0.31 higher than the one
before it going counterclockwise (a quarter pitch): a right-hand thread. The
cutter measured crest 4.150 and root 3.473. The volumes agree with
a hand calculation of the core and the swept profile to within 0.1%.

How the thread function, `iso_thread`, works, and what to keep when changing
it:

- **Profile.** ISO 68-1: 60-degree flanks, depth 5/8 H = 0.541 P, crest
  flat P/8, root flat P/4. The ridge's flanks run on 0.1 P below the root,
  into the core, so the union has volume to join; at that depth adjacent
  turns are still 0.13 P apart and never touch.
- **Sweep.** The closed profile lies in a plane through the axis and is
  swept along a helix on the root radius with `SweepOneRail` and
  `SetRoadlikeUpDirection(Vector3d.ZAxis)`. That frame turns with the helix,
  so every section stays in a plane through the axis. `CapPlanarHoles` closes
  the ends.
- **Hand.** `NurbsCurve.CreateSpiral` is checked a little way along: when the
  helix turns clockwise seen from +Z, it is mirrored, so the thread is always
  right-handed.
- **Whole turns, then cut to length.** The helix runs whole turns from two
  pitches before the start to past the end; the ridge joins a core cylinder
  on the root radius (`CreateBooleanUnion`), and a plain cylinder of the
  exact length keeps the part between the ends
  (`CreateBooleanIntersection`). The ragged ends of the sweep are cut away,
  so the thread's ends are flat at any length.
- **Clearance.** `clearance` is the diametral clearance this part takes. A
  printed pair takes 0.6 mm: 0.3 on the bolt (its crest diameter 0.3 under
  nominal) and 0.3 on the hole. A printed hole for a metal bolt takes the
  whole 0.6.
- **A threaded hole.** Make the cutter with `inside=True`, from 1 mm under
  the part to 1 mm over it, subtract it, then countersink both ends with
  cones that also run past the faces.
- **Placement.** It builds along +Z from the origin and moves the solid onto
  the axis from `start` to `end` (`Transform.PlaneToPlane`). Numbers are in
  the units of the document; the function does not convert.

A List Modeling list draws the same thread with its `thread` line
(`- thread: M8` on a circle part, a shank or, when it subtracts, a hole's
cutter; see the repository's `docs/syntax.md`). The plugin follows this
function with one change: its helix is points on the exact helix,
interpolated. `NurbsCurve.CreateSpiral` fits its curve to the active
document's tolerance, not to the tolerance the script works at: in an inch
model at 0.01, an M3 thread swept along it came out 2% light. Run this script
in a document whose tolerance suits the thread, as it does by making its own
millimeter document at 0.01 mm.

Modeled threads print on FDM only from about M5 or #10 up, and best from M8
with the coarse pitch. Under that, use the joint that
`fasteners-and-threads.md` section 1 gives.

## 8. The assets in Rhino and in a list

The 15 STL files in `assets/` are millimeter meshes, each lying in its print
orientation on z = 0 (the table, with each one's box as Rhino reads it, is
in `plastic-part-design.md`). Rhino 8.38 reads every one as one closed mesh
(the hinge as two, its leaves and its pin), with two faces on every edge.

- **In Rhino:** `_Import` the STL. In a millimeter model the numbers stay;
  in an inch model Rhino converts them from millimeters.
- **In a List Modeling list:** a header with `- Import: <path>/<file>.stl`
  places the mesh as a block. A mesh file has no unit: its numbers are read
  in the list's `units`, so add `- units: mm` to the list's `# Document`
  block, or the list reads them in the model's units. A relative path starts
  at the folder of the list file.
- **A mesh is a reference or a placed part.** Never subtract a mesh from a
  solid or join it into one. To give a part the same feature, model it as a
  NURBS solid from the sizes in the asset table and the rules beside them.

## 9. Sources

Read on 2026-12-17 and 2026-12-18.

- Rhino scripts and macros: <https://developer.rhino3d.com/en/guides/scripting/advanced-scripteditor-macros/>
- Rhino 9: <https://www.rhino3d.com/9/new/>
- RhinoCommon (`SweepOneRail`, `NurbsCurve.CreateSpiral`, `Brep` booleans,
  `FileStl`, `File3mf`): <https://developer.rhino3d.com/api/rhinocommon/>
- The ISO thread profile: <https://en.wikipedia.org/wiki/ISO_metric_screw_thread>
- The measurements above: runs of `scripts/rhino-thread.py`, the plate
  script and the assets in Rhino 8.38.
