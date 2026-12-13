using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using ListModeling.Core.Syntax;

namespace ListModeling.ListCheck
{
  /// <summary>
  /// Reads a list with the plugin's own parser and prints what the parser reports.
  ///
  ///   ListCheck [--json] &lt;file&gt;     reads the list from a file
  ///   ListCheck [--json] -          reads the list from standard input
  ///   ListCheck --file-name &lt;text&gt;  reads no list: says what model a name stands for
  ///
  /// Without --json: one line per diagnostic, "error 12: message", "warning 30: message"
  /// or "info 4: message", in the order of their lines, then one summary line. A
  /// diagnostic that belongs to no line has the number 0.
  ///
  /// With --json the report also holds "fileName": the model the list's FileName line
  /// names, or null when the list names none.
  ///
  /// Exit code: 0 the list has no error, 1 it has errors, 2 it could not be read or the
  /// call was wrong.
  ///
  /// --file-name prints {"fileName":"bracket.3dm"} and ends with 0, or {"problem":"..."}
  /// and ends with 1 when the text cannot name a model. The rules are those of the
  /// FileName line, so a name typed elsewhere is read the way a list's is.
  ///
  /// The parser sees what is written. What only Rhino can tell, such as a cut that
  /// fails or a cutter that reaches nothing, shows when the list is run.
  /// </summary>
  internal static class Program
  {
    private const int ExitClean = 0;
    private const int ExitErrors = 1;
    private const int ExitUnreadable = 2;

    private static int Main(string[] args)
    {
      Console.OutputEncoding = new UTF8Encoding(false);

      bool json = false;
      string source = null;
      for (int i = 0; i < args.Length; i++)
      {
        string arg = args[i];
        if (arg == "--json") json = true;
        else if (arg == "--help" || arg == "-h") { Console.Out.WriteLine(Usage); return ExitClean; }
        else if (arg == "--file-name")
        {
          // The name is the next argument and the only other one. An empty one is still a name to judge.
          if (args.Length != 2 || i != 0) return WrongCall("--file-name takes one name and nothing else");
          return CheckFileName(args[1]);
        }
        else if (source == null) source = arg;
        else return WrongCall("more than one file was given");
      }
      if (source == null) return WrongCall("no file was given");

      string text;
      try
      {
        text = source == "-" ? ReadStandardInput() : File.ReadAllText(source);
      }
      catch (Exception error) when (error is IOException || error is UnauthorizedAccessException
                                    || error is ArgumentException || error is NotSupportedException)
      {
        Console.Error.WriteLine("ListCheck: the list could not be read (" + source + "): " + error.Message);
        return ExitUnreadable;
      }

      ListDocument document = ListParser.Parse(text);
      List<Diagnostic> diagnostics = document.Diagnostics.OrderBy(d => d.Line).ToList();
      int errors = diagnostics.Count(d => d.Level == DiagnosticLevel.Error);
      int warnings = diagnostics.Count(d => d.Level == DiagnosticLevel.Warning);
      int infos = diagnostics.Count(d => d.Level == DiagnosticLevel.Info);

      if (json)
      {
        var report = new
        {
          file = source == "-" ? null : source,
          errors,
          warnings,
          infos,
          fileName = document.Settings.FileName,
          diagnostics = diagnostics.Select(d => new { level = Word(d.Level), line = Math.Max(d.Line, 0), message = d.Message }),
        };
        Console.Out.WriteLine(JsonSerializer.Serialize(report));
      }
      else
      {
        foreach (Diagnostic diagnostic in diagnostics)
        {
          Console.Out.WriteLine(Word(diagnostic.Level) + " " + Math.Max(diagnostic.Line, 0) + ": " + OneLine(diagnostic.Message));
        }
        Console.Out.WriteLine("ListCheck: " + Count(errors, "error") + ", " + Count(warnings, "warning") + ", " + Count(infos, "info line") + ".");
      }

      return errors > 0 ? ExitErrors : ExitClean;
    }

    private const string Usage =
      "ListCheck [--json] <file>     reads a list with the List Modeling parser and prints its diagnostics\n" +
      "ListCheck [--json] -          the same, with the list on standard input\n" +
      "ListCheck --file-name <text>  prints the model a name stands for, as JSON; reads no list\n" +
      "Exit code: 0 no error, 1 errors (or a name that cannot be used), 2 the list could not be read.";

    // What a name stands for under the rules of the FileName line, as one line of JSON.
    private static int CheckFileName(string written)
    {
      if (ModelFileName.TryNormalize(written, out string fileName, out string problem))
      {
        Console.Out.WriteLine(JsonSerializer.Serialize(new { fileName }));
        return ExitClean;
      }
      Console.Out.WriteLine(JsonSerializer.Serialize(new { problem }));
      return ExitErrors;
    }

    private static int WrongCall(string what)
    {
      Console.Error.WriteLine("ListCheck: " + what + ".");
      Console.Error.WriteLine(Usage);
      return ExitUnreadable;
    }

    private static string ReadStandardInput()
    {
      using (var reader = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false)))
      {
        return reader.ReadToEnd();
      }
    }

    private static string Word(DiagnosticLevel level)
    {
      switch (level)
      {
        case DiagnosticLevel.Error: return "error";
        case DiagnosticLevel.Warning: return "warning";
        default: return "info";
      }
    }

    private static string Count(int number, string noun) => number + " " + noun + (number == 1 ? "" : "s");

    private static string OneLine(string message) => (message ?? "").Replace("\r", " ").Replace("\n", " ");
  }
}
