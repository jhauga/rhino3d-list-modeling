using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using ListModeling.Core.Syntax;
using Xunit;

namespace ListModeling.Syntax.Tests
{
  /// <summary>
  /// Materials in a list: the materials tree of the document block, "set-material" as a
  /// part's value and as a step, "LayerMaterial", what the parser says about them, and the
  /// look at the disk for material files. Nothing here needs Rhino.
  /// </summary>
  [Trait("suite", "unit")]
  public class MaterialTests
  {
    const string Dimensions = "- height: 1\n- width: 2\n- depth: 3\n";
    const string Element = "# Element: Boolean\n\n";
    const string Plate = Element + "## Plate\n\n" + Dimensions;

    /// <summary>A block whose materials tree starts on line 4, and a part that sets none of them.</summary>
    static ListDocument Tree(string materials) => ListParser.Parse("# Document\n\n- materials:\n" + materials + "\n" + Plate);

    /// <summary>The document block that declares the materials the lists below set, then the list.</summary>
    static ListDocument Declared(string list)
      => ListParser.Parse("# Document\n\n- materials:\n  - Red ABS: red\n  - Black Rubber: #1b1b1b\n  - Brushed Steel\n  - Oak\n\n" + list);

    static DocumentMaterial One(ListDocument doc) => Assert.Single(doc.Settings.Materials);

    /// <summary>What the parser said, without the note that a material is never set, which most trees here earn.</summary>
    static List<Diagnostic> Said(ListDocument doc)
      => doc.Diagnostics.Where(d => !d.Message.Contains("is declared and never set")).ToList();

    static Part Named(ListDocument doc, string name) => doc.AllParts.Single(p => p.Name == name);

    // ---- The lines of the tree -----------------------------------------------------------

    [Theory]
    [InlineData("  - Brushed Steel\n")]
    [InlineData("  - Brushed Steel:\n")]
    [InlineData("  - \"Brushed Steel\"\n")]
    [InlineData("  -   Brushed Steel  \n")]
    public void ABareNameDeclaresAMaterial(string line)
    {
      var doc = Tree(line);
      var material = One(doc);
      Assert.Empty(Said(doc));
      Assert.Equal("Brushed Steel", material.Name);
      Assert.Equal(4, material.Line);
      Assert.False(material.HasValues);
      Assert.Null(material.File);
    }

    [Theory]
    [InlineData("  - Red ABS: #c0392b\n", "#c0392b")]
    [InlineData("  - Red ABS: red\n", "red")]
    [InlineData("  - Red ABS: 192, 57, 43\n", "192, 57, 43")]
    [InlineData("  - Red ABS: Dark Red\n", "Dark Red")]
    public void ANameAndAColorIsAMaterialOfThatColor(string line, string color)
    {
      var doc = Tree(line);
      var material = One(doc);
      Assert.Empty(Said(doc));
      Assert.Equal("Red ABS", material.Name);
      Assert.Equal(color, material.Colors["color"]);
      Assert.Empty(material.Numbers);
      Assert.Null(material.File);
    }

    [Theory]
    [InlineData("  - Oak: finishes/oak.rmtl\n", "Oak", "finishes/oak.rmtl")]
    [InlineData("  - Oak: Finishes\\OAK.RMTL\n", "Oak", "Finishes\\OAK.RMTL")]
    [InlineData("  - Oak: \"my finishes/oak.rmtl\"\n", "Oak", "my finishes/oak.rmtl")]
    [InlineData("  - Oak: C:\\finishes\\oak.rmtl\n", "Oak", "C:\\finishes\\oak.rmtl")]
    [InlineData("  - Oak (oiled): finishes/oak.rmtl\n", "Oak (oiled)", "finishes/oak.rmtl")]
    [InlineData("  - \"Oak, oiled\": C:\\finishes\\oak.rmtl\n", "Oak, oiled", "C:\\finishes\\oak.rmtl")]
    public void ANameAndAPathIsAMaterialFile(string line, string name, string file)
    {
      var doc = Tree(line);
      var material = One(doc);
      Assert.Empty(Said(doc));
      Assert.Equal(name, material.Name);
      Assert.Equal(file, material.File);
      Assert.Equal(4, material.FileLine);
      Assert.False(material.HasValues);
    }

    [Theory]
    [InlineData("  - \"Steel, brushed\": #b0b5b9\n", "Steel, brushed")]
    [InlineData("  - Steel (brushed): #b0b5b9\n", "Steel (brushed)")]
    [InlineData("  - \"Steel: brushed\": #b0b5b9\n", "Steel: brushed")]
    [InlineData("  - 'Steel': #b0b5b9\n", "Steel")]
    public void ANameMayHaveQuotesParenthesesACommaAndAColon(string line, string name)
    {
      var doc = Tree(line);
      var material = One(doc);
      Assert.Empty(Said(doc));
      Assert.Equal(name, material.Name);
      Assert.Equal("#b0b5b9", material.Colors["color"]);
    }

