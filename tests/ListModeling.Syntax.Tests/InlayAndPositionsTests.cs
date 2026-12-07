using System.Linq;
using ListModeling.Core.Syntax;
using Xunit;

namespace ListModeling.Syntax.Tests
{
  /// <summary>The inlay role (a part that cuts and stays) and positions (one part at several places).</summary>
  [Trait("suite", "unit")]
  public class InlayAndPositionsTests
  {
    const string Strip = "- height: 1\n- width: 4\n- depth: .1\n";

    static ListDocument Parse(string body) => ListParser.Parse("# Element: Boolean\n\n## Strip\n\n" + body);

    static Part SinglePart(string body) => Assert.Single(Parse(body).AllParts);

    static double[][] Places(Part part) => part.Positions.Select(p => new[] { p.A.Value, p.B.Value }).ToArray();

    // ---- Inlay -----------------------------------------------------------------------------

    [Theory]
    [InlineData("extrude, inlay")]
    [InlineData("inlay")]
    [InlineData("Inlay")]
    public void InlayIsARoleAfterTheGenerator(string actions)
    {
      var doc = Parse(Strip + "- actions: " + actions + "\n");
      Assert.Empty(doc.Diagnostics);
      var part = doc.AllParts.Single();
      Assert.Equal(PartGenerator.Extrude, part.Generator);
      Assert.Equal(PartRole.Inlay, part.Role);
      Assert.Equal(PartAction.Inlay, part.PrimaryAction);
    }

    [Fact]
    public void ARevolveCanBeAnInlay()
    {
      var part = SinglePart("- points: (0, 0), (1, 0), (1, 1), (0, 1)\n- actions: revolve, inlay\n");
      Assert.Equal(PartGenerator.Revolve, part.Generator);
      Assert.Equal(PartRole.Inlay, part.Role);
    }

    [Fact]
    public void AnInlayCannotBeThrough()
    {
      var doc = Parse("- height: 1\n- width: 4\n- depth: through\n- actions: inlay\n");
      var error = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Error, error.Level);
      Assert.Equal("Part 'Strip': an inlay cannot be depth 'through', because it stays as it is written; give it a depth.", error.Message);
      Assert.True(doc.AllParts.Single().HasError);
    }

    [Fact]
    public void ACurveCannotInlay()
    {
      var doc = Parse(Strip + "- actions: curve, inlay\n");
      var warning = Assert.Single(doc.Diagnostics);
      Assert.Equal("A curve cannot inlay; the curve is kept as it is.", warning.Message);
      Assert.Equal(PartRole.Keep, doc.AllParts.Single().Role);
    }

    [Fact]
    public void ASelectCannotInlayYet()
    {
      var doc = Parse("- LayerName: Plates\n- actions: select, inlay\n");
      Assert.Contains(doc.Diagnostics, d => d.Level == DiagnosticLevel.Error && d.Message.Contains("'select, inlay' is planned"));
    }

    [Fact]
    public void InlayAndSubtractTogetherUseTheFirst()
    {
      var doc = Parse(Strip + "- actions: inlay, subtract\n");
      var warning = Assert.Single(doc.Diagnostics);
      Assert.Contains("more than one role for the solid; using 'inlay'", warning.Message);
      Assert.Equal(PartRole.Inlay, doc.AllParts.Single().Role);
    }

    [Fact]
    public void AMisspelledInlayIsSuggested()
    {
      var doc = Parse(Strip + "- actions: extrude, inaly\n");
      Assert.Contains(doc.Diagnostics, d => d.Message == "Unknown action 'inaly' ignored. Did you mean 'inlay'?");
    }

    [Fact]
    public void InlayCannotBeAStep()
    {
      var doc = Parse("- actions: copy\n- actions: inlay\n");
      Assert.Contains(doc.Diagnostics, d => d.Level == DiagnosticLevel.Error && d.Message.Contains("'inlay' builds a part and cannot be a step."));
    }

    [Theory]
    [InlineData("extrude, inlay", "- actions: inlay\n")]
    [InlineData("revolve, inlay", "- actions: revolve, inlay\n")]
    public void TheWriterWritesTheShortestForm(string actions, string written)
    {
      var body = actions.StartsWith("revolve") ? "- points: (0, 0), (1, 0), (1, 1), (0, 1)\n" : Strip;
      var text = ListWriter.Write(Parse(body + "- actions: " + actions + "\n")).Replace("\r\n", "\n");
      Assert.Contains(written, text);
      Assert.Equal(PartRole.Inlay, ListParser.Parse(text).AllParts.Single().Role);
    }

    // ---- Positions ---------------------------------------------------------------------------

    [Fact]
    public void PositionsOnOneLine()
    {
      var doc = Parse(Strip + "- positions: (10, 10), (30, 10), (50, 10)\n");
      Assert.Empty(doc.Diagnostics);
      var part = doc.AllParts.Single();
      Assert.Equal(new[] { new[] { 10.0, 10.0 }, new[] { 30.0, 10.0 }, new[] { 50.0, 10.0 } }, Places(part));
      Assert.All(part.Positions, p => Assert.Equal(8, p.Line));
    }

    [Fact]
    public void PositionsOnePairPerLineWithUnitsAndArithmetic()
    {
      var doc = Parse(Strip + "- positions:\n  - 10, 10\n  - (20 + 10), 1in\n  - -5mm, 10/2\n");
      Assert.Empty(doc.Diagnostics);
      var part = doc.AllParts.Single();
      Assert.Equal(new[] { new[] { 10.0, 10.0 }, new[] { 30.0, 1.0 }, new[] { -5.0, 5.0 } }, Places(part));
      Assert.Equal(LengthUnit.Inches, part.Positions[1].B.Unit);
      Assert.Equal(LengthUnit.Millimeters, part.Positions[2].A.Unit);
      Assert.Equal(new[] { 9, 10, 11 }, part.Positions.Select(p => p.Line).ToArray());
    }

