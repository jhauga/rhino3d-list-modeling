using System.Linq;
using ListModeling.Core.Syntax;
using Xunit;

namespace ListModeling.Syntax.Tests
{
  /// <summary>Outlines from "points" (lines, arcs, Bezier curves) and "cornerRadius" on rectangles and squares.</summary>
  [Trait("suite", "unit")]
  public class OutlineTests
  {
    static ListDocument Parse(string body) => ListParser.Parse("# Element: Boolean\n\n## Bracket\n\n" + body);

    static Part SinglePart(string body) => Assert.Single(Parse(body).AllParts);

    static double[] Numbers(OutlineSegment segment) => segment.Values.Select(v => v.Value).ToArray();

    // ---- Points -----------------------------------------------------------------------------

    [Fact]
    public void PairsOnOneLineMakeAnOutline()
    {
      var doc = Parse("- points: (0, 0), (40, 0), (40, 20), (0, 20)\n- depth: 5\n");
      Assert.Empty(doc.Diagnostics);
      var part = doc.AllParts.Single();
      Assert.Equal(PartShape.Points, part.Shape);
      Assert.False(part.HasError);
      Assert.Equal(4, part.Outline.Count);
      Assert.All(part.Outline, s => Assert.Equal(OutlineSegmentKind.Line, s.Kind));
      Assert.Equal(new[] { 40.0, 20.0 }, Numbers(part.Outline[2]));
      Assert.Null(part.Width);
      Assert.Null(part.Height);
      Assert.True(part.HasAllDimensions);
    }

    [Fact]
    public void NestedLinesTakeArcsAndBezierCurves()
    {
      var doc = Parse(
        "- points:\n" +
        "  - 0, 0\n" +
        "  - 40, 0\n" +
        "  - 40, 10\n" +
        "  - arc: 37, 17, 30, 20\n" +
        "  - bezier: 20, 25, 10, 25, 0, 20\n" +
        "- depth: 5\n");

      Assert.Empty(doc.Diagnostics);
      var outline = doc.AllParts.Single().Outline;
      Assert.Equal(new[] { OutlineSegmentKind.Line, OutlineSegmentKind.Line, OutlineSegmentKind.Line, OutlineSegmentKind.Arc, OutlineSegmentKind.Bezier },
        outline.Select(s => s.Kind).ToArray());
      Assert.Equal(new[] { 37.0, 17.0, 30.0, 20.0 }, Numbers(outline[3]));
      Assert.Equal(new[] { 20.0, 25.0, 10.0, 25.0, 0.0, 20.0 }, Numbers(outline[4]));
      Assert.Equal(new[] { 6, 7, 8, 9, 10 }, outline.Select(s => s.Line).ToArray());
    }

    [Fact]
    public void APairMayBeInParenthesesOrWrittenAsALine()
    {
      var outline = SinglePart("- points:\n  - (0, 0)\n  - line: 4, 0\n  - (4, 2)\n- depth: 1\n").Outline;
      Assert.Equal(3, outline.Count);
      Assert.Equal(new[] { 4.0, 0.0 }, Numbers(outline[1]));
    }

    [Fact]
    public void PairsTakeUnitsAndArithmetic()
    {
      var doc = Parse("- points:\n  - 10mm, 20/2\n  - (1 + 1) * 2, -.5in\n  - -3, 0\n- depth: 1\n");
      Assert.Empty(doc.Diagnostics);
      var outline = doc.AllParts.Single().Outline;
      Assert.Equal(LengthUnit.Millimeters, outline[0].Values[0].Unit);
      Assert.Equal(10.0, outline[0].Values[0].Value, 9);
      Assert.Equal(10.0, outline[0].Values[1].Value, 9);
      Assert.Equal(4.0, outline[1].Values[0].Value, 9);
      Assert.Equal(-0.5, outline[1].Values[1].Value, 9);
      Assert.Equal(LengthUnit.Inches, outline[1].Values[1].Unit);
      Assert.Equal(-3.0, outline[2].Values[0].Value, 9);
    }

    [Fact]
    public void ArithmeticInParenthesesWorksOnOneLine()
    {
      var outline = SinglePart("- points: ((1 + 1), 0), (4, (2 * 2)), (0, 4)\n- depth: 1\n").Outline;
      Assert.Equal(new[] { 2.0, 0.0 }, Numbers(outline[0]));
      Assert.Equal(new[] { 4.0, 4.0 }, Numbers(outline[1]));
    }

