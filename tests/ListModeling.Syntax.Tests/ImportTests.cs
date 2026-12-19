using System.Linq;
using ListModeling.Core.Syntax;
using Xunit;

namespace ListModeling.Syntax.Tests
{
  /// <summary>
  /// Import: a header that brings a file into the model as a block and places it by its
  /// position lines, and rotation, which turns it. The parser never looks at the disk.
  /// </summary>
  [Trait("suite", "unit")]
  public class ImportTests
  {
    static ListDocument Parse(string body) => ListParser.Parse("# Element: Boolean\n\n## Shelf\n\n" + body);

    static Part SinglePart(string body) => Assert.Single(Parse(body).AllParts);

    // ---- The value and the kind of file ----------------------------------------------

    [Theory]
    [InlineData("parts/shelf.3dm", ImportKind.Model)]
    [InlineData("parts/screw.stl", ImportKind.Mesh)]
    [InlineData("parts/screw.obj", ImportKind.Mesh)]
    [InlineData("parts/bracket.step", ImportKind.Step)]
    [InlineData("parts/bracket.stp", ImportKind.Step)]
    [InlineData("parts/bracket.md", ImportKind.List)]
    [InlineData("parts/bracket.txt", ImportKind.List)]
    [InlineData("PARTS/SHELF.3DM", ImportKind.Model)]
    [InlineData("parts/Screw.Stl", ImportKind.Mesh)]
    [InlineData("parts/bracket.STEP", ImportKind.Step)]
    [InlineData("parts/Bracket.MD", ImportKind.List)]
    public void TheEndingTellsTheKindWithoutRegardToCase(string path, ImportKind kind)
    {
      var doc = Parse("- Import: " + path + "\n");
      Assert.Empty(doc.Diagnostics);
      var part = doc.AllParts.Single();
      Assert.True(part.IsImport);
      Assert.Equal(path, part.ImportPath);
      Assert.Equal(kind, ImportFiles.KindOf(part.ImportPath));
      Assert.False(part.HasError);
    }

    [Theory]
    [InlineData("Import")]
    [InlineData("import")]
    [InlineData("IMPORT")]
    public void TheKeyIgnoresCase(string key)
    {
      Assert.True(SinglePart("- " + key + ": shelf.3dm\n").IsImport);
    }

    [Theory]
    [InlineData("\"parts/shelf.3dm\"", "parts/shelf.3dm")]
    [InlineData("'parts/shelf.3dm'", "parts/shelf.3dm")]
    [InlineData("`parts/shelf.3dm`", "parts/shelf.3dm")]
    [InlineData("\"my parts/top shelf.3dm\"", "my parts/top shelf.3dm")]
    [InlineData("my parts/top shelf.3dm", "my parts/top shelf.3dm")]
    [InlineData("~/parts/shelf.3dm", "~/parts/shelf.3dm")]
    [InlineData("parts\\shelf.3dm", "parts\\shelf.3dm")]
    [InlineData("../shared/screw (2).stl", "../shared/screw (2).stl")]
    [InlineData("C:\\Users\\demo-user\\Documents\\shelf\\parts\\shelf.3dm", "C:\\Users\\demo-user\\Documents\\shelf\\parts\\shelf.3dm")]
    [InlineData("C:/Users/demo-user/Documents/shelf/parts/shelf.3dm", "C:/Users/demo-user/Documents/shelf/parts/shelf.3dm")]
    public void ThePathIsKeptAsWrittenWithoutItsQuotes(string written, string expected)
    {
      var doc = Parse("- Import: " + written + "\n");
      Assert.Empty(doc.Diagnostics);
      Assert.Equal(expected, doc.AllParts.Single().ImportPath);
    }

    [Fact]
    public void ThePathIsNeverReadAsANumber()
    {
      var part = SinglePart("- Import: 2024/10.stl\n");
      Assert.Equal("2024/10.stl", part.ImportPath);
      Assert.False(part.HasError);
    }

