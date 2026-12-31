using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;
using ListModeling.Core.Syntax;
using Rhino;
using Rhino.DocObjects;
using Rhino.Geometry;

namespace ListModeling.Core.Runtime
{
  /// <summary>
  /// Turns a parsed list into document objects. One undo record per run.
  ///
  /// The list's "# Document" block is read first: its units say what a number without a
  /// unit means, its tolerance replaces the document's for every operation of the run
  /// (the document's own setting is never changed), and its layers are made, parents
  /// first, before anything is built.
  ///
  /// Every curve part in the list is built first, so a pipe can follow a curve that is
  /// written anywhere in the list. Then, per element:
  ///   each part is made by its generator (an extruded profile, a profile curve, a pipe
  ///   along a curve, or the solids already on a layer for select), fillets are applied to
  ///   extruded solids while their edges are still the ones the list describes, and each
  ///   solid then plays its role: kept, merged into the kept solids (union), or cut out of
  ///   every kept solid it reaches (subtract). A "through" cutter is sized once the kept
  ///   solids are known. A select part reads the objects it names instead of building;
  ///   selected solids are edited in place, keeping their object ids.
  ///   Surface element types (Loft, Revolve, ...) are planned; for now they produce the
  ///   profile curves so the surface step can be finished by hand.
  ///   Then the element's sequences run, top to bottom: steps that act on the run's own
  ///   selection (see ListRunner.Steps.cs). The selection is emptied at every element.
  ///
  /// The runner keeps which objects each header owns, so a target can name them: what a
  /// part adds belongs to its name and to every header above it, and a group's parts to
  /// "group:id". The report counts as added what the run made and is still there, and as
  /// changed only objects that were in the model before the run.
  /// </summary>
  public sealed partial class ListRunner
  {
    readonly RhinoDoc _doc;

    /// <summary>The absolute tolerance the run works at: the list's, or the document's when the list gives none.</summary>
    double _tolerance;

    /// <summary>The unit of numbers written without one: the list's, or Model for the document's units.</summary>
    LengthUnit _listUnit = LengthUnit.Model;

    public ListRunner(RhinoDoc doc)
    {
      _doc = doc ?? throw new ArgumentNullException(nameof(doc));
      _tolerance = doc.ModelAbsoluteTolerance;
    }

    /// <summary>
    /// Runs a list file. The relative Import paths of the list start at the folder of the
    /// file.
    /// </summary>
    public static RunReport RunFile(RhinoDoc doc, string path)
      => RunFile(doc, path, FolderOf(path));

    /// <summary>
    /// Runs a list file whose text is not a file of the person's, such as the temporary
    /// file the panel writes its embedded list to. baseFolder is where the relative Import
    /// paths of the list start. Null or empty means the list has no folder of its own, and
    /// the folder of the open model is used when the model has been saved.
    /// </summary>
    public static RunReport RunFile(RhinoDoc doc, string path, string baseFolder)
    {
      var name = Path.GetFileName(path ?? string.Empty);
      if (string.IsNullOrWhiteSpace(path) || !File.Exists(path))
      {
        var missing = new RunReport(name);
        missing.Errors.Add("List file not found: " + path);
        return missing;
      }

      string text;
      try
      {
        text = File.ReadAllText(path);
      }
      catch (Exception ex)
      {
        var failed = new RunReport(name);
        failed.Errors.Add("Cannot read list file: " + ex.Message);
        return failed;
      }

      // The file the list was read from is the first of the lists a run is inside, so a
      // list that imports itself is found.
      var runner = new ListRunner(doc) { BaseFolder = baseFolder };
      runner.StartImportChain(path);
      return runner.Run(ListParser.Parse(text), name);
    }

    /// <summary>
    /// Runs list text. baseFolder is where its relative Import paths start; without one
    /// the folder of the open model is used when the model has been saved.
    /// </summary>
    public static RunReport RunText(RhinoDoc doc, string text, string sourceName, string baseFolder = null)
      => new ListRunner(doc) { BaseFolder = baseFolder }.Run(ListParser.Parse(text), sourceName);

    /// <summary>The folder a file is in; null when the path cannot be read as one.</summary>
    static string FolderOf(string path)
    {
      if (string.IsNullOrWhiteSpace(path))
        return null;
      try
      {
        return Path.GetDirectoryName(Path.GetFullPath(path));
      }
      catch (Exception error) when (error is ArgumentException || error is NotSupportedException || error is PathTooLongException)
      {
        return null;
      }
    }

    public RunReport Run(ListDocument list, string sourceName)
    {
      var report = new RunReport(sourceName);
      report.FileName = list.Settings.FileName;
      if (!Prepare(list, report))
        return report;

      uint undo = _doc.BeginUndoRecord("List Modeling: " + report.Source);
      var groups = new Dictionary<string, List<Guid>>(StringComparer.OrdinalIgnoreCase);
      try
      {
        Build(list, report, groups);
        ApplyGroups(groups, report);
        ShowSelection();
      }
      catch (Exception ex)
      {
        report.Errors.Add("Unexpected failure: " + ex.Message);
      }
      finally
      {
        _doc.EndUndoRecord(undo);
        _doc.Views.Redraw();
      }

      return report;
    }

    /// <summary>
    /// Runs a list that another list imports: the same reading and building as Run, in the
    /// same model, without what belongs to the outermost run only. There is no undo record
    /// of its own, no Rhino group (what it builds ends up inside a block), no selection
    /// shown in the viewport and no redraw. The model the list names is not used.
    /// </summary>
    void RunInside(ListDocument list, RunReport report)
    {
      if (!Prepare(list, report))
        return;
      try
      {
        Build(list, report, new Dictionary<string, List<Guid>>(StringComparer.OrdinalIgnoreCase));
      }
      catch (Exception ex)
      {
        report.Errors.Add("Unexpected failure: " + ex.Message);
      }
    }

    /// <summary>What every run starts with: the parser's diagnostics and the list's settings. False when the list has nothing to build.</summary>
    bool Prepare(ListDocument list, RunReport report)
    {
      report.AddDiagnostics(list.Diagnostics);
      ApplySettings(list.Settings, report);

      // A list may only declare layers or materials; anything else without an element builds nothing.
      if (list.Elements.Count == 0 && list.Settings.Layers.Count == 0 && list.Settings.Materials.Count == 0)
      {
        report.Errors.Add("No '# Element:' headers found; nothing to build.");
        return false;
      }
      return true;
    }

    /// <summary>What every run builds: the declared layers and materials, the curves pipes may follow, then each element.</summary>
    void Build(ListDocument list, RunReport report, Dictionary<string, List<Guid>> groups)
    {
      report.HasMaterials = list.Settings.Materials.Count > 0 || MaterialCheck.Uses(list).Count > 0;
      BuildDeclaredLayers(list.Settings, report);
      BuildDeclaredMaterials(list.Settings, report);
      BuildCurvesFirst(list, report);
      foreach (var element in list.Elements)
        RunElement(element, report, groups);
    }

