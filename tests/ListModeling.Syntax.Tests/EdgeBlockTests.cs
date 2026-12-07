using System.Linq;
using ListModeling.Core.Syntax;
using Xunit;

namespace ListModeling.Syntax.Tests
{
  /// <summary>
  /// Edge blocks: chamferEdge beside filletEdge, several blocks in order, replacement by a
  /// deeper header, 0 inside an edge by edge list, loops picked with "at", and edge blocks
  /// on select parts.
  /// </summary>
  [Trait("suite", "unit")]
  public class EdgeBlockTests
  {
    const string Box = "- height: 10\n- width: 20\n- depth: 8\n";

    static ListDocument Parse(string body) => ListParser.Parse("# Element: Boolean\n\n## Block\n\n" + body);

    static Part SinglePart(string body) => Assert.Single(Parse(body).AllParts);

    static string Kinds(Part part) => string.Join(",", part.EdgeBlocks.Select(b => b.Kind.ToString()));

    static double[][] Radii(FilletSelection selection)
      => selection.Radii.Select(entry => entry.Select(m => m.Value).ToArray()).ToArray();

    // ---- Chamfers ----------------------------------------------------------------------

    [Fact]
    public void AChamferReadsDistanceInPlaceOfRadius()
    {
      var doc = Parse(Box + "- chamferEdge:\n  - select: 1\n  - distance: 1\n");
      Assert.Empty(doc.Diagnostics);
      var part = doc.AllParts.Single();
      var block = Assert.Single(part.EdgeBlocks);
      Assert.Equal(EdgeBlockKind.Chamfer, block.Kind);
      Assert.Equal("chamferEdge", block.Word);
      Assert.Equal(new[] { 1 }, Assert.Single(block.Spec.Selections).Loops);
      Assert.Equal(new[] { new[] { 1.0 } }, Radii(block.Spec.Selections[0]));
      Assert.Null(part.Fillet);
    }

    [Theory]
    [InlineData("chamferEdge")]
    [InlineData("chamfer")]
    [InlineData("Chamfer Edges")]
    public void TheChamferKeyIgnoresCaseAndSeparators(string key)
    {
      Assert.Equal(EdgeBlockKind.Chamfer, Assert.Single(SinglePart(Box + "- " + key + ":\n  - select: 1\n  - distance: 1\n").EdgeBlocks).Kind);
    }

    [Fact]
    public void AChamferWithARadiusLineSaysItIsUnknown()
    {
      var doc = Parse(Box + "- chamferEdge:\n  - select: 1\n  - radius: 1\n");
      Assert.Contains(doc.Diagnostics, d => d.Level == DiagnosticLevel.Warning && d.Message == "Unknown chamferEdge line 'radius: 1' ignored.");
      Assert.Contains(doc.Diagnostics, d => d.Message == "Chamfer select has no distance; those edges are not chamfered.");
      Assert.Empty(doc.AllParts.Single().EdgeBlocks);
    }

    [Fact]
    public void AFilletWithADistanceLineSaysItIsUnknownAsBefore()
    {
      var doc = Parse(Box + "- filletEdge:\n  - select: 1\n  - distance: 1\n");
      Assert.Contains(doc.Diagnostics, d => d.Message == "Unknown filletEdge line 'distance: 1' ignored.");
    }

    [Theory]
    [InlineData("- select: 1\n- distance: 0\n", "Chamfer distance must be greater than zero; those edges are not chamfered.")]
    [InlineData("- select: 2\n- distance: 1\n", "Chamfer select '2' is not 0 (the start loop) or 1 (the end loop); it is ignored.")]
    [InlineData("- distance: 1\n", "Chamfer distance has no select to go with; it is ignored.")]
    [InlineData("- select: 1\n- distance: 1, 2\n", "Chamfer select names 1 loop(s) but gives 2 distance entries; the extra entries are ignored.")]
    public void ChamferProblemsUseChamferWords(string block, string message)
    {
      var doc = Parse(Box + "- chamferEdge:\n" + string.Concat(block.Split('\n').Where(l => l.Length > 0).Select(l => "  " + l + "\n")));
      Assert.False(doc.HasErrors);
      Assert.Contains(doc.Diagnostics, d => d.Level == DiagnosticLevel.Warning && d.Message == message);
    }

