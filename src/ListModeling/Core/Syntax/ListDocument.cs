using System;
using System.Collections.Generic;
using System.Linq;

namespace ListModeling.Core.Syntax
{
  /// <summary>Which face of the model a part is drawn on. Decides the axis mapping.</summary>
  public enum Orientation { Top, Bottom, Front, Back, Right, Left }

  /// <summary>
  /// Profile drawn before the depth is applied. A square is a rectangle with one side for
  /// both axes; Points is an outline drawn from the part's points; Helix is a curve that
  /// winds around the depth axis, for a pipe to follow. New members go at the end: the
  /// Steps route reads its option index as one, and offers the first four only.
  /// </summary>
  public enum PartShape { Rectangle, Circle, Ellipse, Polygon, Square, Points, Helix }

  /// <summary>How one line of a points outline reaches its end from the point before it.</summary>
  public enum OutlineSegmentKind { Line, Arc, Bezier }

  /// <summary>
  /// One line of a points outline, measured on the profile plane from the part's position.
  /// Values hold pairs in order: a line's end (x, y); an arc's point on the way and its end
  /// (mx, my, ex, ey); a cubic Bezier curve's two control points and its end (ax, ay, bx,
  /// by, ex, ey). The first segment is always a line: its pair is where the outline starts.
  /// </summary>
  public sealed class OutlineSegment
  {
    public OutlineSegment(OutlineSegmentKind kind, IList<Measure> values, int line)
    {
      Kind = kind;
      Values = new List<Measure>(values).AsReadOnly();
      Line = line;
    }

    public OutlineSegmentKind Kind { get; }
    public IReadOnlyList<Measure> Values { get; }
    public int Line { get; }

    /// <summary>How many numbers a segment of a kind is written with.</summary>
    public static int ValueCount(OutlineSegmentKind kind)
      => kind == OutlineSegmentKind.Arc ? 4 : kind == OutlineSegmentKind.Bezier ? 6 : 2;
  }

  /// <summary>
  /// One word of a part's "actions" value. Extrude, Curve, Pipe, Select and Revolve say how
  /// the geometry is made; Subtract, Union and Inlay say what the resulting solid does in
  /// its element. New members go at the end.
  /// </summary>
  public enum PartAction { Extrude, Subtract, Union, Curve, Pipe, Select, Revolve, Inlay }

  /// <summary>
  /// How a part makes its geometry: the first slot of its actions. Select takes the solids
  /// already on the part's layer instead of making new ones; Revolve turns the part's
  /// outline a full turn around its depth axis.
  /// </summary>
  public enum PartGenerator { Extrude, Curve, Pipe, Select, Revolve }

  /// <summary>
  /// What a part's solid does in its element: the second slot of its actions. An inlay
  /// cuts the kept solids it reaches, as subtract does, and then stays as its own object.
  /// </summary>
  public enum PartRole { Keep, Subtract, Union, Inlay }

  /// <summary>One place of a part built at several places: two coordinates on its profile plane.</summary>
  public readonly struct PlanePosition
  {
    public PlanePosition(Measure a, Measure b, int line)
    {
      A = a;
      B = b;
      Line = line;
    }

    /// <summary>First plane coordinate, as position's first value.</summary>
    public Measure A { get; }
    /// <summary>Second plane coordinate, as position's second value.</summary>
    public Measure B { get; }
    public int Line { get; }
  }

  /// <summary>
  /// The direction fillet loops are counted along. Extrusion follows the part's own depth
  /// axis (0 is the profile plane, 1 the far end); X, Y and Z count from the lowest
  /// coordinate on that world axis.
  /// </summary>
  public enum FilletAxis { Extrusion, X, Y, Z }

  /// <summary>Length unit written after a number. Model means "use the document's units".</summary>
  public enum LengthUnit { Model, Millimeters, Centimeters, Meters, Inches, Feet }

  public enum DiagnosticLevel { Info, Warning, Error }