    // ---- Document settings ---------------------------------------------------

    /// <summary>
    /// The list's unit and tolerance for this run. The tolerance is a length, so a plain
    /// number in it is in the list's unit. Saying which tolerance the run uses, once, when
    /// it is not the document's, explains booleans that behave unlike the document's own.
    /// </summary>
    void ApplySettings(DocumentSettings settings, RunReport report)
    {
      _listUnit = settings.Units;
      _tolerance = _doc.ModelAbsoluteTolerance;
      if (!settings.Tolerance.HasValue)
        return;

      double tolerance = ToModel(settings.Tolerance.Value);
      if (!(tolerance > 0))
        return;
      _tolerance = tolerance;
      if (Math.Abs(tolerance - _doc.ModelAbsoluteTolerance) > 1e-12)
        report.Messages.Add($"This run works at an absolute tolerance of {Fine(tolerance)}, as the list's '# Document' block says; the document's own setting ({Fine(_doc.ModelAbsoluteTolerance)}) is unchanged.");
    }

    /// <summary>
    /// The layers the document block declares, parents first, in the order written. A layer
    /// that exists already takes the color written for it; one without a color keeps its own.
    /// </summary>
    void BuildDeclaredLayers(DocumentSettings settings, RunReport report)
    {
      foreach (var layer in settings.Layers)
        BuildDeclaredLayer(layer, Guid.Empty, string.Empty, report);
    }

    void BuildDeclaredLayer(DocumentLayer layer, Guid parentId, string parentPath, RunReport report)
    {
      var path = parentPath.Length == 0 ? layer.Name : parentPath + ModelComponent.NamePathSeparator + layer.Name;
      Color? color = null;
      if (layer.Color != null && ColorParser.TryParse(layer.Color, out Color parsed))
        color = parsed;

      int index = _doc.Layers.FindByFullPath(path, -1);
      if (index >= 0)
      {
        var existing = _doc.Layers[index];
        if (color.HasValue && existing.Color.ToArgb() != color.Value.ToArgb())
        {
          existing.Color = color.Value;
          _doc.Layers.Modify(existing, index, true);
        }
      }
      else
      {
        var created = new Layer { Name = layer.Name, ParentLayerId = parentId };
        if (color.HasValue)
          created.Color = color.Value;
        index = _doc.Layers.Add(created);
        if (index < 0)
        {
          report.Warnings.Add($"Document block (line {layer.Line}): could not create layer '{path}'; the layers under it are not made either.");
          return;
        }
      }

      var id = _doc.Layers[index].Id;
      foreach (var child in layer.Children)
        BuildDeclaredLayer(child, id, path, report);
    }

    // ---- Elements -----------------------------------------------------------

    sealed class Built
    {
      public Part Part;
      public Plane Plane;
      public Vector3d DepthDirection;
      public double Width, Height, Depth;
      public Curve Profile;
      /// <summary>The profile's segments when it was drawn segment by segment (an outline, rounded corners); null otherwise.</summary>
      public List<Curve> Segments;
      public Brep Solid;
      public int LayerIndex;
      /// <summary>True for a plain extrusion, which the boolean retry can rebuild slightly longer.</summary>
      public bool CanExtend;
      /// <summary>The curve a pipe follows, which the boolean retry can rebuild it around.</summary>
      public Curve Rail;
      /// <summary>A "depth: through" cutter: only the profile exists until the kept solids are known.</summary>
      public bool Through;
      /// <summary>Select only: the object this solid was read from, and its attributes.</summary>
      public Guid SourceId;
      public ObjectAttributes SourceAttributes;
      /// <summary>Select only: true once a union or a cut has changed the solid, so the object needs replacing.</summary>
      public bool Changed;
      /// <summary>Why the solid could not be made, when a builder said so; null otherwise.</summary>
      public string Problem;
    }

    /// <summary>The diametral clearance of a thread's cutter when the list gives none, in millimeters.</summary>
    const double DefaultThreadClearanceMm = 0.3;

    /// <summary>Selected objects already replaced in the element being run; later pieces of the same one are added beside it.</summary>
    readonly HashSet<Guid> _replaced = new HashSet<Guid>();

    /// <summary>
    /// How far around a closed rail the boolean retry moves a pipe's seam: well away from
    /// the quarter points, where circles and cylinders put theirs.
    /// </summary>
    const double RetrySeamTurn = 0.37;

    /// <summary>Curve parts built ahead of their element, by part. A null value means the build failed.</summary>
    readonly Dictionary<Part, Built> _prebuilt = new Dictionary<Part, Built>();

    /// <summary>The copies of each part that has positions, made once, so a curve built early is found again.</summary>
    readonly Dictionary<Part, List<Part>> _copies = new Dictionary<Part, List<Part>>();

    /// <summary>
    /// The parts to build for one written part: the part itself, or one copy per place
    /// when it has positions, in order. A copy keeps the part's name, headers and group,
    /// so the header owns the copies in the order they are built and Name[2] is the third.
    /// Select parts, pipes and sequences have no place of their own and are never copied.
    /// </summary>
    List<Part> CopiesOf(Part part)
    {
      if (part.Positions.Count == 0 || part.IsSequence || part.Generator == PartGenerator.Select || part.Generator == PartGenerator.Pipe)
        return new List<Part> { part };
      if (_copies.TryGetValue(part, out var copies))
        return copies;

      copies = new List<Part>();
      foreach (var position in part.Positions)
      {
        var copy = part.Clone();
        copy.PositionA = position.A;
        copy.PositionB = position.B;
        copy.Positions.Clear();
        copies.Add(copy);
      }
      _copies[part] = copies;
      return copies;
    }

    /// <summary>Profiles of curve parts by part name, for pipes to follow.</summary>
    readonly Dictionary<string, Curve> _rails = new Dictionary<string, Curve>(StringComparer.OrdinalIgnoreCase);

    /// <summary>True when a part's output is its profile curve rather than a solid.</summary>
    static bool MakesCurve(Part part, ElementFamily family)
      => part.Generator == PartGenerator.Curve
      || (family == ElementFamily.Surface && part.Generator == PartGenerator.Extrude);

    /// <summary>
    /// Builds every curve part in the list before any element runs, so a pipe can name a
    /// curve that is written after it or in another element. The curves are still added
    /// to the document by their own element, in list order.
    /// </summary>
    void BuildCurvesFirst(ListDocument list, RunReport report)
    {
      foreach (var element in list.Elements)
      {
        foreach (var part in element.Parts)
        {
          // An import builds no shape, whatever its element makes of its other parts.
          if (part.IsSequence || part.IsImport || !MakesCurve(part, element.Family))
            continue;
          var copies = CopiesOf(part);
          for (int i = 0; i < copies.Count; i++)
          {
            var copy = copies[i];
            if (_prebuilt.ContainsKey(copy))
              continue;
            var built = BuildPart(copy, element.Family, report);
            _prebuilt[copy] = built;
            // A pipe that names a curve part with positions follows its first copy.
            if (built?.Profile == null || i > 0)
              continue;

            var key = part.Name.Trim();
            if (_rails.ContainsKey(key))
              report.Messages.Add($"Part '{part.DisplayName}' (line {part.Line}): another curve part is already named '{key}'; pipes follow the first one.");
            else
              _rails[key] = built.Profile;
          }
        }
      }
    }

