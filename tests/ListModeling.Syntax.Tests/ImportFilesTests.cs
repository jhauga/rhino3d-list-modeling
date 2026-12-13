using System;
using System.IO;
using ListModeling.Core.Syntax;
using Xunit;

namespace ListModeling.Syntax.Tests
{
  /// <summary>
  /// ImportFiles: which files an Import line can name, how its value is read as a path,
  /// and how a path is made complete. Nothing here looks at the disk.
  /// </summary>
  [Trait("suite", "unit")]
  public class ImportFilesTests
  {
    // A folder that need not exist, with a space in its name, in the form of this system.
    static readonly string Base = Path.Combine(Path.GetTempPath(), "list modeling tests", "shelf");

    static string Home => Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);

    [Theory]
    [InlineData("shelf.3dm", ImportKind.Model)]
    [InlineData("SHELF.3DM", ImportKind.Model)]
    [InlineData("screw.stl", ImportKind.Mesh)]
    [InlineData("screw.OBJ", ImportKind.Mesh)]
    [InlineData("bracket.step", ImportKind.Step)]
    [InlineData("bracket.Stp", ImportKind.Step)]
    [InlineData("bracket.md", ImportKind.List)]
    [InlineData("bracket.TXT", ImportKind.List)]
    [InlineData("parts.v2/shelf.final.3dm", ImportKind.Model)]
    [InlineData("\"my parts/shelf.3dm\"", ImportKind.Model)]
    public void KindOfReadsTheEnding(string path, ImportKind kind)
    {
      Assert.Equal(kind, ImportFiles.KindOf(path));
    }

    [Theory]
    [InlineData("plan.dwg")]
    [InlineData("shelf")]
    [InlineData("parts.v2/shelf")]
    [InlineData("shelf.3dm.bak")]
    [InlineData("shelf.")]
    [InlineData("")]
    [InlineData(null)]
    public void KindOfIsNullForAnyOtherEndingAndForNone(string path)
    {
      Assert.Null(ImportFiles.KindOf(path));
    }

    [Theory]
    [InlineData(ImportKind.Model, "model")]
    [InlineData(ImportKind.Mesh, "mesh")]
    [InlineData(ImportKind.Step, "step")]
    [InlineData(ImportKind.List, "list")]
    public void EachKindHasAWordForAReport(ImportKind kind, string word)
    {
      Assert.Equal(word, ImportFiles.Word(kind));
    }

    [Theory]
    [InlineData("parts/shelf.3dm", "parts/shelf.3dm")]
    [InlineData("  parts/shelf.3dm  ", "parts/shelf.3dm")]
    [InlineData("\"parts/shelf.3dm\"", "parts/shelf.3dm")]
    [InlineData("'parts/shelf.3dm'", "parts/shelf.3dm")]
    [InlineData("\" my parts/shelf.3dm \"", "my parts/shelf.3dm")]
    [InlineData("\"\"parts/shelf.3dm\"\"", "\"parts/shelf.3dm\"")]
    [InlineData("\"parts/shelf.3dm", "\"parts/shelf.3dm")]
    [InlineData("\"", "\"")]
    [InlineData("", "")]
    [InlineData(null, "")]
    public void CleanTrimsAndDropsOnePairOfQuotes(string written, string expected)
    {
      Assert.Equal(expected, ImportFiles.Clean(written));
    }

    [Theory]
    [InlineData("parts/shelf.3dm", "shelf.3dm")]
    [InlineData("parts\\shelf.3dm", "shelf.3dm")]
    [InlineData("shelf.3dm", "shelf.3dm")]
    [InlineData("\"my parts/top shelf.3dm\"", "top shelf.3dm")]
    [InlineData("~/parts/screw.stl", "screw.stl")]
    public void FileNameIsTheLastPartOfAPath(string path, string name)
    {
      Assert.Equal(name, ImportFiles.FileName(path));
    }

    [Fact]
    public void ARelativePathStartsAtTheBaseFolder()
    {
      Assert.Equal(Path.Combine(Base, "parts", "shelf.3dm"), ImportFiles.Resolve("parts/shelf.3dm", Base));
      Assert.Equal(Path.Combine(Base, "shelf.3dm"), ImportFiles.Resolve("shelf.3dm", Base));
      Assert.Equal(Path.Combine(Base, "shelf.3dm"), ImportFiles.Resolve("./shelf.3dm", Base));
    }

    [Fact]
    public void EitherSlashWorksInARelativePath()
    {
      var expected = Path.Combine(Base, "parts", "hardware", "screw.stl");
      Assert.Equal(expected, ImportFiles.Resolve("parts/hardware/screw.stl", Base));
      Assert.Equal(expected, ImportFiles.Resolve("parts\\hardware\\screw.stl", Base));
      Assert.Equal(expected, ImportFiles.Resolve("parts/hardware\\screw.stl", Base));
    }

