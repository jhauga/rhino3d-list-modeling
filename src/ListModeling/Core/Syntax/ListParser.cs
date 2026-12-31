using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text.RegularExpressions;

namespace ListModeling.Core.Syntax
{
  /// <summary>
  /// Reads the Markdown list format into a ListDocument.
  ///
  /// Structure:
  ///   # Document               the document block: units, tolerance, FileName, layers and materials (see ReadDocumentLine)
  ///   # Element: Type          starts an element (Type is Boolean, BooleanDifference, ...)
  ///   - key: value             before the first header: a default for every part in the element
  ///   ## Name                  a header; deeper headers ("###", "####", ...) nest under it
  ///   ### group:id             a header whose part joins the group with that id
  ///   - key: value             a property of the header above it ("*" and "+" bullets also work)
  ///     - key: value           a nested line, read by the less indented bullet above it
  ///
  /// A header with deeper headers under it is a container: it is never built, and its
  /// lines are defaults for every header nested below it, at any depth. A header with
  /// none is a part. A part starts from the element defaults, then applies the lines of
  /// each header above it, outermost first, then its own, so the nearest line wins. An
  /// empty value drops what the headers above said about that key.
  ///
  /// A header that repeats an earlier name reuses it. A repeated container name continues
  /// that container: lines under the repeat apply to its parts from there on, and only the
  /// headers listed under the repeat are built. A repeat with nothing under it builds that
  /// part, or every part of that container, again. "group:id[*]" and "group:id[n]" build
  /// parts of an earlier group again. A rebuilt part keeps the values of the headers it was
  /// first written under; the headers around the repeat fill in only what those leave out.
  ///
  /// A header with no deeper header under it is a sequence when its own lines hold steps
  /// (see ReadSteps): actions that run in order on what is selected, with select,
  /// deselect and value lines among them. Steps are never passed down from a container,
  /// the element defaults or a group reference. A "set-material" line is a step under a
  /// header that is a sequence or selects, and a value like LayerName anywhere else (see
  /// ScanHeader).
  ///
  /// A header whose lines hold "Import" places a file as a block instead of building a
  /// shape (see ReadImport). Import is an ordinary value, so a container passes it down.
  ///
  /// filletEdge, radius (pipe stations) and LayerName (nested layers) read their nested
  /// lines. Under any other property, nested lines are applied as ordinary properties,
  /// so a list indented unevenly still reads the way it always did.
  ///
  /// Lines that start with "()->", "()=>" or "&lt;!--" are comments, and so are block quotes
  /// ("&gt; note") and thematic breaks ("---"). HTML comments may span several lines. Code
  /// fence lines are ignored so a list pasted inside a fenced block still parses.
  /// Backticks around header text are stripped.
  /// </summary>
  public static class ListParser
  {
    static readonly Regex HeaderPattern = new Regex(@"^\s{0,3}(?<hashes>#{1,6})\s+(?<text>.+?)\s*#*\s*$", RegexOptions.Compiled);
    static readonly Regex BulletPattern = new Regex(@"^(?<indent>[ \t]*)[-*+][ \t]+(?<body>.*)$", RegexOptions.Compiled);
    static readonly Regex KeyValuePattern = new Regex(@"^(?<key>[A-Za-z0-9_.][A-Za-z0-9_ .%\-]*?)\s*:\s*(?<value>.*)$", RegexOptions.Compiled);
    static readonly Regex ThematicBreak = new Regex(@"^ {0,3}([-*_])[ \t]*(?:\1[ \t]*){2,}$", RegexOptions.Compiled);
    static readonly Regex TrailingAnnotation = new Regex(@"\s*\([^()]*\)\s*->.*$", RegexOptions.Compiled);
    static readonly Regex HtmlComment = new Regex(@"<!--.*?-->", RegexOptions.Compiled);
    static readonly Regex QuotedSegment = new Regex("\"([^\"]*)\"", RegexOptions.Compiled);
    static readonly Regex GroupPattern = new Regex(@"^\s*group\s*:\s*(?<id>.+)$", RegexOptions.Compiled | RegexOptions.IgnoreCase);
    static readonly Regex GroupReferencePattern = new Regex(@"^\s*group\s*:\s*(?<id>[^\[\]]+?)\s*\[(?<sel>[^\]]*)\]\s*$", RegexOptions.Compiled | RegexOptions.IgnoreCase);
    static readonly Regex StationParameter =new Regex(@"^\s*(?<num>[-+]?(?:\d+\.?\d*|\.\d+))\s*(?<percent>%)?\s*$", RegexOptions.Compiled);

    /// <summary>One bullet line and the bullets nested under it.</summary>
    sealed class Node
    {
      public Node(int indent, int line, string key, string value)
      {
        Indent = indent;
        Line = line;
        Key = key;
        Value = value;
      }

      public int Indent { get; }
      public int Line { get; }
      /// <summary>The key as written; null for a bullet without "key:".</summary>
      public string Key { get; }
      /// <summary>The cleaned value, or the cleaned bullet text when there is no key.</summary>
      public string Value { get; }
      public List<Node> Children { get; } = new List<Node>();
    }

    /// <summary>
    /// A header where a part or a container was first written, with the lines written under
    /// it. A later header with the same name may continue it, so its lines can grow.
    /// </summary>
    sealed class Definition
    {
      public Definition(string name, string group, int line, Definition parent)
      {
        Name = name;
        Group = group;
        Line = line;
        Parent = parent;
      }

      /// <summary>The header text; for a grouped part, the name of the nearest header above it that is not a group.</summary>
      public string Name { get; }
      public string Group { get; }
      public int Line { get; }
      /// <summary>The definition this one was written under; null at the top of an element.</summary>
      public Definition Parent { get; }
      public List<Node> Lines { get; } = new List<Node>();
      public List<Definition> Children { get; } = new List<Definition>();
      /// <summary>True once a deeper header was written under it.</summary>
      public bool IsContainer { get; set; }

      /// <summary>This definition and every one it was written under, outermost first.</summary>
      public List<Definition> Chain()
      {
        var chain = new List<Definition>();
        for (var level = this; level != null; level = level.Parent)
          chain.Insert(0, level);
        return chain;
      }

      /// <summary>Every part written under this container, at any depth, in the order written.</summary>
      public IEnumerable<Definition> Parts()
      {
        foreach (var child in Children)
        {
          if (!child.IsContainer)
            yield return child;
          else
            foreach (var part in child.Parts())
              yield return part;
        }
      }
    }

    /// <summary>
    /// What a header does where it is written. Define writes a new definition, or rebuilds an
    /// earlier part when nothing is written under it. Continue goes on with an earlier
    /// container. GroupRef rebuilds parts of an earlier group.
    /// </summary>
    enum PlaceKind { Define, Continue, GroupRef }

    /// <summary>One header as it appears in the element being read.</summary>
    sealed class Place
    {
      Place(int level, int line, PlaceKind kind, string name)
      {
        Level = level;
        Line = line;
        Kind = kind;
        Scratch = new Part(name, line);
      }

      public static Place Define(int level, int line, Definition definition, Definition earlier)
        => new Place(level, line, PlaceKind.Define, definition.Name) { Definition = definition, Earlier = earlier };

      public static Place Continue(int level, int line, Definition definition)
        => new Place(level, line, PlaceKind.Continue, definition.Name) { Definition = definition };

      public static Place Reference(int level, int line, string group, string selector)
        => new Place(level, line, PlaceKind.GroupRef, group) { Group = group, Selector = selector };

      public int Level { get; }
      public int Line { get; }
      public PlaceKind Kind { get; }
      /// <summary>The definition the lines go to; null for a group reference.</summary>
      public Definition Definition { get; private set; }
      /// <summary>Define only: an earlier part of the same name, rebuilt when nothing is written under this header.</summary>
      public Definition Earlier { get; private set; }
      /// <summary>GroupRef only: the group id and the text between the brackets.</summary>
      public string Group { get; private set; }
      public string Selector { get; private set; }
      /// <summary>GroupRef only: lines written under the reference, applied after everything else.</summary>
      public List<Node> SiteLines { get; } = new List<Node>();
      /// <summary>Where this header's lines go.</summary>
      public List<Node> Target => Kind == PlaceKind.GroupRef ? SiteLines : Definition.Lines;
      public int LineCount { get; set; }
      /// <summary>Define only: true once the definition is registered, which happens when anything is written under it.</summary>
      public bool Committed { get; set; }
      /// <summary>Takes every line once as it is read, so each problem is reported once and in order.</summary>
      public Part Scratch { get; }
      /// <summary>True once a deeper header appears under this one, which makes it a container.</summary>
      public bool HasDeeper { get; set; }
    }

    /// <summary>A part an element will build, with where it came from, until the element ends.</summary>
    sealed class Candidate
    {
      public Candidate(Part part, Definition source, bool isImplicit, bool hasSiteLines)
      {
        Part = part;
        Source = source;
        IsImplicit = isImplicit;
        HasSiteLines = hasSiteLines;
      }

      public Part Part { get; }
      public Definition Source { get; }
      /// <summary>Built by repeating a container's name; yields to explicit group references.</summary>
      public bool IsImplicit { get; }
      public bool HasSiteLines { get; }
    }