    void RunElement(Element element, RunReport report, Dictionary<string, List<Guid>> groups)
    {
      var family = element.Family;
      // An element that holds only imports builds no profile, so its type does not matter.
      if (family == ElementFamily.Surface && !(element.Parts.Count > 0 && element.Parts.All(p => p.IsImport)))
        report.Warnings.Add($"Element '{element.Type}' (line {element.Line}) is planned; profile curves are created so the surface can be finished manually.");

      var bases = new List<Built>();
      var unions = new List<Built>();
      var cutters = new List<Built>();
      var selected = new HashSet<Guid>();
      _replaced.Clear();
      ClearSelection();
      _copied.Clear();

      foreach (var part in element.Parts)
      {
        // Sequences act on the element's parts as they stand once every boolean is done.
        if (part.IsSequence)
          continue;

        // An import read as solids brings a model's solids in as kept solids of the element.
        if (part.IsImport && part.ImportsSolids)
        {
          bases.AddRange(ImportSolids(part, report));
          continue;
        }

        // An import places a file as a block. It is kept as it is and takes no part in
        // the element's unions and cuts.
        if (part.IsImport)
        {
          PlaceImport(part, report, groups);
          continue;
        }

        if (part.Generator == PartGenerator.Select)
        {
          if (!part.HasError)
            bases.AddRange(SelectSolids(part, report, selected));
          continue;
        }

        foreach (var copy in CopiesOf(part))
        {
          var built = _prebuilt.TryGetValue(copy, out var early) ? early : BuildPart(copy, family, report);
          if (built == null)
            continue;

          if (MakesCurve(copy, family))
          {
            AddCurve(built, report, groups);
            continue;
          }

          // A through cutter has only its profile until the kept solids are known.
          if (built.Through)
          {
            cutters.Add(built);
            continue;
          }

          if (built.Solid == null)
          {
            report.Errors.Add($"Part '{part.DisplayName}' (line {part.Line}): could not build a closed solid{(built.Problem == null ? "" : $" ({built.Problem})")}.");
            continue;
          }

          // An inlay cuts as a cutter does and is added afterwards as it was written.
          switch (copy.Role)
          {
            case PartRole.Subtract:
            case PartRole.Inlay: cutters.Add(built); break;
            case PartRole.Union: unions.Add(built); break;
            default: bases.Add(built); break;
          }
        }
      }

      if (family == ElementFamily.Union)
      {
        unions.AddRange(bases);
        bases.Clear();
      }

      if (unions.Count > 0 || cutters.Count > 0)
        foreach (var built in bases.Concat(unions).Concat(cutters))
          WarnIfThin(built, report);

      var consumed = new List<Guid>();
      if (unions.Count > 0)
        UnionStep(element, bases, unions, consumed, report);

      BuildThroughCutters(cutters, bases, report);

      if (cutters.Count == 0)
      {
        foreach (var b in bases)
          Keep(b, report, groups);
      }
      else if (bases.Count == 0)
      {
        report.Warnings.Add($"Element '{element.Type}' (line {element.Line}): subtract parts but nothing to subtract from; cutters are added as solids.");
        foreach (var cutter in cutters)
          AddSolid(cutter, cutter.Solid, report, groups, isBase: false);
      }
      else
      {
        SubtractStep(bases, cutters, report, groups);
      }

      // Selected objects that a union merged into another one are gone from the model now.
      foreach (var id in consumed)
        if (_doc.Objects.Delete(id, true))
          Removed(report, id);

      foreach (var part in element.Parts)
        if (part.IsSequence)
          RunSequence(part, report);
    }

    /// <summary>
    /// Everything marked union merges with the kept solids. Each merged piece belongs to the
    /// first selected solid that went into it (judged by bounding box), which it replaces;
    /// other selected solids merged into the same piece are consumed. A piece with no
    /// selected solid in it is a new object.
    /// </summary>
    void UnionStep(Element element, List<Built> bases, List<Built> unions, List<Guid> consumed, RunReport report)
    {
      var pool = bases.Concat(unions).ToList();
      var merged = Brep.CreateBooleanUnion(pool.Select(b => b.Solid), _tolerance);
      if (merged == null || merged.Length == 0)
      {
        report.Warnings.Add($"Element '{element.Type}' (line {element.Line}): union failed; parts are kept separate.");
        bases.AddRange(unions);
        return;
      }

      var sources = pool.Where(b => b.SourceId != Guid.Empty).ToList();
      var owners = new HashSet<Guid>();
      var template = pool.FirstOrDefault(b => b.SourceId == Guid.Empty) ?? pool[0];
      bases.Clear();
      foreach (var brep in merged)
      {
        var piece = brep.GetBoundingBox(true);
        piece.Inflate(_tolerance);
        var owner = sources.FirstOrDefault(s => !owners.Contains(s.SourceId) && piece.Contains(s.Solid.GetBoundingBox(true), false));
        Built built;
        if (owner != null)
        {
          owners.Add(owner.SourceId);
          built = CloneWithSolid(owner, brep);
        }
        else
        {
          built = CloneWithSolid(template, brep);
          built.SourceId = Guid.Empty;
          built.SourceAttributes = null;
        }
        built.Changed = true;
        bases.Add(built);
      }
      consumed.AddRange(sources.Where(s => !owners.Contains(s.SourceId)).Select(s => s.SourceId));
    }

