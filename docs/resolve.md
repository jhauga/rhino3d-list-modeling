<!-- explain-like-i-am-5 -->
# Resolve

![Six changes from a report carried out on an assembly of stand-in parts: for each change its words, the part before, and the part after with what changed in orange](assets/resolve.gif)

Resolve carries out changes to an assembly (several parts that are put
together in one Rhino model). You write the changes down in a short report:
which part a change starts in, what changed, and which other parts have to
follow. For each change, an AI tool you already have writes a small program,
and the command runs that program in Rhino to change the models.

If you want the steps without the reasons, read the
[quickstart](resolve_quickstart.md). If you know the feature and want one
fact, read the [cheatsheet](resolve_cheatsheet.md).

Resolve is for the changes that come after an assembly exists: a wall that
has to be thicker, a tab that is no longer needed, a button that becomes a
switch. Each part it changes is backed up first, and a record says what was
done.

It is one job of `listModeling`, the command line tool of this repository (a
program you start by typing in a terminal such as PowerShell). Two options
belong to it: `--assembly-report` writes an empty report for you to fill in,
and `--resolve` carries a report out. Its other jobs are on the
[Command Line](command-line.md) page.

## What it does

1. You write a file named `assembly-report.md` in the folder of your
   assembly. Each entry of it is one change.
2. The command starts Rhino once.
3. For each entry, Rhino measures the assembly and the parts the entry
   names, and takes six pictures.
4. The command hands those measurements and pictures to an AI command line
   tool, together with your entry.
5. The AI answers with a script (a small program, here in the language
   Python) that makes the change.
6. The command runs the script in Rhino, and Rhino checks what it did.
7. When the result is good, each changed part is backed up and then
   replaced. When it is not, the error goes back to the AI, which tries
   again.
8. The entry gets a line `resolved` in your report, and the run writes down
   what it did.

Example: the arm of a bracket has to be 20 mm longer, and the shelf it
carries has two slots that must move with it. You write that as one entry.
One command later `bracket.3dm` and `shelf.3dm` are changed, the old ones
are in a folder `.backup`, and the assembly shows the new parts.

## What is sent, and to whom

Read this before the first run, because a description of your models leaves
your computer.

- What is sent goes to the AI service behind the AI tool you chose, under
  your own account with that service. It goes nowhere else.
- Your Rhino models stay on your computer. What is sent is a written
  description of them, and pictures drawn from them.
- For each entry the AI gets:
  - the units and the tolerance of the assembly, and for each part in it the
    file name, where it sits and how big it is;
  - for the part the entry starts in and for each part it names: the units,
    the layers, and up to 60 objects, each with its name, its layer, its
    size, its volume and its round faces;
  - six pictures: the assembly from four sides, and the part the entry
    starts in from two;
  - your whole report, and the entry itself, word for word;
  - a text on how to write the script, and the text on fits and fasteners.
- The file names of the parts are sent, and their paths from the folder of
  the report (`parts/bracket.3dm`). The path of that folder is not.
- The six pictures are kept in a new temporary folder while an entry is
  worked on. With `claude`, the AI opens each picture by its full path in
  that folder, and on Windows such a path holds your user name. The other
  tools get the pictures attached or by name.
- Every try of every entry is one call, and uses your own plan or credit
  with the AI service. `--dry-run` shows what would be sent and calls
  nothing, so it costs nothing.

An entry that names one or two parts sends about 20,000 to 40,000
characters. An entry whose affected parts are `unknown` sends every part of
the assembly, which can be several times as much.

