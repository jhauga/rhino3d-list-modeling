using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Xml;
using ListModeling.Core.Syntax;
using Rhino.Display;
using Rhino.DocObjects;
using Rhino.Render;
using Rhino.Render.ParameterNames;

namespace ListModeling.Core.Runtime
{
  /// <summary>
  /// Render materials: the materials a list declares in its "# Document" block are made
  /// before anything is built, and three lines set them.
  ///
  ///   materials        a Physically Based material from the values written, or a material
  ///                    loaded from a ".rmtl" file and given the list's name
  ///   set-material     on a part: the material of every object the part adds
  ///                    in a sequence: a step, the material of every selected object
  ///   LayerMaterial    the material of the layer the header's LayerName names
  ///
  /// A material is found by its name, without regard to case. One that is in the model
  /// already is not made again: written values are set on it again, and a bare name or a
  /// file leaves it as it is. A material that is not in the model when it is set is an
  /// error line, and what was to get it is built without it.
  ///
  /// Nothing here may open a window: a list is often run with nobody there to close one.
  /// A file is loaded and set by the calls below, never by RenderMaterial's own "import
  /// and assign" call, which waits for a person. And Rhino shows an error box for a file
  /// it cannot load, so a file is read here first (see MaterialFileProblem) and given to
  /// Rhino only when it is a material file.
  /// </summary>
  public sealed partial class ListRunner
  {
    /// <summary>
    /// The materials this run has made or found, by name. Rhino allows several materials
    /// with one name, so a name is looked up through FindMaterial and nowhere else.
    /// </summary>
    readonly Dictionary<string, RenderMaterial> _materials = new Dictionary<string, RenderMaterial>(StringComparer.OrdinalIgnoreCase);

    /// <summary>The material each layer was given in this run, by layer index: its name and the line that gave it.</summary>
    readonly Dictionary<int, KeyValuePair<string, int>> _layerMaterials = new Dictionary<int, KeyValuePair<string, int>>();

    /// <summary>What was said once about a material in this run, so a line that reaches many parts is told once.</summary>
    readonly HashSet<string> _materialsTold = new HashSet<string>(StringComparer.Ordinal);

    const string DeclareIt = "Declare it under 'materials' in the '# Document' block.";

    /// <summary>The name Rhino gives a value of MaterialValue.Table on a Physically Based material; null for a key the table does not hold.</summary>
    static string ParameterName(string key)
    {
      switch (key)
      {
        case "color": return PhysicallyBased.BaseColor;
        case "metallic": return PhysicallyBased.Metallic;
        case "roughness": return PhysicallyBased.Roughness;
        case "opacity": return PhysicallyBased.Opacity;
        case "ior": return PhysicallyBased.OpacityIor;
        case "clearcoat": return PhysicallyBased.Clearcoat;
        case "emission": return PhysicallyBased.Emission;
        default: return null;
      }
    }

    /// <summary>
    /// The material of a name in the model; null when there is none. Of several with one
    /// name the first is used, and one warning says so.
    /// </summary>
    RenderMaterial FindMaterial(string name, RunReport report)
    {
      var key = (name ?? string.Empty).Trim();
      if (key.Length == 0)
        return null;
      if (_materials.TryGetValue(key, out var known))
        return known;

      RenderMaterial found = null;
      int count = 0;
      foreach (var candidate in _doc.RenderMaterials)
      {
        if (!DocumentMaterial.SameName(candidate.Name, key))
          continue;
        count++;
        if (found == null)
          found = candidate;
      }
      if (found == null)
        return null;

      if (count > 1)
        report.Warnings.Add($"{count} materials in the model are named '{found.Name}'; the first is used.");
      _materials[key] = found;
      report.MaterialsFound++;
      return found;
    }

    /// <summary>The materials the document block declares, in the order written.</summary>
    void BuildDeclaredMaterials(DocumentSettings settings, RunReport report)
    {
      foreach (var declared in settings.Materials)
      {
        string label = $"Material '{declared.Name}' (line {declared.Line})";
        var found = FindMaterial(declared.Name, report);
        if (found != null)
        {
          // A file is never loaded twice, and a bare name asks for nothing.
          if (declared.File != null || !declared.HasValues)
            report.Messages.Add($"{label} is in the model already; it is left as it is.");
          else if (found.TypeId != ContentUuids.PhysicallyBasedMaterialType)
            report.Warnings.Add($"{label} is in the model and is not a Physically Based material; it is left as it is, and the values written for it are not set.");
          else
            SetValues(found, declared, null, label, report);
          continue;
        }

        RenderMaterial made;
        if (declared.File != null)
        {
          made = LoadMaterial(declared, label, report);
          if (made == null)
            continue;
        }
        else
        {
          made = RenderContent.Create(_doc, ContentUuids.PhysicallyBasedMaterialType) as RenderMaterial;
          if (made == null)
          {
            report.Errors.Add($"{label}: Rhino could not make the material.");
            continue;
          }
          SetValues(made, declared, declared.Name, label, report);
        }
        _materials[declared.Name.Trim()] = made;
        report.MaterialsMade++;
      }
    }

