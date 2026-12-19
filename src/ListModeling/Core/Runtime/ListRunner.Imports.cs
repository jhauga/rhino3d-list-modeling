using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using ListModeling.Core.Syntax;
using Rhino;
using Rhino.DocObjects;
using Rhino.Geometry;

namespace ListModeling.Core.Runtime
{
  /// <summary>
  /// Imports: a part whose lines hold "Import" brings a file into the model as a block
  /// and places one instance of it at each of its places.
  ///
  ///   a Rhino model (.3dm)      a block linked to the file
  ///   a mesh (.stl, .obj)       an embedded block, read by MeshFile when the list runs
  ///   a STEP file (.step, .stp) an embedded block, read by Rhino when the list runs
  ///   a list (.md, .txt)        an embedded block of what the list builds
  ///
  /// The place is the point a profile with the same orientation and position lines would
  /// be centered on. The center of the box around the block's visible solids, surfaces
  /// and meshes lands on it. The orientation turns the file, never mirrors it: the file's
  /// own Z axis is laid along the depth axis and its X axis along the width axis. Rotation
  /// then spins it about the depth axis through the place.
  ///
  /// A block is named after its file, and its description says which file it is for. A
  /// block an earlier run made for the same file is brought up to date and used again,
  /// so running a list twice does not pile up blocks. A block of that name that is not
  /// this file's is left alone, and the new one gets a number after its name.
  ///
  /// Nothing here may open a window: a list is often run with nobody there to close one.
  /// A model is checked before Rhino is asked to link it, and a mesh is never given to
  /// Rhino's own readers.
  /// </summary>
  public sealed partial class ListRunner
  {
    /// <summary>
    /// Where the relative Import paths of the list start: the folder of the list file.
    /// Null or empty for a list that has no folder of its own (text, the panel's embedded
    /// list); the folder of the open model is used then, when the model has been saved.
    /// </summary>
    public string BaseFolder { get; set; }

    /// <summary>How the description of a block starts when an Import line made it.</summary>
    const string ImportDescription = "List Modeling import: ";

    /// <summary>A block made for a file, and the box its center is taken from.</summary>
    sealed class ImportedBlock
    {
      public int Index;
      /// <summary>The box around the block's visible shapes, in the block's own coordinates and the model's units.</summary>
      public BoundingBox Box;
    }

    /// <summary>The blocks made or brought up to date in this run, by their description, so a file is read once.</summary>
    Dictionary<string, ImportedBlock> _importedBlocks = new Dictionary<string, ImportedBlock>(StringComparer.OrdinalIgnoreCase);

    /// <summary>Files that could not be imported in this run, by the same key, with what was wrong.</summary>
    Dictionary<string, string> _importProblems = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

    /// <summary>
    /// The files of the lists this run is inside, outermost first and its own last. A list
    /// run as text has no file and is not in it. A run inside another shares the chain.
    /// </summary>
    List<string> _importChain = new List<string>();

    /// <summary>How deep this list is: 1 for the list that was run, 2 for a list it imports, and so on.</summary>
    int _importDepth = 1;

    /// <summary>Names the file the list was read from, so a list that would import itself is found.</summary>
    void StartImportChain(string listPath)
    {
      var full = ImportFiles.Resolve(listPath, null);
      if (full != null)
        _importChain.Add(full);
    }

    // ---- One import part ---------------------------------------------------------