  /// <summary>A number with an optional unit, exactly as written in the list.</summary>
  public readonly struct Measure
  {
    public Measure(double value, LengthUnit unit)
    {
      Value = value;
      Unit = unit;
    }

    public double Value { get; }
    public LengthUnit Unit { get; }

    public override string ToString() => Value.ToString("0.####", System.Globalization.CultureInfo.InvariantCulture) + Units.Suffix(Unit);
  }

  /// <summary>A parse or run message tied to a source line (1-based; 0 when not line specific).</summary>
  /// <summary>
  /// Which coordinate of a profile a position line writes: one of the two on the
  /// orientation plane, the one along its depth axis, or a world coordinate that the
  /// orientation maps onto one of those three.
  /// </summary>
  enum CoordinateSlot { PlaneA, PlaneB, Depth, WorldX, WorldY, WorldZ }

  /// <summary>The kind of line that wrote a coordinate, so an empty line drops only its own kind.</summary>
  enum CoordinateSource { Position, Offset, XPosition, YPosition, ZPosition }

  /// <summary>One coordinate written by one line, in the order the lines were applied.</summary>
  readonly struct CoordinateWrite
  {
    public CoordinateWrite(CoordinateSource source, CoordinateSlot slot, Measure value)
    {
      Source = source;
      Slot = slot;
      Value = value;
    }

    public CoordinateSource Source { get; }
    public CoordinateSlot Slot { get; }
    public Measure Value { get; }
  }

  public sealed class Diagnostic
  {
    public Diagnostic(DiagnosticLevel level, int line, string message)
    {
      Level = level;
      Line = line;
      Message = message;
    }

    public DiagnosticLevel Level { get; }
    public int Line { get; }
    public string Message { get; }

    public override string ToString()
      => Line > 0 ? $"{Level} (line {Line}): {Message}" : $"{Level}: {Message}";
  }

  /// <summary>One layer of a document block's layer tree: a name, an optional color, and the layers under it.</summary>
  public sealed class DocumentLayer
  {
    public DocumentLayer(string name, string color, int line)
    {
      Name = name;
      Color = color;
      Line = line;
    }

    /// <summary>One level of a layer path, never holding "::".</summary>
    public string Name { get; }
    /// <summary>The color as written, in any form LayerColor accepts; null when the line gives none.</summary>
    public string Color { get; set; }
    public int Line { get; }
    public List<DocumentLayer> Children { get; } = new List<DocumentLayer>();
  }

  /// <summary>One value a list can give a material: its key, and what a value of it may be.</summary>
  public sealed class MaterialValue
  {
    internal MaterialValue(string key, bool isColor, double min, double max)
    {
      Key = key;
      IsColor = isColor;
      Min = min;
      Max = max;
    }

    /// <summary>The key as a list writes it, which is also its normalized form.</summary>
    public string Key { get; }
    /// <summary>True for a color, in any form LayerColor accepts; false for a number.</summary>
    public bool IsColor { get; }
    /// <summary>A number's range, ends included. A number outside it is moved to the nearest end.</summary>
    public double Min { get; }
    public double Max { get; }

    /// <summary>
    /// Every value of a material, in the order the writer writes them. This table alone says
    /// what a key under a material means; the runner gives each key its name in Rhino.
    /// </summary>
    public static readonly IReadOnlyList<MaterialValue> Table = new[]
    {
      new MaterialValue("color", true, 0, 0),
      new MaterialValue("metallic", false, 0, 1),
      new MaterialValue("roughness", false, 0, 1),
      new MaterialValue("opacity", false, 0, 1),
      new MaterialValue("ior", false, 1, double.PositiveInfinity),
      new MaterialValue("clearcoat", false, 0, 1),
      new MaterialValue("emission", true, 0, 0),
    };
  }

  /// <summary>
  /// One material of a document block's materials tree: a name, and either the values that
  /// describe it or the file it is loaded from. A value that is not written keeps Rhino's
  /// default.
  /// </summary>
  public sealed class DocumentMaterial
  {
    public DocumentMaterial(string name, int line)
    {
      Name = name;
      Line = line;
    }

    /// <summary>The name as written, trimmed and without quotes around it. Names are compared without regard to case.</summary>
    public string Name { get; }
    /// <summary>The line that first declared the material.</summary>
    public int Line { get; }

