using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using ListModeling.Core.Syntax;
using Xunit;

namespace ListModeling.Syntax.Tests
{
  /// <summary>
  /// Every list example in the documentation parses. A fenced block marked `markdown` in
  /// README.md or a file under docs/ is read as a list: as written it must give no error,
  /// and a fragment of property lines, read as the lines of one part, must give no value
  /// that cannot be read. A fragment may leave out sizes a whole part needs. A block that
  /// continues an earlier example on the same page (a group reference, say) is read after
  /// the whole lists written before it there, and only errors on its own lines count.
  /// docs/roadmap.md is left out: its examples sketch syntax that is not built yet.
  /// </summary>
  [Trait("suite", "unit")]
  public class DocExampleTests
  {
    static readonly Regex Fence = new Regex("^```markdown[ \\t]*\\n(?<body>.*?)^```", RegexOptions.Multiline | RegexOptions.Singleline);

    public static IEnumerable<object[]> Examples()
    {
      var files = new List<string> { Path.Combine(RepoPaths.Root, "README.md") };
      files.AddRange(Directory.GetFiles(Path.Combine(RepoPaths.Root, "docs"), "*.md")
        .Where(p => !Path.GetFileName(p).Equals("roadmap.md", StringComparison.OrdinalIgnoreCase))
        .OrderBy(p => p, StringComparer.Ordinal));

      foreach (var file in files)
      {
        var text = File.ReadAllText(file).Replace("\r\n", "\n");
        var context = string.Empty;
        foreach (Match match in Fence.Matches(text))
        {
          int line = text.Substring(0, match.Index).Count(c => c == '\n') + 1;
          var body = match.Groups["body"].Value;
          yield return new object[] { Path.GetFileName(file) + ":" + line, body, context };
          if (body.StartsWith("# ", StringComparison.Ordinal))
            context += body + "\n";
        }
      }
    }

    [Theory]
    [MemberData(nameof(Examples))]
    public void ADocumentedListParsesWithoutErrors(string where, string body, string context)
    {
      var errors = ListParser.Parse(body).Diagnostics.Where(d => d.Level == DiagnosticLevel.Error).ToList();
      if (errors.Count > 0 && context.Length > 0)
      {
        // A continuation of an earlier example: read after it, and judge only its own lines.
        int first = context.Count(c => c == '\n') + 1;
        errors = ListParser.Parse(context + body).Diagnostics
          .Where(d => d.Level == DiagnosticLevel.Error && d.Line >= first).ToList();
      }
      Assert.True(errors.Count == 0, where + ": " + string.Join(" | ", errors));
    }

    [Theory]
    [MemberData(nameof(Examples))]
    public void EveryValueInADocumentedFragmentReads(string where, string body, string context)
    {
      if (Regex.IsMatch(body, "^#", RegexOptions.Multiline))
        return;
      var doc = ListParser.Parse("# Element: Boolean\n\n## Part\n\n" + body);
      var unreadable = doc.Diagnostics
        .Where(d => d.Level == DiagnosticLevel.Error && d.Message.StartsWith("Cannot read", StringComparison.Ordinal))
        .ToList();
      Assert.True(unreadable.Count == 0, where + ": " + string.Join(" | ", unreadable));
    }
  }
}