    [Fact]
    public void ShapePointsMayBeWrittenButIsNotNeeded()
    {
      var doc = Parse("- shape: points\n- points: (0, 0), (4, 0), (4, 2)\n- depth: 1\n");
      Assert.Empty(doc.Diagnostics);
      Assert.Equal(PartShape.Points, doc.AllParts.Single().Shape);
    }

    [Fact]
    public void ARadiusAfterPointsDoesNotTurnThePartIntoACircle()
    {
      var part = SinglePart("- points: (0, 0), (4, 0), (4, 2)\n- radius: 3\n- depth: 1\n");
      Assert.Equal(PartShape.Points, part.Shape);
      Assert.False(part.HasError);
    }

    [Fact]
    public void ACurvePartNeedsNoDepth()
    {
      var doc = Parse("- points: (0, 0), (4, 0), (4, 2)\n- actions: curve\n");
      Assert.Empty(doc.Diagnostics);
      Assert.Equal(PartGenerator.Curve, doc.AllParts.Single().Generator);
    }

    [Fact]
    public void AnExtrudedOutlineStillNeedsADepth()
    {
      var doc = Parse("- points: (0, 0), (4, 0), (4, 2)\n");
      var error = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Error, error.Level);
      Assert.Equal("Part 'Bracket' is missing: depth.", error.Message);
    }

    [Fact]
    public void ShapePointsWithoutPointsIsMissingThem()
    {
      var doc = Parse("- shape: points\n- depth: 1\n");
      var error = Assert.Single(doc.Diagnostics);
      Assert.Equal("Part 'Bracket' is missing: points.", error.Message);
      Assert.True(doc.AllParts.Single().HasError);
    }

    [Fact]
    public void AChildInheritsTheOutlineAndAnEmptyLineDropsIt()
    {
      var doc = ListParser.Parse(
        "# Element: Boolean\n\n" +
        "## Brackets\n\n- points: (0, 0), (4, 0), (4, 2)\n- depth: 1\n\n" +
        "### Left\n\n- position: -10, 0\n\n" +
        "### Plain\n\n- points:\n- height: 2\n- width: 3\n");

      Assert.Empty(doc.Diagnostics);
      var parts = doc.AllParts.ToList();
      Assert.Equal(PartShape.Points, parts[0].Shape);
      Assert.Equal(3, parts[0].Outline.Count);
      Assert.Equal(-10.0, parts[0].PositionA.Value, 9);
      Assert.Equal(PartShape.Rectangle, parts[1].Shape);
      Assert.Null(parts[1].Outline);
    }

    [Fact]
    public void ALaterPointsLineReplacesTheEarlierOne()
    {
      var part = SinglePart("- points: (0, 0), (4, 0), (4, 2)\n- points: (0, 0), (1, 0), (1, 1), (0, 1)\n- depth: 1\n");
      Assert.Equal(4, part.Outline.Count);
    }

    // ---- Points errors --------------------------------------------------------------------------

    [Fact]
    public void AOneLinePairWithoutParenthesesIsAnError()
    {
      var doc = Parse("- points: 0, 0, 4, 0, 4, 2\n- depth: 1\n");
      Assert.Contains(doc.Diagnostics, d => d.Level == DiagnosticLevel.Error && d.Message.StartsWith("Cannot read point '0'"));
      Assert.True(doc.AllParts.Single().HasError);
    }

    [Theory]
    [InlineData("  - 1, 2, 3\n", "a point takes two numbers")]
    [InlineData("  - arc: 1, 2, 3\n", "'arc' takes four numbers")]
    [InlineData("  - bezier: 1, 2, 3, 4\n", "'bezier' takes six numbers")]
    public void ALineWithTheWrongCountOfNumbersIsAnError(string line, string message)
    {
      var doc = Parse("- points:\n  - 0, 0\n  - 4, 0\n" + line + "  - 0, 4\n- depth: 1\n");
      var error = Assert.Single(doc.Diagnostics, d => d.Level == DiagnosticLevel.Error);
      Assert.Contains(message, error.Message);
      Assert.Equal(8, error.Line);
      Assert.True(doc.AllParts.Single().HasError);
    }

