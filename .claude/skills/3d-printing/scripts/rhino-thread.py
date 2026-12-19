#! python3
# Printed thread test in Rhino 8: an M8 x 1.25 bolt and a block with a matching
# threaded hole, built in a new millimeter document with no window, checked, and
# written to one .3dm file. It asks for nothing; change the values below.
#
# Run it in Rhino: _-RunPythonScript "<path>\rhino-thread.py"
# (or open it in the ScriptEditor and press Run).
#
# The function between the "thread" marker lines is the same text as the one in
# tools/listModeling/rhino/resolve_shapes.py, which offers it to resolve scripts
# as context.thread. Change both together; a tool test compares them.

import math
import os
import time

import Rhino
import Rhino.Geometry as rg

# ---- values -----------------------------------------------------------------

DIAMETER = 8.0          # nominal major diameter, mm (M8)
PITCH = 1.25            # coarse pitch of M8, mm
CLEARANCE = 0.3         # diametral clearance each part takes: 0.6 for the pair
BOLT_LENGTH = 15.0      # threaded length under the head, whole turns (12 x 1.25)
HEAD_ACROSS_FLATS = 13.0
HEAD_HEIGHT = 5.3
BLOCK = (20.0, 20.0, 10.0)   # x, y, z; the height is whole turns (8 x 1.25)
COUNTERSINK = 0.8       # 45-degree countersink at both ends of the hole, mm deep
GAP = 10.0              # space between the two parts on the plate
TOLERANCE = 0.01        # absolute tolerance of the new document, mm
# Where the .3dm goes. Empty: rhino-thread-test.3dm in your Documents folder.
# The environment variable _RHINO_THREAD_OUT, when set, wins.
OUT_FILE = ""


# --- thread: begin ---
def iso_thread(start, end, diameter, pitch, inside=False, clearance=0.0, tolerance=0.001):
    """An ISO metric thread (60-degree flanks, ISO 68-1 profile) as one closed solid
    from the point start to the point end, in the units of the numbers given.

    inside False: the outside of a bolt, crest diameter = diameter - clearance.
    inside True: the cutter of a threaded hole, crest diameter = diameter + clearance;
    subtract it from the part, and let it run past the part's faces.
    clearance is the diametral clearance this part takes (0.6 mm for a printed pair is
    0.3 on the bolt and 0.3 on the hole; a printed hole for a metal bolt takes it all).
    The thread is right-handed. It is swept over whole turns past both ends, then cut
    to length, so its ends are flat and clean. Returns a Brep, or raises ValueError.
    """
    start = rg.Point3d(start)
    end = rg.Point3d(end)
    axis = end - start
    length = axis.Length
    if diameter <= 0 or pitch <= 0 or length <= 2 * tolerance:
        raise ValueError("thread: the diameter, the pitch and the length must be more than 0")
    crest = diameter / 2.0 + (clearance / 2.0 if inside else -clearance / 2.0)
    depth = 0.625 * 0.8660254037844386 * pitch      # 5/8 H, H = 0.866 P
    root = crest - depth
    if root <= tolerance:
        raise ValueError("thread: the pitch is too coarse for the diameter")
    tan30 = math.tan(math.radians(30.0))
    crest_half = pitch / 16.0                       # crest flat P/8
    sink = 0.1 * pitch                              # the ridge reaches into the core
    root_half = 0.375 * pitch + sink * tan30        # flank carried down past the root
    # Build along +Z from z = 0, then move onto the axis from start to end.
    turns = int(math.ceil(length / pitch)) + 4
    z0 = -2.0 * pitch
    helix = rg.NurbsCurve.CreateSpiral(rg.Point3d(0, 0, z0), rg.Vector3d.ZAxis,
                                       rg.Point3d(root, 0, z0), pitch, turns, root, root)
    if helix is None:
        raise ValueError("thread: no helix")
    # Right-handed: seen from +Z the helix turns counterclockwise as it rises.
    t0 = helix.Domain.T0
    ahead = helix.PointAt(t0 + 0.01 * (helix.Domain.T1 - t0) / turns)
    if ahead.Y < 0:
        helix.Transform(rg.Transform.Mirror(rg.Plane.WorldZX))
    r_low = root - sink
    profile = rg.PolylineCurve([
        rg.Point3d(r_low, 0, z0 - root_half),
        rg.Point3d(crest, 0, z0 - crest_half),
        rg.Point3d(crest, 0, z0 + crest_half),
        rg.Point3d(r_low, 0, z0 + root_half),
        rg.Point3d(r_low, 0, z0 - root_half),
    ])
    sweep = rg.SweepOneRail()
    sweep.SweepTolerance = tolerance
    sweep.ClosedSweep = False
    sweep.SetRoadlikeUpDirection(rg.Vector3d.ZAxis)
    swept = sweep.PerformSweep(helix, profile)
    if not swept or len(swept) != 1:
        raise ValueError("thread: the sweep along the helix failed")
    ridge = swept[0].CapPlanarHoles(tolerance)
    if ridge is None or not ridge.IsSolid:
        raise ValueError("thread: the swept ridge could not be closed")
    if ridge.SolidOrientation == rg.BrepSolidOrientation.Inward:
        ridge.Flip()
    core_low, core_high = z0, z0 + (turns + 1) * pitch
    core = rg.Cylinder(rg.Circle(rg.Plane(rg.Point3d(0, 0, core_low), rg.Vector3d.ZAxis), root),
                       core_high - core_low).ToBrep(True, True)
    joined = rg.Brep.CreateBooleanUnion([core, ridge], tolerance)
    if not joined or len(joined) != 1:
        raise ValueError("thread: the ridge did not join the core")
    keep = rg.Cylinder(rg.Circle(rg.Plane.WorldXY, crest + pitch), length).ToBrep(True, True)
    cut = rg.Brep.CreateBooleanIntersection(joined[0], keep, tolerance)
    if not cut or len(cut) != 1:
        raise ValueError("thread: the thread could not be cut to length")
    solid = cut[0]
    solid.Transform(rg.Transform.PlaneToPlane(rg.Plane.WorldXY, rg.Plane(start, axis)))
    if not solid.IsValid or not solid.IsSolid:
        raise ValueError("thread: the result is not one valid closed solid")
    return solid
