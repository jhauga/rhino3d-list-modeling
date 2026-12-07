using System;
using System.Collections.Generic;
using System.Linq;
using ListModeling.Core.Syntax;
using Rhino.Geometry;

namespace ListModeling.Core.Runtime
{
  /// <summary>
  /// Solids of revolution: a part's outline turned a full turn around its depth axis.
  ///
  /// The outline is drawn on the plane through the axis spanned by the part's width axis
  /// (the distance from the axis) and its depth axis (the height along it), from the
  /// part's position. Each segment that does not lie on the axis is revolved on its own,
  /// so every segment gives one face of its own kind: a line square to the axis a flat
  /// ring, one along it a cylinder, a slanted one a cone, an arc a sphere or a torus.
  /// </summary>
  public static class RevolveBuilder
  {
    /// <summary>Distance below which a point counts as on the axis.</summary>
    const double OnAxis = 1e-9;

    /// <summary>
    /// The revolved solid, facing outward, or null with a reason. Also returns the outline
    /// curve and the solid's diameter and length along the axis, for the thin-part check.
    /// </summary>
    public static Brep Build(IList<OutlineSegment> outline, Point3d origin, Vector3d radial, Vector3d axial,
      Func<Measure, double> toModel, double tolerance, out Curve profile, out double diameter, out double length,
      out string problem)
    {
      profile = null;
      diameter = 0;
      length = 0;
      var plane = new Plane(origin, radial, axial);
      var segments = OutlineBuilder.FromPoints(outline, plane, toModel, tolerance, out problem);
      if (segments == null)
        return null;
      profile = OutlineBuilder.Join(segments, tolerance);

      var axis = new Line(origin, origin + axial);
      var faces = new List<Brep>();
      foreach (var segment in segments)
      {
        if (LiesOnAxis(segment, plane))
          continue;
        var surface = RevSurface.Create(segment, axis, 0, 2 * Math.PI);
        var face = surface == null ? null : Brep.CreateFromRevSurface(surface, false, false);
        if (face == null)
        {
          problem = "a segment of the outline could not be revolved";
          return null;
        }
        faces.Add(face);
      }
      if (faces.Count == 0)
      {
        problem = "every segment of the outline lies on the axis, so it revolves into nothing";
        return null;
      }

      var joined = Brep.JoinBreps(faces, tolerance);
      if (joined == null || joined.Length != 1)
      {
        problem = "the revolved segments do not join into one piece; does the outline cross itself?";
        return null;
      }
      var solid = joined[0];
      if (!solid.IsSolid)
        solid = solid.CapPlanarHoles(tolerance) ?? solid;
      if (!solid.IsSolid || !solid.IsValid)
      {
        problem = "the revolved outline does not close into a solid";
        return null;
      }
      if (solid.SolidOrientation == BrepSolidOrientation.Inward)
        solid.Flip();

      // Extents in the outline's own frame: distance from the axis and height along it.
      var flat = profile?.DuplicateCurve();
      if (flat != null)
      {
        flat.Transform(Transform.PlaneToPlane(plane, Plane.WorldXY));
        var box = flat.GetBoundingBox(true);
        diameter = 2 * Math.Max(Math.Abs(box.Min.X), Math.Abs(box.Max.X));
        length = box.Max.Y - box.Min.Y;
      }
      return solid;
    }

    /// <summary>True for a segment whose every point is on the axis: the plane's Y axis.</summary>
    static bool LiesOnAxis(Curve segment, Plane plane)
    {
      if (!(segment is LineCurve))
        return false;
      return Math.Abs(plane.XAxis * (segment.PointAtStart - plane.Origin)) <= OnAxis
          && Math.Abs(plane.XAxis * (segment.PointAtEnd - plane.Origin)) <= OnAxis;
    }
  }
}
