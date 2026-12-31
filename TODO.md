# List Modeling for Rhino TODO

Task-level tracking for the List Modeling plugin and its tools. Higher-level
direction lives in [docs/roadmap.md](docs/roadmap.md). `## Current` is the
queue of the next run, the section after it holds the work only a person can
do, the sections that follow are the roadmap by area, each with the version
step its items earn, and `## Complete` keeps the newest finished items, with
the earlier ones in [TODO-archive.md](TODO-archive.md).

## Current

The work queued for the next run. Each item was moved here from the section
its nested `From:` line names, and is filed under `## Complete` once it is
done.

- [ ] Verify the documentation site deployed
  - From: version.control = null
- [ ] Accept `diameter` as an alternative to `radius` for circles
  - From: Improvements
- [ ] Circle parts written with differing height and width warn; `radius` avoids it, a `diameter` form does not exist yet
  - From: Found Issues
- [ ] Suggest the closest element type when one is misspelled (`Boolen` for `Boolean`)
  - From: Improvements
- [ ] Suggest the closest word for a misspelled property (action words have it)
  - From: Improvements

## User Only - Work That Needs a Person

What a test cannot reach from inside a running script, the routes that prompt,
and work that needs an account, another machine or a decision. No automated
run works these items, checks them off or counts them. "Manual checks" in
[tests/README.md](tests/README.md#manual-checks) says why undo and the file
pickers cannot be scripted.

- [ ] Verify the `Import` route on a millimeter document
- [ ] Compare the fillet, pipe and groove fixtures by eye with the models in `.support/3d-examples/`
- [ ] Compare the global properties fixture by eye with the board in `tests/progress.3dm` (the board there sits at other heights, so compare topology only)
- [ ] Verify by hand that one undo restores a solid edited through `select`
- [ ] Verify the `Steps` route end to end, including the `Command` and `Input` follow-ups for BooleanDifference
- [ ] Verify one undo step per run by hand (undo is a no-op inside the test harness)
- [ ] Verify the three file pickers by hand (Load List, Export, Import)
- [ ] Verify the embedded list saves into the `.3dm` and restores when the file reopens
- [ ] Record verification results in the roadmap
- [ ] Check the panel's line numbers by eye: scrolled, wrapped, docked narrow and floating wide, and in Rhino's dark mode
- [ ] Verify by hand that one undo restores the model after a list with steps
- [ ] Look over the module built from `tests/progress.md` beside `tests/progress.3dm` by eye
- [ ] Decide where the plated holes live: the model keeps them on `Default` while its `annulars` layer is empty, and the list follows the model
- [ ] Look over the list the `image` suite made from its hand drawn sketch beside the sketch, in Rhino (`-Suite image -Case ideation -SkipGenerate` builds it again)
- [ ] Try `listModeling` with Codex CLI and with Gemini CLI on a machine where they are installed and signed in, and `--model` and `--effort` with GitHub Copilot CLI
- [ ] Check the Save As offer by hand: run a list that has `FileName` from the panel in a model with another name, answer Yes and see the name filled in in the Save As window, then answer No and see that nothing changes
- [ ] Try `listModeling --run` in a terminal by hand: the question for a list without `FileName`, the answer `I`, and the question for a model that exists
- [ ] Look at the site's top bar on a narrow window and on a phone
- [ ] Try the Save As offer on Rhino for Mac, where the name goes to the clipboard
- [ ] Verify and polish behavior on Rhino for Mac
  - From: Improvements
- [ ] Panel: line numbers on Rhino for Mac
  - From: Improvements
- [ ] Try a `.webp` picture with an AI tool; the format is accepted but untried
  - From: List From Image
- [ ] Try the STEP and G-code summaries on files written by CAD and slicer programs; so far only small samples written by hand
  - From: List From Image
- [ ] Build a yak package and smoke-test it on the package test server
  - From: Packaging and Release
- [ ] Confirm the inferred `rh8` distribution tag and install the package on a clean Rhino 8
  - From: Packaging and Release
- [ ] Coordinate the sibling `rhino3d-markdown-notes` export feature against docs/compatibility.md
  - From: Packaging and Release
- [ ] Try the build of 0.0.0-alpha.3.7.0 on the branch `main`, then commit, push and release it
- [ ] Run `listModeling --resolve` in your own example folder with its new report (`do: 3d-printing`, `status: reset`: nothing earlier is there to archive; three size steps), then run the script it writes and check the printed fits by hand
- [ ] Try the `.sh` script a resolve run writes on Linux or macOS; only Git Bash on Windows has run one
- [ ] At the end of a resolve run, double-click a linked part of the assembly in the new Rhino and check that it opens with no "File type not supported" window
- [ ] Paste the housing list of the electronics example into housing.3dm (select all, delete, Submit List) and check that the front shell comes in from `housing-kept/`
- [ ] Retry entry 5 of the electronics example (the slide switch) with notes in its resolution.md, such as `retry: true` and a `do:` that keeps every copper pad at least 0.002 in thick, and check its lists by pasting them
- [ ] Rebuild one part from the list a resolve run wrote (open it, select all, delete, run the list) and check it against the record's built model
- [ ] Run the reset report of the electronics example with the real AI (in a copy of the ported example, `listModeling --resolve <copy> --repair-rounds 2`) and print the housing, the mount and the TPU cover; check the fits by hand
- [ ] Watch a run where the AI carries an object by a frozen copy, and judge whether the copy is good enough
- [ ] Decide whether a resolve run should rebuild the part files itself on request, now that lists are checked
- [ ] Try `listModeling --assemble` with a real AI tool, once for each `type` (`tests/listModeling/configFiles/assemble-model`, `assemble-assembly` and `assemble-both`), and build the three lists in Rhino
- [ ] Look at an imported part beside its file in Rhino: the size, the place of its center, each `orientation`, and `rotation`
- [ ] Verify by hand that one undo takes back a run that imported files, with the blocks it made
- [ ] Look at the site's top bar with ten links, on a wide and on a narrow window, once the pages are pushed
- [ ] Try `process: fdm` with a real AI tool on `ideation` and `assemble-model`, and build the two lists in Rhino
- [ ] Print the fit coupon (`examples/fit-coupon.md`) in PLA and PETG and write down which hole gives the snug, removable and sliding fits; change `tools/listModeling/prompts/fit.md` and the skill together if the numbers move
- [ ] Run the three evals of the modeling skill (`.claude/skills/rhino3d-modeling/evals/`) with and without the skill, and keep the report
- [ ] Decide after a try: whether `--process` stays beside the `process` line, whether the fit text goes with every Assemble run of `type: model` and `both`, whether a run without a process uses the FDM sizes, and whether the fit text wins over the 0.2 mm of `prompts/assemble.md`
- [ ] Try `listModeling --resolve` with a real AI tool on a real assembly, in a copy of its folder such as the one ported into `tests/resolve/ported/` (ignored, so it is only on the machine it was ported on): `--dry-run` first, then without, with the AI tool, model and effort of your choice. Each entry is one call or more; a list call with `opus5.5` at `extra` cost about one dollar and took six to nine minutes. Look at the lists it writes beside the models it built to check them in `resolved/<stamp>/built/`, and read `resolved/<stamp>/resolution.md`
- [ ] Do by hand the steps a resolve run leaves for a person, such as building a new part from its list or pressing in heat-set inserts
- [ ] Press Ctrl+C once while a resolve run's Rhino works (not while the AI tool works) and check that Rhino lets go of the run
- [ ] Run a resolve report again with Claude Code and watch the waiting lines: the thinking tokens should grow, and each request Claude Code makes again should have its own line
- [ ] Look at the three GIFs on the site (Resolve, List From Image, Assemble), and replace any with your own
- [ ] Decide after a try: whether an entry that fails should stop the run, whether the time limit of a resolve run stays `none`, and whether the `resolve` suite belongs in the everyday run
- [ ] Retry an entry of a real resolve run with notes in its resolution.md (retry: true, do:, a history with pictures), and check that the AI used them
- [ ] Mark an entry user-resolved: true in a record and check that the report marks it resolved by hand
- [ ] Read the ported 3d-printing skill and the new changing-solids reference, and correct anything that does not match your way of working
- [ ] Change the line of your own report that names a thread plug-in, now that runs follow the 3d-printing skill
- [ ] Look at a model built from `examples/lamp-base.md` in the Rendered view: the steel, the red plastic and the clear lens
- [ ] Verify by hand that one undo after a run takes the materials the run made away with everything else
- [ ] Try `create-materials: true` with a real AI tool on a picture of your own, and say whether the materials it chooses are the ones you would choose
- [ ] Try `create-materials: true` in an assembly report with a real AI tool, on a part that has render materials and on one that has none, and check that the lists keep the first and give the second one that suits it
- [ ] Look at a part placed with `Import` beside its file: the placed part shows the materials of its file, and a `set-material` on the `Import` changes nothing you can see
- [ ] Save a model with a material that nothing uses from Rhino's own window and open it again: a scripted save drops such a material, and a save by hand was not tried
- [ ] Load a `.rmtl` file that carries a picture (a texture) through a list's `materials` tree; only files without one were tried
- [ ] Decide after a try: whether a prompt without `create-materials` should carry the line "Materials: none", and whether a resolve run should leave it out when a starting list has materials (it does now, so those materials are kept)

## Found Issues

Known rough edges observed in the current build.

Next version: patch.

- [ ] The Assembly Report feature (`--resolve`) is a work in progress: a run on a real assembly takes hours, some entries cannot be done, and some lists give parts that do not fit as asked; remove the WIP notes from the docs once a live run gives parts that fit
- [ ] GenerateFromSelection describes outer extents only; holes and other subtracted features are not written as `subtract` parts
- [ ] Ellipse detection in GenerateFromSelection assumes the ellipse axes line up with the width and height axes
- [ ] Rectangles are detected by bounding box only, so a rotated rectangle is written as its enclosing box
- [ ] A `LayerName` on an existing layer never updates that layer's color, even when the list gives one
- [ ] RhinoCommon 8.0.23304.9001 restores through the net48 fallback (NU1701 suppressed); evaluate a newer package with a proper net8.0 lib
- [ ] Six solder pieces of the progress model are sculpted surfaces; the list builds stand-ins, so the progress suite reports 95.2% (120 of 126: 112 exact, 8 match, 6 near)
- [ ] Lists the plugin writes round numbers to four decimals, so a value such as `0.0023432` is written back as `0.0023`
- [ ] A part in a surface element (`Loft`, ...) is still asked for a depth, although only its profile is built
- [ ] A `BooleanUnion` leaves the coplanar faces of the merged solids as separate faces
- [ ] A cutter that lies wholly inside the solid it should cut, such as the inner solid of a closed hollow body written before the opening that leads into it, cuts nothing; with other cutters in the element the run gives no warning and the part comes out solid
- [ ] An object that is hidden by itself in a Rhino model comes along when the model is imported: a link does not carry that state, so the object is in the block and moves the center the file is placed by; only an object on a hidden layer is left out
- [ ] Assemble measures a Rhino model that has blocks in it without what the blocks hold, so the AI is told a box that is too small, while the plugin places the file by its whole box
- [ ] The shapes inside the block of an imported STEP file lie on the layer that was current when the list ran, not on the layer of the part that imports the file
- [ ] The UI case "the line numbers stand level with their lines when scrolled and wrapped" fails now and then in a run of every suite (`expected [1, 2, 3], got [1, 2]`: line 3 is out of view), and mostly passes when the `ui` suite runs alone; on 2026-12-19 it failed alone too, with another Rhino open
- [ ] A model that `listModeling --run` builds keeps the units and the absolute tolerance of the start template (inches, 0.01 on the test machine), whatever the list's `units` and `tolerance` say: the plugin only scales a list's numbers into the document's units. A resolve run judges overlaps at that tolerance, so in the `nested` size kit a sleeve that grips its shell by 0.1 mm (0.0039 in) is "no overlap" in the place check, while its declared fit measures -0.1 mm. `--run --into` keeps the old model's units and tolerance
- [ ] A resolve prompt never holds the lists of the parts an entry does not change (`other_lists`): the survey measures only the parts the entry may change, so there is nothing to stage
- [ ] A resolve dry run names every list an entry may write in order, so a new part beside a master of the same file name is shown as `cover-1.md`, while a real run that writes only the new part's list names it `cover.md`
- [ ] A rounded rectangle (`cornerRadius`) extruded as thick as the model's absolute tolerance does not build near z 0 ("could not build a closed solid"), in either orientation: a pad 0.0575 x 0.1365 in with corners of 0.01464, 0.001 thick at tolerance 0.001, fails at z 0 and 0.001 and builds at z 0.062 and 0.5, at z 0 when 0.01 thick, and at z 0 with square corners. A resolve run of the electronics example failed its slide switch entry on it four times
- [ ] Placing every part of the electronics example together takes Rhino about 17 minutes (seven parts, with component models of up to 69 MB), and a try of an entry that may move parts does it once, with the baseline once more for the entry; measure fewer points, or skip pairs whose boxes lie apart. A size step measures only its own pairs (40 to 93 seconds a placement on the ported example), and its two placements, before and after, are still most of its time
- [ ] A resolve prompt gives each placed part the box of everything in its file, while an `Import` centers a part on the box of its solids and surfaces, so the AI cannot work out the exact center: in a run of the electronics example the assembly list put the LCD 0.05 in to the right of where it was, and an earlier try put the buck converter into the ESP32. Give the center an `Import` uses in the assembly section
- [ ] Pasting an assembly list into the assembly after deleting everything leaves the old linked block definitions, so the new ones are named `lcd.3dm (2)` and so on (the docs say to run `Purge`); have the list replace a definition of the same file
- [ ] A resolve run offers no frozen copy for an object that the starting list does not build when the part has many of it under one layer and name, such as the 96 connectors of a prototype board or the four BoltGen screws of the example's mount, so the AI has to draw every one again or name them as left out
- [ ] A material file that is well formed and of a known kind, and that Rhino still cannot load, opens Rhino's error box, which waits for a person; the runner reads a `.rmtl` first and refuses what is not a material file, and no call was found that loads one without that box
- [ ] A written list drops a `set-material` that a header above gives to a select part or to an `Import` read as solids: written under the part's own header the line would be read as a step
- [ ] In an element with a `union` part, every kept solid takes the first part's material, as it takes that part's layer and name
- [ ] A peg in a through hole counts as only partly inside the part around it (lid around knob 0.36 in the `side-by-side` size kit): of the rays from its side, those along its axis miss. The size order still comes out right there, by volume; a deep peg in a shallow plate could be sized before the plate

## Improvements

Changes that make what the plugin already does more complete or easier to use:
the syntax, the Steps route, GenerateFromSelection and the panel.

Next version: minor.

- [ ] Optional `anchor` property (`center`, `corner`) so a position can name a corner instead of the center
- [ ] Accept unit suffixes in the Steps prompts
- [ ] Steps route: prompts for `filletEdge` blocks and for pipes along a curve
- [ ] GenerateFromSelection: recognize fillets and pipes instead of writing their outer box
- [ ] Steps route: option to pick the position in the viewport instead of typing it
- [ ] Panel: syntax highlighting or at least a monospace theme that follows Rhino's dark mode
- [ ] Panel: run only the selected text of the embedded list
- [ ] Options page (default units, popup on or off, temp folder) persisted through PlugIn.Settings
- [ ] An `inherit` value that drops a header's own value so the header above it shows through (an empty value resets to the default instead)
- [ ] Group selectors with lists, ranges and counting from the end: `[0, 2]`, `[1-3]`, `[-1]`
- [ ] Written lists keep containers, repeated headers and group references instead of writing every part out in full, so a target that names a container still finds it in a written list
- [ ] `select` across the sublayers of a layer
- [ ] `select, subtract` and `select, union`, and `select` in `BooleanUnion` elements
- [ ] GenerateFromSelection writes `square` for equal sides and `depth: through` for holes that pass all the way through
- [ ] Steps route: prompts for `square`, world coordinates, `through` and `select`
- [ ] Panel: show where each value of a part comes from (its definition, the place it is rebuilt in, the element)
- [ ] Tune the thin-part warning (now under twice the model tolerance) against more models, and say which size of the part it means
- [ ] More steps: `booleanUnion`, `move`, `rotate`, `mirror`, `scale`
- [ ] `select: current` to start from what is selected in the viewport
- [ ] `extrude` as a step on open curves, giving surfaces
- [ ] Panel: follow the editor's scrolling through an event instead of a timer
- [ ] Panel: jump to the line a warning or error names
- [ ] GenerateFromSelection and the Steps route for sequences
- [ ] Steps route prompts and GenerateFromSelection for outlines, revolve, helix, chamfers, inlays and positions
- [ ] Open outlines for curve parts (`closed: no`)
- [ ] A start angle for a helix and an angle for a partial revolve
- [ ] An arc by center and radius in `points`; `cornerRadius` on outlines from points
- [ ] Edge blocks on pipes and revolved parts
- [ ] An import as a cutter or as part of a union (`subtract`, `union` with `Import`)
- [ ] Linked blocks for mesh and STEP files, so a changed file shows without a new run
- [ ] A unit for one mesh file (`importUnits: mm`), for a list in other units
- [ ] Pick layers or named objects of an imported model, instead of the whole file
- [ ] `scale` and `mirror` for an import
- [ ] `GenerateFromSelection` writes `Import` for a block instance that a list placed
- [ ] GenerateFromSelection writes the render materials of its objects and layers: a `materials` tree, `LayerMaterial` and `set-material`
- [ ] Steps route: a prompt for a layer's material
- [ ] A material for a layer of the `layers` tree of the document block

## New Ideas

New syntax and new ways of working that the plugin does not have yet.

Next version: minor.

- [ ] Surface elements: `Loft` from parts at increasing `offset`, then `Sweep1`, `Sweep2`, `Patch`, `Cap` (solids of revolution exist as the `revolve` action)
- [ ] `blendEdge` blocks on the `filletEdge` pattern
- [ ] `select: all` in a `filletEdge` block for every edge of the part
- [ ] `rotation` for every part, and `mirror`; an import has `rotation` already
- [ ] Repeat syntax for patterns (`repeat: 4 along x every 10mm`); `positions` lists places one by one today
- [ ] Variables at the top of a list (`$thickness = 3mm`) reused in parts
- [ ] JSON and XML list formats behind the same document model
- [ ] Watch a list file and rerun on save
- [ ] Positions measured from a selected solid (`z-position: top` of the solid being cut), so pockets follow the solid instead of a typed number
- [ ] Template headers that only hold values and are never built themselves, made to be reused
- [ ] A group reference with a transform (`mirror: z`, `move: 0, 0, 1`) to place a copy of a group, such as the same pads on the other face
- [ ] `include:` another list file so shared definitions live in one place (`Import` brings a list in as a block, not its definitions)
- [ ] Partial through cuts: `depth: through-first` (stop at the first solid) and `depth: to <part>`
- [ ] A `command` step that runs any Rhino command with typed input, for what the syntax does not cover
- [ ] `as: <name>` on a step, to name what it makes
- [ ] Steps on a group reference, so one sequence runs for each part of a group
- [ ] A dry run that lists what each step would select and change
- [ ] `mirror` for a part or a group, so one half of a symmetric model is written once
- [ ] Non-uniform `scale` and a rail revolve, for sculpted parts
- [ ] A report of the parts that run into each other after an assembly list ran
- [ ] `position` of an import measured from another import (`on: Shelf`, `beside: Bracket`), so an assembly needs fewer typed numbers
- [ ] A `clearance` property that grows a cutter by a gap on each side, so a fit is written once (`clearance: 0.2mm`)
- [ ] A teardrop shape for holes that run along the width or height axis
- [ ] Textures in a material that a list makes from values (a picture for the color, a bump)
- [ ] Material kinds other than Physically Based made from values (Plastic, Metal, Glass, Paint)

## List From Image

Work on the `listModeling` command line tool in `tools/listModeling`: List
From Image, the job that writes the first draft of a list from a picture or a
model file, Assemble, which writes a list from the parts of an assembly,
Resolve, which carries out changes to an assembly from a report, and the jobs
beside them, `--run` and `--new`.

Next version: minor.

- [ ] A panel button and a command that run `listModeling` from inside Rhino
- [ ] A second look by the AI at a picture of what its list built, so a part that parses but builds wrong is caught before a person sees it
- [ ] Views of a `.3dm` rendered by Rhino itself when it is installed, for exact outlines
- [ ] Call a provider's API directly, for machines with no AI command line tool
- [ ] A `prompt.md` that names several models, one list each
- [ ] Bundle the syntax reference so the tool can be published to npm
- [ ] `.3mf`, `.3ds`, `.dxf`, `.dwg` and `.iges` inputs
- [ ] Photos of real objects as a supported case
- [ ] Try turning PDF pages into pictures with `pdftoppm` and with ImageMagick and Ghostscript; so far tested with stand-ins only
- [ ] Teach the guide when steps are worth using; it names part actions only, while one of the examples sent with it uses a step
- [ ] `--run` straight after a list is made from a picture, in one call
- [ ] `--run` on Rhino for Mac; the arguments for it are written and untried
- [ ] `--run` into a model that is open, or from a template that is named
- [ ] Answers on the command line for a call with nobody at the terminal (`--yes`, `--overwrite`)
- [ ] `--new` that copies the named pictures into `img`
- [ ] `**` and a wildcard in a folder part of an image path
- [ ] A pattern for `--config` itself, to run several config folders in one call
- [ ] Assemble: `--sketch` and `--type` on the command line
- [ ] Assemble: `--new` for an assembly, with `parts` and `sketch` folders and `assemble: true`
- [ ] Assemble: measure a list part in Rhino before the AI call, so its box is a number and not an estimate
- [ ] Assemble: the exact box of a STEP part; the summary reads points today
- [ ] Assemble: one list file for each part that is only a picture, imported by the main list
- [ ] Assemble: a second call that looks at the built assembly and moves the parts that sit wrong
- [ ] Assemble: teach the assemble texts from real runs; they were written without one
- [ ] Assemble: `type: both` that writes the new part as a list file of its own and imports it, so the part can be used again
- [ ] `--run` for several lists in one call, and for a pattern (`lists/*.md`)
- [ ] `--run` that saves a picture of what was built, for a check without opening Rhino
- [ ] `--new` with a template of the person's own (`--from <folder>`)
- [ ] Stop reading the settings folder of the old name `list-from-image`, once a release note has said so
- [ ] A second fit text for machined parts (`process: machined`), from ISO 286 hole and shaft fits
- [ ] Resolve: a short inventory for a part that an entry neither starts in nor names; an entry whose affected parts are `unknown` sends every listed object of every part, about 122,000 characters for an assembly of seven parts, most of it the objects of three bought components
- [ ] Resolve: zoom the views of the assembly to the master and the affected parts; one long wire in an assembly makes everything else small in them
- [ ] `--run`: give the model it makes the `tolerance` of its list; the model keeps the tolerance of its template, which a resolve run reads later
- [ ] With `claude`, name each file in a prompt by its name alone; the prompt gives the full path in the temporary folder, which on Windows holds the user name, and the AI tool is started in that folder already
- [ ] Resolve: carry out one entry of a report (`--entry <n>`)
- [ ] Resolve: show each script and ask before it runs (`--review`)
- [ ] Resolve: send the modeling skill's reference on Rhino objects and commands with the prompt
- [ ] Resolve: change a part that was built from a list by changing its list, so the list and the model stay one
- [ ] Resolve: one command that copies an assembly and its linked parts into a folder and points the links at the copies
- [ ] Resolve: try the texts the AI gets with a real AI tool and teach them from what its scripts get wrong; they were written without one
- [ ] Assemble: tell the AI the render materials of each part that is a Rhino model; the summary of a model names layers and colors today
- [ ] Resolve: compare the render materials of a built list with those of its part; with `create-materials` the checks still measure shapes only
- [ ] Teach `prompts/materials.md` from real runs; it was written without one

## Documentation

Pages, guides and graphics still to make. The items here carry no version
weight, so the section has no version line: each one is queued with
`- From: version.control = null`.

- [ ] Add a screenshot of the panel and the Steps prompts to docs/usage.md
- [ ] Write docs/architecture.md (syntax layer without Rhino dependency, runner, generator, and how definitions, repeats and group references resolve, and how steps, targets and ownership work)
- [ ] Document the `.3dm` persistence format (ArchivableDictionary layout and versioning rules)
- [ ] Add a troubleshooting/FAQ doc (boolean failed, layer color not applied, nothing built)
- [ ] Write a release checklist for the yak pipeline (test server first, immutable version discipline)
- [ ] Add CONTRIBUTING.md with build, test, and style notes
- [ ] Draw the logo and the icon as SVG sources in docs/assets/, and export the icon and the favicon from them
- [ ] A "skip to content" link in the site's top bar, so a keyboard reaches the page without passing every link
- [ ] A picture of an assembly made by a list, for docs/assemble.md, in docs/assets/
- [ ] Quickstart and cheatsheet pages for Install and for Development

## Testing

The syntax layer has no Rhino dependency and can be tested with plain .NET.
The items here carry no version weight, so the section has no version line:
each one is queued with `- From: version.control = null`.

### Improve Tests

- [ ] Run all six everyday suites in CI (GitHub Actions); the in-Rhino suites and the run suite need a runner with Rhino installed, and the tool suite needs Node.js
- [ ] Add a millimeter template run so unit conversion is covered in both directions
- [ ] Report timings per case so a slow suite is visible
- [ ] Capture the panel alone rather than the whole Rhino window in the UI screenshot
- [ ] A test that a quickstart and a cheatsheet name no option or property their full page does not have

### New Tests

- [ ] Boolean retry and fallback paths: a difference that fails on the first try, and one that fails on both; the cutter that misses its solid no longer reaches either
- [ ] `select` on a locked, a hidden and a mesh object (all skipped), and a list that edits a selected solid run twice
- [ ] Millimeter run of the global properties fixture
- [ ] Steps route driven through scripted command input, if the prompts can be fed from a macro
- [ ] Persistence: write a `.3dm`, reopen it headless, and assert the embedded list came back
- [ ] Grouped parts that survive a run land in a Rhino group with the right name
- [ ] Large list performance, for example five hundred parts in one element
- [ ] `offset` on the front and right orientations, and an offset that comes back as several curves
- [ ] Steps on locked and hidden objects (not found), and a list with steps run twice
- [ ] Line numbers after a change of font size or display scaling
- [ ] A millimeter run of the progress list
- [ ] Verify `GenerateFromSelection` on meshes and on rotated geometry
- [ ] The Save As window driven by UI automation, so the name in its box is tested and not only seen
- [ ] The on-request `image` suite with `create-materials: true`: a live case whose list is checked for its materials and built
- [ ] A resolve survey, in a real Rhino, of a part with a render material that is not Physically Based; only the stand-in for Rhino answers one today
- [ ] A linked model that changes on disk between two runs of a list
- [ ] An import in a millimeter model and in an inch model, for every kind of file
- [ ] The on-request `image` suite for an assembly: the three live cases, checked and built
- [ ] `--new`, `--run` and the image patterns on a path with spaces and on another drive

## Packaging and Release

The steps from a built plugin to a published package and a release. The items
here carry no version weight, so the section has no version line: each one is
queued with `- From: version.control = null`.

- [ ] Attach the built plugin to each GitHub release, so Getting Started can start from a download

## Complete

> 24 earlier items in `TODO-archive.md`, newest last.

- [x] Fixtures, goldens and in-Rhino cases for fillets, pipes, nested layers, arithmetic and action sequences
  - From: Testing `->` Done
- [x] Fixtures, goldens and in-Rhino cases for nested containers, reused headers, group references, world coordinates, squares, through cuts and select
  - From: Testing `->` Done
- [x] Fixtures, goldens and in-Rhino cases for steps, targets and selections, and UI cases for the menu items, Wrap Words and line numbers
  - From: Testing `->` Done
- [x] An on-request `progress` suite that compares `tests/progress.md` with `tests/progress.3dm`
  - From: Testing `->` Done
- [x] Fixtures, goldens and in-Rhino cases for the document block, outlines, rounded corners, revolves, helixes, edge blocks, inlays, positions and the one cutter at a time fallback; a unit test that parses every list example in the docs
  - From: Testing `->` Done
- [x] The progress suite grades every object (exact, match, near, missing, extra), measures volumes again on meshes when the breps disagree, and reports an accuracy
  - From: Testing `->` Done
- [x] A `tool` suite for the List From Image tool: `node --test` with a stand-in for the AI tool, part of the everyday run
  - From: Testing `->` Done
- [x] An on-request `image` suite that has a real AI tool make lists from the test images, checks them with the parser and builds them in Rhino
  - From: Testing `->` Done
- [x] Add a LICENSE file (MIT)
  - From: Packaging and Release
- [x] Push the repository to a GitHub remote
  - From: Packaging and Release
- [x] The modeling skill `rhino3d-modeling` tracked in the repository, with its fit calculator exporting its numbers
  - From: List From Image
- [x] `process` in `prompt.md` and `--process`: `fdm`, `resin` or `none`
  - From: List From Image
- [x] The fit text for the AI (`prompts/fit.md`), sent with Assemble `model` and `both` and with any run that names a process; a test keeps its numbers equal to the skill's
  - From: List From Image
- [x] `examples/fit-coupon.md`: a fit test coupon, with golden files
  - From: List From Image
- [x] `--resolve`: a report of changes to an assembly carried out in Rhino, with one script by the AI for each entry, repair rounds, a backup of each changed part, a record of the run and a marker in the report
  - From: List From Image
- [x] `--assembly-report`: a prefilled `assembly-report.md`
  - From: List From Image
- [x] The guard for the scripts of a resolve run, and the checks after a script: valid objects, closed solids, loose edges, units, and models that were only read
  - From: List From Image
- [x] `prompts/resolve.md`: what the AI is told about writing a script for a resolve run
  - From: List From Image
- [x] An on-request `resolve` suite: stand-in parts of an electronics assembly built from lists, a report of six changes resolved in Rhino with scripts kept in the repository, and a checker of what the run left
  - From: Testing `->` Done
- [x] The Resolve page with a quickstart and a cheatsheet, and GIFs on the Resolve, List From Image and Assemble pages
  - From: Documentation
