# Build and Install

Build from source with the .NET SDK, then load the resulting `.rhp` into Rhino
by whichever install route fits.

## Build

Requirements: the .NET 8 SDK (or newer) and Rhino 8 (service release 8.20 or
later recommended).

```bash
dotnet build src/ListModeling/ListModeling.csproj -c Release
```

The plugin builds to `src/ListModeling/bin/Release/net8.0/ListModeling.rhp`.

Rebuilding while Rhino is open works: a running Rhino keeps the loaded `.rhp`
locked, so the build moves the locked file aside (as `ListModeling.rhp.locked-*`)
and writes a fresh one next to it. The new build loads on the next Rhino
restart, and the set-aside copies are cleaned up by later builds once their
Rhino has exited.

## Install to Rhino

Pick one:

1. **Drag and drop**: drag `ListModeling.rhp` from the build output onto an
   open Rhino window. Rhino loads and registers it in place.
2. **Manual copy**: copy the contents of the build output folder anywhere you
   like, then drag the `.rhp` onto Rhino once to register it from there.
3. **Package (yak)**: build a package and install it with Rhino's
   `_PackageManager`.

   ```bash
   dotnet build src/ListModeling/ListModeling.csproj -c Release
   mkdir dist
   cp -R src/ListModeling/bin/Release/net8.0/. dist/
   rm -f dist/*.locked-*
   cp manifest.yml dist/
   cp docs/assets/icon.png dist/
   cd dist
   "/c/Program Files/Rhino 8/System/Yak.exe" build
   ```

   Restart Rhino after installing a package; newly installed packages are only
   scanned at startup.

Once the plugin is loaded, [Usage](usage.md) describes the commands and the
panel.