    /// <summary>The colors written, by MaterialValue key, as text in any form LayerColor accepts.</summary>
    public Dictionary<string, string> Colors { get; } = new Dictionary<string, string>(StringComparer.Ordinal);
    /// <summary>The numbers written, by MaterialValue key, each inside its range.</summary>
    public Dictionary<string, double> Numbers { get; } = new Dictionary<string, double>(StringComparer.Ordinal);

    /// <summary>The ".rmtl" file the material is loaded from, as written and without quotes; null when it is described by values.</summary>
    public string File { get; set; }
    /// <summary>The line that names the file; 0 when there is none.</summary>
    public int FileLine { get; set; }

    /// <summary>Lines under the material the parser did not recognize, kept so the writer can round-trip them.</summary>
    public List<KeyValuePair<string, string>> Extra { get; } = new List<KeyValuePair<string, string>>();

    public bool HasValues => Colors.Count > 0 || Numbers.Count > 0;

    /// <summary>True for a path that names a material file: it ends in ".rmtl", in any letter case.</summary>
    public static bool IsFile(string path)
      => ImportFiles.FileName(path).EndsWith(".rmtl", StringComparison.OrdinalIgnoreCase);

    /// <summary>How material names are compared: without regard to case and to spaces around them.</summary>
    public static bool SameName(string a, string b)
      => string.Equals((a ?? string.Empty).Trim(), (b ?? string.Empty).Trim(), StringComparison.OrdinalIgnoreCase);
  }

  /// <summary>
  /// What a "# Document" block says about the whole list: the unit of numbers written
  /// without one, the absolute tolerance the run works at, the name of the model the list
  /// builds, the layers to make first, and the materials to make.
  /// </summary>
  public sealed class DocumentSettings
  {
    /// <summary>Line of the first "# Document" header; 0 when the list has none.</summary>
    public int Line { get; set; }

    /// <summary>The unit of every number written without one. Model means the document's units.</summary>
    public LengthUnit Units { get; set; } = LengthUnit.Model;

    /// <summary>The absolute tolerance the run works at in place of the document's; null for the document's.</summary>
    public Measure? Tolerance { get; set; }

    /// <summary>
    /// The Rhino model the list builds, as ModelFileName reads the "FileName" line: it ends
    /// in ".3dm" and keeps a folder written in front of it. Null when the list names none.
    /// </summary>
    public string FileName { get; set; }

    /// <summary>The layer tree, top level first, in the order written.</summary>
    public List<DocumentLayer> Layers { get; } = new List<DocumentLayer>();

    /// <summary>The materials the list declares, in the order written, each name once.</summary>
    public List<DocumentMaterial> Materials { get; } = new List<DocumentMaterial>();

    /// <summary>The declared material of a name; null when the list declares none of that name.</summary>
    public DocumentMaterial FindMaterial(string name)
      => Materials.FirstOrDefault(m => DocumentMaterial.SameName(m.Name, name));

    /// <summary>Lines of the block the parser did not recognize, kept so the writer can round-trip them.</summary>
    public List<KeyValuePair<string, string>> Extra { get; } = new List<KeyValuePair<string, string>>();

    public bool HasBlock => Line > 0;

    /// <summary>Every declared layer with its full "Parent::Child" path, parents first.</summary>
    public IEnumerable<KeyValuePair<string, DocumentLayer>> LayerPaths()
    {
      var stack = new Stack<KeyValuePair<string, DocumentLayer>>();
      for (int i = Layers.Count - 1; i >= 0; i--)
        stack.Push(new KeyValuePair<string, DocumentLayer>(Layers[i].Name, Layers[i]));
      while (stack.Count > 0)
      {
        var item = stack.Pop();
        yield return item;
        var children = item.Value.Children;
        for (int i = children.Count - 1; i >= 0; i--)
          stack.Push(new KeyValuePair<string, DocumentLayer>(item.Key + "::" + children[i].Name, children[i]));
      }
    }
  }