    /// <summary>
    /// Places the file a part imports: one block instance for each of the part's places,
    /// on the part's layer, named after its header and owned as any object a part adds.
    /// </summary>
    void PlaceImport(Part part, RunReport report, Dictionary<string, List<Guid>> groups)
    {
      // The parser's error is in the report already.
      if (part.HasError)
        return;
      var kind = ImportFiles.KindOf(part.ImportPath);
      if (!kind.HasValue)
        return;

      string label = $"Part '{part.DisplayName}' (line {part.Line})";
      string fileName = ImportFiles.FileName(part.ImportPath);
      string path = ImportedFile(part, label, report);
      if (path == null)
        return;

      int layer = ResolveLayer(part, report);
      var block = BlockFor(kind.Value, path, fileName, layer, report, out string problem);
      if (block == null)
      {
        // Without a sentence of its own, the errors of the imported list said it all.
        if (problem != null)
          report.Errors.Add($"{label}: {problem}");
        return;
      }

      int placed = 0;
      var place = Point3d.Origin;
      foreach (var copy in CopiesOf(part))
      {
        var transform = ImportTransform(copy, block.Box.Center, out place);
        var attributes = new ObjectAttributes { LayerIndex = layer, Name = part.Name };
        var id = _doc.Objects.AddInstanceObject(block.Index, transform, attributes);
        if (id == Guid.Empty)
        {
          report.Errors.Add($"{label}: Rhino refused the block instance of \"{fileName}\".");
          continue;
        }
        Created(report, id, false);
        Own(part, id);
        Remember(groups, part, id);
        placed++;
      }
      if (placed == 0)
        return;

      var size = block.Box.Diagonal;
      string sizeText = $"{Invariant(size.X)} x {Invariant(size.Y)} x {Invariant(size.Z)}";
      report.Messages.Add(placed == 1
        ? $"Imported {fileName}: {sizeText}, center at {Invariant(place.X)}, {Invariant(place.Y)}, {Invariant(place.Z)}."
        : $"Imported {fileName}: {sizeText}, at {placed} places.");
    }

    /// <summary>The full path of the file a part imports, or null with an error when it is not there.</summary>
    string ImportedFile(Part part, string label, RunReport report)
    {
      string path = ImportFiles.Resolve(part.ImportPath, ImportBaseFolder());
      if (path == null)
      {
        report.Errors.Add(ImportFiles.IsRelative(part.ImportPath)
          ? $"{label}: Import: \"{part.ImportPath}\" is a relative path, and this list has no file to start from. Write the full path, run the list from a file, or save the model first."
          : $"{label}: Import: \"{part.ImportPath}\" cannot be read as a path.");
        return null;
      }
      if (!File.Exists(path))
      {
        report.Errors.Add(Directory.Exists(path)
          ? $"{label}: Import: \"{path}\" is a folder, not a file."
          : $"{label}: Import: \"{path}\" was not found.");
        return null;
      }
      return path;
    }

    /// <summary>
    /// Whether Rhino can read a model, by the version its file says; null when it can, else
    /// why not. Rhino opens a window for a model it cannot read, quiet or not, and a list
    /// is often run with nobody there to close it.
    /// </summary>
    static string ModelProblem(string path, string fileName)
    {
      int version = Rhino.FileIO.File3dm.ReadArchiveVersion(path);
      if (version <= 0)
        return $"Import: \"{fileName}\" is not a Rhino model that can be read.";
      if (version / 10 > RhinoApp.ExeVersion)
        return $"Import: \"{fileName}\" was saved by Rhino {version / 10}. This is Rhino {RhinoApp.ExeVersion}, which cannot read it.";
      return null;
    }

    // ---- An import read as solids ----------------------------------------------------

