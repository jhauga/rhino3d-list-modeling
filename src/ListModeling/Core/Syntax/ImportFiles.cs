using System;
using System.IO;

namespace ListModeling.Core.Syntax
{
  /// <summary>
  /// What kind of file an "Import" line names. A model is a Rhino file, a list is another
  /// list of this format. New members go at the end.
  /// </summary>
  public enum ImportKind { Model, Mesh, Step, List }

  /// <summary>
  /// The file an "Import" line names. This is the one place that knows which files can be
  /// imported, how a path is read as written, and how it is made complete, so the parser,
  /// the checker and the plugin agree.
  ///
  /// A path is relative or full, with either slash, and may hold spaces. "~" in front
  /// stands for the home folder. One pair of quotes around the value is dropped. The
  /// ending says what kind of file it is, without regard to letter case.
  /// </summary>
  public static class ImportFiles
  {
    /// <summary>The endings that can be imported, as the end of a sentence.</summary>
    public const string Endings = ".3dm, .stl, .obj, .step, .stp, .md or .txt";

    /// <summary>The value of an Import line as a path: trimmed, without one pair of quotes around it.</summary>
    public static string Clean(string written)
    {
      var value = (written ?? string.Empty).Trim();
      if (value.Length >= 2)
      {
        char first = value[0], last = value[value.Length - 1];
        if ((first == '"' && last == '"') || (first == '\'' && last == '\''))
          return value.Substring(1, value.Length - 2).Trim();
      }
      return value;
    }

    /// <summary>The kind of file a path names, by its ending; null for any other ending and for none.</summary>
    public static ImportKind? KindOf(string path)
    {
      var name = FileName(path);
      int dot = name.LastIndexOf('.');
      if (dot < 0)
        return null;

      switch (name.Substring(dot).ToLowerInvariant())
      {
        case ".3dm":
          return ImportKind.Model;
        case ".stl":
        case ".obj":
          return ImportKind.Mesh;
        case ".step":
        case ".stp":
          return ImportKind.Step;
        case ".md":
        case ".txt":
          return ImportKind.List;
        default:
          return null;
      }
    }

    /// <summary>The word a report uses for a kind: model, mesh, step or list.</summary>
    public static string Word(ImportKind kind)
    {
      switch (kind)
      {
        case ImportKind.Model: return "model";
        case ImportKind.Mesh: return "mesh";
        case ImportKind.Step: return "step";
        default: return "list";
      }
    }

    /// <summary>The last part of a path as written: the file without its folder.</summary>
    public static string FileName(string path)
    {
      var value = Clean(path);
      int cut = Math.Max(value.LastIndexOf('/'), value.LastIndexOf('\\'));
      return value.Substring(cut + 1).Trim();
    }

    /// <summary>
    /// True when a path as written does not say where it is by itself, so it needs a folder
    /// to start from. A path that begins with "~" starts at the home folder and is not
    /// relative.
    /// </summary>
    public static bool IsRelative(string written)
    {
      var text = Expand(Clean(written));
      return text.Length == 0 || !Path.IsPathFullyQualified(text);
    }

    /// <summary>
    /// The full path a written path stands for. A full path is itself; a relative one
    /// starts at the base folder. Null when the path is empty, when it is relative and
    /// there is no base folder, and when it cannot be a path at all.
    /// </summary>
    public static string Resolve(string written, string baseFolder)
    {
      var text = Expand(Clean(written));
      if (text.Length == 0)
        return null;

      try
      {
        if (Path.IsPathFullyQualified(text))
          return Path.GetFullPath(text);
        if (string.IsNullOrWhiteSpace(baseFolder))
          return null;
        return Path.GetFullPath(text, Path.GetFullPath(baseFolder.Trim()));
      }
      catch (Exception error) when (error is ArgumentException || error is NotSupportedException || error is PathTooLongException)
      {
        return null;
      }
    }

    /// <summary>
    /// A path the way a list writes it after "Import:". It is written plain when it holds
    /// only letters, digits, spaces and / \ : . - _ ~ ( ), and in double quotes otherwise.
    /// </summary>
    public static string Quoted(string path)
    {
      var value = path ?? string.Empty;
      foreach (var c in value)
      {
        if (char.IsLetterOrDigit(c) || c == ' ')
          continue;
        if ("/\\:.-_~()".IndexOf(c) < 0)
          return "\"" + value + "\"";
      }
      return value;
    }

    /// <summary>
    /// Puts the home folder in place of a "~" in front, and on a system whose paths use
    /// forward slashes turns the backslashes of a list written elsewhere into them.
    /// </summary>
    static string Expand(string path)
    {
      var text = path;
      if (text == "~" || text.StartsWith("~/", StringComparison.Ordinal) || text.StartsWith("~\\", StringComparison.Ordinal))
      {
        var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        if (!string.IsNullOrEmpty(home))
          text = Path.Combine(home, text.Substring(1).TrimStart('/', '\\'));
      }
      if (Path.DirectorySeparatorChar == '/')
        text = text.Replace('\\', '/');
      return text;
    }
  }
}
