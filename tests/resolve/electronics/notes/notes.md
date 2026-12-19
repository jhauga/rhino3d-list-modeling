# Notes for the retry of the resolve suite

After the first run, `tests/resolve/add-notes.mjs` writes what is below into
the newest record of the run, as a person would: the bullets of an "Entry N"
section go under the outcome line of entry N, nested two spaces, and the
"User Resolved" section goes at the end of the record, with the pictures of
`img/` copied beside it.

## Entry 4

- retry: true
- do: start from the housing as it is; put a block in each bottom corner of
  both shells, beside the side walls, where Entry 3 put no floor boss, with
  the screw joint of the posts
- note: the floor bosses stand 0.9 in from the middle, so the corners are free
- history: [corner blocks by hand](#corner-blocks-by-hand)

## User Resolved

### Corner blocks by hand

A block was drawn in one bottom corner of the front shell and joined, then
mirrored to the other corner, and the hole of the post was copied into it.

- [split.png](img/split.png)
- [patched.png](img/patched.png)

```text
Command: _Box
Command: _BooleanUnion
1 polysurface joined from 2.
-- ECHO img/split.png --
Command: _Mirror
Command: _BooleanUnion
-- ECHO img/patched.png --
```
