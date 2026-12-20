# Resolution

- report: assembly-report.md
- started: 2026-01-15 09:30
- ai-tool: claude
- model: the AI tool's own default
- effort: the AI tool's own default
- timeout: none, no limit
- repair rounds: 3
- process: none
- rhino: 8.0.0-fake
- lists go to: the folder of the report

<!-- A list rebuilds a whole part. To use one: open the part in Rhino, select
     everything and delete it, then paste the list into the Embedded List
     panel and run it (or Import File to Embedded List). Its Import paths
     start at the folder of the part, where its frozen copies lie, so build
     it inside the part: Load List and "listModeling --run" start them at the
     folder of the list file instead. A list of the assembly places every
     part; build changed parts from their lists first. -->

## Entry 1: parts/mount.3dm

- issue: the wall is longer
- outcome: done
- tries: 1
- ai tool: 1 call, N seconds, $0.0123
- what the AI said:
  - Grew the mount by 0.015 inches on each side.
- starting lists:
  - parts/mount.3dm: the list the part carries, 13 lines; it builds the part as it is
  - parts/housing.3dm: the list the part carries, 13 lines; it builds the part as it is
- lists:
  - mount.md (written), 12 lines, for parts/mount.3dm; a copy is entry-1.mount.md
- checks:
  - form: passed
  - ListCheck: passed
  - build of parts/mount.3dm: 1 objects
  - compare parts/mount.3dm with the part: 1 same
  - placed together: no overlap
- built: built/entry-1/
- prompts: entry-1.try-1.prompt.md
- answers: entry-1.try-1.answer.md

## Entry 2: parts/housing.3dm

- section: Housing
- issue: the corner blocks are missing
- outcome: done
- tries: 2
- ai tool: 2 calls, N seconds, $0.0246
- what the AI said:
  - Added the corner blocks, with a width the parser reads.
- starting lists:
  - parts/housing.3dm: the list the part carries, 13 lines; it builds the part as it is
- lists:
  - housing.md (written), 12 lines, for parts/housing.3dm; a copy is entry-2.housing.md
- checks:
  - form: passed
  - ListCheck: passed
  - build of parts/housing.3dm: 1 objects
  - compare parts/housing.3dm with the part: 1 same
  - placed together: no overlap
- built: built/entry-2/
- prompts: entry-2.try-1.prompt.md, entry-2.try-2.prompt.md
- answers: entry-2.try-1.answer.md, entry-2.try-2.answer.md

### Entry 2, try 1: what went wrong

```text
The parser found 2 errors in the list of parts/housing.3dm:
- line 3: Part 'housing' is missing: width.
- line 5: Cannot read width 'wide'.
```

<!-- ## User Resolved: put a heading here for each way you worked in Rhino,
     with links to your pictures (kept in img/ beside this file) and Rhino's
     command history (F2, then copy) in a code block. A line such as
     "-- ECHO img/split.png --" in the history marks where a picture was
     taken. Link the heading from a note: "- history: [heading](#heading)". -->
