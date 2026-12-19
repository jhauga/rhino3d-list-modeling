using System.Linq;
using ListModeling.Core.Syntax;
using Xunit;

namespace ListModeling.Syntax.Tests
{
  /// <summary>
  /// An Import read as solids: a header whose own lines hold an Import of a Rhino model
  /// and "actions: select" brings the model's closed solids in as kept solids of the
  /// element, for its subtract and union parts to cut and join. Without the select, an
  /// Import stays a block.
  /// </summary>
  [Trait("suite", "unit")]
  public class ImportSolidsTests
  {
    const string Cut = "\n## Screw Hole\n\n- radius: 1.7\n- depth: through\n- actions: subtract\n";

    static ListDocument Parse(string body, string element = "BooleanDifference")
      => ListParser.Parse($"# Element: {element}\n\n## Front Shell\n\n" + body + Cut);

    static Part Shell(ListDocument doc) => doc.AllParts.First(p => p.Name == "Front Shell");

    [Fact]
    public void AnImportWithActionsSelectReadsItsModelAsSolids()
    {
      var doc = Parse("- Import: kept/front-shell.3dm\n- LayerName: Housing::Front\n- position: 0, 0\n- actions: select\n");
      Assert.Empty(doc.Diagnostics);
      var shell = Shell(doc);
      Assert.True(shell.IsImport);
      Assert.True(shell.ImportsSolids);
      Assert.Equal("kept/front-shell.3dm", shell.ImportPath);
      Assert.Equal(PartGenerator.Select, shell.Generator);
      Assert.Equal(PartRole.Keep, shell.Role);
      Assert.Null(shell.SelectTarget);
      Assert.Equal("Housing::Front", shell.LayerName);
      Assert.False(shell.HasError);
    }

    [Fact]
    public void WithoutTheSelectAnImportStaysABlock()
    {
      var shell = Shell(Parse("- Import: kept/front-shell.3dm\n"));
      Assert.True(shell.IsImport);
      Assert.False(shell.ImportsSolids);
    }

    [Fact]
    public void ASelectThatNamesATargetBesideAnImportIsStillAnError()
    {
      var doc = Parse("- Import: kept/front-shell.3dm\n- select: Lid\n");
      Assert.Contains(doc.Diagnostics, d => d.Level == DiagnosticLevel.Error && d.Message == "Part 'Front Shell' cannot import a file and run steps. Give the steps a header of their own.");
      Assert.False(Shell(doc).ImportsSolids);
    }

    [Fact]
    public void AnImportFromAHeaderAboveIsPassedOverByASelectPart()
    {
      var doc = ListParser.Parse("# Element: BooleanDifference\n\n## Shells\n\n- Import: kept/front-shell.3dm\n\n### Front Shell\n\n- actions: select\n" + Cut);
      var shell = Shell(doc);
      Assert.False(shell.IsImport);
      Assert.False(shell.ImportsSolids);
      Assert.Equal(PartGenerator.Select, shell.Generator);
    }

    [Fact]
    public void OnlyARhinoModelCanBeReadAsSolids()
    {
      var doc = Parse("- Import: parts/bracket.stl\n- actions: select\n");
      Assert.Contains(doc.Diagnostics, d => d.Level == DiagnosticLevel.Error && d.Line == 5 &&
        d.Message == "Part 'Front Shell': an Import read as solids, with 'actions: select', takes a Rhino model (.3dm); \"bracket.stl\" is not one.");
      Assert.True(Shell(doc).HasError);
    }

    [Theory]
    [InlineData("BooleanUnion")]
    [InlineData("Loft")]
    public void TheSolidsAreKeptSoAnElementThatOnlyUnionsOrMakesSurfacesCannotHoldThem(string element)
    {
      var doc = Parse("- Import: kept/front-shell.3dm\n- actions: select\n", element);
      Assert.Contains(doc.Diagnostics, d => d.Level == DiagnosticLevel.Error &&
        d.Message == "Part 'Front Shell' reads a file as solids, which are kept; put it in a Boolean or BooleanDifference element.");
    }

    [Fact]
    public void PositionsWarnAndWhatBuildsAShapeIsNotUsed()
    {
      var doc = Parse("- Import: kept/front-shell.3dm\n- positions: (0, 0), (10, 0)\n- radius: 2\n- actions: select\n");
      Assert.Contains(doc.Diagnostics, d => d.Level == DiagnosticLevel.Warning &&
        d.Message == "Part 'Front Shell': positions are ignored on an Import read as solids; it is placed once, at its position.");
      Assert.Contains(doc.Diagnostics, d => d.Level == DiagnosticLevel.Info && d.Message == "Part 'Front Shell' imports a file, so radius is not used.");
      Assert.False(Shell(doc).HasError);
    }

    [Fact]
    public void SelectWithARoleBesideAnImportPlacesABlockAsBefore()
    {
      var doc = Parse("- Import: kept/front-shell.3dm\n- actions: select, subtract\n");
      Assert.False(Shell(doc).ImportsSolids);
      Assert.Contains(doc.Diagnostics, d => d.Level == DiagnosticLevel.Warning && d.Message.Contains("An import cannot cut or merge, so subtract is ignored"));
    }

    [Fact]
    public void TheImportIsListedForTheFileCheckAndWrittenBackWithItsSelect()
    {
      var doc = Parse("- Import: \"kept/front shell.3dm\"\n- position: 2, 3\n- actions: select\n");
      var entry = Assert.Single(ImportCheck.Entries(doc));
      Assert.Equal("kept/front shell.3dm", entry.Path);

      var text = ListWriter.Write(doc).Replace("\r\n", "\n");
      Assert.Contains("- Import: kept/front shell.3dm\n", text);
      Assert.Contains("- actions: select\n", text);
      var again = ListParser.Parse(text);
      Assert.True(Shell(again).ImportsSolids);
      Assert.Equal(text, ListWriter.Write(again).Replace("\r\n", "\n"));
    }
  }
}