    [Fact]
    public void AnUnreadableNumberIsAnErrorOnItsLine()
    {
      var doc = Parse("- points:\n  - 0, 0\n  - 4, wide\n  - 0, 4\n- depth: 1\n");
      var error = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Error, error.Level);
      Assert.Equal("Cannot read point 'wide'.", error.Message);
      Assert.Equal(7, error.Line);
    }

    [Fact]
    public void AnUnknownLineKindIsAnError()
    {
      var doc = Parse("- points:\n  - 0, 0\n  - spline: 1, 2, 3, 4\n  - 4, 0\n  - 0, 4\n- depth: 1\n");
      var error = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Error, error.Level);
      Assert.Contains("Cannot read outline line 'spline: 1, 2, 3, 4'", error.Message);
      Assert.True(doc.AllParts.Single().HasError);
    }

    [Fact]
    public void AnOutlineStartsWithAPlainPair()
    {
      var doc = Parse("- points:\n  - arc: 1, 1, 2, 0\n  - 4, 0\n  - 0, 4\n- depth: 1\n");
      var error = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Error, error.Level);
      Assert.Contains("starts with a plain pair", error.Message);
    }

    [Theory]
    [InlineData("- points: (0, 0), (4, 0)\n")]
    [InlineData("- points: (0, 0), (4, 0), (0, 0)\n")]
    [InlineData("- points: (0, 0)\n")]
    public void FewerThanThreePointsAndNoCurveIsAnError(string line)
    {
      var doc = Parse(line + "- depth: 1\n");
      var error = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Error, error.Level);
      Assert.Equal("Part 'Bracket': an outline needs three points, or an arc or a Bezier curve, to enclose an area.", error.Message);
      Assert.True(doc.AllParts.Single().HasError);
    }

    [Fact]
    public void TwoPointsAndAnArcEncloseAnArea()
    {
      var doc = Parse("- points:\n  - -2, 0\n  - 2, 0\n  - arc: 0, 2, -2, 0\n- depth: 1\n");
      Assert.Empty(doc.Diagnostics);
    }

    [Fact]
    public void NestedLinesUnderAOneLinePointsAreIgnored()
    {
      var doc = Parse("- points: (0, 0), (4, 0), (4, 2)\n  - 9, 9\n- depth: 1\n");
      var warning = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Warning, warning.Level);
      Assert.Equal(3, SinglePart("- points: (0, 0), (4, 0), (4, 2)\n  - 9, 9\n- depth: 1\n").Outline.Count);
    }

    // ---- Corner radii -------------------------------------------------------------------------------

    [Theory]
    [InlineData("2", new[] { 2.0 })]
    [InlineData("2, 1", new[] { 2.0, 1.0 })]
    [InlineData("2, 1, 0", new[] { 2.0, 1.0, 0.0 })]
    [InlineData("[2, 1, 0, 3]", new[] { 2.0, 1.0, 0.0, 3.0 })]
    public void CornerRadiusTakesOneToFourValues(string value, double[] expected)
    {
      var doc = Parse("- height: 10\n- width: 20\n- depth: 1\n- cornerRadius: " + value + "\n");
      Assert.Empty(doc.Diagnostics);
      Assert.Equal(expected, doc.AllParts.Single().CornerRadii.Select(m => m.Value).ToArray());
    }

    [Fact]
    public void CornerRadiusTakesUnitsAndArithmetic()
    {
      var radii = SinglePart("- height: 10\n- width: 20\n- depth: 1\n- cornerRadius: 2mm, 1/2\n").CornerRadii;
      Assert.Equal(LengthUnit.Millimeters, radii[0].Unit);
      Assert.Equal(0.5, radii[1].Value, 9);
    }

    [Fact]
    public void ANegativeCornerRadiusWarnsAndStaysSharp()
    {
      var doc = Parse("- height: 10\n- width: 20\n- depth: 1\n- cornerRadius: 2, -1\n");
      var warning = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Warning, warning.Level);
      Assert.Contains("is negative", warning.Message);
      Assert.Equal(new[] { 2.0, 0.0 }, doc.AllParts.Single().CornerRadii.Select(m => m.Value).ToArray());
    }

    [Fact]
    public void MoreThanFourCornerRadiiWarnAndTheRestAreIgnored()
    {
      var doc = Parse("- height: 10\n- width: 20\n- depth: 1\n- cornerRadius: 1, 2, 3, 4, 5\n");
      var warning = Assert.Single(doc.Diagnostics);
      Assert.Contains("up to four values", warning.Message);
      Assert.Equal(4, doc.AllParts.Single().CornerRadii.Count);
    }

    [Fact]
    public void AnUnreadableCornerRadiusIsAnError()
    {
      var doc = Parse("- height: 10\n- width: 20\n- depth: 1\n- cornerRadius: round\n");
      var error = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Error, error.Level);
      Assert.True(doc.AllParts.Single().HasError);
    }

    [Theory]
    [InlineData("- shape: circle\n- radius: 2\n")]
    [InlineData("- shape: ellipse\n- height: 2\n- width: 3\n")]
    [InlineData("- points: (0, 0), (4, 0), (4, 2)\n")]
    public void CornerRadiusOnAnotherShapeWarnsAndIsIgnored(string shape)
    {
      var doc = Parse(shape + "- depth: 1\n- cornerRadius: .5\n");
      var warning = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Warning, warning.Level);
      Assert.Equal("Part 'Bracket': cornerRadius applies to rectangles and squares only; it is ignored.", warning.Message);
    }

    [Fact]
    public void ASquareTakesCornerRadius()
    {
      var doc = Parse("- shape: square\n- width: 4\n- depth: 1\n- cornerRadius: .5\n");
      Assert.Empty(doc.Diagnostics);
    }

    [Fact]
    public void AnEmptyCornerRadiusDropsTheInheritedOne()
    {
      var doc = ListParser.Parse(
        "# Element: Boolean\n\n## Pads\n\n- height: 1\n- width: 2\n- depth: 1\n- cornerRadius: .2\n\n" +
        "### Round\n\n- position: 0, 0\n\n### Sharp\n\n- cornerRadius:\n");
      var parts = doc.AllParts.ToList();
      Assert.Single(parts[0].CornerRadii);
      Assert.Empty(parts[1].CornerRadii);
    }

    // ---- Writing -------------------------------------------------------------------------------

    [Fact]
    public void UpToFourPlainPairsAreWrittenOnOneLine()
    {
      var text = ListWriter.Write(Parse("- points:\n  - 0, 0\n  - 40, 0\n  - 40, 20\n  - 0, 20\n- depth: 5\n")).Replace("\r\n", "\n");
      Assert.Contains("- points: (0, 0), (40, 0), (40, 20), (0, 20)\n", text);
      Assert.DoesNotContain("shape:", text);
      Assert.DoesNotContain("height:", text);
    }

    [Fact]
    public void ArcsAndLongerOutlinesAreWrittenNested()
    {
      var text = ListWriter.Write(Parse(
        "- points: (0, 0), (40, 0), (40, 10), (30, 20), (0, 20)\n- depth: 5\n\n" +
        "## Knob\n\n- points:\n  - 0, 0\n  - 2, 0\n  - arc: 1, 1, 0, 0\n  - bezier: 1, 2mm, 3, 4, 0, 0\n- depth: 1\n")).Replace("\r\n", "\n");

      Assert.Contains("- points:\n  - 0, 0\n  - 40, 0\n  - 40, 10\n  - 30, 20\n  - 0, 20\n", text);
      Assert.Contains("- points:\n  - 0, 0\n  - 2, 0\n  - arc: 1, 1, 0, 0\n  - bezier: 1, 2mm, 3, 4, 0, 0\n", text);
    }

    [Fact]
    public void CornerRadiusIsWrittenAfterTheSizes()
    {
      var text = ListWriter.Write(Parse("- height: 10\n- width: 20\n- depth: 1\n- cornerRadius: 2, 0, 1\n")).Replace("\r\n", "\n");
      Assert.Contains("- width:  20\n- cornerRadius: 2, 0, 1\n- depth:  1\n", text);
    }

    [Fact]
    public void OutlinesAndCornersSurviveAWriteAndAReparse()
    {
      var doc = Parse(
        "- points:\n  - 0, 0\n  - 40, 0\n  - arc: 45, 5, 40, 10\n  - bezier: 30, 15, 10, 15, 0, 10\n- depth: 5\n- position: 3, 4\n\n" +
        "## Pad\n\n- shape: square\n- width: 4\n- depth: 1\n- cornerRadius: .5, .25\n");
      var once = ListWriter.Write(doc);
      var again = ListParser.Parse(once);

      Assert.Empty(again.Diagnostics);
      var first = again.AllParts.First();
      Assert.Equal(PartShape.Points, first.Shape);
      Assert.Equal(doc.AllParts.First().Outline.Select(s => s.Kind), first.Outline.Select(s => s.Kind));
      Assert.Equal(new[] { 30.0, 15.0, 10.0, 15.0, 0.0, 10.0 }, Numbers(first.Outline[3]));
      Assert.Equal(new[] { 0.5, 0.25 }, again.AllParts.Last().CornerRadii.Select(m => m.Value).ToArray());
      Assert.Equal(once, ListWriter.Write(again));
    }
  }
}
