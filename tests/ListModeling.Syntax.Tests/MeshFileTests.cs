using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using ListModeling.Core.Syntax;
using Xunit;

namespace ListModeling.Syntax.Tests
{
  /// <summary>
  /// MeshFile: an .stl or an .obj read into plain numbers, the way an Import line reads
  /// a mesh. The numbers are taken as written, and no axis is swapped.
  /// </summary>
  [Trait("suite", "unit")]
  public class MeshFileTests
  {
    static string Image(string name) => Path.Combine(RepoPaths.Root, "tests", "listModeling", "images", name);

    static byte[] Text(string text) => Encoding.UTF8.GetBytes(text);

    const string OneTriangle =
      "solid wedge\n facet normal 0 0 1\n  outer loop\n   vertex 0 0 0\n   vertex 4 0 0\n   vertex 0 3 2.5\n  endloop\n endfacet\nendsolid wedge\n";

    /// <summary>A binary STL: 80 bytes of header, a count, then 50 bytes for each triangle.</summary>
    static byte[] BinaryStl(string header, params float[][] triangles)
    {
      var bytes = new List<byte>(Encoding.ASCII.GetBytes(header.PadRight(80).Substring(0, 80)));
      bytes.AddRange(BitConverter.GetBytes((uint)triangles.Length));
      foreach (var triangle in triangles)
      {
        bytes.AddRange(new byte[12]);
        foreach (var value in triangle)
          bytes.AddRange(BitConverter.GetBytes(value));
        bytes.AddRange(new byte[2]);
      }
      return bytes.ToArray();
    }

    // ---- STL ------------------------------------------------------------------------------

    [Fact]
    public void ATextStlIsOnePartNamedAfterItsSolid()
    {
      var part = Assert.Single(MeshFile.Read(Text(OneTriangle), ".stl"));
      Assert.Equal("wedge", part.Name);
      Assert.Equal(new[] { 0.0, 0, 0, 4, 0, 0, 0, 3, 2.5 }, part.Positions);
      Assert.Equal(new[] { 0, 1, 2 }, part.Indices);
      Assert.Equal(1, part.TriangleCount);
    }

    [Fact]
    public void TheEndingIsReadWithoutRegardToCase()
    {
      Assert.Single(MeshFile.Read(Text(OneTriangle), ".STL"));
      Assert.Single(MeshFile.Read(Text("v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n"), ".OBJ"));
    }

    [Fact]
    public void TheTrackedPlateStlIsReadAsItIsWritten()
    {
      var parts = MeshFile.Read(File.ReadAllBytes(Image("plate.stl")), ".stl");
      var part = Assert.Single(parts);
      Assert.Equal("plate", part.Name);
      Assert.Equal(12, part.TriangleCount);
      Assert.Equal(36 * 3, part.Positions.Count);
      Assert.Equal(new[] { 0.0, 0, 0, 120, 80, 5 }, MeshFile.Extents(parts));
    }

    [Fact]
    public void ABinaryStlIsToldByItsSize()
    {
      var bytes = BinaryStl("made by a test", new float[] { 0, 0, 0, 4, 0, 0, 0, 3, 2.5f }, new float[] { 0, 0, 0, 0, 3, 2.5f, -1, 0, 0 });
      Assert.True(MeshFile.IsBinaryStl(bytes));
      var part = Assert.Single(MeshFile.Read(bytes, ".stl"));
      Assert.Equal(string.Empty, part.Name);
      Assert.Equal(2, part.TriangleCount);
      Assert.Equal(new[] { 0, 1, 2, 3, 4, 5 }, part.Indices);
      Assert.Equal(new[] { -1.0, 0, 0, 4, 3, 2.5 }, MeshFile.Extents(new[] { part }));
    }

    [Fact]
    public void ABinaryStlMayStartWithTheWordSolid()
    {
      var bytes = BinaryStl("solid of a binary file", new float[] { 0, 0, 0, 1, 0, 0, 0, 1, 0 });
      Assert.True(MeshFile.IsBinaryStl(bytes));
      Assert.Equal(1, Assert.Single(MeshFile.Read(bytes, ".stl")).TriangleCount);
    }

    [Fact]
    public void TextIsNotTakenForABinaryStl()
    {
      Assert.False(MeshFile.IsBinaryStl(Text(OneTriangle)));
      Assert.False(MeshFile.IsBinaryStl(new byte[10]));
      Assert.False(MeshFile.IsBinaryStl(null));
    }

    [Theory]
    [InlineData("this is not a mesh\n", "it holds no \"vertex\" line")]
    [InlineData("solid x\nvertex 0 0 0\nvertex 1 0 0\nendsolid x\n", "its \"vertex\" lines do not come in threes")]
    [InlineData("solid x\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 one 0\nendsolid x\n", "one of its coordinates is not a number")]
    [InlineData("", "it holds no \"vertex\" line")]
    public void AnStlThatCannotBeReadSaysWhy(string text, string reason)
    {
      var error = Assert.Throws<FormatException>(() => MeshFile.Read(Text(text), ".stl"));
      Assert.Equal(reason, error.Message);
    }