    [Theory]
    [InlineData("plan.dwg", "plan.dwg")]
    [InlineData("parts/shelf", "parts/shelf")]
    [InlineData("\"parts/shelf.3dmx\"", "parts/shelf.3dmx")]
    [InlineData("parts.v2/shelf", "parts.v2/shelf")]
    public void AnEndingThatCannotBeImportedIsAnErrorAndThePartIsSkipped(string written, string path)
    {
      var doc = Parse("- Import: " + written + "\n- position: 1, 2\n");
      var error = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Error, error.Level);
      Assert.Equal(5, error.Line);
      Assert.Equal(
        "Import: \"" + path + "\" is not a file that can be imported. Use .3dm, .stl, .obj, .step, .stp, .md or .txt.",
        error.Message);
      Assert.True(doc.AllParts.Single().HasError);
    }

    [Fact]
    public void ABadEndingAboveDoesNotMarkAPartThatNamesAFileOfItsOwn()
    {
      var doc = ListParser.Parse(
        "# Element: Boolean\n\n## Parts\n\n- Import: plan.dwg\n\n### Shelf\n\n- Import: shelf.3dm\n\n### Plan\n\n- position: 5, 5\n");
      Assert.Single(doc.Diagnostics, d => d.Level == DiagnosticLevel.Error);
      var shelf = doc.AllParts.Single(p => p.Name == "Shelf");
      var plan = doc.AllParts.Single(p => p.Name == "Plan");
      Assert.False(shelf.HasError);
      Assert.Equal("shelf.3dm", shelf.ImportPath);
      Assert.True(plan.HasError);
    }

    // ---- Clearing ----------------------------------------------------------------------

    [Theory]
    [InlineData("")]
    [InlineData("null")]
    [InlineData("none")]
    [InlineData("\"\"")]
    public void AnEmptyValueImportsNothing(string value)
    {
      var part = SinglePart("- Import: " + value + "\n- height: 1\n- width: 2\n- depth: 3\n");
      Assert.False(part.IsImport);
      Assert.Null(part.ImportPath);
      Assert.False(part.HasError);
    }

    [Theory]
    [InlineData("")]
    [InlineData("null")]
    [InlineData("none")]
    public void AnEmptyValueClearsAnImportFromTheHeaderAbove(string value)
    {
      var doc = ListParser.Parse(
        "# Element: Boolean\n\n## Parts\n\n- Import: shelf.3dm\n\n### Placed\n\n- position: 1, 2\n\n" +
        "### Built\n\n- Import: " + value + "\n- height: 1\n- width: 2\n- depth: 3\n");
      Assert.Empty(doc.Diagnostics);
      Assert.True(doc.AllParts.Single(p => p.Name == "Placed").IsImport);
      var built = doc.AllParts.Single(p => p.Name == "Built");
      Assert.False(built.IsImport);
      Assert.False(built.HasError);
      Assert.Equal(PartGenerator.Extrude, built.Generator);
    }

    // ---- Containers and element defaults ------------------------------------------------

    [Fact]
    public void AnImportOnAContainerReachesThePartsUnderIt()
    {
      var doc = ListParser.Parse(
        "# Element: Boolean\n\n## Screws\n\n- Import: parts/screw.stl\n- orientation: front\n\n" +
        "### Left\n\n- position: -30, 8\n\n### Right\n\n- position: 30, 8\n");
      Assert.Empty(doc.Diagnostics);
      var parts = doc.AllParts.ToList();
      Assert.Equal(2, parts.Count);
      Assert.All(parts, p => Assert.True(p.IsImport));
      Assert.All(parts, p => Assert.Equal("parts/screw.stl", p.ImportPath));
      Assert.All(parts, p => Assert.Equal(5, p.ImportLine));
      Assert.All(parts, p => Assert.Equal(Orientation.Front, p.Orientation));
      Assert.Equal(-30.0, parts[0].PositionA.Value, 9);
      Assert.Equal(30.0, parts[1].PositionA.Value, 9);
    }

