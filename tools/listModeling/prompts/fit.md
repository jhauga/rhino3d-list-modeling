# Fits and fasteners

Parts in this run must fit each other or bought hardware. Where a number in
this text differs from a text above it, this text wins. The line "Made by"
after the description names how the parts are made; without it, use the FDM
column.

## Clearance

- Clearance is the gap on one side of a part. An opening is larger than the
  part that goes into it by twice the clearance across a width or a
  diameter. With `radius`, add the clearance once.
- One part keeps its true size: a bought part, else the part that is harder
  to make again, else the part that goes in. All the clearance goes on the
  other part. Say in the opening comment which part got it, and how much on
  each side.
- Add clearance only across the directions a part fits in. Along a face
  that must end flush, add none.
- Use the fit the description names. Without one: removable.

| Fit | FDM, each side | Resin, each side |
| --- | --- | --- |
| press | 0 to 0.05 | 0 to 0.03 |
| snug | 0.1 to 0.15 | 0.05 |
| removable | 0.2 | 0.05 to 0.1 |
| sliding | 0.3 to 0.4 | 0.1 to 0.15 |
| printed in place | 0.4 to 0.5 | 0.15 to 0.25 |

## Materials

The report's "printed parts" line, or the description, may name what each
printed part is made of: pla, petg, abs, asa, tpu, nylon or resin. A part
that a "printed parts" line leaves out is bought and keeps its true size.

- PLA, PETG, ABS, ASA and nylon take the clearance table above; no maker
  gives them other clearances. Resin takes its column.
- Model every part at its true size. ABS and ASA shrink about 0.7 percent
  as printed and nylon about as much, which the slicer's shrink factor for
  the material makes up: for a part of one of these longer than about 50 mm,
  a hand step says to set it. Nylon also grows with moisture: give it the
  upper end of a sliding fit along a long face.
- TPU (flexible, 95A unless named) takes the table below. It prints a
  little oversize, so its openings come out small.
- A TPU part with a rigid part carries the fit, the grip as well as a
  clearance: the rigid part keeps the size its other fits gave it. Size the
  rigid part first, then the TPU part from the rigid part's new size.
- Grip: the TPU part's opening is smaller than the rigid part by the
  table's amount on every side it fits across, and its inside rounds are
  smaller by the same amount. A part that pokes through the TPU part (a
  screw head) gets the loose fit there.
- TPU walls: 1.2 mm at the least, 1.5 to 2.5 mm for a part that grips.
- No heat-set insert goes into TPU: it is too soft to hold one. A screw
  passes through a TPU part in a clearance hole and holds in a rigid part.
- A TPU part that grips gets a hand step: print a 5 mm tall slice of it
  first, pull it onto the rigid part, and take 0.1 mm more off each side when
  it is loose, or give 0.1 mm back when it will not go on.

| Parts | Fit | Each side, mm | How it holds |
| --- | --- | --- | --- |
| TPU sleeve or cover over a rigid part, no lip | grip | 0.1 smaller (0 to 0.15 smaller) | The TPU stretches over the rigid part |
| TPU case whose lip wraps past the rigid part's widest line | snap | 0.2 to 0.3 | The lip holds it on |
| TPU walls that hug a rigid part, no lip | snug | 0.3 to 0.5 | Friction only |
| TPU part that goes on and off freely, or slides on a rigid part | loose | 0.6 or more | Barely holds |
| TPU with TPU | tight, normal, loose | 0.25, 0.40, 0.50 | As named |

## Fasteners

The part a screw passes through gets the clearance hole. Only the part that
holds the thread gets a pilot hole, an insert hole or a nut pocket. Sizes in
millimeters; take the insert, nut or screw the description names when it
gives other sizes.

| Thread | Clearance hole | Thread-forming pilot | Nut pocket across flats x depth | Counterbore across x deep | Heat-set insert hole x depth, boss |
| --- | --- | --- | --- | --- | --- |
| M2 | 2.4 | 1.7 to 1.8 | 4.2 x 1.8 | 4.8 x 2.3 | 3.3 x 4, boss 7 |
| M2.5 | 2.9 | 2.2 to 2.3 | 5.2 x 2.2 | 5.5 x 2.8 | none |
| M3 | 3.4 | 2.6 to 2.8 | 5.7 x 2.6 | 6.5 x 3.3 | 4.1 x 6.7, boss 8 |
| M4 | 4.5 | 3.5 to 3.7 | 7.2 x 3.4 | 8 x 4.3 | 5.8 x 9.1, boss 9.5 |
| M5 | 5.5 | 4.4 to 4.6 | 8.2 x 4.9 | 9.5 x 5.3 | 6.6 x 10.5, boss 10.5 |
| M6 | 6.6 | none | 10.2 x 5.4 | 11 x 6.3 | none |
| M8 | 9 | none | 13.2 x 7 | 14 x 8.3 | none |

