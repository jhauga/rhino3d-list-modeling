using System.Linq;
using ListModeling.Core.Syntax;
using Xunit;

namespace ListModeling.Syntax.Tests
{
  /// <summary>The "# Document" block: units, tolerance and the layer tree, and how it is written back.</summary>
  [Trait("suite", "unit")]
  public class DocumentBlockTests
  {
    const string Part = "# Element: Boolean\n\n## Plate\n\n- height: 1\n- width: 2\n- depth: 3\n";

    static ListDocument Parse(string block) => ListParser.Parse(block + "\n" + Part);

    static string[] Paths(ListDocument doc) => doc.Settings.LayerPaths().Select(p => p.Key).ToArray();

    static DocumentLayer Layer(ListDocument doc, string path) => doc.Settings.LayerPaths().Single(p => p.Key == path).Value;

    // ---- The block itself -----------------------------------------------------------------

    [Fact]
    public void TheBlockIsReadAndIsNotAnElement()
    {
      var doc = Parse("# Document\n\n- units: mm\n- tolerance: 0.01\n- layers:\n  - Shop: #808080\n    - Plate: #0000bf\n");

      Assert.Empty(doc.Diagnostics);
      Assert.Equal(1, doc.Settings.Line);
      Assert.True(doc.Settings.HasBlock);
      Assert.Equal(LengthUnit.Millimeters, doc.Settings.Units);
      Assert.Equal(0.01, doc.Settings.Tolerance.Value.Value, 12);
      Assert.Equal(LengthUnit.Model, doc.Settings.Tolerance.Value.Unit);
      Assert.Equal(new[] { "Shop", "Shop::Plate" }, Paths(doc));
      var element = Assert.Single(doc.Elements);
      Assert.Equal("Boolean", element.Type);
      Assert.Equal("Plate", Assert.Single(element.Parts).Name);
    }

    [Fact]
    public void AListWithoutABlockHasEmptySettings()
    {
      var doc = ListParser.Parse(Part);
      Assert.False(doc.Settings.HasBlock);
      Assert.Equal(LengthUnit.Model, doc.Settings.Units);
      Assert.Null(doc.Settings.Tolerance);
      Assert.Empty(doc.Settings.Layers);
    }

    [Theory]
    [InlineData("# document")]
    [InlineData("# DOCUMENT")]
    [InlineData("#   Document   ")]
    public void TheHeaderIsReadInAnyLetterCase(string header)
    {
      var doc = Parse(header + "\n\n- units: cm\n");
      Assert.True(doc.Settings.HasBlock);
      Assert.Equal(LengthUnit.Centimeters, doc.Settings.Units);
      Assert.Single(doc.Elements);
    }

    [Fact]
    public void TextAfterTheWordMakesAnElementAsBefore()
    {
      var doc = ListParser.Parse("# Document: Sheet\n\n## Plate\n\n- height: 1\n- width: 2\n- depth: 3\n");
      Assert.False(doc.Settings.HasBlock);
      Assert.Equal("Document: Sheet", Assert.Single(doc.Elements).Type);
      Assert.Contains(doc.Diagnostics, d => d.Level == DiagnosticLevel.Warning && d.Message.Contains("Unknown element type"));
    }

    [Fact]
    public void TheBlockEndsTheElementBeforeIt()
    {
      var doc = ListParser.Parse(Part + "\n# Document\n\n- units: mm\n\n" + Part.Replace("Plate", "Second"));
      Assert.Equal(2, doc.Elements.Count);
      Assert.Equal("Plate", doc.Elements[0].Parts.Single().Name);
      Assert.Equal("Second", doc.Elements[1].Parts.Single().Name);
      Assert.Equal(LengthUnit.Millimeters, doc.Settings.Units);
    }

    [Fact]
    public void ASecondBlockContinuesTheFirstAndItsLinesWin()
    {
      var doc = ListParser.Parse(
        "# Document\n\n- units: mm\n- tolerance: .01\n- layers:\n  - Shop: red\n\n" +
        Part +
        "\n# Document\n\n- units: cm\n- layers:\n  - Shop: blue\n  - Yard\n");

      var info = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Info, info.Level);
      Assert.Contains("continues the one on line 1", info.Message);
      Assert.Equal(LengthUnit.Centimeters, doc.Settings.Units);
      Assert.Equal(0.01, doc.Settings.Tolerance.Value.Value, 12);
      Assert.Equal(new[] { "Shop", "Yard" }, Paths(doc));
      Assert.Equal("blue", Layer(doc, "Shop").Color);
    }