    [Fact]
    public void AnImportAmongTheElementDefaultsReachesEveryPart()
    {
      var doc = ListParser.Parse(
        "# Element: Boolean\n- Import: parts/screw.stl\n\n## Left\n\n- position: -30, 8\n\n## Right\n\n- position: 30, 8\n");
      Assert.Empty(doc.Diagnostics);
      Assert.All(doc.AllParts, p => Assert.True(p.IsImport));
    }

    [Fact]
    public void ASequenceUnderAContainerThatImportsIgnoresTheImport()
    {
      var doc = ListParser.Parse(
        "# Element: Boolean\n\n## Screws\n\n- Import: parts/screw.stl\n\n### Left\n\n- position: -30, 8\n\n" +
        "### Move Them\n\n- select: Left\n- actions: changeLayer\n- value: Hardware\n");
      Assert.Empty(doc.Diagnostics);
      var sequence = doc.AllParts.Single(p => p.Name == "Move Them");
      Assert.True(sequence.IsSequence);
      Assert.False(sequence.IsImport);
      Assert.Null(sequence.ImportPath);
      Assert.False(sequence.HasError);
      Assert.True(doc.AllParts.Single(p => p.Name == "Left").IsImport);
    }

    [Fact]
    public void ASelectPartUnderAContainerThatImportsIgnoresTheImport()
    {
      var doc = ListParser.Parse(
        "# Element: Boolean\n\n## Screws\n\n- Import: parts/screw.stl\n\n### Left\n\n- position: -30, 8\n\n" +
        "### Old Plate\n\n- select: Plate\n");
      Assert.Empty(doc.Diagnostics);
      var select = doc.AllParts.Single(p => p.Name == "Old Plate");
      Assert.Equal(PartGenerator.Select, select.Generator);
      Assert.False(select.IsImport);
      Assert.False(select.HasError);
    }

    // ---- What an import does not use ----------------------------------------------------

