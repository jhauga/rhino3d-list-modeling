# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

> 2 earlier entries in `CHANGELOG-2026.md`, newest first.

## [0.0.0-alpha.3.7.0] - 2026-12-30

### Added

- A list can make render materials: the `# Document` block takes a
  `materials:` tree, one material per line, described by `color`,
  `metallic`, `roughness`, `opacity`, `ior`, `clearcoat` and `emission`, or
  loaded from a `.rmtl` file.
- `set-material: <name>` sets the material of what a part builds, and in a
  sequence the material of what is selected (the step `setMaterial`).
- `LayerMaterial: <name>`, beside `LayerName`, sets the material of a
  layer.
- The summary of a run that declares or sets a material says how many
  materials it made and how many were in the model already.
- ListCheck reports the materials a list declares and where it sets them,
  and looks for material files on the disk.
- `create-materials: true` in a `prompt.md`, or `--create-materials`, has
  List From Image and Assemble write lists that declare and set materials.
  The same line in an `assembly-report.md` does it for `--resolve`, which
  then also tells the AI the materials each part has.
- A new example, `examples/lamp-base.md`.

### Changed

- Every prompt of a run without `create-materials` ends its description
  with one line that asks for no materials, because the syntax reference
  now describes them. A resolve prompt leaves the line out when a list it
  starts from has materials, so they are kept.

## [0.0.0-alpha.3.6.0] - 2026-12-20

### Added

- An assembly report can get printed parts ready to print: with
  `- do: 3d-printing`, `listModeling --resolve` finds which part surrounds
  which, sizes the printed parts from the outside in, one step per part, by
  the fits of the 3d-printing skill for each pair of materials, and writes a
  list for each.
- Three ways to name the parts to size: none (every part of the assembly),
  part bullets under `goal`, or `printed parts` nested with `Fits:`, with
  `NOTE:` and `Post Process:` lines per part.
- Report lines `path`, `status` (`reset`, `open`, `resolved`), `do`,
  `script` and `script-name`, and nested list file names under `output`.
- `status: reset` moves what earlier runs wrote into `.archive/` and starts
  over.
- With `script: true`, a run writes a script that rebuilds each part from its
  list.
- `--run <list> --into <model.3dm>` builds a list as that model's own list and
  replaces the model after a copy into a dated `.backup` folder.
- An answer can leave named objects out of the overlap check when a note of
  the report allows it.
- The dry run of a size loop says how many steps it has and at most how many
  AI calls they make.

### Changed

- A step's placement check measures only the parts it touches, meshes are
  kept for the whole run, and the record and the terminal say how long Rhino
  and the AI each worked. The record lists each Rhino request of a step with
  its seconds.
- The Assembly Report feature (`--assembly-report`, `--resolve`) is marked as
  a work in progress in its documentation: runs can take hours, some entries
  cannot be done, and some lists give parts that do not fit as asked.
- A frozen copy is written fresh each run; a different file of that name
  keeps its name.

## [0.0.0-alpha.3.5.1] - 2026-12-19

### Fixed

- A list a resolve run writes for a part finds its frozen copies when it is
  pasted into the part. Every list starts its `Import` paths at the folder
  of the model it is for, frozen copies are written beside the part (such
  as `parts/housing-kept/`), and the run checks and builds each list that
  way. Before, the lists imported from the output folder, so a pasted list
  stopped with "was not found" and left out what the copy held.
- An `Import` that is not found goes back to the AI with the path the list
  must write for that file.
- Opening a linked part from the assembly in the Rhino a run left open no
  longer reports "File type not supported" for the run's script. A Rhino
  started with a script passes its start line on, broken, to the Rhino it
  starts for a linked block. The Rhino a resolve run worked in now closes,
  and a new Rhino with no script opens the assembly or the preview.
- A resolve run no longer stops when the AI tool asks to read a file it was
  not given, such as a model: the refusal is noted in the terminal and the
  record, and the answer is used. Each resolve prompt tells the AI that it
  cannot open the models.
- A report reached through a link to another folder names the parts as the
  report does, so the AI is told which parts it may write and the path an
  assembly list imports each one by. The placing guide's rule of a bare file
  name no longer reaches resolve prompts.
- Two objects of a part that come to the same name, such as two screws named
  alike or two objects with no name on one layer, get a frozen copy each
  (`default.3dm`, `default-2.3dm`); before, one copy took the place of the
  other.