    [Fact]
    public void AnEmptyValueDropsWhatWasSaidBefore()
    {
      var doc = Parse("# Document\n\n- units: mm\n- tolerance: .01\n- units:\n- tolerance:\n");
      Assert.Empty(doc.Diagnostics);
      Assert.Equal(LengthUnit.Model, doc.Settings.Units);
      Assert.Null(doc.Settings.Tolerance);
    }

    [Fact]
    public void ABulletBeforeAnyHeaderStillWarns()
    {
      var doc = ListParser.Parse("- units: mm\n\n# Document\n\n- units: cm\n\n" + Part);
      Assert.Contains(doc.Diagnostics, d => d.Level == DiagnosticLevel.Warning && d.Line == 1);
      Assert.Equal(LengthUnit.Centimeters, doc.Settings.Units);
    }

    // ---- Units --------------------------------------------------------------------------

    [Theory]
    [InlineData("in", LengthUnit.Inches)]
    [InlineData("inch", LengthUnit.Inches)]
    [InlineData("inches", LengthUnit.Inches)]
    [InlineData("mm", LengthUnit.Millimeters)]
    [InlineData("millimeters", LengthUnit.Millimeters)]
    [InlineData("cm", LengthUnit.Centimeters)]
    [InlineData("m", LengthUnit.Meters)]
    [InlineData("ft", LengthUnit.Feet)]
    [InlineData("feet", LengthUnit.Feet)]
    public void UnitsTakeTheSuffixesAndTheirWords(string text, LengthUnit expected)
    {
      var doc = Parse("# Document\n\n- units: " + text + "\n");
      Assert.Empty(doc.Diagnostics);
      Assert.Equal(expected, doc.Settings.Units);
    }

