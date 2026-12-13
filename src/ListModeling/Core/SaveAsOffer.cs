using System;
using System.Collections.Generic;
using System.IO;
using ListModeling.Core.Runtime;
using ListModeling.Core.Syntax;
using Rhino;
using Rhino.Runtime;
using Rhino.UI;

namespace ListModeling.Core
{
  /// <summary>
  /// The model a list names with "FileName". After a run that a person started, when the
  /// open model is another file, the person is asked whether to run Save As, and the name
  /// is filled in for them. Nothing is offered to a script, and nothing after a run with
  /// errors: the model is then not what the list describes.
  /// </summary>
  public static class SaveAsOffer
  {
    const string Title = "List Modeling";
    const string ModelFilter = "Rhino 3D Models (*.3dm)|*.3dm||";

    /// <summary>
    /// Called right after a run is reported. Does nothing when the list names no model or
    /// the open model already is that file.
    /// </summary>
    /// <param name="doc">The document the list was run in.</param>
    /// <param name="report">The run's report, which carries the list's FileName.</param>
    /// <param name="listFolder">The folder of the list file, or null when the list came from somewhere else.</param>
    /// <param name="interactive">True when a person started the run and is there to answer.</param>
    public static void AfterRun(RhinoDoc doc, RunReport report, string listFolder, bool interactive)
    {
      if (doc == null || report == null || string.IsNullOrEmpty(report.FileName))
        return;

      var fileName = report.FileName;
      if (ModelFileName.SameModel(fileName, doc.Name, doc.Path))
        return;

      if (!Notifier.CanShowPopup(interactive))
      {
        RhinoApp.WriteLine(NotOfferedToAScript(fileName));
        return;
      }
      if (!report.Succeeded)
      {
        RhinoApp.WriteLine(NotOfferedAfterErrors(fileName));
        return;
      }

      // The Save As window with the name filled in is tried on Windows. Elsewhere the name
      // goes to the clipboard and Rhino's own Save As is started.
      bool fillIn = HostUtils.RunningOnWindows;
      var answer = Dialogs.ShowMessage(Question(doc, fileName, fillIn), Title, ShowMessageButton.YesNo, ShowMessageIcon.Question);
      if (answer != ShowMessageResult.Yes)
        return;

      if (fillIn)
        SaveThroughWindow(doc, fileName, listFolder);
      else
        SaveThroughClipboard(doc, fileName);
    }

    /// <summary>The line written when a list names a model and nobody is there to be asked.</summary>
    public static string NotOfferedToAScript(string fileName)
      => "List Modeling: the list names the model '" + fileName + "'. Save As is offered when a person runs the list.";

    /// <summary>The line written when a list names a model and its run had errors.</summary>
    public static string NotOfferedAfterErrors(string fileName)
      => "List Modeling: the list names the model '" + fileName + "'. Save As is not offered after a run with errors.";

    /// <summary>The text of the question: both models, what is asked, and what Yes will do.</summary>
    public static string Question(RhinoDoc doc, string fileName, bool fillIn)
    {
      var nl = Environment.NewLine;
      var open = string.IsNullOrEmpty(doc.Name)
        ? "The open model has not been saved yet."
        : "The open model is '" + doc.Name + "'.";
      var yes = fillIn
        ? "Yes opens the Save As window with the name filled in."
        : "Yes copies the name to the clipboard and starts Save As, so that you can paste it.";
      return "The list names the model '" + fileName + "'." + nl + open + nl + nl
        + "Run Save As now?" + nl + nl
        + yes + nl + "No leaves the model as it is.";
    }

    /// <summary>
    /// Saves the document under a new name the way Save As does: afterwards the document
    /// has that name and path, and a file that was there is replaced. ".3dm" is added when
    /// it is missing, and a missing folder is made. Says on the command line what happened.
    /// </summary>
    /// <returns>True when the file is there and the document has its path.</returns>
    public static bool SaveModelAs(RhinoDoc doc, string path)
    {
      if (doc == null || string.IsNullOrWhiteSpace(path))
      {
        RhinoApp.WriteLine("List Modeling: the model was not saved: no file name was given.");
        return false;
      }

      string full;
      try
      {
        var name = path.Trim().Trim('"').Trim();
        if (!name.EndsWith(ModelFileName.Extension, StringComparison.OrdinalIgnoreCase))
          name += ModelFileName.Extension;
        full = Path.GetFullPath(name);
        Directory.CreateDirectory(Path.GetDirectoryName(full));
      }
      catch (Exception ex)
      {
        RhinoApp.WriteLine("List Modeling: the model was not saved as " + path + ": " + ex.Message);
        return false;
      }

      // A document that already has this path is saved again; whether that worked shows in
      // its modified flag, since the file and the path were there before.
      bool sameFile = SamePath(doc.Path, full);

      // The scripted Save As is the save after which the document has the new name.
      // RhinoDoc.SaveAs writes a copy and leaves the document's name as it was.
      RhinoApp.RunScript(doc.RuntimeSerialNumber, "_-SaveAs \"" + full + "\"", false);

      bool saved = File.Exists(full) && SamePath(doc.Path, full) && (!sameFile || !doc.Modified);
      RhinoApp.WriteLine(saved
        ? "List Modeling: the model was saved as " + full
        : "List Modeling: the model was not saved as " + full);
      return saved;
    }

