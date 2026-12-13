using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using ListModeling.Core.Syntax;
using Xunit;

namespace ListModeling.Syntax.Tests
{
  /// <summary>
  /// ImportCheck: the part of a check that looks at the files a list imports. Every test
  /// gives it a made-up disk, so nothing is read from or written to the real one.
  /// </summary>
  [Trait("suite", "unit")]
  public class ImportCheckTests
  {
    // A folder that need not exist, with a space in its name, in the form of this system.
    static readonly string Base = Path.Combine(Path.GetTempPath(), "list modeling tests", "shelf");

    static string At(params string[] parts) => Path.Combine(new[] { Base }.Concat(parts).ToArray());

    /// <summary>A disk that holds what a test puts on it.</summary>
    sealed class MadeUpDisk : IImportDisk
    {
      readonly Dictionary<string, string> _files = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
      readonly HashSet<string> _folders = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
      readonly HashSet<string> _locked = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

      public List<string> Read { get; } = new List<string>();

      public MadeUpDisk File(string path, string text = "not a list")
      {
        _files[path] = text;
        return this;
      }

      public MadeUpDisk Folder(string path)
      {
        _folders.Add(path);
        return this;
      }

      public MadeUpDisk Locked(string path)
      {
        _files[path] = string.Empty;
        _locked.Add(path);
        return this;
      }

      public bool FileExists(string path) => _files.ContainsKey(path);
      public bool FolderExists(string path) => _folders.Contains(path);

      public string ReadText(string path)
      {
        Read.Add(path);
        if (_locked.Contains(path))
          throw new IOException("The file is in use.");
        return _files[path];
      }
    }

    static string Importing(params string[] paths)
    {
      var text = "# Element: Boolean\n";
      for (int i = 0; i < paths.Length; i++)
        text += "\n## Part " + (i + 1) + "\n\n- Import: " + paths[i] + "\n";
      return text;
    }

    const string Solid = "# Element: Boolean\n\n## Block\n\n- height: 1\n- width: 2\n- depth: 3\n";

    static ImportCheckResult Check(string list, MadeUpDisk disk, string baseFolder, string listPath = null)
      => ImportCheck.Check(ListParser.Parse(list), baseFolder, disk, listPath);

    // ---- Entries --------------------------------------------------------------------------

    [Fact]
    public void EntriesListEveryImportPartInTheOrderWritten()
    {
      var doc = ListParser.Parse(
        "# Element: Boolean\n\n## Shelf\n\n- Import: parts/shelf.3dm\n\n## Block\n\n- height: 1\n- width: 2\n- depth: 3\n\n" +
        "## Screws\n\n- Import: \"parts/screw.stl\"\n- positions: (-30, 8), (30, 8)\n\n" +
        "# Element: Boolean\n\n## Bracket\n\n- Import: parts/bracket.md\n\n## Case\n\n- Import: parts/case.step\n");
      var entries = ImportCheck.Entries(doc);

      Assert.Equal(new[] { "Shelf", "Screws", "Bracket", "Case" }, entries.Select(e => e.Header));
      Assert.Equal(new[] { "parts/shelf.3dm", "parts/screw.stl", "parts/bracket.md", "parts/case.step" }, entries.Select(e => e.Path));
      Assert.Equal(new ImportKind?[] { ImportKind.Model, ImportKind.Mesh, ImportKind.List, ImportKind.Step }, entries.Select(e => e.Kind));
      Assert.Equal(new[] { 5, 15, 22, 26 }, entries.Select(e => e.Line));
      Assert.Equal(new[] { 3, 13, 20, 24 }, entries.Select(e => e.PartLine));
      Assert.All(entries, e => Assert.Null(e.Resolved));
      Assert.All(entries, e => Assert.Null(e.Found));
    }

    [Fact]
    public void AListWithoutImportHasNoEntries()
    {
      Assert.Empty(ImportCheck.Entries(ListParser.Parse(Solid)));
      Assert.Empty(ImportCheck.Entries(ListParser.Parse(string.Empty)));
      Assert.Empty(ImportCheck.Entries(null));
    }

    [Fact]
    public void AnImportOnAContainerGivesOneEntryForEachPartUnderItOnTheSameLine()
    {
      var doc = ListParser.Parse(
        "# Element: Boolean\n\n## Screws\n\n- Import: parts/screw.stl\n\n### Left\n\n- position: -30, 8\n\n### Right\n\n- position: 30, 8\n");
      var entries = ImportCheck.Entries(doc);
      Assert.Equal(new[] { "Left", "Right" }, entries.Select(e => e.Header));
      Assert.All(entries, e => Assert.Equal(5, e.Line));
      Assert.Equal(new[] { 7, 11 }, entries.Select(e => e.PartLine));
    }

