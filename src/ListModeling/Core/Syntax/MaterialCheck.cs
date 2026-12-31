using System;
using System.Collections.Generic;

namespace ListModeling.Core.Syntax
{
  /// <summary>One material a list declares, and what the look at the disk found for its file.</summary>
  public sealed class MaterialEntry
  {
    internal MaterialEntry(DocumentMaterial material)
    {
      Line = material.Line;
      Name = material.Name;
      File = material.File;
      FileLine = material.FileLine;
    }

    /// <summary>The line that first declared the material.</summary>
    public int Line { get; }
    public string Name { get; }
    /// <summary>The ".rmtl" file as written, without the quotes around it; null for a material described by values.</summary>
    public string File { get; }
    /// <summary>The line that names the file; 0 when there is none.</summary>
    public int FileLine { get; }
    /// <summary>The full path; null when there is no file, or it is relative and there is no folder to start from.</summary>
    public string Resolved { get; internal set; }
    /// <summary>Whether the file is there; null when it was not looked for.</summary>
    public bool? Found { get; internal set; }
  }

  /// <summary>
  /// One place a list sets a material: a part's "set-material" line, a setMaterial step or
  /// a "LayerMaterial" line. A line on a container is one entry for each part it reaches;
  /// a part that a repeated header or a group reference builds again is still one entry.
  /// </summary>
  public sealed class MaterialUse
  {
    internal MaterialUse(int line, string header, string name, bool onLayer, bool declared)
    {
      Line = line;
      Header = header;
      Name = name;
      OnLayer = onLayer;
      Declared = declared;
    }

    /// <summary>The line the material is named on.</summary>
    public int Line { get; }
    /// <summary>The name of the part's header.</summary>
    public string Header { get; }
    public string Name { get; }
    /// <summary>True for a LayerMaterial line, which sets a layer; false when objects are set.</summary>
    public bool OnLayer { get; }
    /// <summary>"layer" or "objects".</summary>
    public string On => OnLayer ? "layer" : "objects";
    /// <summary>True when the list declares a material of that name.</summary>
    public bool Declared { get; }
  }

  /// <summary>The materials of a list, where it sets them, and what the look at the disk found.</summary>
  public sealed class MaterialCheckResult
  {
    public List<MaterialEntry> Entries { get; } = new List<MaterialEntry>();
    public List<MaterialUse> Uses { get; } = new List<MaterialUse>();
    public List<Diagnostic> Diagnostics { get; } = new List<Diagnostic>();
  }

  /// <summary>
  /// Looks at the materials of a list, without Rhino: what it declares, where it sets them,
  /// and whether the material files it names are there. A path starts where an Import path
  /// starts. A file that is not there is an error; whether Rhino can load it shows when the
  /// list is run.
  /// </summary>
  public static class MaterialCheck
  {
    /// <summary>Every place a list sets a material, part by part in the order written.</summary>
    public static List<MaterialUse> Uses(ListDocument document)
    {
      var uses = new List<MaterialUse>();
      if (document == null)
        return uses;

      var seen = new HashSet<string>(StringComparer.Ordinal);
      void Add(Part part, int line, string name, bool onLayer)
      {
        if (string.IsNullOrEmpty(name))
          return;
        int written = part.DefinitionLine > 0 ? part.DefinitionLine : part.Line;
        if (seen.Add(written + "|" + line + "|" + onLayer + "|" + name.ToLowerInvariant()))
          uses.Add(new MaterialUse(line, part.Name, name, onLayer, document.Settings.FindMaterial(name) != null));
      }

      foreach (var part in document.AllParts)
      {
        Add(part, part.LayerMaterialLine, part.LayerMaterial, true);
        Add(part, part.MaterialLine, part.Material, false);
        foreach (var step in part.Steps)
          if (step.Kind == StepKind.SetMaterial)
            Add(part, step.Line, step.Material, false);
      }
      return uses;
    }

    /// <summary>
    /// Lists a list's materials and their uses, and looks for its material files.
    /// </summary>
    /// <param name="document">The parsed list.</param>
    /// <param name="baseFolder">Where relative paths start; null or empty when the list has no folder.</param>
    /// <param name="files">The disk.</param>
    public static MaterialCheckResult Check(ListDocument document, string baseFolder, IImportDisk files)
    {
      var result = new MaterialCheckResult();
      if (document == null)
        return result;
      result.Uses.AddRange(Uses(document));
      files = files ?? new ImportDisk();

      bool notChecked = false;
      foreach (var material in document.Settings.Materials)
      {
        var entry = new MaterialEntry(material);
        result.Entries.Add(entry);
        if (entry.File == null)
          continue;

        var resolved = ImportFiles.Resolve(entry.File, baseFolder);
        if (resolved == null)
        {
          if (string.IsNullOrWhiteSpace(baseFolder) && ImportFiles.IsRelative(entry.File))
            notChecked = true;
          else
          {
            entry.Found = false;
            result.Diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, entry.FileLine,
              $"Material '{entry.Name}': \"{entry.File}\" cannot be read as a path."));
          }
          continue;
        }

        entry.Resolved = resolved;
        entry.Found = files.FileExists(resolved);
        if (entry.Found == false)
          result.Diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, entry.FileLine, files.FolderExists(resolved)
            ? $"Material '{entry.Name}': \"{resolved}\" is a folder, not a file."
            : $"Material '{entry.Name}': \"{resolved}\" was not found."));
      }

      if (notChecked)
        result.Diagnostics.Add(new Diagnostic(DiagnosticLevel.Info, 0,
          "Relative material file paths were not checked: this list has no folder to start from."));
      return result;
    }
  }
}
