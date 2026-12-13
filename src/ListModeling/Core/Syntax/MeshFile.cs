using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace ListModeling.Core.Syntax
{
  /// <summary>
  /// One part of a mesh file: triangles over a list of corners. Positions holds three
  /// numbers for each corner (x, y, z), and Indices three corners for each triangle.
  /// </summary>
  public sealed class MeshFilePart
  {
    public MeshFilePart(string name)
    {
      Name = name ?? string.Empty;
    }

    /// <summary>The name the file gives the part; empty when it gives none.</summary>
    public string Name { get; }
    public List<double> Positions { get; } = new List<double>();
    public List<int> Indices { get; } = new List<int>();

    public int TriangleCount => Indices.Count / 3;
  }

  /// <summary>
  /// Reads a mesh file, an .stl (text or binary) or an .obj, into plain numbers, without
  /// Rhino. The numbers are taken as they are written: a mesh file says nothing about its
  /// units, and no axis is swapped. The command line tool reads the same files by the same
  /// rules, so the sizes it reports and the mesh an Import line places agree.
  ///
  /// A file that cannot be read gives a FormatException whose message is the end of a
  /// sentence, such as "it holds no triangle".
  /// </summary>
  public static class MeshFile
  {
    static readonly Regex VertexLine = new Regex(@"^\s*vertex\s+(\S+)\s+(\S+)\s+(\S+)",
      RegexOptions.Multiline | RegexOptions.IgnoreCase | RegexOptions.Compiled);
    static readonly Regex SolidLine = new Regex(@"^\s*solid[ \t]+(\S.*?)\s*$",
      RegexOptions.Multiline | RegexOptions.IgnoreCase | RegexOptions.Compiled);
    static readonly char[] Blank = { ' ', '\t' };

    /// <summary>
    /// The parts of a mesh file that hold at least one triangle: one for an STL, and one
    /// for each object or group an OBJ names.
    /// </summary>
    /// <param name="bytes">The file.</param>
    /// <param name="extension">".stl" or ".obj", in any letter case.</param>
    public static List<MeshFilePart> Read(byte[] bytes, string extension)
    {
      if (bytes == null)
        throw new FormatException("it is empty");

      bool obj = string.Equals(extension, ".obj", StringComparison.OrdinalIgnoreCase);
      var parts = obj ? ReadObj(Encoding.UTF8.GetString(bytes)) : ReadStl(bytes);
      parts.RemoveAll(part => part.Indices.Count < 3);
      if (parts.Count == 0)
        throw new FormatException("it holds no triangle");

      foreach (var part in parts)
        foreach (var value in part.Positions)
          if (double.IsNaN(value) || double.IsInfinity(value))
            throw new FormatException("one of its coordinates is not a number");
      return parts;
    }

    /// <summary>
    /// An STL file as one part. A binary one is told by its size, which its triangle count
    /// gives exactly; anything else is read as text.
    /// </summary>
    public static List<MeshFilePart> ReadStl(byte[] bytes)
    {
      if (IsBinaryStl(bytes))
      {
        var binary = new MeshFilePart(string.Empty);
        long count = BitConverter.ToUInt32(bytes, 80);
        for (long triangle = 0; triangle < count; triangle++)
        {
          // Twelve bytes of normal, then three corners of three numbers each.
          int start = (int)(84 + triangle * 50 + 12);
          for (int value = 0; value < 9; value++)
            binary.Positions.Add(BitConverter.ToSingle(bytes, start + value * 4));
        }
        Soup(binary);
        return new List<MeshFilePart> { binary };
      }

      var text = Encoding.UTF8.GetString(bytes);
      var named = SolidLine.Match(text);
      var part = new MeshFilePart(named.Success ? named.Groups[1].Value : string.Empty);
      foreach (Match match in VertexLine.Matches(text))
        for (int group = 1; group <= 3; group++)
          part.Positions.Add(Number(match.Groups[group].Value));

      if (part.Positions.Count == 0)
        throw new FormatException("it holds no \"vertex\" line");
      if (part.Positions.Count % 9 != 0)
        throw new FormatException("its \"vertex\" lines do not come in threes");
      Soup(part);
      return new List<MeshFilePart> { part };
    }

    /// <summary>True when the bytes are a binary STL: 80 bytes of header, a count, and 50 bytes a triangle.</summary>
    public static bool IsBinaryStl(byte[] bytes)
      => bytes != null && bytes.Length >= 84 && bytes.Length == 84 + (long)BitConverter.ToUInt32(bytes, 80) * 50;

    /// <summary>
    /// An OBJ file: its "v" lines and its "f" lines. A face of more than three corners is
    /// cut into triangles. Each "o" or "g" line starts a part of its own.
    /// </summary>
    public static List<MeshFilePart> ReadObj(string text)
    {
      var vertices = new List<double[]>();
      var groups = new List<KeyValuePair<string, List<int[]>>>();
      string name = string.Empty;
      var faces = new List<int[]>();

      var lines = (text ?? string.Empty).Replace("\r\n", "\n").Replace('\r', '\n').Split('\n');
      for (int index = 0; index < lines.Length; index++)
      {
        var line = lines[index].Trim();
        if (line.Length == 0 || line[0] == '#')
          continue;
        var words = line.Split(Blank, StringSplitOptions.RemoveEmptyEntries);

        if (words[0] == "v")
        {
          vertices.Add(new[] { Coordinate(words, 1), Coordinate(words, 2), Coordinate(words, 3) });
        }
        else if (words[0] == "f")
        {
          // A corner is "v", "v/vt", "v//vn" or "v/vt/vn"; only the first number counts
          // here. A negative one counts back from the vertices read so far.
          var corners = new int[words.Length - 1];
          for (int corner = 1; corner < words.Length; corner++)
          {
            var first = words[corner].Split('/')[0];
            int position = -1;
            if (int.TryParse(first, NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out int number))
              position = number < 0 ? vertices.Count + number : number - 1;
            if (position < 0 || position >= vertices.Count)
              throw new FormatException($"line {index + 1} names a vertex that is not there: {words[corner]}");
            corners[corner - 1] = position;
          }
          for (int corner = 1; corner + 1 < corners.Length; corner++)
            faces.Add(new[] { corners[0], corners[corner], corners[corner + 1] });
        }
        else if (words[0] == "o" || words[0] == "g")
        {
          if (faces.Count > 0)
          {
            groups.Add(new KeyValuePair<string, List<int[]>>(name, faces));
            faces = new List<int[]>();
          }
          name = string.Join(" ", words, 1, words.Length - 1);
        }
      }
      groups.Add(new KeyValuePair<string, List<int[]>>(name, faces));

      // Each part gets the vertices it uses, numbered from 0.
      var parts = new List<MeshFilePart>();
      foreach (var group in groups)
      {
        var part = new MeshFilePart(group.Key);
        var local = new Dictionary<int, int>();
        foreach (var face in group.Value)
        {
          foreach (var vertex in face)
          {
            if (!local.TryGetValue(vertex, out int place))
            {
              place = part.Positions.Count / 3;
              local[vertex] = place;
              part.Positions.AddRange(vertices[vertex]);
            }
            part.Indices.Add(place);
          }
        }
        parts.Add(part);
      }
      return parts;
    }

    /// <summary>
    /// The box around every part: its lowest and highest corner as x, y, z. Null when the
    /// parts hold no corner.
    /// </summary>
    public static double[] Extents(IEnumerable<MeshFilePart> parts)
    {
      double[] box = null;
      foreach (var part in parts)
      {
        for (int index = 0; index < part.Positions.Count; index++)
        {
          if (box == null)
            box = new[] { double.MaxValue, double.MaxValue, double.MaxValue, double.MinValue, double.MinValue, double.MinValue };
          int axis = index % 3;
          var value = part.Positions[index];
          if (value < box[axis]) box[axis] = value;
          if (value > box[axis + 3]) box[axis + 3] = value;
        }
      }
      return box;
    }

    // Triangles that share no corners, as an STL gives them: corners 0, 1, 2 are the first.
    static void Soup(MeshFilePart part)
    {
      int corners = part.Positions.Count / 3;
      for (int index = 0; index < corners; index++)
        part.Indices.Add(index);
    }

    static double Coordinate(string[] words, int index)
      => index < words.Length ? Number(words[index]) : double.NaN;

    static double Number(string text)
      => double.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out double value) ? value : double.NaN;
  }
}
