# Usage - Cheatsheet

Most needed first. Full version: [Usage](usage.md). First time here: the
[quickstart](usage_quickstart.md).

## Commands in Rhino

| Type | What it does |
| --- | --- |
| `ListModelingPanel` | Toggles the panel. |
| `ListModeling`, then `I` | `Import`: pick a `.txt` or `.md` list and run it. |
| `ListModeling`, then `S` | `Steps`: build a list one prompt at a time, then run it. |
| `ListModeling`, then `G` | `GenerateFromSelection`: write the list of the selected objects. |

Scripted, with no popup and no offer to save:

```text
-ListModeling Import "C:\Projects\sample\lists\bracket.md"
```

## The panel

| Control | What it does |
| --- | --- |
| **Load List** | Picks a file and runs it immediately. |
| **Embedded List** | A text editor. Its content is saved inside the `.3dm`. |
| **Submit List** | Runs the editor text. |
| **≡** > **Generate from Selection** | Appends the list of the selected objects. |
| **≡** > **Export List to File** | Saves the editor text as `.md` or `.txt`. |
| **≡** > **Import File to Embedded List** | Replaces the editor text with a file, without running it. |
| **≡** > **Wrap Words** | Wraps long lines. Remembered between sessions. |

## After a run

| Fact | Detail |
| --- | --- |
| Popup | `Script called from 'List Modeling' is complete`, the object count, warnings and errors. |
| Undo | One run is one undo step, named after the list source. |
| Object names | Each object carries its part name. |
| Layers | Made on demand with the given color. Existing layers are reused and keep their color. |
| Groups | Grouped parts that survive are put in a Rhino group named after the group identifier. |
| Tolerance and units | A `# Document` block never changes the document's own tolerance or units. |

## A list that names its model

| Situation | What happens |
| --- | --- |
| The list has `FileName`, a person runs it, the open model is another file | A Yes/No popup offers Save As. Yes opens the Save As window with the name filled in. |
| The open model already has that name | Nothing is offered. |
| The run had errors | Nothing is offered. |
| A script runs the list | One line on the command line; nothing is asked. |

## A list that imports files

| How the list is run | A relative `Import` path starts at |
| --- | --- |
| The `Import` route, **Load List**, `RunFile(path)`, `listModeling --run` | The folder of the list file |
| **Submit List**, `RunText(text)` | The folder of the open model. In a model that was never saved it is an error. |

| In the model | Detail |
| --- | --- |
| One block for each file | Named after the file. Its description starts with `List Modeling import:`. |
| One instance for each place | On the layer of its part, with the header as its object name. |
| A Rhino model | Linked. Rhino adds its layers as reference layers. |
| A mesh, a STEP file, a list | Embedded. |
| A second run | Brings the blocks up to date and adds no second block. |

## Scripting

```python
import rhinoscriptsyntax as rs

lm = rs.GetPlugInObject("ListModeling")
ok = lm.RunFile(r"C:\Projects\sample\lists\bracket.md")
```

| Member | Purpose |
| --- | --- |
| `RunFile(path)` | Parse and run a list file. `True` when no errors occurred. |
| `RunText(text)` | Parse and run list text. |
| `LastSummary` | Details of the most recent run. |
| `LastFileName` | The model the last list names with `FileName`, or an empty string. |
| `SaveModelAs(path)` | Save the active document under a new name, as Save As does. |
| `GenerateFromSelection()` | List text describing the selection. |
| `GetEmbeddedList()` / `SetEmbeddedList(text)` | Read or replace the embedded list. |
| `SuppressPopups` | `True` stops the panel's completion popup; set it back afterwards. |
| `Version` | Plugin version string. |

## From a terminal

| Type | What it does |
| --- | --- |
| `node tools/listModeling --run <list-file>` | Starts Rhino, builds the list in a new model, saves the model. See [Command Line](command-line.md). |
| `node tools/listModeling <picture>` | Writes a first draft of a list from a picture. See [List From Image](list-from-image.md). |
| `node tools/listModeling --assemble <folder>` | Writes a list from the parts of an assembly. See [Assemble](assemble.md). |

## Limits worth remembering

- `GenerateFromSelection` describes outer extents only: no holes, fillets or
  pipes.
- The Steps route reads numbers in model units only.
- Running a list that edits selected solids a second time edits them again.
- An import is placed as it is: it does not cut, and it is not merged,
  mirrored or scaled.
- Line numbers in the panel are shown on Rhino for Windows only.
