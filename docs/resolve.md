<!-- explain-like-i-am-5 -->
# Resolve

> **Work in progress (WIP).** Resolve does not yet work well enough to rely
> on. On a real assembly of seven parts, one run took over three hours, some
> entries could not be done, and some lists gave parts that did not fit as
> asked. Treat every list as a draft: read it, build it into a copy of the
> part, and check how the parts meet before you print anything. Expect to add
> notes to an entry and run it again.

![Seven changes from a report on an assembly of stand-in parts, six of them written as lists: for each change its words, the part before, and the part as its list builds it, with what changed in orange](assets/resolve.gif)

Resolve carries out changes to an assembly (several parts that are put
together in one Rhino model). You write the changes down in a short report:
which part a change starts in, what changed, and which other parts have to
follow. For each change, an AI tool you already have writes List Modeling
lists (the Markdown text the plugin turns into geometry), one for each part
the change reaches. The command checks every list in Rhino and writes the
ones that pass into a folder. Your models are never changed: you build the
lists into the parts when you are ready.

If you want the steps without the reasons, read the
[quickstart](resolve_quickstart.md). If you know the feature and want one
fact, read the [cheatsheet](resolve_cheatsheet.md).

Resolve is for the changes that come after an assembly exists: a wall that
has to be thicker, a tab that is no longer needed, a button that becomes a
switch, a cover that has to grip the part it goes over. A record says what
was done and what each check found.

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
   names, and takes six pictures. It also builds the list each part starts
   from, out of sight, to see how much of the part that list builds.
4. The command hands all of that to an AI command line tool, together with
   your entry.
5. The AI answers with a whole list for each part it changes, and with a
   list of the assembly when parts move, are added or are swapped.
6. Rhino checks the lists: it builds each one out of sight, compares what it
   built with the part, and puts the parts together to measure overlaps and
   fits.
7. When a check fails, what it found goes back to the AI with its numbers,
   and the AI tries again. When the AI gives up, it is asked once more for
   another way.
8. The lists that pass every check are written into the output folder. The
   entry gets a line `resolved` in your report that names them, and the run
   writes down what it did.
