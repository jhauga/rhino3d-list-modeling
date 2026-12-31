# Tests

Six everyday suites, ordered by how much they need to run and by how early they
should fail, and three that run on request.

| Suite | Runs in | Needs Rhino | What it proves |
| --- | --- | --- | --- |
| `unit` | `dotnet test` | no | Parsing, writing, units and colors behave, case by case |
| `tool` | `node --test` | no | The `listModeling` command line tool reads its arguments, settings and files, builds its prompt and handles every kind of answer, makes a config folder, and takes a list to Rhino and back, with a stand-in for the AI tool and one for Rhino |
| `smoke` | Rhino | yes | The plugin loads, registers and does its headline actions |
| `regression` | Rhino | yes | Fixture geometry matches hand worked numbers and golden files |
| `ui` | Rhino | yes | The panel behaves when driven by control id, click and keystroke |
| `run` | `listModeling --run`, in a Rhino it starts | yes | The command line tool builds a list in Rhino and saves the model under its name |
| `progress` | Rhino, on request | yes | `tests/progress.md` builds the module that `tests/progress.3dm` holds, graded object by object to an accuracy |
| `image` | a real AI tool, then Rhino, on request | yes | Lists that List From Image makes from the test images parse, and the ones marked for it build what the image shows |
| `resolve` | `listModeling --resolve`, in a Rhino it starts, on request | yes | The command line tool carries a report of seven changes out on an assembly of stand-in parts: lists are checked in Rhino and written, and the record and the report say so; three size kits size their printed parts for printing, and two run the script that rebuilds the parts |

## Running them

```powershell
powershell -File tests\run-tests.ps1                    # the six everyday suites
powershell -File tests\run-tests.ps1 -Suite unit        # fast, no Rhino
powershell -File tests\run-tests.ps1 -Suite tool        # the command line tool: no Rhino, no AI
powershell -File tests\run-tests.ps1 -Suite rhino       # smoke, regression, ui and run
powershell -File tests\run-tests.ps1 -Suite run         # listModeling --run, in a Rhino it starts and closes
powershell -File tests\run-tests.ps1 -Suite ui -SkipBuild
powershell -File tests\run-tests.ps1 -Suite progress    # only when named
powershell -File tests\run-tests.ps1 -Suite image       # only when named; calls a real AI tool
powershell -File tests\run-tests.ps1 -Suite resolve     # only when named; starts Rhino about forty times, calls no AI
powershell -File tests\run-tests.ps1 -Suite resolve -SkipGenerate   # the stand-ins of the last run again, in one Rhino
```

The unit suite also runs on its own through the normal .NET tooling, and the
tool suite through Node.js, from the tool's folder:

```bash
dotnet test tests/ListModeling.Syntax.Tests/ListModeling.Syntax.Tests.csproj
cd tools/listModeling && node --test
```

The tool suite and the run suite need Node.js 20 or later. On a machine
without it, `-Suite unit,smoke,regression,ui` runs everything else.

The runner builds the plugin in Release, launches Rhino with an inch template
and `RHINO_PACKAGE_DIRS` pointed at the build output, and waits for
`tests/artifacts/rhino-report.json`. Rhino's exit code says nothing about the
results, so the report is what decides pass or fail. Everything written during a
run lands in `tests/artifacts/`, which is not committed.

Pass `-Template` if the default inch template is missing. The unit conversion
checks assume an inch document and say so when the assumption breaks.

## Layout

```text
tests/
  run-tests.ps1                 one entry point for every suite
  ListModeling.Syntax.Tests/    xUnit project, compiles the syntax layer directly
  fixtures/                     lists the in-Rhino suites build
    imports/                    the files the fixture imports.md brings in
  golden/                       checked-in baselines
  rhino/                        the in-Rhino suites and their harness
  listModeling/                 what the image suite reads and writes
    images/                     the test images
    configFiles/                one folder with a prompt.md for each config folder case, three of them of an assembly
    outputFiles/                lists the suite writes to a file (ignored)
  resolve/                      what the resolve suite reads and writes
    electronics/                the example: lists/ of nine stand-in parts and a cover, assembly.md, assembly-report.md, answers/ and retry-answers/ of the stand-in AI, notes/ a person writes for the retry
    check.mjs                   reads what a resolve run left, one PASS or FAIL line for each check; --retry for the second run, --hash for the models before it
    add-notes.mjs               writes the notes of electronics/notes/ into the record of the first run, as a person would
    add-solid.py                runs in Rhino once: gives the built housing a solid its list does not build, and that list, as a person would
    sizing/                     three size kits for do: 3d-printing (nested, side-by-side, named): lists/, assembly.md, assembly-report.md, answers/ and kit.json, what the checks expect
    run-sizing.mjs              runs one size kit: builds it, a dry run, the resolve run, its written script, and opens the assembly again in Rhino
    check-sizing.mjs            reads what a size kit's run left, one PASS or FAIL line for each check; --hash for the models before it
    open-assembly.py            runs in Rhino: opens an assembly with _-Open and reports its block definitions and where each block is
    built/                      the models the suite builds, and the lists the runs write (ignored)
    ported/                     a place for a copy of a real assembly, to try the command by hand (ignored)
  artifacts/                    reports, screenshots, generated lists (ignored)
tools/listModeling/test/        the tool suite, beside the tool it tests
```

