using System;
using System.Collections.Generic;
using Rhino.Geometry;

namespace ListModeling.Core.Runtime
{
  /// <summary>
  /// A helix around a part's depth axis, for a pipe to follow. It starts on the width axis
  /// side of the profile plane, at the radius, and rises along the depth axis. Positive
  /// turns wind counter-clockwise seen from the tip of the depth axis, negative turns the
  /// other way.
  ///
  /// The curve is interpolated through points sampled on the exact helix, PointsPerTurn of
  /// them per turn. Rhino's own spiral fits the helix to the document's tolerance, not the
  /// run's: on a coarse document a small helix came out up to 3 percent off its radius
  /// and 1.4 percent short, and a pipe along it lost as much volume.
  /// </summary>
  public static class HelixBuilder
  {
    /// <summary>Enough points that a cubic through them stays within a millionth of the radius.</summary>
    const int PointsPerTurn = 48;

    /// <summary>The helix, or null with a reason. rise is the whole rise along the depth axis; negative goes the other way.</summary>
    public static Curve Build(Plane plane, Vector3d depth, double radius, double turns, double rise, out string problem)
    {
      problem = null;
      if (radius <= 0 || turns == 0 || rise == 0)
      {
        problem = "a helix needs a radius, turns and a rise other than zero";
        return null;
      }

      var up = depth;
      up.Unitize();
      var across = plane.XAxis;
      across.Unitize();
      // Counter-clockwise seen from the tip of the depth axis is the right-hand turn about
      // it: from the width axis toward depth x width.
      var around = Vector3d.CrossProduct(up, across);
      around.Unitize();

      int count = Math.Max(8, (int)Math.Ceiling(PointsPerTurn * Math.Abs(turns)));
      var points = new List<Point3d>(count + 1);
      for (int i = 0; i <= count; i++)
      {
        double t = (double)i / count;
        double angle = 2 * Math.PI * turns * t;
        points.Add(plane.Origin + across * (radius * Math.Cos(angle)) + around * (radius * Math.Sin(angle)) + up * (rise * t));
      }

      var curve = Curve.CreateInterpolatedCurve(points, 3);
      if (curve == null || !curve.IsValid)
      {
        problem = "Rhino could not make the helix";
        return null;
      }
      return curve;
    }
  }
}
