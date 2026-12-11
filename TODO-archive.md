# TODO archive

Completed items rolled out of `TODO.md`, oldest first. Nothing reads
this file to decide what to work on: it is here so a finished item can
still be found by name.

## Archived 12-11-26

- [x] Verify the `Import` route with the example list on an inch file
  - From: Current
- [x] Verify `GenerateFromSelection` and that a generated list rebuilds the same geometry
  - From: Current
- [x] Verify the panel: Submit List, Export, Import, Close Panel, and the editor binding
  - From: Current
- [x] Verify layers, colors, groups, orientations, units and shapes against hand worked numbers
  - From: Current
- [x] Rebuild the board of `tests/progress.3dm` from a list at the model's own sizes and heights
  - From: Current
- [x] Add the next components of `tests/progress.3dm` to `tests/progress.md` as the model gains them, and run `-Suite progress`
  - From: Current
- [x] Nested layer paths (`Parent::Child`) are treated as a flat layer name
  - From: Found Issues
- [x] `filletEdge` cannot reach edges made by a cut, so one shell in `tests/progress.3dm` has two small fillets its list cannot make
  - From: Found Issues
- [x] A list colors only the layer it builds on; parent layers it creates keep Rhino's default color
  - From: Found Issues
- [x] Per-element defaults: properties written directly under a `# Element:` header apply to every part
  - From: Improvements
- [x] `select` by header and by object name
  - From: Improvements
- [x] `filletEdge` on solids read with `select`
  - From: Improvements
- [x] `filletEdge` as a step on selected solids, with a way to name edges made by a cut (done as edge blocks on a `select` part, with `at` to pick a loop by its coordinate)
  - From: Improvements
- [x] A way to name a layer and its color without building on it
  - From: Improvements
- [x] Fillet edges with a loop and edge selection vocabulary (`filletEdge`)
  - From: New Ideas
- [x] `chamferEdge` blocks on the `filletEdge` pattern, with a distance in place of the radius
  - From: New Ideas
- [x] Add a `tests/ListModeling.Syntax.Tests` project (parser, writer round trip, units, colors)
  - From: Testing `->` Done
- [x] Add a markdownlint configuration (allow duplicate sibling headings for the list format)
  - From: Testing `->` Done
- [x] Parser tests for every header form, bullet style, comment style and annotation
  - From: Testing `->` Done
- [x] Unit conversion tests against an inch document
  - From: Testing `->` Done
- [x] Runner tests for each orientation and shape, with hand worked bounding boxes
  - From: Testing `->` Done
- [x] Generate-from-selection round trip: build, generate, rebuild, compare bounding boxes
  - From: Testing `->` Done
- [x] Golden baselines for the written form, the diagnostics and the geometry of every fixture
  - From: Testing `->` Done
- [x] UI suite driving the panel by control id, click and keystroke
  - From: Testing `->` Done