    /// <summary>
    /// Each kept solid is cut by the cutters whose bounding boxes reach it; Rhino fails a
    /// difference outright when a cutter misses. A cutter that reaches none of them cut
    /// nothing, which usually means it is in the wrong place, so it stays in the model with
    /// a warning rather than disappearing. An inlay cuts like any cutter and is then added
    /// as written, on its own layer.
    ///
    /// When the cut with every reaching cutter fails, also on the retry, the cutters cut one
    /// at a time in list order, each with its own retry. One that fails alone is named and
    /// added for manual work while the others still cut; only when every one of them fails
    /// is the solid kept as it was, with all its cutters added for manual work.
    /// </summary>
    void SubtractStep(List<Built> bases, List<Built> cutters, RunReport report, Dictionary<string, List<Guid>> groups)
    {
      var used = new HashSet<Built>();
      var failedAlone = new HashSet<Built>();
      bool manualFallback = false;

      foreach (var b in bases)
      {
        var reach = b.Solid.GetBoundingBox(true);
        reach.Inflate(_tolerance);
        var reaching = cutters.Where(c => Overlaps(reach, c.Solid.GetBoundingBox(true))).ToList();
        if (reaching.Count == 0)
        {
          Keep(b, report, groups);
          continue;
        }
        used.UnionWith(reaching);

        var result = Brep.CreateBooleanDifference(new[] { b.Solid }, reaching.Select(c => c.Solid), _tolerance);
        if (result == null || result.Length == 0)
        {
          // Coplanar caps and coinciding seams make booleans flaky. Retry with extruded
          // cutters that overshoot their ends outside this solid and pipes whose seam is
          // turned away; other cutters take part in the retry as they are.
          var retried = reaching.Select(c => RetryCutter(c, b.Solid) ?? c.Solid).ToList();
          result = Brep.CreateBooleanDifference(new[] { b.Solid }, retried, _tolerance);
        }

        if ((result == null || result.Length == 0) && reaching.Count > 1)
        {
          var pieces = CutOneAtATime(b, reaching, report, failedAlone, out bool anyCut);
          if (anyCut)
            result = pieces.ToArray();
        }

        if (result == null || result.Length == 0)
        {
          report.Warnings.Add($"Part '{b.Part.DisplayName}' (line {b.Part.Line}): boolean difference failed; solid and cutters are added for manual work.");
          Keep(b, report, groups);
          manualFallback = true;
          continue;
        }

        b.Changed = true;
        foreach (var brep in result)
          AddSolid(b, brep, report, groups, isBase: true);
      }

      foreach (var cutter in cutters)
      {
        bool inlay = cutter.Part.Role == PartRole.Inlay;
        if (used.Contains(cutter))
        {
          if (inlay || manualFallback || failedAlone.Contains(cutter))
            AddSolid(cutter, cutter.Solid, report, groups, isBase: false);
          continue;
        }
        report.Warnings.Add(inlay
          ? $"Part '{cutter.Part.DisplayName}' (line {cutter.Part.Line}): reaches none of the element's kept solids, so it cuts nothing; the inlay is added as written."
          : $"Part '{cutter.Part.DisplayName}' (line {cutter.Part.Line}): reaches none of the element's kept solids, so it cuts nothing; it is added for manual work.");
        AddSolid(cutter, cutter.Solid, report, groups, isBase: false);
      }
    }

    /// <summary>
    /// Cuts a kept solid with its cutters one at a time, in list order, each on every piece
    /// it reaches, with its own retry. Returns the pieces; anyCut says whether any cutter cut.
    /// A cutter that reached a piece and cut none is named in a warning and goes into failed.
    /// </summary>
    List<Brep> CutOneAtATime(Built solid, List<Built> reaching, RunReport report, HashSet<Built> failed, out bool anyCut)
    {
      var pieces = new List<Brep> { solid.Solid };
      anyCut = false;
      var cutFailed = new List<Built>();
      foreach (var cutter in reaching)
      {
        var box = cutter.Solid.GetBoundingBox(true);
        bool reached = false, cut = false;
        var next = new List<Brep>();
        foreach (var piece in pieces)
        {
          var reach = piece.GetBoundingBox(true);
          reach.Inflate(_tolerance);
          if (!Overlaps(reach, box))
          {
            next.Add(piece);
            continue;
          }
          reached = true;
          var result = Difference(piece, cutter.Solid) ?? Difference(piece, RetryCutter(cutter, piece));
          if (result == null)
          {
            next.Add(piece);
            continue;
          }
          cut = true;
          next.AddRange(result);
        }
        pieces = next;
        if (cut)
          anyCut = true;
        else if (reached)
          cutFailed.Add(cutter);
      }

      // Only when another cutter did cut is a single failure worth naming; otherwise the
      // solid is kept whole and the usual warning says so.
      if (anyCut)
      {
        foreach (var cutter in cutFailed)
        {
          failed.Add(cutter);
          report.Warnings.Add(cutter.Part.Role == PartRole.Inlay
            ? $"Part '{cutter.Part.DisplayName}' (line {cutter.Part.Line}): could not cut '{solid.Part.DisplayName}', together with the other cutters or on its own; the other cutters still cut, and the inlay is added as written."
            : $"Part '{cutter.Part.DisplayName}' (line {cutter.Part.Line}): could not cut '{solid.Part.DisplayName}', together with the other cutters or on its own; the other cutters still cut, and this one is added for manual work.");
        }
      }
      return pieces;
    }

    /// <summary>One boolean difference; null when it fails or leaves nothing.</summary>
    Brep[] Difference(Brep solid, Brep cutter)
    {
      if (cutter == null)
        return null;
      var result = Brep.CreateBooleanDifference(new[] { solid }, new[] { cutter }, _tolerance);
      return result == null || result.Length == 0 ? null : result;
    }

    /// <summary>
    /// Sizes each "depth: through" cutter: its profile moves along its depth axis to just
    /// before the kept solids begin and extrudes to just past where they end.
    /// </summary>
    void BuildThroughCutters(List<Built> cutters, List<Built> bases, RunReport report)
    {
      foreach (var cutter in cutters.Where(c => c.Through).ToList())
      {
        if (bases.Count == 0)
        {
          report.Errors.Add($"Part '{cutter.Part.DisplayName}' (line {cutter.Part.Line}): depth 'through' has no kept solid to go through in this element; the part is skipped.");
          cutters.Remove(cutter);
          continue;
        }

        // Every orientation's depth axis is a world axis, so the extent is one interval.
        var axis = new Vector3d(Math.Abs(cutter.DepthDirection.X), Math.Abs(cutter.DepthDirection.Y), Math.Abs(cutter.DepthDirection.Z));
        double low = double.MaxValue, high = double.MinValue;
        foreach (var b in bases)
        {
          var box = b.Solid.GetBoundingBox(true);
          low = Math.Min(low, new Vector3d(box.Min) * axis);
          high = Math.Max(high, new Vector3d(box.Max) * axis);
        }
        double margin = Math.Max(10 * _tolerance, (high - low) * 0.01);

        var shift = axis * (low - margin - new Vector3d(cutter.Plane.Origin) * axis);
        cutter.Plane = new Plane(cutter.Plane.Origin + shift, cutter.Plane.XAxis, cutter.Plane.YAxis);
        cutter.DepthDirection = axis;
        cutter.Depth = high - low + 2 * margin;
        cutter.Solid = Extrude(cutter, shift, axis * cutter.Depth);
        if (cutter.Solid == null)
        {
          report.Errors.Add($"Part '{cutter.Part.DisplayName}' (line {cutter.Part.Line}): could not build a closed solid{(cutter.Problem == null ? "" : $" ({cutter.Problem})")}.");
          cutters.Remove(cutter);
        }
      }
    }

