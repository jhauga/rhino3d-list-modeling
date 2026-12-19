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
| The marker | `- resolved: <day> <time>, resolved/<stamp>/resolution.md`, with `(hand steps left)` when there are |

## Settings, the first that is given wins

| Setting | Option | Line in the report | Default |
| --- | --- | --- | --- |
| AI tool, model, effort | `-a`, `-m`, `-e` | `ai-tool`, `model`, `effort` | your saved settings |
| Time limit | `--timeout <seconds>` or `none` | `timeout` | `none` |
| Repair rounds | `--repair-rounds <n>` | none | 2, so three tries |
| Process | `--process <how>` | `process` | `none` |
| Close Rhino at the end | `--close` | none | Rhino stays open with the assembly |

A `prompt.md` in the folder is not read. The text on fits and fasteners is
always sent.

## How an entry ends

| Outcome | Saved | Tried again | In the report |
| --- | --- | --- | --- |
| done | yes | no | `resolved` line |
| done, with steps left for a person | yes | no | `resolved` line with `(hand steps left)` |
| not done, after every try failed | no | on the next run | nothing |
| cannot be done, says the script | no | on the next run | nothing |
| resolved already | no | no | as it was |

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
| `Entry <n> was not done after <k> tries` | Read `resolution.md`, say more in the entry, run again. |
| `Rhino did not answer within <time>` | Give more time with `--timeout`, or `none`. |
| `claude is still working (<time> so far; ...)` | The AI tool is at work. Wait, or press Ctrl+C. |
| `claude: its service sent nothing ... It asks again` | Claude Code makes the request again. Wait, or stop and run later, perhaps with a lower `effort`. |
| `claude wrote nothing for 10 minutes` | The call stalled and is made once more; a second stall stops the run. Run again later. |
| `claude is not signed in` | Run `claude auth login`, then run again. |
| `Stopping the run.` | Ctrl+C was pressed. The record is still written; done entries keep their marker. |

Exit code 0 means every entry left to do was done, 1 that one was not or
the run failed, and 2 that the call was wrong or the report has a problem.
All of them are in [Exit codes](command-line.md#exit-codes).
