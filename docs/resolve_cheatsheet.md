# Resolve - Cheatsheet

Most needed first. Full version: [Resolve](resolve.md). First time here:
the [quickstart](resolve_quickstart.md).

> **Work in progress (WIP).** Runs can take hours, some entries cannot be
> done, and some lists give parts that do not fit as asked. Check every list
> and every part.

## One-liners

```text
node tools/listModeling --assembly-report C:\Projects\sample\desk-display
node tools/listModeling --resolve C:\Projects\sample\desk-display --dry-run
node tools/listModeling --resolve C:\Projects\sample\desk-display
node tools/listModeling --resolve C:\Projects\sample\desk-display --close
node tools/listModeling --resolve C:\Projects\sample\desk-display\assembly-report.md
node tools/listModeling --resolve C:\Projects\sample\desk-display -a claude -m sonnet -e medium --timeout 1800
node tools/listModeling --run C:\Projects\sample\desk-display\lists\mount.md
node tools/listModeling --run C:\Projects\sample\desk-display\lists\mount.md --into C:\Projects\sample\desk-display\parts\mount.3dm
C:\Projects\sample\desk-display\assemblyReport.bat
dotnet build tools/listCheck/ListCheck.csproj -c Release
```

`--into` rebuilds a part from its list after a copy into `.backup` beside
it; `assemblyReport.bat` is the script a run with `script: true` writes.
The last line builds the list checker once; a run needs it.

## The report, `assembly-report.md`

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
```

| Line | Where | Values |
| --- | --- | --- |
| `assembly` | left edge, once | the assembly's `.3dm`; required |
| `ai-tool`, `model`, `effort` | left edge | as for every job |
| `timeout` | left edge | seconds, or `none` (the default) |
| `process` | left edge | `fdm`, `resin`, `none` |
| `create-materials` | left edge | `true` has every list declare and set its render materials (how a part looks, not what it is printed from); default `false` |
| `output` | left edge | the folder for the lists, from `path`; not a file; bullets `<part>.3dm: <list>.md` name a part's list file |
| `goal` | left edge | what every change keeps true; lines set in under it go on with it; with `do`, bullets `<part>.3dm[: <material>]` are the parts to size |
| `printed parts` | left edge | bullets `<part>.3dm: <material>`, or on the line with commas, or `none`; under a part: `NOTE:`, `Fits:` (nested parts), `Post Process:` |
| `path` | left edge | the folder every path starts at and a run writes in; full, from the report's folder, or `~`; default: the report's folder |
| `status` | left edge | `reset` (archive earlier runs, start over), `open` (default), `resolved` (start nothing) |
| `do` | left edge | `3d-printing`: size the printed parts for printing, from the outside in |
| `script` | left edge | `true` writes a script that rebuilds each part from its list; default `false` |
| `script-name` | left edge | the script's name from `path`: `.bat`, `.cmd`, `.sh` or no ending; default `assemblyReport.bat` (Windows) or `.sh` |
| `master` | left edge, starts an entry | a `.3dm` |
| `list` | under `master`, an affected part or an `add` line | the list that part starts from, from the folder of the report |
| `issue`, `do` | in an entry | your own words; several are fine |
| `affected parts` | in an entry | see below; also `affected part`, `affected`, `affects` |
| `resolved` | in an entry | written by the command; delete it to run the entry again |

- Materials: `pla`, `petg`, `abs`, `asa`, `tpu`, `nylon`, `resin`. A part
  not named is bought and keeps its true size. Without the line, the AI
  decides, and a changed part counts as PLA.
- Bullets: `-`, `*` or `+`. Case, spaces and hyphens in a line's name do not
  matter.
- Notes that are skipped: a line that starts with `()->` or `()=>`, and
  anything inside `<!--` and `-->`.
- A `##` heading names a group. Any other line at the left edge is context
  for the AI.
- Everything in an entry goes to the AI as written.

## Affected parts

| You write | Meaning |
| --- | --- |
| `- housing.3dm` | The part follows; the AI may write its list. |
| `- add: parts/cover.3dm` | A new part under this name, with its list and an assembly list that places it. |
| `- add: <words>` | A new part; the AI gives it a `.3dm` name inside the folder of the report. |
| `- none` | Nothing follows. The same as no `affected parts` line. |
| `- unknown` | Every part of the assembly is measured; the AI may write a list for each. |

The master's list may always be written. An assembly list may be written
when the entry adds a part, names the assembly, says `unknown`, or starts in
a part the assembly does not hold. Such a master needs an `add` line or the
assembly among its affected parts.

