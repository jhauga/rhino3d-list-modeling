using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text;

namespace ListModeling.Core.Syntax
{
  /// <summary>
  /// Writes a ListDocument back out in the same Markdown form the parser reads, so a
  /// list generated from a selection or built step by step can be edited and rerun.
  /// Properties use "- " bullets; nested lines are indented two spaces per level.
  /// </summary>
  public static class ListWriter
  {
    public static string Write(ListDocument doc)
    {
      var sb = new StringBuilder();
      WriteSettings(sb, doc.Settings);
      foreach (var element in doc.Elements)
      {
        if (sb.Length > 0)
          sb.AppendLine();
        sb.Append("# ").Append(element.Kind).Append(": ").AppendLine(element.Type);

        string lastGroupParent = null;
        foreach (var part in element.Parts)
        {
          sb.AppendLine();
          if (part.Group != null)
          {
            if (lastGroupParent != part.Name)
            {
              sb.Append("## ").AppendLine(part.Name);
              sb.AppendLine();
              lastGroupParent = part.Name;
            }
            sb.Append("### group:").AppendLine(part.Group);
          }
          else
          {
            sb.Append("## ").AppendLine(part.Name);
            lastGroupParent = null;
          }
          sb.AppendLine();
          WriteProperties(sb, part);
        }
      }
      return sb.ToString();
    }

    /// <summary>The "# Document" block, first, when the list has one or its settings say anything.</summary>
    static void WriteSettings(StringBuilder sb, DocumentSettings settings)
    {
      bool any = settings.Units != LengthUnit.Model || settings.Tolerance.HasValue
        || !string.IsNullOrEmpty(settings.FileName)
        || settings.Layers.Count > 0 || settings.Materials.Count > 0 || settings.Extra.Count > 0;
      if (!settings.HasBlock && !any)
        return;

      sb.AppendLine("# Document");
      if (!any)
        return;
      sb.AppendLine();
      if (settings.Units != LengthUnit.Model)
        Line(sb, 0, "units: " + Units.Suffix(settings.Units));
      if (settings.Tolerance.HasValue)
      {
        var tolerance = settings.Tolerance.Value;
        Line(sb, 0, "tolerance: " + tolerance.Value.ToString("0.##########", CultureInfo.InvariantCulture) + Units.Suffix(tolerance.Unit));
      }
      if (!string.IsNullOrEmpty(settings.FileName))
        Line(sb, 0, "FileName: " + settings.FileName);
      if (settings.Layers.Count > 0)
      {
        Line(sb, 0, "layers:");
        WriteLayers(sb, settings.Layers, 1);
      }
      if (settings.Materials.Count > 0)
      {
        Line(sb, 0, "materials:");
        foreach (var material in settings.Materials)
          WriteMaterial(sb, material);
      }
      foreach (var extra in settings.Extra)
        Line(sb, 0, extra.Key + ": " + extra.Value);
    }

    /// <summary>A material: its name, then its file or its values in the table's order, then the lines kept for it.</summary>
    static void WriteMaterial(StringBuilder sb, DocumentMaterial material)
    {
      // A name that holds a colon is quoted, so nothing after the colon reads as its value.
      Line(sb, 1, material.Name.Contains(":") ? "\"" + material.Name + "\"" : material.Name);
      if (material.File != null)
        Line(sb, 2, "file: " + ImportFiles.Quoted(material.File));
      foreach (var value in MaterialValue.Table)
      {
        if (material.Colors.TryGetValue(value.Key, out var color))
          Line(sb, 2, value.Key + ": " + color);
        else if (material.Numbers.TryGetValue(value.Key, out var number))
          Line(sb, 2, value.Key + ": " + number.ToString("0.##########", CultureInfo.InvariantCulture));
      }
      foreach (var extra in material.Extra)
        Line(sb, 2, extra.Key + ": " + extra.Value);
    }

    static void WriteLayers(StringBuilder sb, List<DocumentLayer> layers, int level)
    {
      foreach (var layer in layers)
      {
        // A name that holds a colon is quoted, so the line still splits at its last colon.
        var name = layer.Name.Contains(":") ? "\"" + layer.Name + "\"" : layer.Name;
        Line(sb, level, layer.Color == null ? name : name + ": " + layer.Color);
        WriteLayers(sb, layer.Children, level + 1);
      }
    }

