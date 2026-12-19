# Notes for the retry of the resolve suite

After the first run, `tests/resolve/add-notes.mjs` writes what is below into
the newest record of the run, as a person would: the bullets of an "Entry N"
section go under the outcome line of entry N, nested two spaces, and the
"User Resolved" section goes at the end of the record, with the pictures of
`img/` copied beside it. Entry 8 gets no note, so the second run lets it wait.

## Entry 2

- retry: true
- do: take the faces of the tab out with the face of the arch it notches, and
  close the shell from the surface the arch has, as the history shows
- user-support: a 2-56 screw is placed in mount.3dm on the layer Screws; it
  stays where it is
- note: the walls of the mount are as Entry 1 left them
- history: [tab off by hand](#tab-off-by-hand)

## Entry 7

- user-resolved: true

## User Resolved

### Tab off by hand

The tab came off with a split along its foot, and the opening was closed from
the edges around it.

- [split.png](img/split.png)
- [patched.png](img/patched.png)

```text
Command: _DupEdge
Command: _Join
2 curves joined into one closed curve.
Command: _Split
One polysurface split into 4 pieces.
-- ECHO img/split.png --
Command: _Delete
Deleted 3 objects.
Command: _EdgeSrf
Command: _Join
2 surfaces or polysurfaces joined into one closed polysurface.
-- ECHO img/patched.png --
```