## Where a path is looked for

1. The folder of the report.
2. The folder the command is run from.
3. An affected part: the folder of the master, then of the assembly.
4. An affected part written as a file name alone: the parts the assembly
   links.

`output` and `list` paths start at the folder of the report.

## Where the lists go

| Rule | Detail |
| --- | --- |
| Folder | The `output` folder, made when missing; without the line, `path` when the report has one, else the folder the command is run in |
| Named file | `output` bullet `parts/lid.3dm: lid-list.md`, from `path`; written over only when a record says the tool wrote it, else `lid-list-1.md` |
| Name | After the part: `mount.md`; the assembly's `assembly.md` |
| Name taken | `mount-1.md`, `mount-2.md`, ...; no file is ever written over |
| One name per part per run | A later entry that changes the part writes the same file again |
| When | Only when every list of the answer passed every check |
| Import paths | From the folder of the model the list is for: the part's folder, or the assembly's |
| Frozen copies | `<part>-kept/<object>.3dm` beside the part, when an answer imports one |

## Using a list

1. Open the part, such as `parts/mount.3dm`.
2. Select everything and delete it.
3. Paste the list into the panel's **Embedded List** and press **Submit
   List**; or **Import File to Embedded List** from the panel's menu, then
   **Submit List**; or **Load List**.
4. Save. The part now carries the list.

- Or `listModeling --run <list>`: a new model in the list's folder, named by
  `FileName`, with no embedded list. Copy it over the part. Not for a list
  that imports a frozen copy: `--run` starts paths at the list's folder.
- Build the changed parts first, then the assembly list: an `Import` places
  a part by the center of its box.
- A new part: build its list into its `.3dm` before the assembly list.
- Pasted into Embedded List, an `Import` path starts at the folder of the
  open model, which is how the run writes and checks every list; run from
  the file, at the list's folder.

## Where a part's list starts

| Order | Starting list | Record says |
| --- | --- | --- |
| 1 | a `list:` line of the report | `the list the report names` |
| 2 | the list the part carries (Embedded List) | `the list the part carries` |
| 3 | none: written from the measured numbers and the pictures | `none; the list is written from the part's numbers` |
| in a run | the list an earlier entry of the same run wrote | `the list mount.md, which an earlier entry of this run wrote` |

- A later run does not start from an earlier run's lists: build them in, or
  name them on `list:` lines.
- A `list:` file that is not there stops a run.
- Coverage, object by object: `built the same`, `built differently` (with
  extents, volume, surface), `built, but the part does not have it`,
  `not built`.
- An object not built is offered as a frozen copy: an `Import` of
  `<part>-kept/<object>.3dm` that lands where it is; `actions: select` lets
  the element cut it.

## The answer

| Tag | Holds |
| --- | --- |
| `<said>` | One line per change; names every object changed on purpose, by name, layer path or the layer's last level |
| `<list part="parts/mount.3dm">` | One whole list for each part changed |
| `<list part="assembly.3dm">` | Only when parts move, are added or are swapped |
| `<fits>` | `parts/cover.3dm over parts/mount.3dm: grip, 0.1 mm a side, carried by parts/cover.3dm` |
| `<hand_steps>` | What only a person can do |
| `<leave_out>` | Size steps: `parts/board.3dm: Cable - "<the words of the note that allows it>"`; left out of that step's checks |
| `<cannot>why</cannot>` | Gives up; nothing else is read |

Fit kinds: `slide`, `snug`, `loose` (a gap); `grip`, `press` (an overlap).
Nothing outside the tags is read.

## The checks, in order

Each only when the ones before passed.

1. Form: the tags, the parts each list names, plain ASCII, the fit lines.
2. ListCheck: the parser, with line numbers.
3. Build: each list in Rhino, out of sight; errors or nothing built fail.
4. Compare with the part (or this run's earlier list, or the master a new
   part is drawn from): every object that differs must be named in
   `<said>`. Limits: box 2 x tolerance, volume 1 percent, surface 0.1 mm.
5. Placed together: an overlap that is new or deeper than before fails
   unless a `grip` or `press` fit declares it; each declared fit within
   0.05 mm of its amount.
6. After a failed comparison: pictures of the built part beside the part go
   with the next try.

Done = every list of one answer passed every check, and is written. The
parts change only when you build the lists into them.

## What is written