### Fixtures

Every fixture and every example list is parsed and written back by the unit
suite, and built by the regression suite. The unit suite also parses every list
example in `README.md` and `docs/` (`DocExampleTests`), so a documented example
cannot drift from the syntax.

| Fixture | What it exercises |
| --- | --- |
| `orientations.md` | The axis mapping of every orientation |
| `units.md` | Unit suffixes converted into the model's units |
| `shapes.md` | Rectangles, circles, ellipses, polygons and a profile curve |
| `booleans.md` | Grouped cutters and a union |
| `malformed.md` | Errors that skip a part next to warnings that do not |
| `fillets.md` | Fillet loops, per-edge radius lists and face groups |
| `pipes.md` | Pipes along curve parts, with constant and changing radii |
| `sequenced-actions.md` | A pipe used as a cutter on a filleted part |
| `nested-layers.md` | The three ways to write a nested layer |
| `arithmetic.md` | Arithmetic and units inside values |
| `references.md` | Repeated headers and group references, with the values a rebuilt part takes from its new place |
| `axis-positions.md` | `x-position`, `y-position` and `z-position` on every orientation, the nearest line winning, a negative depth, squares |
| `through-cuts.md` | `depth: through` cutters across two stacked solids and along a side axis |
| `global-properties.md` | Values set on headers several levels up, a selected solid edited in place, and pads cut, then rebuilt as solids |
| `steps.md` | Steps under one header: a curve offset into a ring, the ring cutting a blank round, a copy pasted, one copy recessed into a knob, the other moved to its own layer, and a scrap curve deleted |
| `selections.md` | Every way to select and deselect: by header, by container, by group index, by layer, a select part by its own name, each ending on a layer named after the way it was reached |
| `document.md` | A document block: plain numbers in millimeters, a tolerance finer than the template's, and a layer tree made first, with an existing layer recolored |
| `outlines.md` | Outlines from points with lines, an arc and a Bezier curve on every orientation, as a curve and as a through cutter, rounded corners, and fillets edge by edge on an outline |
| `revolves.md` | Solids of revolution around each axis: a washer, a cone, a spool, a ball, and a countersink cut with a revolved part |
| `helixes.md` | Helixes of both windings, one rising by `depth`, one on the front orientation, and a pipe along a helix whose path a sequence deletes |
| `edges.md` | Chamfers, several edge blocks in order, `0` skipping an edge, a block that fails between two that apply, and a groove's rims filleted through a select part with `at` |
| `inlays.md` | A strip inlaid flush, inlays that reach nothing or have no kept solid, and the one cutter at a time fallback naming the cutter that fails alone |
| `patterns.md` | `positions`: a row of posts owned in order and grouped, revolved cones, five holes from one cutter, and a pipe following the first of two ring curves |
| `imports.md` | `Import`: a mesh in two formats, a STEP file and another list, each placed as a block; `orientation`, `rotation` and `positions` on an import; a size and a role that an import does not use; and a sequence that selects one instance by its header |

The Rhino models in `.support/3d-examples/` were drawn by hand to show what the
fillet, pipe and groove fixtures should look like. They are references to open
beside a result and compare by eye, not baselines: their sizes differ slightly
from the fixture numbers, and no test reads them.

The import cases of the regression suite need Rhino models to link, and a
model saved by Rhino holds details of the machine it was saved on. So no such
model is checked in: each case writes the models it needs to
`tests/artifacts/imports/` when it runs, with `Rhino.FileIO.File3dm` and
`Write(path, 8)`, which gives a file Rhino 8 links and that holds nothing but
its units, layers and objects. The mesh files come from
`tests/listModeling/images/`, and the STEP file and the list from
`tests/fixtures/imports/`. `box.step` is a box from 10, 5, 0 to 40, 25, 10
millimeters.

The material cases of the regression suite have no fixture: each runs a list
of its own on a document of its own, and reads the materials, the layers and
the objects back. They cover a material made from values and run again, one
that is in the model already, material files, `set-material` on parts and as
a step, `LayerMaterial`, and a model saved and opened again. A material file
saved by Rhino is not checked in either: the case that loads one saves it to
`tests/artifacts/materials/` first, and writes there the broken files Rhino
must never be handed. The unit suite's `MaterialTests.cs` covers the same
lines without Rhino.

No import case may open a window, because nobody is there to close it and the
suite would wait for good. A model of a newer Rhino, a file that is no model
and a mesh that cannot be read are each tested as an error line of the report.

The unit suite covers the same feature without Rhino: the `Import` and
`rotation` lines in the parser and the writer, the search for the files of a
list on a disk the test makes up (`IImportDisk`), and the reader of mesh
files on texts and bytes the test writes.

`tests/progress.3dm` is the module model the plugin is being built toward, so it
stays here until the plugin is published. It is read only: no suite opens it as
a document, changes it or saves over it, and no everyday suite reads it at all.
The fixtures bring their own geometry instead; `global-properties.md`, for
example, draws a 2 by 1 by .1 box centered on the origin on the board layer
before its run, the way a board already in a model would be.