    /// <summary>
    /// A solid thinner than about twice the model's absolute tolerance makes booleans fail,
    /// or worse, succeed with the wrong shape: a 0.004 pocket cut a board correctly at a
    /// tolerance of 0.001 and left it broken at 0.01. Pipes warn on their own and selected
    /// solids have no list dimensions, so neither is checked here.
    /// </summary>
    void WarnIfThin(Built built, RunReport report)
    {
      if (built.SourceId != Guid.Empty || built.Profile == null)
        return;
      double across;
      switch (built.Part.Shape)
      {
        case PartShape.Circle:
        case PartShape.Polygon: across = 2 * built.Width; break;
        case PartShape.Ellipse: across = 2 * Math.Min(built.Width, built.Height); break;
        case PartShape.Square: across = built.Width; break;
        default: across = Math.Min(built.Width, built.Height); break;
      }
      double thinnest = built.Through ? across : Math.Min(across, built.Depth);
      if (thinnest < 2 * _tolerance)
        report.Warnings.Add($"Part '{built.Part.DisplayName}' (line {built.Part.Line}): a size of {Invariant(thinnest)} is close to the model's absolute tolerance ({Invariant(_tolerance)}); booleans with this part may fail or come out wrong. A finer tolerance, in the list's '# Document' block or in Document Properties, helps.");
    }

    /// <summary>A kept solid with nothing more done to it. A selected one the element did not change is left alone.</summary>
    void Keep(Built built, RunReport report, Dictionary<string, List<Guid>> groups)
    {
      if (built.SourceId != Guid.Empty && !built.Changed)
        return;
      AddSolid(built, built.Solid, report, groups, isBase: true);
    }

    static bool Overlaps(BoundingBox a, BoundingBox b)
      => a.Min.X <= b.Max.X && b.Min.X <= a.Max.X
      && a.Min.Y <= b.Max.Y && b.Min.Y <= a.Max.Y
      && a.Min.Z <= b.Max.Z && b.Min.Z <= a.Max.Z;

    /// <summary>
    /// What a select part names (see Find): by its target, by its LayerName, or by its own
    /// name. Everything found joins the run's selection and is owned by the part; its
    /// closed solids, extrusions read as breps, become kept solids of the element. An
    /// object two select parts of one element both name is read once.
    /// </summary>
    List<Built> SelectSolids(Part part, RunReport report, HashSet<Guid> selected)
    {
      var solids = new List<Built>();
      var target = part.SelectTarget ?? StepTarget.FromLayer(part.LayerName);
      var found = Find(target, "select", out var problem);
      if (found == null)
      {
        report.Errors.Add($"Part '{part.DisplayName}' (line {part.Line}): {problem}.");
        return solids;
      }

      _usedSelection = true;
      // A select part builds no layer of its own: its layer takes its material here.
      if (part.LayerMaterial != null)
        ResolveLayer(part, report);
      var material = PartMaterial(part, report);
      bool readBefore = false;
      foreach (var id in found)
      {
        Own(part, id);
        Select(id);

        var obj = _doc.Objects.FindId(id);
        var brep = SolidOf(obj);
        if (brep == null)
          continue;
        if (!selected.Add(obj.Id))
        {
          readBefore = true;
          continue;
        }

        // The material a header above gives goes onto the solid as it is read, so the
        // pieces of a cut carry it with the rest of its attributes.
        if (material != null)
        {
          if (!GiveMaterial(id, material, report))
            report.Errors.Add($"Part '{part.DisplayName}' (line {part.Line}): Rhino refused to set the material of '{ObjectLabel(id)}'.");
          obj = _doc.Objects.FindId(id);
        }

        // Edge blocks act on the solid as it stands, before the element's booleans; this
        // is how an edge a cut made is reached. A changed solid goes back into its object.
        bool changed = false;
        if (part.EdgeBlocks.Count > 0)
          brep = FilletEdges.Apply(brep, part.EdgeBlocks, null, ToModel, _tolerance, report, part.DisplayName, out changed);

        solids.Add(new Built
        {
          Part = part,
          Plane = Plane.WorldXY,
          DepthDirection = Vector3d.Zero,
          Solid = brep,
          LayerIndex = obj.Attributes.LayerIndex,
          SourceId = obj.Id,
          SourceAttributes = obj.Attributes.Duplicate(),
          Changed = changed,
        });
      }

      if (readBefore)
        report.Messages.Add($"Part '{part.DisplayName}' (line {part.Line}): solids another select part of this element already read are read once.");
      return solids;
    }

    /// <summary>A copy of an object's closed solid, facing outward; null for anything that is not a closed solid.</summary>
    static Brep SolidOf(RhinoObject obj)
    {
      if (obj == null)
        return null;
      var brep = obj.Geometry is Extrusion extrusion ? extrusion.ToBrep(true) : (obj.Geometry as Brep)?.DuplicateBrep();
      if (brep == null || !brep.IsSolid)
        return null;
      if (brep.SolidOrientation == BrepSolidOrientation.Inward)
        brep.Flip();
      return brep;
    }

    // ---- Parts --------------------------------------------------------------