- A `hexagon` is sized by the circle through its corners: its `radius` is
  the across flats size divided by 1.7320508, written for a 5.7 pocket as
  `5.7 / 1.7320508`. Its flats face the width axis.
- An insert hole is as deep as in the table, or deeper when the screw
  reaches past the insert: the screw's length minus what it passes through,
  plus 0.5.
- A boss for an insert is at least as wide as the table says.
- Name a part after what it holds: "Clearance M3", "Nut Trap M4",
  "Insert Holes M3".

### A screw joint with a heat-set insert, as a list

The part that holds the thread gets a boss and the insert hole; the part the
screw passes through gets the clearance hole and a counterbore for the head.
Two printed parts, M3 x 5.7 inserts, printed apart:

```markdown
<!-- Base holds the thread: bosses 8 across, insert holes 4.1 across and
     6.7 deep (insert length 5.7 + 1). Lid takes the screw: clearance holes
     3.4, counterbores 6.5 across and 3.3 deep. -->

# Document

- units: mm
- tolerance: 0.01

# Element: Boolean

## Base

- LayerName: Box::Base
- orientation: top
- width: 40
- height: 20
- depth: 3
- position: 0, 0

## Insert Bosses M3

- positions: (-14, 0), (14, 0)

### Boss

- radius: 8 / 2
- z-position: 3 - 0.5
- depth: 8 + 0.5
- actions: union

### Insert Hole M3

- radius: 4.1 / 2
- z-position: 3 + 8 + 0.5
- depth: -(6.7 + 0.5)
- actions: subtract

# Element: BooleanDifference

## Lid

- LayerName: Box::Lid
- orientation: top
- width: 40
- height: 20
- depth: 5
- position: 0, 30

## Screw Holes M3

- shape: circle
- positions: (-14, 30), (14, 30)
- actions: subtract

### Clearance M3

- radius: 3.4 / 2
- depth: through

### Counterbore M3

- radius: 6.5 / 2
- z-position: 5 + 0.5
- depth: -(3.3 + 0.5)
```

- The boss starts 0.5 inside the part it stands on, and each cutter runs
  0.5 past the face it opens.
- A hand step names the inserts and screws to buy and says to set each
  insert with a soldering iron before the parts go together.

## Threads

Which joint holds a thread depends on the screw and on how the part is
made. Without a "Made by" line, take the FDM rule and say so.

- FDM: a modeled thread only from M5 or #10 up, best from M8 with the
  coarse pitch. Under that, the part that holds the thread gets the
  thread-forming pilot of the table above, or an insert hole or a nut pocket
  when the description asks for one. For a screw the table does not hold,
  the pilot is about 0.8 x the screw's diameter, the figure of the
  3d-printing skill for screws made for plastics: a 2-56 screw, 0.086 in
  across, gets about 0.069 in.
- Resin: a modeled thread when the description asks for one, after a print
  of a fit test.
- The part the screw passes through gets the clearance hole either way.
- A screw already placed in a model gives the place, the axis and the size
  of its hole. It stays where it is.
- Say which joint you chose and why, such as "2-56 in an FDM part: a pilot
  hole for a thread-forming screw; a modeled thread under M5 does not print".
- A list draws a thread with the `thread` line on a circle part, along its
  depth: `- thread: M3` on a kept or `union` part is a screw's threaded shank,
  on a `subtract` part the cutter of a threaded hole. Sizes: ISO `M1.6` to
  `M12`, `M3x0.35` for another pitch, and inch `#0` to `1/2`, such as `#4-40`
  or `1/4-20`. The part takes the thread's radius; give it a `depth`. A hole's
  cutter is 0.3 mm larger across unless `thread clearance` says otherwise:
  0.6 mm for a printed hole that takes a metal screw.
- A bought screw the parts hold is drawn as one part with its thread: a
  shank with `thread: M3` and its `depth`, and the head unioned 0.5 mm into
  it, sized from the screw named (an M3 socket head is 5.5 mm across and 3 mm
  tall).

## Walls and edges

- Leave at least 0.8 mm of wall after every opening, 1.2 mm where it
  carries a load, 1.6 mm around an insert.
- A cutter runs 0.5 mm past every face it opens: a pocket cut down from a
  top face starts 0.5 mm above it, with a negative `depth`.
- A part that goes into another gets a 0.4 mm `chamferEdge` on the edge
  that leads in: `select` the loop at that end, with a `distance` of 0.4.
- The holes of the table already allow for a printed hole that runs along
  Z coming out a little small. A hole that runs across Z (along X or Y) sags
  at its top: give it 0.1 mm more on each side.