`tests/progress.md` is the list meant to build that model from an empty inch
document. The `progress` suite, run with `-Suite progress`, grades the build
against the model and reports an accuracy:

- it reads the model from disk with `File3dm.Read` and takes every brep and
  extrusion on a visible layer, parents included, so hidden backup and support
  layers drop out without being named; curves are construction, so they are
  counted and reported but not graded;
- it runs the list on the test document as Rhino's inch template made it: the
  list's own `# Document` block gives its units, the tolerance the run works at
  and its layers, and the case checks that the document's tolerance is left as
  it was;
- it describes every object on both sides the same way: layer path, solidity,
  face count and faces by class (plane, cylinder, cone, sphere, torus, other),
  bounding box, volume and volume centroid for solids, area and area centroid
  for every brep, and groups;
- it pairs each model object with a built object on the same layer path, first
  by bounding box (within 0.002), then, for what is left, by box overlap (at
  least half of the larger box), and gives each model object one grade:

  | Grade | Meaning |
  | --- | --- |
  | Exact | same solidity; box within 0.002; volume (solids) or area (open breps) within 1 percent; centroid within 0.002; same face count |
  | Match | everything in Exact except the face count |
  | Near | a partner by overlap, or by box, that fails a Match test; it must be listed in `KNOWN_DIFFERENCES` with its reason |
  | Missing | no partner |

  A built object without a model partner, a curve left behind included, is
  Extra;
- volumes are measured a second way when the breps disagree: Rhino integrates a
  brep's volume over its trimmed faces, and hand booleans can leave trim curves
  that only approximate their edges, so two solids with the same surfaces can
  measure a few percent apart, or one may not measure at all; when the brep
  volume or volume centroid of a pair is missing or out of tolerance, both sides
  are meshed with the same fine settings and the mesh volumes and centroids
  decide both tests, which the row notes;
- the accuracy is (Exact + Match) divided by the model objects, printed with one
  decimal;
- it passes when the accuracy is at least 95.0 percent, nothing is Missing or
  Extra, every Near object is listed, every `KNOWN_DIFFERENCES` entry covers as
  many Near objects as it says (one that covers none is stale), the layer tree
  under the model's root layer is the same both ways with the same colors, the
  named Rhino groups exist with the same sizes, and the list ran without errors
  or warnings;
- groups Rhino named itself (`Group` and digits) are compared as sets of
  partners and reported as a grouping agreement, which does not fail the suite;
  groups only the build has are reported too; object names are not compared.

It writes three artifacts to `tests/artifacts/`:

| File | Contents |
| --- | --- |
| `progress-compare.txt` | one row per model object with its grade and the numbers of both sides, then the Extra objects, the curves left out, the layer and group reports, the known differences, the run summary and the problems; the last line is the accuracy, as in `accuracy: 96.0% (96 of 100: 80 exact, 16 match, 4 near, 0 missing, 0 extra)` |
| `progress-model.txt` | the model's inventory, one block per graded object (`m1`, `m2`, ...), and the count of curves left out |
| `progress-built.txt` | the same inventory for the build (`b1`, `b2`, ...) |

The model is edited by hand between releases, which is why neither `all` nor
`rhino` includes this suite: a model that moved ahead of its list should not
fail the everyday run. When the model gains a part, extend the list and run the
suite.

Most cases run at the inch template's absolute tolerance of 0.01. The grooved
part in `sequenced-actions.md` is cut by a pipe only 0.01 thick, and the pockets
in `global-properties.md` are shallower than the template's tolerance, so those
cases switch the document to 0.001 for the run and restore the tolerance
afterward. Separate cases check that
a pipe, or a solid, this close to the tolerance warns when it is built at 0.01.

## The tool suite

`-Suite tool` tests `listModeling`, the command line tool in
`tools/listModeling`, without Rhino, without the network and without an AI
tool. All five of its jobs are covered: a list from a picture, a model from a
list (`--run`), a new config folder (`--new`), an assembly report
(`--assembly-report`) and a report carried out (`--resolve`, against a
stand-in for Rhino that answers the way the script inside Rhino does). So is
the second form of the
first job, a list from the parts of an assembly (`test/assemble.test.mjs`): the
switch, what counts as a part, a part that is a list, the texts the AI gets
for each `type`, and the paths the command writes into the list. It does three
things in order:

1. builds the list checker, `tools/listCheck`, in Release, because the tool
   checks its lists with it and some tests use the build;
2. runs `npm install` in `tools/listModeling` when `node_modules` is not
   there, for the one optional package that reads Rhino models; when that
   fails the suite goes on, and the tests that read a model are skipped;
3. runs `node --test` there.

It prints a dot for each test, every failure in full and one line of counts,
and writes the whole report to `tests/artifacts/tool-tests.log`.

How it stays offline and harmless:

- `test/fakes/fake-ai.mjs` stands in for any of the four AI tools. It records
  its arguments, its working folder and what it was given on standard input,
  and answers with a canned text: a good list, a list inside a code fence
  with prose around it, a list with errors, plain prose, a non-zero exit
  code, or a sleep past the timeout. An answer written as `@` and a path is
  the text of that file, which is how a test hands it a list of its own. The
  tests put it in through `_LIST_MODELING_BIN_<TOOL>`.
