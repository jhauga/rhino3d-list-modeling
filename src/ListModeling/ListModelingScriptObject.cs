using System.Linq;
using System.Runtime.InteropServices;
using ListModeling.Core;
using ListModeling.Core.Generate;
using ListModeling.Core.Runtime;
using Rhino;

namespace ListModeling
{
  /// <summary>
  /// The scripting surface returned by PlugIn.GetPlugInObject. Reachable from Python as
  /// rs.GetPlugInObject("ListModeling") and from other plugins through
  /// Rhino.PlugIns.PlugIn.Find(id).GetPlugInObject(). Every method works on the active
  /// document, reports to the command line, and never shows a dialog.
  /// </summary>
  [ComVisible(true)]
  public class ListModelingScriptObject
  {
    /// <summary>Plugin version, for callers that want to check compatibility.</summary>
    public string Version => typeof(ListModelingScriptObject).Assembly
      .GetCustomAttributes(typeof(System.Reflection.AssemblyInformationalVersionAttribute), false)
      .OfType<System.Reflection.AssemblyInformationalVersionAttribute>()
      .Select(a => a.InformationalVersion)
      .FirstOrDefault() ?? "0.0.0";

    /// <summary>Summary of the most recent run, for callers that want details after a false return.</summary>
    public string LastSummary { get; private set; } = string.Empty;

    /// <summary>
    /// The model the list of the most recent run names with "FileName" in its document
    /// block, ending in ".3dm"; an empty string when it names none. A run through this
    /// object saves nothing by itself: a caller that wants the model saved calls SaveModelAs.
    /// </summary>
    public string LastFileName { get; private set; } = string.Empty;

    /// <summary>
    /// Suppresses the completion popup, including the one the panel's own buttons show.
    /// A caller running List Modeling in the background sets this, does its work, and
    /// clears it again. The methods on this object never show a popup either way.
    /// </summary>
    public bool SuppressPopups
    {
      get { return Notifier.SuppressPopups; }
      set { Notifier.SuppressPopups = value; }
    }

    /// <summary>Parses and runs a list file (.txt or .md). Returns true when no errors occurred.</summary>
    public bool RunFile(string path)
    {
      var doc = RhinoDoc.ActiveDoc;
      if (doc == null)
        return false;
      return Finish(doc, ListRunner.RunFile(doc, path));
    }

    /// <summary>Parses and runs list text directly. Returns true when no errors occurred.</summary>
    public bool RunText(string text)
    {
      var doc = RhinoDoc.ActiveDoc;
      if (doc == null)
        return false;
      return Finish(doc, ListRunner.RunText(doc, text, "script text"));
    }

    /// <summary>
    /// Saves the active document under a new name, as Save As does: afterwards the document
    /// has that name and path. ".3dm" is added when it is missing, a missing folder is made,
    /// and a file that is there is replaced without a question. Give a full path. Returns
    /// true when the file is there and the document has its path.
    /// </summary>
    public bool SaveModelAs(string path)
    {
      var doc = RhinoDoc.ActiveDoc;
      if (doc == null)
        return false;
      return SaveAsOffer.SaveModelAs(doc, path);
    }

    /// <summary>Describes the current selection as list text; empty when nothing is selected.</summary>
    public string GenerateFromSelection()
    {
      var doc = RhinoDoc.ActiveDoc;
      if (doc == null)
        return string.Empty;
      var selected = doc.Objects.GetSelectedObjects(false, false).ToList();
      return selected.Count == 0 ? string.Empty : SelectionListGenerator.GenerateText(doc, selected);
    }

    /// <summary>The embedded list text stored with the active document.</summary>
    public string GetEmbeddedList()
    {
      var doc = RhinoDoc.ActiveDoc;
      return doc == null ? string.Empty : ListStore.GetText(doc.RuntimeSerialNumber);
    }

    /// <summary>Replaces the embedded list text of the active document; an open panel refreshes.</summary>
    public void SetEmbeddedList(string text)
    {
      var doc = RhinoDoc.ActiveDoc;
      if (doc != null)
        ListStore.ReplaceText(doc.RuntimeSerialNumber, text);
    }

    bool Finish(RhinoDoc doc, RunReport report)
    {
      LastSummary = report.Summary();
      LastFileName = report.FileName ?? string.Empty;
      Notifier.Complete(report, showPopup: false);
      // Never a question here. When the list names a model, one line says that Save As is
      // offered to a person.
      SaveAsOffer.AfterRun(doc, report, null, interactive: false);
      return report.Succeeded;
    }
  }
}