- A fit line with a remark in parentheses, such as `0.008 in (0.2 mm) a side`,
  is read without the remark; before, it failed a check and cost a repair
  round. A fit that cannot be read is answered with the form to write.
- The Rhino of a resolve run is no longer marked "Not Responding" while it
  places the parts together: it handles its window about twice a second.
- A build error that Rhino reports once for each place of a part, such as a
  pad at 48 places, is said once with how many times it came, and counts as
  one failed check.

### Changed

- While Rhino works on a long check of a resolve run, such as placing every
  part of a large assembly together, the terminal says so after 1, 2 and 5
  minutes and then every 5 minutes, with what Rhino was asked.
- `listModeling --run` ends a run that saved its model by closing the Rhino
  that built it and opening the model in a new Rhino. With errors, the Rhino
  that built it stays open and shows them.

## [0.0.0-alpha.3.5.0] - 2026-12-19

### Added

- Resolve runs write a List Modeling list for each part an entry changes,
  named after the part, in the report's `output` folder or the folder the
  command runs in, with `-1`, `-2` when the name is taken; and an assembly
  list when parts move, are added or are swapped. The `resolved:` line of an
  entry names the lists it wrote.
- Every list is checked before it is written: its form, ListCheck, a build
  in Rhino, a comparison with the part it replaces, and the overlaps and
  declared fits with the parts around it. An overlap the parts had before is
  not held against a change; a grip or press fit declares one that is meant.
- Each part starts from a list: the one a `list:` line of the report names,
  else the one embedded in the part. The run builds it first and tells the AI
  what it builds of the part, object by object, and offers a frozen copy of
  an object it does not build.
- Report settings `output`, `goal`, `printed parts` (with materials) and a
  `list:` line for a part's starting list.
- The `thread` line in lists, for ISO and inch threads, outside and inside;
  an `Import` with `actions: select` reads a model's solids, which the list
  can cut.
- Fits by material in the `3d-printing` skill and the fit text, TPU
  included.

### Changed

- A resolve run no longer changes or backs up model files: no part is
  replaced, and nothing is written into `.backup` folders.
- A retry is told the lists of the last try, what its checks said and its
  last round; a record of an earlier version still reads.
- Resolve runs get three repair rounds by default, up from two.
- Screw joints in FDM parts can use heat-set inserts with threaded screws.
- The resolve suite checks lists on a stand-in assembly with a cover, a hand
  made solid and a retry, and that no model changes.

### Removed

- The script route of resolve runs, `rhino/resolve_shapes.py`,
  `prompts/procedures.md` and `src/script.mjs`.

## [0.0.0-alpha.3.4.0] - 2026-12-18

### Added

- Retry notes: a person can write notes under an entry of a resolve run's
  `resolution.md` (`retry`, `do`, `user-support`, `history`, `image`,
  `user-resolved`, and any other line), and keep a history of Rhino commands
  with pictures under `## User Resolved`. The next run sends them to the AI
  with the earlier try and its script, up to two entries the notes name, the
  pictures (PNG, JPEG, GIF or WebP inside the report's folder, 5 MB each, 8
  in all), and the objects that changed in the parts since that try.
- An entry resolved by hand (`user-resolved: true`) is marked resolved in the
  report, with `by hand`, without an AI call and without changing a model.
- The record keeps what Rhino measured before each try, as
  `entry-<n>.try-<t>.survey.json`, with parts named by their path from the
  report's folder. The run that tries an entry again copies the notes, the
  histories and their pictures into its own record under `notes used`.
- Help comments under each entry that failed or could not be done, and at
  the end of each record, say what a person can write for another try.
- The `3d-printing` skill for AI agents, ported for Rhino and this
  repository and tracked beside the modeling skill: clearances by process,
  which joint suits a screw, molded part features with 15 STL assets, a
  Rhino script for ISO threads, and exporting and checking STL or 3MF.
- A reference on changing existing solids in the `rhino3d-modeling` skill,
  tried in Rhino, and the AI text `prompts/procedures.md` built from it,
  sent with every resolve entry.
- Two helpers for resolve scripts, from `rhino/resolve_shapes.py`:
  `context.close_opening`, which closes a solid whose faces were taken out,
  and `context.thread`, which makes an ISO thread or the cutter of a
  threaded hole.