- `test/fakes/fake-rhino.mjs` stands in for Rhino in the tests of `--run`. The
  tests put it in through `_LIST_MODELING_RHINO`, and the command starts it
  the way it starts Rhino. It reads the request file the command wrote and
  answers with a report, as the script inside Rhino does.
  `_LIST_MODELING_FAKE_RHINO` says which report: a saved model, a plugin that
  is not installed, a plugin that is too old, a run with errors, a save that
  did not work, a script that failed, a report that cannot be read, no report
  at all, or no answer until the time is up. It records its process id, its
  arguments and the request, and it always ends by itself, so no test leaves
  a process behind.
- `test/fakes/fake-rhino-resolve.mjs` stands in for Rhino in the tests of
  `--resolve`, put in the same way. It reads the files the command and the
  script inside Rhino share, says it is ready, and answers one request after
  the other. `_LIST_MODELING_FAKE_RHINO` gives it one word for each request:
  a survey, a script that worked, one that left a step for a person, one
  that failed, one that says the entry cannot be done, a part the entry may
  not change, an error of the script inside Rhino itself, no answer, an end
  without an answer, or an answer that cannot be read. For a script that
  worked it copies each part to its backup name and writes the part again,
  so the tests see what a real run leaves.
  `_LIST_MODELING_FAKE_RHINO_MATERIALS` names a JSON file with the render
  materials each part tells in a survey that asks for them.
- The questions `--run` asks at the terminal are answered by the tests
  through `overrides.ask`, with `overrides.interactive` saying whether a
  person is there.
- Every test gives the tool its own settings folder through
  `_LIST_MODELING_HOME` and its own temporary folder, so no test reads or
  changes a person's saved settings and none leaves a folder behind.
- `node --test` starts every `.mjs` file under a `test` folder, whatever its
  name. The helpers, the three fakes and the live runner of the image suite
  therefore do nothing unless they are told to, and four tests pin that the
  live runner calls nothing when it is started that way.

What else it guards:

- `prompts/guide.md`, the advice the tool sends to the AI: it stays plain
  ASCII, names no file, drive or home folder, and every term it puts in
  backticks is found in `docs/syntax.md`, so the guide cannot teach a key
  that does not exist.
- `prompts/materials.md`, the text on render materials, by the same rules
  (`test/materials.test.mjs`). The same file covers `create-materials` from
  the line of a `prompt.md` to the repair round of a list that sets a
  material it does not declare.
- The tool's entry point is not ignored by git, although it sits in a folder
  named `bin`.
- The option table of `docs/command-line.md`: a test fails when an option of
  the command is missing from it, or when it names one the command does not
  have.
- `rhino/run_list.py`, the script that runs inside Rhino for `--run`: it
  stays plain ASCII, and its opening text is not cut short by a quote, which
  would stop Rhino with a syntax error that nobody is there to see.
- The reader of Rhino models against Rhino's own numbers:
  `test/fixtures/shapes.json` holds the extents and volumes Rhino measured
  for `shapes.3dm`.

`test/fixtures/shapes.3dm` is a clean copy. A model as Rhino saves it holds
details of the machine it was saved on, so the copy carries only the
settings, layers, groups and objects. `make-shapes-model.py` is the Rhino
script that drew the model, and `make-clean-copy.mjs` makes such a copy of
any model:

```text
node tools/listModeling/test/fixtures/make-clean-copy.mjs <model saved by Rhino>.3dm <clean copy>.3dm
```

## The run suite

`-Suite run` is the one suite that calls the command line tool for real, with
a real Rhino behind it. It is part of the everyday run and of `-Suite rhino`,
and it calls no AI tool. It does this:

1. builds the list checker and, unless `-SkipBuild` is given or an earlier
   suite of the same call built it, the plugin;
2. points the Rhino that will be started at the freshly built plugin through
   `RHINO_PACKAGE_DIRS`, as the in-Rhino suites do, and names the Rhino to
   start through `_LIST_MODELING_RHINO`;
3. writes four lists to `tests/artifacts/list-modeling/run/`: the example
   `examples/circuit-board.md` as it is, the same list with a `FileName`
   line in a document block, a list of one part that imports
   `tests/listModeling/images/plate.stl` by a relative path, and the example
   `examples/lamp-base.md`, which declares render materials;
4. removes the models an earlier run left there, with their lock files;
5. runs `node tools/listModeling --run <list> --close` for each list, with
   nothing piped in, so no question is asked.

A case passes when the exit code is 0, standard output is the full path of
the model, and the model is there and not empty. The first case proves that a
list without `FileName` is saved under the name of the list file, the second
that a list with `FileName` is saved under that name, one with a space in it.
The third also has to say `Objects added: 1`. It proves that the checker and
the plugin both start a relative `Import` path at the folder of the list file,
and that a model with a block in it is saved without a question. The fourth
has to say `Materials made: 3`: the plugin makes the materials a list
declares in a Rhino the command starts.

