# Resolve - Cheatsheet

Most needed first. Full version: [Resolve](resolve.md). First time here:
the [quickstart](resolve_quickstart.md).

## One-liners

```text
node tools/listModeling --assembly-report C:\Projects\sample\shelf
node tools/listModeling --resolve C:\Projects\sample\shelf --dry-run
node tools/listModeling --resolve C:\Projects\sample\shelf
node tools/listModeling --resolve C:\Projects\sample\shelf --close
node tools/listModeling --resolve C:\Projects\sample\shelf\assembly-report.md
node tools/listModeling --resolve C:\Projects\sample\shelf -a claude -m sonnet -e medium --timeout 1800
```

## The report, `assembly-report.md`

```text
# Assembly Report

- assembly: assembly.3dm
- ai-tool: claude
- model: sonnet
- effort: medium
- process: fdm

## Bracket

- master: parts/bracket.3dm
  - issue: the arm is too short for the new shelf
    - length: +20 mm
  - do: make the arm 20 mm longer, and keep the screw holes where they are
  - affected parts:
    - shelf.3dm
      - do: move the two slots that take the bracket by the same 20 mm
```

| Line | Where | Values |
| --- | --- | --- |
| `assembly` | left edge, once | the assembly's `.3dm`; required |
| `ai-tool`, `model`, `effort` | left edge | as for every job |
| `timeout` | left edge | seconds, or `none` (the default) |
| `process` | left edge | `fdm`, `resin`, `none` |
| `master` | left edge, starts an entry | a `.3dm` |
| `issue`, `do` | in an entry | your own words; several are fine |
| `affected parts` | in an entry | see below; also `affected part`, `affected`, `affects` |
| `resolved` | in an entry | written by the command; delete it to run the entry again |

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
| `- shelf.3dm` | The part follows, and may be changed. |
| `- add: <words>` | A new part, made beside the master and put into the assembly. |
| `- none` | Nothing follows. The same as no `affected parts` line. |
| `- unknown` | Every part of the assembly is measured; each one inside the folder may be changed. |

The master and the assembly may always be changed.

## Where a path is looked for

1. The folder of the report.
2. The folder the command is run from.
3. An affected part: the folder of the master, then of the assembly.
4. An affected part written as a file name alone: the parts the assembly
   links.

## What is written, all inside the folder of the report

| What | Where |
| --- | --- |
| Backup of a part | `.backup/<name>-<MM-DD-YY>.3dm` beside it; `-2`, `-3` for more on one day |
| The changed part | its own file |
| A new part | beside the master |
| The assembly | its own file, backed up the same way |
| The record | `resolved/<YYYY-MM-DD-HHMMSS>/resolution.md`, a copy of the report, `entry-<n>.try-<k>.prompt.md`, `entry-<n>.py`, `entry-<n>.try-<k>.py` |
| What Rhino measured | `entry-<n>.try-<k>.survey.json` in the record, before each try |
| Notes carried forward | under the entry in the new record's `resolution.md`, as `- notes used: from resolved/<stamp>/resolution.md` |
| Pictures of the notes | `img/` in the new record |
| The marker | `- resolved: <day> <time>, resolved/<stamp>/resolution.md`, with `(hand steps left)` when there are |
| The marker for a change you made | `- resolved: <day> <time>, by hand, resolved/<stamp>/resolution.md` |

## Settings, the first that is given wins

| Setting | Option | Line in the report | Default |
| --- | --- | --- | --- |
| AI tool, model, effort | `-a`, `-m`, `-e` | `ai-tool`, `model`, `effort` | your saved settings |
| Time limit | `--timeout <seconds>` or `none` | `timeout` | `none` |
| Repair rounds | `--repair-rounds <n>` | none | 2, so three tries |
| Process | `--process <how>` | `process` | `none`; a new report says `fdm`; threads are chosen as for `fdm` without the line |
| Close Rhino at the end | `--close` | none | Rhino stays open with the assembly |

A `prompt.md` in the folder is not read. The texts on changing solids and on
fits and fasteners are always sent.

## How an entry ends

