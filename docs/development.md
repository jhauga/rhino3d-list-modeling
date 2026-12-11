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
tools/listFromImage/          Command line tool: pictures, drawings and models in, a list out (Node.js)
tools/listCheck/              Console program that checks a list with the plugin's parser
tests/                        Unit, tool, smoke, regression and UI suites, and two that run on request
docs/                         The documentation site: install, usage, syntax, List From Image, development, roadmap and sibling compatibility
  _config.yml                 The site's title, description and theme
  _includes/                  The favicon link added to every page of the site
  index.md                    The site's home page
  assets/                     Images and other files the documentation links to
.github/workflows/pages.yml   Builds docs/ and deploys it to GitHub Pages on every push to main
examples/                     Ready-to-run lists
manifest.yml                  yak package manifest
```

## Tests

```powershell
powershell -File tests\run-tests.ps1                 # all five everyday suites
powershell -File tests\run-tests.ps1 -Suite unit     # fast, no Rhino needed
powershell -File tests\run-tests.ps1 -Suite tool     # the List From Image tool, no Rhino and no AI
```

The unit suite runs the syntax layer through xUnit without Rhino. The tool
suite runs the List From Image tool's own tests with `node --test`, with a
stand-in for the AI tool, and needs Node.js 20 or later. The smoke,
regression and UI suites run inside Rhino: the runner builds the plugin, starts
Rhino with the freshly built binary, and reads the report it writes. The UI
suite drives the panel by control id, click and keystroke, the way a Playwright
test drives a page.

Two more suites run only when they are named. `progress` grades the list in
`tests/progress.md` against the model it is meant to build. `image` has a
real AI tool make lists from the test images, which costs usage, and builds
them in Rhino. See
[tests/README.md](https://github.com/jhauga/rhino3d-list-modeling/blob/main/tests/README.md)
for the layout, the golden file workflow and the two checks that have to be
done by hand.
