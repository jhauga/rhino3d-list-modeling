using System.IO;
using ListModeling.Core.Syntax;
using Xunit;

namespace ListModeling.Syntax.Tests
{
  /// <summary>The rules for the name of the model a list builds, away from any list.</summary>
  [Trait("suite", "unit")]
  public class ModelFileNameTests
  {
    // ---- What a name stands for -------------------------------------------------------------

    [Theory]
    [InlineData("bracket", "bracket.3dm")]
    [InlineData("bracket.3dm", "bracket.3dm")]
    [InlineData("bracket.3DM", "bracket.3DM")]
    [InlineData("\"steel bracket\"", "steel bracket.3dm")]
    [InlineData("'steel bracket'", "steel bracket.3dm")]
    [InlineData("steel bracket", "steel bracket.3dm")]
    [InlineData("  bracket  ", "bracket.3dm")]
    [InlineData("bracket.v2", "bracket.v2.3dm")]
    [InlineData("bracket.stl", "bracket.stl.3dm")]
    [InlineData("models/bracket", "models/bracket.3dm")]
    [InlineData("models\\parts\\bracket.3dm", "models\\parts\\bracket.3dm")]
    [InlineData("../models/bracket", "../models/bracket.3dm")]
    [InlineData("C:\\Projects\\sample\\bracket.3dm", "C:\\Projects\\sample\\bracket.3dm")]
    [InlineData("C:/Projects/sample/bracket", "C:/Projects/sample/bracket.3dm")]
    [InlineData("\"C:\\Projects\\sample\\steel bracket\"", "C:\\Projects\\sample\\steel bracket.3dm")]
    [InlineData("/home/demo-user/models/bracket", "/home/demo-user/models/bracket.3dm")]
    [InlineData("plate [1]", "plate [1].3dm")]
    [InlineData("console", "console.3dm")]
    public void ANameGetsTheExtensionOnceAndKeepsItsFolder(string written, string expected)
    {
      Assert.True(ModelFileName.TryNormalize(written, out var fileName, out var problem));
      Assert.Equal(expected, fileName);
      Assert.Null(problem);
    }

    [Fact]
    public void ANameThatIsAlreadyReadStaysAsItIs()
    {
      foreach (var written in new[] { "bracket", "models/bracket.v2", "C:\\Projects\\sample\\steel bracket" })
      {
        Assert.True(ModelFileName.TryNormalize(written, out var once, out _));
        Assert.True(ModelFileName.TryNormalize(once, out var twice, out _));
        Assert.Equal(once, twice);
      }
    }

    [Theory]
    [InlineData("", "it is empty")]
    [InlineData("   ", "it is empty")]
    [InlineData("\"\"", "it is empty")]
    [InlineData(".3dm", "nothing is left in front of '.3dm'")]
    [InlineData(".3DM", "nothing is left in front of '.3dm'")]
    [InlineData("models/.3dm", "nothing is left in front of '.3dm'")]
    [InlineData("..", "nothing is left in front of '.3dm'")]
    [InlineData("models/", "it names a folder and no file")]
    [InlineData("models\\", "it names a folder and no file")]
    [InlineData("C:\\", "it names a folder and no file")]
    [InlineData("bracket?", "a file name cannot hold '?'")]
    [InlineData("bracket*", "a file name cannot hold '*'")]
    [InlineData("<bracket>", "a file name cannot hold '<'")]
    [InlineData("a|b", "a file name cannot hold '|'")]
    [InlineData("the \"best\" bracket", "a file name cannot hold '\"'")]
    [InlineData("bracket\tplate", "a file name cannot hold a control character")]
    [InlineData("bracket: v2", "a file name cannot hold ':', which only follows a drive letter")]
    [InlineData("C:\\Projects\\sample\\bracket:2", "a file name cannot hold ':', which only follows a drive letter")]
    [InlineData("CON", "'CON' is a device name of Windows")]
    [InlineData("con.3dm", "'con' is a device name of Windows")]
    [InlineData("models/NUL", "'NUL' is a device name of Windows")]
    [InlineData("COM1", "'COM1' is a device name of Windows")]
    [InlineData("lpt9.backup", "'lpt9' is a device name of Windows")]
    [InlineData("PRN", "'PRN' is a device name of Windows")]
    [InlineData("AUX", "'AUX' is a device name of Windows")]
    public void ANameThatCannotBeAFileNameSaysWhy(string written, string expected)
    {
      Assert.False(ModelFileName.TryNormalize(written, out var fileName, out var problem));
      Assert.Null(fileName);
      Assert.Equal(expected, problem);
    }