- A script that gives up gets one more try that is told why, with another
  procedure; `context.cannot(reason, final=True)` ends an entry at once.
- The report template of `--assembly-report` has a `process: fdm` line, with
  a note.
- A dry run says for each entry what an earlier record asks of it, and that
  the text on changing solids is sent.
- Tests that keep the two skills and the AI texts in step, one that fails
  when a tracked text names the thread plug-in that resolve runs once used,
  and a `resolve` suite that runs twice, with a person's notes and a placed
  screw between the runs, and checks the two helpers in Rhino.

### Changed

- An entry that failed or could not be done is no longer tried again on its
  own: it waits until notes under it ask for a retry. Entries never tried,
  or cut short by a stop, run as before. A run whose entries left all wait
  or were done by hand ends with exit code 0.
- New outcomes in `resolution.md`: `failed` for an entry whose tries all
  failed, `could not be done`, `waiting` and `done by hand`. `not done` is
  now only an entry a stop or an error cut short.
- Screw holes and threads follow the `3d-printing` skill: on FDM, or with no
  `process` line, a thread under M5 or #10 is a pilot hole for a
  thread-forming screw, an insert hole or a nut pocket, and a modeled thread
  from M5 up; on resin, a modeled thread when the entry asks for one.
- The commands of plug-ins that do not ship with Rhino are refused in
  resolve scripts by a general test of Rhino's installed plug-ins, in place
  of a fixed list of names. The AI texts name no plug-in.

### Fixed

- The Resolve quickstart quoted the summary of a run with one entry as
  `1 of 1 entries`; the command says `1 of 1 entry`.

## [0.0.0-alpha.3.3.1] - 2026-12-18

### Added

- While an AI tool works, every job says so after 1, 2 and 5 minutes and
  then every 5 minutes, with the time limit or that none is set, and that
  Ctrl+C stops the run. With Claude Code the line also says how many tokens
  it has thought and how many files it has read.
- Each request that Claude Code makes again, because its service failed or
  sent nothing, is said as it happens, with the reason and the number of the
  retry.
- A Claude Code call that writes nothing at all for 10 minutes is stopped and
  made once more; a second stall fails the run with a message that says so.
- Before Rhino starts, `--resolve` asks Claude Code whether it is signed in,
  with `claude auth status`, which calls no model. A login that is gone stops
  the run there, with the command that signs in again.
- A resolve run keeps each prompt in its record before sending it, as
  `entry-<n>.try-<t>.prompt.md`, lists the prompts in `resolution.md`, and
  says at the start where the record is.
- Rhino's command line says that a resolve run works out of sight, and,
  before each call to the AI tool, which entry and which try it waits for.
- Ctrl+C stops a resolve run at any step. A wait on Rhino ends as an AI call
  did already, Rhino is let go of or asked to show the assembly, and the
  record is still written. A second Ctrl+C ends the command at once.

### Changed

- Claude Code is asked for `--output-format stream-json --verbose` in place
  of `json`, so the command can follow a call while it works. The answer is
  read from the last result event.
- The first line of a resolve run says that Rhino's window stays empty until
  the run ends.

### Fixed

- A resolve run whose AI call did not come back looked the same as a run
  that hangs: nothing was said in the terminal and Rhino's window stayed
  empty until the run was stopped by hand. A Claude Code call that its
  service left without an answer, and that Claude Code asked again and
  again, gave no sign of it for as long as 40 minutes.
- Ctrl+C while a resolve run waited on Rhino ended the command without its
  record, and left Rhino waiting for requests that never came.

## [0.0.0-alpha.3.3.0] - 2026-12-18

### Added

- Resolve, in the command line tool: `--resolve [folder]` reads an
  `assembly-report.md` of changes to an assembly of linked parts and carries
  them out in Rhino. For each entry the AI tool writes a Python script; the
  command runs it in a Rhino it starts, checks the result, sends a script
  that failed back for repair rounds, backs each changed part up in
  `.backup/` and replaces it, brings the assembly's linked parts up to date,
  keeps a record in `resolved/`, and marks the entry resolved in the report.
- `--assembly-report [folder]` writes a prefilled `assembly-report.md`.
- A report entry names its master part, the issue, what to do, and the
  affected parts: paths, `add`, `none` or `unknown`.
- A guard reads each script before it runs and refuses one that reaches for
  files, programs or the network. A run saves only inside the folder of the
  report, and every script is kept in the record.