  /// <summary>The whole list: a sequence of elements plus what the parser had to say about it.</summary>
  public sealed class ListDocument
  {
    /// <summary>The "# Document" block; empty settings when the list has none.</summary>
    public DocumentSettings Settings { get; } = new DocumentSettings();

    public List<Element> Elements { get; } = new List<Element>();
    public List<Diagnostic> Diagnostics { get; } = new List<Diagnostic>();

    public bool HasErrors => Diagnostics.Any(d => d.Level == DiagnosticLevel.Error);

    public IEnumerable<Part> AllParts => Elements.SelectMany(e => e.Parts);
  }

  /// <summary>
  /// A level 1 header: the operation applied across its parts. Type is the word after
  /// "Element:" (Boolean, BooleanDifference, BooleanUnion, Loft, ...), kept as written.
  /// </summary>
  public sealed class Element
  {
    public Element(string kind, string type, int line)
    {
      Kind = string.IsNullOrWhiteSpace(kind) ? "Element" : kind;
      Type = string.IsNullOrWhiteSpace(type) ? "Boolean" : type;
      Line = line;
    }

    /// <summary>"Element" or "Part"; only informational.</summary>
    public string Kind { get; }
    public string Type { get; set; }
    public int Line { get; }
    public List<Part> Parts { get; } = new List<Part>();

    public ElementFamily Family => ElementTypes.FamilyOf(Type);
  }

  /// <summary>How the runner treats an element type.</summary>
  public enum ElementFamily
  {
    /// <summary>Boolean, BooleanDifference, Solid: solids per part, cutters subtract.</summary>
    Solid,
    /// <summary>BooleanUnion: all extruded parts are unioned first.</summary>
    Union,
    /// <summary>Loft, Sweep1, Sweep2, Revolve, Patch, Cap: planned; profiles only for now.</summary>
    Surface,
    Unknown,
  }

  public static class ElementTypes
  {
    public static readonly string[] Solid = { "Boolean", "BooleanDifference", "Difference", "Solid" };
    public static readonly string[] Union = { "BooleanUnion", "Union" };
    public static readonly string[] Surface = { "Loft", "Sweep1", "Sweep2", "Revolve", "Patch", "Cap", "Surface" };

    public static ElementFamily FamilyOf(string type)
    {
      if (string.IsNullOrWhiteSpace(type))
        return ElementFamily.Solid;
      var key = type.Replace(" ", "").Replace("_", "").Replace("-", "");
      if (Solid.Any(s => s.Equals(key, StringComparison.OrdinalIgnoreCase)))
        return ElementFamily.Solid;
      if (Union.Any(s => s.Equals(key, StringComparison.OrdinalIgnoreCase)))
        return ElementFamily.Union;
      if (Surface.Any(s => s.Equals(key, StringComparison.OrdinalIgnoreCase)))
        return ElementFamily.Surface;
      return ElementFamily.Unknown;
    }
  }

  /// <summary>
  /// One point of a pipe's radius. Parameter is null for a constant radius; otherwise it
  /// is a parameter on the rail curve, or a percentage of the rail's length when IsPercent.
  /// </summary>
  public readonly struct RadiusStation
  {
    public RadiusStation(double? parameter, bool isPercent, Measure radius)
    {
      Parameter = parameter;
      IsPercent = isPercent;
      Radius = radius;
    }

    public double? Parameter { get; }
    public bool IsPercent { get; }
    public Measure Radius { get; }
  }

  /// <summary>
  /// One "select" or "at" line of an edge block with the radius (or chamfer distance) that
  /// goes with it. Loops lists the selected loop indices (0 or 1) along Axis; Planes lists
  /// the world coordinates an "at" line picks loops at, inside a face group, and is empty
  /// when the loops are numbered. Radii has one entry per loop or plane, in the same
  /// order: one value covers the whole loop, several values go edge by edge, where 0
  /// skips an edge. Fewer entries than loops means the last entry repeats.
  /// </summary>
  public sealed class FilletSelection
  {
    public FilletSelection(FilletAxis axis, int line)
    {
      Axis = axis;
      Line = line;
    }