    [Fact]
    public void NoNameAtAllIsEmpty()
    {
      Assert.False(ModelFileName.TryNormalize(null, out var fileName, out var problem));
      Assert.Null(fileName);
      Assert.Equal("it is empty", problem);
    }

    [Theory]
    [InlineData("COM10")]
    [InlineData("LPT0x")]
    [InlineData("auxiliary")]
    [InlineData("null")]
    public void ANameThatOnlyStartsLikeADeviceIsFine(string written)
    {
      Assert.True(ModelFileName.TryNormalize(written, out var fileName, out _));
      Assert.Equal(written + ".3dm", fileName);
    }

    // ---- The parts of a name ------------------------------------------------------------------

    [Theory]
    [InlineData("bracket.3dm", "bracket.3dm", "")]
    [InlineData("models/bracket.3dm", "bracket.3dm", "models")]
    [InlineData("models\\parts\\bracket.3dm", "bracket.3dm", "models\\parts")]
    [InlineData("C:\\Projects\\sample\\bracket.3dm", "bracket.3dm", "C:\\Projects\\sample")]
    [InlineData("C:\\bracket.3dm", "bracket.3dm", "C:\\")]
    [InlineData("/bracket.3dm", "bracket.3dm", "/")]
    public void ANameSplitsIntoItsFolderAndItsLastPart(string fileName, string last, string folder)
    {
      Assert.Equal(last, ModelFileName.LastPart(fileName));
      Assert.Equal(folder, ModelFileName.FolderPart(fileName));
    }

    [Theory]
    [InlineData("C:\\Projects\\sample\\bracket.3dm", true)]
    [InlineData("c:/Projects/sample/bracket.3dm", true)]
    [InlineData("\\\\server\\share\\bracket.3dm", true)]
    [InlineData("/home/demo-user/bracket.3dm", true)]
    [InlineData("bracket.3dm", false)]
    [InlineData("models/bracket.3dm", false)]
    [InlineData("..\\bracket.3dm", false)]
    [InlineData("C:bracket.3dm", false)]
    public void AFullPathSaysWhereItIsByItself(string fileName, bool expected)
    {
      Assert.Equal(expected, ModelFileName.IsFullPath(fileName));
    }

    // ---- Is the open model that file? ------------------------------------------------------------