    [Fact]
    public void APartBuiltAgainIsStillOneEntry()
    {
      var doc = ListParser.Parse(
        "# Element: Boolean\n\n## Screw\n\n- Import: parts/screw.stl\n\n# Element: Boolean\n\n## Screw\n\n" +
        "# Element: Boolean\n\n## Screws\n\n### group:screws\n\n- Import: parts/screw.obj\n\n### group:screws\n\n- Import: parts/screw.obj\n- position: 5, 5\n\n" +
        "# Element: Boolean\n\n## group:screws[*]\n");
      // One screw and its repeat, two parts of a group and both of them again: six builds.
      Assert.Equal(6, doc.AllParts.Count(p => p.IsImport));
      var entries = ImportCheck.Entries(doc);
      Assert.Equal(new[] { "parts/screw.stl", "parts/screw.obj", "parts/screw.obj" }, entries.Select(e => e.Path));
      Assert.Equal(new[] { 5, 17, 21 }, entries.Select(e => e.Line));
    }

    [Fact]
    public void AnEndingThatCannotBeImportedIsAnEntryWithoutAKind()
    {
      var entry = Assert.Single(ImportCheck.Entries(ListParser.Parse(Importing("plan.dwg"))));
      Assert.Equal("plan.dwg", entry.Path);
      Assert.Null(entry.Kind);
    }

    [Fact]
    public void ASequenceThatPassesAnImportOverIsNoEntry()
    {
      var doc = ListParser.Parse(
        "# Element: Boolean\n\n## Screws\n\n- Import: parts/screw.stl\n\n### Left\n\n- position: -30, 8\n\n" +
        "### Move\n\n- select: Left\n- actions: changeLayer\n- value: Hardware\n");
      Assert.Equal(new[] { "Left" }, ImportCheck.Entries(doc).Select(e => e.Header));
    }

    // ---- Files that are there, and files that are not -------------------------------------------

    [Fact]
    public void FilesThatAreThereGiveNoDiagnosticAndAreMarkedFound()
    {
      var disk = new MadeUpDisk()
        .File(At("parts", "shelf.3dm")).File(At("parts", "screw.stl")).File(At("parts", "case.step"));
      var result = Check(Importing("parts/shelf.3dm", "parts\\screw.stl", "\"parts/case.step\""), disk, Base);

      Assert.Empty(result.Diagnostics);
      Assert.Equal(3, result.Entries.Count);
      Assert.All(result.Entries, e => Assert.True(e.Found));
      Assert.Equal(new[] { At("parts", "shelf.3dm"), At("parts", "screw.stl"), At("parts", "case.step") }, result.Entries.Select(e => e.Resolved));
      // Of a model, a mesh and a STEP file only the presence is looked at.
      Assert.Empty(disk.Read);
    }

    [Fact]
    public void AFileThatIsNotThereIsAnErrorOnItsImportLineWithTheFullPath()
    {
      var disk = new MadeUpDisk().File(At("parts", "shelf.3dm"));
      var result = Check(Importing("parts/shelf.3dm", "parts/screw.stl"), disk, Base);

      var error = Assert.Single(result.Diagnostics);
      Assert.Equal(DiagnosticLevel.Error, error.Level);
      Assert.Equal(9, error.Line);
      Assert.Equal("Import: \"" + At("parts", "screw.stl") + "\" was not found.", error.Message);
      Assert.True(result.Entries[0].Found);
      Assert.False(result.Entries[1].Found);
      Assert.Equal(At("parts", "screw.stl"), result.Entries[1].Resolved);
    }

    [Fact]
    public void AFolderInPlaceOfAFileIsAnError()
    {
      var disk = new MadeUpDisk().Folder(At("parts.3dm"));
      var result = Check(Importing("parts.3dm"), disk, Base);
      var error = Assert.Single(result.Diagnostics);
      Assert.Equal(DiagnosticLevel.Error, error.Level);
      Assert.Equal("Import: \"" + At("parts.3dm") + "\" is a folder, not a file.", error.Message);
      Assert.False(result.Entries.Single().Found);
    }