    // ---- The two routes -----------------------------------------------------------------

    static void SaveThroughWindow(RhinoDoc doc, string fileName, string listFolder)
    {
      string chosen;
      try
      {
        var dialog = new Rhino.UI.SaveFileDialog
        {
          Title = "Save As",
          Filter = ModelFilter,
          DefaultExt = "3dm",
          FileName = ModelFileName.LastPart(fileName),
        };
        var folder = StartFolder(doc, fileName, listFolder);
        if (folder != null)
          dialog.InitialDirectory = folder;

        if (!dialog.ShowSaveDialog())
        {
          RhinoApp.WriteLine("List Modeling: Save As was cancelled; the model is as it was.");
          return;
        }
        chosen = dialog.FileName;
      }
      catch (Exception ex)
      {
        // The window is the better route and not the only one.
        RhinoApp.WriteLine("List Modeling: the Save As window could not be opened with the name filled in (" + ex.Message + ").");
        SaveThroughClipboard(doc, fileName);
        return;
      }

      // The window has asked before a file is replaced, so the scripted save may replace it.
      SaveModelAs(doc, chosen);
    }

    static void SaveThroughClipboard(RhinoDoc doc, string fileName)
    {
      var name = ModelFileName.LastPart(fileName);
      bool copied;
      try
      {
        Eto.Forms.Clipboard.Instance.Text = name;
        copied = true;
      }
      catch (Exception)
      {
        copied = false;
      }
      RhinoApp.WriteLine(copied
        ? "List Modeling: the name '" + name + "' is on the clipboard. Paste it into the Save As window."
        : "List Modeling: the name could not be copied. Type '" + name + "' into the Save As window.");
      RhinoApp.RunScript(doc.RuntimeSerialNumber, "_SaveAs", false);
    }

    /// <summary>
    /// The folder the Save As window opens in: the first of these that exists. The folder a
    /// full path names; the open model's folder, with a relative folder of the name under
    /// it; the list file's folder, the same way; then those two folders by themselves.
    /// Null leaves the choice to the window.
    /// </summary>
    static string StartFolder(RhinoDoc doc, string fileName, string listFolder)
    {
      var candidates = new List<string>();
      var folderPart = ModelFileName.FolderPart(fileName);

      if (ModelFileName.IsFullPath(fileName))
      {
        candidates.Add(folderPart);
      }
      else
      {
        var modelFolder = string.IsNullOrEmpty(doc.Path) ? null : Path.GetDirectoryName(doc.Path);
        var folders = new[] { modelFolder, listFolder };
        foreach (var folder in folders)
          if (!string.IsNullOrEmpty(folder))
            candidates.Add(Path.Combine(folder, folderPart));
        if (folderPart.Length > 0)
          foreach (var folder in folders)
            if (!string.IsNullOrEmpty(folder))
              candidates.Add(folder);
      }

      foreach (var candidate in candidates)
      {
        try
        {
          if (!string.IsNullOrEmpty(candidate) && Directory.Exists(candidate))
            return Path.GetFullPath(candidate);
        }
        catch (Exception)
        {
          // A folder that cannot be read as a path is not a place to start in.
        }
      }
      return null;
    }

    static bool SamePath(string first, string second)
    {
      if (string.IsNullOrEmpty(first) || string.IsNullOrEmpty(second))
        return false;
      try
      {
        return string.Equals(Path.GetFullPath(first), Path.GetFullPath(second), StringComparison.OrdinalIgnoreCase);
      }
      catch (Exception)
      {
        return string.Equals(first, second, StringComparison.OrdinalIgnoreCase);
      }
    }
  }
}