    [Fact]
    public void TwoDotsGoUpAFolder()
    {
      var parent = Path.GetDirectoryName(Base);
      Assert.Equal(Path.Combine(parent, "shared", "screw.stl"), ImportFiles.Resolve("../shared/screw.stl", Base));
    }

    [Fact]
    public void AFullPathIsItselfWhateverTheBaseFolder()
    {
      var full = Path.Combine(Base, "parts", "shelf.3dm");
      Assert.Equal(full, ImportFiles.Resolve(full, null));
      Assert.Equal(full, ImportFiles.Resolve(full, Path.GetTempPath()));
      Assert.Equal(full, ImportFiles.Resolve("\"" + full + "\"", null));
    }

    [Fact]
    public void AFullPathIsTidied()
    {
      var untidy = Path.Combine(Base, "parts", "..", "parts", "shelf.3dm");
      Assert.Equal(Path.Combine(Base, "parts", "shelf.3dm"), ImportFiles.Resolve(untidy, null));
    }

    [Fact]
    public void ATildeInFrontStandsForTheHomeFolder()
    {
      Assert.Equal(Path.Combine(Home, "parts", "shelf.3dm"), ImportFiles.Resolve("~/parts/shelf.3dm", null));
      Assert.Equal(Path.Combine(Home, "parts", "shelf.3dm"), ImportFiles.Resolve("~\\parts\\shelf.3dm", Base));
      Assert.Equal(Path.Combine(Home, "shelf.3dm"), ImportFiles.Resolve("\"~/shelf.3dm\"", null));
    }

    [Fact]
    public void ATildeInsideANameIsAPlainCharacter()
    {
      Assert.Equal(Path.Combine(Base, "~parts", "shelf.3dm"), ImportFiles.Resolve("~parts/shelf.3dm", Base));
      Assert.Equal(Path.Combine(Base, "parts", "shelf~1.3dm"), ImportFiles.Resolve("parts/shelf~1.3dm", Base));
    }

    [Fact]
    public void ABaseFolderWithASpaceAndAPathWithASpaceWork()
    {
      Assert.Contains(" ", Base);
      Assert.Equal(Path.Combine(Base, "my parts", "top shelf.3dm"), ImportFiles.Resolve("\"my parts/top shelf.3dm\"", Base));
      Assert.Equal(Path.Combine(Base, "my parts", "top shelf.3dm"), ImportFiles.Resolve("my parts/top shelf.3dm", "  " + Base + "  "));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void ARelativePathWithoutABaseFolderHasNoFullPath(string baseFolder)
    {
      Assert.Null(ImportFiles.Resolve("parts/shelf.3dm", baseFolder));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("\"\"")]
    public void AnEmptyPathHasNoFullPath(string written)
    {
      Assert.Null(ImportFiles.Resolve(written, Base));
    }

    [Theory]
    [InlineData("parts/shelf.3dm", true)]
    [InlineData("shelf.3dm", true)]
    [InlineData("../shelf.3dm", true)]
    [InlineData("\"parts/shelf.3dm\"", true)]
    [InlineData("~/parts/shelf.3dm", false)]
    [InlineData("~", false)]
    public void IsRelativeTellsWhetherAPathNeedsAFolderToStartFrom(string written, bool relative)
    {
      Assert.Equal(relative, ImportFiles.IsRelative(written));
    }

    [Fact]
    public void AFullPathIsNotRelative()
    {
      Assert.False(ImportFiles.IsRelative(Path.Combine(Base, "shelf.3dm")));
      Assert.False(ImportFiles.IsRelative("\"" + Path.Combine(Base, "shelf.3dm") + "\""));
    }

    [Theory]
    [InlineData("parts/shelf.3dm", "parts/shelf.3dm")]
    [InlineData("my parts/top shelf (2).3dm", "my parts/top shelf (2).3dm")]
    [InlineData("C:\\parts\\shelf-v2_final.3dm", "C:\\parts\\shelf-v2_final.3dm")]
    [InlineData("~/parts/shelf.3dm", "~/parts/shelf.3dm")]
    [InlineData("parts/shelf #2.3dm", "\"parts/shelf #2.3dm\"")]
    [InlineData("parts/shelf, oak.3dm", "\"parts/shelf, oak.3dm\"")]
    [InlineData("parts/shelf&bracket.3dm", "\"parts/shelf&bracket.3dm\"")]
    [InlineData("", "")]
    [InlineData(null, "")]
    public void QuotedPutsQuotesAroundAPathThatHoldsMoreThanPlainCharacters(string path, string expected)
    {
      Assert.Equal(expected, ImportFiles.Quoted(path));
    }

    [Fact]
    public void TheEndingsSentenceNamesEveryEndingKindOfKnows()
    {
      foreach (var ending in new[] { ".3dm", ".stl", ".obj", ".step", ".stp", ".md", ".txt" })
      {
        Assert.Contains(ending, ImportFiles.Endings);
        Assert.NotNull(ImportFiles.KindOf("file" + ending));
      }
    }
  }
}