    [Fact]
    public void AMissingFileOfAContainerLineIsSaidOnce()
    {
      var result = Check(
        "# Element: Boolean\n\n## Screws\n\n- Import: parts/screw.stl\n\n### Left\n\n- position: -30, 8\n\n### Right\n\n- position: 30, 8\n",
        new MadeUpDisk(), Base);
      var error = Assert.Single(result.Diagnostics);
      Assert.Equal(5, error.Line);
      Assert.Equal(2, result.Entries.Count);
      Assert.All(result.Entries, e => Assert.False(e.Found));
    }

    [Fact]
    public void AnEndingThatCannotBeImportedIsNotLookedFor()
    {
      var result = Check(Importing("plan.dwg"), new MadeUpDisk(), Base);
      Assert.Empty(result.Diagnostics);
      var entry = result.Entries.Single();
      Assert.Null(entry.Found);
      Assert.Null(entry.Resolved);
    }

    // ---- The folder a relative path starts at ---------------------------------------------------

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("  ")]
    public void WithoutABaseFolderRelativePathsAreNotCheckedAndOneInfoLineSaysSo(string baseFolder)
    {
      var result = Check(Importing("parts/shelf.3dm", "parts/screw.stl"), new MadeUpDisk(), baseFolder);
      var info = Assert.Single(result.Diagnostics);
      Assert.Equal(DiagnosticLevel.Info, info.Level);
      Assert.Equal(0, info.Line);
      Assert.Equal("Relative Import paths were not checked: this list has no folder to start from.", info.Message);
      Assert.All(result.Entries, e => Assert.Null(e.Found));
      Assert.All(result.Entries, e => Assert.Null(e.Resolved));
    }

    [Fact]
    public void WithoutABaseFolderAFullPathIsStillChecked()
    {
      var there = At("parts", "shelf.3dm");
      var missing = At("parts", "screw.stl");
      var result = Check(Importing("\"" + there + "\"", "\"" + missing + "\""), new MadeUpDisk().File(there), null);

      var error = Assert.Single(result.Diagnostics);
      Assert.Equal(DiagnosticLevel.Error, error.Level);
      Assert.Equal("Import: \"" + missing + "\" was not found.", error.Message);
      Assert.True(result.Entries[0].Found);
      Assert.False(result.Entries[1].Found);
    }

    [Fact]
    public void APathFromTheHomeFolderNeedsNoBaseFolder()
    {
      var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
      var file = Path.Combine(home, "parts", "shelf.3dm");
      var result = Check(Importing("~/parts/shelf.3dm"), new MadeUpDisk().File(file), null);
      Assert.Empty(result.Diagnostics);
      Assert.True(result.Entries.Single().Found);
      Assert.Equal(file, result.Entries.Single().Resolved);
    }

    [Fact]
    public void AListWithoutImportsGivesNothingWithOrWithoutABaseFolder()
    {
      Assert.Empty(Check(Solid, new MadeUpDisk(), null).Diagnostics);
      Assert.Empty(Check(Solid, new MadeUpDisk(), Base).Diagnostics);
      Assert.Empty(Check(Solid, new MadeUpDisk(), Base).Entries);
    }

    // ---- Lists that are imported ----------------------------------------------------------------

    [Fact]
    public void AnImportedListIsReadAndAGoodOneGivesNothing()
    {
      var disk = new MadeUpDisk().File(At("parts", "bracket.md"), Solid);
      var result = Check(Importing("parts/bracket.md"), disk, Base);
      Assert.Empty(result.Diagnostics);
      Assert.True(result.Entries.Single().Found);
      Assert.Equal(new[] { At("parts", "bracket.md") }, disk.Read);
    }

    [Fact]
    public void ErrorsOfAnImportedListAreOneErrorOnTheOuterLine()
    {
      var broken = "# Element: Boolean\n\n## Plate\n\n- height: tall\n- width: 2\n\n## Foot\n\n- radius: 1\n";
      var disk = new MadeUpDisk().File(At("parts", "bracket.md"), broken);
      var result = Check(Importing("parts/bracket.md"), disk, Base);

      var error = Assert.Single(result.Diagnostics);
      Assert.Equal(DiagnosticLevel.Error, error.Level);
      Assert.Equal(5, error.Line);
      Assert.Equal(
        "Import: \"bracket.md\" has 3 errors. The first, at line 3: Part 'Plate' is missing: height, depth.",
        error.Message);
      // The file is there; what is wrong is inside it.
      Assert.True(result.Entries.Single().Found);
    }

