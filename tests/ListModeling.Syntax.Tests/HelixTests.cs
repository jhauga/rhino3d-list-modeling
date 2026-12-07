using System.Linq;
using ListModeling.Core.Syntax;
using Xunit;

namespace ListModeling.Syntax.Tests
{
  /// <summary>shape: helix with turns and pitch: a curve that winds around the depth axis, for a pipe to follow.</summary>
  [Trait("suite", "unit")]
  public class HelixTests
  {
    const string Spring = "- shape: helix\n- radius: 5\n- turns: 8\n- pitch: 1.5\n- actions: curve\n";

    static ListDocument Parse(string body) => ListParser.Parse("# Element: Boolean\n\n## Spring Path\n\n" + body);

    static Part SinglePart(string body) => Assert.Single(Parse(body).AllParts);

    [Fact]
    public void AHelixIsACurveWithRadiusTurnsAndPitch()
    {
      var doc = Parse(Spring);
      Assert.Empty(doc.Diagnostics);
      var part = doc.AllParts.Single();
      Assert.Equal(PartShape.Helix, part.Shape);
      Assert.Equal(PartGenerator.Curve, part.Generator);
      Assert.Equal(5.0, part.Width.Value.Value, 9);
      Assert.Equal(8.0, part.Turns.Value, 9);
      Assert.Equal(1.5, part.Pitch.Value.Value, 9);
      Assert.False(part.HasError);
    }

    [Theory]
    [InlineData("spiral")]
    [InlineData("coil")]
    [InlineData("Helix")]
    public void TheShapeHasOtherNames(string word)
    {
      Assert.Equal(PartShape.Helix, SinglePart(Spring.Replace("helix", word)).Shape);
    }

    [Theory]
    [InlineData("2.5", 2.5)]
    [InlineData("10/4", 2.5)]
    [InlineData("-3", -3.0)]
    [InlineData(".25", 0.25)]
    public void TurnsTakeFractionsArithmeticAndASign(string value, double expected)
    {
      var doc = Parse(Spring.Replace("- turns: 8", "- turns: " + value));
      Assert.Empty(doc.Diagnostics);
      Assert.Equal(expected, doc.AllParts.Single().Turns.Value, 9);
    }

    [Fact]
    public void AUnitOnTurnsWarnsAndIsIgnored()
    {
      var doc = Parse(Spring.Replace("- turns: 8", "- turns: 8mm"));
      var warning = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Warning, warning.Level);
      Assert.Equal("Turns are a count; the unit on '8mm' is ignored.", warning.Message);
      Assert.Equal(8.0, doc.AllParts.Single().Turns.Value, 9);
    }

    [Fact]
    public void UnreadableTurnsAreAnError()
    {
      var doc = Parse(Spring.Replace("- turns: 8", "- turns: many"));
      Assert.Contains(doc.Diagnostics, d => d.Level == DiagnosticLevel.Error && d.Message == "Cannot read turns 'many'.");
      Assert.True(doc.AllParts.Single().HasError);
    }

    [Fact]
    public void PitchTakesAUnit()
    {
      var pitch = SinglePart(Spring.Replace("- pitch: 1.5", "- pitch: 2mm")).Pitch.Value;
      Assert.Equal(LengthUnit.Millimeters, pitch.Unit);
    }

    [Fact]
    public void DepthMayGiveTheWholeRise()
    {
      var doc = Parse(Spring.Replace("- pitch: 1.5", "- depth: 12"));
      Assert.Empty(doc.Diagnostics);
      var part = doc.AllParts.Single();
      Assert.Null(part.Pitch);
      Assert.Equal(12.0, part.Depth.Value.Value, 9);
    }

