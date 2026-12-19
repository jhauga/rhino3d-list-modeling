using System.Linq;
using ListModeling.Core.Syntax;
using Xunit;

namespace ListModeling.Syntax.Tests
{
  /// <summary>
  /// thread: an ISO or unified inch thread on a circle part, a threaded shank when kept or
  /// unioned and the cutter of a threaded hole when subtracted; and thread clearance.
  /// </summary>
  [Trait("suite", "unit")]
  public class ThreadTests
  {
    static ListDocument Parse(string body, string document = "# Document\n\n- units: mm\n\n")
      => ListParser.Parse(document + "# Element: BooleanDifference\n\n## Block\n\n- width: 20\n- height: 20\n- depth: 10\n\n## Screw Hole\n\n" + body);

    static Part Hole(ListDocument doc) => doc.AllParts.Single(p => p.Name == "Screw Hole");

    static ThreadSpec Read(string text)
    {
      Assert.True(ThreadSizes.TryParse(text, 1, out var spec, out var error, out var warning), error);
      Assert.Null(warning);
      return spec;
    }

    // ---- sizes ------------------------------------------------------------------------

    [Theory]
    [InlineData("M1.6", 1.6, 0.35)]
    [InlineData("M2", 2, 0.4)]
    [InlineData("M2.5", 2.5, 0.45)]
    [InlineData("M3", 3, 0.5)]
    [InlineData("M3.5", 3.5, 0.6)]
    [InlineData("M4", 4, 0.7)]
    [InlineData("M5", 5, 0.8)]
    [InlineData("M6", 6, 1.0)]
    [InlineData("M8", 8, 1.25)]
    [InlineData("M10", 10, 1.5)]
    [InlineData("M12", 12, 1.75)]
    [InlineData("m4", 4, 0.7)]
    [InlineData("M 5", 5, 0.8)]
    public void AnIsoSizeIsItsCoarseThreadInMillimeters(string written, double major, double pitch)
    {
      var spec = Read(written);
      Assert.Equal(major, spec.Major.Value, 9);
      Assert.Equal(pitch, spec.Pitch.Value, 9);
      Assert.Equal(LengthUnit.Millimeters, spec.Major.Unit);
      Assert.Equal(LengthUnit.Millimeters, spec.Pitch.Unit);
      Assert.Equal("ISO coarse", spec.Series);
      Assert.Equal(written, spec.Written);
    }

    [Theory]
    [InlineData("M3x0.35", 3, 0.35, "ISO fine")]
    [InlineData("M3 x 0.5", 3, 0.5, "ISO coarse")]
    [InlineData("M8X1", 8, 1.0, "ISO fine")]
    [InlineData("M7x1", 7, 1.0, "ISO fine")]
    [InlineData("M16x2", 16, 2.0, "ISO fine")]
    public void AnIsoSizeWithAPitchTakesThatPitch(string written, double major, double pitch, string series)
    {
      var spec = Read(written);
      Assert.Equal(major, spec.Major.Value, 9);
      Assert.Equal(pitch, spec.Pitch.Value, 9);
      Assert.Equal(series, spec.Series);
    }

    [Theory]
    [InlineData("#2-56", 0.086, 56, "UNC")]
    [InlineData("2-56", 0.086, 56, "UNC")]
    [InlineData("#2", 0.086, 56, "UNC")]
    [InlineData("#2-64", 0.086, 64, "UNF")]
    [InlineData("#0", 0.060, 80, "UNF")]
    [InlineData("0-80", 0.060, 80, "UNF")]
    [InlineData("#4-40", 0.112, 40, "UNC")]
    [InlineData("#6-32", 0.138, 32, "UNC")]
    [InlineData("#8-32", 0.164, 32, "UNC")]
    [InlineData("#10-24", 0.190, 24, "UNC")]
    [InlineData("#10-32", 0.190, 32, "UNF")]
    [InlineData("#12-24", 0.216, 24, "UNC")]
    [InlineData("1/4-20", 0.25, 20, "UNC")]
    [InlineData("1/4", 0.25, 20, "UNC")]
    [InlineData("1/4-28", 0.25, 28, "UNF")]
    [InlineData("5/16-18", 0.3125, 18, "UNC")]
    [InlineData("3/8-16", 0.375, 16, "UNC")]
    [InlineData("7/16-14", 0.4375, 14, "UNC")]
    [InlineData("1/2-13", 0.5, 13, "UNC")]
    [InlineData("1/2-20", 0.5, 20, "UNF")]
    [InlineData("1/4-20 UNC", 0.25, 20, "UNC")]
    [InlineData("#6-32 UNC-2A", 0.138, 32, "UNC")]
    public void AnInchSizeIsItsMajorDiameterAndOneInchOverItsThreadsPerInch(string written, double major, int tpi, string series)
    {
      var spec = Read(written);
      Assert.Equal(major, spec.Major.Value, 9);
      Assert.Equal(1.0 / tpi, spec.Pitch.Value, 9);
      Assert.Equal(LengthUnit.Inches, spec.Major.Unit);
      Assert.Equal(series, spec.Series);
    }