    public FilletAxis Axis { get; }
    public int Line { get; }
    public List<int> Loops { get; } = new List<int>();
    public List<Measure> Planes { get; } = new List<Measure>();
    public List<List<Measure>> Radii { get; } = new List<List<Measure>>();

    /// <summary>How many loops the selection names, by number or by coordinate.</summary>
    public int LoopCount => Loops.Count + Planes.Count;

    public FilletSelection Clone()
    {
      var copy = new FilletSelection(Axis, Line);
      copy.Loops.AddRange(Loops);
      copy.Planes.AddRange(Planes);
      foreach (var entry in Radii)
        copy.Radii.Add(new List<Measure>(entry));
      return copy;
    }
  }

  /// <summary>
  /// The selections of one filletEdge or chamferEdge block, in the order written. When two
  /// selections name the same edge, the first one wins.
  /// </summary>
  public sealed class FilletSpec
  {
    public List<FilletSelection> Selections { get; } = new List<FilletSelection>();

    public FilletSpec Clone()
    {
      var copy = new FilletSpec();
      foreach (var selection in Selections)
        copy.Selections.Add(selection.Clone());
      return copy;
    }
  }

  /// <summary>What an edge block does to the edges it selects.</summary>
  public enum EdgeBlockKind { Fillet, Chamfer }

  /// <summary>
  /// One filletEdge or chamferEdge block of a part. A part's blocks are applied in the
  /// order written, each to the solid the block before it left.
  /// </summary>
  public sealed class EdgeBlock
  {
    public EdgeBlock(EdgeBlockKind kind, FilletSpec spec, int line)
    {
      Kind = kind;
      Spec = spec;
      Line = line;
    }

    public EdgeBlockKind Kind { get; }
    public FilletSpec Spec { get; }
    public int Line { get; }

    /// <summary>The key the block is written with.</summary>
    public string Word => Kind == EdgeBlockKind.Chamfer ? "chamferEdge" : "filletEdge";

    public EdgeBlock Clone() => new EdgeBlock(Kind, Spec.Clone(), Line);
  }

  /// <summary>
  /// One modeled piece: a header with no deeper header under it, with the values of every
  /// header above it already applied. Every dimension is optional at parse time; the
  /// runner reports what is missing.
  /// </summary>
  public sealed class Part
  {
    public Part(string name, int line)
    {
      Name = string.IsNullOrWhiteSpace(name) ? "Part" : name.Trim();
      Line = line;
    }

    public string Name { get; set; }
    public int Line { get; }

    /// <summary>
    /// The line of the header this part was first written under. A part that a repeated
    /// header or a group reference builds again has the line of that repeat as its Line
    /// and keeps this one, so two builds of one written part can be told as one. 0 for a
    /// part the parser did not make.
    /// </summary>
    internal int DefinitionLine { get; set; }

    /// <summary>Group identifier from a "### group:id" header; null when not grouped.</summary>
    public string Group { get; set; }

    /// <summary>
    /// For a grouped part built again by a repeated header or a "group:id[n]" reference, its
    /// place in the group counting from 0; null for a part built where it is written.
    /// </summary>
    public int? GroupIndex { get; set; }

    /// <summary>Layer name, or a nested layer path joined with "::" (Rhino's separator).</summary>
    public string LayerName { get; set; }
    public string LayerColor { get; set; }

    /// <summary>
    /// The material a "LayerMaterial" line gives the layer LayerName names; null when not
    /// written, and when there is no LayerName for it.
    /// </summary>
    public string LayerMaterial { get; set; }
    /// <summary>The line of the "LayerMaterial" line that gave LayerMaterial; 0 for none.</summary>
    public int LayerMaterialLine { get; set; }

    /// <summary>
    /// The material a "set-material" line gives every object the part adds to the model;
    /// null when not written. Always null for a sequence, where the line is a step.
    /// </summary>
    public string Material { get; set; }
    /// <summary>The line of the "set-material" line that gave Material; 0 for none.</summary>
    public int MaterialLine { get; set; }

