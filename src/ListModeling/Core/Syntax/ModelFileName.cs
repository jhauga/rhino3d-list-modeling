using System;
using System.IO;

namespace ListModeling.Core.Syntax
{
  /// <summary>
  /// The name of the Rhino model a list builds: the "FileName" line of the document block.
  /// This is the one place that knows its rules, so the parser, the checker and the plugin
  /// read a name the same way.
  ///
  /// A name may have a folder in front, relative or full, with either slash. The folder is
  /// kept as written and the rules apply to the last part: a value that ends in ".3dm", in
  /// any letter case, is kept as written, and any other value gets ".3dm" added, so
  /// "bracket" and "bracket.3dm" name the same model. Only ".3dm" is recognized:
  /// "bracket.v2" names "bracket.v2.3dm".
  /// </summary>
  public static class ModelFileName
  {
    /// <summary>The extension of a Rhino model.</summary>
    public const string Extension = ".3dm";

    // Names Windows keeps for devices, with or without an extension after them.
    static readonly string[] DeviceNames =
    {
      "CON", "PRN", "AUX", "NUL",
      "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
      "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
    };

    /// <summary>
    /// Turns a name as written into the name of the model. One pair of quotes around the
    /// value is dropped first.
    ///
    /// False when the last part cannot be a file name; problem then says why, as the end of
    /// a sentence ("it names a folder and no file").
    /// </summary>
    public static bool TryNormalize(string written, out string fileName, out string problem)
    {
      fileName = null;
      problem = null;

      var value = Unquote((written ?? string.Empty).Trim());
      if (value.Length == 0)
      {
        problem = "it is empty";
        return false;
      }

      // A colon belongs after a drive letter and nowhere else.
      for (int i = 0; i < value.Length; i++)
      {
        if (value[i] == ':' && !(i == 1 && IsLetter(value[0])))
        {
          problem = "a file name cannot hold ':', which only follows a drive letter";
          return false;
        }
      }

      int cut = LastSeparator(value);
      var folder = value.Substring(0, cut + 1);
      var last = value.Substring(cut + 1).Trim();
      // "C:bracket" has its drive in front of the name, with no slash between them.
      if (cut < 0 && last.Length >= 2 && last[1] == ':')
      {
        folder = last.Substring(0, 2);
        last = last.Substring(2).Trim();
      }
      if (last.Length == 0)
      {
        problem = "it names a folder and no file";
        return false;
      }

      foreach (var c in last)
      {
        if (c < ' ')
        {
          problem = "a file name cannot hold a control character";
          return false;
        }
        if (c == '<' || c == '>' || c == '"' || c == '|' || c == '?' || c == '*')
        {
          problem = "a file name cannot hold '" + c + "'";
          return false;
        }
      }

      if (!last.EndsWith(Extension, StringComparison.OrdinalIgnoreCase))
        last += Extension;

      var stem = last.Substring(0, last.Length - Extension.Length);
      if (stem.Trim(' ', '.').Length == 0)
      {
        problem = "nothing is left in front of '" + Extension + "'";
        return false;
      }

      // Windows reads "CON.3dm" as the device too: what counts is the text before the first dot.
      int dot = stem.IndexOf('.');
      var device = (dot < 0 ? stem : stem.Substring(0, dot)).Trim();
      foreach (var name in DeviceNames)
      {
        if (device.Equals(name, StringComparison.OrdinalIgnoreCase))
        {
          problem = "'" + device + "' is a device name of Windows";
          return false;
        }
      }

      fileName = folder + last;
      return true;
    }