    [Fact]
    public void AnUnknownUnitWarnsAndKeepsTheDocumentsUnits()
    {
      var doc = Parse("# Document\n\n- units: furlongs\n");
      var warning = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Warning, warning.Level);
      Assert.Contains("Unknown unit 'furlongs'", warning.Message);
      Assert.Equal(LengthUnit.Model, doc.Settings.Units);
    }

    [Fact]
    public void PlainNumbersInPartsKeepNoUnitOfTheirOwn()
    {
      // The list's unit is applied when the part is built, so the part reads as written.
      var part = Parse("# Document\n\n- units: mm\n").AllParts.Single();
      Assert.Equal(LengthUnit.Model, part.Height.Value.Unit);
      Assert.Equal(1.0, part.Height.Value.Value, 12);
    }

    // ---- Tolerance -------------------------------------------------------------------------

    [Fact]
    public void ToleranceTakesAUnitAndArithmetic()
    {
      var doc = Parse("# Document\n\n- tolerance: 0.01mm\n");
      Assert.Equal(LengthUnit.Millimeters, doc.Settings.Tolerance.Value.Unit);
      Assert.Equal(0.01, doc.Settings.Tolerance.Value.Value, 12);

      doc = Parse("# Document\n\n- tolerance: .001/10\n");
      Assert.Empty(doc.Diagnostics);
      Assert.Equal(0.0001, doc.Settings.Tolerance.Value.Value, 12);
    }

    [Theory]
    [InlineData("0")]
    [InlineData("-0.01")]
    public void AToleranceOfZeroOrLessWarnsAndIsDropped(string value)
    {
      var doc = Parse("# Document\n\n- tolerance: " + value + "\n");
      var warning = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Warning, warning.Level);
      Assert.Contains("greater than zero", warning.Message);
      Assert.Null(doc.Settings.Tolerance);
    }

    [Fact]
    public void AnUnreadableToleranceWarnsAndIsDropped()
    {
      var doc = Parse("# Document\n\n- tolerance: fine\n");
      var warning = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Warning, warning.Level);
      Assert.Contains("Cannot read tolerance 'fine'", warning.Message);
      Assert.Null(doc.Settings.Tolerance);
      Assert.False(doc.HasErrors);
    }

    // ---- Layers ------------------------------------------------------------------------------

    [Fact]
    public void NestingGivesTheParentAndOrderIsKept()
    {
      var doc = Parse(
        "# Document\n\n- layers:\n" +
        "  - Shop: #808080\n" +
        "    - Plate: #0000bf\n" +
        "    - Fixtures\n" +
        "      - Clamp (left): 200, 200, 200\n" +
        "      - 470: #696969\n" +
        "  - Yard\n");

      Assert.Empty(doc.Diagnostics);
      Assert.Equal(new[] { "Shop", "Shop::Plate", "Shop::Fixtures", "Shop::Fixtures::Clamp (left)", "Shop::Fixtures::470", "Yard" }, Paths(doc));
      Assert.Equal("#808080", Layer(doc, "Shop").Color);
      Assert.Null(Layer(doc, "Shop::Fixtures").Color);
      Assert.Equal("200, 200, 200", Layer(doc, "Shop::Fixtures::Clamp (left)").Color);
      Assert.Equal("#696969", Layer(doc, "Shop::Fixtures::470").Color);
      Assert.Null(Layer(doc, "Yard").Color);
      Assert.Equal(8, Layer(doc, "Shop::Fixtures::470").Line);
    }

    [Theory]
    [InlineData("Plate: #0000bf", "Plate", "#0000bf")]
    [InlineData("Plate: #fa0", "Plate", "#fa0")]
    [InlineData("Plate: 31, 42, 68", "Plate", "31, 42, 68")]
    [InlineData("Plate: rgb(31,42,68)", "Plate", "rgb(31,42,68)")]
    [InlineData("Plate: Dark Blue", "Plate", "Dark Blue")]
    [InlineData("Plate (top): rgb(31,42,68)", "Plate (top)", "rgb(31,42,68)")]
    [InlineData("Plate (top): Dark Blue", "Plate (top)", "Dark Blue")]
    [InlineData("Plate (top):", "Plate (top)", null)]
    [InlineData("Plate", "Plate", null)]
    [InlineData("\"Plate\": red", "Plate", "red")]
    [InlineData("\"Plate (top)\"", "Plate (top)", null)]
    [InlineData("\"Ratio: 3\"", "Ratio: 3", null)]
    [InlineData("\"Ratio: 3\": red", "Ratio: 3", "red")]
    public void ALayerLineSplitsIntoNameAndColor(string line, string name, string color)
    {
      var doc = Parse("# Document\n\n- layers:\n  - " + line + "\n");
      Assert.Empty(doc.Diagnostics);
      var layer = Assert.Single(doc.Settings.Layers);
      Assert.Equal(name, layer.Name);
      Assert.Equal(color, layer.Color);
    }

    [Fact]
    public void TextAfterTheLastColonThatIsNoColorStaysInTheName()
    {
      var doc = Parse("# Document\n\n- layers:\n  - Bay (2): north side\n");
      Assert.Empty(doc.Diagnostics);
      Assert.Equal("Bay (2): north side", Assert.Single(doc.Settings.Layers).Name);
    }

    [Fact]
    public void AKeyedLineWithAnUnreadableColorWarnsAndKeepsTheLayer()
    {
      var doc = Parse("# Document\n\n- layers:\n  - Shop: sparkly\n");
      var warning = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Warning, warning.Level);
      Assert.Contains("Color 'sparkly' for layer 'Shop' not recognized", warning.Message);
      var layer = Assert.Single(doc.Settings.Layers);
      Assert.Equal("Shop", layer.Name);
      Assert.Null(layer.Color);
    }

    [Fact]
    public void APathOnOneLineIsTheSameAsNesting()
    {
      var doc = Parse("# Document\n\n- layers:\n  - Shop: gray\n  - Shop::Plate: blue\n    - Bolts\n");
      Assert.Empty(doc.Diagnostics);
      Assert.Equal(new[] { "Shop", "Shop::Plate", "Shop::Plate::Bolts" }, Paths(doc));
      Assert.Equal("gray", Layer(doc, "Shop").Color);
      Assert.Equal("blue", Layer(doc, "Shop::Plate").Color);
    }

    [Fact]
    public void ALayerNamedTwiceIsOneLayerAndTheLaterColorWins()
    {
      var doc = Parse("# Document\n\n- layers:\n  - Shop: red\n    - Plate\n  - shop: blue\n    - Bolts\n  - Shop\n");
      Assert.Empty(doc.Diagnostics);
      Assert.Equal(new[] { "Shop", "Shop::Plate", "Shop::Bolts" }, Paths(doc));
      Assert.Equal("blue", Layer(doc, "Shop").Color);
    }

    [Fact]
    public void ALayerLineWithoutANameIsIgnored()
    {
      var doc = Parse("# Document\n\n- layers:\n  - \"\": red\n    - Plate\n  - Yard\n");
      var warning = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Warning, warning.Level);
      Assert.Contains("has no name", warning.Message);
      Assert.Equal(new[] { "Yard" }, Paths(doc));
    }

    [Fact]
    public void AValueOnTheLayersLineIsIgnored()
    {
      var doc = Parse("# Document\n\n- layers: Shop\n  - Yard\n");
      var warning = Assert.Single(doc.Diagnostics);
      Assert.Contains("'Shop' is ignored", warning.Message);
      Assert.Equal(new[] { "Yard" }, Paths(doc));
    }

    // ---- Unknown lines ------------------------------------------------------------------------

    [Fact]
    public void AnUnknownLineIsKeptAndReported()
    {
      var doc = Parse("# Document\n\n- angle: 1\n- units: mm\n");
      var info = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Info, info.Level);
      Assert.Contains("Unknown document line 'angle'", info.Message);
      Assert.Equal("angle", Assert.Single(doc.Settings.Extra).Key);
      Assert.Equal(LengthUnit.Millimeters, doc.Settings.Units);
    }

    [Fact]
    public void LinesNestedUnderUnitsAreIgnored()
    {
      var doc = Parse("# Document\n\n- units: mm\n  - tolerance: .1\n");
      var info = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Info, info.Level);
      Assert.StartsWith("Ignored", info.Message);
      Assert.Null(doc.Settings.Tolerance);
    }

    // ---- Writing ---------------------------------------------------------------------------------

    [Fact]
    public void TheWriterPutsTheBlockFirst()
    {
      var text = ListWriter.Write(Parse(
        "# Document\n\n- units: millimeters\n- tolerance: 0.00001\n- layers:\n" +
        "  - Shop: #808080\n    - Fixtures\n      - Clamp (left): 200, 200, 200\n  - \"Ratio: 3\": red\n- angle: 1\n"));

      Assert.StartsWith(
        "# Document\n\n" +
        "- units: mm\n" +
        "- tolerance: 0.00001\n" +
        "- layers:\n" +
        "  - Shop: #808080\n" +
        "    - Fixtures\n" +
        "      - Clamp (left): 200, 200, 200\n" +
        "  - \"Ratio: 3\": red\n" +
        "- angle: 1\n" +
        "\n# Element: Boolean\n",
        text.Replace("\r\n", "\n"));
    }

    [Fact]
    public void TheBlockSurvivesAWriteAndAReparse()
    {
      var doc = Parse(
        "# Document\n\n- units: ft\n- tolerance: 0.5mm\n- layers:\n" +
        "  - Shop: gray\n    - Plate (top): 1, 2, 3\n    - 470\n  - \"Ratio: 3\"\n");
      var again = ListParser.Parse(ListWriter.Write(doc));

      Assert.Empty(again.Diagnostics);
      Assert.Equal(LengthUnit.Feet, again.Settings.Units);
      Assert.Equal(0.5, again.Settings.Tolerance.Value.Value, 12);
      Assert.Equal(LengthUnit.Millimeters, again.Settings.Tolerance.Value.Unit);
      Assert.Equal(Paths(doc), Paths(again));
      Assert.Equal("1, 2, 3", Layer(again, "Shop::Plate (top)").Color);
      Assert.Equal(ListWriter.Write(doc), ListWriter.Write(again));
    }

    [Fact]
    public void AnEmptyBlockIsWrittenAsItsHeader()
    {
      var text = ListWriter.Write(ListParser.Parse("# Document\n\n" + Part)).Replace("\r\n", "\n");
      Assert.StartsWith("# Document\n\n# Element: Boolean\n", text);
    }

    [Fact]
    public void AListWithoutABlockIsWrittenWithoutOne()
    {
      Assert.StartsWith("# Element: Boolean", ListWriter.Write(ListParser.Parse(Part)));
    }

    [Fact]
    public void ABlockWithoutElementsStillParsesAndWrites()
    {
      var doc = ListParser.Parse("# Document\n\n- layers:\n  - Shop: red\n");
      Assert.Empty(doc.Elements);
      Assert.Empty(doc.Diagnostics);
      Assert.Equal("# Document\n\n- layers:\n  - Shop: red\n", ListWriter.Write(doc).Replace("\r\n", "\n"));
    }

    [Fact]
    public void AListWithoutMaterialsHasNone()
    {
      Assert.Empty(ListParser.Parse(Part).Settings.Materials);
      Assert.Empty(Parse("# Document\n\n- units: mm\n").Settings.Materials);
    }

    [Fact]
    public void TheWriterPutsTheMaterialsAfterTheLayers()
    {
      var doc = Parse(
        "# Document\n\n- materials:\n  - Brushed Steel\n    - roughness: 0.35\n    - color: #b0b5b9\n  - Oak: finishes/oak.rmtl\n" +
        "- layers:\n  - Shop: red\n- units: mm\n");
      Assert.StartsWith(
        "# Document\n\n- units: mm\n- layers:\n  - Shop: red\n- materials:\n  - Brushed Steel\n    - color: #b0b5b9\n" +
        "    - roughness: 0.35\n  - Oak\n    - file: finishes/oak.rmtl\n\n# Element: Boolean\n",
        ListWriter.Write(doc).Replace("\r\n", "\n"));
    }
  }
}
