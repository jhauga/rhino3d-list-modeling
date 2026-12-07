using System.Linq;
using ListModeling.Core.Syntax;
using Xunit;

namespace ListModeling.Syntax.Tests
{
  /// <summary>The revolve action: a solid of revolution from an outline around the part's depth axis.</summary>
  [Trait("suite", "unit")]
  public class RevolveTests
  {
    const string Washer = "- points: (1, 0), (2, 0), (2, .5), (1, .5)\n";

    static ListDocument Parse(string body) => ListParser.Parse("# Element: Boolean\n\n## Knob\n\n" + body);

    static Part SinglePart(string body) => Assert.Single(Parse(body).AllParts);

    [Fact]
    public void RevolveIsAGeneratorThatKeepsItsSolid()
    {
      var doc = Parse(Washer + "- actions: revolve\n");
      Assert.Empty(doc.Diagnostics);
      var part = doc.AllParts.Single();
      Assert.Equal(PartGenerator.Revolve, part.Generator);
      Assert.Equal(PartRole.Keep, part.Role);
      Assert.Equal(PartAction.Revolve, part.PrimaryAction);
      Assert.False(part.HasError);
    }

    [Theory]
    [InlineData("revolve, subtract", PartRole.Subtract, PartAction.Subtract)]
    [InlineData("revolve, cut", PartRole.Subtract, PartAction.Subtract)]
    [InlineData("revolve, union", PartRole.Union, PartAction.Union)]
    public void ARoleMayFollowIt(string actions, PartRole role, PartAction primary)
    {
      var part = SinglePart(Washer + "- actions: " + actions + "\n");
      Assert.Equal(PartGenerator.Revolve, part.Generator);
      Assert.Equal(role, part.Role);
      Assert.Equal(primary, part.PrimaryAction);
    }

    [Fact]
    public void ARevolveNeedsNoDepthWidthOrHeight()
    {
      var doc = Parse("- points: (0, 0), (1, 0), (0, 2)\n- actions: revolve\n");
      Assert.Empty(doc.Diagnostics);
    }

    [Fact]
    public void ARevolveWithoutPointsIsAnError()
    {
      var doc = Parse("- height: 1\n- width: 2\n- depth: 3\n- actions: revolve\n");
      var error = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Error, error.Level);
      Assert.Equal("Part 'Knob': revolve needs an outline from 'points': distance from the axis, then height along it.", error.Message);
      Assert.True(doc.AllParts.Single().HasError);
    }

    [Fact]
    public void ANegativeDistanceFromTheAxisIsAnErrorOnItsLine()
    {
      var doc = Parse("- points:\n  - 0, 0\n  - 2, 0\n  - -1, 1\n- actions: revolve\n");
      var error = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Error, error.Level);
      Assert.Equal(8, error.Line);
      Assert.Contains("'-1' is a negative distance", error.Message);
    }

    [Theory]
    [InlineData("  - arc: -1, 1, 0, 2\n")]
    [InlineData("  - bezier: 2, 1, -.5, 2, 0, 2\n")]
    public void ANegativeDistanceOnTheWayIsAnErrorToo(string line)
    {
      var doc = Parse("- points:\n  - 0, 0\n  - 2, 0\n" + line + "- actions: revolve\n");
      var error = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Error, error.Level);
      Assert.Contains("negative distance", error.Message);
    }

    [Fact]
    public void ABallIsOneArcAndTheAxis()
    {
      var doc = Parse("- points:\n  - 0, -1\n  - arc: 1, 0, 0, 1\n- actions: revolve\n");
      Assert.Empty(doc.Diagnostics);
    }

    [Fact]
    public void TwoPointsOnlyIsAnError()
    {
      var doc = Parse("- points: (0, 0), (1, 0)\n- actions: revolve\n");
      var error = Assert.Single(doc.Diagnostics);
      Assert.Contains("to enclose an area", error.Message);
    }

    [Fact]
    public void AMisspellingIsSuggested()
    {
      var doc = Parse(Washer + "- actions: revolv\n- depth: 1\n");
      var warning = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Warning, warning.Level);
      Assert.Equal("Unknown action 'revolv' ignored. Did you mean 'revolve'?", warning.Message);
    }

    [Fact]
    public void RevolveWithAnotherGeneratorUsesTheFirst()
    {
      var doc = Parse(Washer + "- actions: revolve, extrude\n");
      var warning = Assert.Single(doc.Diagnostics);
      Assert.Contains("more than one way to build the part; using 'revolve'", warning.Message);
      Assert.Equal(PartGenerator.Revolve, doc.AllParts.Single().Generator);
    }

    [Fact]
    public void FilletEdgeOnARevolveIsIgnoredWithAWarning()
    {
      var doc = Parse(Washer + "- filletEdge:\n  - select: 1\n  - radius: .1\n- actions: revolve\n");
      var warning = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Warning, warning.Level);
      Assert.Contains("filletEdge applies to extruded parts only", warning.Message);
    }

    [Fact]
    public void CornerRadiusOnARevolveIsIgnoredWithAWarning()
    {
      var doc = Parse(Washer + "- cornerRadius: .1\n- actions: revolve\n");
      var warning = Assert.Single(doc.Diagnostics);
      Assert.Contains("cornerRadius applies to rectangles and squares only", warning.Message);
    }

    [Fact]
    public void RevolveCannotBeAStep()
    {
      var doc = Parse("- actions: copy\n- actions: revolve\n");
      Assert.Contains(doc.Diagnostics, d => d.Level == DiagnosticLevel.Error && d.Message.Contains("'revolve' builds a part and cannot be a step."));
    }

    [Theory]
    [InlineData("revolve", "- actions: revolve\n")]
    [InlineData("revolve, subtract", "- actions: revolve, subtract\n")]
    [InlineData("revolve, union", "- actions: revolve, union\n")]
    public void TheWriterWritesTheWord(string actions, string written)
    {
      var text = ListWriter.Write(Parse(Washer + "- position: 3, 4\n- offset: 1\n- actions: " + actions + "\n")).Replace("\r\n", "\n");
      Assert.Contains(written, text);
      Assert.Contains("- points: (1, 0), (2, 0), (2, 0.5), (1, 0.5)\n", text);
      Assert.Contains("- offset: 1\n", text);
      var again = ListParser.Parse(text);
      Assert.Empty(again.Diagnostics);
      Assert.Equal(text, ListWriter.Write(again).Replace("\r\n", "\n"));
    }
  }
}