    Built BuildPart(Part part, ElementFamily family, RunReport report)
    {
      // A part the parser flagged as an error cannot be built correctly: a zero depth
      // has no extent, a missing one none at all. The error is already in the report,
      // so skip quietly rather than produce wrong geometry.
      if (part.HasError)
        return null;

      if (part.Generator == PartGenerator.Pipe)
        return BuildPipe(part, report);
      if (part.Generator == PartGenerator.Revolve)
        return BuildRevolve(part, report);
      if (part.Shape == PartShape.Helix)
        return BuildHelix(part, report);

      bool outline = part.Shape == PartShape.Points;
      if (outline ? part.Outline == null : !part.Height.HasValue || !part.Width.HasValue)
        return null;

      bool needsDepth = !MakesCurve(part, family);
      bool through = needsDepth && part.DepthThrough;
      if (needsDepth && !part.Depth.HasValue && !through)
        return null;

      double width = outline ? 0 : ToModel(part.Width.Value);
      double height = outline ? 0 : ToModel(part.Height.Value);
      double depth = part.Depth.HasValue ? ToModel(part.Depth.Value) : 0;
      double a = ToModel(part.PositionA);
      double b = ToModel(part.PositionB);
      double offset = ToModel(part.Offset);

      if (part.Shape == PartShape.Circle && Math.Abs(width - height) > _tolerance)
        report.Warnings.Add($"Part '{part.DisplayName}' (line {part.Line}): circle uses width as the radius; height differs and is ignored.");
      if (part.Shape == PartShape.Square && Math.Abs(width - height) > _tolerance)
        report.Warnings.Add($"Part '{part.DisplayName}' (line {part.Line}): square uses width as its side; height differs and is ignored.");

      var plane = PartGeometry.ProfilePlane(part.Orientation, a, b, offset);
      PartGeometry.Frame(part.Orientation, out _, out _, out var depthDirection);

      // A negative depth extrudes the other way from the same profile plane. Turning the
      // direction instead of the sign keeps every later step, fillet loops included,
      // working with a positive depth: loop 0 stays on the profile plane.
      if (depth < 0)
      {
        depthDirection = -depthDirection;
        depth = -depth;
      }

      var segments = Segments(part, plane, width, height, report);
      if (outline && segments == null)
        return null;
      var profile = segments != null
        ? OutlineBuilder.Join(segments, _tolerance)
        : PartGeometry.Profile(part.Shape, part.PolygonSides, plane, width, height);
      if (profile == null || !profile.IsValid)
      {
        report.Errors.Add($"Part '{part.DisplayName}' (line {part.Line}): could not build the profile curve.");
        return null;
      }

      // An outline's extents on its plane stand in for a width and a height, for the thin-part check.
      if (outline)
      {
        var flat = profile.DuplicateCurve();
        flat.Transform(Transform.PlaneToPlane(plane, Plane.WorldXY));
        var extent = flat.GetBoundingBox(true);
        width = extent.Max.X - extent.Min.X;
        height = extent.Max.Y - extent.Min.Y;
      }

      var built = new Built
      {
        Part = part,
        Plane = plane,
        DepthDirection = depthDirection,
        Width = width,
        Height = height,
        Depth = depth,
        Profile = profile,
        Segments = segments,
        LayerIndex = ResolveLayer(part, report),
        Through = through,
      };

      if (needsDepth && !through)
      {
        built.Solid = Extrude(built, Vector3d.Zero, depthDirection * depth);
        built.CanExtend = built.Solid != null && (part.EdgeBlocks.Count == 0 || part.Thread != null);
        // A thread takes no edge treatment; the parser warned about it.
        if (built.Solid != null && part.EdgeBlocks.Count > 0 && part.Thread == null)
        {
          var frame = new FilletEdges.ExtrusionFrame(plane, depthDirection, depth);
          built.Solid = FilletEdges.Apply(built.Solid, part.EdgeBlocks, frame, ToModel, _tolerance, report, part.DisplayName, out _);
        }
      }

      return built;
    }

    /// <summary>
    /// The segments of a profile drawn segment by segment: an outline from points, or a
    /// rectangle or square with rounded corners. Null for every other profile, and for
    /// corners that do not fit, which warn and stay sharp. A failed outline is an error.
    /// </summary>
    List<Curve> Segments(Part part, Plane plane, double width, double height, RunReport report)
    {
      if (part.Shape == PartShape.Points)
      {
        var segments = OutlineBuilder.FromPoints(part.Outline, plane, ToModel, _tolerance, out var problem);
        if (segments == null)
          report.Errors.Add($"Part '{part.DisplayName}' (line {part.Line}): {problem}; the part is skipped.");
        return segments;
      }

      if (part.CornerRadii.Count == 0 || (part.Shape != PartShape.Rectangle && part.Shape != PartShape.Square))
        return null;
      var radii = OutlineBuilder.ExpandCorners(part.CornerRadii.Select(ToModel).ToList());
      if (radii.All(r => r <= 0))
        return null;

      double side = part.Shape == PartShape.Square ? width : height;
      var rounded = OutlineBuilder.RoundedRectangle(plane, width, side, radii, _tolerance, out var why);
      if (rounded == null)
        report.Warnings.Add($"Part '{part.DisplayName}' (line {part.Line}): {why}; the corners stay sharp.");
      return rounded;
    }

    /// <summary>
    /// A solid of revolution: the outline, distance from the axis and height along it, turned
    /// a full turn around the part's depth axis through its position. Bottom, back and left
    /// count the height the other way, as their depth does.
    /// </summary>
    Built BuildRevolve(Part part, RunReport report)
    {
      if (part.Outline == null)
        return null;
      var plane = PartGeometry.ProfilePlane(part.Orientation, ToModel(part.PositionA), ToModel(part.PositionB), ToModel(part.Offset));
      PartGeometry.Frame(part.Orientation, out var radial, out _, out var axial);

      var solid = RevolveBuilder.Build(part.Outline, plane.Origin, radial, axial, ToModel, _tolerance,
        out var profile, out var diameter, out var length, out var problem);
      if (solid == null)
      {
        report.Errors.Add($"Part '{part.DisplayName}' (line {part.Line}): {problem}; the part is skipped.");
        return null;
      }

      return new Built
      {
        Part = part,
        Plane = plane,
        DepthDirection = axial,
        Width = diameter,
        Height = length,
        Depth = length,
        Profile = profile,
        Solid = solid,
        LayerIndex = ResolveLayer(part, report),
        CanExtend = false,
      };
    }

    /// <summary>
    /// A helix around the part's depth axis through its position, starting on the width
    /// axis side at the radius. Pitch is the rise per turn; without it, depth is the whole rise.
    /// </summary>
    Built BuildHelix(Part part, RunReport report)
    {
      if (!part.Width.HasValue || !part.Turns.HasValue || (!part.Pitch.HasValue && !part.Depth.HasValue))
        return null;
      double radius = ToModel(part.Width.Value);
      double turns = part.Turns.Value;
      double rise = part.Pitch.HasValue ? ToModel(part.Pitch.Value) * Math.Abs(turns) : ToModel(part.Depth.Value);

      var plane = PartGeometry.ProfilePlane(part.Orientation, ToModel(part.PositionA), ToModel(part.PositionB), ToModel(part.Offset));
      PartGeometry.Frame(part.Orientation, out _, out _, out var depthDirection);
      var curve = HelixBuilder.Build(plane, depthDirection, radius, turns, rise, out var problem);
      if (curve == null)
      {
        report.Errors.Add($"Part '{part.DisplayName}' (line {part.Line}): {problem}; the part is skipped.");
        return null;
      }

      return new Built
      {
        Part = part,
        Plane = plane,
        DepthDirection = depthDirection,
        Width = radius,
        Height = radius,
        Depth = Math.Abs(rise),
        Profile = curve,
        LayerIndex = ResolveLayer(part, report),
      };
    }