- `prompts/resolve.md`, the text that tells the AI how to write a script.
- The `resolve` suite, on request: lists build stand-in parts of an
  electronics assembly, and a report of six changes is resolved against them
  with scripts kept in the repository.
- The Resolve page, with a quickstart and a cheatsheet, and "Resolve" in the
  top bar of the site.
- GIFs on the Resolve, List From Image and Assemble pages.

### Changed

- The time limit of a resolve run is `none` unless one is given, and a
  script that failed goes back to the AI twice.
- `--close` also goes with `--resolve`: it closes Rhino when the last entry
  is done.

## [0.0.0-alpha.3.2.0] - 2026-12-17

### Added

- The modeling skill for AI agents, `.claude/skills/rhino3d-modeling/`, is
  now part of the repository: Rhino objects and commands, fits for 3D
  printed parts, fastener sizes, and how List From Image and Assemble use
  them. The rest of `.claude/` stays local.
- `process` in a `prompt.md` and `--process` on the command line: `fdm`,
  `resin` or `none`, how the parts are made.
- A text about fits and fasteners for the AI, sent with every Assemble run
  that designs a part and with any run that names a process: clearance per
  side by fit and process, and hole, pocket and insert sizes for M2 to M8.
- `examples/fit-coupon.md`: a plate with five holes at stepped clearances and
  a peg, to find the clearance a printer needs.
- "Parts that must fit" on the List From Image and Assemble pages, and
  "Skills for AI agents" on the Development page.

### Changed

- `--dry-run` shows the process and whether the fit text is sent.

## [0.0.0-alpha.3.1.0] - 2026-12-13

### Added

- `Import` in a list: a header with `Import: <path>` brings a file into the
  model as a block and places it by its position lines. The file is a Rhino
  model (`.3dm`), a mesh (`.stl`, `.obj`), a STEP file (`.step`, `.stp`) or
  another list (`.md`, `.txt`). A Rhino model is a linked block; the others
  are embedded and read again each time the list runs. The center of the box
  around the file lands on the place, `orientation` turns the file without
  mirroring it, and `positions` places it several times.
- `rotation` for an import: degrees about the depth axis.
- A list that is imported runs with its own `units` and `tolerance` and may
  import files itself, up to eight lists inside each other. A list that would
  import itself is an error.
- A relative `Import` path starts at the folder of the list file. For the
  panel's embedded list and for list text it starts at the folder of the open
  model.
- Running a list again brings the block of each file up to date and adds no
  second one.
- Assemble, in the command line tool: with `assemble: true` in a `prompt.md`,
  or `--assemble`, the files of `image` are the parts of an assembly, each a
  different object. `sketch` names pictures of the idea. `type: model` gives
  the list of a new part that fits the parts, `type: assembly` a list that
  puts the parts together with `Import`, and `type: both` a list that builds
  the new part and the finished assembly. At least one part is a Rhino model,
  a mesh, a STEP file or a list.
- `--assemble [folder]` names the config folder as `--config` does, stands
  alone beside `--config`, or, alone, uses the current folder when it holds a
  `prompt.md`.
- A list (`.md`, `.txt`) as a part of an assembly. It is read with the
  checker before the AI is asked, and a list with errors stops the call with
  exit code 3.
- `ListCheck` looks for the files a list imports: a missing file, an imported
  list with errors and a list that imports itself are errors. `--base <folder>`
  names where relative paths start, and `--json` reports `elements`, `parts`
  and `imports`.
- The page Assemble, `docs/assemble.md`, with a quickstart and a cheatsheet,
  and a ninth link in the top bar of the site.
- `examples/assembly.md`, a list that imports two other examples.
- A third case of the test suite `run`, a list that imports a mesh, and three
  on-request cases of the suite `image` for Assemble, one for each `type`.
- `timeout` in a `prompt.md`: how long one AI call may take, in seconds, or
  `none` for no limit. `--timeout` on the command line still wins over it.
- `--timeout none`: no time limit for the AI call, or for Rhino with `--run`.

### Changed

- `listModeling --new` writes `- assemble: false` into the new `prompt.md`.
  `--assemble` beside `--new` gives a warning, and the line stays `false`.
- `listModeling --new` writes an empty `- timeout:` line after `effort`.
  `--timeout` beside `--new` fills it in, where it used to give a warning.