    [Fact]
    public void ThePartStaysOnePartWithItsPlaces()
    {
      var doc = Parse(Strip + "- position: 1, 1\n- positions: (10, 10), (30, 10)\n");
      var part = Assert.Single(doc.AllParts);
      Assert.Equal(2, part.Positions.Count);
      Assert.Equal(1.0, part.PositionA.Value, 9);
    }

    [Fact]
    public void AChildInheritsPositionsAndAnEmptyLineDropsThem()
    {
      var doc = ListParser.Parse(
        "# Element: Boolean\n\n## Posts\n\n" + Strip + "- positions: (10, 10), (30, 10)\n\n" +
        "### Tall\n\n- depth: 2\n\n### Single\n\n- positions:\n- position: 5, 5\n");
      Assert.Empty(doc.Diagnostics);
      var parts = doc.AllParts.ToList();
      Assert.Equal(2, parts[0].Positions.Count);
      Assert.Empty(parts[1].Positions);
      Assert.Equal(5.0, parts[1].PositionA.Value, 9);
    }

    [Fact]
    public void AOneLinePairWithoutParenthesesIsAnError()
    {
      var doc = Parse(Strip + "- positions: 10, 10, 30, 10\n");
      Assert.Contains(doc.Diagnostics, d => d.Level == DiagnosticLevel.Error && d.Message.StartsWith("Cannot read position '10' in 'positions'"));
      Assert.True(doc.AllParts.Single().HasError);
    }

    [Theory]
    [InlineData("  - 10\n", "a position takes two numbers")]
    [InlineData("  - 10, far\n", "Cannot read position 'far'.")]
    [InlineData("  - x: 10\n", "write one pair per line")]
    public void AnUnreadablePairIsAnError(string line, string message)
    {
      var doc = Parse(Strip + "- positions:\n  - 1, 1\n" + line);
      var error = Assert.Single(doc.Diagnostics, d => d.Level == DiagnosticLevel.Error);
      Assert.Contains(message, error.Message);
      Assert.Equal(10, error.Line);
      Assert.True(doc.AllParts.Single().HasError);
    }

    [Fact]
    public void AThirdNumberIsIgnoredWithAWarning()
    {
      var doc = Parse(Strip + "- positions: (1, 2, 3)\n");
      var warning = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Warning, warning.Level);
      Assert.Contains("takes pairs on the profile plane", warning.Message);
      Assert.Equal(new[] { new[] { 1.0, 2.0 } }, Places(doc.AllParts.Single()));
    }

    [Fact]
    public void PositionsOnASelectPartAreIgnored()
    {
      var doc = Parse("- select: Plate\n- positions: (1, 1), (2, 2)\n");
      Assert.Contains(doc.Diagnostics, d => d.Level == DiagnosticLevel.Warning && d.Message == "Part 'Strip': positions are ignored on a select part, which reads solids already in the model.");
    }

    [Fact]
    public void PositionsOnAPipeAreIgnored()
    {
      var doc = Parse("- curve: Path\n- radius: .1\n- positions: (1, 1), (2, 2)\n- actions: pipe\n");
      var warning = Assert.Single(doc.Diagnostics);
      Assert.Equal("Part 'Strip': positions are ignored on a pipe, which follows its curve.", warning.Message);
    }

    [Fact]
    public void PositionsOnASequenceAreIgnored()
    {
      var doc = Parse("- positions: (1, 1), (2, 2)\n- select: Plate\n- actions: delete\n");
      var part = doc.AllParts.Single();
      Assert.True(part.IsSequence);
      Assert.Contains(doc.Diagnostics, d => d.Level == DiagnosticLevel.Warning && d.Message == "Part 'Strip': positions are ignored on a sequence; its steps act on what is selected.");
    }

    [Fact]
    public void UpToFourPositionsAreWrittenOnOneLineAndThePositionIsLeftOut()
    {
      var text = ListWriter.Write(Parse(Strip + "- position: 1, 1\n- offset: 2\n- positions: (10, 10), (30, 10)\n")).Replace("\r\n", "\n");
      Assert.Contains("- positions: (10, 10), (30, 10)\n- offset: 2\n", text);
      Assert.DoesNotContain("- position: ", text);
    }

    [Fact]
    public void MoreThanFourPositionsAreWrittenNested()
    {
      var text = ListWriter.Write(Parse(Strip + "- positions: (1, 0), (2, 0), (3, 0), (4, 0), (5mm, 0)\n")).Replace("\r\n", "\n");
      Assert.Contains("- positions:\n  - 1, 0\n  - 2, 0\n  - 3, 0\n  - 4, 0\n  - 5mm, 0\n", text);
    }

    [Fact]
    public void PositionsSurviveAWriteAndAReparse()
    {
      var doc = Parse(Strip + "- positions:\n  - 1, 0\n  - 2, 0\n  - 3, 0\n  - 4, 0\n  - 5, 0\n- actions: inlay\n");
      var once = ListWriter.Write(doc);
      var again = ListParser.Parse(once);
      Assert.Empty(again.Diagnostics);
      Assert.Equal(Places(doc.AllParts.Single()), Places(again.AllParts.Single()));
      Assert.Equal(PartRole.Inlay, again.AllParts.Single().Role);
      Assert.Equal(once, ListWriter.Write(again));
    }
  }
}
