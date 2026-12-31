using System;
using System.Collections.Generic;
using System.Text;
using ListModeling.Core.Syntax;

namespace ListModeling.Core.Runtime
{
  /// <summary>What a run produced and what went wrong along the way.</summary>
  public sealed class RunReport
  {
    public RunReport(string source)
    {
      Source = string.IsNullOrWhiteSpace(source) ? "list" : source;
    }

    /// <summary>File name or label of the list that was run.</summary>
    public string Source { get; }

    /// <summary>
    /// The Rhino model the list names in its document block ("FileName"), ending in ".3dm";
    /// null when it names none. The run itself saves nothing: see SaveAsOffer.
    /// </summary>
    public string FileName { get; set; }

    /// <summary>
    /// Every object the run added to the document that is still there when it ends. An
    /// object the run made and then removed (a construction curve, a cutter used by a step,
    /// a curve that became a solid) is taken out again, so this is what a person sees.
    /// </summary>
    public List<Guid> CreatedIds { get; } = new List<Guid>();

    /// <summary>
    /// The solids that came out of extrude and union actions (after any subtraction).
    /// The Steps route selects these before handing off to Rhino's own BooleanDifference.
    /// </summary>
    public List<Guid> BaseIds { get; } = new List<Guid>();

    /// <summary>
    /// Objects that were in the model before the run and that the run changed: edited in
    /// place through a select part or a step, moved to another layer, or removed. An object
    /// the same run created is never counted as changed. Each object is listed once.
    /// </summary>
    public List<Guid> ModifiedIds { get; } = new List<Guid>();

    /// <summary>True for a list that declares or sets a material. Only then does the summary speak of materials.</summary>
    public bool HasMaterials { get; set; }

    /// <summary>Materials the run made, from values or from a file.</summary>
    public int MaterialsMade { get; set; }

    /// <summary>Materials the run used that were in the model already.</summary>
    public int MaterialsFound { get; set; }

    public List<string> Messages { get; } = new List<string>();
    public List<string> Warnings { get; } = new List<string>();
    public List<string> Errors { get; } = new List<string>();

    public int ObjectsAdded => CreatedIds.Count;
    public int ObjectsModified => ModifiedIds.Count;
    public bool Succeeded => Errors.Count == 0;

    public void AddDiagnostics(IEnumerable<Diagnostic> diagnostics)
    {
      foreach (var d in diagnostics)
      {
        switch (d.Level)
        {
          case DiagnosticLevel.Error: Errors.Add(d.ToString()); break;
          case DiagnosticLevel.Warning: Warnings.Add(d.ToString()); break;
          default: Messages.Add(d.ToString()); break;
        }
      }
    }

    /// <summary>Short status line for the command history.</summary>
    public string StatusLine()
      => $"List Modeling: {Source}: {ObjectsAdded} object(s) added{(ObjectsModified > 0 ? $", {ObjectsModified} changed" : "")}, {Warnings.Count} warning(s), {Errors.Count} error(s).";

    /// <summary>Multi-line text for the completion popup.</summary>
    public string Summary()
    {
      var sb = new StringBuilder();
      sb.AppendLine($"Source: {Source}");
      sb.AppendLine($"Objects added: {ObjectsAdded}");
      if (ObjectsModified > 0)
        sb.AppendLine($"Objects changed: {ObjectsModified}");
      if (HasMaterials)
      {
        sb.AppendLine($"Materials made: {MaterialsMade}");
        if (MaterialsFound > 0)
          sb.AppendLine($"Materials already in the model: {MaterialsFound}");
      }
      if (Warnings.Count > 0)
      {
        sb.AppendLine();
        sb.AppendLine("Warnings:");
        foreach (var w in Warnings)
          sb.AppendLine("  " + w);
      }
      if (Errors.Count > 0)
      {
        sb.AppendLine();
        sb.AppendLine("Errors:");
        foreach (var e in Errors)
          sb.AppendLine("  " + e);
      }
      return sb.ToString().TrimEnd();
    }
  }
}