    /// <summary>
    /// An import read as solids: the visible closed solids of a Rhino model (breps and
    /// extrusions), read from the file with no block and no link, scaled from the file's
    /// units to the model's, and placed as an import is, by the center of the box around
    /// them. They become kept solids of the element, so its subtract and union parts cut
    /// and join them, and they are added on the part's layer, named after its header.
    /// What the file holds besides closed solids is left out, with a warning.
    /// </summary>
    List<Built> ImportSolids(Part part, RunReport report)
    {
      var built = new List<Built>();
      if (part.HasError)
        return built;

      string label = $"Part '{part.DisplayName}' (line {part.Line})";
      string fileName = ImportFiles.FileName(part.ImportPath);
      string path = ImportedFile(part, label, report);
      if (path == null)
        return built;
      var problem = ModelProblem(path, fileName);
      if (problem != null)
      {
        report.Errors.Add($"{label}: {problem}");
        return built;
      }

      var solids = new List<Brep>();
      int leftOut = 0;
      try
      {
        using (var file = Rhino.FileIO.File3dm.Read(path))
        {
          if (file == null)
          {
            report.Errors.Add($"{label}: Import: \"{fileName}\" could not be read.");
            return built;
          }
          double scale = RhinoMath.UnitScale(file.Settings.ModelUnitSystem, _doc.ModelUnitSystem);
          foreach (var item in file.Objects)
          {
            var attributes = item.Attributes;
            if (!attributes.Visible || attributes.Mode == ObjectMode.Hidden || attributes.Mode == ObjectMode.InstanceDefinitionObject)
              continue;
            var layer = file.AllLayers.FindIndex(attributes.LayerIndex);
            if (layer != null && !layer.IsVisible)
              continue;

            var brep = item.Geometry is Extrusion extrusion ? extrusion.ToBrep(true) : (item.Geometry as Brep)?.DuplicateBrep();
            if (brep == null || !brep.IsSolid)
            {
              leftOut++;
              continue;
            }
            if (Math.Abs(scale - 1) > 1e-12)
              brep.Transform(Transform.Scale(Point3d.Origin, scale));
            solids.Add(brep);
          }
        }
      }
      catch (Exception error) when (error is IOException || error is UnauthorizedAccessException)
      {
        report.Errors.Add($"{label}: Import: \"{fileName}\" could not be read: {error.Message}");
        return built;
      }

      if (solids.Count == 0)
      {
        report.Errors.Add($"{label}: Import: \"{fileName}\" holds no closed solid to read.");
        return built;
      }
      if (leftOut > 0)
        report.Warnings.Add($"{label}: {leftOut} {(leftOut == 1 ? "object" : "objects")} of \"{fileName}\" {(leftOut == 1 ? "is not a closed solid and was" : "are not closed solids and were")} left out.");

      var box = BoundingBox.Empty;
      foreach (var solid in solids)
        box.Union(solid.GetBoundingBox(true));
      var transform = ImportTransform(part, box.Center, out var place);
      int layerIndex = ResolveLayer(part, report);
      foreach (var solid in solids)
      {
        solid.Transform(transform);
        built.Add(new Built
        {
          Part = part,
          Plane = Plane.WorldXY,
          DepthDirection = Vector3d.Zero,
          Solid = solid,
          LayerIndex = layerIndex,
          CanExtend = false,
        });
      }

      var size = box.Diagonal;
      report.Messages.Add($"Imported {fileName} as {solids.Count} {(solids.Count == 1 ? "solid" : "solids")}: {Invariant(size.X)} x {Invariant(size.Y)} x {Invariant(size.Z)}, center at {Invariant(place.X)}, {Invariant(place.Y)}, {Invariant(place.Z)}.");
      return built;
    }

    /// <summary>The folder relative Import paths start at: the list's own, or the saved model's; null when there is neither.</summary>
    string ImportBaseFolder()
    {
      if (!string.IsNullOrWhiteSpace(BaseFolder))
        return BaseFolder;
      try
      {
        var model = _doc.Path;
        return string.IsNullOrWhiteSpace(model) ? null : Path.GetDirectoryName(model);
      }
      catch (ArgumentException)
      {
        return null;
      }
    }

    /// <summary>
    /// Where an instance goes: the center of the block is moved to the origin, the file is
    /// turned to the part's orientation, spun by its rotation about the depth axis, and
    /// moved to the place.
    /// </summary>
    Transform ImportTransform(Part part, Point3d center, out Point3d place)
    {
      PartGeometry.Frame(part.Orientation, out var width, out _, out var depth);
      place = PartGeometry.ProfilePlane(part.Orientation, ToModel(part.PositionA), ToModel(part.PositionB), ToModel(part.Offset)).Origin;

      // The file's X, Y and Z go to the width axis, the cross of depth and width, and the
      // depth axis. A profile's own axis map would mirror the file in three of six cases.
      var side = Vector3d.CrossProduct(depth, width);
      var turn = Transform.Identity;
      turn.M00 = width.X; turn.M10 = width.Y; turn.M20 = width.Z;
      turn.M01 = side.X; turn.M11 = side.Y; turn.M21 = side.Z;
      turn.M02 = depth.X; turn.M12 = depth.Y; turn.M22 = depth.Z;

      var spin = Transform.Identity;
      double degrees = part.Rotation ?? 0;
      if (degrees != 0)
        spin = Transform.Rotation(RhinoMath.ToRadians(degrees), depth, Point3d.Origin);

      return Transform.Translation(place - Point3d.Origin) * spin * turn * Transform.Translation(Point3d.Origin - center);
    }

    // ---- The block of a file -------------------------------------------------------