    static void WriteProperties(StringBuilder sb, Part part)
    {
      if (part.IsSequence)
      {
        WriteSequence(sb, part);
        return;
      }

      if (part.IsImport)
      {
        WriteImport(sb, part);
        return;
      }

      if (!string.IsNullOrEmpty(part.LayerName))
        Line(sb, 0, "LayerName: " + LayerText(part.LayerName));

      if (part.Generator == PartGenerator.Select)
      {
        // A select part is the objects it names, those on its layer, or those of its own
        // name, and the edge blocks applied to them; nothing else about it is read.
        // shortcut: its set-material, which only a header above can give it, is not
        // written: under its own header the line would be a step and make it a sequence.
        // Write the header above once the writer keeps containers.
        WriteLayerMaterial(sb, part);
        var target = part.SelectTarget;
        if (target != null && !target.OwnName && part.Role == PartRole.Keep)
          Line(sb, 0, "select: " + target.Text);
        else
          Line(sb, 0, "actions: " + ActionsText(part));
        WriteEdgeBlocks(sb, part);
        WriteExtra(sb, part);
        return;
      }

      if (!string.IsNullOrEmpty(part.LayerColor))
        Line(sb, 0, "LayerColor: " + part.LayerColor);
      WriteLayerMaterial(sb, part);
      Line(sb, 0, "orientation: " + part.Orientation.ToString().ToLowerInvariant());

      if (part.Generator == PartGenerator.Pipe)
      {
        // A pipe is its curve and its radius; shape, dimensions and position do not apply.
        if (!string.IsNullOrEmpty(part.CurveName))
          Line(sb, 0, "curve: " + part.CurveName);
        WriteStations(sb, part.RadiusStations);
      }
      else
      {
        bool outline = part.Shape == PartShape.Points && part.Outline != null && part.Outline.Count > 0;
        if (part.Shape != PartShape.Rectangle && !outline)
          Line(sb, 0, "shape: " + ShapeText(part));
        bool radial = part.Shape == PartShape.Circle || part.Shape == PartShape.Polygon || part.Shape == PartShape.Helix;
        if (part.Shape == PartShape.Points)
        {
          // An outline is its points; width, height and radius are not used.
          if (outline)
            WritePoints(sb, part.Outline);
        }
        else if (radial && part.Width.HasValue)
        {
          // Circles, polygons and helixes have one radius; the parser mirrors it into width and height.
          Line(sb, 0, "radius: " + part.Width.Value);
        }
        else if (part.Shape == PartShape.Square)
        {
          // A square has one side, and the width is the one the runner uses.
          if (part.Width.HasValue)
            Line(sb, 0, "width:  " + part.Width.Value);
        }
        else
        {
          if (part.Height.HasValue)
            Line(sb, 0, "height: " + part.Height.Value);
          if (part.Width.HasValue)
            Line(sb, 0, "width:  " + part.Width.Value);
        }
        if (part.CornerRadii.Count > 0)
          Line(sb, 0, "cornerRadius: " + string.Join(", ", part.CornerRadii));
        if (part.Turns.HasValue)
          Line(sb, 0, "turns: " + part.Turns.Value.ToString("0.######", CultureInfo.InvariantCulture));
        if (part.Pitch.HasValue)
          Line(sb, 0, "pitch: " + part.Pitch.Value);
        if (part.Thread != null)
          Line(sb, 0, "thread: " + part.Thread.Written);
        if (part.ThreadClearance.HasValue)
          Line(sb, 0, "thread clearance: " + part.ThreadClearance.Value);
        if (part.DepthThrough)
          Line(sb, 0, "depth:  through");
        else if (part.Depth.HasValue)
          Line(sb, 0, "depth:  " + part.Depth.Value);
        // Positions stand in for the position, so the position is not written beside them.
        if (part.Positions.Count > 0)
          WritePositions(sb, part.Positions);
        else
          Line(sb, 0, "position: " + part.PositionA + ", " + part.PositionB);
        if (part.Offset.Value != 0)
          Line(sb, 0, "offset: " + part.Offset);
        // Only an import reads a rotation; on any other part the line is kept as written.
        if (part.Rotation.HasValue && part.Rotation.Value != 0)
          Line(sb, 0, "rotation: " + RotationText(part.Rotation.Value));
        if (!string.IsNullOrEmpty(part.CurveName))
          Line(sb, 0, "curve: " + part.CurveName);
      }

      WriteEdgeBlocks(sb, part);

      if (!string.IsNullOrEmpty(part.Material))
        Line(sb, 0, "set-material: " + part.Material);
      Line(sb, 0, "actions: " + ActionsText(part));
      WriteExtra(sb, part);
    }

    static void WriteLayerMaterial(StringBuilder sb, Part part)
    {
      if (!string.IsNullOrEmpty(part.LayerMaterial))
        Line(sb, 0, "LayerMaterial: " + part.LayerMaterial);
    }

