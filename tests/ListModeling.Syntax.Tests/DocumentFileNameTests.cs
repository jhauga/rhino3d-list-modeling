using System.Linq;
using ListModeling.Core.Syntax;
using Xunit;

namespace ListModeling.Syntax.Tests
{
  /// <summary>The "FileName" line of the "# Document" block, and how it is written back.</summary>
  [Trait("suite", "unit")]
  public class DocumentFileNameTests
  {
    const string Part = "# Element: Boolean\n\n## Plate\n\n- height: 1\n- width: 2\n- depth: 3\n";

    static ListDocument Parse(string block) => ListParser.Parse(block + "\n" + Part);

    static ListDocument ParseLines(params string[] lines) => Parse("# Document\n\n" + string.Join("\n", lines) + "\n");

    // ---- Reading the line --------------------------------------------------------------------

    [Fact]
    public void TheBlockNamesTheModel()
    {
      var doc = ParseLines("- units: mm", "- FileName: bracket");

      Assert.Empty(doc.Diagnostics);
      Assert.Equal("bracket.3dm", doc.Settings.FileName);
      Assert.Equal(LengthUnit.Millimeters, doc.Settings.Units);
      Assert.Empty(doc.Settings.Extra);
      Assert.Equal("Plate", Assert.Single(doc.AllParts).Name);
    }

    [Fact]
    public void AListWithoutTheLineNamesNoModel()
    {
      Assert.Null(ListParser.Parse(Part).Settings.FileName);
      Assert.Null(ParseLines("- units: mm").Settings.FileName);
    }

    [Theory]
    [InlineData("FileName")]
    [InlineData("filename")]
    [InlineData("FILENAME")]
    [InlineData("file-name")]
    [InlineData("file name")]
    [InlineData("file_name")]
    [InlineData("File Name")]
    public void EverySpellingOfTheKeyIsOneKey(string key)
    {
      var doc = ParseLines("- " + key + ": bracket");

      Assert.Empty(doc.Diagnostics);
      Assert.Equal("bracket.3dm", doc.Settings.FileName);
    }

    [Theory]
    [InlineData("bracket", "bracket.3dm")]
    [InlineData("bracket.3dm", "bracket.3dm")]
    [InlineData("bracket.3DM", "bracket.3DM")]
    [InlineData("\"steel bracket\"", "steel bracket.3dm")]
    [InlineData("`bracket`", "bracket.3dm")]
    [InlineData("bracket.v2", "bracket.v2.3dm")]
    [InlineData("bracket.stl", "bracket.stl.3dm")]
    [InlineData("models/bracket", "models/bracket.3dm")]
    [InlineData("C:\\Projects\\sample\\bracket.3dm", "C:\\Projects\\sample\\bracket.3dm")]
    [InlineData("bracket   () -> the model this list builds", "bracket.3dm")]
    public void TheValueIsReadByTheRulesOfAModelName(string written, string expected)
    {
      var doc = ParseLines("- FileName: " + written);

      Assert.Empty(doc.Diagnostics);
      Assert.Equal(expected, doc.Settings.FileName);
    }

    [Fact]
    public void ALaterLineWins()
    {
      var doc = ParseLines("- FileName: bracket", "- units: mm", "- file-name: plate.3dm");

      Assert.Empty(doc.Diagnostics);
      Assert.Equal("plate.3dm", doc.Settings.FileName);
    }

    [Fact]
    public void ALaterBlockWinsToo()
    {
      var doc = ListParser.Parse("# Document\n\n- FileName: bracket\n\n" + Part + "\n# Document\n\n- FileName: plate\n");

      Assert.Equal("plate.3dm", doc.Settings.FileName);
    }

    [Theory]
    [InlineData("")]
    [InlineData("null")]
    [InlineData("none")]
    [InlineData("NULL")]
    [InlineData("``")]
    public void AnEmptyValueDropsAnEarlierName(string empty)
    {
      var doc = ParseLines("- FileName: bracket", "- FileName: " + empty);

      Assert.Empty(doc.Diagnostics);
      Assert.Null(doc.Settings.FileName);
    }

    [Fact]
    public void AnEmptyValueWithNoEarlierNameSaysNothing()
    {
      var doc = ParseLines("- FileName:");

      Assert.Empty(doc.Diagnostics);
      Assert.Null(doc.Settings.FileName);
    }

    // ---- A name that cannot be used ----------------------------------------------------------

    [Theory]
    [InlineData(".3dm", "nothing is left in front of '.3dm'")]
    [InlineData("models/", "it names a folder and no file")]
    [InlineData("bracket?", "a file name cannot hold '?'")]
    [InlineData("CON", "'CON' is a device name of Windows")]
    [InlineData("bracket: v2", "a file name cannot hold ':', which only follows a drive letter")]
    public void ANameThatCannotBeAFileNameWarnsAndIsNotUsed(string written, string reason)
    {
      var doc = ParseLines("- FileName: " + written);

      Assert.Null(doc.Settings.FileName);
      var warning = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Warning, warning.Level);
      Assert.Equal(3, warning.Line);
      Assert.Equal($"Cannot use FileName '{written}': {reason}; the line is not used.", warning.Message);
      Assert.False(doc.HasErrors);
      Assert.Single(doc.AllParts);
    }

