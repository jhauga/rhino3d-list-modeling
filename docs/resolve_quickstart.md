<!-- explain-like-i-am-5 -->
# Resolve - Quickstart

> **Work in progress (WIP).** Resolve does not yet work well enough to rely
> on: runs can take hours, some entries cannot be done, and some lists give
> parts that do not fit as asked. Check every list before you build it, and
> every part before you print it.

From a change you write down to new lists for your parts, without the
reasons. The [full page](resolve.md) explains what is sent, what the report
can say and what is written, and the [cheatsheet](resolve_cheatsheet.md) is
the reminder for later.

A list here is a List Modeling list: a text file that the plugin turns into
a Rhino model. Resolve never changes your models. It writes new lists, and
you decide when to build them.

## Options

You type the command in a terminal (a window such as PowerShell), in the
folder of this repository. It always starts with `node tools/listModeling`.

| Option | What it does |
| --- | --- |
| `--assembly-report <folder>` | Writes an `assembly-report.md` into the folder, for you to fill in. |
| `--resolve <folder>` | Carries out every entry of the folder's report that is not done yet, and writes the new lists. |
| `--dry-run` | Shows what would happen. Nothing is started, sent or written, so it costs nothing. |
| `--close` | Closes Rhino when the last entry is done. |
| `--create-materials` | With `--resolve`: the new lists also say how each part looks in Rhino. See [Render materials](resolve.md#render-materials). |
| `--run <list>` | Builds one list into a new Rhino model. |
| `--help` | Shows every option and your saved settings. |

These lines make an entry of the report:

| Line | What it says |
| --- | --- |
| `- master: parts/mount.3dm` | The part the change starts in. |
| `- list: parts/mount.md` | The list that part was built from. You can leave it out. |
| `- issue: ...` | What changed. |
| `- do: ...` | What to do. |
| `- affected parts:` | The parts that have to follow, each on a line under it. `none` when there are none. |

## Before you start

- You need Rhino 8, Node.js 20 or later and this repository on your
  computer.
- You need the List Modeling plugin installed in Rhino. Rhino uses it to
  build the lists.
- You need the list checker, a small program that reads each list for
  mistakes. Install the .NET SDK from Microsoft, then type this once in the
  folder of this repository:

  ```text
  dotnet build tools/listCheck/ListCheck.csproj -c Release
  ```

- You need one AI command line tool that is installed and signed in:
  `claude`, `copilot`, `codex` or `gemini`.
- You need an assembly: a Rhino model that shows its parts as linked blocks
  (copies that follow the part's own file), with the parts in the same
  folder or in folders under it.
- A description of your models, the lists they start from and six
  pictures of them are sent to the AI service behind that tool, under your
  own account, and every call uses your own plan or credit there.
- The AI writes lists, and Rhino checks them out of sight. Your models are
  not changed.

## Resolve your first report

1. Save your work in Rhino. The command reads the models as they are saved.
2. Open a terminal in the folder of this repository.
3. Make the report, for example for the folder
   `C:\Projects\sample\desk-display`:

   ```text
   node tools/listModeling --assembly-report C:\Projects\sample\desk-display
   ```

   The command prints the path of the new `assembly-report.md`.
4. Open `assembly-report.md` in a text editor.
5. Check the line `- assembly:`. It names the Rhino model of your assembly.
6. Look at the line `- ai-tool:`. When it is empty, the command uses the
   first AI tool it finds on your computer. To choose one yourself, write
   its name after the colon, for example `- ai-tool: claude`.
7. Look at the line `- process: fdm`. It says your parts are printed on an
   FDM printer (one that lays down melted plastic), which sets the
   clearances and the kind of screw hole the AI chooses. Change it to
   `resin` or `none` when that is how your parts are made.
8. Add this line under the settings:

   ```text
   - output: lists
   ```

   It says where the new lists go: a folder `lists` beside the report.
   Without it, they go into the folder the terminal is in.
9. Under the settings, write one entry:

   ```text
   - master: parts/mount.3dm
     - issue: the outside walls are too short for the new housing
     - do: make the outside walls 0.4 mm longer on each side, and keep the openings where they are
     - affected parts:
       - none
   ```

10. Save the file.
11. Look at what would happen, without starting anything:

    ```text
    node tools/listModeling --resolve C:\Projects\sample\desk-display --dry-run
    ```

    You should see `Dry run: Rhino is not started, no AI tool is asked and
    nothing is written.` and, under it, `Entry 1` with its master and the
    list it may write: `mount.md (for parts/mount.3dm)`.
12. Carry the report out:

    ```text
    node tools/listModeling --resolve C:\Projects\sample\desk-display
    ```

    Rhino opens, and its window stays empty while the run works. This can
    take several minutes; a line says that the AI tool is still working
    after 1, 2 and 5 minutes. The command ends with
    `Done: 1 of 1 entry; 0 with steps left for a person; 0 not done.`, the
    lists it wrote, and the path of the record.

## Look at the result

1. Open the folder `lists` beside your report. `mount.md` is the new list of
   the mount. It builds the whole part again, with the change.
2. The Rhino the run worked in has closed, and a new Rhino shows the
   assembly. Nothing in it has changed.
3. Open `resolved`, then the folder named after the day and time, then
   `resolution.md`. It says what the AI changed and what each check found.
4. To see the new mount before you use the list, open
   `built/entry-1/try-1/mount.3dm` in that same folder. Rhino built it from
   the list to check it. When the entry took more tries, the last `try`
   folder holds the one that passed.
5. Open `assembly-report.md`. The entry has a new line that starts with
   `- resolved:` and names the list. The next run skips it.

## Build the list into the part

1. In Rhino, open `parts/mount.3dm`.
2. Select everything and delete it.
3. Type `ListModelingPanel` to open the List Modeling panel. Paste the text
   of `mount.md` into the box **Embedded List**, and press **Submit List**.
4. Look at the mount, and save it.

The part now carries its list, so the next change starts from it. A change
can also give you a list of the whole assembly, when parts move or a part is
added: build the parts first, then that list.
[Using a list](resolve.md#using-a-list) has every way to do it.

Until you build a list, there is nothing to take back: delete the list. To
run the entry again, delete its `- resolved:` line.

## Try an entry again

An entry that was not done is not tried again on its own, because every try
is another call to the AI service. It waits until you write how to try it.

1. Open `resolved`, then the newest folder in it, then `resolution.md`.
2. Find the entry, such as `## Entry 1: parts/mount.3dm`.
3. Under its line `- outcome:`, add notes set in by two spaces:

   ```text
     - retry: true
     - do: make the walls longer at their ends, and keep the corner rounds as they are
   ```

4. Save the file.
5. Run `--resolve` again. You should see
   `Entry 1 is tried again: ... asks for it.` Your notes go to the AI with
   the lists of the last try, so it takes another way.

If you made the change yourself in Rhino, write `- user-resolved: true`
under the entry instead. The next run marks it resolved `by hand` and asks
no AI. [Trying an entry again](resolve.md#trying-an-entry-again) has every
line you can write, and how to show the AI the steps you took by hand.

## Get printed parts ready to print

To size every printed part so the parts fit once printed, with no entries:

1. Write a report with these lines in the folder of your assembly:

   ```md
   # Assembly Report

   - do: 3d-printing
   - process: fdm
   - script: true
   - assembly: enclosure.3dm
   - goal: Fit 3d printed assembly
   ```

   Every part the assembly places is sized, in PLA. If some parts are bought,
   name the printed ones under `goal` instead, one bullet each, such as
   `  - parts/lid.3dm: petg`.
2. Run a dry run:

   ```text
   node tools/listModeling --resolve C:\Projects\acme-enclosure --dry-run
   ```

   You should see `Sized:` with the parts, the script's name, and
   `AI calls: at most ...`.
3. Run it without `--dry-run`. You should see
   `The order, from the outside in: ...`, then one step for each part.
4. At the end, the run names the script, such as
   `C:\Projects\acme-enclosure\assemblyReport.bat`. Run it when you are
   ready. It copies each part into a `.backup` folder beside it, then rebuilds
   it from its list.

[Getting printed parts ready](resolve.md#getting-printed-parts-ready) has
the other ways to name the parts, the order, notes, and starting over with
`- status: reset`.

## If something goes wrong

- `the report names no assembly`: add a line such as
  `- assembly: assembly.3dm` at the left edge of the report.
- `... was not found`: the path of a part is wrong. The message says where
  the command looked.
- `The lists cannot be checked: ...`: the list checker is not built yet.
  See [Before you start](#before-you-start).
- `The List Modeling plugin is not loaded in Rhino`: install the plugin in
  Rhino, then run again.
- `Entry 1 failed after 4 tries`: every try's lists failed a check, and no
  list was written. Read what went wrong in `resolution.md`, then write
  notes for another try, as in [Try an entry again](#try-an-entry-again).
  [When an entry fails](resolve.md#when-an-entry-fails) has more.
- `The answer says the entry cannot be done: ...`: the AI gave up twice, or
  on its last try, with a reason. Write notes for another try, or make the
  change by hand and write `- user-resolved: true`.
- `Entry 1 waits: ...`: an earlier run could not do it, and no note asks
  for a retry. Write `- retry: true` under it in the record the line names.
- The lists are not where you looked: without an `- output:` line they go
  into the folder the terminal was in. The line of the run that starts with
  `Done:` names the folder.