    [Fact]
    public void AnInchPitchOutsideBothSeriesIsMadeAsWrittenWithAWarning()
    {
      Assert.True(ThreadSizes.TryParse("#2-50", 3, out var spec, out _, out var warning));
      Assert.Equal("UN", spec.Series);
      Assert.Equal(1.0 / 50, spec.Pitch.Value, 9);
      Assert.Equal("Thread '#2-50': 50 threads per inch is not the UNC or the UNF pitch of #2, which is 56 (UNC) or 64 (UNF); the thread is made as written.", warning);
    }

    [Theory]
    [InlineData("M7", "M7 is not an ISO coarse size the list knows (M1.6, M2, M2.5, M3, M3.5, M4, M5, M6, M8, M10, M12); write its pitch after an x, as M7x1.")]
    [InlineData("#7", "#7 is not a numbered inch size the list knows (#0 to #6, #8, #10 and #12).")]
    [InlineData("3/4-10", "3/4 in is not an inch size the list knows (1/4, 5/16, 3/8, 7/16 and 1/2 in, and #0 to #12).")]
    [InlineData("M3x3", "a pitch of 3mm is too coarse for a diameter of 3mm.")]
    [InlineData("bolt", "write an ISO size such as M3 or M3x0.35, or an inch size such as #4-40, 4-40 or 1/4-20.")]
    [InlineData("3", "write an ISO size such as M3 or M3x0.35, or an inch size such as #4-40, 4-40 or 1/4-20.")]
    public void ASizeTheListDoesNotKnowIsAnErrorThatSaysWhatItKnows(string written, string message)
    {
      Assert.False(ThreadSizes.TryParse(written, 1, out var spec, out var error, out _));
      Assert.Null(spec);
      Assert.EndsWith(message, error);
    }

    // ---- the part ---------------------------------------------------------------------

    [Fact]
    public void AThreadMakesACirclePartWithTheMajorRadiusWhenNoneIsWritten()
    {
      var doc = Parse("- thread: M3\n- depth: through\n- actions: subtract\n");
      Assert.Empty(doc.Diagnostics);
      var hole = Hole(doc);
      Assert.Equal(PartShape.Circle, hole.Shape);
      Assert.Equal(1.5, hole.Width.Value.Value, 9);
      Assert.Equal(LengthUnit.Millimeters, hole.Width.Value.Unit);
      Assert.Equal(1.5, hole.Height.Value.Value, 9);
      Assert.Equal("M3", hole.Thread.Written);
      Assert.Null(hole.ThreadClearance);
      Assert.Equal(PartRole.Subtract, hole.Role);
      Assert.False(hole.HasError);
    }

    [Fact]
    public void AWrittenRadiusOfTheSizeIsQuietAndAnotherOneWarns()
    {
      Assert.Empty(Parse("- thread: M3\n- radius: 1.5\n- depth: 5\n- actions: subtract\n").Diagnostics);
      Assert.Empty(Parse("- thread: 1/4-20\n- radius: 3.175\n- depth: 5\n- actions: subtract\n").Diagnostics);

      var doc = Parse("- thread: M3\n- radius: 2\n- depth: 5\n- actions: subtract\n");
      var warning = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Warning, warning.Level);
      Assert.Equal("Part 'Screw Hole': radius 2 differs from the major radius of M3, 1.5mm; the thread is built from its size.", warning.Message);

      // Without the list's units, a radius with no unit cannot be compared, and nothing is said.
      Assert.Empty(Parse("- thread: M3\n- radius: 2\n- depth: 5\n- actions: subtract\n", document: "").Diagnostics);
    }

    [Fact]
    public void AKeptOrUnionPartIsAThreadedShank()
    {
      var doc = ListParser.Parse("# Element: Boolean\n\n## Screw\n\n- thread: #4-40\n- depth: .5\n\n## Stud\n\n- thread: M3\n- depth: 6mm\n- actions: union\n");
      Assert.Empty(doc.Diagnostics);
      Assert.All(doc.AllParts, p => Assert.Equal(PartShape.Circle, p.Shape));
      Assert.Equal(PartRole.Keep, doc.AllParts.First().Role);
      Assert.Equal(PartRole.Union, doc.AllParts.Last().Role);
      Assert.Equal(0.056, doc.AllParts.First().Width.Value.Value, 9);
    }