    [Fact]
    public void OneErrorOfAnImportedListIsWordedInTheSingular()
    {
      var disk = new MadeUpDisk().File(At("bracket.md"), "# Element: Boolean\n\n## Plate\n\n- height: 1\n- width: 2\n");
      var error = Assert.Single(Check(Importing("bracket.md"), disk, Base).Diagnostics);
      Assert.Equal("Import: \"bracket.md\" has 1 error. The first, at line 3: Part 'Plate' is missing: depth.", error.Message);
    }

    [Fact]
    public void WarningsAndInfoLinesOfAnImportedListAreNotReported()
    {
      var warned = "# Element: Boolean\n\n## Plate\n\n- orientation: sideways\n- material: oak\n- height: 1\n- width: 2\n- depth: 3\n";
      Assert.Contains(ListParser.Parse(warned).Diagnostics, d => d.Level == DiagnosticLevel.Warning);
      var result = Check(Importing("bracket.md"), new MadeUpDisk().File(At("bracket.md"), warned), Base);
      Assert.Empty(result.Diagnostics);
    }

    [Fact]
    public void AnImportedListStartsItsOwnRelativePathsAtItsOwnFolder()
    {
      var disk = new MadeUpDisk()
        .File(At("parts", "bracket.md"), Importing("hardware/screw.stl", "../shared/plate.obj"))
        .File(At("parts", "hardware", "screw.stl"))
        .File(At("shared", "plate.obj"));
      Assert.Empty(Check(Importing("parts/bracket.md"), disk, Base).Diagnostics);
    }

    [Fact]
    public void AFileMissingInsideAnImportedListIsAnErrorOnTheOuterLine()
    {
      var disk = new MadeUpDisk().File(At("parts", "bracket.md"), Importing("hardware/screw.stl"));
      var error = Assert.Single(Check(Importing("parts/bracket.md"), disk, Base).Diagnostics);
      Assert.Equal(5, error.Line);
      Assert.Equal(
        "Import: \"bracket.md\" has 1 error. The first, at line 5: Import: \"" + At("parts", "hardware", "screw.stl") + "\" was not found.",
        error.Message);
    }

    [Fact]
    public void AnImportedFileThatHoldsNoPartIsAnError()
    {
      var disk = new MadeUpDisk()
        .File(At("notes.txt"), "Buy screws.\nMeasure the shelf.\n")
        .File(At("layers.md"), "# Document\n\n- layers:\n  - Wood\n");
      var result = Check(Importing("notes.txt", "layers.md"), disk, Base);
      Assert.Equal(
        new[]
        {
          "Import: \"notes.txt\" holds no part, so it would build nothing.",
          "Import: \"layers.md\" holds no part, so it would build nothing.",
        },
        result.Diagnostics.Select(d => d.Message));
      Assert.All(result.Diagnostics, d => Assert.Equal(DiagnosticLevel.Error, d.Level));
    }

    [Fact]
    public void AnImportedListThatCannotBeReadIsAnError()
    {
      var disk = new MadeUpDisk().Locked(At("bracket.md"));
      var error = Assert.Single(Check(Importing("bracket.md"), disk, Base).Diagnostics);
      Assert.Equal(DiagnosticLevel.Error, error.Level);
      Assert.Equal("Import: \"bracket.md\" could not be read: The file is in use.", error.Message);
    }

    // ---- Circles and depth ----------------------------------------------------------------------

    [Fact]
    public void AListThatImportsItselfIsAnErrorWithTheChain()
    {
      var self = Importing("a.md");
      var disk = new MadeUpDisk().File(At("a.md"), self);
      var error = Assert.Single(Check(self, disk, Base, At("a.md")).Diagnostics);
      Assert.Equal(DiagnosticLevel.Error, error.Level);
      Assert.Equal(5, error.Line);
      Assert.Equal("Import: \"a.md\" would import itself: a.md, a.md.", error.Message);
      // Nothing was read: the circle shows before the file is opened again.
      Assert.Empty(disk.Read);
    }

    [Fact]
    public void ACircleOfTwoListsIsAnErrorOnThePartThatClosesIt()
    {
      var a = Importing("b.md");
      var b = Importing("a.md");
      var disk = new MadeUpDisk().File(At("a.md"), a).File(At("b.md"), b);
      var error = Assert.Single(Check(a, disk, Base, At("a.md")).Diagnostics);
      Assert.Equal(DiagnosticLevel.Error, error.Level);
      Assert.Equal(
        "Import: \"b.md\" has 1 error. The first, at line 5: Import: \"a.md\" would import itself: a.md, b.md, a.md.",
        error.Message);
      Assert.Equal(new[] { At("b.md") }, disk.Read);
    }