    /// <summary>
    /// Sets the written values of a material, and its name when one is given. A value that
    /// is not written keeps what the material has. Rhino checks no value it is given, so
    /// it refuses only a value the material's type does not have.
    /// </summary>
    static void SetValues(RenderMaterial material, DocumentMaterial declared, string name, string label, RunReport report)
    {
      material.BeginChange(RenderContent.ChangeContexts.Program);
      try
      {
        if (name != null)
          material.Name = name;
        foreach (var value in MaterialValue.Table)
        {
          object written = null;
          if (!value.IsColor)
          {
            if (declared.Numbers.TryGetValue(value.Key, out double number))
              written = number;
          }
          else if (declared.Colors.TryGetValue(value.Key, out var text) && ColorParser.TryParse(text, out Color color))
            written = new Color4f(color);

          if (written != null && !material.SetParameter(ParameterName(value.Key), written))
            report.Warnings.Add($"{label}: Rhino refused the value of '{value.Key}'.");
        }
      }
      finally
      {
        material.EndChange();
      }
    }

    /// <summary>
    /// Loads the material of a ".rmtl" file into the model under the list's name; a loaded
    /// material comes named after its file. The path starts where Import paths start.
    /// Null with an error line when the file is not there or gives no material.
    /// </summary>
    RenderMaterial LoadMaterial(DocumentMaterial declared, string label, RunReport report)
    {
      string path = ImportFiles.Resolve(declared.File, ImportBaseFolder());
      if (path == null)
      {
        report.Errors.Add(ImportFiles.IsRelative(declared.File)
          ? $"{label}: \"{declared.File}\" is a relative path, and this list has no file to start from. Write the full path, run the list from a file, or save the model first."
          : $"{label}: \"{declared.File}\" cannot be read as a path.");
        return null;
      }
      if (!File.Exists(path))
      {
        report.Errors.Add(Directory.Exists(path)
          ? $"{label}: \"{path}\" is a folder, not a file."
          : $"{label}: \"{path}\" was not found.");
        return null;
      }

      string problem = MaterialFileProblem(path);
      if (problem != null)
      {
        report.Errors.Add($"{label}: \"{path}\" {problem}.");
        return null;
      }

      RenderMaterial loaded;
      try
      {
        loaded = RenderContent.LoadFromFile(path) as RenderMaterial;
      }
      catch (Exception error)
      {
        report.Errors.Add($"{label}: \"{path}\" could not be loaded: {error.Message}");
        return null;
      }
      if (loaded == null)
      {
        report.Errors.Add($"{label}: \"{path}\" holds no material that can be loaded.");
        return null;
      }

      loaded.BeginChange(RenderContent.ChangeContexts.Program);
      loaded.Name = declared.Name;
      loaded.EndChange();
      if (!_doc.RenderMaterials.Add(loaded))
      {
        report.Errors.Add($"{label}: Rhino refused the material of \"{path}\".");
        return null;
      }
      return loaded;
    }

    /// <summary>
    /// Why a file is not given to Rhino as a material file; null when it is. Rhino shows
    /// an error box for a file it cannot load, and waits for a person to close it. A
    /// material file is XML: its "xml" element holds a "material" whose "type-id" is a
    /// type this Rhino has. Reading the file to its end shows it is whole.
    /// </summary>
    static string MaterialFileProblem(string path)
    {
      bool material = false;
      Guid type = Guid.Empty;
      try
      {
        var settings = new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null, CheckCharacters = false };
        using (var reader = XmlReader.Create(path, settings))
        {
          reader.MoveToContent();
          if (reader.Name != "xml")
            return "is not a material file";
          while (reader.Read())
          {
            if (material || reader.NodeType != XmlNodeType.Element || reader.Depth != 1 || reader.Name != "material")
              continue;
            material = true;
            Guid.TryParse(reader.GetAttribute("type-id"), out type);
          }
        }
      }
      catch (Exception error) when (error is XmlException || error is IOException || error is UnauthorizedAccessException)
      {
        return "is not a material file";
      }
      if (!material)
        return "holds no material";