9. You build each list into its part. See [Using a list](#using-a-list).

An entry that could not be done waits in later runs until you write notes
for it in the record: how to try it again, or that you did it yourself. See
[Trying an entry again](#trying-an-entry-again).

Example: the outside walls of a mount have to be 0.4 mm longer on each side,
and the housing that sits on it has to follow. You write that as one entry.
One command later the folder `lists` holds `mount.md` and `housing.md`, which
build the two parts with the change. `mount.3dm` and `housing.3dm` stay as
they were until you build the lists into them.

## What is sent, and to whom

Read this before the first run, because a description of your models leaves
your computer.

- What is sent goes to the AI service behind the AI tool you chose, under
  your own account with that service. It goes nowhere else.
- Your Rhino models stay on your computer. What is sent is a written
  description of them, the lists they start from, and pictures drawn from
  them.
- For each entry the AI gets:
  - a text on how to write the lists of an entry, the whole
    [syntax reference](syntax.md) of List Modeling, three example lists, and
    the text on fits and fasteners; when the entry may move or add parts,
    the text on placing parts too;
  - your whole report with its goal and its printed parts, and the entry
    itself, word for word;
  - for each part it may change: the list that part starts from, and what
    that list builds of the part, object by object (see
    [Where a part's list starts](#where-a-parts-list-starts));
  - the units and the tolerance of the assembly, and for each part in it the
    file name, where it sits and how big it is;
  - for each part the entry names: the units, the layers, and up to 60
    objects, each with its name, its layer, its size, its volume and its
    round faces;
  - six pictures: the assembly from four sides, and the part the entry
    starts in from two. After a try whose lists came out different from the
    parts, pictures of each built part beside its part as well;
  - when the report asks for materials: a short text on render materials,
    one more example list, and for each part the render materials it has now
    (see [Render materials](#render-materials));
  - what the earlier entries of the run did;
  - for an entry you asked to try again: the last try and its lists, your
    notes, the histories and pictures they name, and what changed in the
    parts since (see [What a try again sends](#what-a-try-again-sends)).
- The file names of the parts are sent, and their paths from the folder of
  the report (`parts/mount.3dm`). The path of that folder is not.
- The pictures are kept in a new temporary folder while an entry is worked
  on. With `claude`, the AI opens each picture by its full path in that
  folder, and on Windows such a path holds your user name. The other tools
  get the pictures attached or by name.
- Every try of every entry is one call, and uses your own plan or credit
  with the AI service. `--dry-run` shows what would be sent and calls
  nothing, so it costs nothing.

Most of what is sent is the same for every entry: the syntax reference and
the texts that go with it come to about 100,000 characters. The measurements
and the starting lists add to that: a few thousand characters for a small
part, many more for a large one. An entry whose affected parts are `unknown`
sends every part of the assembly.

[List From Image](list-from-image.md#what-is-sent-and-to-whom) says what the
tool never lets the AI do while it answers.

## Lists, not changed parts

What the AI writes is text. The command never runs it as a program, and it
never saves a model of yours.

- **No part is changed.** A run opens your models only to read them. It does
  not save a part or the assembly, and it makes no backup, because nothing
  needs one.
- **A list becomes geometry only in a Rhino the run started.** Rhino builds
  each list out of sight, in a model of its own. The models it builds to
  check the lists are kept in the record of the run, so you can open them.
- **A run writes only a few kinds of files:** the lists that pass, a frozen
  copy of an object when a list imports one, the record of the run, and the
  `resolved` lines of your report. See [What is written](#what-is-written).
  A report can also ask for a script that rebuilds the parts, which you run
  yourself, and `status: reset` moves earlier runs' files into `.archive`
  (see [Getting printed parts ready](#getting-printed-parts-ready)).
- **You decide when a list becomes the part.** Read it, open what the run
  built from it, and build it when you are ready. See
  [Using a list](#using-a-list).

## Before you start

You need:

- **Rhino 8**, installed on this computer. The command starts it. Resolve
  was tried on Windows.
- **Node.js 20 or later** and this repository on your computer, as for every
  job of the command.
- **The List Modeling plugin**, installed in that Rhino. Rhino builds every
  list with it. A run that finds it missing stops before the first entry.
- **The list checker, built once.** It is a small program in this repository
  that reads every list before Rhino builds it. It needs the .NET SDK, so
  that `dotnet` works in a terminal. Build it in the folder of this
  repository with:

  ```text
  dotnet build tools/listCheck/ListCheck.csproj -c Release
  ```

  Without it a run stops before Rhino starts, and `--dry-run` says so.
- **One AI command line tool that is installed and signed in**: `claude`,
  `copilot`, `codex` or `gemini`. For Claude Code the command asks
  whether it is signed in before it starts Rhino.
- **An assembly of linked parts**: one Rhino model that shows the other
  models as linked blocks (objects that show a file and follow it when the
  file changes). An assembly that
  [Assemble](assemble.md) or a list with [`Import`](syntax.md#import) lines
  built is one.
- **The report in the folder of the assembly.** The parts can be in that
  folder or in folders under it.

One thing is worth having, and a run works without it: in the folder
`tools/listModeling`, type `npm install` once. With Node.js 22 or later, the
command then reads which parts the assembly links before Rhino starts, so a
mistake in the report shows earlier, and an affected part written as a file
name alone is also looked for among the parts the assembly links.

A run reads the models as they are saved. Save what you changed in Rhino
before a run. A model may stay open: the run writes nothing into it.

## The report

The report is a text file named `assembly-report.md`, in the folder of the
assembly. A folder for a desk display could look like this:

```text
desk-display/
  assembly.3dm
  assembly-report.md
  parts/
    housing.3dm
    mount.3dm
    mount.md
    screen.3dm
  sketch/
    cover.3dm
```

And its report:

```text
# Assembly Report

- assembly: assembly.3dm
- ai-tool: claude
- model: sonnet
- effort: medium
- process: fdm
- output: lists
- goal: every printed part fits the parts it touches once printed
- printed parts:
  - parts/housing.3dm: pla
  - parts/mount.3dm: pla
  - parts/cover.3dm: tpu

## Mount

- master: parts/mount.3dm
  - list: parts/mount.md
  - issue: the outside walls are too short for the new housing
    - width: +0.4 mm on each side
  - do: make the outside walls longer, and keep the openings where they are
  - affected parts:
    - housing.3dm
      - do: make the walls that meet the mount longer by the same amount

## Cover

- master: sketch/cover.3dm
  - issue: the mount needs a cover, printed in TPU
  - do: place the cover over the mount as the sketch shows, and size its
    inside to grip the mount
  - affected parts:
    - add: parts/cover.3dm
    - assembly.3dm
```

That report has two entries. An entry starts at a line `- master:` and holds
everything set in under it.

| Line | Where | What it says |
| --- | --- | --- |
| `assembly` | at the left edge | The Rhino model of the assembly. Every report needs it. |
| `output` | at the left edge | The folder the lists go into. See [Where the lists go](#where-the-lists-go). |
| `goal` | at the left edge | What every change must keep true. See [Printed parts and fits](#printed-parts-and-fits). |
| `printed parts` | at the left edge | The parts that are printed, each with its material. The same section. |
| `master` | at the left edge | The part a change starts in. It starts an entry. |
| `list` | under `master`, an affected part or an `add` line | The list that part starts from. See [Where a part's list starts](#where-a-parts-list-starts). |
| `issue` | under `master` | What changed. |
| `do` | anywhere in an entry | What to do. |
| `affected parts` | under `master` | The parts that have to follow. See below. |
| `resolved` | under `master` | Written by the command when the entry is done. |

- **Write an entry in your own words.** The command needs only the lines of
  the table. Everything else in an entry, such as `width: +0.4 mm on each
  side` above, goes to the AI exactly as you wrote it.
- **Say sizes in numbers, with their unit**, and say what must stay as it
  is. The AI knows only what the entry says, what Rhino measured and what
  the starting lists build.
- **One change, one entry.** Entries are carried out from the top down, and
  a later entry of the same run starts from the lists the earlier ones
  wrote.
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
| `- housing.3dm` | This part follows. The AI may write its list. Lines under it say how. |
| `- add: parts/cover.3dm` | The change needs a new part, under this name. The AI writes its list, and a list of the assembly that places it. |
| `- add: a cable clip` | The same, for a part you name in words. The AI gives it a `.3dm` name inside the folder of the report, where no file is yet. |
| `- none` | No other part follows. |
| `- unknown` | You are not sure. Rhino measures every part of the assembly, and the AI may write a list for each one. |

An entry without `affected parts` has none. `affected part`, `affected` and
`affects` mean the same line. Whatever the line says, the AI may always
write the list of the master. It may write a list of the assembly when the
entry adds a part, names the assembly, says `unknown`, or starts in a part
the assembly does not hold yet.

A master the assembly does not hold, such as `sketch/cover.3dm` above, needs
an entry that adds a part or names the assembly among its affected parts.
Otherwise the run stops on it. The command can check this when it reads
which parts the assembly links (see [Before you start](#before-you-start)).

### Where a path starts

A part is named by a path that ends in `.3dm`. The command looks for it in
this order, and takes the first file it finds:

1. in the folder of the report;
2. in the folder you run the command from;
3. for an affected part: in the folder of the master, then in the folder of
   the assembly;
4. for an affected part written as a file name alone: among the parts the
   assembly links.

So `parts/mount.3dm` and, under it, plain `housing.3dm` both work. A path
that starts at a drive is taken as it is. The paths of `output` and `list`
lines start at the folder of the report.

**With a `path` line,** such as `- path: "C:\Projects\acme-enclosure"`,
every relative path of the report starts at that folder instead: the
assembly, the parts, `list`, `output` and `script-name`. A part is then
looked for only there, not in the folder you run the command from, and a
run writes only inside that folder (the report itself may lie elsewhere).
Places 3 and 4 above still apply to affected parts. A path written for
another system, such as a drive letter on Linux, stops the run with its
line.

### Settings in the report

`ai-tool`, `model`, `effort`, `timeout`, `process` and `create-materials`
at the left edge of the report apply to its runs. For each one the first of
these wins: the option on the command line, the line in the report, your
saved settings, the default. `timeout`, `process` and `create-materials` are
never saved. `output`, `goal` and
`printed parts` are read from the report only. A `prompt.md` in the folder
is not read by a resolve run.

`process` says how the parts are made: `fdm` (a printer that lays down
melted plastic), `resin`, or `none`. It sets the clearances the AI uses and
the joint that holds a screw (see
[Printed parts and fits](#printed-parts-and-fits)). A report without the
line is treated as FDM for threads, and the AI says so.

`create-materials` says whether the lists also say how the parts look:
`true` or `false`. See [Render materials](#render-materials).

## Making a report to fill in

```text
node tools/listModeling --assembly-report C:\Projects\sample\desk-display
```

This writes `assembly-report.md` into the folder and prints its path.
Without a folder it uses the folder you are in.

- The lines `ai-tool`, `model` and `effort` are filled in from `-a`, `-m`
  and `-e` when you give them, and from your saved settings otherwise.
  `timeout` is `none` unless `--timeout` gives a number.
- `process` is filled in with `fdm`, with a note under the settings. Change
  it to `resin` or `none` when that is how your parts are made.
- `assembly` is filled in with `assembly.3dm` when the folder holds one, or
  with the only Rhino model in the folder.
- Notes say how to write `goal`, `printed parts`, `output`, `list` and
  `create-materials` lines. They are notes, so they do nothing until you
  write the lines yourself.
- A note lists the parts the assembly links, ready to copy into an entry.
- An example entry is in the file as a note. It does nothing until you write
  an entry of your own.
- A report that is there is never written over. `--dry-run` prints the text
  and writes nothing.

## Running it

1. Save what you changed in Rhino.
2. Open a terminal in the folder of this repository.
3. Look at what would happen, without starting anything:

   ```text
   node tools/listModeling --resolve C:\Projects\sample\desk-display --dry-run
   ```

   You should see `Dry run: Rhino is not started, no AI tool is asked and
   nothing is written.` Under it are the output folder, the goal and the
   printed parts; each entry with the parts that were found for it, the
   lists it may write with the names they would get, and what an earlier
   record says of it (to do, to do again with your notes, waiting, or
   resolved by hand); then the settings, the checker, and the text the AI
   would get for the first entry that runs. An entry that adds a part in
   words, or whose affected parts are `unknown`, says that more lists may
   come. A dry run cannot build the starting lists, so the text it shows
   says `(Rhino fills this in during a real run)` where the measurements
   go.
4. Carry the report out:

   ```text
   node tools/listModeling --resolve C:\Projects\sample\desk-display
   ```

   The first line names the folder of the record. Then Rhino opens. Its
   window stays empty while the run works: the models are read and the
   lists built out of sight, and Rhino's command line says which entry the
   run waits for. For each entry you see lines such as
   `Entry 1 of 2: parts/mount.3dm, "the outside walls are too short for the new housing".`,
   `Asking claude for the lists (try 1 of 4).` and
   `The lists passed every check: mount.md, housing.md, written to C:\Projects\sample\desk-display\lists.`,
   then what the AI says it changed. An entry can take several minutes.
   While the AI tool works, a line such as
   `claude is still working (5 minutes so far; no time limit is set). Ctrl+C stops the run.`
   comes after 1, 2 and 5 minutes, and then every 5 minutes. A check in
   Rhino can take long too, such as placing every part of a large assembly
   together; it gets the same lines, such as
   `Rhino is still working (5 minutes so far, asked to place the built parts; no time limit is set). Ctrl+C stops the run.`
5. The run ends with a line such as
   `Done: 2 of 2 entries; 1 with steps left for a person; 0 not done. Lists written to C:\Projects\sample\desk-display\lists: mount.md, housing.md, cover.md, assembly.md.`
   and the path of the record. The Rhino the run worked in closes, and a new
   Rhino opens the assembly (see
   [What Rhino shows at the end](#what-rhino-shows-at-the-end)).
6. Build the lists into the parts. See [Using a list](#using-a-list).

`--resolve` also takes the report file itself. Without a folder it uses the
folder you are in. With `--close`, Rhino is closed when the last entry is
done.

## What is written

A run writes no model of yours. Everything it writes is in the output folder,
in the record beside the report, and in the report itself.

| What | Where | When |
| --- | --- | --- |
| A list of a part | `mount.md` in the output folder, or `mount-1.md`, `mount-2.md` when the name is taken | When the lists of its entry pass every check. |
| A list of the assembly | `assembly.md` in the output folder, numbered the same way | When an answer moves, adds or swaps parts, and its lists pass. |
| A frozen copy | `housing-kept/front-shell.3dm` beside the part, such as `parts/housing-kept/` | When an answer imports it. See [Frozen copies](#frozen-copies). |
| The record | `resolved/2026-01-15-143000/` beside the report: the day and time the run started | During the run. |
| A copy of each list | `entry-1.mount.md` in the record | With the list. |
| What the AI was asked, and its answer | `entry-1.try-1.prompt.md` and `entry-1.try-1.answer.md` in the record | Each try. The prompt is written before the AI is asked. |
| What Rhino measured | `entry-1.try-1.survey.json` in the record | Before each try. A later try again compares with it. Parts are named by their path from the folder of the report. |
| The models built to check | `built/entry-1/` in the record: `coverage/` for the starting lists, `try-1/` for the lists of each try | During the checks. |
| Your notes, carried forward | Under the entry in `resolution.md` of the new record | When an entry was tried again with notes. |
| The pictures of your notes | `img/` in the new record | The same. |
| The line `resolved` | In `assembly-report.md`, under the entry | When the entry is done, or when you said you did it by hand. |

`resolution.md` starts with the settings of the run: the report, when it
started, the AI tool, model, effort, time limit, repair rounds, process, the
version of Rhino, and `lists go to:` with the output folder, then a note on
how to use a list. For each entry it says what came of it:

```text
## Entry 1: parts/mount.3dm

- section: Mount
- issue: the outside walls are too short for the new housing
- outcome: done
- tries: 2
- ai tool: 2 calls, 412 seconds, $0.8125
- what the AI said:
  - Made the Front Shell and the Back Shell of the mount 0.4 mm longer on each side; their openings stay where they were.
  - Made the Front Shell and the Back Shell of the housing 0.4 mm longer on each side, where they meet the mount.
- starting lists:
  - parts/mount.3dm: the list the report names, 102 lines; it builds the part as it is
  - parts/housing.3dm: the list the part carries, 189 lines; 1 not built
- lists:
  - mount.md (written), 102 lines, for parts/mount.3dm; a copy is entry-1.mount.md
  - housing.md (written), 197 lines, for parts/housing.3dm; a copy is entry-1.housing.md
- checks:
  - form: passed
  - ListCheck: passed
  - build of parts/mount.3dm: 3 objects
  - build of parts/housing.3dm: 7 objects
  - compare parts/mount.3dm with the part: 2 different, 1 same; changed on purpose: "Mount::front-shell" "Front Shell", "Mount::back-shell" "Back Shell"
  - compare parts/housing.3dm with the part: 2 different, 5 same; changed on purpose: "Housing::front-shell" "Front Shell", "Housing::back-shell" "Back Shell"
  - placed together: 3 overlaps (3 there before this change)
- built: built/entry-1/
- prompts: entry-1.try-1.prompt.md, entry-1.try-2.prompt.md
- answers: entry-1.try-1.answer.md, entry-1.try-2.answer.md
```

An entry can also list `fits` (each declared fit with what it measured, such
as `measured -0.103 mm` for an overlap), `frozen copies`,
`steps left for a person` and `pictures left out`. After the entry, a
section `### Entry 1, try 1: what went wrong` (or `why it gave up`) holds
what each failed try was told.

The outcome of an entry in `resolution.md` is one of these:

| Outcome | What it means |
| --- | --- |
| `done` | Every list passed every check, and is written. |
| `done with hand steps` | The same, with steps left for you. |
| `failed` | Every try failed a check. No list was written. |
| `could not be done` | The AI gave up, and the try after it did too, or it gave up on the last try. No list was written. |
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
- master: parts/mount.3dm
  - issue: the outside walls are too short for the new housing
  - resolved: 2026-01-15 14:30, resolved/2026-01-15-143000/resolution.md, lists: mount.md, housing.md
```

With steps left for a person, the line ends with `(hand steps left)`. An
entry you did yourself gets `by hand`, and the record where you said so:

```text
  - resolved: 2026-01-16 09:05, by hand, resolved/2026-01-15-143000/resolution.md
```

- **A resolved entry is skipped** by the next run, with a note. That is how
  a run goes on where the last one stopped.
- **To run an entry again, delete its `resolved` line.** It then starts from
  the parts and their lists as they are now, and its new lists get new
  names: the ones of the last run stay.
- **To take a change back**, there is nothing to restore: no model was
  changed. Delete its lists. A part you already built from a list goes back
  when you build it from the list it had before.

## Where the lists go

- **With an `output` line**, such as `- output: lists`, the lists go into
  that folder. Its path starts at the folder of the report (at `path` when
  the report has a `path` line), and a full path works too. A run makes the
  folder when it is not there. `output` takes a folder: a line that names a
  `.3dm` or a file stops the run.
- **Part bullets under `output`** name the list file of a part:
  `  - parts/lid.3dm: lid-list.md`. That file is written over only when a
  record says this tool wrote it; else the list takes `lid-list-1.md`.
- **Without an `output` line**, the lists go into the folder of `path` when
  the report has a `path` line. Otherwise they go into the folder the
  command is run in. Run from the folder of this repository, that is where
  they land. Write an `output` or `path` line, or run the command from the
  folder of the report.
- **A list is named after its part:** `mount.3dm` gives `mount.md`, and the
  assembly's list is named after the assembly, `assembly.md`.
- **A file that is there is never written over**, yours included. When the
  name is taken in the output folder, the list gets `mount-1.md`, then
  `mount-2.md`, and so on.
- **One name per part per run.** When a later entry of the same run changes
  that part again, it writes the same file again, and the list then holds
  both changes. The next run starts new names: `mount-1.md` when `mount.md`
  is the last run's.
- **A list is written only when the lists of its entry pass every check.**
  A copy of each one is kept in the record.
- **A list that imports files names them by paths from the output folder**,
  where the list is. When that is another folder than the report's, the AI
  is told so, with each file of the assembly as an `Import` writes it, such
  as `../parts/mount.3dm`. Lists beside the report (`- output: .`, the
  folder of the report itself) name the parts by the same paths the report
  does, such as `parts/screen.3dm`.

## Using a list

A list rebuilds a whole part. It is not a patch: it draws every object of
the part again, with the change. To build one into its part:

1. Open the part in Rhino, such as `parts/mount.3dm`.
2. Select everything and delete it (`SelAll`, then the Delete key).
3. Open the List Modeling panel (type `ListModelingPanel`). Paste the list
   into **Embedded List** and press **Submit List**. Or choose **Import File
   to Embedded List** from the panel's menu, pick the list, and press
   **Submit List**.
4. Look at the part, and save it. It now carries the list, so the next run
   starts from it.

Or build it into a new model from a terminal, when the list imports no
frozen copy:

```text
node tools/listModeling --run C:\Projects\sample\desk-display\lists\mount.md
```

`--run` saves the model in the folder of the list, under the name the list
gives with `FileName` (see
[A model from a list](command-line.md#a-model-from-a-list)). Copy it over
the part. A model built this way carries no list, so name the list on a
`list:` line of the report when the part changes again. `--run` starts the
Import paths of a list at the folder of the list, so a list that imports a
frozen copy does not find it that way: build it inside its part.

- **Build the changed parts before the assembly list.** An assembly list
  places every part with `Import` lines, and an `Import` places a part by
  the center of its box: a part that grew on one side lands where its new
  box puts it. Build the parts from their lists first, then the assembly
  list.
- **Old blocks stay in the assembly.** Deleting everything in the assembly
  leaves its linked block definitions, so the blocks the assembly list makes
  are named `lcd.3dm (2)` and so on. Type `Purge` to remove the old ones.
- **A new part has no model yet.** Build its list into the `.3dm` the answer
  named before the assembly list places it. The record lists that as a step
  for a person.
- **Paths in a list.** Every list starts its `Import` paths at the folder of
  the model it is for: a part's list at the folder of the part, where its
  frozen copies lie, and the assembly list at the folder of the assembly.
  Pasted into that model's Embedded List panel, which starts a path at the
  folder of the open model, it finds every file. Run from its file (`--run`,
  or **Load List** in the panel), a list starts its paths at its own folder
  instead. The run checks and builds each list the way it is pasted.
  [Usage](usage.md#the-panel) shows the panel.

## Where a part's list starts

Each part an entry may change starts from a list, the first of these:

1. the list a `list:` line of the report names for it, under the master,
   under an affected part, or under an `add` line;
2. else the list the part carries: the one the Embedded List panel keeps in
   the model;
3. else none: the AI writes the list from the numbers Rhino measured and
   from the pictures.

Within one run, an entry that changes a part an earlier entry changed starts
from the list that entry wrote. A later run does not: it starts again from
the three above. Build the lists into the parts, or name them on `list:`
lines, before the next run.

A list that a `list:` line names and that is not there stops a run. A dry
run only says so.

### What the starting list builds

Before the AI is asked, Rhino builds each starting list out of sight and
compares it with the part, object by object: by layer and name, then by
place. This is the coverage of the list. Each object of the part, or of the
list, is one of these:

| Finding | What it means |
| --- | --- |
| built the same | The list builds it as the part has it. |
| built differently | The list builds it, and numbers say how far it is off: extents, volume and surface. |
| built, but the part does not have it | The list builds something the part lacks. |
| not built | The part has it, and the list does not build it, such as a solid drawn by hand. |

The AI gets these findings, and is told to make the list build the part as
it is first, then make the change. The record sums them up under
`starting lists`, such as
`parts/housing.3dm: the list the part carries, 189 lines; 1 not built`.

### Frozen copies

An object that no starting list builds can come in as a frozen copy: the
object alone, in a model of its own, where it sits in the part. It is the
last resort, for a shape such as a shell drawn by hand that cannot be
written as a list. The AI is offered a ready `Import` line for each such
object, such as `- Import: housing-kept/front-shell.3dm`, with the place
that puts it where it is.

- A frozen copy is written beside its part, in a folder named after the
  part (`parts/housing-kept/`), only when an answer imports it. The copy is
  named after the object; when two objects of the part come to the same
  name, the second is `-2`, such as `default-2.3dm`. The part's list is
  pasted into the part, whose folder its `Import` paths start at, so it
  finds the copy there. It is written before the lists are built, since the
  build needs it, so it stays also when that answer fails a later check.
- With `- actions: select` on its import, the other parts of the element can
  cut and join it (see
  [A model read as solids](syntax.md#a-model-read-as-solids)).
- A frozen copy keeps the object as it is. A later change cannot size it by
  numbers.
- The record lists each one under `frozen copies`.

## What the AI answers

The AI answers in tags. Nothing outside them is read. The answer to the
cover entry of the report above could look like this:

```text
<said>
- Made the Cover from the one in sketch/: its Band grips the mount 0.1 mm on each side, after the mount's new size.
- The assembly list adds the Cover over the mount.
</said>
<list part="parts/cover.3dm">
...the whole list of the cover...
</list>
<list part="assembly.3dm">
...the whole list of the assembly...
</list>
<fits>
- parts/cover.3dm over parts/mount.3dm: grip, 0.1 mm a side, carried by parts/cover.3dm
</fits>
<hand_steps>
- Print a 5 mm tall slice of the cover first and pull it onto the mount: take 0.1 mm more off each side when it is loose.
</hand_steps>
```

| Tag | What it holds |
| --- | --- |
| `<said>` | One line for each change. It names every object the AI changed on purpose, by its name or its layer. An object that comes out different and is not named here fails the comparison. |
| `<list part="...">` | A whole list of one part, named by its path as the AI was given it. One for each part it changes; a part it does not change gets none. |
| `<list part="assembly.3dm">` | A list of the assembly that places every part with `Import` lines. Only when a part moves, is added or is swapped. |
| `<fits>` | Every fit the AI sized, one on each line: the two parts, the kind, the amount on each side in mm or in, and the part that carries it. Each one is measured. |
| `<hand_steps>` | What only a person can do: inserts and screws to buy and set, a slice to print first, a new part to build before the assembly list. |
| `<cannot>why</cannot>` | In place of the rest: no list can do what the entry asks, or a part it names is missing. |

- The kinds of fit: `slide`, `snug` and `loose` leave a gap; `grip` and
  `press` overlap on purpose.
- A part added in words gets the path the AI gives it in its `<list>` tag,
  and its list is named after that path.
- An answer to a failed try gives every list of the entry again, whole.

## The checks

Each check runs only when the ones before it passed. A problem goes back to
the AI with its numbers.

1. **Form.** The tags can be read; each list names a part the entry may
   write, and only once; no list is empty; a list holds plain ASCII only;
   each line of `<fits>` can be read and names parts of the assembly or of
   the entry.
2. **ListCheck.** The parser reads every list, as the plugin would, and
   names each error with its line. An `Import` of a part that a list of the
   run builds is taken as that list's model, so a new part needs no model
   yet.
3. **The build.** Rhino builds each list out of sight. A list with errors,
   or one that builds nothing, fails. The built models are kept in the
   record, in `built/entry-1/try-1/`.
4. **The comparison.** Each built part is compared with what it replaces,
   object by object: the part; the list an earlier entry of the run wrote
   for it; or, for a new part drawn from a master the assembly does not
   hold, that master. A new part with no such master is compared with
   nothing. Every object that comes out different, that the list does not
   build, or that only the list builds must be named in `<said>`, by its
   name, its layer path or the last level of that path. The limits: the
   boxes within 2 x the part's tolerance of each other, the volume within
   1 percent, and the surfaces within 0.1 mm.
5. **The parts placed together.** The assembly is put together again with
   every changed part as its list builds it: by the assembly list of the
   answer when it has one, else by the assembly with the built parts in
   place of the parts. Each overlap between two parts is judged against the
   parts as they were before the change. One that was there before is no
   problem. One that is new, or deeper than before by more than Rhino can
   measure, is a problem unless `<fits>` declares a `grip` or `press` fit
   for that pair. Each declared fit must measure within 0.05 mm of its
   amount: a gap for `slide`, `snug` and `loose`, an overlap for `grip` and
   `press`.
6. **Pictures for the next try.** When the comparison found a difference,
   Rhino draws each such built part beside its part, the part on the left,
   and the pictures go with the next try.

### What "done" means

An entry is done when every list of one answer passed every check. Its lists
are then written into the output folder, its line `resolved` goes into the
report, and the record lists them. Done does not mean the parts changed:
they change when you build the lists into them. An entry whose answer left
steps for a person is `done with hand steps`.

## Printed parts and fits

With every entry the AI gets the text on fits and fasteners: clearances by
process and by material, the fits of TPU (a flexible plastic), and the holes
and inserts for common screws. It holds the same figures as the
`3d-printing` skill of this repository (a set of instructions an AI tool
reads). The report says which parts are printed, and what must stay true.
To have every printed part sized for printing in one run, without writing
entries, see [Getting printed parts ready](#getting-printed-parts-ready).

- **`goal`** is what every change must keep true, such as
  `every printed part fits the parts it touches once printed`. The AI gets
  it first with each entry. Lines set in under it go on with it. Without a
  goal, the parts must still fit the parts they touch.
- **`printed parts`** names each printed part with its material: `pla`,
  `petg`, `abs`, `asa`, `tpu`, `nylon` or `resin`. Write them in bullets
  under the line (`- parts/cover.3dm: tpu`), or on the line with commas
  between them. A part it leaves out is bought, and keeps its true size.
- **`printed parts: none`** says every part is bought.
- **Without the line,** the AI decides from the names which parts are
  bought, and says so. A part a list changes counts as printed in PLA.

How the AI sizes a fit:

- A bought part keeps its true size, and the printed part carries the
  clearance. Between two printed parts, the one that receives the other
  carries it.
- A TPU part carries its fit with a rigid part, a grip too, and is sized
  after the rigid part's new size. A TPU cover that stretches over a rigid
  part grips it by about 0.1 mm on each side, and gets a step for a person:
  print a short slice first and try it on.
- Every fit it sized goes into `<fits>`, and the run measures it: within
  0.05 mm of what it declares, or the try fails.
- An overlap the change makes fails, unless it is a declared `grip` or
  `press` fit.

Screw holes and threads follow how the parts are made:

| The part is made | A thread under M5 (or #10) | M5 and up |
| --- | --- | --- |
| `fdm`, or no `process` line | A pilot hole for a thread-forming screw (a screw that cuts its own thread), or a heat-set insert hole in a boss or a nut pocket when the entry asks for one | A modeled thread prints, best from M8 with the coarse pitch |
| `resin` | A modeled thread when the entry asks for one, after a print to test the fit | The same |

The part the screw passes through gets a clearance hole, and a counterbore
for the head. A list draws a bought screw, thread and all, with the
`thread` line (see [Threads](syntax.md#threads)). A screw you placed in a
model shows where the hole goes and how big it is. The AI says which joint
it chose and why. No insert goes into TPU: a screw passes through a TPU part
and holds in a rigid one.

## Getting printed parts ready

A part that fits in the model does not always fit once it is printed: holes
print small, the first layers spread, and a soft part has to grip a hard
one. With one line, `- do: 3d-printing`, a report asks the run to size every
printed part so the parts fit together once printed. You do not write an
entry for each part. The run works out the order, asks the AI for one part
at a time, and writes a list for each part, as it does for an entry.

### The new lines

| Line | What it says | Without it |
| --- | --- | --- |
| `- do: 3d-printing` | Size the printed parts for printing. Also read: `3d-print`, `3d printing`, `printing`. | No sizing; the entries run as before. |
| `- path: <folder>` | The folder every path of the report starts at, and the only folder a run writes in (besides the report). A full path, or one from the report's folder; `~` is your home folder. | The folder of the report. |
| `- status: reset`, `open` or `resolved` | `reset` starts over (see below); `open` runs what is left; `resolved` starts nothing. | `open`. |
| `- script: true` | Write a script that rebuilds each part from its list (see below). | No script. |
| `- script-name: <name>` | The script's file name, from `path`. `.bat` or `.cmd` makes a batch file for Windows, `.sh` or no ending a shell script. | `assemblyReport.bat` on Windows, `assemblyReport.sh` elsewhere. |
| `- output:` with part bullets | Name the list file of a part: `  - parts/lid.3dm: lid-list.md`, from `path`. The folder on the `output` line takes every other part. | Lists named after their parts. |

`process` sets the material of a part that names none: `pla` for `fdm` (the
default), `resin` for `resin`. `do: 3d-printing` with `process: none` stops
the run.

### Three ways to name the parts

**None: every part is sized.** Every part the assembly places is sized, in
the material of the process. Use this when every part is printed.

```md
# Assembly Report

- do: 3d-printing
- script: true
- ai-tool: claude
- assembly: enclosure.3dm
- process: fdm
- goal: Fit 3d printed assembly
```

**Parts under the goal: only these are sized.** Every other part is bought:
it keeps its true size, and the printed parts are sized around it. A
material is optional; a remark in round brackets is left out.

```md
# Assembly Report

- path: "C:\Projects\acme-enclosure"
- do: 3d-printing
- output: lists
- script: true
- assembly: enclosure.3dm
- goal: Fit 3d printed assembly
  - parts/base.3dm: petg
  - parts/lid.3dm
  - parts/knob.3dm: tpu (soft grip)
```

On Linux or macOS the `path` line is written `- path: /home/jane/acme-enclosure`
or `- path: ~/acme-enclosure`.

**Nested printed parts: the report gives the order.** Under each part,
`Fits:` names the parts that fit inside it, to any depth. A `NOTE:` line
applies to its part and to every part nested under it. A `Post Process:`
line is work the part's list must do, such as holes for inserts.

```md
# Assembly Report

- status: reset
- do: 3d-printing
- output: lists
- script: true
- script-name: rebuild.bat
- assembly: enclosure.3dm
- goal: Every printed part fits the parts it touches once printed; bought parts keep their size.
- printed parts:
  - parts/sleeve.3dm: tpu
    - NOTE: Ignore the cable of parts/board.3dm
    - Fits:
      - parts/shell.3dm: pla
        - Fits:
          - parts/tray.3dm: pla
            - Post Process: holes for M3 heat-set inserts
```

A part to size must be one the assembly places, or the run stops with the
line that names it.

### The order: from the outside in

Before the first step, Rhino measures once which part surrounds which. From
points spread over each part it looks out in six directions, and counts how
much of the time it meets the other part. A part that is met at least half
of the time, and more than the other way round, is inside. That is how a
soft sleeve counts as around a shell even when the shell's back plate sticks
out past it, which the boxes around the two parts would get wrong.

- A part is sized after every part to size that surrounds it.
- Parts side by side follow one another, the larger first. A peg in a
  through hole counts as only partly inside the plate around it, so it comes
  after the plate by size rather than by nesting.
- With `Fits:` nesting, the report's order wins. When Rhino measures it the
  other way round, the run says so and keeps the report's order.
- Bought parts take no step. They are the neighbors the printed parts fit.

The order, and the shares behind it, are in the terminal and in the record.

### What a step asks, and what it may change

Each step is one part. The AI gets the part, its material, the parts around
it, inside it and touching it (each printed or bought, with its material),
the notes and post process lines that apply, and what earlier steps changed
and why. It also gets the files of the `3d-printing` skill and a short guide
to them, and is asked to:

- size the part so that, once printed, it fits each neighbor by the fit the
  skill gives for that pair of materials and that kind of joint;
- decide which part carries each fit, by the skill's "Who carries the fit":
  grow a cavity or move an inner face rather than an outer face another part
  already fits, keep walls printable, and keep each part where it is;
- never change a bought part;
- change a printed neighbor too, an outer part already sized included, when
  that is the better fix; the neighbor's new list replaces its earlier one;
- declare each fit, so the run measures it, and do the post process lines.

The checks are the ones of an entry, with one difference: a step measures
only the parts it touches, not every pair of the assembly. A step that
changes an earlier part is measured against that part's other neighbors
too, so a change that breaks an earlier fit fails.

### Objects left out of the checks

A note may say to ignore some objects, such as the wires of a bought part or
its screws. The AI may then name those objects, and the checks of that step
leave them out. Each one must quote the note that allows it, word for word
(case and spaces aside):

```text
<leave_out>
- parts/board.3dm: Cable - "Ignore the cable of parts/board.3dm"
</leave_out>
```

A leave-out with no such note fails the check, and the AI tries again.

### Starting over: `status: reset`

With `- status: reset`, a real run first moves what earlier runs wrote into
`.archive` in the folder of `path`, and starts over:

- each record folder goes to `.archive/resolved/<stamp>/`;
- each list a record names as written, and the script a run wrote, go to
  `.archive/`, with `-1`, `-2` when a name is taken.

Nothing is deleted. A part, the assembly, a frozen copy folder (such as
`parts/lid-kept/`, which a part's own list may import) and any file no
record names stay where they are. A file Rhino has open stops the reset
before anything moves. The report loses the `resolved` lines the tool wrote,
and its line becomes `- status: open`. When every step is done, the run
writes `- status: resolved`.

### The script: rebuilding the parts

With `- script: true`, a run that wrote lists also writes a script in the
folder of `path`. Run it when you are ready to change the parts. For each
list, in the order of the steps, it runs:

```text
listModeling --run "<list>" --into "<part>"
```

`--run --into` first copies the part into a dated folder beside it, such as
`parts/.backup/2026-03-01-142530/lid.3dm`. Then it builds the list in Rhino
with the part's units and coordinates, keeps the list in the part (as if you
had pasted it in), and saves the part only when the list built without an
error. The assembly then shows the rebuilt parts where they were. The script
stops at the first list that fails and says which one. The parts built before
it keep their copies.

A batch file runs in cmd. A `.sh` script runs with `sh`, such as in Git Bash
on Windows; a script of the other kind than your system's is written anyway,
with a note. A file of the script's name that the tool did not write is
left alone, and the script takes the next free `-1` name.

### How long it takes

The terminal says after each step how long Rhino and the AI worked on it,
and at the end the totals. The record says the same, and lists each request
to Rhino with its seconds. On a real assembly of seven parts, three of them
printed, Rhino took under a minute for the order and two to three minutes
for each step; the AI's time comes on top.

### A dry run

`listModeling --resolve <folder> --dry-run` shows what a run would do,
without starting Rhino or the AI. For a nested report kept apart from its
models, part of it reads:

```text
Path:     C:\Projects\acme-enclosure\model (from the report, line 3)
          Every relative path of the report starts here, and a run writes only inside it.
Status:   reset (from the report, line 4): a real run first moves what earlier runs wrote into .archive and starts over; the line becomes "status: open"
          It moves into .archive:
            resolved/2026-03-01-101500 -> .archive/resolved/2026-03-01-101500
            lists/lid.md -> .archive/lid.md
            assemblyReport.bat -> .archive/assemblyReport.bat
Do:       3d-printing (from the report, line 5): the printed parts are sized to fit together once printed,
          from the outside in, one step for each part, with the 3d-printing skill
Sized:    parts/sleeve.3dm: tpu
            NOTE: Ignore the cable of parts/board.3dm (for this part and the parts inside it)
          parts/shell.3dm: pla, fits inside parts/sleeve.3dm
          parts/tray.3dm: pla, fits inside parts/shell.3dm
            Post Process: holes for M3 heat-set inserts
          Every other part is bought and keeps its true size.
Script:   C:\Projects\acme-enclosure\model\assemblyReport.bat (the default name on this system): a batch file for cmd
          that rebuilds each part from its list: listModeling --run "<list>" --into "<part>"
          Each part is copied into a .backup folder beside it before it is replaced.

A real run starts Rhino, measures once which part surrounds which, and then sizes the 3 printed parts in one step each,
from the outside in; a step asks the AI as an entry does, with the size guide and the files of the 3d-printing skill.
Its prompt is written once Rhino has measured the order.
AI calls: at most 12 (3 steps, each 1 try and 3 repair rounds).
```

A report with entries as well runs the entries first, then the steps, which
start from the lists the entries wrote.

## Render materials

A list can also say how a part looks in Rhino: its color, and how shiny or
how clear it is. Such a look is a render material. It is not a print
material: `printed parts` says what a part is printed from (`pla`, `tpu`),
and a render material says only how the part looks on the screen.

One line at the left edge of the report asks every list of a run to carry
its render materials:

```text
# Assembly Report

- assembly: enclosure.3dm
- create-materials: true
- goal: Fit the lid to the base.
```

- `yes` and `no` mean `true` and `false`. Without the line it is `false`.
  Any other word is a problem: a run stops on it, and a dry run tells it.
- `--create-materials` with `--resolve` does the same for one run, and wins
  over the line. Nothing is saved.
- `--dry-run` shows
  `Materials: yes, prompts/materials.md is sent with every entry` and where
  the setting came from, or `Materials: no`.

With `true`:

- The AI gets a short text on render materials and one more example list,
  with every entry and with every step of `do: 3d-printing`.
- For each part, Rhino also tells the AI the render materials the part has
  now: each material with its values, the layers that have one, and the
  objects that have one of their own. The AI is told to keep them.
- A part that has none gets one that suits what the report says about it. A
  printed part gets one named after its print material, such as PLA.
- Each list declares its materials in its `# Document` block and sets them
  on its layers or parts. [Materials](syntax.md#materials) on the Syntax
  page explains those lines.
- The check of a list looks at its materials too. A list that builds a part
  and declares no material, or sets a material it does not declare, goes
  back to the AI.

With `false`, or without the line:

- The AI is told in one line to write no material.
- A starting list that has materials keeps them. For such a list that line
  is left out, so its materials are not taken out when the list is written
  again.

Good to know:

- The checks that compare a built part with its part measure shapes. They do
  not compare materials.
- The values are told for a Physically Based material, the kind a list
  makes. A material of another kind, such as Rhino's Plastic or Paint, is
  told to the AI by its name and its kind, without values.
- This setting has been tried with prepared answers only, not yet with a
  real AI tool. Read the materials of a first list before you rely on them.

## Steps left for a person

Some steps only a person can do. The AI lists them in `<hand_steps>`:
inserts and screws to buy and set, a slice to print and try first, a slicer
setting for a plastic that shrinks. The run adds one for each new part:
build its list into its `.3dm` before the assembly list places it.

A step left for a person is in the summary of the run, as
`A step left for a person: ...`, and in the record. The entry counts as
done, and its line in the report ends with `(hand steps left)`.

## The time limit and repair rounds

- **A resolve run has no time limit unless you set one.** The lists for a
  hard change can take the AI a long time. `--timeout 1800` on the command
  line, or `- timeout: 1800` in the report, gives each AI call and each wait
  on Rhino 30 minutes.
- **Lists that fail a check go back to the AI three times.** The AI gets its
  answer, with a number before each line, and what failed, with its
  numbers, and writes every list of the entry again. That makes up to four
  tries for an entry. `--repair-rounds 0` allows no second try, and a higher
  number allows more.
- **An answer that gives up gets one more try.** When the AI answers with
  `<cannot>`, it gets why it gave up and is asked for another way. That try
  is one of the repair rounds. A second give-up ends the entry, and so does
  a give-up on the last try.
- When a limit runs out, the run stops. With `--close` the Rhino it started
  is closed. Without, Rhino stays open so you can see what it waited for.
- **Ctrl+C stops a run at any time.** An AI call is stopped, and Rhino is
  asked to show the assembly. If Rhino is at work, the run stops waiting for
  it and leaves it to finish; with `--close` it is closed. Either way the
  record is written, and the entries that were done keep their lists and
  their `resolved` line, so running the command again goes on with the
  rest. A second Ctrl+C ends the command at once.

## When nothing seems to happen

| What you see | What it means | What to do |
| --- | --- | --- |
| `claude is still working (12 minutes so far, about 40,000 tokens of thinking, 6 files read; ...)` | The AI tool is at work, and the numbers grow while it thinks. A hard entry, a large part or a high effort can take a long time. | Wait, or press Ctrl+C. What the AI tool was asked is in the record, as `entry-1.try-1.prompt.md`. |
| `claude: its service sent nothing for 5 minutes. It asks again ...` | Claude Code got no answer from its service and makes the request again, up to 10 times. Each time can cost 5 minutes. | Wait, or press Ctrl+C and run again later. A lower `effort` gives the service less to do in one go. |
| `claude wrote nothing for 10 minutes, so the call has stalled` | Not even Claude Code reported anything. The call is stopped and made once more; a second stall stops the run. | Run again later. For Claude Code, `claude auth status` in a terminal says whether you are signed in, and `claude auth login` signs in again. |
| `claude is not signed in, so it cannot write the lists. Nothing was started.` | Claude Code's sign-in has run out. The command asked before it started Rhino. | Run `claude auth login` in a terminal, then run the command again. |
| Rhino's window is empty | The run reads the models and builds the lists out of sight. | Look at Rhino's command line: it says which entry the run waits for. The window shows the assembly when the run ends. |

## When an entry fails

Every list goes through [the checks](#the-checks) before it is written.
When a check fails, nothing is written, and what it found goes into the next
try. An entry ends in one of these ways:

| What the run says | What it means | What to do |
| --- | --- | --- |
| `The lists passed every check: mount.md, housing.md, written to ...` | Done. The lists are in the output folder. | Build them into the parts: see [Using a list](#using-a-list). |
| The same, then `A step left for a person: ...` | Done, and the record lists what is left. | Do those steps by hand. |
| `The lists failed a check: ...`, or `failed 2 checks` | One try failed. The next try gets what failed, with its numbers. | Wait for the next try. |
| `The answer gives up: ... Asking once more for another way.` | The AI said no list it knows can do it. It is asked once for another way. | Wait for the next try. |
| `Entry 2 failed after 4 tries. Its answers and what was built are in ...` | Every try failed a check. No list was written. | Read `what went wrong` in `resolution.md`, open the models in `built/`, and write notes for another try. |
| `The answer says the entry cannot be done: ...` | The AI gave up again, or on the last try. No list was written. | Read the reason. Write notes for another try, or make the change by hand. |

A run goes on with the next entry after one that was not done. An entry that
failed or could not be done waits in the next runs until you write notes for
it: see [Trying an entry again](#trying-an-entry-again). What helps most when
an entry fails:

| Try | Why |
| --- | --- |
| Say the change in numbers | "0.4 mm longer on each side" says more than "longer". |
| Name the thing by what Rhino shows | The name of a layer or of an object is what the AI and the comparison go by. |
| Say what must not change | "Keep the openings where they are." |
| Split a large entry | Two small changes fail less often than one large one. |
| Name the affected parts | With `unknown` the AI has to find them among every part. |
| Give each part its list | A part whose starting list builds it as it is needs only the change. With none, the AI writes the whole part from its numbers. Name the list on a `list:` line, or keep it in the part's Embedded List. |

The command also stops before Rhino starts, and names the line of the
report, when the report has no `assembly`; when a part is not found or is
not a Rhino model; when a master is not part of the assembly and the entry
does not add it; when a list a `list:` line names is not there; when
`output` names a file; or when a printed part has no material it knows. It
stops as well when the list checker is not built, and right after Rhino
starts when the plugin is not loaded.

## Trying an entry again

An entry that failed or could not be done is not tried again on its own,
because every try is another call to the AI service. It waits until you say
how to try it. You say that in the record of the run that tried it: notes
under the entry in that run's `resolution.md`. The next run reads them.

1. Open the folder `resolved` beside your report, then the newest folder in
   it, then `resolution.md`.
2. Find the entry, such as `## Entry 2: parts/housing.3dm`. Under it is a
   note between `<!--` and `-->` that lists what you can write.
3. Under the entry's `outcome` line, add your notes as bullets, set in by two
   spaces:

   ```text
   ## Entry 2: parts/housing.3dm

   - issue: the front and the back shell need a screw joint in the bottom corners
   - outcome: could not be done (no room is left in the bottom corners beside the bosses)
     - retry: true
     - do: put a block in each bottom corner of both shells, beside the side
       walls, with the same screw joint as the posts
     - user-support: two M3 screws are placed in housing.3dm on the layer Screws
     - history: [corner blocks by hand](#corner-blocks-by-hand)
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
| any | `- user-resolved: true` | Marks it resolved `by hand` in the report. It asks no AI and writes no list. |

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
- A retry starts from each part's list as a first try does (see
  [Where a part's list starts](#where-a-parts-list-starts)). The lists of
  the last try go with it to read, not to start from.

### Showing how you did it by hand

When you changed a part by hand and want the AI to learn from it, keep how
you worked at the end of `resolution.md`, under a heading `## User Resolved`:

~~~text
## User Resolved

### Corner blocks by hand

- [split.png](img/split.png)
- [patched.png](img/patched.png)

```text
Command: _Box
Command: _BooleanUnion
-- ECHO img/split.png --
Command: _Mirror
Command: _BooleanUnion
-- ECHO img/patched.png --
```
~~~

1. Put your pictures in a folder `img` beside `resolution.md`.
2. In Rhino, press F2 to see the command history, copy the lines you need,
   and paste them into a code block under your heading.
3. Where you took a picture, add a line such as `-- ECHO img/split.png --`.
4. Link the heading from a note under the entry:
   `- history: [corner blocks by hand](#corner-blocks-by-hand)`. The part
   after `#` is the heading in lower case, with hyphens for spaces.

The AI gets your way as one idea among the ways it knows. It takes your way
when the part is like yours, and another way when that fits better.

### What a try again sends

On top of what every entry sends (see
[What is sent, and to whom](#what-is-sent-and-to-whom)):

- what came of the last try: what the AI said, its lists (from its last
  answer that held lists, or the copies the record keeps), what its checks
  said and its last round of what went wrong, with the words "This approach
  did not work. Do not repeat it unless the notes say to.";
- your notes, word for word, and each history they link;
- the pictures your notes and histories name: PNG, JPEG, GIF or WebP files
  inside the folder of the report, at most 5 MB each and 8 in all. They are
  copied into the temporary folder beside the six views. A picture that is
  left out is named in the run and in the record, with why;
- an entry your notes name, such as "as Entry 1 did", with what came of it
  and its lists, up to two;
- what changed in the parts since the last try began: objects that are new,
  changed or gone, such as screws you placed.

Your notes, histories and pictures go to the AI service like the rest of the
entry. A try again costs about what a first try costs, plus your notes and
pictures, and a try that fails can go back to the AI as any try can.

A record of 0.0.0-alpha.3.4.0 or earlier still reads. Its entries have no
lists, so the script its last try ran is sent in their place, marked as an
earlier script from a version that edited parts.

### What the new record keeps

The run that tries an entry again copies your notes into its own record,
under `- notes used: from resolved/2026-01-15-143000/resolution.md`, without
the `retry` line. It copies the histories under its own `## User Resolved`,
with their pictures in its own `img`. So the newest record always holds the
notes to edit: when the entry fails again, add a new `- retry: true` there.

## What Rhino shows at the end

When the run ends, the Rhino it worked in closes. Unless you gave `--close`,
a new Rhino opens, started the way a double click on a model starts it, and
shows one of these:

- **A preview**, when the run wrote a list of the assembly: the assembly as
  the new lists build it. It is the model the checks built, from the
  record's `built` folder.
- **The assembly as it is**, otherwise.

The terminal says which, such as
`The Rhino the run worked in was closed. A new Rhino opens a preview of the assembly as the new lists build it (process id 12345); no part was changed.`
The preview lies in the record: saving it changes none of your models. To
see one part as its list builds it, open it from the record, such as
`built/entry-1/try-2/mount.3dm`.

The Rhino a run works in is started with the run's script. When you edit a
linked block in such a Rhino, it opens the linked part in another Rhino,
and passes on its own start line in a form that no longer reads: that
Rhino shows `File type not supported by Rhinoceros` for the script. The new
Rhino at the end has no script, so a block edit there opens the part as it
should.

## What it does not do

- **It does not change your models.** It writes lists, and you build them.
- **It does not ask before a call.** `--dry-run` shows what would be asked,
  and the record shows what was.
- **It does not pick one entry.** A run carries out every entry that has no
  `resolved` line, from the top down, except one that waits for your notes.
- **It does not try a failed entry again by itself.** Every try costs a
  call, so it waits for `- retry: true` in the record.
- **It does not start from the lists of an earlier run.** Build them into
  the parts, or name them on `list:` lines.
- **It measures overlaps of the parts an answer changes,** and of every part
  when the answer writes a list of the assembly. Look at the assembly for
  the rest.
- **It does not build the assembly list into the assembly.** The preview is
  a model in the record.
- **The AI does not see your models.** It works from measurements, the
  starting lists and six pictures, so a small feature may need to be named
  in the entry.

## What changed from 0.0.0-alpha.3.6.0

- `create-materials: true` in the report, or `--create-materials`, has every
  list of a run declare and set its render materials. See
  [Render materials](#render-materials).
- With it, the AI is told the render materials each part has now.

## What changed from 0.0.0-alpha.3.5.1

- `do: 3d-printing` sizes the printed parts for printing, one step for each,
  from the outside in. See
  [Getting printed parts ready](#getting-printed-parts-ready).
- New lines in the report: `path`, `status`, `do`, `script` and
  `script-name`, and part bullets under `goal` and `output`.
- `listModeling --run <list> --into <part>` rebuilds a part from a list,
  after a copy into a dated `.backup` folder beside it.
- A frozen copy is written fresh from the part each run. A file of that name
  that differs keeps its name, and the new copy takes the next `-2` name.
- The terminal and the record say how long Rhino and the AI worked.

## What changed from 0.0.0-alpha.3.4.0

- A run writes lists and changes no part. The AI no longer writes scripts
  that edit the models, and there are no backups, no `.backup` folders and
  no replaced models.
- New lines in the report: `output`, `goal`, `printed parts`, and `list` for
  the list a part starts from.
- Each part starts from a list, and the AI is told what that list builds of
  the part. A frozen copy stands in for an object no list builds.
- Every list is checked before it is written: its form, ListCheck, a build
  in Rhino, a comparison with the part, and the parts placed together with
  their overlaps and fits.
- A run needs the List Modeling plugin and the list checker.
- Three repair rounds by default, up from two.
- The `resolved` line names the lists an entry wrote.
- A retry gets the lists of the last try and what its checks said. A record
  of an earlier version still reads.
- Lists can draw threads with the `thread` line, and read the solids of a
  model with an `Import` and `actions: select`.

## Options

Every option of the command is on the
[Command Line](command-line.md#options) page. These go with `--resolve`:
`-a`, `-m`, `-e`, `--timeout`, `--process`, `--create-materials`,
`--repair-rounds`, `--close` and `--dry-run`.
