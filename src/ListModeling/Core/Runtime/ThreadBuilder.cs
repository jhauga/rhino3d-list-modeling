using System;
using Rhino.Geometry;

namespace ListModeling.Core.Runtime
{
  /// <summary>
  /// A thread as one closed solid between two points: an ISO metric or unified inch thread,
  /// 60-degree flanks, the ISO 68-1 profile, right-handed. It follows the 3d-printing
  /// skill's tested script (scripts/rhino-thread.py, iso_thread): a closed profile swept
  /// along an exact helix over whole turns past both ends, joined to its core, then cut to
  /// length, so both ends are flat and clean.
  ///
  /// An outside thread is a threaded shank, its crest diameter the size less the
  /// clearance. An inside thread is the cutter of a threaded hole, its crest diameter the
  /// size plus the clearance; subtracted from a part it leaves the hole's thread.
  /// </summary>
  public static class ThreadBuilder
  {
    /// <summary>Thread depth over pitch: 5/8 of the height of the 60-degree triangle.</summary>
    const double DepthPerPitch = 0.625 * 0.8660254037844386;

    /// <summary>
    /// The thread from start to end, or null with a reason. Every number is in the model's
    /// units: the major diameter, the pitch, and the diametral clearance this part takes.
    /// </summary>
    public static Brep Build(Point3d start, Point3d end, double diameter, double pitch, bool inside,
      double clearance, double tolerance, out string problem)
    {
      problem = null;
      var axis = end - start;
      double length = axis.Length;
      if (diameter <= 0 || pitch <= 0 || length <= 2 * tolerance)
      {
        problem = "a thread needs a size, a pitch and a length more than 0";
        return null;
      }

      double crest = diameter / 2 + (inside ? clearance / 2 : -clearance / 2);
      double depth = DepthPerPitch * pitch;
      double root = crest - depth;
      if (root <= tolerance)
      {
        problem = "the pitch is too coarse for the diameter, or the clearance too large";
        return null;
      }

      double tan30 = Math.Tan(Math.PI / 6);
      double crestHalf = pitch / 16;                    // the crest flat is P/8
      double sink = 0.1 * pitch;                        // the ridge reaches into the core
      double rootHalf = 0.375 * pitch + sink * tan30;   // the flank carried down past the root

      // Built along +Z from z = 0, then moved onto the axis from start to end. The helix is
      // interpolated through points on the exact helix, not made by Rhino's own spiral:
      // that one fits the document's tolerance, and an inch document's 0.01 left an M3
      // thread 2 percent short of its volume. Positive turns wind counterclockwise seen from
      // +Z as they rise: a right-hand thread.
      int turns = (int)Math.Ceiling(length / pitch) + 4;
      double z0 = -2 * pitch;
      var helix = HelixBuilder.Build(new Plane(new Point3d(0, 0, z0), Vector3d.XAxis, Vector3d.YAxis), Vector3d.ZAxis,
        root, turns, turns * pitch, out var helixProblem);
      if (helix == null)
      {
        problem = helixProblem;
        return null;
      }

      double low = root - sink;
      var profile = new PolylineCurve(new[]
      {
        new Point3d(low, 0, z0 - rootHalf),
        new Point3d(crest, 0, z0 - crestHalf),
        new Point3d(crest, 0, z0 + crestHalf),
        new Point3d(low, 0, z0 + rootHalf),
        new Point3d(low, 0, z0 - rootHalf),
      });

      var sweep = new SweepOneRail { SweepTolerance = tolerance, ClosedSweep = false };
      sweep.SetRoadlikeUpDirection(Vector3d.ZAxis);
      var swept = sweep.PerformSweep(helix, profile);
      if (swept == null || swept.Length != 1)
      {
        problem = "the sweep of the thread along its helix failed";
        return null;
      }
      var ridge = swept[0].CapPlanarHoles(tolerance);
      if (ridge == null || !ridge.IsSolid)
      {
        problem = "the swept ridge of the thread could not be closed";
        return null;
      }
      if (ridge.SolidOrientation == BrepSolidOrientation.Inward)
        ridge.Flip();

      double coreLow = z0, coreHigh = z0 + (turns + 1) * pitch;
      // The ridge's end caps lie in the plane through the axis where the helix starts, and a
      // cylinder's seam lies on the line where that plane meets it: a union that met them
      // there failed for an M3. The core and the cylinder that cuts to length are turned so
      // their seams are away from it, and the union is tried at a second turn when it fails.
      Brep[] joined = null;
      foreach (double seamTurn in SeamTurns)
      {
        var core = Cylinder(root, coreLow, coreHigh - coreLow, seamTurn);
        joined = Brep.CreateBooleanUnion(new[] { core, ridge }, tolerance);
        if (joined != null && joined.Length == 1)
          break;
        joined = null;
      }
      if (joined == null)
      {
        problem = "the ridge of the thread did not join its core";
        return null;
      }

      Brep[] cut = null;
      foreach (double seamTurn in SeamTurns)
      {
        cut = Brep.CreateBooleanIntersection(joined[0], Cylinder(crest + pitch, 0, length, seamTurn), tolerance);
        if (cut != null && cut.Length == 1)
          break;
        cut = null;
      }
      if (cut == null)
      {
        problem = "the thread could not be cut to length";
        return null;
      }

      var solid = cut[0];
      solid.Transform(Transform.PlaneToPlane(Plane.WorldXY, new Plane(start, axis)));
      if (!solid.IsValid || !solid.IsSolid)
      {
        problem = "the thread is not one valid closed solid";
        return null;
      }
      return solid;
    }

    /// <summary>Where a cylinder's seam is put, in turns from the start of the helix; the second is the retry.</summary>
    static readonly double[] SeamTurns = { 0.37, 0.61 };

    /// <summary>A closed cylinder on the Z axis from z = low, its seam turned that far around.</summary>
    static Brep Cylinder(double radius, double low, double height, double seamTurn)
    {
      var plane = new Plane(new Point3d(0, 0, low), Vector3d.ZAxis);
      plane.Rotate(2 * Math.PI * seamTurn, Vector3d.ZAxis);
      return new Cylinder(new Circle(plane, radius), height).ToBrep(true, true);
    }
  }
}