# --- thread: end ---


def one(breps, what):
    if not breps or len(breps) != 1 or not breps[0].IsValid or not breps[0].IsSolid:
        raise RuntimeError(what + " did not give one valid closed solid")
    return breps[0]


def edge_tolerance(brep):
    return max([e.Tolerance for e in brep.Edges] + [0.0])


def bolt():
    a = HEAD_ACROSS_FLATS / math.sqrt(3.0)
    corners = [rg.Point3d(a * math.cos(math.radians(30 + 60 * i)),
                          a * math.sin(math.radians(30 + 60 * i)), 0) for i in range(7)]
    head = rg.Extrusion.Create(rg.PolylineCurve(corners), HEAD_HEIGHT, True).ToBrep()
    if head.SolidOrientation == rg.BrepSolidOrientation.Inward:
        head.Flip()
    # The shank starts 1 mm inside the head, so no face of one lies on a face of the other.
    shank = iso_thread(rg.Point3d(0, 0, HEAD_HEIGHT - 1.0),
                       rg.Point3d(0, 0, HEAD_HEIGHT + BOLT_LENGTH),
                       DIAMETER, PITCH, False, CLEARANCE, TOLERANCE)
    return one(rg.Brep.CreateBooleanUnion([head, shank], TOLERANCE), "the head and the shank")


def threaded_block():
    x, y, z = BLOCK
    block = rg.Box(rg.Plane.WorldXY, rg.Interval(-x / 2, x / 2), rg.Interval(-y / 2, y / 2),
                   rg.Interval(0, z)).ToBrep()
    cutter = iso_thread(rg.Point3d(0, 0, -1.0), rg.Point3d(0, 0, z + 1.0),
                        DIAMETER, PITCH, True, CLEARANCE, TOLERANCE)
    shape = one(rg.Brep.CreateBooleanDifference(block, cutter, TOLERANCE), "the threaded hole")
    # Countersinks: the bed side clears elephant's foot, the top guides the bolt in.
    top = DIAMETER / 2.0 + CLEARANCE / 2.0 + COUNTERSINK
    for z0, up in ((-0.5, 1.0), (z + 0.5, -1.0)):
        tall = COUNTERSINK + 0.5 + DIAMETER / 2.0
        cone = rg.Cone(rg.Plane(rg.Point3d(0, 0, z0 + up * tall), rg.Vector3d(0, 0, -up)),
                       tall, top + 0.5).ToBrep(True)
        shape = one(rg.Brep.CreateBooleanDifference(shape, cone, TOLERANCE), "a countersink")
    return shape, cutter


def main():
    started = time.time()
    out = os.environ.get("_RHINO_THREAD_OUT") or OUT_FILE or os.path.join(
        os.path.expanduser("~"), "Documents", "rhino-thread-test.3dm")
    doc = Rhino.RhinoDoc.CreateHeadless(None)
    try:
        doc.ModelUnitSystem = Rhino.UnitSystem.Millimeters
        doc.ModelAbsoluteTolerance = TOLERANCE
        b = bolt()
        s, cutter = threaded_block()
        # On the plate: the bolt stands on its head, the block lies flat, GAP apart.
        b.Translate(rg.Vector3d(HEAD_ACROSS_FLATS / 2 + GAP / 2, 0, 0))
        s.Translate(rg.Vector3d(-(BLOCK[0] / 2 + GAP / 2), 0, 0))
        cutter.Translate(rg.Vector3d(-(BLOCK[0] / 2 + GAP / 2), 0, 0))
        for name, shape, show in (("Bolt", b, True), ("Threaded block", s, True), ("Thread cutter", cutter, False)):
            layer = Rhino.DocObjects.Layer()
            layer.Name = name
            layer.IsVisible = show
            index = doc.Layers.Add(layer)
            attributes = Rhino.DocObjects.ObjectAttributes()
            attributes.LayerIndex = index
            attributes.Name = name
            doc.Objects.AddBrep(shape, attributes)
            box = shape.GetBoundingBox(True)
            print("%s: valid %s, closed %s, volume %.2f mm3, size %.2f x %.2f x %.2f mm, "
                  "largest edge tolerance %.4f" % (
                      name, shape.IsValid, shape.IsSolid, shape.GetVolume(),
                      box.Max.X - box.Min.X, box.Max.Y - box.Min.Y, box.Max.Z - box.Min.Z,
                      edge_tolerance(shape)))
        folder = os.path.dirname(out)
        if folder and not os.path.isdir(folder):
            os.makedirs(folder)
        if not doc.Write3dmFile(out, Rhino.FileIO.FileWriteOptions()):
            raise RuntimeError("could not write " + out)
        print("wrote %s in %.1f s" % (out, time.time() - started))
    finally:
        doc.Dispose()


if __name__ == "__main__":
    main()
