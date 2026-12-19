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
   again. When the script gives up, the AI is asked once more for another
   way.
8. The entry gets a line `resolved` in your report, and the run writes down
   what it did.

An entry that could not be done waits in later runs until you write notes
for it in the record: how to try it again, or that you did it yourself. See
[Trying an entry again](#trying-an-entry-again).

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
  - a text on how to write the script, a text on the ways to change solids
    that are already there, and the text on fits and fasteners;
  - for an entry you asked to try again: the last try and its script, your
    notes, the histories and pictures they name, and what changed in the
    parts since (see [What a try again sends](#what-a-try-again-sends)).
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

`process` says how the parts are made: `fdm` (a printer that lays down
melted plastic), `resin`, or `none`. It sets the clearances the AI uses and
the joint that holds a screw (see [Steps left for a person](#steps-left-for-a-person)).
A report without the line is treated as FDM for threads, and the AI says so.

## Making a report to fill in

```text
node tools/listModeling --assembly-report C:\Projects\sample\shelf
```

This writes `assembly-report.md` into the folder and prints its path.
Without a folder it uses the folder you are in.

- The lines `ai-tool`, `model` and `effort` are filled in from `-a`, `-m`
  and `-e` when you give them, and from your saved settings otherwise.
- `process` is filled in with `fdm`, with a note under the settings. Change
  it to `resin` or `none` when that is how your parts are made.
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
   found for it and what an earlier record says of it (to do, to do again
   with your notes, waiting, or resolved by hand), the files that could be
   replaced with the place of each backup, the settings, and the text the AI
   would get for the first entry that runs.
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
| What Rhino measured | `entry-1.try-1.survey.json` in the record | Before each try. A later try again compares with it. Parts are named by their path from the folder of the report. |
| Your notes, carried forward | Under the entry in `resolution.md` of the new record | When an entry was tried again with notes. |
| The pictures of your notes | `img/` in the new record | The same. |
| The line `resolved` | In `assembly-report.md`, under the entry | When the entry is done, or when you said you did it by hand. |

The record holds `resolution.md`, a copy of the report as it was, every
prompt and every script: `entry-1.try-1.prompt.md` for what the AI tool was
asked in the first try, written before it was asked, `entry-1.py` for the
script that ran last, and `entry-1.try-1.py` for one that failed. `resolution.md` says for each entry what came of it, what the
script says it changed, each file that was replaced with its backup, its
size before and after, how many tries it took, and what the AI tool reports
of its time and cost.

The outcome of an entry in `resolution.md` is one of these:

| Outcome | What it means |
| --- | --- |
| `done` | The parts are changed and backed up. |
| `done with hand steps` | The same, with steps left for you. |
| `failed` | Every try ran, and every script failed. |
| `could not be done` | A script gave up, and the try after it did too, or it said nothing else could work. |
| `waiting` | An earlier run could not do it, and no note asked for a retry. The reason names that run's record. |
| `done by hand` | Your note says you did it yourself. |
| `not done` | A stop or an error ended the run during this entry. |
| `skipped`, `not reached` | Resolved before, or the run ended before it. |

Under each entry that could not be done or failed, a note inside `<!--` and
`-->` lists what you can write for another try, and a note at the end of the
file says how to keep a history of your own. The command never reads these
notes as yours.

A done entry looks like this in the report:

```text
- master: parts/bracket.3dm
  - issue: the arm is too short for the new shelf
  - resolved: 2026-01-15 14:30, resolved/2026-01-15-143000/resolution.md
```

An entry you did yourself gets `by hand`, and the record where you said so:

```text
  - resolved: 2026-01-16 09:05, by hand, resolved/2026-01-15-143000/resolution.md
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
a window waits for somebody to answer it, and the commands of plug-ins often
do, such as a thread tool asking for the thread's size.

- A script may run a Rhino command only in the form that asks at the command
  line, written with a dash (`_-Fillet`).
- The commands of plug-ins that do not come with Rhino are refused, and so
  are commands that open, save or close a model. A plug-in that a report
  names is not used: the AI does the same with Rhino's own tools, or leaves
  it as a step for you.
- The AI is told to do what it can in such a case and to leave the rest as a
  step for a person.

Screw holes and threads follow the `3d-printing` skill of this repository
(a set of instructions the AI reads):

| The part is made | A thread under M5 (or #10) | M5 and up |
| --- | --- | --- |
| `fdm`, or no `process` line | A pilot hole for a thread-forming screw (a screw that cuts its own thread), or an insert hole or a nut pocket when the entry asks for one | A modeled thread prints, best from M8 with the coarse pitch |
| `resin` | A modeled thread when the entry asks for one, after a print to test the fit | The same |

The part the screw passes through gets a clearance hole either way. A screw
you placed in a model shows where the hole goes and how big it is, and it
stays where it is. The script says which joint it chose and why.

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
- **A script that gives up gets one more try.** When it says no way it knows
  fits, the AI gets the script and why it gave up, and is asked for another
  way. That try is one of the repair rounds. A second give-up ends the entry,
  and so does a script that says nothing else can work, such as when a part
  the entry names is missing.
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
| `Entry 2 failed after 3 tries` | Every script failed. Nothing was changed. | Read the errors in `resolution.md`, and write notes for another try. |
| `which gave up: ... Asking once more for a script that takes another way.` | The script said no way it knows fits. The AI is asked once for another way. | Wait for the next try. |
| `the entry cannot be done`, with a reason | The script gave up again, or said nothing else can work. Nothing was changed. | Read the reason. Write notes for another try, or do it by hand. |

A run goes on with the next entry after one that was not done. An entry that
failed or could not be done waits in the next runs until you write notes for
it: see [Trying an entry again](#trying-an-entry-again). What helps most when
an entry fails:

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

## Trying an entry again

An entry that failed or could not be done is not tried again on its own,
because every try is another call to the AI service. It waits until you say
how to try it. You say that in the record of the run that tried it: notes
under the entry in that run's `resolution.md`. The next run reads them.

1. Open the folder `resolved` beside your report, then the newest folder in
   it, then `resolution.md`.
2. Find the entry, such as `## Entry 2: parts/bracket.3dm`. Under it is a
   note between `<!--` and `-->` that lists what you can write.
3. Under the entry's `outcome` line, add your notes as bullets, set in by two
   spaces:

   ```text
   ## Entry 2: parts/bracket.3dm

   - issue: the tab at the top is no longer needed
   - outcome: could not be done (a box around the tab would leave a face on the round arch)
     - retry: true
     - do: take the faces of the tab out with the face of the arch under it,
       and close the shell from the arch's own surface
     - user-support: two M3 screws are placed in bracket.3dm on the layer Screws
     - history: [tab off by hand](#tab-off-by-hand)
   ```

4. Save the file.
5. Run `--resolve` again. You should see
   `Entry 2 is tried again: resolved/2026-01-15-143000/resolution.md asks for it.`

What the next run does with each entry it finds in an earlier record:

| What the entry's last try was | What you wrote under it | What the next run does |
| --- | --- | --- |
| Not tried, not reached, or cut short by a stop or an error | anything | Runs it, as before. |
| `failed` or `could not be done` | nothing | Lets it wait. It says `Entry 2 waits: it could not be done in resolved/.../resolution.md. To try it again, add - retry: true under it there, with what to do differently.` and asks no AI. |
| any | `- retry: true` | Tries it again, with every note you wrote. |
| any | `- user-resolved: true` | Marks it resolved `by hand` in the report. It asks no AI and changes no model. |

When every entry that is left waits or was done by hand, the run marks those,
starts no Rhino, asks no AI, and ends with exit code 0.

The lines you can write:

| Line | What it means |
| --- | --- |
| `retry: true` | Try this entry again. `yes` works too. |
| `do: ...` | What to do differently. |
| `user-support: ...` | What you added to the models to help, and where: a screw where a hole goes, a curve to follow. |
| `history: [heading](#heading)` | A heading under `## User Resolved` at the end of the file, where you kept how you worked by hand. |
| `image: img/shot.png` | A picture to send, from the folder of the record. |
| `user-resolved: true` | You made the change yourself. `resolved by hand: true` works too. |
| Any other line | Sent to the AI word for word. |

- Notes can be nested, and a long note can go on onto a second line set in
  under it.
- Capital letters, spaces, hyphens and underscores in the name of a line do
  not matter, as in the report.
- The run finds an entry's last try by its master and its first issue, in
  the newest record that has it. Renumbering the report does not lose it.
- Notes inside `<!--` and `-->`, and lines that start with `()->`, are for
  you and are not read.

### Showing how you did it by hand

When you changed a part by hand and want the AI to learn from it, keep how
you worked at the end of `resolution.md`, under a heading `## User Resolved`:

~~~text
## User Resolved

### Tab off by hand

- [split.png](img/split.png)
- [patched.png](img/patched.png)

```text
Command: _Split
-- ECHO img/split.png --
Command: _EdgeSrf
-- ECHO img/patched.png --
Command: _Join
```
~~~

1. Put your pictures in a folder `img` beside `resolution.md`.
2. In Rhino, press F2 to see the command history, copy the lines you need,
   and paste them into a code block under your heading.
3. Where you took a picture, add a line such as `-- ECHO img/split.png --`.
4. Link the heading from a note under the entry:
   `- history: [tab off by hand](#tab-off-by-hand)`. The part after `#` is
   the heading in lower case, with hyphens for spaces.

The AI gets your way as one idea among the ways it knows to change a solid.
It takes your way when the part is like yours, and another way when that
fits better.

### What a try again sends

On top of what every entry sends (see
[What is sent, and to whom](#what-is-sent-and-to-whom)):

- what came of the last try and its script, with the words "This approach
  did not work. Do not repeat it unless the notes say to.";
- your notes, word for word, and each history they link;
- the pictures your notes and histories name: PNG, JPEG, GIF or WebP files
  inside the folder of the report, at most 5 MB each and 8 in all. They are
  copied into the temporary folder beside the six views. A picture that is
  left out is named in the run and in the record, with why;
- an entry your notes name, such as "as Entry 1 did", with what came of it
  and its script, up to two;
- what changed in the parts since the last try began: objects that are new,
  changed or gone, such as screws you placed.

Your notes, histories and pictures go to the AI service like the rest of the
entry. A try again costs about what a first try costs, plus your notes and
pictures, and a try that fails can go back to the AI as any try can.

### What the new record keeps

The run that tries an entry again copies your notes into its own record,
under `- notes used: from resolved/2026-01-15-143000/resolution.md`, without
the `retry` line. It copies the histories under its own `## User Resolved`,
with their pictures in its own `img`. So the newest record always holds the
notes to edit: when the entry fails again, add a new `- retry: true` there.

## What it does not do

- **It does not ask before a script runs.** `--dry-run` shows what would be
  asked, and the record shows what ran.
- **It does not pick one entry.** A run carries out every entry that has no
  `resolved` line, from the top down, except one that waits for your notes.
- **It does not try a failed entry again by itself.** Every try costs a
  call, so it waits for `- retry: true` in the record.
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