Each call starts a Rhino of its own and closes it again. With `--close` the
script inside Rhino ends Rhino after the save; a Rhino that does not end in
time is stopped by the process id the command got when it started it, never by
its name, so a Rhino you have open is left alone. The models are saved by
Rhino and hold details of the machine, which is why they stay under
`tests/artifacts/`.

## The image suite

`-Suite image` is the only suite that calls a real AI tool. It has List From
Image make a list from each test image, checks every list with the parser,
and builds the lists marked for it in Rhino. It runs only when it is named,
like `progress`, for four reasons: it needs an AI tool that is signed in, it
needs the network, it costs usage, and the AI gives another answer on every
run.

```powershell
powershell -File tests\run-tests.ps1 -Suite image                          # make the lists, check them, build them
powershell -File tests\run-tests.ps1 -Suite image -SkipGenerate            # check and build the lists that are there
powershell -File tests\run-tests.ps1 -Suite image -Case cube-3dm,plate-views
```

It runs in two parts:

1. **The live part**, `tools/listModeling/test/live/run-live.mjs`, calls the
   tool once for each case, the way a person would. A case passes this part
   when the tool ends with exit code 0, what it wrote has the shape of a
   list, and the parser finds no error in it. A case that fails is run once
   more, and the report says which attempt passed.
2. **The in-Rhino part**, `tests/rhino/lm_image.py`, runs each list marked
   for it on the test document, emptied first, and tests what it built. Rhino
   starts only when a case of the run has something to build. Each list
   brings its own units in its `# Document` block, so a list in millimeters
   and one in inches both build at their true size.

`-SkipGenerate` calls no AI tool. It checks the lists an earlier run left
and builds them again. That is the way to try a change to the in-Rhino
tests, or to the plugin, without paying for new lists. The report then says
that the lists were there, and gives no times and no costs.

### The cases

| Case | How the tool is called | Input | The list goes to | Tested in Rhino |
| --- | --- | --- | --- | --- |
| `ideation` | `--config` on `configFiles/ideation` | `ideation-sketch.png` and the description in the folder's `prompt.md` | `outputFiles/ideation-list.md` | `two-parts` |
| `ideation-stdout` | `-i` and `-p` | the same picture and description | standard output | |
| `absolute-paths` | `--config` on a folder written for the run, with full paths for the image and the list | the same picture and description | `outputFiles/absolute-paths-list.md` | |
| `cube-png` | the path alone | `hollow-cube.png` | standard output | |
| `cube-3dm` | the path alone | `hollow-cube.3dm` | standard output | `extents` |
| `cube-both` | `--config` on `configFiles/hollow-cube` | both files, as a nested `image` list | `outputFiles/hollow-cube-list.md` | `extents` |
| `progress-one` | `-i` and `-l` | `progress.png` | `outputFiles/progress-list.md` | |
| `progress-shaded`, `progress-artistic` | `--image` | one picture each | standard output | |
| `progress-views` | `--config` on `configFiles/progress` | the three pictures, as a nested `image` list | `outputFiles/progress-views-list.md` | |
| `plate-svg`, `plate-pdf`, `plate-jpg`, `plate-gif` | `-i` | one format fixture each | standard output | |
| `plate-views` | `-i`, `-i` and `-l` | `plate.svg` and `plate.pdf`, as two views | `outputFiles/plate-list.md` | `solids`, one |
| `plate-stl`, `plate-obj` | the path alone | one mesh fixture each | standard output | |
| `assemble-model` | `--config` on `configFiles/assemble-model` | `plate.stl` and `hollow-cube.3dm` as two parts, `type: model` | `outputFiles/assemble-model-list.md` | |
| `assemble-assembly` | `--config` on `configFiles/assemble-assembly` | the same two parts, `type: assembly` | `outputFiles/assemble-assembly-list.md` | |
| `assemble-both` | `--config` on `configFiles/assemble-both` | the same two parts, `type: both` | `outputFiles/assemble-both-list.md` | |

- The three `assemble` cases are [Assemble](../docs/assemble.md) runs, one for
  each `type`. Their `prompt.md` says `assemble: true`, so the plate and the
  cube are two parts and not two views. Each asks only for a list that
  parses. The parser reads each list from the folder it was written to, so a
  file the list imports has to be there too.
- The three `ideation` cases read their AI tool, model and effort from
  `configFiles/ideation/prompt.md`, which names a large model at a high
  effort. Each of them takes several minutes, and together they are most of
  what the suite costs. Every other case runs on `claude` with `sonnet` at
  `medium`, which is enough to prove that each kind of input goes in and a
  list comes out.
- The `progress` pictures show a whole electronics module, far more than one
  call can model well. Those cases ask only for a list that parses, and the
  report marks them "parses only".
- A list that goes to standard output is kept as
  `tests/artifacts/list-modeling/lists/<case>.md`.

### What is tested in Rhino

| Test | Passes when |
| --- | --- |
| `solids` | the list runs without an error and leaves the given number of closed solids, and nothing else, on a visible layer |
| `extents` | as `solids`, and each side of the solid's box is within 5 percent of the model the list was made from |
| `two-parts` | the list leaves two closed solids on two different layers and nothing else; the larger one has at least five cylinder faces (its round holes) and is hollow; the smaller one lies inside the larger one's box, to within 0.001; and the two share no more than 1 percent of the smaller one's volume |