    public static ListDocument Parse(string text)
    {
      var doc = new ListDocument();
      if (text == null)
        return doc;

      Element element = null;
      var elementDefaults = new List<Node>();
      Part elementScratch = null;
      // Headers of the current element that are still open, outermost first.
      var places = new List<Place>();
      // What the current element will build, and the groups it references explicitly.
      var candidates = new List<Candidate>();
      var referencedGroups = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

      // Whole document: the latest definition by header name, and each group's parts in order.
      var byName = new Dictionary<string, Definition>(StringComparer.Ordinal);
      var groups = new Dictionary<string, List<Definition>>(StringComparer.OrdinalIgnoreCase);

      // Top level property lines wait here until the next line at their level shows that
      // nothing more is nested under them.
      var pending = new List<Node>();
      var open = new Stack<Node>();
      bool inHtmlComment = false;

      // Lines of a "# Document" block, read into the settings when the block's lines end.
      bool inDocument = false;
      var documentNodes = new List<Node>();

      // A new definition joins the document once anything is written under it, so a bare
      // repeat of an earlier part rebuilds that part instead of shadowing it.
      void Commit(Place place)
      {
        if (place.Kind != PlaceKind.Define || place.Committed)
          return;
        place.Committed = true;
        var definition = place.Definition;
        definition.Parent?.Children.Add(definition);
        if (definition.Group == null)
          byName[NameKey(definition.Name)] = definition;
        else
        {
          if (!groups.TryGetValue(definition.Group, out var items))
            groups[definition.Group] = items = new List<Definition>();
          items.Add(definition);
        }
      }

      void ApplyPending()
      {
        foreach (var node in documentNodes)
          ReadDocumentLine(doc.Settings, node, doc.Diagnostics);
        documentNodes.Clear();

        if (pending.Count > 0)
        {
          var place = places.Count > 0 ? places[places.Count - 1] : null;
          var lines = place != null ? place.Target : elementDefaults;
          var scratch = place != null ? place.Scratch : elementScratch;
          foreach (var node in pending)
          {
            lines.Add(node);
            ApplyProperty(scratch, node, doc.Diagnostics, null);
          }
          if (place != null)
          {
            place.LineCount += pending.Count;
            Commit(place);
          }
        }
        pending.Clear();
        open.Clear();
      }

      int? GroupIndex(Definition definition)
        => definition.Group != null && groups.TryGetValue(definition.Group, out var items) ? items.IndexOf(definition) : (int?)null;

      void Build(Definition definition, Place place, bool isImplicit, int? groupIndex)
        => candidates.Add(new Candidate(
          Resolve(definition, place, places, elementDefaults, place.SiteLines, groupIndex),
          definition, isImplicit, place.LineCount > 0 && place.Kind == PlaceKind.GroupRef));

      void BuildReference(Place place)
      {
        bool all = place.Selector.Trim() == "*";
        int index = -1;
        if (!all && !(int.TryParse(place.Selector.Trim(), NumberStyles.None, CultureInfo.InvariantCulture, out index)))
        {
          doc.Diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, place.Line,
            $"Cannot read '[{place.Selector}]' after group '{place.Group}'; write [*] or one number, counting from 0."));
          return;
        }
        if (!groups.TryGetValue(place.Group, out var items) || items.Count == 0)
        {
          doc.Diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, place.Line,
            $"No group '{place.Group}' is written before line {place.Line}."));
          return;
        }
        if (!all && index >= items.Count)
        {
          doc.Diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, place.Line,
            $"Group '{place.Group}' has {items.Count} part{(items.Count == 1 ? "" : "s")} before line {place.Line}, counting from 0; [{index}] is not one of them."));
          return;
        }

        referencedGroups.Add(place.Group);
        if (all)
          for (int i = 0; i < items.Count; i++)
            Build(items[i], place, false, i);
        else
          Build(items[index], place, false, index);
      }

      // Closes the open headers at or below a level. A header that closes without a deeper
      // header under it builds now, from the lines read so far.
      void CloseFrom(int level)
      {
        while (places.Count > 0 && places[places.Count - 1].Level >= level)
        {
          var place = places[places.Count - 1];
          if (place.HasDeeper)
          {
            // Steps run where they are written and are never passed down.
            WarnAboutStepsNotRun(OwnLinesOf(place), StepsOnContainer, doc.Diagnostics);
          }
          else
          {
            switch (place.Kind)
            {
              case PlaceKind.GroupRef:
                WarnAboutStepsNotRun(place.SiteLines, StepsOnGroupReference, doc.Diagnostics);
                BuildReference(place);
                break;

              case PlaceKind.Continue:
                if (place.LineCount > 0)
                {
                  WarnAboutStepsNotRun(OwnLinesOf(place), StepsOnContainer, doc.Diagnostics);
                  doc.Diagnostics.Add(new Diagnostic(DiagnosticLevel.Info, place.Line,
                    $"Header '{place.Definition.Name}' (line {place.Line}) continues the container from line {place.Definition.Line}; its lines apply from here on and nothing is built from it here."));
                }
                else
                  foreach (var part in place.Definition.Parts())
                    Build(part, place, true, GroupIndex(part));
                break;

              default:
                if (place.LineCount == 0 && place.Earlier != null)
                  Build(place.Earlier, place, false, GroupIndex(place.Earlier));
                else
                {
                  Commit(place);
                  // Value lines are checked once here, where the header is written,
                  // however many times its part is built.
                  doc.Diagnostics.AddRange(ScanHeader(place.Definition.Lines, null, out _, out _).Warnings);
                  Build(place.Definition, place, false, null);
                }
                break;
            }
          }
          places.RemoveAt(places.Count - 1);
        }
      }

      // Every header is closed. A rebuilt container leaves out the groups this element
      // references by name, and each definition is built once per element.
      void FinishElement()
      {
        WarnAboutStepsNotRun(elementDefaults, StepsOnContainer, doc.Diagnostics);
        CloseFrom(0);
        var first = new Dictionary<Definition, Candidate>();
        foreach (var candidate in candidates)
        {
          if (candidate.IsImplicit && candidate.Source.Group != null && referencedGroups.Contains(candidate.Source.Group))
            continue;
          if (!candidate.HasSiteLines)
          {
            if (first.TryGetValue(candidate.Source, out var earlier))
            {
              doc.Diagnostics.Add(new Diagnostic(DiagnosticLevel.Info, candidate.Part.Line,
                $"'{candidate.Part.DisplayName}' is already built in this element (line {earlier.Part.Line}); the mention on line {candidate.Part.Line} is skipped."));
              continue;
            }
            first[candidate.Source] = candidate;
          }
          element.Parts.Add(candidate.Part);
        }
        candidates.Clear();
        referencedGroups.Clear();
      }

      void StartElement(Element started)
      {
        element = started;
        doc.Elements.Add(element);
        elementDefaults = new List<Node>();
        elementScratch = new Part(element.Type, element.Line);
      }

      var lines = text.Replace("\r\n", "\n").Replace('\r', '\n').Split('\n');
      for (int i = 0; i < lines.Length; i++)
      {
        int lineNumber = i + 1;
        var line = lines[i];

        if (inHtmlComment)
        {
          int close = line.IndexOf("-->", StringComparison.Ordinal);
          if (close < 0)
            continue;
          line = line.Substring(close + 3);
          inHtmlComment = false;
        }
        line = HtmlComment.Replace(line, string.Empty);
        int opener = line.IndexOf("<!--", StringComparison.Ordinal);
        if (opener >= 0)
        {
          inHtmlComment = true;
          line = line.Substring(0, opener);
        }

        var trimmed = line.Trim();
        if (trimmed.Length == 0 || IsComment(trimmed) || ThematicBreak.IsMatch(line))
          continue;

        var header = HeaderPattern.Match(line);
        if (header.Success)
        {
          ApplyPending();
          int level = header.Groups["hashes"].Value.Length;
          var headerText = CleanHeaderText(header.Groups["text"].Value);

          if (level == 1)
          {
            if (element != null)
              FinishElement();
            if (IsDocumentHeader(headerText))
            {
              // Not an element: its lines go to the settings until the next level 1 header.
              element = null;
              inDocument = true;
              if (doc.Settings.Line == 0)
                doc.Settings.Line = lineNumber;
              else
                doc.Diagnostics.Add(new Diagnostic(DiagnosticLevel.Info, lineNumber,
                  $"This '# Document' block continues the one on line {doc.Settings.Line}; where both say something, the later line wins."));
              continue;
            }
            inDocument = false;
            StartElement(ParseElementHeader(headerText, lineNumber));
            continue;
          }

          inDocument = false;

          if (element == null)
          {
            StartElement(new Element("Element", "Boolean", lineNumber));
            doc.Diagnostics.Add(new Diagnostic(DiagnosticLevel.Info, lineNumber,
              "No '# Element:' header before the first part; assuming '# Element: Boolean'."));
          }

          // A header belongs under the nearest open header with fewer "#", which becomes
          // a container for it. A group reference cannot hold headers.
          CloseFrom(level);
          while (places.Count > 0 && places[places.Count - 1].Kind == PlaceKind.GroupRef)
          {
            var reference = places[places.Count - 1];
            doc.Diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, lineNumber,
              $"Header '{headerText}' is nested under the group reference on line {reference.Line}, which cannot hold headers; it is read as if written beside it."));
            CloseFrom(reference.Level);
          }
          var above = places.Count > 0 ? places[places.Count - 1] : null;
          if (above != null)
          {
            above.HasDeeper = true;
            above.Definition.IsContainer = true;
            Commit(above);
          }

          var parent = above?.Definition;
          if (TryParseGroupHeader(headerText, out var groupId, out var selector))
          {
            places.Add(selector != null
              ? Place.Reference(level, lineNumber, groupId, selector)
              : Place.Define(level, lineNumber, new Definition(NearestName(parent) ?? headerText, groupId, lineNumber, parent), null));
            continue;
          }

          // A name written before continues that container, or rebuilds that part when
          // nothing is written under it. A container that is still open is never continued.
          byName.TryGetValue(NameKey(headerText), out var earlier);
          if (earlier != null && places.Any(p => p.Definition == earlier))
            earlier = null;
          places.Add(earlier != null && earlier.IsContainer
            ? Place.Continue(level, lineNumber, earlier)
            : Place.Define(level, lineNumber, new Definition(headerText, null, lineNumber, parent), earlier));
          continue;
        }

        var bullet = BulletPattern.Match(line);
        if (bullet.Success)
        {
          var node = ReadNode(IndentWidth(bullet.Groups["indent"].Value), lineNumber, bullet.Groups["body"].Value);

          if (inDocument)
          {
            while (open.Count > 0 && open.Peek().Indent >= node.Indent)
              open.Pop();
            if (open.Count == 0)
              documentNodes.Add(node);
            else
              open.Peek().Children.Add(node);
            open.Push(node);
            continue;
          }

          if (element == null)
          {
            if (IsPropertyKey(node.Key))
              doc.Diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, lineNumber,
                "Property before any '# Element:' header is ignored."));
            else
              doc.Diagnostics.Add(new Diagnostic(DiagnosticLevel.Info, lineNumber, "Ignored: " + Truncate(trimmed, 60)));
            continue;
          }

          while (open.Count > 0 && open.Peek().Indent >= node.Indent)
            open.Pop();

          if (open.Count == 0)
          {
            ApplyPending();
            if (!IsPropertyKey(node.Key))
            {
              doc.Diagnostics.Add(new Diagnostic(DiagnosticLevel.Info, lineNumber, "Ignored: " + Truncate(trimmed, 60)));
              continue;
            }
            pending.Add(node);
          }
          else
          {
            open.Peek().Children.Add(node);
          }
          open.Push(node);
          continue;
        }

        // Anything else (prose, stray text) is ignored but noted once per line.
        ApplyPending();
        doc.Diagnostics.Add(new Diagnostic(DiagnosticLevel.Info, lineNumber, "Ignored: " + Truncate(trimmed, 60)));
      }
      ApplyPending();
      if (element != null)
        FinishElement();

      Validate(doc);
      return doc;
    }

    /// <summary>The lines written under this header itself: all of a new definition's, or those a repeat added.</summary>
    static IEnumerable<Node> OwnLinesOf(Place place)
    {
      if (place.Kind == PlaceKind.GroupRef)
        return place.SiteLines;
      if (place.Kind == PlaceKind.Continue)
        return place.Definition.Lines.Skip(Math.Max(0, place.Definition.Lines.Count - place.LineCount));
      return place.Definition.Lines;
    }

    /// <summary>
    /// How header names are compared: trimmed, case insensitive, runs of spaces as one.
    /// The runner matches step targets to headers the same way.
    /// </summary>
    internal static string NameKey(string name)
      => Regex.Replace((name ?? string.Empty).Trim(), @"\s+", " ").ToLowerInvariant();

    /// <summary>Reads text the way a LayerName value is read, into a "Parent::Child" path; null when it names no layer.</summary>
    internal static string LayerPathOf(string text)
    {
      var segments = new List<string>();
      AddLayerSegments(segments, text);
      return segments.Count == 0 ? null : string.Join("::", segments);
    }

    /// <summary>The name a grouped part takes: that of the nearest header above it that is not a group.</summary>
    static string NearestName(Definition definition)
    {
      for (var level = definition; level != null; level = level.Parent)
        if (level.Group == null)
          return level.Name;
      return null;
    }

    /// <summary>
    /// Builds a part by replaying lines. First the context: the element defaults, then the
    /// headers above the place it is built that it does not descend from. Then its chain:
    /// the headers it was written under, outermost first, with their lines as they stand
    /// now, and last the lines written under a group reference. An empty value in the
    /// chain falls back to what the context said. Problems were reported when the lines
    /// were read, so the replay only records whether the part has an error.
    /// </summary>
    static Part Resolve(Definition definition, Place place, List<Place> openPlaces, List<Node> elementDefaults,
      List<Node> siteLines, int? groupIndex)
    {
      var part = new Part(definition.Name, place.Line)
      {
        DefinitionLine = definition.Line,
        Group = definition.Group,
        GroupIndex = groupIndex,
      };
      var muted = new List<Diagnostic>();
      var chain = definition.Chain();

      // Each header's first edge block replaces the blocks the lines before it gave.
      part.EdgeBlocksReplace = true;
      foreach (var node in elementDefaults)
        ApplyProperty(part, node, muted, null);
      foreach (var above in openPlaces)
      {
        if (above == place)
          break;
        if (above.Definition != null && !chain.Contains(above.Definition))
        {
          part.EdgeBlocksReplace = true;
          foreach (var node in above.Definition.Lines)
            ApplyProperty(part, node, muted, null);
        }
      }

      var baseline = part.Clone();
      string inheritedLayer = null;
      foreach (var level in chain)
      {
        // The layer a valueless select reads when the header's own lines name none.
        if (level == definition)
          inheritedLayer = part.LayerName;
        part.EdgeBlocksReplace = true;
        foreach (var node in level.Lines)
          ApplyProperty(part, node, muted, baseline);
      }
      part.EdgeBlocksReplace = true;
      foreach (var node in siteLines)
        ApplyProperty(part, node, muted, baseline);
      part.EdgeBlocksReplace = false;

      ResolveCoordinates(part);
      FillPath(part, definition, place, openPlaces, chain);
      bool ownSteps = ReadSteps(part, definition.Lines, inheritedLayer);
      ReadImport(part, definition.Lines, ownSteps);
      return part;
    }

    /// <summary>
    /// The names that own what a part builds: the open headers above the place it is built,
    /// then the headers it was written under, outermost first, each name once.
    /// </summary>
    static void FillPath(Part part, Definition definition, Place place, List<Place> openPlaces, List<Definition> chain)
    {
      var seen = new HashSet<string>(StringComparer.Ordinal);
      void Add(string name)
      {
        if (!string.IsNullOrWhiteSpace(name) && seen.Add(NameKey(name)))
          part.Path.Add(name.Trim());
      }

      foreach (var above in openPlaces)
      {
        if (above == place)
          break;
        if (above.Definition != null)
          Add(above.Definition.Name);
      }
      foreach (var level in chain)
        Add(level.Name);
    }

    static bool IsComment(string trimmed)
      => trimmed.StartsWith("()->", StringComparison.Ordinal)
      || trimmed.StartsWith("()=>", StringComparison.Ordinal)
      || trimmed.StartsWith("<!--", StringComparison.Ordinal)
      || trimmed.StartsWith("```", StringComparison.Ordinal)
      || trimmed.StartsWith("~~~", StringComparison.Ordinal)
      || trimmed.StartsWith(">", StringComparison.Ordinal);

    /// <summary>Leading whitespace width, a tab counting as two spaces. Only comparisons matter.</summary>
    static int IndentWidth(string indent)
    {
      int width = 0;
      foreach (var c in indent)
        width += c == '\t' ? 2 : 1;
      return width;
    }

    static Node ReadNode(int indent, int line, string body)
    {
      var pair = KeyValuePattern.Match(body);
      return pair.Success
        ? new Node(indent, line, pair.Groups["key"].Value.Trim(), CleanValue(pair.Groups["value"].Value))
        : new Node(indent, line, null, CleanValue(body));
    }

    /// <summary>Property keys start with a letter or underscore; "0: .1" only makes sense nested.</summary>
    static bool IsPropertyKey(string key)
      => !string.IsNullOrEmpty(key) && (key[0] == '_' || (key[0] >= 'A' && key[0] <= 'Z') || (key[0] >= 'a' && key[0] <= 'z'));

    static string NormalizeKey(string key)
      => (key ?? string.Empty).Replace(" ", "").Replace("_", "").Replace("-", "").ToLowerInvariant();

    static string CleanHeaderText(string text)
    {
      var cleaned = TrailingAnnotation.Replace(text, string.Empty).Trim();
      cleaned = cleaned.Trim('`').Trim();
      return cleaned;
    }

    static string CleanValue(string value)
    {
      var cleaned = TrailingAnnotation.Replace(value ?? string.Empty, string.Empty).Trim();
      cleaned = cleaned.Trim('`').Trim();
      if (cleaned.Equals("null", StringComparison.OrdinalIgnoreCase) ||
          cleaned.Equals("none", StringComparison.OrdinalIgnoreCase))
        return string.Empty;
      return cleaned;
    }

    /// <summary>"# Document", in any letter case and with nothing after it, starts the document block.</summary>
    static bool IsDocumentHeader(string text)
      => text.Trim().Equals("Document", StringComparison.OrdinalIgnoreCase);

    static Element ParseElementHeader(string text, int line)
    {
      // "Element: BooleanDifference", "Part: curve", or just "BooleanDifference".
      var colon = text.IndexOf(':');
      if (colon > 0)
      {
        var kind = text.Substring(0, colon).Trim();
        var type = text.Substring(colon + 1).Trim();
        if (kind.Equals("Element", StringComparison.OrdinalIgnoreCase) ||
            kind.Equals("Part", StringComparison.OrdinalIgnoreCase))
          return new Element(kind, type, line);
      }
      return new Element("Element", text.Trim(), line);
    }

    /// <summary>
    /// "group:id" starts a part of that group; "group:id[*]" and "group:id[2]" refer back to
    /// parts of it written earlier. The selector is the text between the brackets, or null.
    /// </summary>
    static bool TryParseGroupHeader(string headerText, out string id, out string selector)
    {
      id = null;
      selector = null;
      var reference = GroupReferencePattern.Match(headerText);
      if (reference.Success)
      {
        id = reference.Groups["id"].Value.Trim();
        selector = reference.Groups["sel"].Value;
        return true;
      }
      var match = GroupPattern.Match(headerText);
      if (!match.Success)
        return false;
      id = match.Groups["id"].Value.Trim();
      return true;
    }

    // ---- Document block -------------------------------------------------------------

    /// <summary>
    /// One top level line of a "# Document" block: units, tolerance, the model's file name,
    /// the layer tree or the materials. A later line wins over an earlier one; an empty
    /// value drops what was said before.
    /// </summary>
    static void ReadDocumentLine(DocumentSettings settings, Node node, List<Diagnostic> diagnostics)
    {
      if (node.Key == null)
      {
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Info, node.Line, "Ignored: " + Truncate(node.Value, 60)));
        return;
      }

      var value = node.Value;
      switch (NormalizeKey(node.Key))
      {
        case "units":
        case "unit":
          if (value.Length == 0)
            settings.Units = LengthUnit.Model;
          else if (Units.TryParseUnit(value, out var unit) && unit != LengthUnit.Model)
            settings.Units = unit;
          else
            diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, node.Line,
              $"Unknown unit '{value}' in the document block; numbers without a unit stay in the document's units."));
          IgnoreNested(node, diagnostics);
          return;

        case "tolerance":
        case "absolutetolerance":
          settings.Tolerance = ReadTolerance(value, node.Line, diagnostics);
          IgnoreNested(node, diagnostics);
          return;

        case "filename":
          // A name that cannot be a file name warns, and the list runs as if the line were
          // not written: what an earlier line said stays.
          if (value.Length == 0)
            settings.FileName = null;
          else if (ModelFileName.TryNormalize(value, out var fileName, out var problem))
            settings.FileName = fileName;
          else
            diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, node.Line,
              $"Cannot use FileName '{value}': {problem}; the line is not used."));
          IgnoreNested(node, diagnostics);
          return;

        case "layers":
        case "layer":
          if (value.Length > 0)
            diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, node.Line,
              $"'layers' takes one nested line per layer; '{value}' is ignored."));
          if (node.Children.Count == 0)
            diagnostics.Add(new Diagnostic(DiagnosticLevel.Info, node.Line, "'layers' has no layers nested under it."));
          ReadLayerTree(settings.Layers, node.Children, diagnostics);
          return;

        case "materials":
        case "material":
          if (value.Length > 0)
            diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, node.Line,
              $"'materials' takes one nested line per material; '{value}' is ignored."));
          if (node.Children.Count == 0)
            diagnostics.Add(new Diagnostic(DiagnosticLevel.Info, node.Line, "'materials' has no materials nested under it."));
          foreach (var child in node.Children)
            ReadMaterial(settings, child, diagnostics);
          return;

        default:
          settings.Extra.Add(new KeyValuePair<string, string>(node.Key.Trim(), value));
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Info, node.Line,
            $"Unknown document line '{node.Key.Trim()}' kept but not used."));
          IgnoreNested(node, diagnostics);
          return;
      }
    }

    static void IgnoreNested(Node node, List<Diagnostic> diagnostics)
    {
      foreach (var child in node.Children)
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Info, child.Line, "Ignored: " + Truncate(DescribeNode(child), 60)));
    }

    /// <summary>A length greater than zero; anything else warns and leaves the document's tolerance in use.</summary>
    static Measure? ReadTolerance(string value, int line, List<Diagnostic> diagnostics)
    {
      if (value.Length == 0)
        return null;
      if (!Units.TryParse(value, out var measure, out var unknownUnit, out var error))
      {
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, line,
          error == null
            ? $"Cannot read tolerance '{value}'; the document's tolerance is used."
            : $"Cannot read tolerance '{value}': {error}; the document's tolerance is used."));
        return null;
      }
      if (unknownUnit != null)
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, line, $"Unknown unit '{unknownUnit}' on tolerance; using the list's units."));
      if (measure.Value <= 0)
      {
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, line,
          $"Tolerance must be greater than zero, got '{value}'; the document's tolerance is used."));
        return null;
      }
      return measure;
    }

    /// <summary>
    /// Nested lines of "layers", one layer each: a name, optionally followed by a colon and
    /// a color. Nesting gives the parent. A layer named twice at one level is one layer,
    /// and a later color wins.
    /// </summary>
    static void ReadLayerTree(List<DocumentLayer> into, IEnumerable<Node> nodes, List<Diagnostic> diagnostics)
    {
      foreach (var node in nodes)
      {
        SplitLayerLine(node, out var name, out var color);
        var segments = name.Split(new[] { "::" }, StringSplitOptions.None).Select(n => n.Trim().Trim('"').Trim()).ToList();
        if (segments.Count == 0 || segments.Any(n => n.Length == 0))
        {
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, node.Line,
            $"Layer line '{Truncate(DescribeNode(node), 40)}' has no name; it and the layers under it are ignored."));
          continue;
        }
        if (color != null && !ColorParser.TryParse(color, out _))
        {
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, node.Line,
            $"Color '{color}' for layer '{segments[segments.Count - 1]}' not recognized; the layer keeps its color."));
          color = null;
        }

        // "Parent::Child" on one line is the same as nesting the child under its parent.
        var level = into;
        DocumentLayer layer = null;
        for (int i = 0; i < segments.Count; i++)
        {
          bool last = i == segments.Count - 1;
          layer = level.FirstOrDefault(l => string.Equals(l.Name, segments[i], StringComparison.OrdinalIgnoreCase));
          if (layer == null)
          {
            layer = new DocumentLayer(segments[i], last ? color : null, node.Line);
            level.Add(layer);
          }
          else if (last && color != null)
            layer.Color = color;
          level = layer.Children;
        }
        ReadLayerTree(layer.Children, node.Children, diagnostics);
      }
    }

    /// <summary>
    /// A layer line's name and color. The name is the key when the line has one. Otherwise
    /// the text splits at its last colon when what follows reads as a color, and is all
    /// name when it does not.
    /// </summary>
    static void SplitLayerLine(Node node, out string name, out string color)
    {
      // A key followed by "::" is the start of a path, which the line reads as text.
      if (node.Key != null && !node.Value.StartsWith(":", StringComparison.Ordinal))
      {
        name = node.Key.Trim();
        color = node.Value.Length == 0 ? null : node.Value;
        return;
      }

      var text = node.Key != null ? node.Key.Trim() + ":" + node.Value : node.Value.Trim();
      name = text;
      color = null;
      int colon = text.LastIndexOf(':');
      // A colon that is half of "::" separates layers, not a name from its color.
      if (colon <= 0 || text[colon - 1] == ':')
        return;
      var after = text.Substring(colon + 1).Trim();
      if (after.Length == 0)
        name = text.Substring(0, colon).Trim();
      else if (ColorParser.TryParse(after, out _))
      {
        name = text.Substring(0, colon).Trim();
        color = after;
      }
    }

    // ---- Materials ------------------------------------------------------------------

    /// <summary>
    /// One nested line of "materials": a name, optionally followed by a colon and a color or
    /// the path of a ".rmtl" file, with the material's values nested under it (see
    /// MaterialValue.Table). A material named twice is one material, and later values win.
    /// </summary>
    static void ReadMaterial(DocumentSettings settings, Node node, List<Diagnostic> diagnostics)
    {
      SplitMaterialLine(node, out var name, out var value);
      name = ImportFiles.Clean(name);
      if (name.Length == 0)
      {
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, node.Line,
          $"Material line '{Truncate(DescribeNode(node), 40)}' has no name; it and the lines under it are ignored."));
        return;
      }

      var material = settings.FindMaterial(name);
      if (material == null)
        settings.Materials.Add(material = new DocumentMaterial(name, node.Line));
      else
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Info, node.Line,
          $"Material '{material.Name}' is declared on line {material.Line} already; this is the same material, and the later values win."));

      if (value != null)
      {
        if (DocumentMaterial.IsFile(value))
        {
          material.File = ImportFiles.Clean(value);
          material.FileLine = node.Line;
        }
        else if (ColorParser.TryParse(value, out _))
          material.Colors["color"] = value;
        else
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, node.Line,
            $"'{value}' for material '{material.Name}' is not a color and not a .rmtl file; it is not used."));
      }

      foreach (var child in node.Children)
        ReadMaterialValue(material, child, diagnostics);
    }

    /// <summary>
    /// A material line's name and value, read the way a layer line is (see SplitLayerLine),
    /// with the path of a ".rmtl" file accepted where a color is. A path may hold a colon of
    /// its own (a drive), so before a path the name ends at the first colon outside its quotes.
    /// </summary>
    static void SplitMaterialLine(Node node, out string name, out string value)
    {
      SplitLayerLine(node, out name, out value);
      if (value == null && DocumentMaterial.IsFile(name))
      {
        int from = name.StartsWith("\"", StringComparison.Ordinal) ? Math.Max(0, name.IndexOf('"', 1)) : 0;
        int colon = name.IndexOf(':', from);
        if (colon > 0)
        {
          value = name.Substring(colon + 1).Trim();
          name = name.Substring(0, colon).Trim();
        }
      }
      if (name.StartsWith(":", StringComparison.Ordinal))
        name = string.Empty;
    }

    /// <summary>
    /// One nested line of a material: a value of MaterialValue.Table, or the file it is
    /// loaded from. An empty value drops what was said before. A number outside its range
    /// is moved to the nearest end: Rhino stores whatever it is given.
    /// </summary>
    static void ReadMaterialValue(DocumentMaterial material, Node node, List<Diagnostic> diagnostics)
    {
      IgnoreNested(node, diagnostics);
      if (node.Key == null)
      {
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Info, node.Line, "Ignored: " + Truncate(node.Value, 60)));
        return;
      }

      var key = NormalizeKey(node.Key);
      var value = node.Value;
      if (key == "file")
      {
        var path = ImportFiles.Clean(value);
        if (path.Length == 0)
        {
          material.File = null;
          material.FileLine = 0;
        }
        else if (DocumentMaterial.IsFile(path))
        {
          material.File = path;
          material.FileLine = node.Line;
        }
        else
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, node.Line,
            $"Material '{material.Name}': \"{path}\" is not a material file. A material file ends in .rmtl."));
        return;
      }

      var known = MaterialValue.Table.FirstOrDefault(v => v.Key == key);
      if (known == null)
      {
        material.Extra.Add(new KeyValuePair<string, string>(node.Key.Trim(), value));
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, node.Line,
          $"Unknown value '{node.Key.Trim()}' for material '{material.Name}' kept but not used. A material takes {string.Join(", ", MaterialValue.Table.Select(v => v.Key))} or file."));
        return;
      }

      if (value.Length == 0)
      {
        material.Colors.Remove(key);
        material.Numbers.Remove(key);
      }
      else if (known.IsColor)
      {
        if (ColorParser.TryParse(value, out _))
          material.Colors[key] = value;
        else
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, node.Line,
            $"Color '{value}' for {key} of material '{material.Name}' not recognized; it is not used."));
      }
      else if (!Units.TryParse(value, out var number, out var unknownUnit, out _) || unknownUnit != null || number.Unit != LengthUnit.Model)
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, node.Line,
          $"Cannot read {key} '{value}' of material '{material.Name}' as a plain number; it is not used."));
      else
      {
        double inside = Math.Min(known.Max, Math.Max(known.Min, number.Value));
        if (inside != number.Value)
        {
          string range = double.IsPositiveInfinity(known.Max)
            ? $"is {NumberText(known.Min)} or more"
            : $"runs from {NumberText(known.Min)} to {NumberText(known.Max)}";
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, node.Line,
            $"{key} of material '{material.Name}' {range}; '{value}' is read as {NumberText(inside)}."));
        }
        material.Numbers[key] = inside;
      }
    }

    static string NumberText(double value) => value.ToString("0.####", CultureInfo.InvariantCulture);

    // ---- Properties ---------------------------------------------------------------

    /// <summary>
    /// Applies one property line. An empty value with nothing nested under it puts that
    /// key back to what the baseline says: the built-in default when baseline is null.
    /// </summary>
    static void ApplyProperty(Part part, Node node, List<Diagnostic> diagnostics, Part baseline)
    {
      part.HasProperties = true;
      var key = NormalizeKey(node.Key);
      var value = node.Value;
      int line = node.Line;

      if (value.Length == 0 && node.Children.Count == 0 && ResetProperty(part, key, baseline))
        return;

      switch (key)
      {
        case "layername":
        case "layer":
          part.LayerName = ReadLayerPath(part, node, diagnostics, baseline);
          return;

        case "radius":
        case "r":
          ApplyRadius(part, node, diagnostics, baseline);
          return;

        case "filletedge":
        case "filletedges":
        case "fillet":
        case "fillets":
          ApplyEdgeBlock(part, node, EdgeBlockKind.Fillet, diagnostics);
          return;

        case "chamferedge":
        case "chamferedges":
        case "chamfer":
        case "chamfers":
          ApplyEdgeBlock(part, node, EdgeBlockKind.Chamfer, diagnostics);
          return;

        case "points":
          ApplyPoints(part, node, diagnostics);
          return;

        case "positions":
          ApplyPositions(part, node, diagnostics);
          return;

        case "cornerradius":
        case "cornerradii":
          ApplyCornerRadius(part, value, line, diagnostics);
          break;

        case "turns":
          ApplyTurns(part, value, line, diagnostics);
          break;

        case "pitch":
          part.Pitch = ParseMeasure(part, value, "pitch", line, diagnostics);
          break;

        case "thread":
          ApplyThread(part, value, line, diagnostics);
          break;

        case "threadclearance":
          part.ThreadClearance = ParseMeasure(part, value, "thread clearance", line, diagnostics);
          if (part.ThreadClearance.HasValue && part.ThreadClearance.Value.Value < 0)
          {
            part.HasError = true;
            diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, line,
              $"Part '{part.DisplayName}': a thread clearance cannot be negative."));
          }
          break;

        case "import":
          ApplyImport(part, value, line, diagnostics, baseline);
          break;

        case "rotation":
          if (value.Length > 0)
            ApplyRotation(part, value, line, diagnostics);
          break;

        case "layercolor":
        case "color":
        case "colour":
          part.LayerColor = value.Length == 0 ? null : value;
          break;

        case "layermaterial":
        case "setmaterial":
        {
          // One pair of quotes around the name is dropped; empty quotes say what an empty
          // value says. Under a header that is a sequence or selects, its own
          // "set-material" line is a step, and ReadSteps takes this value away again.
          var material = ImportFiles.Clean(value);
          if (material.Length == 0)
            ResetProperty(part, key, baseline);
          else if (key == "layermaterial")
          {
            part.LayerMaterial = material;
            part.LayerMaterialLine = line;
          }
          else
          {
            part.Material = material;
            part.MaterialLine = line;
          }
          break;
        }

        case "orientation":
          if (TryParseOrientation(value, out var orientation))
            part.Orientation = orientation;
          else
            diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, line,
              $"Unknown orientation '{value}'; using top."));
          break;

        case "shape":
          ApplyShape(part, value, line, diagnostics);
          part.ShapeSet = true;
          break;

        case "sides":
          if (int.TryParse(value, NumberStyles.Integer, CultureInfo.InvariantCulture, out var sides) && sides >= 3)
          {
            part.Shape = PartShape.Polygon;
            part.ShapeSet = true;
            part.PolygonSides = sides;
          }
          else
            diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, line, $"Invalid polygon side count '{value}'."));
          break;

        case "height":
          part.Height = ParseMeasure(part, value, "height", line, diagnostics);
          break;
        case "width":
          part.Width = ParseMeasure(part, value, "width", line, diagnostics);
          break;
        case "depth":
        case "thickness":
        case "distance":
        case "length":
          if (value.Equals("through", StringComparison.OrdinalIgnoreCase))
          {
            part.Depth = null;
            part.DepthThrough = true;
          }
          else
          {
            part.Depth = ParseMeasure(part, value, "depth", line, diagnostics);
            part.DepthThrough = false;
          }
          break;
        case "offset":
        case "elevation":
          var offset = ParseMeasure(part, value, "offset", line, diagnostics);
          if (offset.HasValue)
            part.Coordinates.Add(new CoordinateWrite(CoordinateSource.Offset, CoordinateSlot.Depth, offset.Value));
          break;

        case "position":
        case "pos":
        case "center":
        case "centre":
          ApplyPosition(part, value, line, diagnostics);
          break;

        case "xposition":
        case "xpos":
        case "yposition":
        case "ypos":
        case "zposition":
        case "zpos":
          var world = ParseMeasure(part, value, key[0] + "-position", line, diagnostics);
          if (world.HasValue)
            part.Coordinates.Add(WorldWrite(key[0], world.Value));
          break;

        case "actions":
        case "action":
          ApplyActions(part, value, line, diagnostics);
          break;

        case "curve":
        case "rail":
          part.CurveName = value.Length == 0 ? null : value;
          break;

        case "select":
        case "deselect":
        case "value":
          // Steps are read from a header's own lines once every line is applied (see
          // ReadSteps); on the part itself these lines change nothing.
          break;

        case "filename":
          // The model's name is said once for the whole list, in the document block. Here
          // the line is kept for the writer, like any line that is not used.
          if (value.Length > 0 || node.Children.Count == 0)
            part.Extra[node.Key.Trim()] = value;
          FlattenExtra(part, node.Key.Trim(), node.Children);
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, line,
            $"'{node.Key.Trim()}' names the model and belongs in the '# Document' block; under a header it is not used."));
          return;

        default:
          // Unknown keys are kept for the writer; nested lines under them are kept too,
          // flattened to "key.child" so they still round trip.
          if (value.Length > 0 || node.Children.Count == 0)
            part.Extra[node.Key.Trim()] = value;
          FlattenExtra(part, node.Key.Trim(), node.Children);
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Info, line, $"Unknown property '{node.Key.Trim()}' kept but not used."));
          return;
      }

      // A single-value property has nothing to read from nested lines, so they are applied
      // to the part as if they had been written at the top level.
      ApplyChildrenAsProperties(part, node.Children, diagnostics, baseline);
    }

    static void ApplyChildrenAsProperties(Part part, IEnumerable<Node> children, List<Diagnostic> diagnostics, Part baseline)
    {
      foreach (var child in children)
      {
        if (IsPropertyKey(child.Key))
          ApplyProperty(part, child, diagnostics, baseline);
        else
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Info, child.Line, "Ignored: " + Truncate(DescribeNode(child), 60)));
      }
    }

    /// <summary>
    /// Puts a known key back to the baseline's value (a fresh part when baseline is null).
    /// Returns false for an unknown key, which is kept as written instead.
    /// </summary>
    static bool ResetProperty(Part part, string key, Part baseline)
    {
      var from = baseline ?? new Part(part.Name, part.Line);
      switch (key)
      {
        case "layername":
        case "layer":
          part.LayerName = from.LayerName;
          return true;
        case "layercolor":
        case "color":
        case "colour":
          part.LayerColor = from.LayerColor;
          return true;
        case "layermaterial":
          part.LayerMaterial = from.LayerMaterial;
          part.LayerMaterialLine = from.LayerMaterialLine;
          return true;
        case "setmaterial":
          part.Material = from.Material;
          part.MaterialLine = from.MaterialLine;
          return true;
        case "orientation":
          part.Orientation = from.Orientation;
          return true;
        case "shape":
        case "sides":
          part.Shape = from.Shape;
          part.ShapeSet = from.ShapeSet;
          part.PolygonSides = from.PolygonSides;
          return true;
        case "height":
          part.Height = from.Height;
          return true;
        case "width":
          part.Width = from.Width;
          return true;
        case "depth":
        case "thickness":
        case "distance":
        case "length":
          part.Depth = from.Depth;
          part.DepthThrough = from.DepthThrough;
          return true;
        case "offset":
        case "elevation":
          DropCoordinates(part, CoordinateSource.Offset, baseline);
          return true;
        case "position":
        case "pos":
        case "center":
        case "centre":
          DropCoordinates(part, CoordinateSource.Position, baseline);
          return true;
        case "xposition":
        case "xpos":
          DropCoordinates(part, CoordinateSource.XPosition, baseline);
          return true;
        case "yposition":
        case "ypos":
          DropCoordinates(part, CoordinateSource.YPosition, baseline);
          return true;
        case "zposition":
        case "zpos":
          DropCoordinates(part, CoordinateSource.ZPosition, baseline);
          return true;
        case "radius":
        case "r":
          part.Width = from.Width;
          part.Height = from.Height;
          part.RadiusStations.Clear();
          part.RadiusStations.AddRange(from.RadiusStations);
          if (!part.ShapeSet)
            part.Shape = from.Shape;
          return true;
        case "filletedge":
        case "filletedges":
        case "fillet":
        case "fillets":
        case "chamferedge":
        case "chamferedges":
        case "chamfer":
        case "chamfers":
          // An empty block of either kind drops every block the headers above gave.
          part.EdgeBlocks.Clear();
          foreach (var block in from.EdgeBlocks)
            part.EdgeBlocks.Add(block.Clone());
          part.EdgeBlocksReplace = false;
          return true;
        case "points":
          part.Outline = from.Outline == null ? null : new List<OutlineSegment>(from.Outline);
          if (part.Shape == PartShape.Points && from.Shape != PartShape.Points)
          {
            part.Shape = from.Shape;
            part.ShapeSet = from.ShapeSet;
          }
          return true;
        case "cornerradius":
        case "cornerradii":
          part.CornerRadii.Clear();
          part.CornerRadii.AddRange(from.CornerRadii);
          return true;
        case "turns":
          part.Turns = from.Turns;
          return true;
        case "positions":
          part.Positions.Clear();
          part.Positions.AddRange(from.Positions);
          return true;
        case "pitch":
          part.Pitch = from.Pitch;
          return true;
        case "thread":
          part.Thread = from.Thread;
          return true;
        case "threadclearance":
          part.ThreadClearance = from.ThreadClearance;
          return true;
        case "import":
          part.ImportPath = from.ImportPath;
          part.ImportLine = from.ImportLine;
          return true;
        case "rotation":
          part.Rotation = from.Rotation;
          return true;
        case "actions":
        case "action":
          part.Actions.Clear();
          part.Actions.AddRange(from.Actions);
          return true;
        case "curve":
        case "rail":
          part.CurveName = from.CurveName;
          return true;
        default:
          return false;
      }
    }

    /// <summary>
    /// Drops the coordinates one kind of line wrote after the baseline. The baseline's own
    /// entries are always the start of the log, because the context is applied first, so
    /// what the context wrote shows through.
    /// </summary>
    static void DropCoordinates(Part part, CoordinateSource source, Part baseline)
    {
      int keep = baseline?.Coordinates.Count ?? 0;
      for (int i = part.Coordinates.Count - 1; i >= keep; i--)
        if (part.Coordinates[i].Source == source)
          part.Coordinates.RemoveAt(i);
    }

    static void FlattenExtra(Part part, string prefix, IEnumerable<Node> children)
    {
      foreach (var child in children)
      {
        var name = prefix + "." + (child.Key ?? child.Value).Trim();
        if (child.Key != null && (child.Value.Length > 0 || child.Children.Count == 0))
          part.Extra[name] = child.Value;
        FlattenExtra(part, name, child.Children);
      }
    }

    static string DescribeNode(Node node)
      => node.Key == null ? node.Value : node.Key + ": " + node.Value;

    // ---- Layer paths ----------------------------------------------------------------

    /// <summary>
    /// Reads "Parent::Child", "\"Parent\", \"Child\"", or a name with the child layer as
    /// a nested bullet, into one "::" path. Nested lines with a key are ordinary properties.
    /// </summary>
    static string ReadLayerPath(Part part, Node node, List<Diagnostic> diagnostics, Part baseline)
    {
      var segments = new List<string>();
      AddLayerSegments(segments, node.Value);

      var level = node;
      for (;;)
      {
        Node next = null;
        foreach (var child in level.Children)
        {
          if (child.Key != null)
          {
            ApplyChildrenAsProperties(part, new[] { child }, diagnostics, baseline);
            continue;
          }
          if (next == null)
            next = child;
          else
            diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, child.Line,
              $"LayerName lists more than one nested layer at the same level; using '{next.Value}', '{child.Value}' is ignored."));
        }
        if (next == null)
          break;
        AddLayerSegments(segments, next.Value);
        level = next;
      }

      return segments.Count == 0 ? null : string.Join("::", segments);
    }

    static void AddLayerSegments(List<string> segments, string text)
    {
      if (string.IsNullOrWhiteSpace(text))
        return;

      // Quotes split segments only when the value is nothing but quoted names and commas,
      // so a plain name that happens to contain a comma stays one layer.
      IEnumerable<string> pieces = new[] { text };
      var quoted = QuotedSegment.Matches(text);
      if (quoted.Count > 0 && Regex.IsMatch(QuotedSegment.Replace(text, string.Empty), @"^[\s,]*$"))
        pieces = quoted.Cast<Match>().Select(m => m.Groups[1].Value);

      foreach (var piece in pieces)
      {
        foreach (var segment in piece.Split(new[] { "::" }, StringSplitOptions.None))
        {
          var name = segment.Trim().Trim('"').Trim();
          if (name.Length > 0)
            segments.Add(name);
        }
      }
    }

    // ---- Radius and pipe stations ---------------------------------------------------

    /// <summary>
    /// "radius: 2" is one radius for the plane axes (and implies a circle when no shape is
    /// named), and is also the constant radius of a pipe. A nested block of
    /// "parameter: radius" lines gives a pipe a radius that changes along its curve.
    /// </summary>
    static void ApplyRadius(Part part, Node node, List<Diagnostic> diagnostics, Part baseline)
    {
      if (node.Value.Length > 0)
      {
        var radius = ParseMeasure(part, node.Value, "radius", node.Line, diagnostics);
        if (radius.HasValue)
        {
          part.Width = radius;
          part.Height = radius;
          if (!part.ShapeSet)
            part.Shape = PartShape.Circle;
          part.RadiusStations.Clear();
          part.RadiusStations.Add(new RadiusStation(null, false, radius.Value));
        }
        // With a value of its own, radius reads nothing nested, the same as any other
        // single-value property.
        ApplyChildrenAsProperties(part, node.Children, diagnostics, baseline);
        return;
      }

      if (node.Children.Count == 0)
        return;

      var stations = new List<RadiusStation>();
      foreach (var child in node.Children)
      {
        var match = child.Key == null ? Match.Empty : StationParameter.Match(child.Key);
        if (!match.Success)
        {
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, child.Line,
            $"Cannot read radius station '{DescribeNode(child)}'; write it as 'position: radius'."));
          part.HasError = true;
          continue;
        }

        double parameter = double.Parse(match.Groups["num"].Value, NumberStyles.Float, CultureInfo.InvariantCulture);
        bool percent = match.Groups["percent"].Success;
        if (percent && (parameter < 0 || parameter > 100))
        {
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, child.Line,
            $"Radius station '{child.Key}' must be between 0% and 100%."));
          part.HasError = true;
          continue;
        }

        if (child.Value.Length == 0)
        {
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, child.Line,
            $"Radius station '{child.Key}' has no radius."));
          part.HasError = true;
          continue;
        }

        var radius = ParseMeasure(part, child.Value, "radius", child.Line, diagnostics);
        if (radius.HasValue)
          stations.Add(new RadiusStation(parameter, percent, radius.Value));
      }

      part.RadiusStations.Clear();
      part.RadiusStations.AddRange(stations);
    }

    // ---- Edge blocks: fillets and chamfers ----------------------------------------------

    /// <summary>The words an edge block's messages use, so a fillet's read as they always have.</summary>
    sealed class EdgeWords
    {
      EdgeWords(string key, string noun, string size, string sizes, string done)
      {
        Key = key;
        Noun = noun;
        Size = size;
        Sizes = sizes;
        Done = done;
      }

      public static readonly EdgeWords Fillet = new EdgeWords("filletEdge", "Fillet", "radius", "radius", "filleted");
      public static readonly EdgeWords Chamfer = new EdgeWords("chamferEdge", "Chamfer", "distance", "distance", "chamfered");

      public static EdgeWords For(EdgeBlockKind kind) => kind == EdgeBlockKind.Chamfer ? Chamfer : Fillet;

      /// <summary>filletEdge or chamferEdge.</summary>
      public string Key { get; }
      /// <summary>Fillet or Chamfer, at the start of a message.</summary>
      public string Noun { get; }
      /// <summary>radius or distance.</summary>
      public string Size { get; }
      public string Sizes { get; }
      /// <summary>filleted or chamfered.</summary>
      public string Done { get; }
    }

    /// <summary>
    /// Reads a filletEdge or chamferEdge block. Each "select" picks loops by index (0 the
    /// start, 1 the end) and the "radius" (a chamfer's "distance") after it gives one value
    /// per loop, or a bracketed list that goes edge by edge, where 0 skips an edge.
    /// "select: top", "front" or "right" opens a group that counts loops along a world axis
    /// instead of along the part's depth; inside it, "at" picks loops by their coordinate.
    ///
    /// The first block of a header replaces the blocks the headers above gave; the ones
    /// after it in the same header are added to it, and run in the order written.
    /// </summary>
    static void ApplyEdgeBlock(Part part, Node node, EdgeBlockKind kind, List<Diagnostic> diagnostics)
    {
      var words = EdgeWords.For(kind);
      if (node.Value.Length > 0)
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, node.Line,
          $"{words.Key} takes nested 'select' and '{words.Size}' lines; '{node.Value}' is ignored."));

      var spec = new FilletSpec();
      ReadFilletLines(part, node.Children, FilletAxis.Extrusion, spec, words, diagnostics);

      foreach (var selection in spec.Selections.ToList())
      {
        if (selection.LoopCount == 0)
        {
          spec.Selections.Remove(selection);
          continue;
        }
        if (selection.Radii.Count == 0)
        {
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, selection.Line,
            $"{words.Noun} select has no {words.Size}; those edges are not {words.Done}."));
          spec.Selections.Remove(selection);
          continue;
        }
        // A whole loop needs a size; inside an edge by edge list a 0 skips that edge.
        if (selection.Radii.Any(entry => entry.Count == 1 ? entry[0].Value <= 0 : entry.Any(m => m.Value < 0)))
        {
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, selection.Line,
            $"{words.Noun} {words.Size} must be greater than zero; those edges are not {words.Done}."));
          spec.Selections.Remove(selection);
          continue;
        }
        if (selection.Radii.Count > selection.LoopCount)
        {
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, selection.Line,
            $"{words.Noun} select names {selection.LoopCount} loop(s) but gives {selection.Radii.Count} {words.Sizes} entries; the extra entries are ignored."));
          selection.Radii.RemoveRange(selection.LoopCount, selection.Radii.Count - selection.LoopCount);
        }
      }

      if (part.EdgeBlocksReplace)
      {
        part.EdgeBlocks.Clear();
        part.EdgeBlocksReplace = false;
      }

      if (spec.Selections.Count == 0)
      {
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, node.Line,
          $"{words.Key} has no usable 'select' and '{words.Size}' pair; no edges are {words.Done}."));
        return;
      }
      part.EdgeBlocks.Add(new EdgeBlock(kind, spec, node.Line));
    }

    static void ReadFilletLines(Part part, List<Node> nodes, FilletAxis axis, FilletSpec spec, EdgeWords words, List<Diagnostic> diagnostics)
    {
      FilletSelection last = null;
      List<List<Measure>> waitingRadii = null;
      int waitingLine = 0;

      void Start(FilletSelection selection, Node node)
      {
        last = selection;
        spec.Selections.Add(last);
        if (waitingRadii != null)
        {
          last.Radii.AddRange(waitingRadii);
          waitingRadii = null;
        }
        if (node.Children.Count > 0)
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, node.Children[0].Line,
            "Lines nested under a numbered select are ignored."));
      }

      foreach (var node in nodes)
      {
        var key = node.Key == null ? null : NormalizeKey(node.Key);

        if (key == "select" || key == "edges" || key == "edge" || key == "loops")
        {
          if (TryParseFaceAxis(node.Value, out var faceAxis, out var canonical, out var isAlias))
          {
            last = null;
            if (axis != FilletAxis.Extrusion)
            {
              diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, node.Line,
                $"'select: {node.Value}' cannot sit inside another face group; it is ignored."));
              continue;
            }
            if (isAlias)
              diagnostics.Add(new Diagnostic(DiagnosticLevel.Info, node.Line,
                $"'select: {node.Value}' counts loops along the same axis as '{canonical}': 0 is the lowest loop, 1 the highest."));
            if (node.Children.Count == 0)
              diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, node.Line,
                $"'select: {node.Value}' needs nested 'select' and '{words.Size}' lines."));
            ReadFilletLines(part, node.Children, faceAxis, spec, words, diagnostics);
            continue;
          }

          var selection = new FilletSelection(axis, node.Line);
          selection.Loops.AddRange(ReadLoops(node.Value, node.Line, words, diagnostics));
          Start(selection, node);
          continue;
        }

        if (key == "at")
        {
          if (axis == FilletAxis.Extrusion)
          {
            last = null;
            diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, node.Line,
              "'at' picks loops by their coordinate inside a face group (select: top, front or right); it is ignored here."));
            continue;
          }
          var selection = new FilletSelection(axis, node.Line);
          foreach (var item in SplitTopLevel(StripEnclosing(node.Value)))
          {
            var coordinate = ParseMeasure(part, item, "loop coordinate", node.Line, diagnostics);
            if (coordinate.HasValue)
              selection.Planes.Add(coordinate.Value);
          }
          if (selection.Planes.Count == 0)
            diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, node.Line,
              $"'at' names no coordinate; nothing is {words.Done} for it."));
          Start(selection, node);
          continue;
        }

        bool size = words == EdgeWords.Fillet
          ? key == "radius" || key == "r" || key == "radii"
          : key == "distance" || key == "distances" || key == "d";
        if (size)
        {
          var radii = ReadRadiusList(part, node.Value, node.Line, words.Noun.ToLowerInvariant() + " " + words.Size, diagnostics);
          if (last != null && last.Radii.Count == 0)
            last.Radii.AddRange(radii);
          else if (last == null && waitingRadii == null)
          {
            waitingRadii = radii;
            waitingLine = node.Line;
          }
          else
            diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, node.Line,
              $"This select already has a {words.Size}; the second one is ignored."));
          continue;
        }

        diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, node.Line,
          $"Unknown {words.Key} line '{Truncate(DescribeNode(node), 40)}' ignored."));
      }

      if (waitingRadii != null)
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, waitingLine,
          $"{words.Noun} {words.Size} has no select to go with; it is ignored."));
    }

    static List<int> ReadLoops(string text, int line, EdgeWords words, List<Diagnostic> diagnostics)
    {
      var loops = new List<int>();
      foreach (var token in StripEnclosing(text).Split(new[] { ',', ';', ' ', '\t' }, StringSplitOptions.RemoveEmptyEntries))
      {
        if (int.TryParse(token.Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out var index) && (index == 0 || index == 1))
        {
          if (!loops.Contains(index))
            loops.Add(index);
        }
        else
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, line,
            $"{words.Noun} select '{token.Trim()}' is not 0 (the start loop) or 1 (the end loop); it is ignored."));
      }
      if (loops.Count == 0)
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, line, $"{words.Noun} select names no loop; nothing is {words.Done} for it."));
      return loops;
    }

    /// <summary>".1, .02" is one value per loop; "[.1, .2], .3" goes edge by edge on the first loop.</summary>
    static List<List<Measure>> ReadRadiusList(Part part, string text, int line, string name, List<Diagnostic> diagnostics)
    {
      var result = new List<List<Measure>>();
      foreach (var item in SplitTopLevel(text))
      {
        var entry = new List<Measure>();
        var inner = item.StartsWith("[", StringComparison.Ordinal) && item.EndsWith("]", StringComparison.Ordinal)
          ? SplitTopLevel(item.Substring(1, item.Length - 2))
          : new List<string> { item };
        foreach (var value in inner)
        {
          var measure = ParseMeasure(part, value, name, line, diagnostics);
          if (measure.HasValue)
            entry.Add(measure.Value);
        }
        if (entry.Count > 0)
          result.Add(entry);
      }
      return result;
    }

    /// <summary>Splits on commas that are not inside brackets or parentheses.</summary>
    static List<string> SplitTopLevel(string text)
    {
      var pieces = new List<string>();
      int depth = 0, start = 0;
      for (int i = 0; i < text.Length; i++)
      {
        char c = text[i];
        if (c == '[' || c == '(') depth++;
        else if (c == ']' || c == ')') depth = Math.Max(0, depth - 1);
        else if (c == ',' && depth == 0)
        {
          pieces.Add(text.Substring(start, i - start));
          start = i + 1;
        }
      }
      pieces.Add(text.Substring(start));
      return pieces.Select(p => p.Trim()).Where(p => p.Length > 0).ToList();
    }

    static bool TryParseFaceAxis(string value, out FilletAxis axis, out string canonical, out bool isAlias)
    {
      isAlias = false;
      switch ((value ?? string.Empty).Trim().ToLowerInvariant())
      {
        case "top": axis = FilletAxis.Z; canonical = "top"; return true;
        case "z": axis = FilletAxis.Z; canonical = "top"; return true;
        case "bottom": axis = FilletAxis.Z; canonical = "top"; isAlias = true; return true;
        case "front": axis = FilletAxis.Y; canonical = "front"; return true;
        case "y": axis = FilletAxis.Y; canonical = "front"; return true;
        case "back": axis = FilletAxis.Y; canonical = "front"; isAlias = true; return true;
        case "right": axis = FilletAxis.X; canonical = "right"; return true;
        case "x": axis = FilletAxis.X; canonical = "right"; return true;
        case "left":
        case "side": axis = FilletAxis.X; canonical = "right"; isAlias = true; return true;
        default: axis = FilletAxis.Extrusion; canonical = null; return false;
      }
    }

    // ---- Outlines ---------------------------------------------------------------------

    /// <summary>
    /// "points" gives the part an outline: "(0, 0), (4, 0), (4, 2)" on one line, or one line
    /// per point nested under it, where "arc: mx, my, ex, ey" and "bezier: ax, ay, bx, by,
    /// ex, ey" curve from the point before them. A line that cannot be read is an error.
    /// </summary>
    static void ApplyPoints(Part part, Node node, List<Diagnostic> diagnostics)
    {
      var segments = new List<OutlineSegment>();
      if (node.Value.Length > 0)
      {
        foreach (var item in SplitTopLevel(node.Value))
        {
          if (item.Length < 2 || item[0] != '(' || item[item.Length - 1] != ')')
          {
            diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, node.Line,
              $"Cannot read point '{item}' in 'points'; on one line, write each pair in parentheses: (0, 0), (4, 0), (4, 2)."));
            part.HasError = true;
            continue;
          }
          var segment = ReadSegment(part, OutlineSegmentKind.Line, item, node.Line, diagnostics);
          if (segment != null)
            segments.Add(segment);
        }
        if (node.Children.Count > 0)
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, node.Children[0].Line,
            "'points' has pairs on its own line; the lines nested under it are ignored."));
      }
      else
      {
        foreach (var child in node.Children)
        {
          OutlineSegmentKind kind;
          string text = child.Value;
          switch (child.Key == null ? "" : NormalizeKey(child.Key))
          {
            case "":
            case "line":
              kind = OutlineSegmentKind.Line;
              break;
            case "arc":
              kind = OutlineSegmentKind.Arc;
              break;
            case "bezier":
              kind = OutlineSegmentKind.Bezier;
              break;
            default:
              diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, child.Line,
                $"Cannot read outline line '{Truncate(DescribeNode(child), 40)}'; write a pair, 'arc: mx, my, ex, ey' or 'bezier: ax, ay, bx, by, ex, ey'."));
              part.HasError = true;
              continue;
          }
          var segment = ReadSegment(part, kind, text, child.Line, diagnostics);
          if (segment != null)
            segments.Add(segment);
          foreach (var nested in child.Children)
            diagnostics.Add(new Diagnostic(DiagnosticLevel.Info, nested.Line, "Ignored: " + Truncate(DescribeNode(nested), 60)));
        }
      }

      if (segments.Count > 0 && segments[0].Kind != OutlineSegmentKind.Line)
      {
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, segments[0].Line,
          $"An outline starts with a plain pair, the point it starts from; line {segments[0].Line} is '{segments[0].Kind.ToString().ToLowerInvariant()}'."));
        part.HasError = true;
      }

      part.Outline = segments;
      part.Shape = PartShape.Points;
      part.ShapeSet = true;
    }

    /// <summary>
    /// "positions" builds one copy of the part per pair, in order, in place of its position:
    /// "(10, 10), (30, 10)" on one line, or one pair per nested line. A pair that cannot be
    /// read is an error; a third number, which position reads as the offset, is ignored here.
    /// </summary>
    static void ApplyPositions(Part part, Node node, List<Diagnostic> diagnostics)
    {
      var pairs = new List<KeyValuePair<string, int>>();
      if (node.Value.Length > 0)
      {
        foreach (var item in SplitTopLevel(node.Value))
        {
          if (item.Length < 2 || item[0] != '(' || item[item.Length - 1] != ')')
          {
            diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, node.Line,
              $"Cannot read position '{item}' in 'positions'; on one line, write each pair in parentheses: (10, 10), (30, 10)."));
            part.HasError = true;
            continue;
          }
          pairs.Add(new KeyValuePair<string, int>(item, node.Line));
        }
        if (node.Children.Count > 0)
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, node.Children[0].Line,
            "'positions' has pairs on its own line; the lines nested under it are ignored."));
      }
      else
      {
        foreach (var child in node.Children)
        {
          if (child.Key != null)
          {
            diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, child.Line,
              $"Cannot read position '{Truncate(DescribeNode(child), 40)}'; write one pair per line: 10, 10."));
            part.HasError = true;
            continue;
          }
          pairs.Add(new KeyValuePair<string, int>(child.Value, child.Line));
          foreach (var nested in child.Children)
            diagnostics.Add(new Diagnostic(DiagnosticLevel.Info, nested.Line, "Ignored: " + Truncate(DescribeNode(nested), 60)));
        }
      }

      var positions = new List<PlanePosition>();
      foreach (var pair in pairs)
      {
        var items = SplitTopLevel(StripEnclosing(pair.Key));
        if (items.Count < 2)
        {
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, pair.Value,
            $"Cannot read '{pair.Key}' in 'positions': a position takes two numbers."));
          part.HasError = true;
          continue;
        }
        if (items.Count > 2)
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, pair.Value,
            $"'positions' takes pairs on the profile plane; the rest of '{pair.Key}' is ignored."));
        var a = ParseMeasure(part, items[0], "position", pair.Value, diagnostics);
        var b = ParseMeasure(part, items[1], "position", pair.Value, diagnostics);
        if (a.HasValue && b.HasValue)
          positions.Add(new PlanePosition(a.Value, b.Value, pair.Value));
      }

      part.Positions.Clear();
      part.Positions.AddRange(positions);
    }

    /// <summary>The numbers of one outline line, as many as its kind takes; null when they cannot be read.</summary>
    static OutlineSegment ReadSegment(Part part, OutlineSegmentKind kind, string text, int line, List<Diagnostic> diagnostics)
    {
      var items = SplitTopLevel(StripEnclosing(text));
      int wanted = OutlineSegment.ValueCount(kind);
      if (items.Count != wanted)
      {
        string what = kind == OutlineSegmentKind.Arc ? "'arc' takes four numbers: a point on the arc, then where it ends"
          : kind == OutlineSegmentKind.Bezier ? "'bezier' takes six numbers: two control points, then where it ends"
          : "a point takes two numbers";
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, line, $"Cannot read '{text}' in 'points': {what}."));
        part.HasError = true;
        return null;
      }

      var values = new List<Measure>();
      foreach (var item in items)
      {
        var measure = ParseMeasure(part, item, "point", line, diagnostics);
        if (!measure.HasValue)
          return null;
        values.Add(measure.Value);
      }
      return new OutlineSegment(kind, values, line);
    }

    /// <summary>One to four corner radii, like CSS border-radius. A negative one warns and leaves its corner sharp.</summary>
    static void ApplyCornerRadius(Part part, string value, int line, List<Diagnostic> diagnostics)
    {
      var radii = new List<Measure>();
      foreach (var item in SplitTopLevel(StripEnclosing(value)))
      {
        var measure = ParseMeasure(part, item, "corner radius", line, diagnostics);
        if (!measure.HasValue)
          continue;
        if (measure.Value.Value < 0)
        {
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, line,
            $"Corner radius '{item}' is negative; that corner stays sharp."));
          radii.Add(new Measure(0, measure.Value.Unit));
          continue;
        }
        radii.Add(measure.Value);
      }
      if (radii.Count > 4)
      {
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, line,
          "cornerRadius takes up to four values (top left, top right, bottom right, bottom left); the rest are ignored."));
        radii.RemoveRange(4, radii.Count - 4);
      }
      part.CornerRadii.Clear();
      part.CornerRadii.AddRange(radii);
    }

    /// <summary>A thread size (see ThreadSizes): an error when it cannot be read, a warning when it is unusual.</summary>
    static void ApplyThread(Part part, string value, int line, List<Diagnostic> diagnostics)
    {
      if (value.Length == 0)
        return;
      if (!ThreadSizes.TryParse(value, line, out var spec, out var error, out var warning))
      {
        part.HasError = true;
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, line, error));
        return;
      }
      if (warning != null)
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, line, warning));
      part.Thread = spec;
    }

    /// <summary>A helix's turns: a plain number, fractions and arithmetic allowed. A unit on it is ignored with a warning.</summary>
    static void ApplyTurns(Part part, string value, int line, List<Diagnostic> diagnostics)
    {
      if (!Units.TryParse(value, out var measure, out var unknownUnit, out var error))
      {
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, line,
          error == null ? $"Cannot read turns '{value}'." : $"Cannot read turns '{value}': {error}."));
        part.HasError = true;
        return;
      }
      if (measure.Unit != LengthUnit.Model || unknownUnit != null)
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, line,
          $"Turns are a count; the unit on '{value}' is ignored."));
      part.Turns = measure.Value;
    }

    /// <summary>
    /// "Import: parts/shelf.3dm": the file a part places as a block. The value is text,
    /// never a number, with one pair of quotes around it dropped. Its ending says what kind
    /// of file it is. An ending that cannot be imported is an error on the line that wrote
    /// it, and the part that ends up with that file is skipped (see ValidateImport).
    /// </summary>
    static void ApplyImport(Part part, string value, int line, List<Diagnostic> diagnostics, Part baseline)
    {
      var path = ImportFiles.Clean(value);
      if (path.Length == 0)
      {
        // Empty quotes say what an empty value says: nothing is imported from here on.
        ResetProperty(part, "import", baseline);
        return;
      }

      part.ImportPath = path;
      part.ImportLine = line;
      if (!ImportFiles.KindOf(path).HasValue)
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, line,
          $"Import: \"{path}\" is not a file that can be imported. Use {ImportFiles.Endings}."));
    }

    /// <summary>
    /// An import's rotation: a plain number of degrees, fractions and arithmetic allowed. A
    /// unit on it is ignored with a warning, as on turns.
    /// </summary>
    static void ApplyRotation(Part part, string value, int line, List<Diagnostic> diagnostics)
    {
      if (!Units.TryParse(value, out var measure, out var unknownUnit, out var error))
      {
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, line,
          error == null ? $"Cannot read rotation '{value}'." : $"Cannot read rotation '{value}': {error}."));
        part.HasError = true;
        return;
      }
      if (measure.Unit != LengthUnit.Model || unknownUnit != null)
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, line,
          $"Rotation is a number of degrees; the unit on '{value}' is ignored."));
      part.Rotation = measure.Value;
    }

    /// <summary>
    /// True when an outline can enclose an area: it has an arc or a Bezier curve, or three
    /// points that are not the same pair (a last pair that repeats the first does not count).
    /// </summary>
    static bool EnclosesArea(List<OutlineSegment> outline)
    {
      if (outline.Count >= 2 && outline.Any(s => s.Kind != OutlineSegmentKind.Line))
        return true;
      var points = new List<string>();
      foreach (var segment in outline)
      {
        var key = string.Join(",", segment.Values.Select(v => v.ToString()));
        if (!points.Contains(key))
          points.Add(key);
      }
      return points.Count >= 3;
    }

    // ---- Single values ---------------------------------------------------------------

    static void ApplyShape(Part part, string value, int line, List<Diagnostic> diagnostics)
    {
      var text = value.Trim().ToLowerInvariant();
      var polygon = Regex.Match(text, @"^polygon\s*[:(]?\s*(\d+)\s*\)?$");
      if (polygon.Success)
      {
        part.Shape = PartShape.Polygon;
        part.PolygonSides = Math.Max(3, int.Parse(polygon.Groups[1].Value, CultureInfo.InvariantCulture));
        return;
      }

      switch (text)
      {
        case "rectangle":
        case "rect":
        case "box":
          part.Shape = PartShape.Rectangle;
          return;
        case "square":
          part.Shape = PartShape.Square;
          return;
        case "points":
        case "outline":
          part.Shape = PartShape.Points;
          return;
        case "helix":
        case "spiral":
        case "coil":
          part.Shape = PartShape.Helix;
          return;
        case "circle":
        case "round":
        case "cylinder":
          part.Shape = PartShape.Circle;
          return;
        case "ellipse":
        case "oval":
          part.Shape = PartShape.Ellipse;
          return;
        case "triangle":
          part.Shape = PartShape.Polygon; part.PolygonSides = 3; return;
        case "pentagon":
          part.Shape = PartShape.Polygon; part.PolygonSides = 5; return;
        case "hexagon":
        case "polygon":
          part.Shape = PartShape.Polygon; part.PolygonSides = 6; return;
        case "octagon":
          part.Shape = PartShape.Polygon; part.PolygonSides = 8; return;
        default:
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, line, $"Unknown shape '{value}'; using rectangle."));
          return;
      }
    }

    /// <summary>
    /// Reads a number, a number with a unit, or arithmetic. An unreadable value is an
    /// error and marks the part, so the runner skips it instead of building it wrong.
    /// </summary>
    static Measure? ParseMeasure(Part part, string value, string name, int line, List<Diagnostic> diagnostics)
    {
      if (value.Length == 0)
        return null;
      if (!Units.TryParse(value, out var measure, out var unknownUnit, out var error))
      {
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, line,
          error == null ? $"Cannot read {name} '{value}'." : $"Cannot read {name} '{value}': {error}."));
        part.HasError = true;
        return null;
      }
      if (unknownUnit != null)
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, line, $"Unknown unit '{unknownUnit}' on {name}; using model units."));
      return measure;
    }

    static void ApplyPosition(Part part, string value, int line, List<Diagnostic> diagnostics)
    {
      var inner = StripEnclosing(value);
      var parts = inner.Split(new[] { ',', ';' }, StringSplitOptions.RemoveEmptyEntries);
      if (parts.Length < 2)
        parts = inner.Split(new[] { ' ', '\t' }, StringSplitOptions.RemoveEmptyEntries);

      if (parts.Length < 2)
      {
        // Resolvable to a default, so this warns and the part is still built, the same
        // way an unreadable color or orientation does.
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, line,
          $"Position needs two values, got '{value}'; using 0, 0."));
        return;
      }

      var a = ParseMeasure(part, parts[0].Trim(), "position", line, diagnostics);
      var b = ParseMeasure(part, parts[1].Trim(), "position", line, diagnostics);
      if (!a.HasValue || !b.HasValue)
        return;

      part.Coordinates.Add(new CoordinateWrite(CoordinateSource.Position, CoordinateSlot.PlaneA, a.Value));
      part.Coordinates.Add(new CoordinateWrite(CoordinateSource.Position, CoordinateSlot.PlaneB, b.Value));

      if (parts.Length > 2)
      {
        var c = ParseMeasure(part, parts[2].Trim(), "offset", line, diagnostics);
        if (c.HasValue)
          part.Coordinates.Add(new CoordinateWrite(CoordinateSource.Position, CoordinateSlot.Depth, c.Value));
      }
    }

    /// <summary>"x-position: 3" and its y and z forms: one world coordinate, mapped once the orientation is known.</summary>
    static CoordinateWrite WorldWrite(char axis, Measure value)
    {
      switch (axis)
      {
        case 'x': return new CoordinateWrite(CoordinateSource.XPosition, CoordinateSlot.WorldX, value);
        case 'y': return new CoordinateWrite(CoordinateSource.YPosition, CoordinateSlot.WorldY, value);
        default: return new CoordinateWrite(CoordinateSource.ZPosition, CoordinateSlot.WorldZ, value);
      }
    }

    /// <summary>
    /// Turns the coordinate log into PositionA, PositionB and Offset. Each of the three takes
    /// the last line that wrote it, whether that line named it on the orientation plane or as
    /// a world coordinate, so the line nearest the part wins. Unwritten ones are 0.
    /// </summary>
    static void ResolveCoordinates(Part part)
    {
      var zero = new Measure(0, LengthUnit.Model);
      Measure a = zero, b = zero, offset = zero;
      foreach (var write in part.Coordinates)
      {
        var slot = write.Slot;
        var value = write.Value;
        if (slot == CoordinateSlot.WorldX || slot == CoordinateSlot.WorldY || slot == CoordinateSlot.WorldZ)
        {
          var axis = slot == CoordinateSlot.WorldX ? WorldAxis.X : slot == CoordinateSlot.WorldY ? WorldAxis.Y : WorldAxis.Z;
          slot = AxisMap.SlotFor(part.Orientation, axis, out var factor);
          if (factor < 0)
            value = new Measure(0 - value.Value, value.Unit);   // 0 - v keeps a zero from turning into -0
        }

        switch (slot)
        {
          case CoordinateSlot.PlaneA: a = value; break;
          case CoordinateSlot.PlaneB: b = value; break;
          default: offset = value; break;
        }
      }
      part.PositionA = a;
      part.PositionB = b;
      part.Offset = offset;
    }

    /// <summary>
    /// Removes brackets around a whole list ("[1, 2]", "(3, 4)"). Parentheses are only
    /// removed when they wrap the entire value, so "(1 + 1), 2" keeps its arithmetic.
    /// </summary>
    static string StripEnclosing(string value)
    {
      var text = (value ?? string.Empty).Trim().TrimStart('[').TrimEnd(']').Trim();
      if (text.Length >= 2 && text[0] == '(' && text[text.Length - 1] == ')')
      {
        int depth = 0;
        for (int i = 0; i < text.Length; i++)
        {
          if (text[i] == '(') depth++;
          else if (text[i] == ')') depth--;
          if (depth == 0 && i < text.Length - 1)
            return text;
        }
        return text.Substring(1, text.Length - 2).Trim();
      }
      return text;
    }

    static void ApplyActions(Part part, string value, int line, List<Diagnostic> diagnostics)
    {
      var words = StepWords.Split(value);

      // A line of words that exist only as steps (copy, paste, deselectAll, ...) leaves
      // the part as it is: steps are read from a header's own lines, and a container
      // never passes them down.
      if (words.Count > 0 && words.All(StepWords.IsStepOnly))
        return;

      part.Actions.Clear();
      foreach (var token in words)
      {
        switch (StepWords.Key(token))
        {
          case "extrude":
          case "solid":
            part.Actions.Add(PartAction.Extrude);
            break;
          case "subtract":
          case "cut":
          case "difference":
            part.Actions.Add(PartAction.Subtract);
            break;
          case "union":
          case "add":
          case "join":
            part.Actions.Add(PartAction.Union);
            break;
          case "curve":
          case "profile":
          case "outline":
            part.Actions.Add(PartAction.Curve);
            break;
          case "pipe":
          case "tube":
            part.Actions.Add(PartAction.Pipe);
            break;
          case "select":
            part.Actions.Add(PartAction.Select);
            break;
          case "revolve":
            part.Actions.Add(PartAction.Revolve);
            break;
          case "inlay":
            part.Actions.Add(PartAction.Inlay);
            break;
          case "surface":
            diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, line,
              "Action 'surface' is planned; the profile curve is created instead."));
            part.Actions.Add(PartAction.Curve);
            break;
          default:
            // A step word is read by ReadSteps and adds nothing to the part's actions.
            if (StepWords.IsStepOnly(token))
              break;
            var closest = StepWords.Closest(token);
            diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, line,
              closest == null
                ? $"Unknown action '{token}' ignored."
                : $"Unknown action '{token}' ignored. Did you mean '{closest}'?"));
            break;
        }
      }
      if (part.Actions.Count == 0)
        part.Actions.Add(PartAction.Extrude);

      // The value is a sequence of at most two words: how the geometry is made, then what
      // the solid does. Anything beyond that resolves to the first word of each kind.
      var generators = part.Actions.Where(IsGeneratorAction).Distinct().ToList();
      if (generators.Count > 1)
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, line,
          $"Actions '{value}' name more than one way to build the part; using '{ActionWord(generators[0])}'."));

      var roles = part.Actions.Where(a => !IsGeneratorAction(a)).Distinct().ToList();
      if (roles.Count > 1)
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, line,
          $"Actions '{value}' name more than one role for the solid; using '{ActionWord(roles[0])}'."));

      if (part.Generator == PartGenerator.Curve && roles.Count > 0)
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, line,
          $"A curve cannot {ActionWord(roles[0])}; the curve is kept as it is."));
    }

    static bool IsGeneratorAction(PartAction action)
      => action == PartAction.Extrude || action == PartAction.Curve || action == PartAction.Pipe
      || action == PartAction.Select || action == PartAction.Revolve;

    static string ActionWord(PartAction action) => action.ToString().ToLowerInvariant();

    public static bool TryParseOrientation(string value, out Orientation orientation)
    {
      orientation = Orientation.Top;
      switch ((value ?? string.Empty).Trim().ToLowerInvariant())
      {
        case "top": orientation = Orientation.Top; return true;
        case "bottom": orientation = Orientation.Bottom; return true;
        case "front": orientation = Orientation.Front; return true;
        case "back": orientation = Orientation.Back; return true;
        case "right": orientation = Orientation.Right; return true;
        case "left":
        case "side": orientation = Orientation.Left; return true;
        default: return false;
      }
    }

    // ---- Steps -------------------------------------------------------------------------

    /// <summary>Normalized keys ApplyProperty knows whose nested lines it applies as properties.</summary>
    static readonly HashSet<string> SingleValueKeys = new HashSet<string>(StringComparer.Ordinal)
    {
      "layercolor", "color", "colour", "orientation", "shape", "sides", "height", "width",
      "depth", "thickness", "distance", "length", "offset", "elevation", "position", "pos",
      "center", "centre", "xposition", "xpos", "yposition", "ypos", "zposition", "zpos",
      "actions", "action", "curve", "rail", "select", "deselect", "value", "cornerradius", "cornerradii",
      "turns", "pitch", "import", "rotation", "thread", "threadclearance", "layermaterial", "setmaterial",
    };

    /// <summary>Keys that give a part a shape, a size or a position, which steps do not use.</summary>
    static readonly HashSet<string> ShapeKeys = new HashSet<string>(StringComparer.Ordinal)
    {
      "shape", "sides", "height", "width", "radius", "r", "offset", "elevation", "position", "pos",
      "center", "centre", "xposition", "xpos", "yposition", "ypos", "zposition", "zpos",
      "points", "cornerradius", "cornerradii", "turns", "pitch", "positions", "rotation",
      "thread", "threadclearance",
    };

    /// <summary>
    /// Keys that give a part a shape, a size or an edge treatment, which an import does not
    /// use: the file is placed as it is. Its layer, orientation, position and rotation are
    /// read, so they are not here.
    /// </summary>
    static readonly HashSet<string> ImportUnusedKeys = new HashSet<string>(StringComparer.Ordinal)
    {
      "shape", "sides", "height", "width", "radius", "r", "depth", "thickness", "distance", "length",
      "points", "cornerradius", "cornerradii", "turns", "pitch", "curve", "rail",
      "filletedge", "filletedges", "fillet", "fillets", "chamferedge", "chamferedges", "chamfer", "chamfers",
      "thread", "threadclearance",
    };

    /// <summary>Action words that say how a part's geometry is made, which an import does not use.</summary>
    static readonly HashSet<string> ImportUnusedWords = new HashSet<string>(StringComparer.Ordinal)
    {
      "extrude", "solid", "curve", "profile", "outline", "pipe", "tube", "revolve", "surface",
    };

    /// <summary>
    /// The property lines ApplyProperty visits, in the order it visits them: each line,
    /// then the nested lines it applies as properties. Nested lines a property reads for
    /// itself (fillet selections, radius stations, layer segments, unknown keys) are left out.
    /// </summary>
    static IEnumerable<Node> VisitedLines(IEnumerable<Node> nodes)
    {
      foreach (var node in nodes)
      {
        if (!IsPropertyKey(node.Key))
          continue;
        yield return node;
        foreach (var child in VisitedChildren(node))
          yield return child;
      }
    }

    static IEnumerable<Node> VisitedChildren(Node node)
    {
      var key = NormalizeKey(node.Key);
      switch (key)
      {
        case "layername":
        case "layer":
        {
          // At every level of a nested layer path, the lines with a key are properties.
          var level = node;
          while (level != null)
          {
            Node next = null;
            foreach (var child in level.Children)
            {
              if (child.Key != null)
              {
                foreach (var visited in VisitedLines(new[] { child }))
                  yield return visited;
              }
              else if (next == null)
                next = child;
            }
            level = next;
          }
          yield break;
        }

        case "radius":
        case "r":
          if (node.Value.Length > 0)
            foreach (var visited in VisitedLines(node.Children))
              yield return visited;
          yield break;

        default:
          if (SingleValueKeys.Contains(key))
            foreach (var visited in VisitedLines(node.Children))
              yield return visited;
          yield break;
      }
    }

    /// <summary>A step as the scan meets it, before its value is known.</summary>
    sealed class PendingStep
    {
      public PendingStep(StepKind kind, int line, string word, string layerAbove)
      {
        Kind = kind;
        Line = line;
        Word = word;
        LayerAbove = layerAbove;
      }

      public StepKind Kind { get; }
      public int Line { get; }
      public string Word { get; }
      /// <summary>The nearest LayerName above the step under the same header.</summary>
      public string LayerAbove { get; }
      public string Value { get; set; }
    }

    /// <summary>What a header's own lines say about steps.</summary>
    sealed class StepScan
    {
      public List<PendingStep> Steps { get; } = new List<PendingStep>();
      /// <summary>Words that build a part, met among the action words, with their lines.</summary>
      public List<KeyValuePair<int, string>> PartWords { get; } = new List<KeyValuePair<int, string>>();
      public List<Diagnostic> Warnings { get; } = new List<Diagnostic>();
      /// <summary>actions lines that have a value.</summary>
      public int ActionLines { get; set; }
      /// <summary>True when the only actions line is exactly "select".</summary>
      public bool OnlySelectAction { get; set; }
      public bool StepOnlyWord { get; set; }
      public int SelectLines { get; set; }
      public int DeselectLines { get; set; }
      public int ValueLines { get; set; }
      /// <summary>set-material lines that have a value, whether or not the scan reads them as steps.</summary>
      public int MaterialLines { get; set; }
      /// <summary>A value line under a step other than select.</summary>
      public bool ValueUnderOtherStep { get; set; }
      /// <summary>The first actions line with a word that could not be read; 0 for none.</summary>
      public int UnreadableLine { get; set; }
      public bool ShapeOrPosition { get; set; }
      /// <summary>The first select, deselect or value line, or step-only word; 0 for none.</summary>
      public int FirstStepLine { get; set; }

      public bool HasStepLines => FirstStepLine > 0;

      public void NoteStepLine(int line)
      {
        if (FirstStepLine == 0)
          FirstStepLine = line;
      }
    }

    /// <summary>
    /// Walks a header's own lines in the order ApplyProperty visits them and collects the
    /// steps, what decides how the header is read, and the warnings its value lines give.
    /// A "set-material" line is a step only when materialSteps says so (see ScanHeader);
    /// otherwise it is passed over, as the property of a part it is.
    /// </summary>
    static StepScan ScanSteps(IEnumerable<Node> ownLines, string inheritedLayer, bool materialSteps = false)
    {
      var scan = new StepScan();
      var muted = new List<Diagnostic>();
      string layer = inheritedLayer;
      PendingStep last = null;
      string lastPartWord = null;
      bool lastUnreadable = false;

      foreach (var node in VisitedLines(ownLines))
      {
        var key = NormalizeKey(node.Key);
        int line = node.Line;

        if (ShapeKeys.Contains(key) && (node.Value.Length > 0 || node.Children.Count > 0))
          scan.ShapeOrPosition = true;

        switch (key)
        {
          case "layername":
          case "layer":
            layer = ReadLayerPath(new Part("scan", line), node, muted, null) ?? inheritedLayer;
            break;

          case "actions":
          case "action":
          {
            if (node.Value.Length == 0)
              break;
            scan.ActionLines++;
            var words = StepWords.Split(node.Value);
            scan.OnlySelectAction = scan.ActionLines == 1 && words.Count == 1
              && StepWords.TryGetKind(words[0], out var only) && only == StepKind.Select;
            foreach (var word in words)
            {
              if (StepWords.TryGetKind(word, out var kind))
              {
                last = new PendingStep(kind, line, word, layer);
                scan.Steps.Add(last);
                lastPartWord = null;
                lastUnreadable = false;
                if (StepWords.IsStepOnly(kind))
                {
                  scan.StepOnlyWord = true;
                  scan.NoteStepLine(line);
                }
              }
              else if (StepWords.BuildsAPart(word))
              {
                scan.PartWords.Add(new KeyValuePair<int, string>(line, word));
                last = null;
                lastPartWord = word;
                lastUnreadable = false;
              }
              else
              {
                if (scan.UnreadableLine == 0)
                  scan.UnreadableLine = line;
                last = null;
                lastPartWord = null;
                lastUnreadable = true;
              }
            }
            break;
          }

          case "select":
          case "deselect":
          {
            bool select = key == "select";
            if (select) scan.SelectLines++; else scan.DeselectLines++;
            scan.NoteStepLine(line);
            last = new PendingStep(select ? StepKind.Select : StepKind.Deselect, line, node.Key.Trim(), layer);
            if (node.Value.Length > 0)
              last.Value = node.Value;
            scan.Steps.Add(last);
            lastPartWord = null;
            lastUnreadable = false;
            break;
          }

          case "setmaterial":
            // An empty value clears the property and is never a step.
            if (node.Value.Length == 0)
              break;
            scan.MaterialLines++;
            if (!materialSteps)
              break;
            last = new PendingStep(StepKind.SetMaterial, line, node.Key.Trim(), layer) { Value = node.Value };
            scan.Steps.Add(last);
            lastPartWord = null;
            lastUnreadable = false;
            break;

          case "value":
            scan.ValueLines++;
            scan.NoteStepLine(line);
            AttachValue(scan, node, last, lastPartWord, lastUnreadable);
            break;
        }
      }
      return scan;
    }

    /// <summary>
    /// Scans a header's own lines and says what they make it (see ReadSteps). A
    /// "set-material" line has no say in that: on a part it is a property. When the other
    /// lines make the header a sequence or a select part, the line is a step of its own,
    /// which makes the header a sequence, and the lines are scanned again with it.
    /// </summary>
    static StepScan ScanHeader(IEnumerable<Node> ownLines, string inheritedLayer, out bool sequence, out bool selectPart)
    {
      var scan = ScanSteps(ownLines, inheritedLayer);
      sequence = scan.ActionLines >= 2
        || scan.StepOnlyWord
        || scan.DeselectLines > 0
        || (scan.SelectLines > 0 && scan.ActionLines > 0)
        || scan.SelectLines > 1
        || scan.ValueUnderOtherStep;
      selectPart = !sequence && ((scan.SelectLines == 1 && scan.ActionLines == 0)
        || (scan.SelectLines == 0 && scan.ActionLines == 1 && scan.OnlySelectAction));

      if (scan.MaterialLines > 0 && (sequence || selectPart))
      {
        scan = ScanSteps(ownLines, inheritedLayer, true);
        sequence = true;
        selectPart = false;
      }
      return scan;
    }

    /// <summary>Gives a value line to the nearest step above it, or says why it is ignored.</summary>
    static void AttachValue(StepScan scan, Node node, PendingStep last, string lastPartWord, bool lastUnreadable)
    {
      if (node.Value.Length == 0)
        return;
      string written = $"'value: {node.Value}'";
      int line = node.Line;

      if (last == null)
      {
        string reason = lastPartWord != null ? $"'{lastPartWord}' takes no value; {written} is ignored."
          : lastUnreadable ? $"The action above {written} could not be read; the value is ignored."
          : $"A value line needs an action above it; {written} is ignored.";
        scan.Warnings.Add(new Diagnostic(DiagnosticLevel.Warning, line, reason));
        return;
      }

      if (last.Kind != StepKind.Select)
        scan.ValueUnderOtherStep = true;

      if (!TakesValue(last.Kind))
      {
        scan.Warnings.Add(new Diagnostic(DiagnosticLevel.Warning, line,
          $"'{StepWords.Spelling(last.Kind)}' takes no value; {written} is ignored."));
        return;
      }
      if (last.Value != null)
      {
        scan.Warnings.Add(new Diagnostic(DiagnosticLevel.Warning, line,
          $"'{StepWords.Spelling(last.Kind)}' already has a value; {written} is ignored."));
        return;
      }

      last.Value = node.Value;
      if (last.Kind == StepKind.Offset || last.Kind == StepKind.Extrude)
      {
        if (Units.TryParse(node.Value, out _, out var unknownUnit, out _) && unknownUnit != null)
          scan.Warnings.Add(new Diagnostic(DiagnosticLevel.Warning, line,
            $"Unknown unit '{unknownUnit}' on the distance for '{StepWords.Spelling(last.Kind)}'; using model units."));
      }
    }

    static bool TakesValue(StepKind kind)
    {
      switch (kind)
      {
        case StepKind.DeselectAll:
        case StepKind.Copy:
        case StepKind.Paste:
        case StepKind.Delete:
          return false;
        default:
          return true;
      }
    }

    /// <summary>
    /// Decides what a header with no deeper header under it is, from its own lines:
    ///
    ///   a sequence    when its lines hold two actions lines with a value, a word that
    ///                 exists only as a step, a deselect line, a select line beside an
    ///                 actions line or a second select line, or a value under a step other
    ///                 than select;
    ///   a select part when it has one select line, or its one actions line is select;
    ///   a part        otherwise, exactly as before.
    ///
    /// A "set-material" line is left out of that. Under a header the other lines make a
    /// sequence or a select part it is one more step, so "select" and "set-material" are
    /// two steps; anywhere else it is the part's material (see ScanHeader).
    ///
    /// A sequence gets its steps and loses its actions, and the material a header above
    /// gave it. A select part gets its target: what it names, its own name when it names
    /// nothing and has no LayerName, or null to read its LayerName.
    ///
    /// Returns true when the header's own lines make it a sequence or a select part.
    /// </summary>
    static bool ReadSteps(Part part, List<Node> ownLines, string inheritedLayer)
    {
      var scan = ScanHeader(ownLines, inheritedLayer, out bool sequence, out bool selectPart);

      if (sequence)
      {
        part.IsSequence = true;
        part.Actions.Clear();
        part.SelectTarget = null;
        part.Material = null;
        part.MaterialLine = 0;
        part.StepsIgnoreShape = scan.ShapeOrPosition;
        part.UnreadableActionLine = scan.UnreadableLine;
        part.Steps.Clear();
        foreach (var pending in scan.Steps)
          part.Steps.Add(FinishStep(part, pending));
        part.StepPartWords.Clear();
        part.StepPartWords.AddRange(scan.PartWords);
        return true;
      }

      if (selectPart)
      {
        var pending = scan.Steps.First(s => s.Kind == StepKind.Select);
        if (scan.SelectLines == 1)
        {
          part.Actions.Clear();
          part.Actions.Add(PartAction.Select);
        }
        if (pending.Value != null)
          part.SelectTarget = StepTarget.Parse(pending.Value);
      }

      if (part.Generator == PartGenerator.Select && part.SelectTarget == null && string.IsNullOrWhiteSpace(part.LayerName))
        part.SelectTarget = StepTarget.FromOwnName(part.Name);
      return selectPart;
    }

    /// <summary>
    /// Decides whether a part that ended up with an Import line is an import, once its
    /// steps are read:
    ///
    ///   a select part whose own lines hold the Import and a select that names no target
    ///   ("actions: select") imports the file as solids: they are what it selects;
    ///
    ///   any other sequence or select part, by its own lines, never imports. Steps take
    ///   nothing from above, so an Import from a header above is passed over. An Import
    ///   among the header's own lines is noted, and is an error when the part is checked:
    ///   a header cannot import a file and run steps;
    ///
    ///   any other part is an import. It builds no shape, so what its own lines say about
    ///   a shape, a size, an edge block or a way to build a part is collected for one info
    ///   line. The same from a header above is passed over without a word.
    /// </summary>
    static void ReadImport(Part part, List<Node> ownLines, bool ownSteps)
    {
      if (part.ImportPath == null)
        return;

      if (ownSteps)
      {
        var own = VisitedLines(ownLines).LastOrDefault(n => NormalizeKey(n.Key) == "import" && n.Value.Length > 0);
        bool namesTarget = VisitedLines(ownLines).Any(n =>
          (NormalizeKey(n.Key) == "select" || NormalizeKey(n.Key) == "value") && n.Value.Length > 0);
        if (own != null && !part.IsSequence && part.Generator == PartGenerator.Select && !namesTarget)
        {
          part.ImportsSolids = true;
          part.SelectTarget = null;
          CollectImportUnused(part, ownLines);
          return;
        }
        if (own != null)
          part.ImportConflictLine = own.Line;
        part.ImportPath = null;
        part.ImportLine = 0;
        return;
      }

      // An action word from above that selects does not make an import a select part.
      part.SelectTarget = null;
      CollectImportUnused(part, ownLines);
    }

    /// <summary>What an import's own lines say about a shape, a size, an edge block or a way to build a part, for one info line.</summary>
    static void CollectImportUnused(Part part, List<Node> ownLines)
    {
      part.ImportUnused.Clear();
      var seen = new HashSet<string>(StringComparer.Ordinal);
      foreach (var node in VisitedLines(ownLines))
      {
        var key = NormalizeKey(node.Key);
        if (node.Value.Length == 0 && node.Children.Count == 0)
          continue;

        if (ImportUnusedKeys.Contains(key))
        {
          if (seen.Add(key))
            part.ImportUnused.Add(node.Key.Trim());
        }
        else if (key == "actions" || key == "action")
        {
          foreach (var word in StepWords.Split(node.Value))
            if (ImportUnusedWords.Contains(StepWords.Key(word)) && seen.Add("word:" + StepWords.Key(word)))
              part.ImportUnused.Add(word);
        }
      }
    }

    /// <summary>Gives a step its target, distance or layer, or the reason it cannot run.</summary>
    static Step FinishStep(Part part, PendingStep pending)
    {
      var step = new Step(pending.Kind, pending.Line, pending.Word);
      var spelling = StepWords.Spelling(pending.Kind);
      var value = pending.Value;

      switch (pending.Kind)
      {
        case StepKind.Select:
        case StepKind.Deselect:
          if (value != null)
          {
            step.Target = StepTarget.Parse(value);
            step.Problem = step.Target.Problem;
          }
          else if (!string.IsNullOrWhiteSpace(pending.LayerAbove))
            step.Target = StepTarget.FromLayer(pending.LayerAbove);
          else if (pending.Kind == StepKind.Select)
            step.Target = StepTarget.FromOwnName(part.Name);
          else
            step.Problem = $"'{spelling}' needs a value, the objects to deselect.";
          break;

        case StepKind.BooleanDifference:
          if (value != null)
          {
            step.Target = StepTarget.Parse(value);
            step.Problem = step.Target.Problem;
          }
          else
            step.Problem = $"'{spelling}' needs a value, the solids to cut with.";
          break;

        case StepKind.ChangeLayer:
          step.LayerPath = value == null ? null : LayerPathOf(value);
          if (step.LayerPath == null)
            step.Problem = $"'{spelling}' needs a value, the layer to move to.";
          break;

        case StepKind.SetMaterial:
          step.Material = value == null ? null : ImportFiles.Clean(value);
          if (string.IsNullOrEmpty(step.Material))
          {
            step.Material = null;
            step.Problem = $"'{spelling}' needs a value, the material to set.";
          }
          break;

        case StepKind.Offset:
          if (value == null)
            step.Problem = $"'{spelling}' needs a value, the distance to offset by.";
          else
            ReadDistance(step, value, spelling);
          break;

        case StepKind.Extrude:
          if (part.DepthThrough)
            step.Problem = $"'{spelling}' cannot use depth 'through'; give it a distance.";
          else if (value != null)
            ReadDistance(step, value, spelling);
          else if (part.Depth.HasValue)
          {
            step.Distance = part.Depth;
            if (part.Depth.Value.Value == 0)
              step.Problem = $"'{spelling}' needs a distance other than zero.";
          }
          else
            step.Problem = $"'{spelling}' needs a value or a depth, the distance to extrude.";
          break;
      }
      return step;
    }

    static void ReadDistance(Step step, string value, string spelling)
    {
      if (!Units.TryParse(value, out var measure, out _, out var error))
      {
        step.Problem = error == null
          ? $"cannot read the distance '{value}' for '{spelling}'."
          : $"cannot read the distance '{value}' for '{spelling}': {error}.";
        return;
      }
      step.Distance = measure;
      if (measure.Value == 0)
        step.Problem = $"'{spelling}' needs a distance other than zero.";
    }

    /// <summary>
    /// Warns once when a container, the element defaults or a group reference holds
    /// select, deselect or value lines or a word that exists only as a step.
    /// </summary>
    static void WarnAboutStepsNotRun(IEnumerable<Node> lines, string message, List<Diagnostic> diagnostics)
    {
      var scan = ScanSteps(lines, null);
      if (scan.HasStepLines)
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, scan.FirstStepLine, message));
    }

    const string StepsOnContainer = "Steps written on a container are not passed down; write them under the header that runs them.";
    const string StepsOnGroupReference = "Steps cannot be written under a group reference; they are ignored.";

    // ---- Document checks -------------------------------------------------------------

    static void Validate(ListDocument doc)
    {
      foreach (var element in doc.Elements)
      {
        if (element.Parts.Count == 0)
          doc.Diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, element.Line, $"Element '{element.Type}' has no parts."));

        if (element.Family == ElementFamily.Unknown)
          doc.Diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, element.Line,
            $"Unknown element type '{element.Type}'; parts are built as solids."));

        foreach (var part in element.Parts)
          ValidatePart(part, element.Family, doc.Settings.Units, doc.Diagnostics);
      }
      ValidateMaterials(doc);
    }

    /// <summary>
    /// What the list says about materials, once every part is read. A LayerMaterial with no
    /// LayerName warns and is dropped: the current layer is never given a material. A
    /// material with a file and values keeps the file. A material that is set and not
    /// declared is an info line, because the model may hold it already, and so is one that
    /// is declared and never set.
    /// </summary>
    static void ValidateMaterials(ListDocument doc)
    {
      // One line on a container reaches every part under it; each line is told once.
      var told = new HashSet<string>(StringComparer.Ordinal);
      foreach (var part in doc.AllParts)
      {
        if (part.LayerMaterial == null || !string.IsNullOrWhiteSpace(part.LayerName))
          continue;
        if (told.Add("layer|" + part.LayerMaterialLine))
          doc.Diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, part.LayerMaterialLine,
            $"LayerMaterial '{part.LayerMaterial}' has no LayerName to say which layer; it is not used."));
        part.LayerMaterial = null;
        part.LayerMaterialLine = 0;
      }

      foreach (var material in doc.Settings.Materials)
      {
        if (material.File == null || !material.HasValues)
          continue;
        doc.Diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, material.FileLine,
          $"Material '{material.Name}' is loaded from \"{material.File}\"; the values written for it are ignored."));
        material.Colors.Clear();
        material.Numbers.Clear();
      }

      var uses = MaterialCheck.Uses(doc);
      foreach (var use in uses)
        if (!use.Declared && told.Add("use|" + use.Line + "|" + use.Name.ToLowerInvariant()))
          doc.Diagnostics.Add(new Diagnostic(DiagnosticLevel.Info, use.Line,
            $"Material '{use.Name}' is not declared under 'materials' in the '# Document' block; it must be in the model when the list runs."));

      foreach (var material in doc.Settings.Materials)
        if (!uses.Any(use => DocumentMaterial.SameName(use.Name, material.Name)))
          doc.Diagnostics.Add(new Diagnostic(DiagnosticLevel.Info, material.Line,
            $"Material '{material.Name}' is declared and never set. The run makes it, and a saved model does not keep a material that nothing uses."));
    }

    static void ValidatePart(Part part, ElementFamily family, LengthUnit documentUnits, List<Diagnostic> diagnostics)
    {
      if (part.ImportConflictLine > 0)
      {
        part.HasError = true;
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, part.ImportConflictLine,
          $"Part '{part.DisplayName}' cannot import a file and run steps. Give the steps a header of their own."));
      }

      if (part.IsSequence)
      {
        ValidateSequence(part, diagnostics);
        return;
      }

      if (part.IsImport && part.ImportsSolids)
      {
        ValidateImportedSolids(part, family, diagnostics);
        return;
      }

      if (part.IsImport)
      {
        ValidateImport(part, diagnostics);
        return;
      }

      if (part.Rotation.HasValue)
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Info, part.Line,
          $"Part '{part.DisplayName}': rotation is used on an import only."));

      if (part.Actions.Count == 0)
        part.Actions.Add(PartAction.Extrude);

      var generator = part.Generator;
      var missing = new List<string>();
      bool nonPositive = false;

      if (part.Thread != null || part.ThreadClearance.HasValue)
        ValidateThread(part, generator, documentUnits, diagnostics);

      // A helix has no area, so only a curve part can be one; a select part reads no shape.
      if (part.Shape == PartShape.Helix && generator != PartGenerator.Curve && generator != PartGenerator.Select)
      {
        part.HasError = true;
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, part.Line,
          $"Part '{part.DisplayName}': a helix is a curve; write 'actions: curve' and build a pipe along it with 'curve: {part.Name}'."));
        return;
      }

      if (generator == PartGenerator.Select)
      {
        ValidateSelect(part, family, diagnostics);
      }
      else if (generator == PartGenerator.Revolve)
      {
        ValidateRevolve(part, diagnostics);
      }
      else if (generator == PartGenerator.Pipe)
      {
        // A pipe is its curve and its radius; dimensions and position do not apply.
        if (string.IsNullOrWhiteSpace(part.CurveName)) missing.Add("curve");
        if (part.RadiusStations.Count == 0) missing.Add("radius");
        nonPositive = part.RadiusStations.Any(s => s.Radius.Value <= 0);
      }
      else
      {
        if (part.RadiusStations.Any(s => s.Parameter.HasValue))
        {
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, part.Line,
            $"Part '{part.DisplayName}': radius stations only apply to pipes; the first radius is used."));
          if (!part.Width.HasValue && !part.Height.HasValue)
          {
            part.Width = part.RadiusStations[0].Radius;
            part.Height = part.RadiusStations[0].Radius;
            if (!part.ShapeSet)
              part.Shape = PartShape.Circle;
          }
        }

        if (part.Shape == PartShape.Helix)
        {
          ValidateHelix(part, missing, diagnostics);
        }
        else if (part.Shape == PartShape.Points)
        {
          // An outline is its points; width, height and radius are not used.
          if (part.Outline == null || part.Outline.Count == 0)
            missing.Add("points");
          else if (!part.HasError && !EnclosesArea(part.Outline))
          {
            part.HasError = true;
            diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, part.Line,
              $"Part '{part.DisplayName}': an outline needs three points, or an arc or a Bezier curve, to enclose an area."));
          }
        }
        else if (part.Shape == PartShape.Square)
        {
          // A square has one side, so whichever of width and height is written is both.
          // When both are written and differ, the runner warns and uses the width.
          if (!part.Width.HasValue && part.Height.HasValue)
            part.Width = part.Height;
          if (!part.Height.HasValue && part.Width.HasValue)
            part.Height = part.Width;
          if (!part.Width.HasValue)
            missing.Add("width");
        }
        else
        {
          if (!part.Height.HasValue) missing.Add("height");
          if (!part.Width.HasValue) missing.Add("width");
        }
        // Only an extruded part needs a depth. Testing "has a curve action" here instead
        // let "extrude, curve" through validation and the runner then dropped the part.
        if (!part.Depth.HasValue && !part.DepthThrough && generator == PartGenerator.Extrude && part.Shape != PartShape.Helix)
          missing.Add("depth");

        // A negative depth extrudes the other way; only a zero depth has no extent at all.
        bool outline = part.Shape == PartShape.Points;
        bool helix = part.Shape == PartShape.Helix;
        nonPositive = !outline && part.Height.HasValue && part.Height.Value.Value <= 0 ||
                      !outline && part.Width.HasValue && part.Width.Value.Value <= 0 ||
                      !helix && part.Depth.HasValue && part.Depth.Value.Value == 0;

        if (!helix && (part.Turns.HasValue || part.Pitch.HasValue))
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Info, part.Line,
            $"Part '{part.DisplayName}': turns and pitch are only read by a helix."));

        if (part.CornerRadii.Count > 0 && part.Shape != PartShape.Rectangle && part.Shape != PartShape.Square)
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, part.Line,
            $"Part '{part.DisplayName}': cornerRadius applies to rectangles and squares only; it is ignored."));
      }

      if (missing.Count > 0)
      {
        part.HasError = true;
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, part.Line,
          $"Part '{part.DisplayName}' is missing: {string.Join(", ", missing)}."));
      }

      if (nonPositive)
      {
        part.HasError = true;
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, part.Line,
          $"Part '{part.DisplayName}' has a zero or negative dimension."));
      }

      if (part.DepthThrough && generator == PartGenerator.Extrude)
      {
        // "through" is measured from the solids a cutter cuts, so a part that is not a
        // cutter has no depth at all.
        if (part.Role == PartRole.Inlay)
        {
          // An inlay stays in the model as it is written, so it needs a depth of its own.
          part.HasError = true;
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, part.Line,
            $"Part '{part.DisplayName}': an inlay cannot be depth 'through', because it stays as it is written; give it a depth."));
        }
        else if (part.Role != PartRole.Subtract)
        {
          part.HasError = true;
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, part.Line,
            $"Part '{part.DisplayName}': depth 'through' only applies to subtract parts."));
        }
        else if (part.EdgeBlocks.Count > 0)
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, part.Line,
            $"Part '{part.DisplayName}': {EdgeKeys(part)} {(EdgeKinds(part) > 1 ? "do nothing on a through cutter; they are" : "does nothing on a through cutter; it is")} ignored."));
      }

      // Edge blocks round or bevel an extruded solid as it is made, or the solids a select part reads.
      if (part.EdgeBlocks.Count > 0 && generator != PartGenerator.Extrude && generator != PartGenerator.Select)
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, part.Line,
          $"Part '{part.DisplayName}': {EdgeKeys(part)} {(EdgeKinds(part) > 1 ? "apply to extruded parts only; they are" : "applies to extruded parts only; it is")} ignored."));

      if (part.CurveName != null && generator != PartGenerator.Pipe)
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Info, part.Line,
          $"Part '{part.DisplayName}': 'curve' is only read by pipe parts."));

      if (part.Positions.Count > 0 && generator == PartGenerator.Select)
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, part.Line,
          $"Part '{part.DisplayName}': positions are ignored on a select part, which reads solids already in the model."));
      else if (part.Positions.Count > 0 && generator == PartGenerator.Pipe)
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, part.Line,
          $"Part '{part.DisplayName}': positions are ignored on a pipe, which follows its curve."));
    }

    /// <summary>
    /// An import places a file as it is, so no size is checked and it is kept whatever its
    /// element does. A role, its own or from a header above, warns and is dropped. What its
    /// own lines say about a shape or a size gives one info line. A file whose ending
    /// cannot be imported was reported on the line that named it; here the part is marked,
    /// so the runner skips it.
    /// </summary>
    static void ValidateImport(Part part, List<Diagnostic> diagnostics)
    {
      if (!ImportFiles.KindOf(part.ImportPath).HasValue)
        part.HasError = true;

      foreach (var action in part.Actions)
      {
        if (action != PartAction.Subtract && action != PartAction.Union && action != PartAction.Inlay)
          continue;
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, part.Line,
          $"Part '{part.DisplayName}' imports a file. An import cannot cut or merge, so {ActionWord(action)} is ignored and the file is placed as it is."));
        break;
      }
      part.Actions.Clear();

      if (part.ImportUnused.Count > 0)
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Info, part.Line,
          $"Part '{part.DisplayName}' imports a file, so {JoinWords(part.ImportUnused)} {(part.ImportUnused.Count > 1 ? "are" : "is")} not used."));
    }

    /// <summary>
    /// A thread is built on an extruded circle part, along its depth axis. It makes the part
    /// a circle, and gives it the thread's major radius when no radius is written; a written
    /// radius that differs from the size warns, because the thread is built from its size.
    /// </summary>
    static void ValidateThread(Part part, PartGenerator generator, LengthUnit documentUnits, List<Diagnostic> diagnostics)
    {
      var spec = part.Thread;
      if (spec == null)
      {
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Info, part.Line,
          $"Part '{part.DisplayName}': 'thread clearance' is only read with a thread."));
        return;
      }
      if (generator != PartGenerator.Extrude)
      {
        part.HasError = true;
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, part.Line,
          $"Part '{part.DisplayName}': a thread is built on an extruded circle; it does not go with 'actions: {generator.ToString().ToLowerInvariant()}'."));
        return;
      }
      if (part.ShapeSet && part.Shape != PartShape.Circle)
      {
        part.HasError = true;
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, part.Line,
          $"Part '{part.DisplayName}': a thread is round; write 'shape: circle' or leave the shape out."));
        return;
      }
      part.Shape = PartShape.Circle;
      if (part.Role == PartRole.Inlay)
      {
        part.HasError = true;
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, part.Line,
          $"Part '{part.DisplayName}': a thread is a kept or union part (a threaded shank) or a subtract part (the cutter of a threaded hole), not an inlay."));
        return;
      }

      var majorRadius = new Measure(spec.Major.Value / 2, spec.Major.Unit);
      if (!part.Width.HasValue && !part.Height.HasValue)
      {
        part.Width = majorRadius;
        part.Height = majorRadius;
      }
      else if (part.Width.HasValue)
      {
        double written = Meters(part.Width.Value, documentUnits);
        double size = Meters(majorRadius, documentUnits);
        if (!double.IsNaN(written) && !double.IsNaN(size) && Math.Abs(written - size) > 0.01 * size)
          diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, part.Line,
            $"Part '{part.DisplayName}': radius {part.Width.Value} differs from the major radius of {spec.Written}, {majorRadius}; the thread is built from its size."));
      }

      if (part.EdgeBlocks.Count > 0)
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, part.Line,
          $"Part '{part.DisplayName}': {EdgeKeys(part)} {(EdgeKinds(part) > 1 ? "do nothing on a thread; they are" : "does nothing on a thread; it is")} ignored."));
    }

    /// <summary>A length in meters; a number without a unit takes the document's, and NaN when that is not known.</summary>
    static double Meters(Measure measure, LengthUnit documentUnits)
      => measure.Value * Units.MetersPerUnit(measure.Unit == LengthUnit.Model ? documentUnits : measure.Unit);

    /// <summary>
    /// An import read as solids takes a Rhino model, whose closed solids become kept solids
    /// of the element. It builds no shape, so what its own lines say about one gives an
    /// info line, as for any import. Its solids are kept, as a select part's are, so a
    /// role word is an error. Positions warn and are ignored, as on a select part. It
    /// cannot be in an element that only unions or makes surfaces, as a select part cannot.
    /// </summary>
    static void ValidateImportedSolids(Part part, ElementFamily family, List<Diagnostic> diagnostics)
    {
      var kind = ImportFiles.KindOf(part.ImportPath);
      if (!kind.HasValue)
      {
        part.HasError = true;
        return;
      }
      if (kind.Value != ImportKind.Model)
      {
        part.HasError = true;
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, part.ImportLine,
          $"Part '{part.DisplayName}': an Import read as solids, with 'actions: select', takes a Rhino model (.3dm); \"{ImportFiles.FileName(part.ImportPath)}\" is not one."));
        return;
      }

      if (part.Role != PartRole.Keep)
      {
        part.HasError = true;
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, part.Line,
          $"Part '{part.DisplayName}': 'select, {part.Role.ToString().ToLowerInvariant()}' is planned; an Import read as solids keeps them, for the other parts of the element to cut or join."));
      }

      if (family == ElementFamily.Union || family == ElementFamily.Surface)
      {
        part.HasError = true;
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, part.Line,
          $"Part '{part.DisplayName}' reads a file as solids, which are kept; put it in a Boolean or BooleanDifference element."));
      }

      if (part.Positions.Count > 0)
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, part.Line,
          $"Part '{part.DisplayName}': positions are ignored on an Import read as solids; it is placed once, at its position."));

      if (part.ImportUnused.Count > 0)
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Info, part.Line,
          $"Part '{part.DisplayName}' imports a file, so {JoinWords(part.ImportUnused)} {(part.ImportUnused.Count > 1 ? "are" : "is")} not used."));
    }

    /// <summary>"a", "a and b", "a, b and c".</summary>
    static string JoinWords(List<string> words)
      => words.Count <= 1 ? string.Concat(words)
      : string.Join(", ", words.Take(words.Count - 1)) + " and " + words[words.Count - 1];

    /// <summary>
    /// A helix is a curve: it needs a radius, turns, and a rise, from pitch (per turn) or
    /// from depth (the whole rise). Pitch wins when both are written. Anything but
    /// "actions: curve" is an error, because a helix has no area to extrude.
    /// </summary>
    static void ValidateHelix(Part part, List<string> missing, List<Diagnostic> diagnostics)
    {
      if (!part.Width.HasValue) missing.Add("radius");
      if (!part.Turns.HasValue) missing.Add("turns");
      if (!part.Pitch.HasValue && !part.Depth.HasValue) missing.Add("pitch");

      if (part.Pitch.HasValue && part.Depth.HasValue)
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, part.Line,
          $"Part '{part.DisplayName}': a helix with both pitch and depth uses pitch; depth is ignored."));

      if (part.Turns.HasValue && part.Turns.Value == 0)
      {
        part.HasError = true;
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, part.Line, $"Part '{part.DisplayName}': a helix needs turns other than zero."));
      }
      var rise = part.Pitch ?? part.Depth;
      if (rise.HasValue && rise.Value.Value == 0)
      {
        part.HasError = true;
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, part.Line,
          $"Part '{part.DisplayName}': a helix needs a {(part.Pitch.HasValue ? "pitch" : "depth")} other than zero."));
      }
    }

    /// <summary>
    /// A revolve turns its outline a full turn around the depth axis: it needs points, and
    /// the first number of every pair (control points included) is a distance from the axis,
    /// which is never negative. Width, height and depth are not used.
    /// </summary>
    static void ValidateRevolve(Part part, List<Diagnostic> diagnostics)
    {
      if (part.Shape != PartShape.Points || part.Outline == null || part.Outline.Count == 0)
      {
        part.HasError = true;
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, part.Line,
          $"Part '{part.DisplayName}': revolve needs an outline from 'points': distance from the axis, then height along it."));
        return;
      }

      foreach (var segment in part.Outline)
      {
        for (int i = 0; i < segment.Values.Count; i += 2)
        {
          if (segment.Values[i].Value < 0)
          {
            part.HasError = true;
            diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, segment.Line,
              $"Part '{part.DisplayName}': a revolve's points are a distance from the axis, then a height; '{segment.Values[i]}' is a negative distance."));
            break;
          }
        }
      }

      if (!part.HasError && !EnclosesArea(part.Outline))
      {
        part.HasError = true;
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, part.Line,
          $"Part '{part.DisplayName}': an outline needs three points, or an arc or a Bezier curve, to enclose an area."));
      }

      if (part.CornerRadii.Count > 0)
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, part.Line,
          $"Part '{part.DisplayName}': cornerRadius applies to rectangles and squares only; it is ignored."));
    }

    /// <summary>
    /// A sequence builds nothing from its shape, so its dimensions are not checked. Each
    /// step that cannot be read is an error on its own line, and any of them, or an action
    /// word that could not be read, means none of the header's steps run: skipping only
    /// the bad step would leave the selection in a state the list did not ask for.
    /// </summary>
    static void ValidateSequence(Part part, List<Diagnostic> diagnostics)
    {
      var problems = new List<KeyValuePair<int, string>>();
      foreach (var word in part.StepPartWords)
        problems.Add(new KeyValuePair<int, string>(word.Key, $"'{word.Value}' builds a part and cannot be a step."));
      foreach (var step in part.Steps)
        if (step.Problem != null)
          problems.Add(new KeyValuePair<int, string>(step.Line, step.Problem));

      foreach (var problem in problems.OrderBy(p => p.Key))
      {
        part.HasError = true;
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, problem.Key, $"Part '{part.DisplayName}': {problem.Value}"));
      }

      if (part.UnreadableActionLine > 0)
      {
        part.HasError = true;
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, part.Line,
          $"Part '{part.DisplayName}': an action on line {part.UnreadableActionLine} could not be read, so none of its steps run."));
      }

      if (part.Positions.Count > 0)
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Warning, part.Line,
          $"Part '{part.DisplayName}': positions are ignored on a sequence; its steps act on what is selected."));
      else if (part.StepsIgnoreShape)
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Info, part.Line,
          $"Part '{part.DisplayName}': steps act on what is selected; its shape, dimensions and position are not used."));
    }

    /// <summary>
    /// A select part is the objects it names, the objects on its layer, or the objects of
    /// its own name, kept as the solids its element cuts. Cutting or merging selected
    /// solids, and selecting in union or surface elements, are planned.
    /// </summary>
    static void ValidateSelect(Part part, ElementFamily family, List<Diagnostic> diagnostics)
    {
      // A solid read from the model has no depth axis of its own to number loops along.
      foreach (var block in part.EdgeBlocks)
      {
        var numbered = block.Spec.Selections.FirstOrDefault(s => s.Axis == FilletAxis.Extrusion);
        if (numbered == null)
          continue;
        part.HasError = true;
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, numbered.Line,
          $"Part '{part.DisplayName}': a select part reads solids that have no depth axis of their own; write its {block.Word} selects inside a face group (select: top, front or right)."));
      }

      if (part.SelectTarget?.Problem != null)
      {
        part.HasError = true;
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, part.Line,
          $"Part '{part.DisplayName}': {part.SelectTarget.Problem}"));
      }

      if (part.Role != PartRole.Keep)
      {
        part.HasError = true;
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, part.Line,
          $"Part '{part.DisplayName}': 'select, {part.Role.ToString().ToLowerInvariant()}' is planned; select reads kept solids only for now."));
      }

      if (family == ElementFamily.Union || family == ElementFamily.Surface)
      {
        part.HasError = true;
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Error, part.Line,
          $"Part '{part.DisplayName}': select works in Boolean and BooleanDifference elements only for now."));
      }

      if (part.Height.HasValue || part.Width.HasValue || part.Depth.HasValue || part.DepthThrough ||
          part.ShapeSet || part.Coordinates.Count > 0)
        diagnostics.Add(new Diagnostic(DiagnosticLevel.Info, part.Line,
          $"Part '{part.DisplayName}': select reads existing solids; its dimensions, shape and position are not used."));
    }

    /// <summary>filletEdge, chamferEdge, or both, as a part's blocks are written.</summary>
    static string EdgeKeys(Part part) => string.Join(" and ", part.EdgeBlocks.Select(b => b.Word).Distinct());

    static int EdgeKinds(Part part) => part.EdgeBlocks.Select(b => b.Kind).Distinct().Count();

    static string Truncate(string text, int max)
      => text.Length <= max ? text : text.Substring(0, max) + "...";
  }
}