    /// <summary>
    /// The block for a file, made or brought up to date once in a run. Null when the file
    /// cannot be imported; problem then says why, as a sentence.
    /// </summary>
    ImportedBlock BlockFor(ImportKind kind, string path, string fileName, int layer, RunReport report, out string problem)
    {
      // A mesh file has no unit, so the unit it is read in is part of what the block is.
      string description = ImportDescription + path + (kind == ImportKind.Mesh ? " (" + MeshUnitText() + ")" : string.Empty);
      if (_importedBlocks.TryGetValue(description, out var known))
      {
        problem = null;
        return known;
      }
      if (_importProblems.TryGetValue(description, out problem))
        return null;

      ImportedBlock block;
      switch (kind)
      {
        case ImportKind.Model:
          block = LinkModel(path, fileName, description, report, out problem);
          break;
        case ImportKind.Mesh:
          block = EmbedMesh(path, fileName, description, layer, report, out problem);
          break;
        case ImportKind.Step:
          block = EmbedStep(path, fileName, description, report, out problem);
          break;
        default:
          block = EmbedList(path, fileName, description, report, out problem);
          break;
      }

      // A later part that imports a file that failed is told so in one line.
      if (block == null)
        _importProblems[description] = problem ?? $"Import: \"{fileName}\" has errors, so it is not placed.";
      else
        _importedBlocks[description] = block;
      return block;
    }

    /// <summary>
    /// An embedded block of what another list builds. The list is read and run by a runner
    /// of its own, with its own units and tolerance, in the same model and inside the undo
    /// record of the outermost run. What it added and is still there becomes the block, and
    /// the loose objects are removed. Its relative Import paths start at its own folder,
    /// and the blocks made so far in this run are shared with it.
    ///
    /// Its errors and warnings go into the report with the file's name in front; its info
    /// lines are dropped. It makes its layers, as when it runs alone, and no Rhino group.
    /// Objects it changed that were in the model before stay changed, with one warning.
    ///
    /// Null with no problem means the errors of the list are in the report and say why
    /// nothing was placed.
    /// </summary>
    ImportedBlock EmbedList(string path, string fileName, string description, RunReport report, out string problem)
    {
      int at = _importChain.FindIndex(file => string.Equals(file, path, StringComparison.OrdinalIgnoreCase));
      if (at >= 0)
      {
        var names = _importChain.Skip(at).Select(ImportFiles.FileName).ToList();
        names.Add(fileName);
        problem = $"Import: \"{fileName}\" would import itself: {string.Join(", ", names)}.";
        return null;
      }
      if (_importDepth + 1 > ImportCheck.MaxDepth)
      {
        problem = $"Import: more than {ImportCheck.MaxDepth} lists inside each other, at \"{fileName}\".";
        return null;
      }

      string text;
      try
      {
        text = File.ReadAllText(path);
      }
      catch (Exception error) when (error is IOException || error is UnauthorizedAccessException)
      {
        problem = $"Import: \"{fileName}\" could not be read: {error.Message}";
        return null;
      }

      var inner = new ListRunner(_doc)
      {
        BaseFolder = Path.GetDirectoryName(path),
        _importedBlocks = _importedBlocks,
        _importProblems = _importProblems,
        _importChain = _importChain,
        _importDepth = _importDepth + 1,
      };
      var innerReport = new RunReport(fileName);
      _importChain.Add(path);
      try
      {
        inner.RunInside(ListParser.Parse(text), innerReport);
      }
      finally
      {
        _importChain.RemoveAt(_importChain.Count - 1);
      }

      // What the list built becomes the block; nothing of it stays loose in the model.
      var geometry = new List<GeometryBase>();
      var attributes = new List<ObjectAttributes>();
      var loose = innerReport.CreatedIds.Select(id => _doc.Objects.FindId(id)).Where(item => item != null).ToList();
      foreach (var item in loose)
      {
        var copy = item.Geometry?.Duplicate();
        if (copy == null)
          continue;
        geometry.Add(copy);
        attributes.Add(item.Attributes.Duplicate());
      }
      foreach (var item in loose)
        _doc.Objects.Delete(item, true);

      foreach (var line in innerReport.Errors)
        report.Errors.Add($"{fileName}: {line}");
      foreach (var line in innerReport.Warnings)
        report.Warnings.Add($"{fileName}: {line}");

      // A list meant to be imported builds and does not edit. What it changed stays changed.
      if (innerReport.ModifiedIds.Count > 0)
      {
        int count = innerReport.ModifiedIds.Count;
        report.Warnings.Add($"Import: \"{fileName}\" changed {count} object{(count == 1 ? "" : "s")} that {(count == 1 ? "was" : "were")} in the model before. {(count == 1 ? "It is" : "They are")} not part of the block.");
        foreach (var id in innerReport.ModifiedIds)
        {
          if (Alive(id))
            Changed(report, id);
          else
            Removed(report, id);
        }
      }

      if (geometry.Count == 0)
      {
        problem = innerReport.Errors.Count > 0 ? null : $"Import: \"{fileName}\" built nothing.";
        return null;
      }
      return Embedded(fileName, description, geometry, attributes, report, out problem);
    }