    [Fact]
    public void ACircleOfThreeListsNamesAllThree()
    {
      var a = Importing("b.md");
      var b = Importing("sub/c.md");
      var c = Importing("../a.md");
      var disk = new MadeUpDisk().File(At("a.md"), a).File(At("b.md"), b).File(At("sub", "c.md"), c);
      var error = Assert.Single(Check(a, disk, Base, At("a.md")).Diagnostics);
      Assert.EndsWith("Import: \"a.md\" would import itself: a.md, b.md, c.md, a.md.", error.Message);
      Assert.StartsWith("Import: \"b.md\" has 1 error. The first, at line 5: Import: \"c.md\" has 1 error.", error.Message);
    }

    [Fact]
    public void ACircleThatDoesNotPassTheFirstListNamesOnlyTheListsOfTheCircle()
    {
      var disk = new MadeUpDisk()
        .File(At("b.md"), Importing("c.md"))
        .File(At("c.md"), Importing("b.md"));
      var error = Assert.Single(Check(Importing("b.md"), disk, Base, At("a.md")).Diagnostics);
      Assert.EndsWith("Import: \"b.md\" would import itself: b.md, c.md, b.md.", error.Message);
    }

    [Fact]
    public void ACircleIsFoundWithoutRegardToTheCaseOfTheNames()
    {
      var disk = new MadeUpDisk().File(At("a.md"), Importing("A.MD"));
      var error = Assert.Single(Check(Importing("A.MD"), disk, Base, At("a.md")).Diagnostics);
      Assert.Contains("would import itself", error.Message);
    }

    [Fact]
    public void AListOnStandardInputFindsItsCircleOneListDeeper()
    {
      // The first list has no file of its own, so the circle closes inside the file it names.
      var disk = new MadeUpDisk().File(At("a.md"), Importing("a.md"));
      var error = Assert.Single(Check(Importing("a.md"), disk, Base).Diagnostics);
      Assert.Equal(
        "Import: \"a.md\" has 1 error. The first, at line 5: Import: \"a.md\" would import itself: a.md, a.md.",
        error.Message);
    }

    [Fact]
    public void TheSameListImportedTwiceBesideEachOtherIsNoCircle()
    {
      var disk = new MadeUpDisk().File(At("bracket.md"), Solid);
      var result = Check(Importing("bracket.md", "bracket.md"), disk, Base, At("shelf.md"));
      Assert.Empty(result.Diagnostics);
      Assert.Equal(2, result.Entries.Count);
    }

    [Fact]
    public void EightListsInsideEachOtherAreAllowed()
    {
      Assert.Equal(8, ImportCheck.MaxDepth);
      var disk = new MadeUpDisk();
      // 1.md imports 2.md, and so on to 8.md, which builds a solid.
      for (int i = 1; i < 8; i++)
        disk.File(At(i + ".md"), Importing((i + 1) + ".md"));
      disk.File(At("8.md"), Solid);
      Assert.Empty(Check(Importing("2.md"), disk, Base, At("1.md")).Diagnostics);
    }

    [Fact]
    public void NineListsInsideEachOtherAreAnErrorThatNamesTheNinth()
    {
      var disk = new MadeUpDisk();
      for (int i = 1; i < 9; i++)
        disk.File(At(i + ".md"), Importing((i + 1) + ".md"));
      disk.File(At("9.md"), Solid);

      var error = Assert.Single(Check(Importing("2.md"), disk, Base, At("1.md")).Diagnostics);
      Assert.Equal(DiagnosticLevel.Error, error.Level);
      Assert.EndsWith("Import: more than 8 lists inside each other, at \"9.md\".", error.Message);
      Assert.DoesNotContain(At("9.md"), disk.Read);
      Assert.Contains(At("8.md"), disk.Read);
    }

    [Fact]
    public void TheDepthCountsAFirstListThatHasNoFile()
    {
      var disk = new MadeUpDisk();
      for (int i = 2; i < 9; i++)
        disk.File(At(i + ".md"), Importing((i + 1) + ".md"));
      disk.File(At("9.md"), Solid);
      var error = Assert.Single(Check(Importing("2.md"), disk, Base).Diagnostics);
      Assert.EndsWith("Import: more than 8 lists inside each other, at \"9.md\".", error.Message);
    }
  }
}
