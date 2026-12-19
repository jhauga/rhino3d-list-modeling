# Procedures for changing solids

An entry changes solids that are already there. Each kind of change below
lists its ways in the order to try them. Take the first that fits the
geometry; when a way fails, take the next one, never the same one again. A
way a person describes in notes is one of these ideas: use it when the
geometry is like theirs. Give up with `context.cannot(reason)` only when no
way here fits, and name in the reason the ways you tried.

Measure before you cut: for each face, `face.TryGetPlane(tolerance)` or
`face.TryGetCylinder(tolerance)`, its own box
`face.DuplicateFace(False).GetBoundingBox(True)`, `face.AdjacentFaces()`;
for the solid, its volume and its largest `edge.Tolerance` as it came in.

## Grow or shrink a wall

1. Offset the outside faces: the faces from which a line along the outward
   normal meets nothing of the solid. `Rhino.Geometry.Brep.CreateOffsetBrep(
   brep.DuplicateSubBrep(faces), distance, True, True, tolerance)` gives a
   slab, often facing inward: flip it when its `SolidOrientation` is
   `Inward`, then `Brep.CreateBooleanUnion` it with the solid.
2. A flat wall: union a slab as thick as the growth that reaches 0.01 into
   the wall.
3. `brep.TransformComponent` moves a face exactly only when every face
   beside it is flat.
4. Scaling moves every hole and pocket with it: only when the whole part
   may grow.
Check that the inner faces did not move and that the volume grew by about
the area of the faces times the distance.

## Take a feature off

Find the feature by the faces wholly beyond the surface it stands on (every
point of the face farther from the arch's axis than its radius, or above the
face below it), then by their neighbours inside that footprint. A face the
feature shares with the part, such as a back face that runs on up a tab, is
not the feature's: it is a face to make again.

1. Delete and close: take out the feature's faces and the faces it notched,
   and call `context.close_opening(kept, tolerance, removed)` with the
   notched faces as `removed`. A curved one is made again from its own
   surface without the notch; a flat opening gets a flat face. Exact.
2. Over-cut and refill: cut a wedge around the feature out of the shell,
   then fill it with the shell turned about the arch's axis by a clean
   angle and intersected with the wedge. Exact only where every surface in
   the wedge turns about that axis: keep the wedge's inner radius between
   the inner and the outer surface.
3. Split and close from the edges: `brep.Split(cutter, tolerance)`, drop the
   feature's pieces, close the opening with
   `Rhino.Geometry.Brep.CreateEdgeSurface` of its two to four sides, join.
   Near the surface, not on it, where a fillet runs across.
4. Revolve the section back with `Rhino.Geometry.RevSurface.Create` only
   when the opening's sides lie in planes through the axis.
5. A boolean with a cutter around the feature fails when a face of the
   cutter lies on a face of the solid; then split with it (way 3).
A patch (`Brep.CreatePatch`) is only near its surface: not for a part.

## Fill a hole or a cutout

1. Take out the hole's faces and call `context.close_opening(kept,
   tolerance)`. It closes the hole in its face, flat or curved, with
   `Brep.RemoveHoles` of the hole's own loops: exact.
2. A plug, a cylinder a little wider than the hole joined on, is clean only
   when it ends on the face's plane; inside the hole it leaves a step,
   through it a bump, and on a curved wall it sticks out.
Then cut the new hole.

## Add a feature

1. A block or a boss that overlaps the walls it sits on by 0.05 or more,
   joined with `Brep.CreateBooleanUnion`.
2. Its holes: cylinders that pass both faces. Check the wall left around
   each hole.

## Move holes or mounts

Fill the old ones (Fill a hole or a cutout), then cut the new ones; or move
the feature's faces with `brep.TransformComponent` when every face beside
them is flat. The part that meets them moves its holes too.

## Swap a component

Fill the old cutout, measure the new component (its body and whatever must
reach out of the part), cut its room with the clearance of the fit text,
put it in place with `context.replace`, and leave fixing and wiring to a
person with `context.hand_step`.

## Screw holes and threads

1. The joint comes from the Threads section of the fit text: on FDM, or
   when the process is not given, a thread under M5 is the pilot hole of a
   thread-forming screw. Say which joint you chose, and why.
2. A screw a person placed gives the hole: its axis (the long side of its
   box, or its shank's cylinder), its tip (the end inside the part that
   holds the thread) and its size (its name, such as "2-56", before a
   measured section). Cut on that axis, past the tip. The screw stays.
3. A smaller hole where a larger one is: fill the old one first.
4. A modeled thread: `context.thread(start, end, diameter, pitch)` is the
   bolt, with `inside=True` the cutter of a threaded hole; let the cutter run
   past both faces, subtract it, and countersink both ends. It takes 0.3 mm
   off the diameter by default (`clearance`); a printed hole for a metal
   bolt takes 0.6.

## When parts must follow

1. After a change, `Brep.CreateBooleanIntersection` of the changed part
   with each neighbour, moved into the assembly by its placement, gives
   nothing that was not there before.
2. When nothing on a part holds what the entry names (no mounts to
   extend), move that part in the assembly and grow the wall behind it.
3. An entry that says "as entry N did" takes that entry's way on this part,
   with this part's numbers.
