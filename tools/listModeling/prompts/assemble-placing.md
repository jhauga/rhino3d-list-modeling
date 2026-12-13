## Placing the parts

### Parts that can be imported

A part marked "can be imported" is brought in as it is. Give it a header
with an `Import` line:

- `Import: <file name>`, the file name exactly as it stands in the
  heading of the part. No folder, and no file that is not a part.
- The place: the center of the part's box (the line "Whole model") lands
  on the point the position lines name. `position` gives the two
  coordinates in the plane of the `orientation`; `offset` or a world
  coordinate line gives the third. A part whose box is 40 high and that
  stands on `z = 0` has `z-position: 20`.
- `orientation` turns the part. With `top`, the default, it lies as it
  lies in its file. The syntax reference has the table for the others.
- `rotation` spins it about the depth axis, in degrees.
- A part that is needed several times gets one header with `positions`.
- No shape, no size and no `depth` on such a header, and no `subtract` or
  `union`: an import is always placed as it is.
- All imports stand in one element. The elements of the parts that are
  modeled come after it.

When a part is turned, its box turns with it. Work out the turned box
before you place the next part beside it. The example list `assembly.md`
shows headers that import.

### Parts that cannot be imported

A part that is only a picture, a drawing, a PDF or a G-code file is
modeled in the list, the way the guide says for one object, in an element
of its own, at the place it has in the assembly.