    /// <summary>A pipe around a curve part from this list, or around a named curve already in the model.</summary>
    Built BuildPipe(Part part, RunReport report)
    {
      var name = (part.CurveName ?? string.Empty).Trim();
      var rail = FindRail(name);
      if (rail == null)
      {
        report.Errors.Add($"Part '{part.DisplayName}' (line {part.Line}): no curve named '{name}' in the list or the model; the pipe is skipped.");
        return null;
      }

      var solid = PipeBuilder.Build(rail, part.RadiusStations, ToModel, _tolerance, _doc.ModelAngleToleranceRadians,
        out var problem, out var notice);
      if (solid == null)
      {
        report.Errors.Add($"Part '{part.DisplayName}' (line {part.Line}): {problem}.");
        return null;
      }

      // A pipe about as thin as the model tolerance is built, but booleans with it fail
      // more often than not; say so up front rather than leave the failure unexplained.
      double thinnest = part.RadiusStations.Min(s => ToModel(s.Radius));
      if (thinnest < 5 * _tolerance)
        report.Warnings.Add($"Part '{part.DisplayName}' (line {part.Line}): a radius of {Invariant(thinnest)} is close to the model's absolute tolerance ({Invariant(_tolerance)}); booleans with this pipe may fail. A finer tolerance, in the list's '# Document' block or in Document Properties, helps.");

      if (notice != null)
      {
        if (part.Role != PartRole.Keep)
        {
          report.Errors.Add($"Part '{part.DisplayName}' (line {part.Line}): {notice}, so it cannot {part.Role.ToString().ToLowerInvariant()}.");
          return null;
        }
        report.Warnings.Add($"Part '{part.DisplayName}' (line {part.Line}): {notice}; it is added as it is.");
      }

      return new Built
      {
        Part = part,
        Plane = Plane.WorldXY,
        DepthDirection = Vector3d.Zero,
        Solid = solid,
        LayerIndex = ResolveLayer(part, report),
        CanExtend = false,
        Rail = rail,
      };
    }

    Curve FindRail(string name)
    {
      if (name.Length == 0)
        return null;
      if (_rails.TryGetValue(name, out var listed))
        return listed;

      // A curve drawn by hand in the model, found by its object name.
      var settings = new ObjectEnumeratorSettings
      {
        ObjectTypeFilter = ObjectType.Curve,
        HiddenObjects = true,
        LockedObjects = true,
        DeletedObjects = false,
      };
      foreach (var obj in _doc.Objects.GetObjectList(settings))
      {
        if (string.Equals((obj.Attributes.Name ?? string.Empty).Trim(), name, StringComparison.OrdinalIgnoreCase) &&
            obj.Geometry is Curve curve)
          return curve.DuplicateCurve();
      }
      return null;
    }

    /// <summary>
    /// A second try at a cutter for a boolean that failed. A plain extrusion is extended at
    /// each end that does not lie inside the solid being cut, so an end flush with a face
    /// moves outward while the floor of a blind pocket stays where it is. A pipe around a
    /// closed curve is rebuilt with its seam turned away from where it was. Null for any
    /// other cutter, and for an extrusion with both ends inside, which are retried as they are.
    /// </summary>
    Brep RetryCutter(Built cutter, Brep solid)
    {
      if (cutter.Rail != null && cutter.Rail.IsClosed)
        return PipeBuilder.Build(cutter.Rail, cutter.Part.RadiusStations, ToModel, _tolerance,
          _doc.ModelAngleToleranceRadians, out _, out _, RetrySeamTurn);

      if (!cutter.CanExtend || cutter.Profile == null)
        return null;

      // The depth axis is a world axis, so the solid's extent along it is one interval.
      var direction = cutter.DepthDirection;
      var axis = new Vector3d(Math.Abs(direction.X), Math.Abs(direction.Y), Math.Abs(direction.Z));
      var box = solid.GetBoundingBox(true);
      double low = new Vector3d(box.Min) * axis, high = new Vector3d(box.Max) * axis;
      double start = new Vector3d(cutter.Plane.Origin) * axis;
      double end = start + (direction * axis) * cutter.Depth;
      bool Inside(double t) => t > low + _tolerance && t < high - _tolerance;

      double margin = Math.Max(_tolerance * 10, cutter.Depth * 0.001);
      double before = Inside(start) ? 0 : margin;
      double after = Inside(end) ? 0 : margin;
      if (before == 0 && after == 0)
        return null;

      return Extrude(cutter, -direction * before, direction * (cutter.Depth + before + after));
    }

    /// <summary>
    /// A part's profile moved by shift and extruded along vector, segment by segment when it
    /// was drawn that way. A part with a thread is the thread itself, from the moved profile's
    /// center along the vector.
    /// </summary>
    Brep Extrude(Built built, Vector3d shift, Vector3d vector)
    {
      if (built.Part.Thread != null)
        return BuildThread(built, shift, vector);
      if (built.Segments != null)
      {
        var moved = new List<Curve>();
        foreach (var segment in built.Segments)
        {
          var copy = segment.DuplicateCurve();
          copy.Translate(shift);
          moved.Add(copy);
        }
        return PartGeometry.Solid(moved, vector, _tolerance);
      }
      var profile = built.Profile.DuplicateCurve();
      profile.Translate(shift);
      return PartGeometry.Solid(profile, vector, _tolerance);
    }

    /// <summary>
    /// A thread along a part's depth: a threaded shank for a kept or union part, the cutter of
    /// a threaded hole for a subtract part. Null when it cannot be made; the reason is kept
    /// on the built part.
    /// </summary>
    Brep BuildThread(Built built, Vector3d shift, Vector3d vector)
    {
      var part = built.Part;
      var spec = part.Thread;
      bool inside = part.Role == PartRole.Subtract;
      double clearance = part.ThreadClearance.HasValue
        ? ToModel(part.ThreadClearance.Value)
        : inside ? ToModel(new Measure(DefaultThreadClearanceMm, LengthUnit.Millimeters)) : 0;
      var start = built.Plane.Origin + shift;
      var solid = ThreadBuilder.Build(start, start + vector, ToModel(spec.Major), ToModel(spec.Pitch), inside, clearance, _tolerance, out var problem);
      if (solid == null)
        built.Problem = $"{spec.Written} thread: {problem}";
      return solid;
    }

    static Built CloneWithSolid(Built template, Brep solid)
      => new Built
      {
        Part = template.Part,
        Plane = template.Plane,
        DepthDirection = template.DepthDirection,
        Width = template.Width,
        Height = template.Height,
        Depth = template.Depth,
        Profile = template.Profile,
        Segments = template.Segments,
        Solid = solid,
        LayerIndex = template.LayerIndex,
        CanExtend = false,
        SourceId = template.SourceId,
        SourceAttributes = template.SourceAttributes,
        Changed = template.Changed,
      };

    // ---- Document -----------------------------------------------------------

    void AddSolid(Built built, Brep brep, RunReport report, Dictionary<string, List<Guid>> groups, bool isBase)
    {
      if (built.SourceId != Guid.Empty)
      {
        AddSelected(built, brep, report, isBase);
        return;
      }

      var id = _doc.Objects.AddBrep(brep, Attributes(built.Part, built.LayerIndex, report));
      if (id == Guid.Empty)
      {
        report.Errors.Add($"Part '{built.Part.DisplayName}' (line {built.Part.Line}): Rhino refused the solid.");
        return;
      }
      Created(report, id, isBase);
      Own(built.Part, id);
      Remember(groups, built.Part, id);
    }