    [Fact]
    public void AValueThatIsNeitherAColorNorAFileWarnsAndTheMaterialIsStillDeclared()
    {
      var doc = Tree("  - Steel: shiny\n");
      var warning = Assert.Single(Said(doc));
      Assert.Equal(DiagnosticLevel.Warning, warning.Level);
      Assert.Equal(4, warning.Line);
      Assert.Equal("'shiny' for material 'Steel' is not a color and not a .rmtl file; it is not used.", warning.Message);
      Assert.False(One(doc).HasValues);
    }

    [Theory]
    [InlineData("  - \"\": red\n")]
    [InlineData("  - : red\n")]
    [InlineData("  - \"\"\n    - roughness: 0.5\n")]
    public void ALineWithoutANameWarnsAndIsIgnored(string lines)
    {
      var doc = Tree(lines);
      var warning = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Warning, warning.Level);
      Assert.Equal(4, warning.Line);
      Assert.Contains("has no name; it and the lines under it are ignored.", warning.Message);
      Assert.Empty(doc.Settings.Materials);
    }

    [Fact]
    public void AValueOnTheMaterialsLineWarnsAndIsIgnored()
    {
      var doc = ListParser.Parse("# Document\n\n- materials: steel\n  - Oak: tan\n\n" + Plate);
      var warning = Assert.Single(Said(doc));
      Assert.Equal(DiagnosticLevel.Warning, warning.Level);
      Assert.Equal("'materials' takes one nested line per material; 'steel' is ignored.", warning.Message);
      Assert.Equal("Oak", One(doc).Name);
    }