- The dry run says where the time limit comes from: the command line, the
  `prompt.md` or the default.
- `listModeling --run` gives the checker the folder of the list file, so a
  file a list imports and that is missing stops the call before Rhino starts,
  with exit code 3.
- A list from a picture that is written to a file is checked with the folder
  of that file, for the same reason.
- Exit code 2 now also means that an assembly has no 3D model among its parts,
  or two parts with one file name. Exit code 3 also means that a part that is
  a list has errors.
- A `.md` file given as an image outside an assembly is still turned down, and
  the message now says that a list is a part of an assembly.

## [0.0.0-alpha.3.0.0] - 2026-12-12

### Added

- `listModeling --run <list-file>`: builds a list in Rhino from a terminal
  and saves the model beside the list. The list is read with the checker
  first, and a list with errors is not built. Rhino stays open with the
  model; `--close` closes it. It runs on Windows.
- `FileName` in the `# Document` block names the model a list builds.
  `FileName: bracket` and `FileName: bracket.3dm` both name `bracket.3dm`.
  Without it, `--run` asks in the terminal: name the model after the list
  file, cancel, or type a name. A model that exists is replaced only after a
  question, and with nobody at the terminal the call stops instead.
- The plugin offers Save As after a list with `FileName` is run by a person
  in a model with another name. Yes opens the Save As window with the name
  filled in; No leaves the model as it is. A script is never asked.
- `listModeling --new <folder-name> [options]`: makes a config folder with
  an empty `img` folder and a `prompt.md` prefilled from the saved settings
  and from `-i`, `-a`, `-m`, `-e`, `-p` and `-l`. A value that cannot be used
  gives a warning and the folder is made all the same; a folder that exists
  is never written into.
- `-i, --image` and the `image` line of a `prompt.md` take a pattern with
  `*` and `?`, such as `img/*.png`, and a folder, which stands for every
  file in it as `img/*` does. Every file a pattern or a folder gives must
  be of a supported kind. A folder given as an image used to be a wrong
  call.
- The scripting object has `LastFileName` and `SaveModelAs(path)`.
- `ListCheck --json` reports the list's `fileName`, and
  `ListCheck --file-name <text>` checks a name.
- A test suite `run`, part of the everyday run, which builds a list through
  `--run` in a real Rhino.
- The documentation site has a top bar fixed to the top of every page, a
  page for the command line, `docs/command-line.md`, and a quickstart and a
  cheatsheet for Usage, Syntax, Command Line and List From Image.
- A documentation site at <https://jhauga.github.io/rhino3d-list-modeling/>,
  built from `docs/` and deployed to GitHub Pages by the workflow
  `.github/workflows/pages.yml` on every push to `main`. Its home page,
  `docs/index.md`, has "Getting Started" and a link to every page, and the
  site has a favicon, `docs/assets/favicon.ico`.
- `docs/install.md`, building the plugin and the three ways to install it,
  and `docs/development.md`, the layout of the repository and its test
  suites.

### Changed

- **Breaking.** The command line tool `listFromImage` is now
  `listModeling`. Its folder is `tools/listModeling`, its package
  `list-modeling`, its variables start with `_LIST_MODELING_` in place of
  `_LIST_FROM_IMAGE_`, and its settings are kept in a folder named
  `list-modeling` in place of `list-from-image`. Settings saved under the
  old name are still read, and the next save writes the new file. A variable
  with the old name is no longer read, and the command says so when one is
  set. After `npm link` under the old name:
  `npm uninstall -g list-from-image`, then `npm link` in
  `tools/listModeling`.
- Exit code 3 now also means that `--run` was given a list with errors, exit
  code 1 also means that a run was cancelled, and exit code 0 also means that
  a folder was made or a model was saved.
- A value an option cannot take, such as a `--timeout` that is no number, is
  reported by the job that uses it. Given together with `--help`, the help
  is printed.
- The options and the exit codes of the command are on the page
  `docs/command-line.md`; `docs/list-from-image.md` links to them.
- The site's pages no longer repeat the site's title above their own; the
  top bar carries it.
- `README.md` is a short front door: a link to the documentation site,
  "Getting Started" in four steps, a table of the site's pages, one example
  list, the roadmap and the license. The sections that left it are on the
  site.
- Links in `docs/` to the examples, the test guide and `TODO.md` go to their
  addresses on GitHub, so they also work on the site.