    [Theory]
    // A bare name: the names are compared, without regard to case, wherever the model is.
    [InlineData("bracket.3dm", "bracket.3dm", "C:\\Projects\\sample\\bracket.3dm", true)]
    [InlineData("bracket.3dm", "BRACKET.3DM", "C:\\Projects\\sample\\BRACKET.3DM", true)]
    [InlineData("Bracket.3dm", "bracket.3dm", "D:\\Other\\bracket.3dm", true)]
    [InlineData("bracket.3dm", "plate.3dm", "C:\\Projects\\sample\\plate.3dm", false)]
    [InlineData("bracket.3dm", "bracket.v2.3dm", "C:\\Projects\\sample\\bracket.v2.3dm", false)]
    // A model that was never saved has no name.
    [InlineData("bracket.3dm", "", "", false)]
    [InlineData("bracket.3dm", null, null, false)]
    // A full path: the paths are compared.
    [InlineData("C:\\Projects\\sample\\bracket.3dm", "bracket.3dm", "C:\\Projects\\sample\\bracket.3dm", true)]
    [InlineData("c:/projects/sample/BRACKET.3dm", "bracket.3dm", "C:\\Projects\\sample\\bracket.3dm", true)]
    [InlineData("C:\\Projects\\sample\\parts\\..\\bracket.3dm", "bracket.3dm", "C:\\Projects\\sample\\bracket.3dm", true)]
    [InlineData("C:\\Projects\\sample\\bracket.3dm", "bracket.3dm", "C:\\Projects\\other\\bracket.3dm", false)]
    [InlineData("C:\\Projects\\sample\\bracket.3dm", "bracket.3dm", "", false)]
    // A relative folder: the model has to be in a folder of that name.
    [InlineData("models/bracket.3dm", "bracket.3dm", "C:\\Projects\\sample\\models\\bracket.3dm", true)]
    [InlineData("models\\bracket.3dm", "bracket.3dm", "C:\\Projects\\sample\\Models\\bracket.3dm", true)]
    [InlineData("./models/bracket.3dm", "bracket.3dm", "C:\\Projects\\sample\\models\\bracket.3dm", true)]
    [InlineData("models/bracket.3dm", "bracket.3dm", "C:\\Projects\\sample\\bracket.3dm", false)]
    [InlineData("models/bracket.3dm", "bracket.3dm", "C:\\Projects\\sample\\old-models\\bracket.3dm", false)]
    [InlineData("models/bracket.3dm", "plate.3dm", "C:\\Projects\\sample\\models\\plate.3dm", false)]
    // A folder with ".." in it depends on where it starts, so only the name is compared.
    [InlineData("../models/bracket.3dm", "bracket.3dm", "C:\\Projects\\sample\\bracket.3dm", true)]
    public void TheOpenModelIsTheNamedFileOrIsNot(string fileName, string documentName, string documentPath, bool expected)
    {
      Assert.Equal(expected, ModelFileName.SameModel(fileName, documentName, documentPath));
    }

    [Fact]
    public void TheNameIsTakenFromThePathWhenTheModelGivesNoName()
    {
      Assert.True(ModelFileName.SameModel("bracket.3dm", "", "C:\\Projects\\sample\\bracket.3dm"));
      Assert.False(ModelFileName.SameModel("bracket.3dm", "", "C:\\Projects\\sample\\plate.3dm"));
    }

    [Fact]
    public void NoNameIsNeverTheOpenModel()
    {
      Assert.False(ModelFileName.SameModel(null, "bracket.3dm", "C:\\Projects\\sample\\bracket.3dm"));
      Assert.False(ModelFileName.SameModel("", "bracket.3dm", "C:\\Projects\\sample\\bracket.3dm"));
    }

    // ---- Where a name is saved --------------------------------------------------------------------

    [Fact]
    public void ARelativeNameStartsAtTheBaseFolder()
    {
      var folder = Path.Combine(Path.GetTempPath(), "list-modeling-sample");

      Assert.Equal(Path.Combine(folder, "bracket.3dm"), ModelFileName.TargetPath("bracket.3dm", folder));
      Assert.Equal(Path.Combine(folder, "models", "bracket.3dm"), ModelFileName.TargetPath("models/bracket.3dm", folder));
      Assert.Equal(
        Path.Combine(Path.GetTempPath(), "models", "bracket.3dm"),
        ModelFileName.TargetPath("../models/bracket.3dm", folder));
    }

    [Fact]
    public void AFullPathIsItselfWhateverTheBaseFolderIs()
    {
      var full = Path.Combine(Path.GetTempPath(), "list-modeling-sample", "bracket.3dm");

      Assert.Equal(full, ModelFileName.TargetPath(full, Path.Combine(Path.GetTempPath(), "elsewhere")));
      Assert.Equal(full, ModelFileName.TargetPath(full, null));
    }

    [Fact]
    public void ARelativeNameWithoutABaseFolderHasNoPath()
    {
      Assert.Null(ModelFileName.TargetPath("bracket.3dm", null));
      Assert.Null(ModelFileName.TargetPath("bracket.3dm", "  "));
      Assert.Null(ModelFileName.TargetPath(null, Path.GetTempPath()));
      Assert.Null(ModelFileName.TargetPath("", Path.GetTempPath()));
    }
  }
}