    [Fact]
    public void AnUnreadableChamferDistanceIsAnError()
    {
      var doc = Parse(Box + "- chamferEdge:\n  - select: 1\n  - distance: wide\n");
      Assert.Contains(doc.Diagnostics, d => d.Level == DiagnosticLevel.Error && d.Message == "Cannot read chamfer distance 'wide'.");
    }

    // ---- Several blocks, in order -------------------------------------------------------------

    [Fact]
    public void SeveralBlocksAreKeptInTheOrderWritten()
    {
      var part = SinglePart(Box +
        "- chamferEdge:\n  - select: 1\n  - distance: [1, 0]\n" +
        "- filletEdge:\n  - select: right\n    - select: 0, 1\n    - radius: [.5, .5, .5, 0, .5, .5]\n" +
        "- chamferEdge:\n  - select: 0\n  - distance: .25\n");
      Assert.Equal("Chamfer,Fillet,Chamfer", Kinds(part));
      Assert.Equal(new[] { 8, 11, 15 }, part.EdgeBlocks.Select(b => b.Line).ToArray());
      Assert.Same(part.EdgeBlocks[1].Spec, part.Fillet);
    }

    [Fact]
    public void ADeeperHeaderWithBlocksReplacesEveryInheritedBlock()
    {
      var doc = ListParser.Parse(
        "# Element: Boolean\n\n## Blocks\n\n" + Box +
        "- chamferEdge:\n  - select: 1\n  - distance: 1\n- filletEdge:\n  - select: 0\n  - radius: .5\n\n" +
        "### Plain\n\n- position: 0, 0\n\n" +
        "### Own\n\n- filletEdge:\n  - select: 1\n  - radius: .25\n- chamferEdge:\n  - select: 0\n  - distance: .1\n");
      Assert.Empty(doc.Diagnostics);
      var parts = doc.AllParts.ToList();
      Assert.Equal("Chamfer,Fillet", Kinds(parts[0]));
      Assert.Equal("Fillet,Chamfer", Kinds(parts[1]));
      Assert.Equal(0.25, parts[1].EdgeBlocks[0].Spec.Selections[0].Radii[0][0].Value, 9);
    }

    [Fact]
    public void ElementDefaultsGiveBlocksAHeaderCanReplace()
    {
      var doc = ListParser.Parse(
        "# Element: Boolean\n\n- chamferEdge:\n  - select: 1\n  - distance: 1\n\n" +
        "## First\n\n" + Box + "\n## Second\n\n" + Box + "- filletEdge:\n  - select: 1\n  - radius: .5\n");
      var parts = doc.AllParts.ToList();
      Assert.Equal("Chamfer", Kinds(parts[0]));
      Assert.Equal("Fillet", Kinds(parts[1]));
    }

    [Theory]
    [InlineData("filletEdge")]
    [InlineData("chamferEdge")]
    public void AnEmptyBlockDropsEveryInheritedBlock(string key)
    {
      var doc = ListParser.Parse(
        "# Element: Boolean\n\n## Blocks\n\n" + Box +
        "- chamferEdge:\n  - select: 1\n  - distance: 1\n- filletEdge:\n  - select: 0\n  - radius: .5\n\n" +
        "### Bare\n\n- " + key + ":\n");
      Assert.Empty(doc.Diagnostics);
      Assert.Empty(doc.AllParts.Single().EdgeBlocks);
    }

    [Fact]
    public void AnUnusableBlockStillReplacesTheInheritedOnes()
    {
      var doc = ListParser.Parse(
        "# Element: Boolean\n\n## Blocks\n\n" + Box + "- filletEdge:\n  - select: 0\n  - radius: .5\n\n" +
        "### Broken\n\n- filletEdge:\n  - select: 1\n");
      Assert.Contains(doc.Diagnostics, d => d.Message.Contains("no usable 'select' and 'radius' pair"));
      Assert.Empty(doc.AllParts.Single().EdgeBlocks);
    }

    // ---- 0 inside an edge by edge list --------------------------------------------------------

    [Fact]
    public void AZeroInsideBracketsSkipsAnEdge()
    {
      var doc = Parse(Box + "- filletEdge:\n  - select: 1\n  - radius: [.5, 0, .5, 0]\n");
      Assert.Empty(doc.Diagnostics);
      Assert.Equal(new[] { new[] { 0.5, 0.0, 0.5, 0.0 } }, Radii(doc.AllParts.Single().Fillet.Selections[0]));
    }