- For `extents` the expected size is measured from `hollow-cube.3dm` when
  the suite runs, with the tool's own reader. The sides are compared largest
  to smallest, so a list that lays the part down another way round still
  passes.
- "Hollow" means that the middle of the part's box is empty space. Counting
  faces or measuring the outside cannot tell: an inner solid that cut
  nothing leaves both as they would be.
- A list that only warns still passes. Its warnings are written to the
  report.

These tests stand in for "it looks like the picture", which only a person can
judge. Open the list in Rhino beside the image before trusting a pass.

### The test images

| Files | What they are |
| --- | --- |
| `ideation-sketch.png` | a hand drawn sketch of an assembly of two parts |
| `hollow-cube.png`, `hollow-cube.3dm` | a four view screenshot of a hollow block, open at the top, and the Rhino model it was taken from |
| `progress.png`, `progress-shaded.png`, `progress-artistic.png` | three pictures of the electronics module: four views, shaded, and pen style |
| `plate.svg` | a drawing written by hand: the top view of a 120 by 80 plate with four holes 6 across, 10 from the edges, a note that it is 5 thick, and its sizes as text |
| `plate.png`, `plate.jpg`, `plate.gif`, `plate.pdf` | the same drawing in the other formats, made from `plate.svg` |
| `plate.stl`, `plate.obj` | the plate's box, 120 by 80 by 5, as meshes, without the holes |

### The reports

Everything is written to `tests/artifacts/list-modeling/`:

| File | Contents |
| --- | --- |
| `report.txt` | one block for each case: what it is, whether it passed and on which attempt, the seconds and the cost the AI tool reported, the lines of the list, the parser's warnings, and for a failed case the last lines the tool said |
| `report.json` | the same, for a program to read |
| `cases.json` | what the in-Rhino part reads: each case of the run, its list, and what to test of it |
| `lists/<case>.md` | the list of a case that prints to standard output |
| `rhino.txt` | what each list built in Rhino: every solid with its layer, size, volume and face count, the numbers each test compared, and the plugin's warnings |

## The resolve suite

`-Suite resolve` calls `listModeling --resolve` for real, with a real Rhino
behind it and a stand-in in place of the AI tool. It runs only when it is
named, because it starts Rhino about forty times. It calls no AI. A resolve run
writes lists and changes no part, and the suite checks both. It does this:

1. builds the list checker and, unless `-SkipBuild` is given, the plugin;
2. empties `tests/resolve/built/` and copies the lists of
   `tests/resolve/electronics/` into it: the nine parts into `parts/`, the
   cover the report adds into `sketch/`, and `assembly.md`;
3. builds each part and the cover with
   `node tools/listModeling --run <list> --close`, one Rhino for each;
4. finishes the housing by hand, as a person would, with
   `tests/resolve/add-solid.py` in a Rhino of its own: a solid its list does
   not build (the Strain Relief), and the list itself, which the housing then
   carries (`--run` builds a model without one);
5. builds the assembly, which links the models of the parts, and keeps a
   copy of the eleven models in `tests/artifacts/resolve/built-models/`;
6. copies `assembly-report.md` beside the built assembly, and has
   `tests/resolve/check.mjs --hash` keep the hash of every model;
7. runs `node tools/listModeling --resolve tests/resolve/built --close` in
   that folder, so the lists it writes land there, with the stand-in AI of
   the tool suite, which gives the twelve answers of
   `tests/resolve/electronics/answers/` in the order of their numbers, and
   with a settings folder of its own, so the settings you saved are neither
   read nor changed. Entry 4 ends as could not be done, so the run ends with
   exit code 1, as it should;
8. runs `node tests/resolve/check.mjs tests/resolve/built --models ...`,
   which reads what the run left;
9. writes a person's notes into the record of that run with
   `node tests/resolve/add-notes.mjs tests/resolve/built`: entry 4 asks for a
   retry, with a do line, a note that names entry 3 and a history with two
   pictures;
10. runs `--resolve` a second time with the answer of
    `tests/resolve/electronics/retry-answers/`, which ends with exit code 0:
    entry 4 is tried again with the notes, and its list takes the name
    `housing-1.md`, as `housing.md` is the first run's;
11. runs `check.mjs --retry`, which reads what the second run left: the
    markers, the record with the notes carried forward, the history and its
    pictures, and the prompt of the retry with the lists of the last try,
    what its checks said, the notes, the pictures and entry 3 with its lists.

With `-SkipGenerate`, steps 3 to 5 build nothing. The models an earlier run
kept are put back as they were built, so a change to the command or to the
script inside Rhino is tried without building the stand-ins again.

The example is an assembly of stand-in parts: simple solids with the names,
the sizes and the places of the parts of an electronics assembly, and only
the features the report changes. The report has the shape of the report of
the owner's example: a goal, printed parts with the cover in TPU, and seven
entries. The mount and the circuit board start from the lists the report
names on `list:` lines; the housing from the list it carries. The answers
are whole answers as an AI tool gives them, in the tags of the guide, with
whole lists.