| What | Where |
| --- | --- |
| Lists | the output folder, as above |
| Frozen copies | `<part>-kept/` beside the part |
| The record | `resolved/<YYYY-MM-DD-HHMMSS>/resolution.md`, a copy of the report, `entry-<n>.<list name>`, `entry-<n>.try-<k>.prompt.md`, `entry-<n>.try-<k>.answer.md`, `entry-<n>.try-<k>.survey.json` |
| Built models | `built/entry-<n>/coverage/` and `built/entry-<n>/try-<k>/` in the record |
| Notes carried forward | under the entry in the new record's `resolution.md`, as `- notes used: from resolved/<stamp>/resolution.md` |
| Pictures of the notes | `img/` in the new record |
| The marker | `- resolved: <day> <time>, resolved/<stamp>/resolution.md, lists: mount.md, housing.md`, with `(hand steps left)` when there are |
| The marker for a change you made | `- resolved: <day> <time>, by hand, resolved/<stamp>/resolution.md` |
| A size step | `## Step <n>: size <part> (<material>)` in `resolution.md`, with `- time:` and `- rhino requests:`; files `step-<n>.try-<k>.*` |
| The script | `script-name`, or `assemblyReport.bat` / `.sh` at `path`; marked `written by listModeling --resolve` |
| A reset | `.archive/resolved/<stamp>/`, and the lists and script in `.archive/` |
| A part's copy, from the script | `<part folder>/.backup/<YYYY-MM-DD-HHMMSS>/<part>.3dm` |

No model is written: no part, no assembly, no backup.

## Settings, the first that is given wins

| Setting | Option | Line in the report | Default |
| --- | --- | --- | --- |
| AI tool, model, effort | `-a`, `-m`, `-e` | `ai-tool`, `model`, `effort` | your saved settings |
| Time limit | `--timeout <seconds>` or `none` | `timeout` | `none` |
| Repair rounds | `--repair-rounds <n>` | none | 3, so four tries |
| Process | `--process <how>` | `process` | `none`; a new report says `fdm`; threads are chosen as for `fdm` without the line |
| Render materials | `--create-materials` | `create-materials` | `false`: the AI is told to write no material, and a starting list keeps the ones it has |
| Output, goal, printed parts | none | `output`, `goal`, `printed parts` | the folder the command is run in; no goal; the AI decides |
| Close Rhino at the end | `--close` | none | the run's Rhino closes, and a new Rhino opens the assembly or the preview |

A `prompt.md` in the folder is not read. The syntax reference, three example
lists and the text on fits and fasteners are always sent; the text on
placing parts when the assembly may change. With `create-materials: true`,
the text on render materials and a fourth example list are sent too, and each
part's render materials are told with its measurements.

## How an entry ends

| Outcome in `resolution.md` | Lists written | Tried again | In the report |
| --- | --- | --- | --- |
| `done` | yes | no | `resolved` line with its lists |
| `done with hand steps` | yes | no | `resolved` line with `(hand steps left)` |
| `failed`: every try failed a check | no | when the record says `retry: true` | nothing |
| `could not be done`: gave up twice, or on the last try | no | when the record says `retry: true` | nothing |
| `waiting`: failed before, no note asks for a retry | no | when the record says `retry: true` | nothing |
| `done by hand`: the record says `user-resolved: true` | no | no | `resolved` line with `by hand` |
| `not done`: a stop or an error ended the run | no | on the next run | nothing |
| `skipped`, `not reached` | no | on the next run, unless resolved | as it was |

An answer that gives up gets one more try with why it gave up, as one of the
repair rounds.

## At the end

The Rhino the run worked in closes. A new Rhino opens, as a double click on a
model starts it, so a linked block opens there as it should:

| The new Rhino shows | When |
| --- | --- |
| A preview: the assembly as the new lists build it, from the record's `built` folder | the run wrote an assembly list |
| The assembly as it is | otherwise |

`--close` opens no new Rhino. Saving the preview changes none of your
models.

## Trying an entry again

Write notes under the entry in the newest `resolved/<stamp>/resolution.md`,
under its `outcome` line, set in by two spaces. The next run reads them.

```text
## Entry 2: parts/housing.3dm

- issue: the front and the back shell need a screw joint in the bottom corners
- outcome: could not be done (no room is left in the bottom corners beside the bosses)
  - retry: true
  - do: put a block in each bottom corner of both shells, beside the side walls
  - user-support: two M3 screws are placed in housing.3dm on the layer Screws
  - history: [corner blocks by hand](#corner-blocks-by-hand)
  - image: img/shot.png
```