    /// <summary>
    /// A solid that came from a selected object goes back into that object: the first piece
    /// replaces it, keeping its id and attributes, and any further piece of a cut that split
    /// it is added beside it with a copy of those attributes.
    /// </summary>
    void AddSelected(Built built, Brep brep, RunReport report, bool isBase)
    {
      if (_replaced.Add(built.SourceId))
      {
        if (!_doc.Objects.Replace(built.SourceId, brep))
        {
          report.Errors.Add($"Part '{built.Part.DisplayName}' (line {built.Part.Line}): Rhino refused to replace the selected object {built.SourceId}.");
          return;
        }
        Changed(report, built.SourceId);
        if (isBase && !report.BaseIds.Contains(built.SourceId))
          report.BaseIds.Add(built.SourceId);
        return;
      }

      var id = _doc.Objects.AddBrep(brep, built.SourceAttributes.Duplicate());
      if (id == Guid.Empty)
      {
        report.Errors.Add($"Part '{built.Part.DisplayName}' (line {built.Part.Line}): Rhino refused the solid.");
        return;
      }
      Created(report, id, isBase);
      // A further piece of a cut belongs to the headers of the solid it came from.
      OwnLike(built.SourceId, id);
      SelectBeside(built.SourceId, id);
    }

    void AddCurve(Built built, RunReport report, Dictionary<string, List<Guid>> groups)
    {
      var id = _doc.Objects.AddCurve(built.Profile, Attributes(built.Part, built.LayerIndex, report));
      if (id == Guid.Empty)
      {
        report.Errors.Add($"Part '{built.Part.DisplayName}' (line {built.Part.Line}): Rhino refused the curve.");
        return;
      }
      Created(report, id, false);
      Own(built.Part, id);
      Remember(groups, built.Part, id);
    }

    static void Remember(Dictionary<string, List<Guid>> groups, Part part, Guid id)
    {
      if (string.IsNullOrEmpty(part.Group))
        return;
      if (!groups.TryGetValue(part.Group, out var ids))
        groups[part.Group] = ids = new List<Guid>();
      ids.Add(id);
    }

    void ApplyGroups(Dictionary<string, List<Guid>> groups, RunReport report)
    {
      foreach (var pair in groups)
      {
        // A step may have removed a grouped part since it was built.
        pair.Value.RemoveAll(id => _doc.Objects.FindId(id) == null);
        if (pair.Value.Count == 0)
          continue;
        var existing = _doc.Groups.FindName(pair.Key);
        int index = existing != null ? existing.Index : _doc.Groups.Add(pair.Key);
        if (index < 0)
        {
          report.Warnings.Add($"Could not create group '{pair.Key}'.");
          continue;
        }
        _doc.Groups.AddToGroup(index, pair.Value);
      }
    }

    /// <summary>
    /// Layer by name, created on demand with the part's color. A missing or empty name
    /// means the current layer. A "Parent::Child" path finds or creates every level, and
    /// only the last level takes the color. An unreadable color falls back to the layer
    /// default. The layer takes the part's LayerMaterial, whether or not it was there.
    /// </summary>
    int ResolveLayer(Part part, RunReport report)
    {
      int index = ResolveLayer(part.LayerName, part.LayerColor, part, report);
      SetLayerMaterial(part, report);
      return index;
    }

    /// <summary>The same for a layer a step names, colored with the header's LayerColor when it is created.</summary>
    int ResolveLayer(string layerName, string layerColor, Part part, RunReport report)
    {
      var segments = LayerSegments(layerName);
      if (segments.Length == 0)
        return _doc.Layers.CurrentLayerIndex;

      int existing = FindLayer(layerName);
      if (existing >= 0)
        return existing;

      Guid parentId = Guid.Empty;
      int index = -1;
      for (int level = 0; level < segments.Length; level++)
      {
        bool last = level == segments.Length - 1;
        var path = string.Join(ModelComponent.NamePathSeparator, segments.Take(level + 1));
        if (!(segments.Length == 1 && last))
        {
          int atLevel = _doc.Layers.FindByFullPath(path, -1);
          if (atLevel >= 0)
          {
            index = atLevel;
            parentId = _doc.Layers[atLevel].Id;
            continue;
          }
        }

        var layer = new Layer { Name = segments[level], ParentLayerId = parentId };
        if (last && !string.IsNullOrWhiteSpace(layerColor))
        {
          if (ColorParser.TryParse(layerColor, out Color color))
            layer.Color = color;
          else
            report.Warnings.Add($"Part '{part.DisplayName}' (line {part.Line}): color '{layerColor}' not recognized; layer uses the default color.");
        }

        index = _doc.Layers.Add(layer);
        if (index < 0)
        {
          report.Warnings.Add($"Part '{part.DisplayName}' (line {part.Line}): could not create layer '{path}'; using the current layer.");
          return _doc.Layers.CurrentLayerIndex;
        }
        parentId = _doc.Layers[index].Id;
      }
      return index;
    }

    /// <summary>
    /// The layer a name or a "Parent::Child" path names, or -1 when the model has none. A
    /// plain name matches a layer of that name wherever it sits, as it always has.
    /// </summary>
    int FindLayer(string layerName)
    {
      var segments = LayerSegments(layerName);
      if (segments.Length == 0)
        return -1;
      if (segments.Length == 1)
        return _doc.Layers.FindName(segments[0])?.Index ?? -1;
      return _doc.Layers.FindByFullPath(string.Join(ModelComponent.NamePathSeparator, segments), -1);
    }

    static string[] LayerSegments(string layerName)
      => string.IsNullOrWhiteSpace(layerName)
        ? new string[0]
        : layerName.Split(new[] { ModelComponent.NamePathSeparator }, StringSplitOptions.RemoveEmptyEntries)
            .Select(s => s.Trim())
            .Where(s => s.Length > 0)
            .ToArray();

    // ---- Units --------------------------------------------------------------

    static string Invariant(double value)
      => value.ToString("0.####", System.Globalization.CultureInfo.InvariantCulture);

    /// <summary>A tolerance-sized number, with enough places to show it.</summary>
    static string Fine(double value)
      => value.ToString("0.##########", System.Globalization.CultureInfo.InvariantCulture);

    /// <summary>A length in model units. A number without a unit is in the list's unit, or already in model units when the list names none.</summary>
    double ToModel(Measure measure)
    {
      var unit = measure.Unit == LengthUnit.Model ? _listUnit : measure.Unit;
      if (unit == LengthUnit.Model)
        return measure.Value;
      return measure.Value * RhinoMath.UnitScale(ToUnitSystem(unit), _doc.ModelUnitSystem);
    }

    static UnitSystem ToUnitSystem(LengthUnit unit)
    {
      switch (unit)
      {
        case LengthUnit.Millimeters: return UnitSystem.Millimeters;
        case LengthUnit.Centimeters: return UnitSystem.Centimeters;
        case LengthUnit.Meters: return UnitSystem.Meters;
        case LengthUnit.Inches: return UnitSystem.Inches;
        case LengthUnit.Feet: return UnitSystem.Feet;
        default: return UnitSystem.None;
      }
    }
  }
}