| Outcome in `resolution.md` | Saved | Tried again | In the report |
| --- | --- | --- | --- |
| `done` | yes | no | `resolved` line |
| `done with hand steps` | yes | no | `resolved` line with `(hand steps left)` |
| `failed`: every try's script failed | no | when the record says `retry: true` | nothing |
| `could not be done`: a script gave up twice, or for good | no | when the record says `retry: true` | nothing |
| `waiting`: failed before, no note asks for a retry | no | when the record says `retry: true` | nothing |
| `done by hand`: the record says `user-resolved: true` | no | no | `resolved` line with `by hand` |
| `not done`: a stop or an error ended the run | no | on the next run | nothing |
| `skipped`, `not reached` | no | on the next run, unless resolved | as it was |

A script that gives up gets one more try with why it gave up, as one of the
repair rounds.

## Trying an entry again

Write notes under the entry in the newest `resolved/<stamp>/resolution.md`,
under its `outcome` line, set in by two spaces. The next run reads them.

```text
## Entry 2: parts/bracket.3dm

- issue: the tab at the top is no longer needed
- outcome: could not be done (a box around the tab would leave a face on the round arch)
  - retry: true
  - do: take the faces of the tab out with the face of the arch under it
  - user-support: two M3 screws are placed in bracket.3dm on the layer Screws
  - history: [tab off by hand](#tab-off-by-hand)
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
- A try again also sends the last try and its script, an entry your notes
  name (up to two), and what changed in the parts since the last try.
- The last try is found by the master and the first issue, in the newest
  record that has it.
- When every entry left waits or was done by hand, no Rhino starts and the
  exit code is 0.

## Checks before anything is saved

- The guard: no `import os`, `subprocess`, `socket`, `open(`, `exec(`,
  `eval(`, `System.IO`, `System.Net`, `RhinoApp.RunScript`, `SaveAs` and the
  like. [The full list](resolve.md#the-ais-scripts-run-on-your-computer).
- The script raised no error.
- Every object it made or changed is valid.
- No fewer closed solids than before, unless the script says it is meant.
- No edge of a changed solid is loose.
- Units as before.
- Something changed, or a step for a person was left.
- A model that was only looked at is unchanged.

## Messages

| Message | What to do |
| --- | --- |
| `the report names no assembly` | Add `- assembly: assembly.3dm`. |
| `<path> was not found` | Correct the path. The message says where it was looked for. |
| `<file> is open in Rhino` | Close it in Rhino. A lock file left by a Rhino that was stopped can be removed. |
| `<file> is outside the folder of the report` | Put the report into a folder that holds the assembly and the parts. |
| `The folder has a report already` | Edit that report, or remove it. |
| `Every entry of the report is resolved already` | Nothing to do. Delete a `resolved` line to run an entry again. |
| `The script was not run: it holds "<word>"` | A note: the guard turned a script down, and the AI is asked again. |
| `Entry <n> failed after <k> tries` | Read `resolution.md`, then write notes with `- retry: true` under the entry there. |
| `which gave up: ... Asking once more for a script that takes another way.` | The script said no way it knows fits. Wait for the next try. |
| `the entry cannot be done` | Read the reason. Write notes for a retry, or make the change and write `- user-resolved: true`. |
| `Entry <n> waits: it failed in ...` (or `could not be done`) | No note asks for a retry. Write `- retry: true` under it in that record. |
| `Entry <n> is tried again: ... asks for it.` | Your notes are read and sent. |
| `Entry <n> was resolved by hand, as ... says.` | The report gets its `by hand` marker. Nothing else to do. |
| `Rhino did not answer within <time>` | Give more time with `--timeout`, or `none`. |
| `claude is still working (<time> so far; ...)` | The AI tool is at work. Wait, or press Ctrl+C. |
| `claude: its service sent nothing ... It asks again` | Claude Code makes the request again. Wait, or stop and run later, perhaps with a lower `effort`. |
| `claude wrote nothing for 10 minutes` | The call stalled and is made once more; a second stall stops the run. Run again later. |
| `claude is not signed in` | Run `claude auth login`, then run again. |
| `Stopping the run.` | Ctrl+C was pressed. The record is still written; done entries keep their marker. |

Exit code 0 means every entry left to do was done, 1 that one was not or
the run failed, and 2 that the call was wrong or the report has a problem.
All of them are in [Exit codes](command-line.md#exit-codes).
