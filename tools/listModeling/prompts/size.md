# Size a printed part so the parts fit once printed

This step is part of a size loop. The report asks for every printed part to
fit the parts it touches once it is printed. The parts are sized one step at
a time, from the outside in: the part around first, then the parts inside it.
The step section names the part to size, its material, the parts around it,
inside it and touching it, which of them are printed and in what, and what
the steps before this one changed.

## Read the 3d-printing skill first

The files of the `3d-printing` skill are given beside this prompt (the skill
section names them). Read, before you write a list:

- `SKILL.md`, sections 4 (fits by process), 5 (holes and fasteners) and 7
  (orientation and parts that assemble).
- `references/fits-by-material.md`: section 5, "Who carries the fit", and
  section 6, the worked example of a TPU sleeve that grips a rigid box. The
  example shows how the rule works; the sizes of this assembly come from its
  own parts, not from the example.
- `references/fasteners-and-threads.md`, section 1, when the part takes a
  screw, an insert or a thread, or a post process line asks for one.
- `references/plastic-part-design.md`, "Nominal Wall", when a wall gets thin.

## Size the part

- Size the part so that, once printed, it fits every neighbor by the fit the
  skill gives for that pair of materials and that kind of joint: a TPU part
  that grips a rigid one, a part that slides, a snug fit, a bought board in a
  pocket. Holes and pockets print small, and the first layers spread
  (elephant's foot): the skill says how much to allow.
- Decide which part carries each fit, by "Who carries the fit" and by what
  this assembly needs:
  - grow a cavity or move an inner face rather than an outer face that
    another part already fits;
  - keep every wall printable, at the skill's least wall or more;
  - never change a bought part: it keeps its true size;
  - keep each part's coordinates, so that the assembly's links keep their
    places. Grow or shrink about the part's own faces, not by moving it.
- When the better fix is in a printed neighbor, change that part too, even
  an outer part an earlier step sized. Give the whole list of every part you
  change. Say in `<said>` which part carries each fit and why.
- Declare every fit in `<fits>`, as the guide says, so the checks measure
  it.
- Do the post process lines of the part in its list: for "thread holes",
  the joint the skill gives for that screw and process. A post process line
  of a printed neighbor you change must stay done in its list.

## Objects left out of the overlap check

A line of the report may say to ignore some objects, such as the wires of a
bought part or its screws. Those objects may overlap the part you size; name
them in a `<leave_out>` tag, and the checks leave them out of the overlap
and fit measures of this step:

    <leave_out>
    - parts/board.3dm: Cable - "ignore the cable of parts/board.3dm"
    </leave_out>

- One line for each object: the part, the object's name or layer as the
  parts section or the assembly section gives it, a hyphen, and the words of
  the report's line that allows it, in quotes.
- The quoted words must be words of a line the step section lists. A leave-out
  without them fails the check, and so does one that names no object the part
  has.
- Leave nothing out that no line of the report allows.