[List From Image](list-from-image.md#what-is-sent-and-to-whom) says what the
tool never lets the AI do while it answers.

## The AI's scripts run on your computer

This is the one job of the command that runs what an AI wrote. Read this
part before you use it.

- **A script runs in Rhino with your rights.** It can do what you can do in
  Rhino. Nobody reads it before it runs.
- **A guard reads each script first** and turns down one that reaches for
  files, other programs or the network. It refuses a script that holds any
  of these: `import os`, `from os`, `subprocess`, `socket`, `shutil`,
  `ctypes`, `urllib`, `http`, `requests`, `importlib`, `__import__`,
  `open(`, `exec(`, `eval(`, `System.IO`, `System.Net`,
  `System.Diagnostics`, `System.Reflection`, `RhinoApp.Exit`,
  `RhinoApp.RunScript`, `RhinoDoc.Open`, `Write3dmFile`, `SaveAs`.
- **The guard catches mistakes. It is not a locked room.** A script that
  wanted to get around it could.
- **The command saves only inside the folder of the report.** A part that
  lies elsewhere is never replaced.
- **Every script is kept**, the ones that failed too, in the record of the
  run. You can read afterwards exactly what ran.
- **Every part is backed up** right before it is replaced.

Until you trust it with a project, work on a copy of the folder.

## Before you start

You need:

- **Rhino 8**, installed on this computer. The command starts it. Resolve
  was tried on Windows.
- **Node.js 20 or later** and this repository on your computer, as for every
  job of the command.
- **One AI command line tool that is installed and signed in**: `claude`,
  `copilot`, `codex` or `gemini`. For Claude Code the command asks
  whether it is signed in before it starts Rhino.
- **An assembly of linked parts**: one Rhino model that shows the other
  models as linked blocks (objects that show a file and follow it when the
  file changes). An assembly that
  [Assemble](assemble.md) or a list with [`Import`](syntax.md#import) lines
  built is one.
- **The assembly and its parts in one folder**, or in folders under it. That
  folder gets the report. A run changes nothing outside it.

Two things are worth having, and a run works without them:

- In the folder `tools/listModeling`, type `npm install` once. With Node.js
  22 or later, the command then reads which parts the assembly links before
  Rhino starts, so a mistake in the report shows earlier.
- The List Modeling plugin installed in Rhino. A part that was built from a
  list keeps that list inside its model, and the plugin is what keeps it
  there when the part is saved.

Close the parts and the assembly in Rhino before a run. A model that is open
in Rhino stops the run before it starts.

## The report

The report is a text file named `assembly-report.md`, in the folder of the
assembly. A folder for a shelf could look like this:

```text
shelf/
  assembly.3dm
  assembly-report.md
  parts/
    bracket.3dm
    shelf.3dm
    wall-plate.3dm
```

And its report:

```text
# Assembly Report

- assembly: assembly.3dm
- ai-tool: claude
- model: sonnet
- effort: medium

## Bracket

- master: parts/bracket.3dm
  - issue: the arm is too short for the new shelf
    - length: +20 mm
  - do: make the arm 20 mm longer, and keep the screw holes where they are
  - affected parts:
    - shelf.3dm
      - do: move the two slots that take the bracket by the same 20 mm

- master: parts/bracket.3dm
  - issue: the wall screws change from M4 to M5
    - do: make the two wall holes clearance holes for M5
  - affected parts:
    - wall-plate.3dm
```

That report has two entries. An entry starts at a line `- master:` and holds
everything set in under it.

| Line | Where | What it says |
| --- | --- | --- |
| `assembly` | at the left edge | The Rhino model of the assembly. Every report needs it. |
| `master` | at the left edge | The part a change starts in. It starts an entry. |
| `issue` | under `master` | What changed. |
| `do` | anywhere in an entry | What to do. |
| `affected parts` | under `master` | The parts that have to follow. See below. |
| `resolved` | under `master` | Written by the command when the entry is done. |

- **Write an entry in your own words.** The command needs only the lines of
  the table. Everything else in an entry, such as `length: +20 mm` above,
  goes to the AI exactly as you wrote it.
- **Say sizes in numbers, with their unit**, and say what must stay as it
  is. The AI knows only what the entry says and what Rhino measured.
- **One change, one entry.** Entries are carried out from the top down, and
  a later entry sees the parts as the earlier ones left them.
- A heading with `##` names a group of entries. The AI is told which group
  an entry is in.
- A bullet can start with `-`, `*` or `+`. Capital letters, spaces and
  hyphens in the name of a line do not matter: `Affected Parts` works.
- A line that starts with `()->` is a note to yourself. So is anything
  inside `<!--` and `-->`. Notes are skipped.

### The parts that have to follow

Under `affected parts`, write one of these:

| You write | What it means |
| --- | --- |
| `- shelf.3dm` | This part follows. The script may change it. Lines under it say how. |
| `- add: a spacer between the bracket and the wall` | The change needs a new part. The script makes it beside the master and puts it into the assembly. |
| `- none` | No other part follows. |
| `- unknown` | You are not sure. Rhino measures every part of the assembly, and the script may change each one that lies in the folder of the report. |

An entry without `affected parts` has none. `affected part`, `affected` and
`affects` mean the same line. Whatever the line says, a script may always
change the master and the assembly itself.

### Where a path starts

A part is named by a path that ends in `.3dm`. The command looks for it in
this order, and takes the first file it finds:

1. in the folder of the report;
2. in the folder you run the command from;
3. for an affected part: in the folder of the master, then in the folder of
   the assembly;
4. for an affected part written as a file name alone: among the parts the
   assembly links.

So `parts/bracket.3dm` and, under it, plain `shelf.3dm` both work. A path
that starts at a drive is taken as it is.

### Settings in the report

`ai-tool`, `model`, `effort`, `timeout` and `process` at the left edge of
the report apply to its runs. For each one the first of these wins: the
option on the command line, the line in the report, your saved settings, the
default. A `prompt.md` in the folder is not read by a resolve run.

## Making a report to fill in

```text
node tools/listModeling --assembly-report C:\Projects\sample\shelf
```

This writes `assembly-report.md` into the folder and prints its path.
Without a folder it uses the folder you are in.

- The lines `ai-tool`, `model` and `effort` are filled in from `-a`, `-m`
  and `-e` when you give them, and from your saved settings otherwise.
- `assembly` is filled in with `assembly.3dm` when the folder holds one, or
  with the only Rhino model in the folder.
- A note lists the parts the assembly links, ready to copy into an entry.
- An example entry is in the file as a note. It does nothing until you write
  an entry of your own.
- A report that is there is never written over. `--dry-run` prints the text
  and writes nothing.

## Running it

1. Close the assembly and its parts in Rhino.
2. Open a terminal in the folder of this repository.
3. Look at what would happen, without starting anything:

   ```text
   node tools/listModeling --resolve C:\Projects\sample\shelf --dry-run
   ```

   You should see `Dry run: Rhino is not started, no AI tool is asked and
   nothing is written.` Under it are each entry with the parts that were
   found for it, the files that could be replaced with the place of each
   backup, the settings, and the text the AI would get for the first entry.
4. Carry the report out:

   ```text
   node tools/listModeling --resolve C:\Projects\sample\shelf
   ```

   The first line names the folder of the record. Then Rhino opens. Its
   window stays empty while the run works: the models are opened out of
   sight, and Rhino's command line says which entry the run waits for. For
   each entry you see lines such as
   `Entry 1 of 2: parts/bracket.3dm, "the arm is too short for the new shelf".`,
   `Asking claude for a script (try 1 of 3).` and
   `Rhino ran the script: done.`, then what the script says it changed and a
   line `Replaced` for each file. An entry can take several minutes. While
   the AI tool works, a line such as
   `claude is still working (5 minutes so far; no time limit is set). Ctrl+C stops the run.`
   comes after 1, 2 and 5 minutes, and then every 5 minutes.
5. The run ends with a line such as
   `Done: 2 of 2 entries; 0 with steps left for a person; 0 not done.` and
   the path of the record. Rhino stays open and shows the assembly.

`--resolve` also takes the report file itself. Without a folder it uses the
folder you are in. With `--close`, Rhino is closed when the last entry is
done.

## What is written

Everything a run writes is in the folder of the report.

| What | Where | When |
| --- | --- | --- |
| A backup of a part | `.backup/bracket-01-15-26.3dm` beside the part: its name and the date | Right before the part is replaced. A backup is never written over: a second one on the same day ends in `-2`. |
| The changed part | The part's own file | After Rhino checked the result. |
| A new part | Beside the master | When the script made one. |
| The assembly | The assembly's own file, with its own backup | When a part it shows was replaced, or the script put a part in, swapped one or moved one. |
| The record | `resolved/2026-01-15-143000/`: the day and time the run started | During the run. |
| The line `resolved` | In `assembly-report.md`, under the entry | When the entry is done. |

The record holds `resolution.md`, a copy of the report as it was, every
prompt and every script: `entry-1.try-1.prompt.md` for what the AI tool was
asked in the first try, written before it was asked, `entry-1.py` for the
script that ran last, and `entry-1.try-1.py` for one that failed. `resolution.md` says for each entry what came of it, what the
script says it changed, each file that was replaced with its backup, its
size before and after, how many tries it took, and what the AI tool reports
of its time and cost.

A done entry looks like this in the report:

```text
- master: parts/bracket.3dm
  - issue: the arm is too short for the new shelf
  - resolved: 2026-01-15 14:30, resolved/2026-01-15-143000/resolution.md
```

- **A resolved entry is skipped** by the next run, with a note. That is how
  a run goes on where the last one stopped.
- **To run an entry again, delete its `resolved` line.** The part is then
  changed once more, starting from how it is now. To start from how it was,
  copy the backup over the part first.
- **To take a change back**, copy the backup over the part, and the backup
  of the assembly over the assembly when it has one.

## Steps left for a person

Some steps cannot run with nobody at the screen. A Rhino command that opens
a window waits for somebody to answer it. The thread tool BoltGen is one:
its command opens a window for the thread's size.

- A script may run a Rhino command only in the form that asks at the command
  line, written with a dash (`_-Fillet`).
- The commands of BoltGen are refused, and so are commands that open, save
  or close a model.
- The AI is told to do what it can in such a case and to leave the rest as a
  step for a person. For a thread in a printed part, that is often a pilot
  hole of the right size and a note to cut the thread by hand.

A step left for a person is in the summary of the run and in the record.
The entry counts as done, and its line in the report ends with
`(hand steps left)`.

## The time limit and repair rounds

- **A resolve run has no time limit unless you set one.** A script for a
  hard change can take the AI a long time. `--timeout 1800` on the command
  line, or `- timeout: 1800` in the report, gives each AI call and each wait
  on Rhino 30 minutes.
- **A script that fails goes back to the AI twice.** The AI gets the script,
  the line that failed and the error, and writes a new one. That makes up to
  three tries for an entry. `--repair-rounds 0` allows no second try, and a
  higher number allows more.
- When a limit runs out, the run stops. With `--close` the Rhino it started
  is closed. Without, Rhino stays open so you can see what it waited for.
- **Ctrl+C stops a run at any time.** An AI call is stopped, and Rhino is
  asked to show the assembly. If Rhino is at work, the run stops waiting for
  it and leaves it to finish; with `--close` it is closed. Either way the
  record is written, and the entries that were done keep their `resolved`
  line, so running the command again goes on with the rest. A second Ctrl+C
  ends the command at once.

## When nothing seems to happen

| What you see | What it means | What to do |
| --- | --- | --- |
| `claude is still working (12 minutes so far, about 40,000 tokens of thinking, 6 files read; ...)` | The AI tool is at work, and the numbers grow while it thinks. A hard entry, a large part or a high effort can take a long time. | Wait, or press Ctrl+C. What the AI tool was asked is in the record, as `entry-1.try-1.prompt.md`. |
| `claude: its service sent nothing for 5 minutes. It asks again ...` | Claude Code got no answer from its service and makes the request again, up to 10 times. Each time can cost 5 minutes. | Wait, or press Ctrl+C and run again later. A lower `effort` gives the service less to do in one go. |
| `claude wrote nothing for 10 minutes, so the call has stalled` | Not even Claude Code reported anything. The call is stopped and made once more; a second stall stops the run. | Run again later. For Claude Code, `claude auth status` in a terminal says whether you are signed in, and `claude auth login` signs in again. |
| `claude is not signed in, so it cannot write the scripts. Nothing was started.` | Claude Code's sign-in has run out. The command asked before it started Rhino. | Run `claude auth login` in a terminal, then run the command again. |
| Rhino's window is empty | The run opens the models out of sight. | Look at Rhino's command line: it says which entry the run waits for. The window shows the assembly when the run ends. |

## When an entry fails

After each script, Rhino checks the result before anything is saved:

- the script ran without an error;
- every object it made or changed is valid;
- no part has fewer closed solids than before, unless the script says that
  this is meant;
- no edge of a changed solid has come loose from its faces;
- each part keeps its units;
- something changed, or a step for a person was left;
- a model the script only looked at is as it was.

When a check fails, nothing is saved, and the failure goes into the next
try. An entry ends in one of these ways:

| What the run says | What it means | What to do |
| --- | --- | --- |
| `done` | The parts are changed and backed up. | Look at the parts in Rhino. |
| `done`, with steps left for a person | The same, and the record lists what is left. | Do those steps by hand. |
| `Entry 2 was not done after 3 tries` | Every script failed. Nothing was changed. | Read the errors in `resolution.md`, say more in the entry, and run again. |
| `the entry cannot be done`, with a reason | The script itself said so. Nothing was changed, and it is not tried again. | Read the reason. Change the entry, or do it by hand. |

A run goes on with the next entry after one that was not done. What helps
most when an entry fails:

| Try | Why |
| --- | --- |
| Say the change in numbers | "20 mm longer" says more than "longer". |
| Name the thing by what Rhino shows | The name of a layer or of an object is something a script can find. |
| Say what must not change | "Keep the screw holes where they are." |
| Split a large entry | Two small changes fail less often than one large one. |
| Name the affected parts | With `unknown` the AI has to find them among every part. |

The command also stops before Rhino starts, and names the line of the
report, when the report has no `assembly`, when a part is not found or is
not a Rhino model, when a part to change lies outside the folder of the
report, or when Rhino has a part open.

## What it does not do

- **It does not ask before a script runs.** `--dry-run` shows what would be
  asked, and the record shows what ran.
- **It does not pick one entry.** A run carries out every entry that has no
  `resolved` line, from the top down.
- **It does not check that parts do not run into each other.** Look at the
  assembly.
- **It does not answer windows.** A command that opens one is left as a step
  for a person.
- **It changes models, not lists.** A part that was built from a list is
  changed as a model. Its list still builds the old shape.
- **It changes nothing outside the folder of the report**, also when the
  assembly shows a part from elsewhere.
- **It has no undo.** The backups are how a change is taken back.
- **The AI does not see your models.** It works from measurements and six
  pictures, so a small feature may need to be named in the entry.

## Options

Every option of the command is on the
[Command Line](command-line.md#options) page. These go with `--resolve`:
`-a`, `-m`, `-e`, `--timeout`, `--process`, `--repair-rounds`, `--close` and
`--dry-run`.