| Entry | What its answers do | What the checker looks at |
| --- | --- | --- |
| 1 | The first list holds a width that is no number. The second grows the shells of the mount and their openings 0.015 on each side and at the arch, and the shells of the housing by the same, and builds the Strain Relief its starting list did not. | Two tries, the parser's error in the record; both lists written; the coverage line of each part and the frozen copy the prompt offers. |
| 2 | Gives up once; the next answer takes the tab and its hole out of the list entry 1 wrote. | Two tries, why the first gave up, and the mount started from the list of entry 1. |
| 3 | Joins the shells with M2 x 16 screws into M2 x 3 heat-set inserts in the posts, and the mount to the housing with M2 x 8 screws into inserts in floor bosses, the screws drawn with the `thread` line. The first answer leaves the Strain Relief out. | Two tries, the comparison's finding in the record, the threaded screws built, a step left for a person. |
| 4 | The first list names the thread M2.2, which the parser does not know; then gives up twice. | Could not be done after three tries. Second run: tried again with the notes, from the housing as it is; done in one try, written as `housing-1.md`. |
| 5 | A slot and a cradle for the slide switch in place of the button, mock wires on the circuit board, a new small circuit board, and the first assembly list. | The new part built and compared with nothing, the assembly list compared with the assembly, a step to build the new part. |
| 6 | Moves the motherboard, the ESP32 and the buck converter 0.1 further back, with longer standoffs and a pocket in the back wall. | The assembly list compared with the one entry 5 wrote. |
| 7 | Makes the cover from the one in `sketch/`, sized to grip the mount by 0.1 mm a side as entry 1 grew it, and adds it to the assembly list, with a declared grip fit. | The fit measures an overlap of 0.1 mm within 0.05; the cover is compared with the one it is drawn from. |

The checker also looks at the first run as a whole: six lines `resolved` in
the report, each with the record and its lists; exactly the lists
`assembly-1.md` (the folder holds `assembly.md` already), `circuitBoard.md`,
`cover.md`, `housing.md`, `mount.md` and `smallCircuitBoard.md` beside the
report, each the copy the record keeps of it, in plain ASCII; a record with
seven entries and every answer and prompt; the help comment under entry 4;
twelve calls of the AI tool; no model of the folder changed; and no lock,
half-written or frozen-copy file left behind. For the second run it looks for
seven lines `resolved`, one call of the AI tool, and the pictures of the
notes beside the views when it was asked. The suite passes when the first
run ends with exit code 1, the second with 0, and no line of the checker
says FAIL.

Then the suite runs the three size kits of `tests/resolve/sizing/` with
`node tests/resolve/run-sizing.mjs <kit> tests/resolve/built/sizing/<kit> tests/artifacts/resolve/sizing`.
Each kit is built from its lists, gets a dry run checked by its text, and a
run with `do: 3d-printing` and the kit's prepared answers, which
`check-sizing.mjs` reads: the exit code, one record, no model changed, the
number of AI calls, the time lines, the size order and the surround shares,
each step's heading, outcome, tries and record lines, each list word for word
as its answer gave it, and the files there or moved. A kit can also name
lines its written lists must hold (`listLines`) and lines the prompt of a
step must hold (`promptLines`).

| Kit | What it is | What it adds |
| --- | --- | --- |
| `nested` | A TPU sleeve over a PLA shell whose back plate sticks out past it, a PLA tray in the shell, a bought board with a cable and screws; inches; the nested report form | The sleeve measured around the shell, a leave-out allowed by a note and one refused then repaired, a grip measured, a step that changes the shell again |
| `side-by-side` | A resin base, a lid on it with a lip in its pocket, a knob in a hole of the lid; millimetres; the simplest form, `script-name: rebuild.sh`; `create-materials: true`, and a knob that has a render material | Neither base nor lid around the other, a slide fit measured; the `.sh` script run in `sh`; the knob's material told to the AI as Rhino reads it, and each written list declaring its material and giving it to its layer |
| `named` | A PETG panel in a bought frame, a PLA bracket holding a bought sensor; parts in `model/`, the report in `notes/` with `path: ../model`; goal bullets, an `output` bullet, `script: true` | An earlier run, then `status: reset` moving its record, lists and script into `.archive` and leaving `panel-kept/`; the `.bat` script run in cmd |

For the two kits with a script, the suite runs it with a stand-in
`listModeling` on its `PATH` that adds `--close`, so no Rhino stays open.
It checks that each part was rebuilt after one copy into `.backup`, and
opens the assembly before and after in a Rhino of its own
(`open-assembly.py`): no `(2)` definition, the same definitions, every block
where it was, and each rebuilt part's box where its outside changed.

The models are saved by Rhino and hold details of the machine, which is why
`tests/resolve/built/` is ignored. The log of the run and the calls of the
stand-in AI are in `tests/artifacts/resolve/`. `tests/resolve/ported/` is
ignored too: it is the place for a copy of a real assembly to try
`--resolve` on by hand, and no suite reads it.

## Why the in-Rhino suites are written this way