    /// <summary>
    /// A block linked to a Rhino model. The file is checked first: Rhino opens a window
    /// for a model it cannot read, quiet or not, and a list is often run with nobody there
    /// to close it.
    /// </summary>
    ImportedBlock LinkModel(string path, string fileName, string description, RunReport report, out string problem)
    {
      problem = ModelProblem(path, fileName);
      if (problem != null)
        return null;

      var table = _doc.InstanceDefinitions;
      var existing = FindImportBlock(description);
      int index;
      bool made = existing == null;
      if (made)
      {
        index = table.Add(FreeBlockName(fileName, report), description, Point3d.Origin, new List<GeometryBase>());
        if (index < 0)
        {
          problem = $"Import: Rhino refused a block for \"{fileName}\".";
          return null;
        }
        if (!table.ModifySourceArchive(index, Rhino.FileIO.FileReference.CreateFromFullPath(path), InstanceDefinitionUpdateType.Linked, true))
        {
          table.Delete(index, true, true);
          problem = $"Import: \"{fileName}\" could not be read.";
          return null;
        }
      }
      else
      {
        // A block of an earlier run: what the file holds now is what every instance shows.
        index = existing.Index;
        if (!table.UpdateLinkedInstanceDefinition(index, path, true, true))
        {
          problem = $"Import: \"{fileName}\" could not be read.";
          return null;
        }
      }

      return Measured(index, fileName, made, out problem);
    }

    /// <summary>
    /// An embedded block of a mesh file. The file is read by MeshFile, which takes its
    /// numbers as they are written: in the list's units, and in the model's units when the
    /// list names none. No axis is swapped. The meshes go on the layer of the part that
    /// imports the file first, and take their color from the instance.
    /// </summary>
    ImportedBlock EmbedMesh(string path, string fileName, string description, int layer, RunReport report, out string problem)
    {
      List<MeshFilePart> parts;
      try
      {
        parts = MeshFile.Read(File.ReadAllBytes(path), Path.GetExtension(path));
      }
      catch (FormatException error)
      {
        problem = $"Import: \"{fileName}\" could not be read: {error.Message}.";
        return null;
      }
      catch (Exception error) when (error is IOException || error is UnauthorizedAccessException)
      {
        problem = $"Import: \"{fileName}\" could not be read: {error.Message}";
        return null;
      }

      double scale = ToModel(new Measure(1, LengthUnit.Model));
      var geometry = new List<GeometryBase>();
      var attributes = new List<ObjectAttributes>();
      foreach (var part in parts)
      {
        var mesh = new Mesh();
        for (int i = 0; i + 2 < part.Positions.Count; i += 3)
          mesh.Vertices.Add(part.Positions[i] * scale, part.Positions[i + 1] * scale, part.Positions[i + 2] * scale);
        for (int i = 0; i + 2 < part.Indices.Count; i += 3)
          mesh.Faces.AddFace(part.Indices[i], part.Indices[i + 1], part.Indices[i + 2]);

        // An STL writes every triangle with corners of its own; one corner for each place
        // makes the mesh one skin again.
        mesh.Vertices.CombineIdentical(true, true);
        mesh.Faces.CullDegenerateFaces();
        mesh.Normals.ComputeNormals();
        mesh.Compact();
        if (mesh.Faces.Count == 0)
          continue;

        geometry.Add(mesh);
        attributes.Add(new ObjectAttributes
        {
          LayerIndex = layer,
          Name = part.Name,
          ColorSource = ObjectColorSource.ColorFromParent,
          MaterialSource = ObjectMaterialSource.MaterialFromParent,
          LinetypeSource = ObjectLinetypeSource.LinetypeFromParent,
          PlotColorSource = ObjectPlotColorSource.PlotColorFromParent,
          PlotWeightSource = ObjectPlotWeightSource.PlotWeightFromParent,
        });
      }

      if (geometry.Count == 0)
      {
        problem = $"Import: \"{fileName}\" could not be read: it holds no triangle with an area.";
        return null;
      }
      return Embedded(fileName, description, geometry, attributes, report, out problem);
    }