| Line | Meaning |
| --- | --- |
| `retry: true` | Try the entry again with every note. `yes` works too. |
| `do` | What to do differently. |
| `user-support` | What you added to the models to help, and where. |
| `history` | A link to a heading under `## User Resolved` at the end of the file. |
| `image` | A picture from the folder of the record. |
| `user-resolved: true` | You made the change. The report gets a `by hand` marker, with no AI call. Also `resolved by hand: true`. |
| any other line | Sent to the AI word for word. |

- A history is a heading under `## User Resolved` with your pictures and a
  code block of Rhino's command history (F2). A line
  `-- ECHO img/split.png --` marks where a picture was taken.
- Pictures: PNG, JPEG, GIF or WebP inside the folder of the report, at most
  5 MB each and 8 in all.
- A try again also sends the last try's lists, what its checks said and its
  last round, an entry your notes name (up to two, with its lists), and what
  changed in the parts since the last try. A record of 0.0.0-alpha.3.4.0 or
  earlier sends its script instead.
- The last try is found by the master and the first issue, in the newest
  record that has it.
- When every entry left waits or was done by hand, no Rhino starts and the
  exit code is 0.

## Messages

| Message | What to do |
| --- | --- |
| `the report names no assembly` | Add `- assembly: assembly.3dm`. |
| `<path> was not found` | Correct the path. The message says where it was looked for. |
| `<part> is not a part of assembly.3dm, and this entry does not add it` | Add `- add: <new part>`, or name the assembly under `affected parts`. |
| `the list <path> was not found` | Correct the `list:` line. |
| `"output" names a file` | `output` takes a folder. |
| `<part> under "printed parts" has no material` | Write `<part>.3dm: pla`, or another material. |
| `The lists cannot be checked: ...` | Build the checker: `dotnet build tools/listCheck/ListCheck.csproj -c Release`. |
| `The List Modeling plugin is not loaded in Rhino` | Install the plugin in that Rhino. |
| `The folder has a report already` | Edit that report, or remove it. |
| `Every entry of the report is resolved already` | Nothing to do. Delete a `resolved` line to run an entry again. |
| `The lists passed every check: ... written to ...` | Build the lists into the parts. |
| `The lists failed a check: ...` | A note: the AI is asked again with what failed. |
| `Entry <n> failed after <k> tries` | Read `resolution.md` and `built/`, then write notes with `- retry: true` under the entry there. |
| `The answer gives up: ... Asking once more for another way.` | Wait for the next try. |
| `The answer says the entry cannot be done: ...` | Read the reason. Write notes for a retry, or make the change and write `- user-resolved: true`. |
| `Entry <n> waits: it failed in ...` (or `could not be done`) | No note asks for a retry. Write `- retry: true` under it in that record. |
| `Entry <n> is tried again: ... asks for it.` | Your notes are read and sent. |
| `Entry <n> was resolved by hand, as ... says.` | The report gets its `by hand` marker. Nothing else to do. |
| `Rhino did not answer within <time>` | Give more time with `--timeout`, or `none`. |
| `claude is still working (<time> so far; ...)` | The AI tool is at work. Wait, or press Ctrl+C. |
| `claude: its service sent nothing ... It asks again` | Claude Code makes the request again. Wait, or stop and run later, perhaps with a lower `effort`. |
| `claude wrote nothing for 10 minutes` | The call stalled and is made once more; a second stall stops the run. Run again later. |
| `claude is not signed in` | Run `claude auth login`, then run again. |
| `Stopping the run.` | Ctrl+C was pressed. The record is still written; done entries keep their lists and marker. |
| `The order, from the outside in: ...` | Rhino measured which part surrounds which; the steps follow it. |
| `Rhino worked <time> on this step, claude <time>.` | The time of one size step. |
| `A leave-out must quote the note that allows it, word for word.` | A note: the AI is asked again. |
| `<part> is not one of the parts assembly.3dm places` | A part to size must be placed in the assembly. |
| `status: reset: ... moved into .archive` | Earlier runs' records, lists and script are in `.archive`. |
| `The report says status: resolved` | Nothing to do. Write `- status: reset` to start over. |
| `The script ... rebuilds the <n> parts from their lists` | Run it when you are ready to change the parts. |

Exit code 0 means every entry left to do was done (or waits for notes), 1
that one was not or the run failed, and 2 that the call was wrong or the
report has a problem. All of them are in
[Exit codes](command-line.md#exit-codes).
