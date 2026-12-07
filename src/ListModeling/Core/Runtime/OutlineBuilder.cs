using System;
using System.Collections.Generic;
using System.Linq;
using ListModeling.Core.Syntax;
using Rhino.Geometry;

namespace ListModeling.Core.Runtime
{
  /// <summary>
  /// Profiles made of segments: outlines from a part's points, and rectangles with rounded
  /// corners. Each is returned as its segments in order, so the solid can get one side face
  /// per segment (see PartGeometry.Solid), even where a line meets an arc without a kink.
  /// </summary>
  public static class OutlineBuilder
  {
    /// <summary>
    /// How close two points must be to count as the same point. Far below any tolerance:
    /// a segment shorter than the tolerance is still part of the outline, only a pair that
    /// repeats the point before it adds nothing.
    /// </summary>
    const double Same = 1e-9;

    /// <summary>
    /// The segments of a points outline on the profile plane, closed with a straight line
    /// back to the first point when the last one does not end there. Null with a reason
    /// when a segment cannot be drawn.
    /// </summary>
    public static List<Curve> FromPoints(IList<OutlineSegment> outline, Plane plane, Func<Measure, double> toModel,
      double tolerance, out string problem)
    {
      problem = null;
      var segments = new List<Curve>();
      if (outline == null || outline.Count == 0)
      {
        problem = "the outline has no points";
        return null;
      }

      Point3d At(OutlineSegment segment, int pair)
        => plane.PointAt(toModel(segment.Values[2 * pair]), toModel(segment.Values[2 * pair + 1]));

      var start = At(outline[0], 0);
      var current = start;
      for (int i = 1; i < outline.Count; i++)
      {
        var segment = outline[i];
        switch (segment.Kind)
        {
          case OutlineSegmentKind.Arc:
          {
            var middle = At(segment, 0);
            var end = At(segment, 1);
            var arc = new Arc(current, middle, end);
            if (!arc.IsValid || current.DistanceTo(end) <= Same)
            {
              problem = $"the arc on line {segment.Line} cannot be drawn: its three points lie on one line or its ends meet";
              return null;
            }
            segments.Add(new ArcCurve(arc));
            current = end;
            break;
          }

          case OutlineSegmentKind.Bezier:
          {
            var end = At(segment, 2);
            var bezier = new BezierCurve(new[] { current, At(segment, 0), At(segment, 1), end });
            var curve = bezier.ToNurbsCurve();
            if (curve == null || !curve.IsValid || curve.GetLength() <= Same)
            {
              problem = $"the Bezier curve on line {segment.Line} cannot be drawn";
              return null;
            }
            segments.Add(curve);
            current = end;
            break;
          }

          default:
          {
            var end = At(segment, 0);
            // A pair that repeats the point before it adds nothing.
            if (current.DistanceTo(end) > Same)
              segments.Add(new LineCurve(current, end));
            current = end;
            break;
          }
        }
      }

      if (current.DistanceTo(start) > Same)
        segments.Add(new LineCurve(current, start));
      else if (segments.Count > 0)
        CloseExactly(segments, start);

      if (segments.Count < 2)
      {
        problem = "the outline does not enclose an area";
        return null;
      }
      return segments;
    }

    /// <summary>
    /// The corner radii of a rectangle written like CSS border-radius, expanded to top left,
    /// top right, bottom right and bottom left.
    /// </summary>
    public static double[] ExpandCorners(IList<double> values)
    {
      switch (values.Count)
      {
        case 0: return new double[4];
        case 1: return new[] { values[0], values[0], values[0], values[0] };
        case 2: return new[] { values[0], values[1], values[0], values[1] };
        case 3: return new[] { values[0], values[1], values[2], values[1] };
        default: return new[] { values[0], values[1], values[2], values[3] };
      }
    }

    /// <summary>
    /// A width by height rectangle centered on the plane's origin with rounded corners, as
    /// up to four lines and four arcs. Radii are top left, top right, bottom right, bottom
    /// left, with the width axis to the right and the height axis up. Null with a reason when
    /// two radii do not fit on the side between them.
    /// </summary>
    public static List<Curve> RoundedRectangle(Plane plane, double width, double height, double[] radii,
      double tolerance, out string problem)
    {
      problem = null;
      double topLeft = radii[0], topRight = radii[1], bottomRight = radii[2], bottomLeft = radii[3];
      string side = topLeft + topRight > width + tolerance ? "top"
        : topRight + bottomRight > height + tolerance ? "right"
        : bottomRight + bottomLeft > width + tolerance ? "bottom"
        : bottomLeft + topLeft > height + tolerance ? "left"
        : null;
      if (side != null)
      {
        problem = $"the corner radii on its {side} side do not fit on that side";
        return null;
      }

      double w = width / 2, h = height / 2;
      var segments = new List<Curve>();
      var current = plane.PointAt(-w + bottomLeft, -h);
      var start = current;

      void LineTo(double x, double y)
      {
        var end = plane.PointAt(x, y);
        if (current.DistanceTo(end) > Same)
          segments.Add(new LineCurve(current, end));
        current = end;
      }

      // A quarter arc around the corner's center, from the current point to its end.
      void Corner(double radius, double cx, double cy, double middleAngle, double ex, double ey)
      {
        if (radius <= Same)
          return;
        var middle = plane.PointAt(cx + radius * Math.Cos(middleAngle), cy + radius * Math.Sin(middleAngle));
        var end = plane.PointAt(ex, ey);
        segments.Add(new ArcCurve(new Arc(current, middle, end)));
        current = end;
      }

      // Counter-clockwise from the bottom side.
      LineTo(w - bottomRight, -h);
      Corner(bottomRight, w - bottomRight, -h + bottomRight, -Math.PI / 4, w, -h + bottomRight);
      LineTo(w, h - topRight);
      Corner(topRight, w - topRight, h - topRight, Math.PI / 4, w - topRight, h);
      LineTo(-w + topLeft, h);
      Corner(topLeft, -w + topLeft, h - topLeft, 3 * Math.PI / 4, -w, h - topLeft);
      LineTo(-w, -h + bottomLeft);
      Corner(bottomLeft, -w + bottomLeft, -h + bottomLeft, -3 * Math.PI / 4, -w + bottomLeft, -h);
      if (current.DistanceTo(start) > Same)
        segments.Add(new LineCurve(current, start));
      else
        CloseExactly(segments, start);
      return segments;
    }

    /// <summary>The segments joined into one closed curve, or null when they do not close.</summary>
    public static Curve Join(IList<Curve> segments, double tolerance)
    {
      // The segments meet exactly, so a tight join cannot pair the wrong ends of short ones.
      var joined = Curve.JoinCurves(segments, Math.Min(tolerance, 1e-6));
      if (joined == null || joined.Length != 1 || !joined[0].IsClosed)
        return null;
      return joined[0];
    }

    /// <summary>Moves the last segment's end onto the start, so the outline closes without a gap.</summary>
    static void CloseExactly(List<Curve> segments, Point3d start)
    {
      var last = segments[segments.Count - 1];
      if (last.PointAtEnd.DistanceTo(start) == 0)
        return;
      if (last is ArcCurve)
      {
        var arc = new Arc(last.PointAtStart, last.PointAt(last.Domain.Mid), start);
        if (arc.IsValid)
          segments[segments.Count - 1] = new ArcCurve(arc);
      }
      else
        last.SetEndPoint(start);
    }
  }
}