    /// <summary>
    /// An embedded block of a STEP file. Rhino's reader adds the file's objects to the
    /// model; the block is made from copies of them and the loose objects are removed. A
    /// STEP file says its unit, and Rhino converts. What the reader adds beside objects (a
    /// layer, a material) stays.
    /// </summary>
    ImportedBlock EmbedStep(string path, string fileName, string description, RunReport report, out string problem)
    {
      // Rhino is not asked to read a file that is no STEP file: nobody may be there to
      // close what it would say about it.
      if (!LooksLikeStep(path))
      {
        problem = $"Import: \"{fileName}\" is not a STEP file that can be read.";
        return null;
      }

      var before = ObjectIds();
      bool read;
      try
      {
        read = Rhino.FileIO.FileStp.Read(path, _doc, new Rhino.FileIO.FileStpReadOptions());
      }
      catch (Exception)
      {
        read = false;
      }

      var added = _doc.Objects.GetObjectList(EveryObject()).Where(item => !before.Contains(item.Id)).ToList();
      var geometry = new List<GeometryBase>();
      var attributes = new List<ObjectAttributes>();
      foreach (var item in added)
      {
        var copy = item.Geometry?.Duplicate();
        if (copy == null)
          continue;
        geometry.Add(copy);
        attributes.Add(item.Attributes.Duplicate());
      }
      foreach (var item in added)
        _doc.Objects.Delete(item, true);

      if (!read || geometry.Count == 0)
      {
        problem = $"Import: \"{fileName}\" could not be read.";
        return null;
      }
      return Embedded(fileName, description, geometry, attributes, report, out problem);
    }

    /// <summary>
    /// An embedded block from geometry: a new one, or the one an earlier run made for the
    /// same file with what was just read in place of what it held.
    /// </summary>
    ImportedBlock Embedded(string fileName, string description, List<GeometryBase> geometry, List<ObjectAttributes> attributes,
      RunReport report, out string problem)
    {
      var table = _doc.InstanceDefinitions;
      var existing = FindImportBlock(description);
      int index;
      bool made = existing == null;
      if (made)
      {
        index = table.Add(FreeBlockName(fileName, report), description, Point3d.Origin, geometry, attributes);
        if (index < 0)
        {
          problem = $"Import: Rhino refused a block for \"{fileName}\".";
          return null;
        }
      }
      else
      {
        index = existing.Index;
        if (!table.ModifyGeometry(index, geometry, attributes))
        {
          problem = $"Import: the block of \"{fileName}\" could not be brought up to date.";
          return null;
        }
      }
      return Measured(index, fileName, made, out problem);
    }

    /// <summary>The block with the box its center is taken from. A block with nothing in it is an error, and one made just now is removed again.</summary>
    ImportedBlock Measured(int index, string fileName, bool made, out string problem)
    {
      var definition = _doc.InstanceDefinitions[index];
      var box = definition == null ? BoundingBox.Unset : BoxOfBlock(definition);
      if (!box.IsValid)
      {
        if (made)
          _doc.InstanceDefinitions.Delete(index, true, true);
        problem = $"Import: \"{fileName}\" holds nothing that can be placed.";
        return null;
      }
      problem = null;
      return new ImportedBlock { Index = index, Box = box };
    }

    /// <summary>
    /// The box an import is placed by: the tight box around the block's solids, surfaces
    /// and meshes on layers that are shown through all their parents. When the block holds
    /// none of those, the box is around everything in it.
    ///
    /// The layers of a linked model are reference layers that carry the visibility the
    /// file's layers have. The hidden state of a single object does not come through a
    /// link: Rhino makes every member an object of the block, so such an object counts.
    /// </summary>
    BoundingBox BoxOfBlock(InstanceDefinition definition)
    {
      var shapes = BoundingBox.Empty;
      var everything = BoundingBox.Empty;
      AddBoxes(definition, Transform.Identity, true, 0, ref shapes, ref everything);
      return shapes.IsValid ? shapes : everything;
    }