    public Orientation Orientation { get; set; } = Orientation.Top;
    public PartShape Shape { get; set; } = PartShape.Rectangle;
    /// <summary>True when the list named the shape; a bare "radius" then does not imply a circle.</summary>
    public bool ShapeSet { get; set; }
    public int PolygonSides { get; set; } = 6;
    public Measure? Height { get; set; }
    public Measure? Width { get; set; }
    /// <summary>Extrusion distance along the depth axis; a negative depth extrudes the other way.</summary>
    public Measure? Depth { get; set; }
    /// <summary>
    /// True for "depth: through": a cutter that runs through the full extent of the
    /// element's kept solids along its depth axis. Depth is null then.
    /// </summary>
    public bool DepthThrough { get; set; }

    /// <summary>First plane coordinate (x for top/bottom/front/back, y for left/right).</summary>
    public Measure PositionA { get; set; } = new Measure(0, LengthUnit.Model);
    /// <summary>Second plane coordinate (y for top/bottom, z for the others).</summary>
    public Measure PositionB { get; set; } = new Measure(0, LengthUnit.Model);
    /// <summary>Optional start along the depth axis; the profile is lifted here before extruding.</summary>
    public Measure Offset { get; set; } = new Measure(0, LengthUnit.Model);

    /// <summary>
    /// Every coordinate the parser read for this part, in order. The orientation can come
    /// after the coordinates or from a header above, so the parser keeps this log and turns
    /// it into PositionA, PositionB and Offset once every line is applied.
    /// </summary>
    internal List<CoordinateWrite> Coordinates { get; } = new List<CoordinateWrite>();

    /// <summary>Name of the curve a pipe follows: a curve part in the same list, or a named curve in the model.</summary>
    public string CurveName { get; set; }

    /// <summary>
    /// Every radius the list gave this part. A plain "radius: 2" is one station with no
    /// parameter and also sets Width and Height; a nested block gives one station per line.
    /// </summary>
    public List<RadiusStation> RadiusStations { get; } = new List<RadiusStation>();

    /// <summary>
    /// The filletEdge and chamferEdge blocks, in the order written. The blocks a header
    /// writes replace all the blocks it got from the headers above it.
    /// </summary>
    public List<EdgeBlock> EdgeBlocks { get; } = new List<EdgeBlock>();

    /// <summary>The selections of the first filletEdge block; null when the part has none.</summary>
    public FilletSpec Fillet => EdgeBlocks.FirstOrDefault(b => b.Kind == EdgeBlockKind.Fillet)?.Spec;

    /// <summary>
    /// Set when a header's lines start: its first edge block replaces the ones from above,
    /// and the blocks after it in the same header are added to it.
    /// </summary>
    internal bool EdgeBlocksReplace { get; set; }

    /// <summary>The outline a "points" line gives, in order; null when the part has none.</summary>
    public List<OutlineSegment> Outline { get; set; }

    /// <summary>
    /// "cornerRadius" values as written, one to four, for a rectangle or a square: like CSS
    /// border-radius, top left, top right, bottom right, bottom left.
    /// </summary>
    public List<Measure> CornerRadii { get; } = new List<Measure>();

    /// <summary>
    /// The places a "positions" line gives, in order: one copy of the part is built at each,
    /// in place of its position. Empty when the part is built once.
    /// </summary>
    public List<PlanePosition> Positions { get; } = new List<PlanePosition>();

    /// <summary>A helix's number of turns, fractions allowed; negative winds the other way. Null when not written.</summary>
    public double? Turns { get; set; }

    /// <summary>A helix's rise per turn; null when not written, and then depth gives the whole rise.</summary>
    public Measure? Pitch { get; set; }

    /// <summary>
    /// The thread a "thread" line names, for a circle part: a kept or union part becomes a
    /// threaded shank, a subtract part the cutter of a threaded hole. Null when not written.
    /// </summary>
    public ThreadSpec Thread { get; set; }

    /// <summary>
    /// The diametral clearance a thread takes: a shank is made that much smaller across, a
    /// hole's cutter that much larger. Null when not written: 0.3 mm for a cutter, none for a shank.
    /// </summary>
    public Measure? ThreadClearance { get; set; }