- `TODO.md` opens with `## Current`, the queue of the next items to work,
  keeps the work that needs a person under a heading of its own, and gives
  each roadmap section an opening paragraph and the version step its items
  earn.
- Finished items older than the newest ten are in `TODO-archive.md`, and the
  changelog entries of the first two versions are in `CHANGELOG-2026.md`.
- `.gitignore` keeps `.github/workflows/` tracked on a machine whose global
  rules ignore dotfiles.

## [0.0.0-alpha.2.1.0] - 2026-12-10

### Added

- List From Image: `listFromImage`, a Node.js command line tool in
  `tools/listFromImage` that gives pictures, drawings or model files to an AI
  command line tool and returns a list. The list is printed, or written to a
  file with `--list-file`; `--prompt` adds a description. The tool has no
  required dependency.
- Inputs: PNG, JPEG, GIF, WebP, SVG and PDF; Rhino `.3dm` models and STL and
  OBJ meshes, which are read into a written inventory with four rendered
  views; and STEP and G-code files, which are read into a summary of sizes.
  Several files are read as views of one model and give one list. Each kind
  has a size limit, and a file past its limit stops the run.
- `--ai-tool`, `--model` and `--effort` choose the AI tool, its model and its
  effort. Given without an image they are saved for later runs, and an empty
  value such as `--model=` removes one. Claude Code and GitHub Copilot CLI
  were tried on live installs; the adapters for Codex CLI and Gemini CLI are
  written from their documentation and not verified on a live install.
- `--config <folder>` reads the AI tool, model, effort, images, output and
  description from the folder's `prompt.md`. Paths in it start at the folder.
- The files are copied to a temporary folder, the AI tool is started there
  without permission to write files or run commands, and the folder is
  removed after the run. `--dry-run` prints what would be sent and calls
  nothing.
- `tools/listCheck`, a console program that reads a list with the plugin's
  parser and prints its diagnostics. `listFromImage` checks each list with it
  and sends a list with errors back for one correction; exit code 3 says that
  errors are left.
- A guide for the AI, `tools/listFromImage/prompts/guide.md`, sent with the
  syntax reference and three example lists. It holds the rules that keep a
  list buildable, such as writing the cutter that opens a hollow body before
  the inner solid.
- The `tool` test suite, part of the everyday run, which tests the tool with
  a stand-in for the AI tool, and the on-request `image` suite, which has a
  real AI tool make lists from the test images and builds them in Rhino.
- `docs/list-from-image.md`.

## [0.0.0-alpha.2.0.0] - 2026-12-06

### Added

- `# Document` block at the top of a list: `units` for numbers written
  without one, `tolerance` for the run, and `layers`, a tree of layer names
  and colors that is created before anything is built. A list may hold only a
  document block, to make layers.
- Outlines from `points`: straight lines, arcs through a point and Bezier
  curves, on any orientation, for solids, cutters, curves and revolves, with
  one side face per segment.
- `cornerRadius` rounds the corners of a rectangle or a square, all at once
  or corner by corner.
- `revolve` action: a solid of revolution from an outline around the part's
  depth axis.
- `shape: helix` with `turns` and `pitch`: a curve a pipe can follow.
- `chamferEdge`, on the pattern of `filletEdge`, with a `distance`.
- A header can hold several edge blocks, applied in the order written; a
  block that fails leaves the solid as it was and the blocks after it still
  run.
- `at` in a face group picks the loop at a coordinate.
- Edge blocks on a `select` part, which reach edges a cut made.
- `inlay` role: a part that cuts the solids it reaches and stays as its own
  object.
- `positions`: one part built at several places, owned in order and grouped.
- Unit cases, fixtures with golden baselines and in-Rhino cases for all of
  the above; example lists `examples/knob-and-spring.md` and
  `examples/bracket.md`; a unit test that parses every list example in the
  documentation.
- The progress suite grades every object of the model as exact, match, near
  or missing, writes inventories of both sides, and reports an accuracy.

### Changed

- `tests/progress.md` builds the whole module of `tests/progress.3dm` in a
  new document.
- A level 1 `# Document` header opens the document block. It used to start an
  element of an unknown type.
- A radius of `0` inside an edge by edge list skips that edge. It used to
  drop the whole select with a warning.
- When a cut with several cutters fails, the cutters are tried one at a time
  and the one that fails is named.