    // ---- OBJ ------------------------------------------------------------------------------

    [Fact]
    public void TheTrackedPlateObjIsReadAsItIsWritten()
    {
      var parts = MeshFile.Read(File.ReadAllBytes(Image("plate.obj")), ".obj");
      var part = Assert.Single(parts);
      Assert.Equal("plate", part.Name);
      Assert.Equal(8 * 3, part.Positions.Count);
      Assert.Equal(12, part.TriangleCount);
      // No axis is swapped: the plate is 5 thick along Z, as the file writes it.
      Assert.Equal(new[] { 0.0, 0, 0, 120, 80, 5 }, MeshFile.Extents(parts));
    }

    [Fact]
    public void AFaceOfMoreThanThreeCornersIsCutIntoTriangles()
    {
      var part = Assert.Single(MeshFile.Read(Text(
        "v 0 0 0\nv 2 0 0\nv 3 2 0\nv 1 3 0\nv -1 2 0\nf 1 2 3 4 5\n"), ".obj"));
      Assert.Equal(3, part.TriangleCount);
      Assert.Equal(new[] { 0, 1, 2, 0, 2, 3, 0, 3, 4 }, part.Indices);
    }

    [Fact]
    public void ACornerMayNameATextureAndANormalAndMayCountBack()
    {
      var forms = MeshFile.Read(Text(
        "v 0 0 0\nv 1 0 0\nv 0 1 0\nvt 0 0\nvn 0 0 1\nf 1/1/1 2/1/1 3/1/1\nf 1//1 2//1 3//1\nf 1/1 2/1 3/1\nf -3 -2 -1\n"), ".obj");
      var part = Assert.Single(forms);
      Assert.Equal(4, part.TriangleCount);
      Assert.Equal(new[] { 0, 1, 2, 0, 1, 2, 0, 1, 2, 0, 1, 2 }, part.Indices);
      Assert.Equal(9, part.Positions.Count);
    }

    [Fact]
    public void EachObjectOrGroupIsAPartWithTheVerticesItUses()
    {
      var parts = MeshFile.Read(Text(
        "# two parts\no foot\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\ng top plate\nv 0 0 5\nv 1 0 5\nv 0 1 5\nf 4 5 6\n"), ".obj");
      Assert.Equal(new[] { "foot", "top plate" }, parts.Select(p => p.Name));
      Assert.Equal(new[] { 0.0, 0, 5, 1, 0, 5, 0, 1, 5 }, parts[1].Positions);
      Assert.Equal(new[] { 0, 1, 2 }, parts[1].Indices);
      Assert.Equal(new[] { 0.0, 0, 0, 1, 1, 5 }, MeshFile.Extents(parts));
    }

    [Fact]
    public void APartWithoutATriangleIsLeftOut()
    {
      var parts = MeshFile.Read(Text("o empty\no shape\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\no also empty\nv 9 9 9\n"), ".obj");
      Assert.Equal(new[] { "shape" }, parts.Select(p => p.Name));
    }

    [Theory]
    [InlineData("v 0 0 0\nv 1 0 0\nv 0 1 0\n", "it holds no triangle")]
    [InlineData("", "it holds no triangle")]
    [InlineData("v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 4\n", "line 4 names a vertex that is not there: 4")]
    [InlineData("v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 0\n", "line 4 names a vertex that is not there: 0")]
    [InlineData("v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 -4\n", "line 4 names a vertex that is not there: -4")]
    [InlineData("v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 x\n", "line 4 names a vertex that is not there: x")]
    [InlineData("v 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n", "one of its coordinates is not a number")]
    public void AnObjThatCannotBeReadSaysWhy(string text, string reason)
    {
      var error = Assert.Throws<FormatException>(() => MeshFile.Read(Text(text), ".obj"));
      Assert.Equal(reason, error.Message);
    }

    [Fact]
    public void NoBytesAtAllAreAnError()
    {
      Assert.Equal("it is empty", Assert.Throws<FormatException>(() => MeshFile.Read(null, ".stl")).Message);
    }

    [Fact]
    public void ExtentsOfNothingAreNull()
    {
      Assert.Null(MeshFile.Extents(new List<MeshFilePart>()));
      Assert.Null(MeshFile.Extents(new[] { new MeshFilePart("empty") }));
    }

    [Fact]
    public void WindowsLineEndingsReadTheSame()
    {
      var unix = MeshFile.Read(Text(OneTriangle), ".stl").Single();
      var windows = MeshFile.Read(Text(OneTriangle.Replace("\n", "\r\n")), ".stl").Single();
      Assert.Equal(unix.Positions, windows.Positions);
      Assert.Equal("wedge", windows.Name);

      var obj = MeshFile.Read(Text("v 0 0 0\r\nv 1 0 0\r\nv 0 1 0\r\nf 1 2 3\r\n"), ".obj").Single();
      Assert.Equal(1, obj.TriangleCount);
    }
  }
}
