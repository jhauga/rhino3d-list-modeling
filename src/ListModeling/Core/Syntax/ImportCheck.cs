using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace ListModeling.Core.Syntax
{
  /// <summary>
  /// One import part of a list: a header that ended up with an "Import" line. A part that
  /// a repeated header or a group reference builds again is still one entry.
  /// </summary>
  public sealed class ImportEntry
  {
    public ImportEntry(int line, int partLine, string header, string path)
    {
      Line = line;
      PartLine = partLine;
      Header = header;
      Path = path;
      Kind = ImportFiles.KindOf(path);
    }

    /// <summary>The line of the "Import" line the path is written on. A container's line is shared by the parts under it.</summary>
    public int Line { get; }
    /// <summary>The line of the part's header.</summary>
    public int PartLine { get; }
    /// <summary>The name of the part's header.</summary>
    public string Header { get; }
    /// <summary>The path as written, without the quotes around it.</summary>
    public string Path { get; }
    /// <summary>The kind of file, by its ending; null for an ending that cannot be imported.</summary>
    public ImportKind? Kind { get; }
    /// <summary>The full path; null when the path is relative and there is no folder to start from.</summary>
    public string Resolved { get; internal set; }
    /// <summary>Whether the file is there; null when it was not looked for.</summary>
    public bool? Found { get; internal set; }
  }

  /// <summary>
  /// What the check of a list's imports asks of the disk. The checker gives the real one;
  /// a test gives a made-up one.
  /// </summary>
  public interface IImportDisk
  {
    bool FileExists(string path);
    bool FolderExists(string path);
    /// <summary>The text of a file. Throws what File.ReadAllText throws when it cannot be read.</summary>
    string ReadText(string path);
  }

  /// <summary>The disk of the machine.</summary>
  public sealed class ImportDisk : IImportDisk
  {
    public bool FileExists(string path) => File.Exists(path);
    public bool FolderExists(string path) => Directory.Exists(path);
    public string ReadText(string path) => File.ReadAllText(path);
  }

  /// <summary>The imports of a list, and what the look at the disk found.</summary>
  public sealed class ImportCheckResult
  {
    public ImportCheckResult(List<ImportEntry> entries)
    {
      Entries = entries;
    }

    public List<ImportEntry> Entries { get; }
    public List<Diagnostic> Diagnostics { get; } = new List<Diagnostic>();
  }

  /// <summary>
  /// Looks at the files a list imports, without Rhino. The parser reads what is written
  /// and never touches the disk; this is the part of a check that does.
  ///
  /// A file that is not there is an error. A list that is imported is read and checked the
  /// same way, from its own folder: its errors are one error on the line that imports it.
  /// A list that would import itself, and more than eight lists inside each other, are
  /// errors. Of a model, a mesh or a STEP file only the presence is checked; whether Rhino
  /// can read it shows when the list is run.
  /// </summary>
  public static class ImportCheck
  {
    /// <summary>How many lists may be inside each other, the outermost counted.</summary>
    public const int MaxDepth = 8;

    /// <summary>Every import part of a list in the order written, once for each written part.</summary>
    public static List<ImportEntry> Entries(ListDocument document)
    {
      var entries = new List<ImportEntry>();
      if (document == null)
        return entries;

      var seen = new HashSet<string>(StringComparer.Ordinal);
      foreach (var part in document.AllParts)
      {
        if (!part.IsImport)
          continue;
        int written = part.DefinitionLine > 0 ? part.DefinitionLine : part.Line;
        if (!seen.Add(written + "|" + part.ImportLine + "|" + part.ImportPath))
          continue;
        entries.Add(new ImportEntry(part.ImportLine, written, part.Name, part.ImportPath));
      }
      return entries;
    }

    /// <summary>
    /// Checks the imports of a list against the disk.
    /// </summary>
    /// <param name="document">The parsed list.</param>
    /// <param name="baseFolder">Where relative paths start; null or empty when the list has no folder.</param>
    /// <param name="files">The disk.</param>
    /// <param name="listPath">The file the list was read from, so a list that imports itself is found; null when it has none.</param>
    public static ImportCheckResult Check(ListDocument document, string baseFolder, IImportDisk files, string listPath = null)
    {
      var result = new ImportCheckResult(Entries(document));
      var chain = new List<string>();
      if (!string.IsNullOrWhiteSpace(listPath))
        chain.Add(ImportFiles.Resolve(listPath, null) ?? listPath);
      CheckEntries(result.Entries, baseFolder, files ?? new ImportDisk(), chain, 1, result.Diagnostics);
      return result;
    }

    /// <summary>
    /// Checks the entries of one list. The chain holds the files of the lists this one is
    /// inside, outermost first and this one last; depth counts this list, also when it has
    /// no file.
    /// </summary>
    static void CheckEntries(List<ImportEntry> entries, string baseFolder, IImportDisk files, List<string> chain, int depth,
      List<Diagnostic> diagnostics)
    {
      // One import line can reach several parts; what is wrong with its file is said once.
      var said = new HashSet<string>(StringComparer.Ordinal);
      void Error(ImportEntry entry, string message)
      {
        if (said.Add(entry.Line + "|" + message))
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, entry.Line, message));
      }

      bool notChecked = false;
      foreach (var entry in entries)
      {
        // An ending that cannot be imported is the parser's error, on the same line.
        if (!entry.Kind.HasValue)
          continue;

        var resolved = ImportFiles.Resolve(entry.Path, baseFolder);
        if (resolved == null)
        {
          if (string.IsNullOrWhiteSpace(baseFolder) && ImportFiles.IsRelative(entry.Path))
            notChecked = true;
          else
          {
            entry.Found = false;
            Error(entry, $"Import: \"{entry.Path}\" cannot be read as a path.");
          }
          continue;
        }

        entry.Resolved = resolved;
        if (!files.FileExists(resolved))
        {
          entry.Found = false;
          Error(entry, files.FolderExists(resolved)
            ? $"Import: \"{resolved}\" is a folder, not a file."
            : $"Import: \"{resolved}\" was not found.");
          continue;
        }

        entry.Found = true;
        if (entry.Kind.Value == ImportKind.List)
        {
          var problem = CheckList(entry, resolved, files, chain, depth);
          if (problem != null)
            Error(entry, problem);
        }
      }

      if (notChecked)
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Info, 0,
          "Relative Import paths were not checked: this list has no folder to start from."));
    }

    /// <summary>What is wrong with a list that is imported, as one sentence; null when nothing is.</summary>
    static string CheckList(ImportEntry entry, string resolved, IImportDisk files, List<string> chain, int depth)
    {
      var name = ImportFiles.FileName(entry.Path);

      int at = chain.FindIndex(path => SamePath(path, resolved));
      if (at >= 0)
      {
        var names = chain.Skip(at).Select(ImportFiles.FileName).ToList();
        names.Add(ImportFiles.FileName(resolved));
        return $"Import: \"{name}\" would import itself: {string.Join(", ", names)}.";
      }

      if (depth + 1 > MaxDepth)
        return $"Import: more than {MaxDepth} lists inside each other, at \"{name}\".";

      string text;
      try
      {
        text = files.ReadText(resolved);
      }
      catch (Exception error) when (error is IOException || error is UnauthorizedAccessException
                                    || error is ArgumentException || error is NotSupportedException)
      {
        return $"Import: \"{name}\" could not be read: {error.Message}";
      }

      var inner = ListParser.Parse(text);
      if (!inner.AllParts.Any() && !inner.HasErrors)
        return $"Import: \"{name}\" holds no part, so it would build nothing.";

      var found = new List<Diagnostic>(inner.Diagnostics);
      chain.Add(resolved);
      CheckEntries(Entries(inner), Path.GetDirectoryName(resolved), files, chain, depth + 1, found);
      chain.RemoveAt(chain.Count - 1);

      var errors = found.Where(d => d.Level == DiagnosticLevel.Error).OrderBy(d => d.Line).ToList();
      if (errors.Count == 0)
        return null;

      var first = errors[0];
      return $"Import: \"{name}\" has {errors.Count} error{(errors.Count == 1 ? "" : "s")}. "
        + (first.Line > 0 ? $"The first, at line {first.Line}: " : "The first: ") + first.Message;
    }

    /// <summary>Two full paths name one file. Letter case is not told apart, which is right on Windows and safe elsewhere.</summary>
    static bool SamePath(string a, string b)
      => string.Equals(TrimEnd(a), TrimEnd(b), StringComparison.OrdinalIgnoreCase);

    static string TrimEnd(string path)
      => (path ?? string.Empty).Replace('\\', '/').TrimEnd('/');
  }
}