RhinoCommon only exists inside a running Rhino, so anything touching the runner,
the generator or the panel cannot use a normal .NET test runner. Those suites are
Python modules that Rhino executes, with `tests/rhino/lm_harness.py` supplying the
parts a runner needs: case registration, assertions that fail with a readable
message, object fingerprints and golden file handling.

The syntax layer is deliberately free of any RhinoCommon dependency, which is why
the unit project can compile it straight into the test assembly and run in
milliseconds without Rhino installed.

The Python is written for both IronPython 2.7, which `-_RunPythonScript` hosts,
and CPython 3. It stays ASCII only and avoids syntax exclusive to either version.

## The UI suite and Playwright

The request for these tests asked for Playwright, or the nearest thing available.
Playwright automates web pages over the DevTools protocol. This panel is native
Eto.Forms hosted inside Rhino, with no browser and no DOM, so Playwright cannot
attach to it at all. The desktop equivalents (WinAppDriver, FlaUI, Appium) drive
controls from outside the process, which adds a dependency, ties the tests to
screen coordinates, and still cannot read the plugin's own state afterwards.

Eto provides the three things a page object actually needs, so `lm_ui.py` reads
like a Playwright test without any of that:

| Playwright | Here |
| --- | --- |
| `page.goto(url)` | `Panels.OpenPanel(panel id)` |
| `page.locator("#submit-list")` | `panel.FindChild("submit-list")` |
| `locator.fill(text)` | `textArea.Text = text` |
| `locator.press_sequentially(text)` | `textArea.Append(text, True)` |
| `locator.click()` | `button.PerformClick()` |
| `expect(locator).to_be_visible()` | `control.Visible` |
| `page.screenshot(path)` | `Graphics.CopyFromScreen` |

Because the driver runs inside Rhino, a click can be followed by an assertion on
what it did to the document and to the stored list, which an out-of-process UI
driver cannot see.

Every control the tests reach for carries a stable id declared in
`ListModelingPanel.Ids`, so renaming a label never breaks a test and moving a
control never silently stops testing it.

`tests/artifacts/panel.png` is a picture of the Rhino window, saved for eyeballing
after a run. It is an artifact, not an assertion, and it is genuinely best effort:
the capture copies what is on screen, so a machine with no display records that it
was skipped, and the List Modeling tab is not always the selected one in the dock
it shares with the built in panels. Read the assertions, not the picture, to know
whether the panel works. Capturing the panel control on its own is on the list in
[TODO.md](../TODO.md).

## Golden files

`tests/golden/` holds three kinds of baseline:

- `*.written.md`: every fixture and example parsed and written back, so a change
  in wording, ordering or defaults shows up as a text diff.
- `*.diagnostics.txt`: the diagnostics each list produces, with levels and line
  numbers.
- `rhino--*.json`: a fingerprint of every object a fixture builds, covering name,
  layer, type, face count, solidity and bounding box.

To accept an intended change, rerun with `-UpdateGolden` (or set
`LISTMODELING_UPDATE_GOLDEN=1`), then read the diff before committing. A missing
golden is written and fails once, so a new baseline is always reviewed rather
than silently accepted.

## Errors and warnings

The fixtures encode the distinction the plugin makes, and the suites assert it
from both sides:

- An **error** means the part cannot be built correctly, so the runner skips it.
  A missing dimension, a zero dimension, and a negative height or width are
  errors. A negative depth is not: it extrudes the other way.
- A **warning** means a value could not be read but resolves to a documented
  default, so the part is still built. An unknown color, orientation, shape or
  action, and a position with the wrong number of values, are warnings.

`tests/fixtures/malformed.md` contains both kinds. The smoke suite asserts that
exactly the two parts whose values all resolve are built, and that the others
are skipped with their errors reported. Two of its parts parse cleanly and fail
only when the list runs: a select part that finds nothing of its own name, and a
sequence whose `copy` finds nothing selected.

## Manual checks

Four things the automated suites cannot reach. They belong in a release check.

- **Undo.** Rhino does not process undo records created while a script is still
  running, so `doc.Undo()` and the `_Undo` command are both no-ops inside the
  harness and a test there would pass no matter what the plugin did. Check by
  hand that one run undoes in one step, including a run whose `select` part
  edited a solid already in the model, a run with steps, and a run that
  imported a file, which makes a block as well as its instances.
- **File dialogs.** Load List, Export List to File and Import File to Embedded
  List each open a native OS dialog that cannot be driven in process. The suites
  cover everything behind those dialogs by calling `RunListFile`,
  `ExportListTo` and `ImportListFrom` with a path, so only the picker itself is
  unverified.
- **The Save As offer.** A list with `FileName`, run by a person in a model
  with another name, ends in a Yes/No question and then in the Save As window
  with the name filled in. Both wait for a person, and the suites run with
  popups suppressed, so they prove the opposite: that a script is told and
  never asked, and that `SaveModelAs` saves the document under a new name.
  Check by hand that the question names both models, that Yes opens the window
  with the name in its box, and that No and Cancel change nothing.
- **The questions of `--run`.** Whether a person is at the terminal is told
  from the terminal itself, and a test has none, so the tests give the answers
  through an override. Check in a real terminal that a list without `FileName` asks its question, that `I`
  asks for a name, and that a model that exists asks before it is replaced.