    /// <summary>
    /// The file an "Import" line names, as written and without the quotes around it; null
    /// when the part imports nothing. A sequence and a select part never have one.
    /// </summary>
    public string ImportPath { get; set; }

    /// <summary>The line of the "Import" line that gave ImportPath; 0 when the part imports nothing.</summary>
    public int ImportLine { get; set; }

    /// <summary>
    /// True for a part that brings a file into the model as a block and places it. It
    /// builds no shape of its own: its position lines say where the block goes.
    /// </summary>
    public bool IsImport => !string.IsNullOrEmpty(ImportPath);

    /// <summary>
    /// True for an import read as solids: an "Import" of a Rhino model with "actions:
    /// select" among the header's own lines. The model's closed solids come in as plain
    /// objects, placed as an import is, and are kept solids of the element, which its
    /// subtract and union parts cut and join. False for an import placed as a block.
    /// </summary>
    public bool ImportsSolids { get; set; }

    /// <summary>
    /// Degrees an import is turned about its depth axis, counter to the clock as seen from
    /// the tip of that axis; null when not written.
    /// </summary>
    public double? Rotation { get; set; }

    /// <summary>Action words as written, unknown words left out.</summary>
    public List<PartAction> Actions { get; } = new List<PartAction>();

    /// <summary>Keys the parser did not recognize, kept so the writer can round-trip them.</summary>
    public Dictionary<string, string> Extra { get; } = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

    /// <summary>
    /// True for a sequence: a header whose own lines hold steps. It builds nothing from
    /// its own shape; its steps act on what is selected, in order.
    /// </summary>
    public bool IsSequence { get; set; }

    /// <summary>A sequence's steps in the order written; empty for any other part.</summary>
    public List<Step> Steps { get; } = new List<Step>();

    /// <summary>
    /// A select part's target: what it names, or its own name when it names nothing and
    /// has no LayerName. Null means it reads its LayerName, as a select part always has.
    /// </summary>
    public StepTarget SelectTarget { get; set; }

    /// <summary>
    /// The header names that own what this part builds, outermost first and ending with its
    /// own name: the headers it was written under and the ones open around where it is built.
    /// </summary>
    public List<string> Path { get; } = new List<string>();

    /// <summary>A sequence's own lines gave it a shape, a size or a position, which steps do not use.</summary>
    internal bool StepsIgnoreShape { get; set; }

    /// <summary>A sequence's own lines hold an action word that could not be read: the first such line.</summary>
    internal int UnreadableActionLine { get; set; }

    /// <summary>Words that build a part, written among a sequence's action words, with their lines.</summary>
    internal List<KeyValuePair<int, string>> StepPartWords { get; } = new List<KeyValuePair<int, string>>();

    /// <summary>
    /// The line of an "Import" among the own lines of a header that runs steps or selects,
    /// which cannot do both; 0 for none.
    /// </summary>
    internal int ImportConflictLine { get; set; }

    /// <summary>
    /// What an import's own lines give that an import does not use (a shape, a size, an
    /// edge block, a word that builds a part), as written and in the order written.
    /// </summary>
    internal List<string> ImportUnused { get; } = new List<string>();

    /// <summary>True once any property line has been applied to this part, including lines from the headers above it.</summary>
    public bool HasProperties { get; set; }

    /// <summary>
    /// True when this part carries an error diagnostic, which means it cannot be built
    /// correctly and the runner skips it. Values the parser could resolve to a default
    /// produce a warning instead and the part is still built.
    /// </summary>
    public bool HasError { get; set; }

    /// <summary>The first of extrude, curve or pipe in the actions; extrude when none is named.</summary>
    public PartGenerator Generator
    {
      get
      {
        foreach (var action in Actions)
        {
          switch (action)
          {
            case PartAction.Extrude: return PartGenerator.Extrude;
            case PartAction.Curve: return PartGenerator.Curve;
            case PartAction.Pipe: return PartGenerator.Pipe;
            case PartAction.Select: return PartGenerator.Select;
            case PartAction.Revolve: return PartGenerator.Revolve;
          }
        }
        return PartGenerator.Extrude;
      }
    }

