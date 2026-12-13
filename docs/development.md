# Development

How the repository is laid out, and how its test suites run.

## Project Structure

```text
src/ListModeling/             Plugin source (RhinoCommon, Eto panel)
  Core/Syntax/                Parser, writer, units and colors (no Rhino dependency)
  Core/Runtime/               Geometry builder and list runner
  Core/Generate/              List generation from a selection
  Commands/                   ListModeling and ListModelingPanel commands
  Views/                      Eto panel with the embedded list editor
  ListModelingScriptObject.cs Object returned by GetPlugInObject
tools/listModeling/           Command line tool (Node.js): a list from a picture, a model from a list, a new config folder
  rhino/run_list.py           The script that builds a list inside Rhino for --run
tools/listCheck/              Console program that checks a list with the plugin's parser
tests/                        Unit, tool, smoke, regression, UI and run suites, and two that run on request
docs/                         The documentation site: install, usage, syntax, command line, List From Image, development, roadmap and sibling compatibility
  _config.yml                 The site's title, description and theme
  _layouts/default.html       The page layout: the theme's own, with the top bar in it
  _includes/                  The top bar, and what is added to the head of every page
  _data/navigation.yml        The links of the top bar; a new page is one more entry
  index.md                    The site's home page
  *_quickstart.md             The short way into a feature page, steps only
  *_cheatsheet.md             The reminder for a feature page, tables only
  assets/                     Images, the top bar's stylesheet and other files the site links to
.github/workflows/pages.yml   Builds docs/ and deploys it to GitHub Pages on every push to main
examples/                     Ready-to-run lists
manifest.yml                  yak package manifest
```

## Tests

```powershell
powershell -File tests\run-tests.ps1                 # all six everyday suites
powershell -File tests\run-tests.ps1 -Suite unit     # fast, no Rhino needed
powershell -File tests\run-tests.ps1 -Suite tool     # the command line tool, no Rhino and no AI
powershell -File tests\run-tests.ps1 -Suite run      # listModeling --run in a Rhino it starts and closes
```

The unit suite runs the syntax layer through xUnit without Rhino. The tool
suite runs the command line tool's own tests with `node --test`, with a
stand-in for the AI tool and one for Rhino, and needs Node.js 20 or later. The
smoke, regression and UI suites run inside Rhino: the runner builds the plugin,
starts Rhino with the freshly built binary, and reads the report it writes. The
UI suite drives the panel by control id, click and keystroke, the way a
Playwright test drives a page. The run suite calls `listModeling --run` for
real: the command starts a Rhino of its own, the plugin builds an example list
in a new model, and the model is saved under `tests/artifacts/`.

Two more suites run only when they are named. `progress` grades the list in
`tests/progress.md` against the model it is meant to build. `image` has a
real AI tool make lists from the test images, which costs usage, and builds
them in Rhino. See
[tests/README.md](https://github.com/jhauga/rhino3d-list-modeling/blob/main/tests/README.md)
for the layout, the golden file workflow and the two checks that have to be
done by hand.
