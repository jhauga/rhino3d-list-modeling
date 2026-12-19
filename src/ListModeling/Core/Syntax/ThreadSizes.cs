using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text.RegularExpressions;

namespace ListModeling.Core.Syntax
{
  /// <summary>
  /// The thread a "thread" line names: the size as written, its major diameter and its
  /// pitch, in the unit of its series (millimeters for ISO, inches for unified threads).
  /// </summary>
  public sealed class ThreadSpec
  {
    public ThreadSpec(string written, Measure major, Measure pitch, string series, int line)
    {
      Written = written;
      Major = major;
      Pitch = pitch;
      Series = series;
      Line = line;
    }

    /// <summary>The size as the list wrote it, such as "M3" or "1/4-20".</summary>
    public string Written { get; }

    /// <summary>The major (outside) diameter of the thread.</summary>
    public Measure Major { get; }

    /// <summary>The rise of one turn: the ISO pitch, or one inch over the threads per inch.</summary>
    public Measure Pitch { get; }

    /// <summary>"ISO coarse", "ISO fine", "UNC", "UNF" or "UN" (a pitch outside both series).</summary>
    public string Series { get; }

    public int Line { get; }
  }

  /// <summary>
  /// The thread sizes a list can name: ISO metric coarse threads from M1.6 to M12 (ISO 261),
  /// any other ISO size with its pitch written (M3x0.35), and unified inch threads from #0 to
  /// 1/2 in, coarse (UNC) and fine (UNF), as ASME B1.1 gives them.
  /// </summary>
  public static class ThreadSizes
  {
    /// <summary>ISO 261 coarse pitches in millimeters, by major diameter.</summary>
    static readonly SortedDictionary<double, double> IsoCoarse = new SortedDictionary<double, double>
    {
      { 1.6, 0.35 }, { 2, 0.4 }, { 2.5, 0.45 }, { 3, 0.5 }, { 3.5, 0.6 }, { 4, 0.7 },
      { 5, 0.8 }, { 6, 1.0 }, { 8, 1.25 }, { 10, 1.5 }, { 12, 1.75 },
    };

    /// <summary>Numbered unified sizes: threads per inch, coarse and fine; 0 where the series has none.</summary>
    static readonly SortedDictionary<int, (int Coarse, int Fine)> Numbered = new SortedDictionary<int, (int, int)>
    {
      { 0, (0, 80) }, { 1, (64, 72) }, { 2, (56, 64) }, { 3, (48, 56) }, { 4, (40, 48) }, { 5, (40, 44) },
      { 6, (32, 40) }, { 8, (32, 36) }, { 10, (24, 32) }, { 12, (24, 28) },
    };

    /// <summary>Fractional unified sizes to 1/2 in: major diameter in inches, threads per inch coarse and fine.</summary>
    static readonly Dictionary<string, (double Major, int Coarse, int Fine)> Fractional = new Dictionary<string, (double, int, int)>
    {
      { "1/4", (0.25, 20, 28) }, { "5/16", (0.3125, 18, 24) }, { "3/8", (0.375, 16, 24) },
      { "7/16", (0.4375, 14, 20) }, { "1/2", (0.5, 13, 20) },
    };

    /// <summary>Thread depth over pitch: 5/8 of the 60-degree triangle's height, ISO 68-1.</summary>
    public const double DepthPerPitch = 0.625 * 0.8660254037844386;

