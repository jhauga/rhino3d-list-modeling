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