    [Fact]
    public void AMaterialsLineWithNothingUnderItIsNoted()
    {
      var doc = ListParser.Parse("# Document\n\n- materials:\n\n" + Plate);
      var info = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Info, info.Level);
      Assert.Equal("'materials' has no materials nested under it.", info.Message);
      Assert.Empty(doc.Settings.Materials);
    }

    [Fact]
    public void TheKeyAlsoReadsWithoutItsLastLetterAndInAnyCase()
    {
      Assert.Equal("Oak", One(ListParser.Parse("# Document\n\n- material:\n  - Oak: tan\n\n" + Plate)).Name);
      Assert.Equal("Oak", One(ListParser.Parse("# Document\n\n- Materials:\n  - Oak: tan\n\n" + Plate)).Name);
    }

    [Fact]
    public void AMaterialsLineUnderAHeaderIsAnUnknownPropertyAsBefore()
    {
      var doc = ListParser.Parse(Plate + "- materials: steel\n");
      var info = Assert.Single(doc.Diagnostics);
      Assert.Equal("Unknown property 'materials' kept but not used.", info.Message);
      Assert.Empty(doc.Settings.Materials);
      Assert.Null(doc.AllParts.Single().Material);
    }

    // ---- The values of a material ----------------------------------------------------------

    [Theory]
    [InlineData("metallic: 1", "metallic", 1)]
    [InlineData("metallic: 0", "metallic", 0)]
    [InlineData("roughness: 0.35", "roughness", 0.35)]
    [InlineData("Roughness: .35", "roughness", 0.35)]
    [InlineData("opacity: 0.15", "opacity", 0.15)]
    [InlineData("ior: 1.5", "ior", 1.5)]
    [InlineData("IOR: 2.4", "ior", 2.4)]
    [InlineData("clearcoat: 0.5", "clearcoat", 0.5)]
    [InlineData("Clear-Coat: 1/2", "clearcoat", 0.5)]
    public void ANumberInsideItsRangeIsRead(string line, string key, double expected)
    {
      var doc = Tree("  - Steel\n    - " + line + "\n");
      Assert.Empty(Said(doc));
      Assert.Equal(expected, One(doc).Numbers[key], 12);
    }

    [Theory]
    [InlineData("color: #b0b5b9", "color", "#b0b5b9")]
    [InlineData("Color: 10, 20, 30", "color", "10, 20, 30")]
    [InlineData("emission: white", "emission", "white")]
    public void AColorIsKeptAsWritten(string line, string key, string expected)
    {
      var doc = Tree("  - Steel\n    - " + line + "\n");
      Assert.Empty(Said(doc));
      Assert.Equal(expected, One(doc).Colors[key]);
    }

    [Theory]
    [InlineData("metallic: shiny", "metallic")]
    [InlineData("roughness: 0.3mm", "roughness")]
    [InlineData("opacity: 35%", "opacity")]
    [InlineData("ior: glass", "ior")]
    [InlineData("clearcoat: 1 mm + 1 in", "clearcoat")]
    public void ANumberThatCannotBeReadWarnsAndIsNotUsed(string line, string key)
    {
      var doc = Tree("  - Steel\n    - " + line + "\n");
      var warning = Assert.Single(Said(doc));
      Assert.Equal(DiagnosticLevel.Warning, warning.Level);
      Assert.Equal(5, warning.Line);
      Assert.StartsWith("Cannot read " + key + " '", warning.Message);
      Assert.EndsWith("of material 'Steel' as a plain number; it is not used.", warning.Message);
      Assert.Empty(One(doc).Numbers);
    }

    [Theory]
    [InlineData("metallic: 2", "metallic", 1, "metallic of material 'Steel' runs from 0 to 1; '2' is read as 1.")]
    [InlineData("roughness: -0.5", "roughness", 0, "roughness of material 'Steel' runs from 0 to 1; '-0.5' is read as 0.")]
    [InlineData("opacity: 1.01", "opacity", 1, "opacity of material 'Steel' runs from 0 to 1; '1.01' is read as 1.")]
    [InlineData("clearcoat: 7", "clearcoat", 1, "clearcoat of material 'Steel' runs from 0 to 1; '7' is read as 1.")]
    [InlineData("ior: 0.5", "ior", 1, "ior of material 'Steel' is 1 or more; '0.5' is read as 1.")]
    public void ANumberOutsideItsRangeWarnsAndMovesToTheNearestEnd(string line, string key, double expected, string message)
    {
      var doc = Tree("  - Steel\n    - " + line + "\n");
      var warning = Assert.Single(Said(doc));
      Assert.Equal(DiagnosticLevel.Warning, warning.Level);
      Assert.Equal(message, warning.Message);
      Assert.Equal(expected, One(doc).Numbers[key], 12);
    }

    [Theory]
    [InlineData("color: steelish", "color")]
    [InlineData("emission: glow", "emission")]
    public void AColorThatCannotBeReadWarnsAndIsNotUsed(string line, string key)
    {
      var doc = Tree("  - Steel\n    - " + line + "\n");
      var warning = Assert.Single(Said(doc));
      Assert.Equal(DiagnosticLevel.Warning, warning.Level);
      Assert.Contains("for " + key + " of material 'Steel' not recognized; it is not used.", warning.Message);
      Assert.Empty(One(doc).Colors);
    }

    [Fact]
    public void EveryKeyOfTheTableIsReadTogether()
    {
      var doc = Tree(
        "  - Everything\n    - color: #b0b5b9\n    - metallic: 1\n    - roughness: 0.35\n    - opacity: 0.15\n" +
        "    - ior: 1.5\n    - clearcoat: 0.5\n    - emission: orange\n");
      var material = One(doc);
      Assert.Empty(Said(doc));
      Assert.Equal(new[] { "color", "emission" }, material.Colors.Keys.OrderBy(k => k).ToArray());
      Assert.Equal(new[] { "clearcoat", "ior", "metallic", "opacity", "roughness" }, material.Numbers.Keys.OrderBy(k => k).ToArray());
      // Every key a material holds is a key of the one table.
      Assert.All(material.Colors.Keys.Concat(material.Numbers.Keys), k => Assert.Contains(MaterialValue.Table, v => v.Key == k));
      Assert.Equal(7, MaterialValue.Table.Count);
    }

    [Fact]
    public void AnUnknownKeyWarnsAndIsKeptForTheWriter()
    {
      var doc = Tree("  - Steel\n    - sheen: 0.5\n    - roughness: 0.4\n");
      var warning = Assert.Single(Said(doc));
      Assert.Equal(DiagnosticLevel.Warning, warning.Level);
      Assert.Equal(5, warning.Line);
      Assert.StartsWith("Unknown value 'sheen' for material 'Steel' kept but not used.", warning.Message);
      Assert.Contains("color, metallic, roughness, opacity, ior, clearcoat, emission or file", warning.Message);
      var material = One(doc);
      Assert.Equal(new KeyValuePair<string, string>("sheen", "0.5"), Assert.Single(material.Extra));
      Assert.Equal(0.4, material.Numbers["roughness"], 12);
      Assert.Contains("    - sheen: 0.5", ListWriter.Write(doc).Replace("\r\n", "\n"));
    }

    [Fact]
    public void AnEmptyValueDropsWhatWasSaidBefore()
    {
      var doc = Tree("  - Steel\n    - roughness: 0.4\n    - color: red\n    - roughness:\n    - color:\n");
      Assert.Empty(Said(doc));
      Assert.False(One(doc).HasValues);
    }

    [Fact]
    public void ALineWithoutAKeyUnderAMaterialIsIgnoredWithANote()
    {
      var doc = Tree("  - Steel\n    - shiny and cold\n");
      var info = Assert.Single(Said(doc));
      Assert.Equal(DiagnosticLevel.Info, info.Level);
      Assert.Equal("Ignored: shiny and cold", info.Message);
    }

    // ---- Files ---------------------------------------------------------------------------

    [Fact]
    public void AFileLineUnderAMaterialNamesItsFile()
    {
      var doc = Tree("  - Oak\n    - file: \"my finishes/oak.rmtl\"\n");
      var material = One(doc);
      Assert.Empty(Said(doc));
      Assert.Equal("my finishes/oak.rmtl", material.File);
      Assert.Equal(5, material.FileLine);
    }

    [Theory]
    [InlineData("  - Oak\n    - file: finishes/oak.rmtl\n    - roughness: 0.5\n", 5)]
    [InlineData("  - Oak\n    - color: tan\n    - file: finishes/oak.rmtl\n", 6)]
    [InlineData("  - Oak: tan\n    - file: finishes/oak.rmtl\n", 5)]
    [InlineData("  - Oak: finishes/oak.rmtl\n    - color: tan\n    - metallic: 0\n", 4)]
    public void AFileBesideValuesKeepsTheFileAndWarnsOnce(string lines, int fileLine)
    {
      var doc = Tree(lines);
      var warning = Assert.Single(Said(doc));
      Assert.Equal(DiagnosticLevel.Warning, warning.Level);
      Assert.Equal(fileLine, warning.Line);
      Assert.Equal("Material 'Oak' is loaded from \"finishes/oak.rmtl\"; the values written for it are ignored.", warning.Message);
      var material = One(doc);
      Assert.Equal("finishes/oak.rmtl", material.File);
      Assert.False(material.HasValues);
    }

    [Theory]
    [InlineData("finishes/oak.png")]
    [InlineData("finishes/oak")]
    [InlineData("oak.rmtl.txt")]
    public void AFileWithAnotherEndingIsAnError(string path)
    {
      var doc = Tree("  - Oak\n    - file: " + path + "\n");
      var error = Assert.Single(Said(doc));
      Assert.Equal(DiagnosticLevel.Error, error.Level);
      Assert.Equal(5, error.Line);
      Assert.Equal("Material 'Oak': \"" + path + "\" is not a material file. A material file ends in .rmtl.", error.Message);
      Assert.Null(One(doc).File);
      Assert.True(doc.HasErrors);
    }

    // ---- One name, one material -------------------------------------------------------------

    [Fact]
    public void AMaterialNamedTwiceIsOneMaterialAndLaterValuesWin()
    {
      var doc = Tree("  - Red ABS: red\n    - roughness: 0.3\n  - red abs\n    - color: blue\n    - metallic: 0\n");
      var info = Assert.Single(Said(doc));
      Assert.Equal(DiagnosticLevel.Info, info.Level);
      Assert.Equal(6, info.Line);
      Assert.Equal("Material 'Red ABS' is declared on line 4 already; this is the same material, and the later values win.", info.Message);
      var material = One(doc);
      Assert.Equal("Red ABS", material.Name);
      Assert.Equal(4, material.Line);
      Assert.Equal("blue", material.Colors["color"]);
      Assert.Equal(0.3, material.Numbers["roughness"], 12);
      Assert.Equal(0, material.Numbers["metallic"], 12);
    }

    [Fact]
    public void ASecondBlockAddsToTheMaterialsOfTheFirst()
    {
      var doc = ListParser.Parse(
        "# Document\n\n- materials:\n  - Oak: tan\n\n" + Plate + "\n# Document\n\n- materials:\n  - Steel: gray\n");
      Assert.Equal(new[] { "Oak", "Steel" }, doc.Settings.Materials.Select(m => m.Name).ToArray());
      Assert.Same(doc.Settings.Materials[1], doc.Settings.FindMaterial("  STEEL "));
      Assert.Null(doc.Settings.FindMaterial("Brass"));
    }

    // ---- set-material: a part's material ---------------------------------------------------

    [Theory]
    [InlineData("- set-material: Red ABS\n")]
    [InlineData("- setMaterial: Red ABS\n")]
    [InlineData("- set material: Red ABS\n")]
    [InlineData("- Set_Material: \"Red ABS\"\n")]
    [InlineData("- set-material: 'Red ABS'\n")]
    [InlineData("- actions: extrude\n- set-material: Red ABS\n")]
    [InlineData("- set-material: Red ABS\n- actions: subtract\n")]
    public void OnAPartItIsTheMaterialOfWhatThePartBuilds(string lines)
    {
      var doc = ListParser.Parse("# Document\n\n- materials:\n  - Red ABS: red\n\n" + Plate + lines);
      Assert.Empty(doc.Diagnostics);
      var part = doc.AllParts.Single();
      Assert.False(part.IsSequence);
      Assert.Empty(part.Steps);
      Assert.Equal("Red ABS", part.Material);
      Assert.True(part.MaterialLine > 0);
      Assert.False(part.HasError);
    }

    [Fact]
    public void AContainerGivesItToEveryPartUnderItAndTheNearestHeaderWins()
    {
      var doc = Declared(
        Element + "## Body\n\n- set-material: Red ABS\n\n### Plate\n\n" + Dimensions +
        "\n### Feet\n\n- set-material: Black Rubber\n\n#### Left\n\n" + Dimensions + "\n#### Right\n\n" + Dimensions +
        "- set-material: Oak\n");
      Assert.DoesNotContain(doc.Diagnostics, d => d.Level != DiagnosticLevel.Info);
      Assert.DoesNotContain(doc.Diagnostics, d => d.Message.StartsWith("Steps written"));
      Assert.Equal("Red ABS", Named(doc, "Plate").Material);
      Assert.Equal("Black Rubber", Named(doc, "Left").Material);
      Assert.Equal("Oak", Named(doc, "Right").Material);
      Assert.All(doc.AllParts, p => Assert.False(p.IsSequence));
    }

    [Fact]
    public void TheElementDefaultsGiveItToEveryPart()
    {
      var doc = Declared(Element + "- set-material: Red ABS\n\n## Plate\n\n" + Dimensions + "\n## Knob\n\n" + Dimensions);
      Assert.DoesNotContain(doc.Diagnostics, d => d.Message.StartsWith("Steps written"));
      Assert.All(doc.AllParts, p => Assert.Equal("Red ABS", p.Material));
    }

    [Theory]
    [InlineData("- set-material:\n")]
    [InlineData("- set-material: none\n")]
    [InlineData("- set-material: null\n")]
    [InlineData("- set-material: \"\"\n")]
    public void AnEmptyValueClearsWhatAHeaderAboveGave(string line)
    {
      var doc = Declared(Element + "## Body\n\n- set-material: Red ABS\n\n### Plate\n\n" + Dimensions + "\n### Knob\n\n" + Dimensions + line);
      Assert.Equal("Red ABS", Named(doc, "Plate").Material);
      Assert.Null(Named(doc, "Knob").Material);
      Assert.Equal(0, Named(doc, "Knob").MaterialLine);
    }

    [Fact]
    public void ARebuiltPartKeepsItsMaterial()
    {
      var doc = Declared(Plate + "- set-material: Red ABS\n\n" + Element + "## Plate\n");
      Assert.Equal(2, doc.AllParts.Count());
      Assert.All(doc.AllParts, p => Assert.Equal("Red ABS", p.Material));
      // Two builds of one written part are one place the material is set.
      Assert.Single(MaterialCheck.Uses(doc));
    }

    [Fact]
    public void LinesUnderAGroupReferenceGiveItWithoutAStepWarning()
    {
      var doc = Declared(
        Element + "## Feet\n\n" + Dimensions + "\n### group:feet\n\n- position: 1, 0\n\n" +
        Element + "## group:feet[*]\n\n- set-material: Black Rubber\n- LayerName: Shop::Feet\n- LayerMaterial: Black Rubber\n");
      Assert.DoesNotContain(doc.Diagnostics, d => d.Level != DiagnosticLevel.Info);
      var again = Assert.Single(doc.Elements[1].Parts);
      Assert.False(again.IsSequence);
      Assert.Equal("Black Rubber", again.Material);
      Assert.Equal("Black Rubber", again.LayerMaterial);
      Assert.Null(doc.Elements[0].Parts.Single().Material);
    }

    [Fact]
    public void AnImportTakesItAsAValue()
    {
      var doc = Declared(Element + "## Shelf\n\n- Import: parts/shelf.3dm\n- set-material: Oak\n");
      var part = doc.AllParts.Single();
      Assert.True(part.IsImport);
      Assert.False(part.IsSequence);
      Assert.Equal("Oak", part.Material);
      Assert.False(doc.HasErrors);
    }

    // ---- set-material: a step ----------------------------------------------------------------

    [Theory]
    [InlineData("- select: Shop::Feet\n- set-material: Black Rubber\n", new[] { StepKind.Select, StepKind.SetMaterial })]
    [InlineData("- set-material: Black Rubber\n- select: Shop::Feet\n", new[] { StepKind.SetMaterial, StepKind.Select })]
    [InlineData("- actions: select\n- set-material: Black Rubber\n", new[] { StepKind.Select, StepKind.SetMaterial })]
    [InlineData("- deselect: Knob\n- set-material: Black Rubber\n", new[] { StepKind.Deselect, StepKind.SetMaterial })]
    [InlineData("- actions: copy\n- set-material: Black Rubber\n", new[] { StepKind.Copy, StepKind.SetMaterial })]
    [InlineData("- select: Plate\n- actions: copy\n- actions: paste\n- set material: \"Black Rubber\"\n",
      new[] { StepKind.Select, StepKind.Copy, StepKind.Paste, StepKind.SetMaterial })]
    [InlineData("- actions: setMaterial\n- value: Black Rubber\n", new[] { StepKind.SetMaterial })]
    [InlineData("- select: Plate\n- actions: set material\n- value: 'Black Rubber'\n", new[] { StepKind.Select, StepKind.SetMaterial })]
    public void BesideStepsOrASelectItIsAStep(string lines, StepKind[] kinds)
    {
      var doc = Declared(Element + "## Finish\n\n" + lines);
      Assert.DoesNotContain(doc.Diagnostics, d => d.Level != DiagnosticLevel.Info);
      var part = doc.AllParts.Single();
      Assert.True(part.IsSequence);
      Assert.Equal(kinds, part.Steps.Select(s => s.Kind).ToArray());
      var step = part.Steps.Single(s => s.Kind == StepKind.SetMaterial);
      Assert.Equal("Black Rubber", step.Material);
      Assert.Equal("setMaterial: Black Rubber", step.ToString());
      // The header is a sequence: the line is no value of the part, and nothing is cut.
      Assert.Null(part.Material);
      Assert.Empty(part.Actions);
      Assert.False(part.HasError);
    }

    [Fact]
    public void TheStepIsOnItsOwnLine()
    {
      var doc = Declared(Element + "## Finish\n\n- select: Shop::Feet\n- set-material: Black Rubber\n");
      // The block is eight lines, the element header is line 9 and the part's header line 11.
      Assert.Equal(14, doc.AllParts.Single().Steps[1].Line);
    }

    [Fact]
    public void AValueLineAfterTheShortFormWarnsThatItHasOneAlready()
    {
      var doc = Declared(Element + "## Finish\n\n- select: Shop::Feet\n- set-material: Black Rubber\n- value: Oak\n");
      var warning = Assert.Single(doc.Diagnostics, d => d.Level == DiagnosticLevel.Warning);
      Assert.Equal("'setMaterial' already has a value; 'value: Oak' is ignored.", warning.Message);
      var part = doc.AllParts.Single();
      Assert.Equal("Black Rubber", part.Steps[1].Material);
      // The value did not go to the select above the material line either.
      Assert.Equal("Shop::Feet", part.Steps[0].Target.Text);
    }

    [Fact]
    public void TheStepWordOnAContainerWarnsAndIsIgnoredAsAnyStepWord()
    {
      var doc = Declared(
        Element + "## Body\n\n- actions: setMaterial\n- value: Red ABS\n\n### Plate\n\n" + Dimensions);
      var warning = Assert.Single(doc.Diagnostics, d => d.Level == DiagnosticLevel.Warning);
      Assert.Equal("Steps written on a container are not passed down; write them under the header that runs them.", warning.Message);
      var part = doc.AllParts.Single();
      Assert.False(part.IsSequence);
      Assert.Null(part.Material);
    }

    [Fact]
    public void ASequenceTakesNoMaterialFromTheHeadersAboveIt()
    {
      var doc = Declared(
        Element + "## Body\n\n- set-material: Red ABS\n\n### Plate\n\n" + Dimensions +
        "\n### Tidy\n\n- select: Plate\n- actions: delete\n");
      var tidy = Named(doc, "Tidy");
      Assert.True(tidy.IsSequence);
      Assert.Null(tidy.Material);
      Assert.Equal(new[] { StepKind.Select, StepKind.Delete }, tidy.Steps.Select(s => s.Kind).ToArray());
      Assert.Equal("Red ABS", Named(doc, "Plate").Material);
      Assert.Equal("Plate", Assert.Single(MaterialCheck.Uses(doc)).Header);
    }

    [Fact]
    public void ASelectPartKeepsTheMaterialAHeaderAboveGivesIt()
    {
      var doc = Declared(Element + "## Body\n\n- set-material: Red ABS\n\n### Plate\n\n- select: Shop::Plate\n");
      var part = doc.AllParts.Single();
      Assert.False(part.IsSequence);
      Assert.Equal(PartGenerator.Select, part.Generator);
      Assert.Equal("Red ABS", part.Material);
    }

    [Fact]
    public void AnEmptyLineBesideASelectIsNoStep()
    {
      var doc = Declared(Element + "## Body\n\n- set-material: Red ABS\n\n### Plate\n\n- select: Shop::Plate\n- set-material:\n");
      var part = doc.AllParts.Single();
      Assert.False(part.IsSequence);
      Assert.Equal(PartGenerator.Select, part.Generator);
      Assert.Null(part.Material);
    }

    [Fact]
    public void AnImportReadAsSolidsWithTheLineIsTheImportAndStepsError()
    {
      var doc = Declared(Element + "## Shelf\n\n- Import: parts/shelf.3dm\n- actions: select\n- set-material: Oak\n");
      var error = Assert.Single(doc.Diagnostics, d => d.Level == DiagnosticLevel.Error);
      Assert.Equal("Part 'Shelf' cannot import a file and run steps. Give the steps a header of their own.", error.Message);
      Assert.True(doc.AllParts.Single().IsSequence);
    }

    // ---- LayerMaterial ----------------------------------------------------------------------

    [Theory]
    [InlineData("- LayerName: Foot\n- LayerMaterial: Brushed Steel\n")]
    [InlineData("- LayerMaterial: \"Brushed Steel\"\n- LayerName: Foot\n")]
    [InlineData("- layer material: Brushed Steel\n- LayerName: Foot\n")]
    [InlineData("- LayerName: Foot\n  - Layer_Material: Brushed Steel\n")]
    public void BesideALayerNameItNamesTheLayersMaterial(string lines)
    {
      var doc = Declared(Plate + lines);
      Assert.DoesNotContain(doc.Diagnostics, d => d.Level != DiagnosticLevel.Info);
      var part = doc.AllParts.Single();
      Assert.Equal("Foot", part.LayerName);
      Assert.Equal("Brushed Steel", part.LayerMaterial);
      Assert.True(part.LayerMaterialLine > 0);
      Assert.Null(part.Material);
      Assert.False(part.IsSequence);
    }

    [Fact]
    public void ItReachesEveryPartUnderTheHeaderThatWritesIt()
    {
      var doc = Declared(
        Element + "- LayerName: Foot\n- LayerMaterial: Brushed Steel\n\n## Plate\n\n" + Dimensions +
        "\n## Top\n\n- LayerMaterial: Oak\n\n### Knob\n\n" + Dimensions + "- LayerMaterial:\n\n### Rim\n\n" + Dimensions +
        "\n## Cap\n\n" + Dimensions + "- LayerName: Top\n- LayerMaterial: Red ABS\n");
      Assert.DoesNotContain(doc.Diagnostics, d => d.Level != DiagnosticLevel.Info);
      Assert.Equal("Brushed Steel", Named(doc, "Plate").LayerMaterial);
      Assert.Equal("Oak", Named(doc, "Rim").LayerMaterial);
      // As for every shared value, an empty line goes back to the element's default.
      Assert.Equal("Brushed Steel", Named(doc, "Knob").LayerMaterial);
      Assert.Equal("Red ABS", Named(doc, "Cap").LayerMaterial);
    }

    [Fact]
    public void WithoutALayerNameItWarnsOnceAndIsNotUsed()
    {
      var doc = Declared(Element + "- LayerMaterial: Brushed Steel\n\n## Plate\n\n" + Dimensions + "\n## Knob\n\n" + Dimensions);
      var warning = Assert.Single(doc.Diagnostics, d => d.Level == DiagnosticLevel.Warning);
      Assert.Equal(11, warning.Line);
      Assert.Equal("LayerMaterial 'Brushed Steel' has no LayerName to say which layer; it is not used.", warning.Message);
      Assert.All(doc.AllParts, p => Assert.Null(p.LayerMaterial));
      Assert.Empty(MaterialCheck.Uses(doc));
    }

    [Fact]
    public void ASequenceKeepsItsLayerMaterial()
    {
      var doc = Declared(
        Element + "## Finish\n\n- LayerName: Shop::Feet\n- LayerMaterial: Black Rubber\n- actions: select\n- actions: deselectAll\n");
      var part = doc.AllParts.Single();
      Assert.True(part.IsSequence);
      Assert.Equal("Shop::Feet", part.LayerName);
      Assert.Equal("Black Rubber", part.LayerMaterial);
      Assert.False(part.HasError);
    }

    // ---- What the parser says ------------------------------------------------------------------

    [Fact]
    public void AMaterialThatIsSetAndNotDeclaredIsNotedOnceForEachLine()
    {
      var doc = ListParser.Parse(
        Element + "- LayerName: Foot\n- LayerMaterial: Brushed Steel\n- set-material: Red ABS\n\n## Plate\n\n" + Dimensions +
        "\n## Knob\n\n" + Dimensions + "\n## Finish\n\n- select: Plate\n- set-material: Black Rubber\n");
      Assert.False(doc.HasErrors);
      Assert.All(doc.Diagnostics, d => Assert.Equal(DiagnosticLevel.Info, d.Level));
      Assert.Equal(
        new[]
        {
          "4: Material 'Brushed Steel' is not declared under 'materials' in the '# Document' block; it must be in the model when the list runs.",
          "5: Material 'Red ABS' is not declared under 'materials' in the '# Document' block; it must be in the model when the list runs.",
          "22: Material 'Black Rubber' is not declared under 'materials' in the '# Document' block; it must be in the model when the list runs.",
        },
        doc.Diagnostics.Select(d => d.Line + ": " + d.Message).ToArray());
    }

    [Fact]
    public void AMaterialThatIsDeclaredAndNeverSetIsNoted()
    {
      var doc = Tree("  - Oak: tan\n");
      var info = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Info, info.Level);
      Assert.Equal(4, info.Line);
      Assert.Equal("Material 'Oak' is declared and never set. The run makes it, and a saved model does not keep a material that nothing uses.", info.Message);
    }

    [Theory]
    [InlineData("- set-material: red abs\n")]
    [InlineData("- LayerName: Foot\n- LayerMaterial:   RED ABS\n")]
    public void NamesAreMatchedWithoutRegardToCase(string lines)
    {
      var doc = ListParser.Parse("# Document\n\n- materials:\n  - Red ABS: red\n\n" + Plate + lines);
      Assert.Empty(doc.Diagnostics);
      Assert.True(Assert.Single(MaterialCheck.Uses(doc)).Declared);
    }

    // ---- MaterialCheck: the uses and the look at the disk ----------------------------------------

    // A folder that need not exist, with a space in its name, in the form of this system.
    static readonly string Base = Path.Combine(Path.GetTempPath(), "list modeling tests", "lamp");

    /// <summary>A disk that holds what a test puts on it.</summary>
    sealed class MadeUpDisk : IImportDisk
    {
      public HashSet<string> Files { get; } = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
      public HashSet<string> Folders { get; } = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
      public bool FileExists(string path) => Files.Contains(path);
      public bool FolderExists(string path) => Folders.Contains(path);
      public string ReadText(string path) => throw new InvalidOperationException("A material file is never read.");
    }

    const string Lamp =
      "# Document\n\n- materials:\n  - Brushed Steel\n    - color: #b0b5b9\n    - metallic: 1\n  - Oak: finishes/oak.rmtl\n\n" +
      "# Element: Boolean\n\n- LayerName: Foot\n- LayerMaterial: Brushed Steel\n\n## Foot\n\n- height: 1\n- width: 2\n- depth: 3\n\n" +
      "## Shelf\n\n- height: 1\n- width: 2\n- depth: 3\n- set-material: Oak\n\n" +
      "## Finish\n\n- select: Shop::Feet\n- set-material: Black Rubber\n";

    [Fact]
    public void TheUsesSayWhereEachMaterialIsSet()
    {
      var result = MaterialCheck.Check(ListParser.Parse(Lamp), null, new MadeUpDisk());
      Assert.Equal(
        new[]
        {
          "12 Foot Brushed Steel layer True",
          "12 Shelf Brushed Steel layer True",
          "25 Shelf Oak objects True",
          "12 Finish Brushed Steel layer True",
          "30 Finish Black Rubber objects False",
        },
        result.Uses.Select(u => $"{u.Line} {u.Header} {u.Name} {u.On} {u.Declared}").ToArray());
    }

    [Fact]
    public void AFileThatIsThereIsFound()
    {
      var path = Path.Combine(Base, "finishes", "oak.rmtl");
      var disk = new MadeUpDisk();
      disk.Files.Add(path);
      var result = MaterialCheck.Check(ListParser.Parse(Lamp), Base, disk);

      Assert.Empty(result.Diagnostics);
      Assert.Equal(2, result.Entries.Count);
      var steel = result.Entries[0];
      Assert.Equal("Brushed Steel", steel.Name);
      Assert.Equal(4, steel.Line);
      Assert.Null(steel.File);
      Assert.Null(steel.Resolved);
      Assert.Null(steel.Found);
      var oak = result.Entries[1];
      Assert.Equal("Oak", oak.Name);
      Assert.Equal(7, oak.Line);
      Assert.Equal("finishes/oak.rmtl", oak.File);
      Assert.Equal(path, oak.Resolved);
      Assert.True(oak.Found);
    }

    [Fact]
    public void AFileThatIsMissingIsAnErrorOnItsLine()
    {
      var path = Path.Combine(Base, "finishes", "oak.rmtl");
      var result = MaterialCheck.Check(ListParser.Parse(Lamp), Base, new MadeUpDisk());
      var error = Assert.Single(result.Diagnostics);
      Assert.Equal(DiagnosticLevel.Error, error.Level);
      Assert.Equal(7, error.Line);
      Assert.Equal("Material 'Oak': \"" + path + "\" was not found.", error.Message);
      Assert.False(result.Entries[1].Found);
      Assert.Equal(path, result.Entries[1].Resolved);
    }

    [Fact]
    public void AFolderInItsPlaceIsSaidToBeOne()
    {
      var path = Path.Combine(Base, "finishes", "oak.rmtl");
      var disk = new MadeUpDisk();
      disk.Folders.Add(path);
      var error = Assert.Single(MaterialCheck.Check(ListParser.Parse(Lamp), Base, disk).Diagnostics);
      Assert.Equal("Material 'Oak': \"" + path + "\" is a folder, not a file.", error.Message);
    }

    [Fact]
    public void WithoutAFolderARelativeFileIsNotLookedFor()
    {
      var result = MaterialCheck.Check(ListParser.Parse(Lamp), null, new MadeUpDisk());
      var info = Assert.Single(result.Diagnostics);
      Assert.Equal(DiagnosticLevel.Info, info.Level);
      Assert.Equal(0, info.Line);
      Assert.Equal("Relative material file paths were not checked: this list has no folder to start from.", info.Message);
      Assert.Null(result.Entries[1].Found);
      Assert.Null(result.Entries[1].Resolved);
    }

    [Fact]
    public void AFullPathIsLookedForWithoutAFolder()
    {
      var path = Path.Combine(Base, "oak.rmtl");
      var list = "# Document\n\n- materials:\n  - Oak\n    - file: " + path + "\n\n" + Plate + "- set-material: Oak\n";
      var disk = new MadeUpDisk();
      disk.Files.Add(path);
      var result = MaterialCheck.Check(ListParser.Parse(list), null, disk);
      Assert.Empty(result.Diagnostics);
      Assert.True(result.Entries.Single().Found);
      Assert.Equal(5, result.Entries.Single().FileLine);
    }

    [Fact]
    public void AListWithoutMaterialsHasNothingToCheck()
    {
      var result = MaterialCheck.Check(ListParser.Parse(Plate), null, new MadeUpDisk());
      Assert.Empty(result.Entries);
      Assert.Empty(result.Uses);
      Assert.Empty(result.Diagnostics);
      Assert.Empty(MaterialCheck.Check(null, null, null).Entries);
    }
  }
}