    [Fact]
    public void ANameThatCannotBeUsedLeavesAnEarlierNameInPlace()
    {
      var doc = ParseLines("- FileName: bracket", "- FileName: CON");

      Assert.Equal("bracket.3dm", doc.Settings.FileName);
      Assert.Equal(DiagnosticLevel.Warning, Assert.Single(doc.Diagnostics).Level);
    }

    [Fact]
    public void LinesNestedUnderTheNameAreIgnored()
    {
      var doc = ParseLines("- FileName: bracket", "  - folder: models");

      Assert.Equal("bracket.3dm", doc.Settings.FileName);
      var info = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Info, info.Level);
      Assert.StartsWith("Ignored: ", info.Message);
    }

    // ---- The line outside the block ----------------------------------------------------------

    [Fact]
    public void TheLineOnAPartWarnsAndNamesNoModel()
    {
      var doc = ListParser.Parse("# Element: Boolean\n\n## Plate\n\n- FileName: bracket\n- height: 1\n- width: 2\n- depth: 3\n");

      Assert.Null(doc.Settings.FileName);
      var warning = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Warning, warning.Level);
      Assert.Equal(5, warning.Line);
      Assert.Equal("'FileName' names the model and belongs in the '# Document' block; under a header it is not used.", warning.Message);

      // The part is built as if the line were not there.
      var part = Assert.Single(doc.AllParts);
      Assert.False(part.HasError);
      Assert.Equal(1, part.Height.Value.Value, 12);
    }

    [Fact]
    public void TheLineOnAContainerOrBeforeTheFirstHeaderWarnsOnce()
    {
      var onContainer = ListParser.Parse(
        "# Element: Boolean\n\n## Plates\n\n- file-name: bracket\n\n### Left\n\n- height: 1\n- width: 2\n- depth: 3\n\n### Right\n\n- height: 1\n- width: 2\n- depth: 3\n");
      Assert.Null(onContainer.Settings.FileName);
      var first = Assert.Single(onContainer.Diagnostics);
      Assert.Equal(DiagnosticLevel.Warning, first.Level);
      Assert.Equal("'file-name' names the model and belongs in the '# Document' block; under a header it is not used.", first.Message);
      Assert.Equal(2, onContainer.AllParts.Count());

      var onElement = ListParser.Parse("# Element: Boolean\n\n- FileName: bracket\n\n## Plate\n\n- height: 1\n- width: 2\n- depth: 3\n");
      Assert.Null(onElement.Settings.FileName);
      Assert.Equal(DiagnosticLevel.Warning, Assert.Single(onElement.Diagnostics).Level);
    }

    [Fact]
    public void TheBlocksNameStaysWhenAPartRepeatsTheLine()
    {
      var doc = ListParser.Parse(
        "# Document\n\n- FileName: bracket\n\n# Element: Boolean\n\n## Plate\n\n- FileName: plate\n- height: 1\n- width: 2\n- depth: 3\n");

      Assert.Equal("bracket.3dm", doc.Settings.FileName);
      Assert.Equal(DiagnosticLevel.Warning, Assert.Single(doc.Diagnostics).Level);
    }

    // ---- Writing -----------------------------------------------------------------------------

    [Fact]
    public void TheWriterPutsTheNameAfterToleranceAndBeforeLayers()
    {
      var doc = ParseLines("- layers:", "  - Shop: #808080", "- file name: \"steel bracket\"", "- tolerance: 0.01", "- units: mm");

      var written = ListWriter.Write(doc);

      Assert.StartsWith(
        "# Document\n\n- units: mm\n- tolerance: 0.01\n- FileName: steel bracket.3dm\n- layers:\n  - Shop: #808080\n",
        written.Replace("\r\n", "\n"));
    }

    [Fact]
    public void ABlockThatOnlyNamesTheModelIsWritten()
    {
      var written = ListWriter.Write(ParseLines("- FileName: bracket")).Replace("\r\n", "\n");

      Assert.StartsWith("# Document\n\n- FileName: bracket.3dm\n", written);
    }

    [Theory]
    [InlineData("bracket")]
    [InlineData("bracket.3DM")]
    [InlineData("\"steel bracket\"")]
    [InlineData("models/bracket.v2")]
    [InlineData("C:\\Projects\\sample\\steel bracket.3dm")]
    public void WhatTheWriterWritesReadsBackTheSame(string written)
    {
      var first = ParseLines("- units: mm", "- FileName: " + written);
      var second = ListParser.Parse(ListWriter.Write(first));

      Assert.Empty(second.Diagnostics);
      Assert.NotNull(first.Settings.FileName);
      Assert.Equal(first.Settings.FileName, second.Settings.FileName);
      Assert.Equal(ListWriter.Write(first), ListWriter.Write(second));
    }

    [Fact]
    public void AListWithoutANameWritesNoNameLine()
    {
      var written = ListWriter.Write(ParseLines("- units: mm", "- FileName: bracket", "- FileName:"));

      Assert.DoesNotContain("FileName", written);
      Assert.Contains("- units: mm", written);
    }
  }
}