      var available = RenderContentType.GetAllAvailableTypes() ?? new RenderContentType[0];
      bool known = available.Length == 0;
      foreach (var one in available)
      {
        known |= one.Id == type;
        one.Dispose();
      }
      return known ? null : "holds a material of a type this Rhino does not have";
    }

    // ---- set-material ---------------------------------------------------------------

    /// <summary>
    /// The material a part's objects get; null when it names none, and null with one error
    /// line for the part when the material is not in the model. The part is still built.
    /// </summary>
    RenderMaterial PartMaterial(Part part, RunReport report)
    {
      if (part.Material == null)
        return null;
      var material = FindMaterial(part.Material, report);
      if (material == null && _materialsTold.Add($"part|{part.Line}|{part.MaterialLine}"))
        report.Errors.Add($"Part '{part.DisplayName}' (line {part.Line}): material '{part.Material}' (set-material, line {part.MaterialLine}) is not in the model; the part is built without it. {DeclareIt}");
      return material;
    }

    /// <summary>The attributes of an object a part adds: its layer, its name and its material.</summary>
    ObjectAttributes Attributes(Part part, int layerIndex, RunReport report)
    {
      var attributes = new ObjectAttributes { LayerIndex = layerIndex, Name = part.Name };
      var material = PartMaterial(part, report);
      if (material != null)
        attributes.RenderMaterial = material;
      return attributes;
    }

    /// <summary>
    /// Gives an object that is in the model a material of its own. An object that has it
    /// already is passed over. False when Rhino refuses.
    /// </summary>
    bool GiveMaterial(Guid id, RenderMaterial material, RunReport report)
    {
      var obj = _doc.Objects.FindId(id);
      if (obj == null)
        return false;
      if (obj.Attributes.MaterialSource == ObjectMaterialSource.MaterialFromObject && obj.RenderMaterial?.Id == material.Id)
        return true;
      var attributes = obj.Attributes.Duplicate();
      attributes.RenderMaterial = material;
      if (!_doc.Objects.ModifyAttributes(obj, attributes, true))
        return false;
      Changed(report, id);
      return true;
    }

    /// <summary>The step: every selected object, of any kind, gets the material. The selection stays as it is.</summary>
    string SetMaterialStep(Step step, RunReport report)
    {
      var ids = SelectedObjects();
      if (ids.Count == 0)
        return NothingSelected(step.Kind);
      var material = FindMaterial(step.Material, report);
      if (material == null)
        return $"material '{step.Material}' is not in the model, so 'setMaterial' set nothing; declare it under 'materials' in the '# Document' block";

      foreach (var id in ids)
        if (!GiveMaterial(id, material, report))
          return $"Rhino refused to set the material of '{ObjectLabel(id)}'";
      return null;
    }

    // ---- LayerMaterial --------------------------------------------------------------

    /// <summary>
    /// Gives the layer a header names the material its LayerMaterial names, also when the
    /// layer was there before the run. The layer that happens to be current is never given
    /// one: the parser drops a LayerMaterial without a LayerName, and a layer that could
    /// not be made is not found here. Of two materials for one layer the one written later
    /// in the list is used, with one warning. A material that is not in the model is one
    /// error line for the layer, however many parts are on it.
    /// </summary>
    void SetLayerMaterial(Part part, RunReport report)
    {
      if (part.LayerMaterial == null)
        return;
      int index = FindLayer(part.LayerName);
      if (index < 0)
        return;

      if (_layerMaterials.TryGetValue(index, out var given))
      {
        if (DocumentMaterial.SameName(given.Key, part.LayerMaterial))
          return;
        bool later = part.LayerMaterialLine >= given.Value;
        var first = later ? given : new KeyValuePair<string, int>(part.LayerMaterial, part.LayerMaterialLine);
        var second = later ? new KeyValuePair<string, int>(part.LayerMaterial, part.LayerMaterialLine) : given;
        if (_materialsTold.Add($"layer|{index}|{first.Value}|{second.Value}"))
          report.Warnings.Add($"Layer '{part.LayerName}' is given material '{first.Key}' on line {first.Value} and '{second.Key}' on line {second.Value}; the later one is used.");
        if (!later)
          return;
      }
      _layerMaterials[index] = new KeyValuePair<string, int>(part.LayerMaterial, part.LayerMaterialLine);

      var material = FindMaterial(part.LayerMaterial, report);
      if (material == null)
      {
        report.Errors.Add($"LayerMaterial (line {part.LayerMaterialLine}): material '{part.LayerMaterial}' is not in the model; layer '{part.LayerName}' keeps the material it has. {DeclareIt}");
        return;
      }
      var layer = _doc.Layers[index];
      if (layer.RenderMaterial?.Id != material.Id)
        layer.RenderMaterial = material;
    }
  }
}