    static readonly Regex SeriesWord = new Regex(@"\s*\b(UNC|UNF|UNEF|UNS|UN)\b(\s*-?\s*\d[AB])?\s*$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    static readonly Regex Metric = new Regex(@"^M\s*(?<d>\d+(?:\.\d+)?)(?:\s*[xX*]\s*(?<p>\d+(?:\.\d+)?))?$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    static readonly Regex NumberedSize = new Regex(@"^(?:#\s*(?<n>\d+)(?:\s*-\s*(?<t>\d+))?|(?<n>\d+)\s*-\s*(?<t>\d+))$", RegexOptions.CultureInvariant);
    static readonly Regex FractionSize = new Regex(@"^(?<f>\d+/\d+)\s*(?:-\s*(?<t>\d+))?$", RegexOptions.CultureInvariant);

    const string Help = "write an ISO size such as M3 or M3x0.35, or an inch size such as #4-40, 4-40 or 1/4-20";

    /// <summary>The ISO coarse sizes the list knows, as they are written: M1.6, M2, and so on.</summary>
    public static IEnumerable<string> IsoCoarseSizes => IsoCoarse.Keys.Select(d => "M" + Number(d));

    /// <summary>
    /// Reads a thread size. Returns false with an error when it cannot be read or cannot be
    /// a thread; a warning, when not null, says what was read but is unusual.
    /// </summary>
    public static bool TryParse(string text, int line, out ThreadSpec spec, out string error, out string warning)
    {
      spec = null;
      error = null;
      warning = null;
      var written = (text ?? string.Empty).Trim();
      var size = SeriesWord.Replace(written, string.Empty).Trim();
      if (size.Length == 0)
      {
        error = $"Cannot read thread '{written}': {Help}.";
        return false;
      }

      var metric = Metric.Match(size);
      if (metric.Success)
        return ReadMetric(written, metric, line, out spec, out error);

      var numbered = NumberedSize.Match(size);
      if (numbered.Success)
        return ReadNumbered(written, numbered, line, out spec, out error, out warning);

      var fraction = FractionSize.Match(size);
      if (fraction.Success)
        return ReadFraction(written, fraction, line, out spec, out error, out warning);

      error = $"Cannot read thread '{written}': {Help}.";
      return false;
    }

    static bool ReadMetric(string written, Match match, int line, out ThreadSpec spec, out string error)
    {
      spec = null;
      error = null;
      double major = double.Parse(match.Groups["d"].Value, CultureInfo.InvariantCulture);
      bool known = IsoCoarse.TryGetValue(major, out var coarse);
      double pitch;
      string series;
      if (match.Groups["p"].Success)
      {
        pitch = double.Parse(match.Groups["p"].Value, CultureInfo.InvariantCulture);
        series = known && Math.Abs(pitch - coarse) < 1e-9 ? "ISO coarse" : "ISO fine";
      }
      else if (known)
      {
        pitch = coarse;
        series = "ISO coarse";
      }
      else
      {
        error = $"Thread '{written}': M{Number(major)} is not an ISO coarse size the list knows ({string.Join(", ", IsoCoarseSizes)}); " +
                $"write its pitch after an x, as M{Number(major)}x1.";
        return false;
      }
      return Make(written, major, pitch, LengthUnit.Millimeters, series, line, out spec, out error);
    }

    static bool ReadNumbered(string written, Match match, int line, out ThreadSpec spec, out string error, out string warning)
    {
      spec = null;
      error = null;
      warning = null;
      int number = int.Parse(match.Groups["n"].Value, CultureInfo.InvariantCulture);
      if (!Numbered.TryGetValue(number, out var tpi))
      {
        error = $"Thread '{written}': #{number} is not a numbered inch size the list knows (#0 to #6, #8, #10 and #12).";
        return false;
      }
      double major = 0.060 + 0.013 * number;
      return ReadInch(written, $"#{number}", major, tpi.Coarse, tpi.Fine, match.Groups["t"], line, out spec, out error, out warning);
    }

    static bool ReadFraction(string written, Match match, int line, out ThreadSpec spec, out string error, out string warning)
    {
      spec = null;
      error = null;
      warning = null;
      var fraction = match.Groups["f"].Value;
      if (!Fractional.TryGetValue(fraction, out var size))
      {
        error = $"Thread '{written}': {fraction} in is not an inch size the list knows (1/4, 5/16, 3/8, 7/16 and 1/2 in, and #0 to #12).";
        return false;
      }
      return ReadInch(written, fraction, size.Major, size.Coarse, size.Fine, match.Groups["t"], line, out spec, out error, out warning);
    }

    static bool ReadInch(string written, string name, double major, int coarse, int fine, Group tpiGroup, int line,
      out ThreadSpec spec, out string error, out string warning)
    {
      spec = null;
      warning = null;
      int tpi;
      string series;
      if (tpiGroup.Success)
      {
        tpi = int.Parse(tpiGroup.Value, CultureInfo.InvariantCulture);
        if (tpi == coarse)
          series = "UNC";
        else if (tpi == fine)
          series = "UNF";
        else
        {
          series = "UN";
          var known = coarse > 0 ? $"{coarse} (UNC) or {fine} (UNF)" : $"{fine} (UNF)";
          warning = $"Thread '{written}': {tpi} threads per inch is not the UNC or the UNF pitch of {name}, which is {known}; the thread is made as written.";
        }
      }
      else
      {
        // #0 has no coarse thread, so its only series is the fine one.
        tpi = coarse > 0 ? coarse : fine;
        series = coarse > 0 ? "UNC" : "UNF";
      }
      if (tpi <= 0)
      {
        error = $"Thread '{written}': the threads per inch must be more than 0.";
        return false;
      }
      return Make(written, major, 1.0 / tpi, LengthUnit.Inches, series, line, out spec, out error);
    }

    // The pitch must leave a core: the thread is 5/8 of the triangle's height deep.
    static bool Make(string written, double major, double pitch, LengthUnit unit, string series, int line, out ThreadSpec spec, out string error)
    {
      spec = null;
      error = null;
      if (major <= 0 || pitch <= 0)
      {
        error = $"Thread '{written}': the size and the pitch must be more than 0.";
        return false;
      }
      if (DepthPerPitch * pitch >= major / 2)
      {
        error = $"Thread '{written}': a pitch of {Number(pitch)}{Units.Suffix(unit)} is too coarse for a diameter of {Number(major)}{Units.Suffix(unit)}.";
        return false;
      }
      spec = new ThreadSpec(written, new Measure(major, unit), new Measure(pitch, unit), series, line);
      return true;
    }

    static string Number(double value) => value.ToString("0.######", CultureInfo.InvariantCulture);
  }
}
