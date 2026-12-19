<!-- explain-like-i-am-5 -->
# Resolve - Quickstart

From a change you write down to changed parts in Rhino, without the reasons.
The [full page](resolve.md) explains what is sent, what the report can say
and what is written, and the [cheatsheet](resolve_cheatsheet.md) is the
reminder for later.

## Options

You type the command in a terminal (a window such as PowerShell), in the
folder of this repository. It always starts with `node tools/listModeling`.

| Option | What it does |
| --- | --- |
| `--assembly-report <folder>` | Writes an `assembly-report.md` into the folder, for you to fill in. |
| `--resolve <folder>` | Carries out every entry of the folder's report that is not done yet. |
| `--dry-run` | Shows what would happen. Nothing is started, sent or written, so it costs nothing. |
| `--close` | Closes Rhino when the last entry is done. |
| `--help` | Shows every option and your saved settings. |

These lines make an entry of the report:

| Line | What it says |
| --- | --- |
| `- master: parts/bracket.3dm` | The part the change starts in. |
| `- issue: ...` | What changed. |
| `- do: ...` | What to do. |
| `- affected parts:` | The parts that have to follow, each on a line under it. `none` when there are none. |

## Before you start

- You need Rhino 8, Node.js 20 or later and this repository on your
  computer.
- You need one AI command line tool that is installed and signed in:
  `claude`, `copilot`, `codex` or `gemini`.
- You need an assembly: a Rhino model that shows its parts as linked blocks,
  with the parts in the same folder or in folders under it.
- A description of your models and six pictures of them are sent to the AI
  service behind that tool, under your own account, and every call uses your
  own plan or credit there.
- The AI answers with a script, and the command runs it in Rhino with your
  rights. Each part is backed up before it is replaced. For a first try,
  work on a copy of your folder.

## Resolve your first report

1. Close the assembly and its parts in Rhino.
2. Open a terminal in the folder of this repository.
3. Make the report, for example for the folder `C:\Projects\sample\shelf`:

   ```text
   node tools/listModeling --assembly-report C:\Projects\sample\shelf
   ```

   The command prints the path of the new `assembly-report.md`.
4. Open `assembly-report.md` in a text editor.
5. Check the line `- assembly:`. It names the Rhino model of your assembly.
6. Look at the line `- ai-tool:`. When it is empty, the command uses the
   first AI tool it finds on your computer. To choose one yourself, write
   its name after the colon, for example `- ai-tool: claude`.
7. Under the settings, write one entry:

   ```text
   - master: parts/bracket.3dm
     - issue: the arm is too short for the new shelf
     - do: make the arm 20 mm longer, and keep the screw holes where they are
     - affected parts:
       - none
   ```

8. Save the file.
9. Look at what would happen, without starting anything:

   ```text
   node tools/listModeling --resolve C:\Projects\sample\shelf --dry-run
   ```

   You should see `Dry run: Rhino is not started, no AI tool is asked and
   nothing is written.` and, under it, `Entry 1` with its master and the
   files that could be replaced.
10. Carry the report out:

    ```text
    node tools/listModeling --resolve C:\Projects\sample\shelf
    ```

    Rhino opens, and its window stays empty while the run works. This can
    take several minutes; a line says that the AI tool is still working
    after 1, 2 and 5 minutes. The command ends with
    `Done: 1 of 1 entries; 0 with steps left for a person; 0 not done.` and
    the path of the record.

## Look at the result

1. Rhino is still open and shows the assembly. Look at the changed part.
2. Open the folder `parts`. The part as it was is in the folder `.backup`,
   under its name and the date.
3. Open `resolved`, then the folder named after the day and time, then
   `resolution.md`. It says what the script changed, with sizes before and
   after.
4. Open `assembly-report.md`. The entry has a new line that starts with
   `- resolved:`. The next run skips it.

To take the change back, copy the backup over the part. To run the entry
again, delete its `- resolved:` line.

## If something goes wrong

- `the report names no assembly`: add a line such as
  `- assembly: assembly.3dm` at the left edge of the report.
- `... was not found`: the path of a part is wrong. The message says where
  the command looked.
- `... is open in Rhino`: close that model in Rhino, then run again.
- `... is outside the folder of the report`: put the report into a folder
  that holds the assembly and every part to change.
- `Entry 1 was not done after 3 tries`: every script failed, and nothing was
  changed. Say more in the entry, in numbers, and run again.
  [When an entry fails](resolve.md#when-an-entry-fails) has more.
- `the entry cannot be done`: the script itself said so, with a reason.
  Change the entry, or do the change by hand.