    [Theory]
    [InlineData("0")]
    [InlineData("[0]")]
    [InlineData("[.5, -.1]")]
    public void AZeroForAWholeLoopOrANegativeSizeStillWarns(string radius)
    {
      var doc = Parse(Box + "- filletEdge:\n  - select: 1\n  - radius: " + radius + "\n");
      Assert.Contains(doc.Diagnostics, d => d.Message == "Fillet radius must be greater than zero; those edges are not filleted.");
      Assert.Empty(doc.AllParts.Single().EdgeBlocks);
    }

    // ---- Loops by coordinate -------------------------------------------------------------------

    [Fact]
    public void AtPicksLoopsByCoordinateInsideAFaceGroup()
    {
      var doc = Parse(Box + "- filletEdge:\n  - select: top\n    - at: .075, .085\n    - radius: .005\n");
      Assert.Empty(doc.Diagnostics);
      var selection = Assert.Single(doc.AllParts.Single().Fillet.Selections);
      Assert.Equal(FilletAxis.Z, selection.Axis);
      Assert.Empty(selection.Loops);
      Assert.Equal(new[] { 0.075, 0.085 }, selection.Planes.Select(m => m.Value).ToArray());
      Assert.Equal(2, selection.LoopCount);
    }

    [Fact]
    public void AtTakesUnitsArithmeticAndOneEntryPerCoordinate()
    {
      var doc = Parse(Box + "- chamferEdge:\n  - select: front\n    - at: 2mm, 1/2\n    - distance: .1, [.2, 0]\n");
      Assert.Empty(doc.Diagnostics);
      var selection = doc.AllParts.Single().EdgeBlocks[0].Spec.Selections[0];
      Assert.Equal(FilletAxis.Y, selection.Axis);
      Assert.Equal(LengthUnit.Millimeters, selection.Planes[0].Unit);
      Assert.Equal(0.5, selection.Planes[1].Value, 9);
      Assert.Equal(new[] { new[] { 0.1 }, new[] { 0.2, 0.0 } }, Radii(selection));
    }

    [Fact]
    public void AtBesideNumberedSelectsInOneGroup()
    {
      var selections = SinglePart(Box + "- filletEdge:\n  - select: right\n    - select: 0\n    - radius: .1\n    - at: 3\n    - radius: .2\n").Fillet.Selections;
      Assert.Equal(2, selections.Count);
      Assert.Equal(new[] { 0 }, selections[0].Loops);
      Assert.Equal(3.0, Assert.Single(selections[1].Planes).Value, 9);
    }

    [Fact]
    public void AtOutsideAFaceGroupIsIgnored()
    {
      var doc = Parse(Box + "- filletEdge:\n  - at: 1\n  - select: 1\n  - radius: .1\n");
      Assert.Contains(doc.Diagnostics, d => d.Level == DiagnosticLevel.Warning && d.Message.StartsWith("'at' picks loops by their coordinate inside a face group"));
      Assert.Equal(new[] { 1 }, Assert.Single(doc.AllParts.Single().Fillet.Selections).Loops);
    }

    [Fact]
    public void MoreSizesThanCoordinatesWarn()
    {
      var doc = Parse(Box + "- filletEdge:\n  - select: top\n    - at: 1\n    - radius: .1, .2\n");
      Assert.Contains(doc.Diagnostics, d => d.Message == "Fillet select names 1 loop(s) but gives 2 radius entries; the extra entries are ignored.");
    }

    [Fact]
    public void AnUnreadableCoordinateIsAnError()
    {
      var doc = Parse(Box + "- filletEdge:\n  - select: top\n    - at: high\n    - radius: .1\n");
      Assert.Contains(doc.Diagnostics, d => d.Level == DiagnosticLevel.Error && d.Message == "Cannot read loop coordinate 'high'.");
      Assert.True(doc.AllParts.Single().HasError);
    }

    // ---- Edge blocks on select parts -------------------------------------------------------------

    [Fact]
    public void ASelectPartTakesBlocksInFaceGroups()
    {
      var doc = Parse("- select: Grooved Post\n- filletEdge:\n  - select: top\n    - at: .9, 1.1\n    - radius: .03\n");
      Assert.Empty(doc.Diagnostics);
      var part = doc.AllParts.Single();
      Assert.Equal(PartGenerator.Select, part.Generator);
      Assert.Single(part.EdgeBlocks);
      Assert.False(part.HasError);
    }