    /// <summary>
    /// Adds the boxes of a block's members. A member that is an instance of another block
    /// (a model with blocks in it, a list that imports) counts by what that block holds,
    /// turned and moved as the instance is, and is shown only when its own layer is.
    /// </summary>
    void AddBoxes(InstanceDefinition definition, Transform xform, bool shown, int depth, ref BoundingBox shapes, ref BoundingBox everything)
    {
      foreach (var member in definition.GetObjects())
      {
        var geometry = member?.Geometry;
        if (geometry == null)
          continue;
        bool memberShown = shown && OnShownLayer(member);

        if (geometry is InstanceReferenceGeometry reference && depth < 32)
        {
          var inside = _doc.InstanceDefinitions.FindId(reference.ParentIdefId);
          if (inside != null)
          {
            AddBoxes(inside, xform * reference.Xform, memberShown, depth + 1, ref shapes, ref everything);
            continue;
          }
        }

        var box = depth == 0 ? geometry.GetBoundingBox(true) : geometry.GetBoundingBox(xform);
        if (!box.IsValid)
          continue;
        everything.Union(box);
        if (memberShown && IsShape(member.ObjectType))
          shapes.Union(box);
      }
    }

    static bool IsShape(ObjectType type)
      => type == ObjectType.Brep || type == ObjectType.Extrusion || type == ObjectType.Surface
      || type == ObjectType.Mesh || type == ObjectType.SubD;

    bool OnShownLayer(RhinoObject member)
    {
      int index = member.Attributes.LayerIndex;
      if (index < 0 || index >= _doc.Layers.Count)
        return true;
      var layer = _doc.Layers[index];
      // IsVisible is false for a layer under a hidden parent too.
      return layer == null || layer.IsVisible;
    }

    /// <summary>The block an earlier run, or an earlier part of this one, made for the same file; null when there is none.</summary>
    InstanceDefinition FindImportBlock(string description)
    {
      foreach (var definition in _doc.InstanceDefinitions.GetList(true))
        if (definition != null && string.Equals(definition.Description, description, StringComparison.OrdinalIgnoreCase))
          return definition;
      return null;
    }

    /// <summary>
    /// The name a new block gets: its file's name, or that name with the first free number
    /// after it when a block of the name is in the model already, which is then left alone.
    /// </summary>
    string FreeBlockName(string fileName, RunReport report)
    {
      var table = _doc.InstanceDefinitions;
      if (table.Find(fileName) == null)
        return fileName;

      string name = fileName;
      for (int number = 2; table.Find(name) != null; number++)
        name = $"{fileName} ({number})";
      report.Messages.Add($"Import: a block named \"{fileName}\" is in the model already, so this one is named \"{name}\".");
      return name;
    }

    // ---- Helpers -------------------------------------------------------------------

    /// <summary>The unit a mesh file's numbers are read in, for the description of its block.</summary>
    string MeshUnitText()
    {
      if (_listUnit != LengthUnit.Model)
        return Units.Suffix(_listUnit);
      switch (_doc.ModelUnitSystem)
      {
        case UnitSystem.Millimeters: return "mm";
        case UnitSystem.Centimeters: return "cm";
        case UnitSystem.Meters: return "m";
        case UnitSystem.Inches: return "in";
        case UnitSystem.Feet: return "ft";
        default: return _doc.ModelUnitSystem.ToString().ToLowerInvariant();
      }
    }

    /// <summary>A STEP file starts with the name of its standard.</summary>
    static bool LooksLikeStep(string path)
    {
      try
      {
        using (var stream = File.OpenRead(path))
        {
          var head = new byte[64];
          int count = stream.Read(head, 0, head.Length);
          // A byte order mark or a blank line may stand in front of it.
          int at = System.Text.Encoding.ASCII.GetString(head, 0, count).IndexOf("ISO-10303-21", StringComparison.OrdinalIgnoreCase);
          return at >= 0 && at <= 8;
        }
      }
      catch (Exception error) when (error is IOException || error is UnauthorizedAccessException)
      {
        return false;
      }
    }

    static ObjectEnumeratorSettings EveryObject()
      => new ObjectEnumeratorSettings
      {
        NormalObjects = true,
        LockedObjects = true,
        HiddenObjects = true,
        ActiveObjects = true,
        ReferenceObjects = true,
        IncludeLights = true,
        IncludeGrips = false,
        IdefObjects = false,
        DeletedObjects = false,
      };

    /// <summary>The ids of every object in the model, so what a reader adds can be told from what was there.</summary>
    HashSet<Guid> ObjectIds()
      => new HashSet<Guid>(_doc.Objects.GetObjectList(EveryObject()).Select(item => item.Id));
  }
}