    /// <summary>The first of subtract, union or inlay in the actions; keep when none is named. A curve always keeps.</summary>
    public PartRole Role
    {
      get
      {
        if (Generator == PartGenerator.Curve)
          return PartRole.Keep;
        foreach (var action in Actions)
        {
          if (action == PartAction.Subtract)
            return PartRole.Subtract;
          if (action == PartAction.Union)
            return PartRole.Union;
          if (action == PartAction.Inlay)
            return PartRole.Inlay;
        }
        return PartRole.Keep;
      }
    }

    /// <summary>
    /// One word summing up the actions: curve, pipe or select for those generators,
    /// otherwise the role of the solid (subtract, union), or extrude or revolve when it is
    /// simply kept.
    /// </summary>
    public PartAction PrimaryAction
    {
      get
      {
        switch (Generator)
        {
          case PartGenerator.Curve: return PartAction.Curve;
          case PartGenerator.Pipe: return PartAction.Pipe;
          case PartGenerator.Select: return PartAction.Select;
        }
        switch (Role)
        {
          case PartRole.Subtract: return PartAction.Subtract;
          case PartRole.Union: return PartAction.Union;
          case PartRole.Inlay: return PartAction.Inlay;
          default: return Generator == PartGenerator.Revolve ? PartAction.Revolve : PartAction.Extrude;
        }
      }
    }

    public bool HasAction(PartAction action) => Actions.Contains(action);

    public bool HasAllDimensions
      => Shape == PartShape.Points ? Outline != null && Depth.HasValue : Height.HasValue && Width.HasValue && Depth.HasValue;

    public string DisplayName
      => string.IsNullOrEmpty(Group) ? Name
      : GroupIndex.HasValue ? $"{Name} [group:{Group}][{GroupIndex.Value}]"
      : $"{Name} [group:{Group}]";

    /// <summary>A copy that shares nothing with this part, so changing one leaves the other alone.</summary>
    public Part Clone()
    {
      var copy = new Part(Name, Line)
      {
        DefinitionLine = DefinitionLine,
        Group = Group,
        GroupIndex = GroupIndex,
        LayerName = LayerName,
        LayerColor = LayerColor,
        LayerMaterial = LayerMaterial,
        LayerMaterialLine = LayerMaterialLine,
        Material = Material,
        MaterialLine = MaterialLine,
        Orientation = Orientation,
        Shape = Shape,
        ShapeSet = ShapeSet,
        PolygonSides = PolygonSides,
        Height = Height,
        Width = Width,
        Depth = Depth,
        DepthThrough = DepthThrough,
        PositionA = PositionA,
        PositionB = PositionB,
        Offset = Offset,
        CurveName = CurveName,
        EdgeBlocksReplace = EdgeBlocksReplace,
        Outline = Outline == null ? null : new List<OutlineSegment>(Outline),
        Turns = Turns,
        Pitch = Pitch,
        Thread = Thread,
        ThreadClearance = ThreadClearance,
        ImportPath = ImportPath,
        ImportLine = ImportLine,
        ImportsSolids = ImportsSolids,
        Rotation = Rotation,
        ImportConflictLine = ImportConflictLine,
        HasProperties = HasProperties,
        HasError = HasError,
        IsSequence = IsSequence,
        SelectTarget = SelectTarget,
        StepsIgnoreShape = StepsIgnoreShape,
        UnreadableActionLine = UnreadableActionLine,
      };
      copy.RadiusStations.AddRange(RadiusStations);
      copy.CornerRadii.AddRange(CornerRadii);
      copy.Positions.AddRange(Positions);
      foreach (var block in EdgeBlocks)
        copy.EdgeBlocks.Add(block.Clone());
      copy.Coordinates.AddRange(Coordinates);
      copy.Actions.AddRange(Actions);
      copy.Steps.AddRange(Steps);
      copy.Path.AddRange(Path);
      copy.StepPartWords.AddRange(StepPartWords);
      copy.ImportUnused.AddRange(ImportUnused);
      foreach (var pair in Extra)
        copy.Extra[pair.Key] = pair.Value;
      return copy;
    }
  }
}