    [Fact]
    public void AShapeAndSizesOnItsOwnLinesGiveOneInfoLine()
    {
      var doc = Parse("- Import: shelf.3dm\n- shape: circle\n- height: 4\n- depth: 2\n- position: 1, 2\n");
      var info = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Info, info.Level);
      Assert.Equal(3, info.Line);
      Assert.Equal("Part 'Shelf' imports a file, so shape, height and depth are not used.", info.Message);
      var part = doc.AllParts.Single();
      Assert.True(part.IsImport);
      Assert.False(part.HasError);
    }

    [Theory]
    [InlineData("- radius: 3\n", "radius is")]
    [InlineData("- width: 3\n- Height: 2\n", "width and Height are")]
    [InlineData("- thickness: 3\n", "thickness is")]
    [InlineData("- cornerRadius: 1\n", "cornerRadius is")]
    [InlineData("- turns: 3\n- pitch: 2\n", "turns and pitch are")]
    [InlineData("- curve: Rail\n", "curve is")]
    [InlineData("- points: (0, 0), (4, 0), (4, 4)\n", "points is")]
    [InlineData("- filletEdge:\n  - select: 0\n  - radius: .1\n", "filletEdge is")]
    [InlineData("- chamferEdge:\n  - select: 0\n  - distance: .1\n", "chamferEdge is")]
    [InlineData("- actions: extrude\n", "extrude is")]
    [InlineData("- actions: curve\n", "curve is")]
    [InlineData("- actions: pipe\n- radius: 1\n", "pipe and radius are")]
    [InlineData("- actions: revolve\n", "revolve is")]
    public void EachLineAnImportDoesNotUseIsNamedAsWritten(string lines, string named)
    {
      var doc = Parse("- Import: shelf.3dm\n" + lines);
      var info = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Info, info.Level);
      Assert.Equal("Part 'Shelf' imports a file, so " + named + " not used.", info.Message);
      Assert.True(doc.AllParts.Single().IsImport);
    }

    [Fact]
    public void AShapeAndSizesFromAboveArePassedOverWithoutAWord()
    {
      var doc = ListParser.Parse(
        "# Element: Boolean\n- shape: circle\n- radius: 2\n- depth: 1\n\n## Posts\n\n- actions: extrude\n- filletEdge:\n  - select: 1\n  - radius: .1\n\n" +
        "### Post\n\n- position: 0, 0\n\n### Shelf\n\n- Import: shelf.3dm\n- position: 5, 5\n");
      Assert.Empty(doc.Diagnostics);
      var shelf = doc.AllParts.Single(p => p.Name == "Shelf");
      Assert.True(shelf.IsImport);
      Assert.False(shelf.HasError);
      Assert.False(doc.AllParts.Single(p => p.Name == "Post").IsImport);
    }

    [Fact]
    public void AnImportNeedsNoSizeAtAll()
    {
      var doc = Parse("- Import: shelf.3dm\n");
      Assert.Empty(doc.Diagnostics);
      Assert.False(doc.HasErrors);
    }

    [Fact]
    public void AnImportReadsItsLayerOrientationAndPlace()
    {
      var doc = Parse(
        "- Import: parts/shelf.3dm\n- LayerName: Assembly::Wood\n- LayerColor: #8b5a2b\n- orientation: front\n" +
        "- position: 3, 4\n- offset: 5\n- rotation: 90\n");
      Assert.Empty(doc.Diagnostics);
      var part = doc.AllParts.Single();
      Assert.Equal("Assembly::Wood", part.LayerName);
      Assert.Equal("#8b5a2b", part.LayerColor);
      Assert.Equal(Orientation.Front, part.Orientation);
      Assert.Equal(3.0, part.PositionA.Value, 9);
      Assert.Equal(4.0, part.PositionB.Value, 9);
      Assert.Equal(5.0, part.Offset.Value, 9);
      Assert.Equal(90.0, part.Rotation.Value, 9);
    }

    [Fact]
    public void AnImportReadsPositionsAndWorldCoordinates()
    {
      var doc = Parse("- Import: parts/screw.stl\n- positions:\n  - -30, 8\n  - 30, 8\n- z-position: 12\n");
      Assert.Empty(doc.Diagnostics);
      var part = doc.AllParts.Single();
      Assert.Equal(2, part.Positions.Count);
      Assert.Equal(-30.0, part.Positions[0].A.Value, 9);
      Assert.Equal(12.0, part.Offset.Value, 9);
    }

    // ---- Roles -------------------------------------------------------------------------

    [Theory]
    [InlineData("subtract", "subtract")]
    [InlineData("union", "union")]
    [InlineData("inlay", "inlay")]
    [InlineData("cut", "subtract")]
    [InlineData("extrude, subtract", "subtract")]
    public void ARoleOnItsOwnLinesWarnsAndTheImportIsPlacedAllTheSame(string actions, string role)
    {
      var doc = Parse("- Import: shelf.3dm\n- actions: " + actions + "\n");
      var warning = Assert.Single(doc.Diagnostics, d => d.Level == DiagnosticLevel.Warning);
      Assert.Equal(3, warning.Line);
      Assert.Equal(
        "Part 'Shelf' imports a file. An import cannot cut or merge, so " + role + " is ignored and the file is placed as it is.",
        warning.Message);
      var part = doc.AllParts.Single();
      Assert.True(part.IsImport);
      Assert.False(part.HasError);
      Assert.Equal(PartRole.Keep, part.Role);
    }

    [Fact]
    public void ARoleFromAboveWarnsToo()
    {
      var doc = ListParser.Parse(
        "# Element: Boolean\n\n## Cutters\n\n- actions: subtract\n\n### Shelf\n\n- Import: shelf.3dm\n");
      var warning = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Warning, warning.Level);
      Assert.Contains("An import cannot cut or merge, so subtract is ignored", warning.Message);
      var part = doc.AllParts.Single();
      Assert.True(part.IsImport);
      Assert.Equal(PartRole.Keep, part.Role);
    }

    [Theory]
    [InlineData("Boolean")]
    [InlineData("BooleanDifference")]
    [InlineData("BooleanUnion")]
    [InlineData("Loft")]
    public void AnElementThatHoldsOnlyImportsIsCompleteWhateverItsType(string type)
    {
      var doc = ListParser.Parse(
        "# Element: " + type + "\n\n## Shelf\n\n- Import: parts/shelf.3dm\n\n## Screws\n\n- Import: parts/screw.stl\n- positions: (-30, 8), (30, 8)\n");
      Assert.Empty(doc.Diagnostics);
      Assert.All(doc.AllParts, p => Assert.True(p.IsImport));
    }

    // ---- Steps -------------------------------------------------------------------------

    [Fact]
    public void AHeaderCannotImportAndRunSteps()
    {
      var doc = Parse("- Import: shelf.3dm\n- select: Plate\n- actions: changeLayer\n- value: Wood\n");
      var error = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Error, error.Level);
      Assert.Equal(5, error.Line);
      Assert.Equal("Part 'Shelf' cannot import a file and run steps. Give the steps a header of their own.", error.Message);
      var part = doc.AllParts.Single();
      Assert.True(part.HasError);
      Assert.True(part.IsSequence);
      Assert.False(part.IsImport);
    }

    // "- Import: shelf.3dm" with "- actions: select" and no target reads the model as
    // solids; ImportSolidsTests has it.
    [Theory]
    [InlineData("- Import: shelf.3dm\n- select: Plate\n")]
    [InlineData("- select: Plate\n- Import: shelf.3dm\n")]
    public void AHeaderCannotImportAndSelectATarget(string lines)
    {
      var doc = Parse(lines);
      var error = Assert.Single(doc.Diagnostics, d => d.Level == DiagnosticLevel.Error);
      Assert.Equal("Part 'Shelf' cannot import a file and run steps. Give the steps a header of their own.", error.Message);
      var part = doc.AllParts.Single();
      Assert.True(part.HasError);
      Assert.False(part.IsImport);
    }

    // ---- Rotation ------------------------------------------------------------------------

    [Theory]
    [InlineData("90", 90.0)]
    [InlineData("-45", -45.0)]
    [InlineData("22.5", 22.5)]
    [InlineData("360/8", 45.0)]
    [InlineData("180 + 90", 270.0)]
    [InlineData("0", 0.0)]
    public void RotationIsAPlainNumberOfDegreesWithArithmetic(string value, double expected)
    {
      var doc = Parse("- Import: shelf.3dm\n- rotation: " + value + "\n");
      Assert.Empty(doc.Diagnostics);
      Assert.Equal(expected, doc.AllParts.Single().Rotation.Value, 9);
    }

    [Fact]
    public void RotationIsNullWhenNotWritten()
    {
      Assert.Null(SinglePart("- Import: shelf.3dm\n").Rotation);
    }

    [Theory]
    [InlineData("90mm")]
    [InlineData("90deg")]
    public void AUnitOnRotationWarnsAndIsIgnored(string value)
    {
      var doc = Parse("- Import: shelf.3dm\n- rotation: " + value + "\n");
      var warning = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Warning, warning.Level);
      Assert.Equal("Rotation is a number of degrees; the unit on '" + value + "' is ignored.", warning.Message);
      Assert.Equal(90.0, doc.AllParts.Single().Rotation.Value, 9);
    }

    [Fact]
    public void RotationThatIsNoNumberIsAnErrorAsTurnsAre()
    {
      var doc = Parse("- Import: shelf.3dm\n- rotation: a quarter turn\n");
      var error = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Error, error.Level);
      Assert.StartsWith("Cannot read rotation 'a quarter turn'", error.Message);
      Assert.True(doc.AllParts.Single().HasError);
    }

    [Fact]
    public void RotationOnAPartThatImportsNothingGivesAnInfoLine()
    {
      var doc = Parse("- height: 1\n- width: 2\n- depth: 3\n- rotation: 90\n");
      var info = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Info, info.Level);
      Assert.Equal("Part 'Shelf': rotation is used on an import only.", info.Message);
      var part = doc.AllParts.Single();
      Assert.False(part.HasError);
      Assert.Equal(90.0, part.Rotation.Value, 9);
    }

    [Fact]
    public void AnEmptyRotationClearsOneFromAbove()
    {
      var doc = ListParser.Parse(
        "# Element: Boolean\n\n## Screws\n\n- Import: parts/screw.stl\n- rotation: 90\n\n" +
        "### Turned\n\n- position: 1, 1\n\n### Straight\n\n- rotation:\n- position: 2, 2\n");
      Assert.Empty(doc.Diagnostics);
      Assert.Equal(90.0, doc.AllParts.Single(p => p.Name == "Turned").Rotation.Value, 9);
      Assert.Null(doc.AllParts.Single(p => p.Name == "Straight").Rotation);
    }

    // ---- What a part is, an import is too ---------------------------------------------------

    [Fact]
    public void AnImportIsOwnedByItsHeaderAndTheHeadersAboveIt()
    {
      var doc = ListParser.Parse(
        "# Element: Boolean\n\n## Hardware\n\n### Screws\n\n- Import: parts/screw.stl\n- positions: (-30, 8), (30, 8)\n");
      Assert.Empty(doc.Diagnostics);
      Assert.Equal(new[] { "Hardware", "Screws" }, doc.AllParts.Single().Path);
    }

    [Fact]
    public void AnImportJoinsAGroupAndIsBuiltAgainByAReference()
    {
      var doc = ListParser.Parse(
        "# Element: Boolean\n\n## Screws\n\n### group:screws\n\n- Import: parts/screw.stl\n- position: -30, 8\n\n" +
        "# Element: Boolean\n\n## group:screws[0]\n\n- position: 30, 8\n");
      Assert.DoesNotContain(doc.Diagnostics, d => d.Level != DiagnosticLevel.Info);
      var parts = doc.AllParts.ToList();
      Assert.Equal(2, parts.Count);
      Assert.All(parts, p => Assert.True(p.IsImport));
      Assert.All(parts, p => Assert.Equal("screws", p.Group));
      Assert.Equal(30.0, parts[1].PositionA.Value, 9);
    }

    [Fact]
    public void ASequenceCanSelectAnImportByItsHeader()
    {
      var doc = ListParser.Parse(
        "# Element: Boolean\n\n## Screws\n\n- Import: parts/screw.stl\n- positions: (-30, 8), (30, 8)\n\n" +
        "## Tidy\n\n- select: Screws[1]\n- actions: changeLayer\n- value: Hardware\n");
      Assert.Empty(doc.Diagnostics);
      Assert.True(doc.AllParts.First().IsImport);
      Assert.True(doc.AllParts.Last().IsSequence);
    }

    // ---- The writer -----------------------------------------------------------------------

    [Fact]
    public void TheWriterWritesAnImportWithItsLayerAndPlaceAndNoShape()
    {
      var doc = Parse(
        "- Import: \"parts/shelf.3dm\"\n- LayerName: Assembly::Wood\n- LayerColor: #8b5a2b\n- orientation: front\n" +
        "- position: 3, 4\n- offset: 5\n- rotation: 90\n- height: 2\n- actions: subtract\n");
      var written = ListWriter.Write(doc).Replace("\r\n", "\n");
      Assert.Equal(
        "# Element: Boolean\n\n## Shelf\n\n" +
        "- Import: parts/shelf.3dm\n- LayerName: \"Assembly\", \"Wood\"\n- LayerColor: #8b5a2b\n- orientation: front\n" +
        "- position: 3, 4\n- offset: 5\n- rotation: 90\n",
        written);
    }

    [Fact]
    public void TheWriterLeavesOutATopOrientationAndAZeroRotation()
    {
      var written = ListWriter.Write(Parse("- Import: shelf.3dm\n- orientation: top\n- rotation: 0\n")).Replace("\r\n", "\n");
      Assert.Equal("# Element: Boolean\n\n## Shelf\n\n- Import: shelf.3dm\n- position: 0, 0\n", written);
    }

    [Fact]
    public void TheWriterWritesPositionsInPlaceOfThePosition()
    {
      var written = ListWriter.Write(Parse("- Import: screw.stl\n- positions:\n  - -30, 8\n  - 30, 8\n")).Replace("\r\n", "\n");
      Assert.Equal("# Element: Boolean\n\n## Shelf\n\n- Import: screw.stl\n- positions: (-30, 8), (30, 8)\n", written);
    }

    [Theory]
    [InlineData("parts/shelf.3dm", "parts/shelf.3dm")]
    [InlineData("my parts/top shelf (2).3dm", "my parts/top shelf (2).3dm")]
    [InlineData("C:\\Users\\demo-user\\Documents\\shelf.3dm", "C:\\Users\\demo-user\\Documents\\shelf.3dm")]
    [InlineData("~/parts/shelf_v2.3dm", "~/parts/shelf_v2.3dm")]
    [InlineData("parts/shelf #2.3dm", "\"parts/shelf #2.3dm\"")]
    [InlineData("parts/shelf, oak.3dm", "\"parts/shelf, oak.3dm\"")]
    public void TheWriterQuotesAPathOnlyWhenItHoldsMoreThanPlainCharacters(string path, string written)
    {
      var text = ListWriter.Write(Parse("- Import: \"" + path + "\"\n"));
      Assert.Contains("- Import: " + written + "\n", text.Replace("\r\n", "\n"));
    }

    [Theory]
    [InlineData("- Import: parts/shelf.3dm\n- LayerName: Assembly::Wood\n- position: 0, 0\n- z-position: 12\n")]
    [InlineData("- Import: \"my parts/shelf #2.stl\"\n- orientation: left\n- rotation: -22.5\n- positions: (1, 2), (3, 4)\n")]
    [InlineData("- Import: ~/parts/bracket.md\n- orientation: bottom\n- offset: 2mm\n- position: 1in, 2in\n")]
    [InlineData("- Import: plan.dwg\n- position: 1, 2\n")]
    public void AnImportRoundTripsThroughTheWriter(string lines)
    {
      var first = Parse(lines);
      var written = ListWriter.Write(first);
      var second = ListParser.Parse(written);

      var a = first.AllParts.Single();
      var b = second.AllParts.Single();
      Assert.Equal(a.IsImport, b.IsImport);
      Assert.Equal(a.ImportPath, b.ImportPath);
      Assert.Equal(a.LayerName, b.LayerName);
      Assert.Equal(a.Orientation, b.Orientation);
      Assert.Equal(a.Rotation ?? 0, b.Rotation ?? 0, 9);
      Assert.Equal(a.PositionA.ToString(), b.PositionA.ToString());
      Assert.Equal(a.PositionB.ToString(), b.PositionB.ToString());
      Assert.Equal(a.Offset.ToString(), b.Offset.ToString());
      Assert.Equal(a.Positions.Count, b.Positions.Count);
      Assert.Equal(a.HasError, b.HasError);
      Assert.Equal(written, ListWriter.Write(second));
    }

    [Fact]
    public void TheWriterKeepsARotationOnAPartThatImportsNothing()
    {
      var written = ListWriter.Write(Parse("- height: 1\n- width: 2\n- depth: 3\n- rotation: 45\n"));
      Assert.Contains("- rotation: 45", written);
      Assert.Equal(45.0, ListParser.Parse(written).AllParts.Single().Rotation.Value, 9);
    }

    [Fact]
    public void ACloneCarriesTheImportAndTheRotation()
    {
      var part = SinglePart("- Import: parts/shelf.3dm\n- rotation: 90\n");
      var copy = part.Clone();
      Assert.Equal("parts/shelf.3dm", copy.ImportPath);
      Assert.Equal(part.ImportLine, copy.ImportLine);
      Assert.Equal(90.0, copy.Rotation.Value, 9);
      Assert.True(copy.IsImport);
    }

    [Fact]
    public void AListWithoutImportHasNoImportPart()
    {
      var doc = Parse("- height: 1\n- width: 2\n- depth: 3\n");
      Assert.Empty(doc.Diagnostics);
      var part = doc.AllParts.Single();
      Assert.False(part.IsImport);
      Assert.Null(part.ImportPath);
      Assert.Null(part.Rotation);
      Assert.Equal(0, part.ImportLine);
    }
  }
}