- A list paints the parent layers it declares; before, only the layer a part
  was built on took a color.
- Edge blocks on a `select` part are applied. They used to be ignored with a
  warning.
- The warnings about parts and pipes close to the tolerance name the
  document block's `tolerance` as a remedy.

### Fixed

- Two examples in `docs/syntax.md` referred to a group part that the list
  they continue did not define.

## [0.0.0-alpha.1.3.0] - 2026-11-21

### Added

- Steps: several actions under one header run in order on what is selected.
  `offset` makes a curve beside a selected curve, `extrude` turns selected
  closed curves into solids (a curve inside another makes a hole),
  `booleanDifference` cuts the selected solids with others, `copy` and `paste`
  duplicate the selection in place, `changeLayer` moves it to a layer and
  `delete` removes it.
- `value` property: the input a step needs, such as a distance, a layer or
  the objects to cut with.
- `select` finds objects by the header that built them, by object name or by
  layer, as a part or as a step: `select: <name>`. A container's name reaches
  everything built under it, `group:<id>` reaches a group, and `<name>[n]`
  picks one object, counting from 0.
- `deselect` and `deselectAll`.
- A misspelled action word is reported with the closest known word.
- Panel: line numbers beside the embedded list (Windows).
- Panel menu: Wrap Words, remembered between sessions, and Generate from
  Selection.
- Unit cases, fixtures with golden baselines, in-Rhino regression and UI
  cases for all of the above; example list `examples/inlaid-stripe.md`.
- An on-request test suite that compares the list in `tests/progress.md` with
  the model in `tests/progress.3dm`.

### Changed

- Two `actions` lines under one header are steps that run in order. The later
  line used to replace the earlier one.
- `select`, `deselect` and `value` are read as steps. They used to be kept as
  unknown properties.
- A `select` part no longer needs a `LayerName`: without one it selects by its
  value or by its own header name. It now finds objects of any kind; its closed
  solids are still the ones the element cuts and merges.
- "Objects changed" counts only objects that were in the model before the
  run.
- A list that selects or deselects leaves its selection showing in the
  viewport when it ends.

## [0.0.0-alpha.1.2.0] - 2026-11-01

### Added

- Headers nest to any depth. A header with deeper headers under it is a
  container at every level, and its values reach every part nested below it;
  the nearest header wins.
- Properties written directly under `# Element:` are defaults for every part
  in that element.
- An empty value (`- actions:`) clears a value set by a header above.
- Headers can be reused. Repeating a container's name continues it: lines
  under the repeat change its values from that line on. A repeated header with
  nothing under it builds its parts again. `group:<id>[*]` builds every part of
  an earlier group again, and `group:<id>[n]` the nth, counting from 0. A
  rebuilt part keeps its own values and those of the headers it was first
  written under; the headers around it fill in what those leave out.
- `shape: square`, sized by one `width` or `height`.
- `x-position`, `y-position` and `z-position` set one world coordinate of a
  part whatever its orientation.
- A negative `depth` extrudes the other way along the depth axis.
- `depth: through` on a subtract part cuts through the full extent of the
  element's kept solids.
- `select` action: the solids already on a layer become the kept solids of an
  element and are edited in place, keeping each object's id, name and
  attributes. The run summary counts objects changed this way.
- A warning when a solid that takes part in a boolean is thinner than twice
  the model's absolute tolerance, where booleans fail or come out wrong.
- A cutter that reaches none of the element's kept solids produces a warning
  and is left in the model for manual work.
- Unit cases, fixtures with golden baselines, and in-Rhino regression cases
  for all of the above; example list `examples/plate-with-feet.md`.

### Changed

- A level 4 header nests under the level 3 header above it instead of under
  the level 2 header, and group items are named after the nearest header
  above them.
- A container name written again in a later element continues the earlier
  container instead of starting a new one.
- `shape: square` was another name for `rectangle` and is now a shape of its
  own; a square given a different height warns and uses its width.
- A negative depth is no longer an error. A zero depth still is.
- An empty `position`, `offset`, `orientation` or `shape` resets to the default
  without a warning.
- Unknown properties written on a container are kept on each of its parts.
- Each kept solid is cut only by the cutters that reach it.

### Fixed

- A boolean retry no longer deepens a blind cut: it extends a cutter only at
  an end that is not inside the solid being cut.