    /// <summary>
    /// An import: its file, the layer of its instance, and where it is placed. It builds
    /// no shape, so no shape, size or action is written. The orientation is written when
    /// it is not top, and the rotation when it is not zero.
    /// </summary>
    static void WriteImport(StringBuilder sb, Part part)
    {
      Line(sb, 0, "Import: " + ImportFiles.Quoted(part.ImportPath));
      if (!string.IsNullOrEmpty(part.LayerName))
        Line(sb, 0, "LayerName: " + LayerText(part.LayerName));
      if (!string.IsNullOrEmpty(part.LayerColor))
        Line(sb, 0, "LayerColor: " + part.LayerColor);
      WriteLayerMaterial(sb, part);
      if (part.Orientation != Orientation.Top)
        Line(sb, 0, "orientation: " + part.Orientation.ToString().ToLowerInvariant());
      if (part.Positions.Count > 0)
        WritePositions(sb, part.Positions);
      else
        Line(sb, 0, "position: " + part.PositionA + ", " + part.PositionB);
      if (part.Offset.Value != 0)
        Line(sb, 0, "offset: " + part.Offset);
      if (part.Rotation.HasValue && part.Rotation.Value != 0)
        Line(sb, 0, "rotation: " + RotationText(part.Rotation.Value));
      // An import read as solids selects what it brings in. Beside that select a
      // set-material line would be a step (see the shortcut in WriteProperties).
      if (part.ImportsSolids)
        Line(sb, 0, "actions: select");
      else if (!string.IsNullOrEmpty(part.Material))
        Line(sb, 0, "set-material: " + part.Material);
      WriteExtra(sb, part);
    }

    static string RotationText(double degrees)
      => degrees.ToString("0.######", CultureInfo.InvariantCulture);

    /// <summary>
    /// A sequence: its layer, color and orientation when set, then its steps in order. A
    /// select or deselect is written with its target, so one that read a LayerName line
    /// names that layer as a path; every other step is an actions line, with a value line
    /// when it has one. An extrude always writes its distance.
    /// </summary>
    static void WriteSequence(StringBuilder sb, Part part)
    {
      if (!string.IsNullOrEmpty(part.LayerName))
        Line(sb, 0, "LayerName: " + LayerText(part.LayerName));
      if (!string.IsNullOrEmpty(part.LayerColor))
        Line(sb, 0, "LayerColor: " + part.LayerColor);
      WriteLayerMaterial(sb, part);
      if (part.Orientation != Orientation.Top)
        Line(sb, 0, "orientation: " + part.Orientation.ToString().ToLowerInvariant());

      // "set-material: name" is a step only beside lines that make the header a sequence
      // or a select part by themselves; alone it would read back as a part's property.
      bool besideSteps = part.Steps.Any(s => s.Kind != StepKind.SetMaterial && (s.Kind != StepKind.Extrude || s.Distance.HasValue));

      foreach (var step in part.Steps)
      {
        var word = StepWords.Spelling(step.Kind);
        switch (step.Kind)
        {
          case StepKind.Select:
          case StepKind.Deselect:
            if (step.Target == null)
              Line(sb, 0, "actions: " + word);
            else if (step.Target.OwnName)
            {
              // With a LayerName written above it, a bare select would read that layer.
              if (string.IsNullOrEmpty(part.LayerName))
                Line(sb, 0, "actions: " + word);
              else
                Line(sb, 0, word + ": " + part.Name);
            }
            else
              Line(sb, 0, word + ": " + step.Target.Text);
            break;

          case StepKind.BooleanDifference:
            Line(sb, 0, "actions: " + word);
            if (step.Target != null)
              Line(sb, 0, "value: " + step.Target.Text);
            break;

          case StepKind.ChangeLayer:
            Line(sb, 0, "actions: " + word);
            if (step.LayerPath != null)
              Line(sb, 0, "value: " + step.LayerPath);
            break;

          case StepKind.SetMaterial:
            if (step.Material != null && besideSteps)
              Line(sb, 0, "set-material: " + step.Material);
            else
            {
              Line(sb, 0, "actions: " + word);
              if (step.Material != null)
                Line(sb, 0, "value: " + step.Material);
            }
            break;

          case StepKind.Offset:
          case StepKind.Extrude:
            Line(sb, 0, "actions: " + word);
            if (step.Distance.HasValue)
              Line(sb, 0, "value: " + step.Distance.Value);
            break;

          default:
            Line(sb, 0, "actions: " + word);
            break;
        }
      }
      WriteExtra(sb, part);
    }

    static void WriteExtra(StringBuilder sb, Part part)
    {
      foreach (var extra in part.Extra)
        Line(sb, 0, extra.Key + ": " + extra.Value);
    }

    static void Line(StringBuilder sb, int level, string text)
      => sb.Append(' ', level * 2).Append("- ").AppendLine(text);

    /// <summary>A nested layer path is written as quoted names, the form most lists use.</summary>
    static string LayerText(string layerName)
    {
      if (!layerName.Contains("::"))
        return layerName;
      var segments = layerName.Split(new[] { "::" }, System.StringSplitOptions.RemoveEmptyEntries);
      return string.Join(", ", segments.Select(s => "\"" + s.Trim() + "\""));
    }