    /// <summary>
    /// Whether the open model is the file a list names. Names are compared without regard
    /// to case. With a full path in the list the paths are compared, and with a relative
    /// folder the model's path has to end in it. A model that was never saved has no name,
    /// so it is never the same file.
    /// </summary>
    /// <param name="fileName">A name TryNormalize gave.</param>
    /// <param name="documentName">The open model's file name; empty before its first save.</param>
    /// <param name="documentPath">The open model's full path; empty before its first save.</param>
    public static bool SameModel(string fileName, string documentName, string documentPath)
    {
      if (string.IsNullOrWhiteSpace(fileName))
        return false;
      if (string.IsNullOrWhiteSpace(documentName) && string.IsNullOrWhiteSpace(documentPath))
        return false;

      var wanted = Slashes(fileName.Trim());
      var path = Slashes((documentPath ?? string.Empty).Trim());
      var name = string.IsNullOrWhiteSpace(documentName) ? LastPart(path) : documentName.Trim();

      if (IsFullPath(wanted))
        return path.Length > 0 && Resolved(wanted).Equals(Resolved(path), StringComparison.OrdinalIgnoreCase);

      if (!LastPart(wanted).Equals(name, StringComparison.OrdinalIgnoreCase))
        return false;

      // A relative folder has to be where the model is. One with ".." in it depends on the
      // folder it starts at, so only the name is compared then.
      var relative = wanted;
      while (relative.StartsWith("./", StringComparison.Ordinal))
        relative = relative.Substring(2);
      if (relative.IndexOf('/') < 0 || relative.StartsWith("../", StringComparison.Ordinal) || relative.Contains("/../"))
        return true;
      if (path.Length == 0)
        return false;
      return path.EndsWith("/" + relative, StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>
    /// The full path a name stands for. A full path is itself; a relative one starts at the
    /// base folder. Null when the name is relative and there is no base folder.
    /// </summary>
    public static string TargetPath(string fileName, string baseFolder)
    {
      if (string.IsNullOrWhiteSpace(fileName))
        return null;
      var name = fileName.Trim();
      if (IsFullPath(Slashes(name)))
        return Path.GetFullPath(name);
      if (string.IsNullOrWhiteSpace(baseFolder))
        return null;
      return Path.GetFullPath(Path.Combine(baseFolder.Trim(), name));
    }

    /// <summary>The last part of a name: the file without its folder.</summary>
    public static string LastPart(string fileName)
    {
      var value = fileName ?? string.Empty;
      return value.Substring(LastSeparator(value) + 1);
    }

    /// <summary>The folder in front of the last part, without the slash that ends it; empty when there is none.</summary>
    public static string FolderPart(string fileName)
    {
      var value = fileName ?? string.Empty;
      int cut = LastSeparator(value);
      if (cut < 0)
        return string.Empty;
      // The slash of a root ("C:\", "/") is the folder itself.
      if (cut == 0 || (cut == 2 && value[1] == ':'))
        return value.Substring(0, cut + 1);
      return value.Substring(0, cut);
    }

    /// <summary>Whether a name says where it is by itself: a drive, a share, or a path from the root.</summary>
    public static bool IsFullPath(string fileName)
    {
      var value = Slashes(fileName ?? string.Empty);
      if (value.StartsWith("/", StringComparison.Ordinal))
        return true;
      return value.Length >= 3 && IsLetter(value[0]) && value[1] == ':' && value[2] == '/';
    }

    static string Unquote(string value)
    {
      if (value.Length >= 2)
      {
        char first = value[0], last = value[value.Length - 1];
        if ((first == '"' && last == '"') || (first == '\'' && last == '\''))
          return value.Substring(1, value.Length - 2).Trim();
      }
      return value;
    }

    static int LastSeparator(string value) => Math.Max(value.LastIndexOf('/'), value.LastIndexOf('\\'));

    static string Slashes(string value) => value.Replace('\\', '/');

    static bool IsLetter(char c) => (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z');

    // A full path without "." and ".." parts, with forward slashes, for comparing two paths.
    static string Resolved(string path)
    {
      try
      {
        return Slashes(Path.GetFullPath(path)).TrimEnd('/');
      }
      catch (Exception error) when (error is ArgumentException || error is NotSupportedException || error is PathTooLongException)
      {
        return path.TrimEnd('/');
      }
    }
  }
}
