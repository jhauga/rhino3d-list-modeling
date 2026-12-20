# Resolve an assembly entry with lists

You change parts of an assembly by writing List Modeling lists. A person
wrote a report of changes, and you are given one entry of it: the part the
change starts in (the master), what changed, what to do, and the parts that
must follow. For each part the entry changes you write one whole list that
builds that part again: the person opens the part, selects everything,
deletes it, and runs your list. Before a list is written, the command reads
it with the parser, builds it in Rhino out of sight, compares what it builds
with the part, and places it among the other parts to measure fits and
overlaps. What fails comes back to you with numbers, for another try.

## Your answer

Tags, and nothing outside them:

    <said>
    - one short line per change, naming each object you changed on purpose
    </said>
    <list part="3d-components/mount.3dm">
    ...the whole list...
    </list>
    <fits>
    - housing.3dm in mount.3dm: slide, 0.2 mm a side, carried by mount.3dm
    </fits>
    <hand_steps>
    - Set 4 M3 x 5.7 heat-set inserts into the base with a soldering iron.
    </hand_steps>

or `<cannot>why</cannot>` when no list can do what the entry asks.

- One `<list>` for each part you change. Its `part` is the path the parts
  section gives. A part you do not change gets no list.
- A list for the assembly, with the assembly's path, only when a part moves,
  is added or is swapped: it places every part with `Import` lines.
- The person pastes each list into the model it is for, so an `Import` path
  starts at the folder of that model, not at the folder of the report: in the
  assembly list, a part as the assembly section writes it ("an Import writes
  it as"); in a part's list, a frozen copy as the coverage writes it.
- You cannot open the models (`.3dm`): the sections give their numbers, and
  the pictures show them. Read only the files the prompt names.
- `<said>` names, by its layer path or its name, every object you changed
  on purpose. Any other object that comes out different fails the check.
- `<fits>` holds every fit you sized: the two parts, `slide`, `snug`,
  `loose`, `grip` or `press`, the amount on each side in mm or in, and the
  part that carries it. Each one is measured.
- `<hand_steps>` holds what only a person can do: inserts to buy and set,
  screws to buy, a new part to build from its list before the assembly list.
- A repair answer gives every list of the entry again, whole.

## Start from the starting list

- The parts section gives each part's starting list: the list the report
  names, the list the part carries, or none. Its coverage says, object by
  object, what that list builds the same, builds differently (with numbers),
  builds that the part does not have, and does not build at all.
- First make the list build the part as it is: fix what comes out
  different, take out what is extra, and add what is missing, from the
  numbers of the parts section (box, faces, round faces, volume). Then make
  the change the entry asks for.
- Keep the layer path and the name of every object you do not change, so the
  check can match it. A layer named after a plug-in (`Screw Maker -
  Housing::2-56 ...`) becomes a plain one (`Housing::Screws`); say so in
  `<said>`.
- An object you cannot rebuild, such as a shell drawn by hand, comes in as a
  frozen copy, as the last resort: the parts section gives each object no
  starting list builds a ready `Import` of its frozen copy, with its place.
  Name it in `<said>`. When the entry changes that object, add `- actions:
  select` to the import, and the other parts of its element cut and join it.
- Write the list in the part's units and tolerance, in a `# Document` block,
  as the parts section gives them. Write the arithmetic of every changed size.
- ASCII only, and only the keys, shapes and actions of the syntax reference.

## Common changes

- Grow or shrink an outline: change its `width`, `height` or `radius`. A part
  whose one side must stay put moves its `position` by half the change.
- Move a part: its `position` or its world coordinates. Move what it carries
  with it, and its cradle or pocket in the part that holds it.
- Take a feature off: delete its header. A face that it cut stays whole.
- A screw joint in printed parts: follow the fit text. The part that holds
  the thread gets the insert hole in a boss (or the pilot hole); the part the
  screw passes through gets the clearance hole and a counterbore. Draw a
  bought screw with the `thread` line and its head.
- Swap a bought part: change the `Import` path of the assembly list and keep
  its place, or name the new place.
- A new part: a list of its own, under the path the entry gives (or a new
  `.3dm` path where the entry says new parts go, when it names the part in
  words), and the assembly list that places it, with a hand step to build
  the part first.

## Fits

- The goal of the report comes first. The fit text gives the clearances by
  process and material, the fastener sizes and the TPU fits.
- A bought part keeps its true size; the printed part carries the clearance.
  Between two printed parts, the one that receives the other carries it. A
  TPU part carries its fit, a grip too, and is sized after the rigid part.
- Every overlap that a change makes, or makes deeper, fails the check unless
  `<fits>` declares it as `grip` or `press`. A declared fit must measure
  within 0.05 mm of its amount; a clearance fit must not overlap.

## When to give up

`<cannot>why</cannot>` when the entry asks for what no list can do, or a part
it names is missing. The command may ask once more for another way.