    static void WriteStations(StringBuilder sb, List<RadiusStation> stations)
    {
      if (stations.Count == 0)
        return;
      if (stations.Count == 1 && !stations[0].Parameter.HasValue)
      {
        Line(sb, 0, "radius: " + stations[0].Radius);
        return;
      }

      Line(sb, 0, "radius:");
      foreach (var station in stations)
      {
        var parameter = (station.Parameter ?? 0).ToString("0.####", CultureInfo.InvariantCulture) + (station.IsPercent ? "%" : "");
        Line(sb, 1, parameter + ": " + station.Radius);
      }
    }

    /// <summary>Up to four pairs on one line; one pair per nested line otherwise.</summary>
    static void WritePositions(StringBuilder sb, List<PlanePosition> positions)
    {
      if (positions.Count <= 4)
      {
        Line(sb, 0, "positions: " + string.Join(", ", positions.Select(p => "(" + p.A + ", " + p.B + ")")));
        return;
      }
      Line(sb, 0, "positions:");
      foreach (var position in positions)
        Line(sb, 1, position.A + ", " + position.B);
    }

    /// <summary>Up to four plain pairs on one line; nested lines otherwise, with arcs and Bezier curves by name.</summary>
    static void WritePoints(StringBuilder sb, List<OutlineSegment> outline)
    {
      if (outline.Count <= 4 && outline.All(s => s.Kind == OutlineSegmentKind.Line))
      {
        Line(sb, 0, "points: " + string.Join(", ", outline.Select(s => "(" + string.Join(", ", s.Values) + ")")));
        return;
      }

      Line(sb, 0, "points:");
      foreach (var segment in outline)
      {
        var numbers = string.Join(", ", segment.Values);
        switch (segment.Kind)
        {
          case OutlineSegmentKind.Arc: Line(sb, 1, "arc: " + numbers); break;
          case OutlineSegmentKind.Bezier: Line(sb, 1, "bezier: " + numbers); break;
          default: Line(sb, 1, numbers); break;
        }
      }
    }

    static void WriteEdgeBlocks(StringBuilder sb, Part part)
    {
      foreach (var block in part.EdgeBlocks)
        if (block.Spec.Selections.Count > 0)
          WriteEdgeBlock(sb, block);
    }

    static void WriteEdgeBlock(StringBuilder sb, EdgeBlock block)
    {
      Line(sb, 0, block.Word + ":");
      var size = block.Kind == EdgeBlockKind.Chamfer ? "distance: " : "radius: ";
      FilletAxis? group = null;
      foreach (var selection in block.Spec.Selections)
      {
        int level = 1;
        if (selection.Axis == FilletAxis.Extrusion)
        {
          group = null;
        }
        else
        {
          // Consecutive selections on one world axis share a single face group.
          if (group != selection.Axis)
          {
            Line(sb, 1, "select: " + AxisWord(selection.Axis));
            group = selection.Axis;
          }
          level = 2;
        }
        if (selection.Planes.Count > 0)
          Line(sb, level, "at: " + string.Join(", ", selection.Planes));
        else
          Line(sb, level, "select: " + string.Join(", ", selection.Loops));
        Line(sb, level, size + string.Join(", ", selection.Radii.Select(RadiusEntryText)));
      }
    }

    static string RadiusEntryText(List<Measure> entry)
      => entry.Count == 1 ? entry[0].ToString() : "[" + string.Join(", ", entry) + "]";

    static string AxisWord(FilletAxis axis)
    {
      switch (axis)
      {
        case FilletAxis.X: return "right";
        case FilletAxis.Y: return "front";
        default: return "top";
      }
    }

    /// <summary>The shortest form that reads back the same: "subtract" rather than "extrude, subtract".</summary>
    static string ActionsText(Part part)
    {
      string role = part.Role == PartRole.Subtract ? "subtract" : part.Role == PartRole.Union ? "union"
        : part.Role == PartRole.Inlay ? "inlay" : null;
      switch (part.Generator)
      {
        case PartGenerator.Curve:
          return "curve";
        case PartGenerator.Pipe:
          return role == null ? "pipe" : "pipe, " + role;
        case PartGenerator.Select:
          return role == null ? "select" : "select, " + role;
        case PartGenerator.Revolve:
          return role == null ? "revolve" : "revolve, " + role;
        default:
          return role ?? "extrude";
      }
    }

    static string ShapeText(Part part)
    {
      switch (part.Shape)
      {
        case PartShape.Circle: return "circle";
        case PartShape.Ellipse: return "ellipse";
        case PartShape.Polygon: return "polygon:" + part.PolygonSides;
        case PartShape.Square: return "square";
        case PartShape.Points: return "points";
        case PartShape.Helix: return "helix";
        default: return "rectangle";
      }
    }
  }
}