    [Fact]
    public void ANumberedSelectOnASelectPartIsAnError()
    {
      var doc = Parse("- select: Grooved Post\n- chamferEdge:\n  - select: 1\n  - distance: .1\n");
      var error = Assert.Single(doc.Diagnostics, d => d.Level == DiagnosticLevel.Error);
      Assert.Equal("Part 'Block': a select part reads solids that have no depth axis of their own; write its chamferEdge selects inside a face group (select: top, front or right).", error.Message);
      Assert.Equal(7, error.Line);
      Assert.True(doc.AllParts.Single().HasError);
    }

    [Fact]
    public void TheNestedSelectsOfABlockDoNotMakeASequence()
    {
      var part = SinglePart("- LayerName: Posts\n- actions: select\n- filletEdge:\n  - select: top\n    - select: 1\n    - radius: .1\n");
      Assert.False(part.IsSequence);
      Assert.Equal(PartGenerator.Select, part.Generator);
    }

    // ---- Where blocks do nothing ---------------------------------------------------------------

    [Fact]
    public void BlocksOnACurveWarnInTheirOwnWords()
    {
      var doc = Parse("- height: 1\n- width: 1\n- chamferEdge:\n  - select: 1\n  - distance: .1\n- filletEdge:\n  - select: 0\n  - radius: .1\n- actions: curve\n");
      var warning = Assert.Single(doc.Diagnostics);
      Assert.Equal("Part 'Block': chamferEdge and filletEdge apply to extruded parts only; they are ignored.", warning.Message);
    }

    [Fact]
    public void AChamferOnAThroughCutterDoesNothing()
    {
      var doc = Parse("- height: 1\n- width: 1\n- depth: through\n- chamferEdge:\n  - select: 1\n  - distance: .1\n- actions: subtract\n");
      var warning = Assert.Single(doc.Diagnostics);
      Assert.Equal("Part 'Block': chamferEdge does nothing on a through cutter; it is ignored.", warning.Message);
    }

    // ---- Writing -------------------------------------------------------------------------------

    [Fact]
    public void TheWriterWritesBlocksInOrderWithAtAndDistance()
    {
      var text = ListWriter.Write(Parse(Box +
        "- chamferEdge:\n  - select: 1\n  - distance: [1, 0]\n" +
        "- filletEdge:\n  - select: top\n    - at: 2, 3mm\n    - radius: .5\n    - select: 0\n    - radius: .25\n")).Replace("\r\n", "\n");

      Assert.Contains(
        "- chamferEdge:\n" +
        "  - select: 1\n" +
        "  - distance: [1, 0]\n" +
        "- filletEdge:\n" +
        "  - select: top\n" +
        "    - at: 2, 3mm\n" +
        "    - radius: 0.5\n" +
        "    - select: 0\n" +
        "    - radius: 0.25\n" +
        "- actions: extrude\n", text);
    }

    [Fact]
    public void ASelectPartIsWrittenWithItsBlocks()
    {
      var text = ListWriter.Write(Parse("- select: Grooved Post\n- filletEdge:\n  - select: top\n    - at: .9, 1.1\n    - radius: .03\n")).Replace("\r\n", "\n");
      Assert.Contains("- select: Grooved Post\n- filletEdge:\n  - select: top\n    - at: 0.9, 1.1\n    - radius: 0.03\n", text);
    }

    [Fact]
    public void BlocksSurviveAWriteAndAReparse()
    {
      var doc = Parse(Box +
        "- chamferEdge:\n  - select: 1\n  - distance: [1, 0]\n" +
        "- filletEdge:\n  - select: right\n    - select: 0, 1\n    - radius: [.5, .5, .5, 0, .5, .5]\n    - at: 4\n    - radius: .1\n");
      var once = ListWriter.Write(doc);
      var again = ListParser.Parse(once);
      Assert.Empty(again.Diagnostics);
      var part = again.AllParts.Single();
      Assert.Equal("Chamfer,Fillet", Kinds(part));
      Assert.Equal(2, part.Fillet.Selections.Count);
      Assert.Equal(4.0, part.Fillet.Selections[1].Planes[0].Value, 9);
      Assert.Equal(once, ListWriter.Write(again));
    }
  }
}