    [Fact]
    public void PitchWinsOverDepthWithAWarning()
    {
      var doc = Parse(Spring + "- depth: 12\n");
      var warning = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Warning, warning.Level);
      Assert.Equal("Part 'Spring Path': a helix with both pitch and depth uses pitch; depth is ignored.", warning.Message);
      Assert.False(doc.AllParts.Single().HasError);
    }

    [Fact]
    public void RadiusTurnsAndPitchAreNeeded()
    {
      var doc = Parse("- shape: helix\n- actions: curve\n");
      var error = Assert.Single(doc.Diagnostics);
      Assert.Equal("Part 'Spring Path' is missing: radius, turns, pitch.", error.Message);
    }

    [Theory]
    [InlineData("- turns: 0", "turns other than zero")]
    [InlineData("- pitch: 1.5", "pitch other than zero", "- pitch: 0")]
    public void ZeroTurnsOrPitchIsAnError(string line, string message, string replacement = null)
    {
      var body = replacement == null ? Spring.Replace("- turns: 8", line) : Spring.Replace(line, replacement);
      var doc = Parse(body);
      Assert.Contains(doc.Diagnostics, d => d.Level == DiagnosticLevel.Error && d.Message.Contains(message));
      Assert.True(doc.AllParts.Single().HasError);
    }

    [Fact]
    public void AZeroDepthAsTheRiseIsAnError()
    {
      var doc = Parse(Spring.Replace("- pitch: 1.5", "- depth: 0"));
      Assert.Contains(doc.Diagnostics, d => d.Level == DiagnosticLevel.Error && d.Message.Contains("depth other than zero"));
    }

    [Fact]
    public void ANegativeRadiusIsAnError()
    {
      var doc = Parse(Spring.Replace("- radius: 5", "- radius: -5"));
      Assert.Contains(doc.Diagnostics, d => d.Level == DiagnosticLevel.Error && d.Message.Contains("zero or negative dimension"));
    }

    [Theory]
    [InlineData("extrude")]
    [InlineData("subtract")]
    [InlineData("pipe")]
    [InlineData("revolve")]
    public void AHelixThatIsNotACurveIsAnError(string actions)
    {
      var doc = Parse(Spring.Replace("- actions: curve", "- actions: " + actions + "\n- curve: Path"));
      var error = Assert.Single(doc.Diagnostics, d => d.Level == DiagnosticLevel.Error);
      Assert.Equal("Part 'Spring Path': a helix is a curve; write 'actions: curve' and build a pipe along it with 'curve: Spring Path'.", error.Message);
      Assert.True(doc.AllParts.Single().HasError);
    }

    [Fact]
    public void APipeNamesTheHelixAsItNamesAnyCurve()
    {
      var doc = ListParser.Parse("# Element: Boolean\n\n## Spring Path\n\n" + Spring + "\n## Spring\n\n- curve: Spring Path\n- radius: .5\n- actions: pipe\n");
      Assert.Empty(doc.Diagnostics);
      Assert.Equal("Spring Path", doc.AllParts.Last().CurveName);
    }

    [Fact]
    public void TurnsAndPitchOnAnotherShapeAreNoted()
    {
      var doc = Parse("- height: 1\n- width: 2\n- depth: 3\n- turns: 2\n- pitch: 1\n");
      var info = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Info, info.Level);
      Assert.Equal("Part 'Spring Path': turns and pitch are only read by a helix.", info.Message);
    }

    [Fact]
    public void AnEmptyLineDropsInheritedTurns()
    {
      var doc = ListParser.Parse(
        "# Element: Boolean\n\n## Springs\n\n" + Spring + "\n### Long\n\n- position: 0, 0\n\n### Short\n\n- turns:\n");
      var parts = doc.AllParts.ToList();
      Assert.Equal(8.0, parts[0].Turns.Value, 9);
      Assert.Null(parts[1].Turns);
      Assert.Contains(doc.Diagnostics, d => d.Message == "Part 'Short' is missing: turns.");
    }

    [Fact]
    public void TheWriterWritesAHelixBackAsItReadsIt()
    {
      var doc = Parse("- orientation: front\n" + Spring.Replace("- turns: 8", "- turns: -2.75") + "- position: 1, 2\n- offset: 3\n");
      var text = ListWriter.Write(doc).Replace("\r\n", "\n");
      Assert.Contains("- shape: helix\n- radius: 5\n- turns: -2.75\n- pitch: 1.5\n- position: 1, 2\n- offset: 3\n- actions: curve\n", text);
      var again = ListParser.Parse(text);
      Assert.Empty(again.Diagnostics);
      Assert.Equal(text, ListWriter.Write(again).Replace("\r\n", "\n"));
    }
  }
}