    [Fact]
    public void AThreadClearanceIsReadAndANegativeOneIsAnError()
    {
      var doc = Parse("- thread: M3\n- thread clearance: 0.6mm\n- depth: 5\n- actions: subtract\n");
      Assert.Empty(doc.Diagnostics);
      Assert.Equal(0.6, Hole(doc).ThreadClearance.Value.Value, 9);
      Assert.Equal(LengthUnit.Millimeters, Hole(doc).ThreadClearance.Value.Unit);
      Assert.Equal(0.2, Hole(Parse("- thread: M3\n- threadClearance: .2\n- depth: 5\n- actions: subtract\n")).ThreadClearance.Value.Value, 9);

      var negative = Parse("- thread: M3\n- thread clearance: -0.1\n- depth: 5\n- actions: subtract\n");
      Assert.Contains(negative.Diagnostics, d => d.Level == DiagnosticLevel.Error && d.Message == "Part 'Screw Hole': a thread clearance cannot be negative.");
      Assert.True(Hole(negative).HasError);

      var alone = Parse("- radius: 1.5\n- thread clearance: 0.3\n- depth: 5\n- actions: subtract\n");
      var info = Assert.Single(alone.Diagnostics);
      Assert.Equal(DiagnosticLevel.Info, info.Level);
      Assert.Equal("Part 'Screw Hole': 'thread clearance' is only read with a thread.", info.Message);
    }

    [Theory]
    [InlineData("- shape: rectangle\n- thread: M3\n- depth: 5\n- actions: subtract\n", "a thread is round; write 'shape: circle' or leave the shape out.")]
    [InlineData("- thread: M3\n- depth: 5\n- actions: inlay\n", "a thread is a kept or union part (a threaded shank) or a subtract part (the cutter of a threaded hole), not an inlay.")]
    [InlineData("- thread: M3\n- curve: Path\n- actions: pipe, subtract\n", "a thread is built on an extruded circle; it does not go with 'actions: pipe'.")]
    [InlineData("- thread: M3\n- depth: 5\n- actions: revolve, subtract\n", "a thread is built on an extruded circle; it does not go with 'actions: revolve'.")]
    public void AThreadOnAnythingButAnExtrudedCircleIsAnError(string body, string message)
    {
      var doc = Parse(body);
      Assert.Contains(doc.Diagnostics, d => d.Level == DiagnosticLevel.Error && d.Message == "Part 'Screw Hole': " + message);
      Assert.True(Hole(doc).HasError);
    }

    [Fact]
    public void ASizeThatCannotBeReadIsAnErrorOnItsLine()
    {
      var doc = Parse("- thread: M7\n- depth: 5\n- actions: subtract\n");
      Assert.Contains(doc.Diagnostics, d => d.Level == DiagnosticLevel.Error && d.Line == 15 && d.Message.StartsWith("Thread 'M7': M7 is not an ISO coarse size"));
      Assert.True(Hole(doc).HasError);
    }

    [Fact]
    public void EdgeBlocksOnAThreadAreIgnoredWithAWarning()
    {
      var doc = Parse("- thread: M3\n- depth: 5\n- chamferEdge:\n  - select: 0\n  - distance: 0.4\n");
      var warning = Assert.Single(doc.Diagnostics);
      Assert.Equal(DiagnosticLevel.Warning, warning.Level);
      Assert.Equal("Part 'Screw Hole': chamferEdge does nothing on a thread; it is ignored.", warning.Message);
    }

    [Fact]
    public void AThreadOnAHeaderReachesEveryPartUnderIt()
    {
      var doc = ListParser.Parse("# Document\n\n- units: mm\n\n# Element: BooleanDifference\n\n## Plate\n\n- width: 40\n- height: 20\n- depth: 6\n\n" +
                                 "## Tapped Holes\n\n- thread: M4\n- depth: through\n- actions: subtract\n\n### Left\n\n- position: -10, 0\n\n### Right\n\n- position: 10, 0\n");
      Assert.Empty(doc.Diagnostics);
      var holes = doc.AllParts.Where(p => p.Name != "Plate").ToList();
      Assert.Equal(2, holes.Count);
      Assert.All(holes, p => Assert.Equal("M4", p.Thread.Written));
      Assert.All(holes, p => Assert.Equal(2.0, p.Width.Value.Value, 9));
    }

    [Fact]
    public void AnImportDoesNotUseAThread()
    {
      var doc = ListParser.Parse("# Element: Boolean\n\n## Bracket\n\n- Import: bracket.3dm\n- thread: M3\n");
      Assert.Contains(doc.Diagnostics, d => d.Level == DiagnosticLevel.Info && d.Message == "Part 'Bracket' imports a file, so thread is not used.");
    }

    [Fact]
    public void TheWriterWritesTheThreadAsItWasWrittenAndTheListReadsBackTheSame()
    {
      var doc = Parse("- thread: 1/4-20 UNC\n- thread clearance: 0.6mm\n- depth: through\n- actions: subtract\n");
      var text = ListWriter.Write(doc).Replace("\r\n", "\n");
      Assert.Contains("- thread: 1/4-20 UNC\n", text);
      Assert.Contains("- thread clearance: 0.6mm\n", text);
      var again = ListParser.Parse(text);
      Assert.DoesNotContain(again.Diagnostics, d => d.Level != DiagnosticLevel.Info);
      Assert.Equal(0.25, Hole(again).Thread.Major.Value, 9);
      Assert.Equal(text, ListWriter.Write(again).Replace("\r\n", "\n"));
    }
  }
}
