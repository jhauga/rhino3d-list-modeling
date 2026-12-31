<#
.SYNOPSIS
    Runs the List Modeling test suites.

.DESCRIPTION
    Six everyday suites, in the order they should fail in, and three on request:

      unit        xUnit over the syntax layer, no Rhino needed
      tool        the listModeling command line tool, no Rhino and no AI needed
      smoke       the plugin loads, registers and does its headline actions
      regression  fixture geometry against hand worked numbers and golden files
      ui          the panel driven by control id, click and keystroke
      run         listModeling --run builds a list in a Rhino of its own and saves the model
      progress    tests/progress.md against the model in tests/progress.3dm
      image       lists made from the test images by a real AI tool, built in Rhino
      resolve     listModeling --resolve carries a report out on stand-in models

    The unit suite runs with dotnet test. The tool suite builds the list checker
    in tools/listCheck and runs node --test in tools/listModeling; it starts no
    AI tool and needs Node.js 20 or later. The others run inside Rhino, which is
    launched with a script that writes tests/artifacts/rhino-report.json. Rhino's
    own exit code says nothing about the results, so this script reads that
    report.

    The run suite calls the command line tool for real: node tools/listModeling
    --run <list> --close, four times. Each call starts a Rhino of its own, has
    the plugin build a list in a new model, saves the model under
    tests/artifacts/list-modeling/run and closes that Rhino again. Two of the
    lists are an example list; the third imports a mesh by a relative path; the
    fourth is the example with render materials. It needs Node.js, the built
    checker and the built plugin, and no AI tool.

    The progress suite runs only when it is named. Its model is edited by hand
    between releases, so a moved model should not fail the everyday run.

    The image suite runs only when it is named too. It has listModeling make a
    list from each test image with a real AI tool, which needs that tool signed
    in and the network, costs usage, and gives another answer on every run. Each
    list is checked with the parser, and the lists marked for it are then built
    in Rhino and tested. Its reports are in tests/artifacts/list-modeling.

    The resolve suite runs only when it is named as well, because it starts
    Rhino fourteen times. It builds the stand-in parts and the assembly of
    tests/resolve/electronics from their lists into tests/resolve/built, each
    with listModeling --run, and the cover the report adds into its sketch
    folder. tests/resolve/add-solid.py (in a Rhino of its own) then gives the
    housing a solid its list does not build and the list it carries. Then
    listModeling --resolve runs on that folder for real, in it, so the lists
    it writes land there. No AI is called: a stand-in gives the answers kept
    in tests/resolve/electronics/answers, lists that fail the parser, a
    comparison and the AI itself once each before they pass, and entry 4
    ends as could not be done. tests/resolve/check.mjs then reads the report,
    the lists and their names, the record, the fits measured, and the hash of
    every model, none of which may change. Then a person's notes are written
    into the record (tests/resolve/add-notes.mjs), and a second run tries
    entry 4 again with the answers of tests/resolve/electronics/retry-answers;
    check.mjs --retry reads what it left. Then the three size kits of
    tests/resolve/sizing (nested, side-by-side, named) run with
    tests/resolve/run-sizing.mjs, each built into tests/resolve/built/sizing:
    a dry run, a resolve run that sizes the printed parts one step at a time
    (checked by tests/resolve/check-sizing.mjs), and for two kits the script
    the run wrote, after which tests/resolve/open-assembly.py opens the
    assembly in Rhino to see the rebuilt parts where they were. These start
    Rhino about thirty times more. It needs Node.js, the built checker
    and the built plugin. The models and lists are in tests/resolve/built,
    which git ignores; the log of the run is in tests/artifacts/resolve.

.PARAMETER Suite
    all (default), unit, tool, rhino, smoke, regression, ui, run, progress,
    image or resolve. Comma separated values are accepted, for example
    "unit,ui". rhino is smoke, regression, ui and run. Neither all nor rhino
    includes progress, image or resolve. On a machine without Node.js,
    "unit,smoke,regression,ui" is everything but the tool suite and the run
    suite.

.PARAMETER SkipGenerate
    For the image suite: calls no AI tool. The lists an earlier run left are
    checked and built again, which is how a change to the in-Rhino tests is tried
    without paying for new lists.
    For the resolve suite: builds no stand-in. The models an earlier run built
    are put back as they were built and resolved again.

.PARAMETER Case
    For the image suite: the cases to run, comma separated, for example
    "cube-3dm,plate-views". Without it every case runs.

.PARAMETER UpdateGolden
    Rewrites the golden baselines instead of comparing against them. Review the
    resulting diff before committing.

.PARAMETER SkipBuild
    Skips rebuilding the plugin before the in-Rhino suites.

.PARAMETER Template
    The .3dm Rhino opens. The unit conversion checks assume an inch document.

.EXAMPLE
    powershell -File tests\run-tests.ps1
    powershell -File tests\run-tests.ps1 -Suite unit
    powershell -File tests\run-tests.ps1 -Suite tool
    powershell -File tests\run-tests.ps1 -Suite ui -SkipBuild
    powershell -File tests\run-tests.ps1 -Suite run
    powershell -File tests\run-tests.ps1 -Suite progress
    powershell -File tests\run-tests.ps1 -Suite image
    powershell -File tests\run-tests.ps1 -Suite image -SkipGenerate
    powershell -File tests\run-tests.ps1 -Suite image -Case cube-3dm,plate-views
    powershell -File tests\run-tests.ps1 -Suite resolve
    powershell -File tests\run-tests.ps1 -Suite resolve -SkipGenerate
#>
[CmdletBinding()]
param(
    [string] $Suite = "all",
    [switch] $UpdateGolden,
    [switch] $SkipBuild,
    [switch] $SkipGenerate,
    [string] $Case = "",
    [string] $Template = "$env:APPDATA\McNeel\Rhinoceros\8.0\Localization\en-US\Template Files\Large Objects - Inches.3dm",
    [string] $RhinoExe = "C:\Program Files\Rhino 8\System\Rhino.exe",
    [int]    $TimeoutSeconds = 300
)

$ErrorActionPreference = "Stop"

$testsDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Split-Path -Parent $testsDir
$artifacts = Join-Path $testsDir "artifacts"
$report = Join-Path $artifacts "rhino-report.json"
$log = Join-Path $artifacts "rhino-tests.log"
$project = Join-Path $root "src\ListModeling\ListModeling.csproj"
$unitProject = Join-Path $testsDir "ListModeling.Syntax.Tests\ListModeling.Syntax.Tests.csproj"
$checkProject = Join-Path $root "tools\listCheck\ListCheck.csproj"
$toolDir = Join-Path $root "tools\listModeling"
$toolLog = Join-Path $artifacts "tool-tests.log"
$liveRunner = Join-Path $toolDir "test\live\run-live.mjs"
$imageCases = Join-Path $artifacts "list-modeling\cases.json"
$binDir = Join-Path $root "src\ListModeling\bin\Release\net8.0"

$requested = @()
foreach ($name in $Suite.Split(",")) { $requested += $name.Trim().ToLower() }

function Wants([string] $name) {
    if ($requested -contains $name) { return $true }
    # Only a request by name runs the progress suite, the image suite or the resolve suite.
    if ($name -eq "progress" -or $name -eq "image" -or $name -eq "resolve") { return $false }
    if ($requested -contains "all") { return $true }
    if ($requested -contains "rhino") {
        if ($name -eq "smoke" -or $name -eq "regression" -or $name -eq "ui" -or $name -eq "run") { return $true }
    }
    return $false
}

if (-not (Test-Path $artifacts)) { New-Item -ItemType Directory -Path $artifacts | Out-Null }
if ($UpdateGolden) { $env:LISTMODELING_UPDATE_GOLDEN = "1" } else { $env:LISTMODELING_UPDATE_GOLDEN = "0" }

$unitOk = $true
$toolOk = $true
$imageOk = $true
$imageInRhino = $false
$rhinoOk = $true
$runOk = $true
$resolveOk = $true
$pluginBuilt = $false
$ranAnything = $false

# ---- unit -------------------------------------------------------------------

if (Wants "unit") {
    $ranAnything = $true
    Write-Host ""
    Write-Host "== unit suite (dotnet test) ==" -ForegroundColor Cyan
    dotnet test $unitProject --nologo -v q
    if ($LASTEXITCODE -ne 0) { $unitOk = $false }
}

# ---- tool -------------------------------------------------------------------

if (Wants "tool") {
    $ranAnything = $true
    Write-Host ""
    Write-Host "== tool suite (node --test) ==" -ForegroundColor Cyan

    if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
        Write-Host "node was not found on PATH. The tool suite needs Node.js 20 or later." -ForegroundColor Red
        Write-Host "Use -Suite unit,rhino to run the other suites without it." -ForegroundColor Red
        $toolOk = $false
    }
    else {
        # The tool checks its lists with this console program, and its tests use the build.
        dotnet build $checkProject -c Release --nologo -v q
        if ($LASTEXITCODE -ne 0) {
            Write-Host "The list checker did not build; the tool suite cannot run." -ForegroundColor Red
            $toolOk = $false
        }
        else {
            # A dot for each test on screen, failures in full below them, and the whole
            # report in the log.
            if (Test-Path $toolLog) { Clear-Content $toolLog }
            Push-Location $toolDir
            try {
                # The package that reads Rhino models is an optional dependency of the tool.
                # Without it the tests that read a model are skipped, so it is installed once.
                if (-not (Test-Path (Join-Path $toolDir "node_modules"))) {
                    Write-Host "installing the tool's optional package (npm install)"
                    npm install --no-fund --no-audit
                    if ($LASTEXITCODE -ne 0) {
                        Write-Host "npm install did not work; the tests that read a Rhino model will be skipped." -ForegroundColor Yellow
                    }
                }
                node --test --test-reporter=dot --test-reporter-destination=stdout --test-reporter=spec "--test-reporter-destination=$toolLog"
                if ($LASTEXITCODE -ne 0) { $toolOk = $false }
            }
            finally {
                Pop-Location
            }

            $counts = @{}
            if (Test-Path $toolLog) {
                foreach ($line in (Get-Content $toolLog -Encoding UTF8)) {
                    if ($line -match '^\S+ (tests|pass|fail|skipped) (\d+)$') { $counts[$Matches[1]] = $Matches[2] }
                }
            }
            Write-Host ""
            Write-Host ("tool: " + $counts["pass"] + " passed, " + $counts["fail"] + " failed, " +
                        $counts["skipped"] + " skipped out of " + $counts["tests"])
            Write-Host "report: tests/artifacts/tool-tests.log"
        }
    }
}

# ---- image, the live part ----------------------------------------------------

if (Wants "image") {
    $ranAnything = $true
    Write-Host ""
    if ($SkipGenerate) {
        Write-Host "== image suite: checking the lists that are there (no AI is called) ==" -ForegroundColor Cyan
    }
    else {
        Write-Host "== image suite: making lists with a real AI tool (this costs usage) ==" -ForegroundColor Cyan
    }

    if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
        Write-Host "node was not found on PATH. The image suite needs Node.js 22 or later." -ForegroundColor Red
        $imageOk = $false
    }
    else {
        # Each list is checked with this console program, by the tool and by the suite.
        dotnet build $checkProject -c Release --nologo -v q
        if ($LASTEXITCODE -ne 0) {
            Write-Host "The list checker did not build; the image suite cannot run." -ForegroundColor Red
            $imageOk = $false
        }
        else {
            if (Test-Path $imageCases) { Remove-Item $imageCases -Force }
            $liveArgs = @($liveRunner, "--run")
            if ($SkipGenerate) { $liveArgs += "--skip-generate" }
            if ($Case -ne "") { $liveArgs += @("--case", $Case) }
            node @liveArgs
            if ($LASTEXITCODE -ne 0) { $imageOk = $false }

            # Rhino is started only when a case of this run has something to build.
            if (Test-Path $imageCases) {
                $written = Get-Content $imageCases -Raw | ConvertFrom-Json
                foreach ($entry in $written.cases) {
                    if ($entry.passed -and $entry.rhino) { $imageInRhino = $true }
                }
            }
        }
    }
}

# ---- in-Rhino suites --------------------------------------------------------

$rhinoSuites = @()
foreach ($name in @("smoke", "regression", "ui", "progress")) {
    if (Wants $name) { $rhinoSuites += $name }
}
if ($imageInRhino) { $rhinoSuites += "image" }

if ($rhinoSuites.Count -gt 0) {
    $ranAnything = $true

    if (-not (Test-Path $RhinoExe)) {
        Write-Host "Rhino was not found at $RhinoExe" -ForegroundColor Red
        exit 1
    }
    if (-not (Test-Path $Template)) {
        Write-Host "Template document not found: $Template" -ForegroundColor Red
        Write-Host "Pass -Template with an inch template; the unit checks assume inches." -ForegroundColor Red
        exit 1
    }

    if (-not $SkipBuild) {
        Write-Host ""
        Write-Host "== building the plugin (Release) ==" -ForegroundColor Cyan
        dotnet build $project -c Release --nologo -v q
        if ($LASTEXITCODE -ne 0) {
            Write-Host "The plugin did not build; the in-Rhino suites cannot run." -ForegroundColor Red
            exit 1
        }
        $pluginBuilt = $true
    }

    Write-Host ""
    Write-Host ("== in-Rhino suites: " + ($rhinoSuites -join ", ") + " ==") -ForegroundColor Cyan

    if (Test-Path $report) { Remove-Item $report -Force }
    if (Test-Path $log) { Clear-Content $log }

    # RHINO_PACKAGE_DIRS makes Rhino load the freshly built plugin with no install step.
    $env:RHINO_PACKAGE_DIRS = $binDir + "\"
    $env:LISTMODELING_TESTS_DIR = $testsDir
    $env:LISTMODELING_RHP = Join-Path $binDir "ListModeling.rhp"
    $env:LISTMODELING_SUITES = ($rhinoSuites -join ",")
    $env:LISTMODELING_IMAGE_CASES = $imageCases

    $entry = Join-Path $testsDir "rhino\run_in_rhino.py"
    $rhinoArgs = "`"$Template`" /nosplash /netcore /runscript=`"-_RunPythonScript $entry`""
    $process = Start-Process -FilePath $RhinoExe -ArgumentList $rhinoArgs -PassThru
    Write-Host ("Rhino started (pid " + $process.Id + "); waiting up to $TimeoutSeconds s")

    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        Start-Sleep -Seconds 2
        if (Test-Path $report) { Start-Sleep -Seconds 4; break }
        $process.Refresh()
        if ($process.HasExited) { break }
    }

    $process.Refresh()
    if (-not $process.HasExited) {
        Write-Host "Rhino did not close on its own; stopping it." -ForegroundColor Yellow
        Stop-Process -Id $process.Id -Force -Confirm:$false
    }

    if (Test-Path $log) { Get-Content $log }

    if (-not (Test-Path $report)) {
        Write-Host ""
        Write-Host "No report was written. Rhino never reached the end of the suites." -ForegroundColor Red
        $rhinoOk = $false
    }
    else {
        $data = Get-Content $report -Raw | ConvertFrom-Json
        Write-Host ""
        Write-Host ("in-Rhino: " + $data.counts.passed + " passed, " +
                    $data.counts.failed + " failed, " + $data.counts.error + " errored")
        if (-not $data.ok) { $rhinoOk = $false }
        if ($data.artifacts) {
            Write-Host "artifacts:"
            foreach ($item in $data.artifacts) {
                Write-Host ("  tests/artifacts/" + $item.path + "  " + $item.description)
            }
        }
    }
}

# ---- run: the command line tool builds a list in a Rhino of its own -----------

if (Wants "run") {
    $ranAnything = $true
    Write-Host ""
    Write-Host "== run suite (listModeling --run, in a Rhino it starts and closes) ==" -ForegroundColor Cyan

    $ready = $true
    if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
        Write-Host "node was not found on PATH. The run suite needs Node.js 20 or later." -ForegroundColor Red
        $ready = $false
    }
    if ($ready -and -not (Test-Path $RhinoExe)) {
        Write-Host "Rhino was not found at $RhinoExe" -ForegroundColor Red
        $ready = $false
    }
    if ($ready) {
        # --run reads the list with the checker, and Rhino builds it with the plugin.
        dotnet build $checkProject -c Release --nologo -v q
        if ($LASTEXITCODE -ne 0) {
            Write-Host "The list checker did not build; the run suite cannot run." -ForegroundColor Red
            $ready = $false
        }
    }
    if ($ready -and -not $SkipBuild -and -not $pluginBuilt) {
        dotnet build $project -c Release --nologo -v q
        if ($LASTEXITCODE -ne 0) {
            Write-Host "The plugin did not build; the run suite cannot run." -ForegroundColor Red
            $ready = $false
        }
    }

    if (-not $ready) {
        $runOk = $false
    }
    else {
        # The Rhino that --run starts loads the freshly built plugin, as the in-Rhino suites do,
        # and it is the Rhino this script was told to use.
        $env:RHINO_PACKAGE_DIRS = $binDir + "\"
        $env:_LIST_MODELING_RHINO = $RhinoExe

        $runDir = Join-Path $artifacts "list-modeling\run"
        if (-not (Test-Path $runDir)) { New-Item -ItemType Directory -Path $runDir | Out-Null }
        $example = Get-Content (Join-Path $root "examples\circuit-board.md") -Raw

        # Four lists: the example as it is, whose model is named after the list file, the
        # example with a line that names its model, a list that imports a mesh by a path
        # that starts at the folder of the list file, and the example that declares render
        # materials, whose run says how many it made.
        $cases = @(
            @{ Title = "a list without FileName is saved under the name of the list file"
               List = "circuit-board.md"; Model = "circuit-board.3dm"; Text = $example }
            @{ Title = "a list with FileName is saved under that name"
               List = "named-board.md"; Model = "run suite model.3dm"
               Text = "# Document`n`n- FileName: `"run suite model`"`n`n" + $example }
            @{ Title = "a list that imports a file by a relative path places it as one object"
               List = "imports-plate.md"; Model = "imports-plate.3dm"
               Text = "# Document`n`n- units: mm`n`n# Element: Boolean`n`n## Plate`n`n" +
                      "- Import: ../../../listModeling/images/plate.stl`n- position: 0, 0`n- z-position: 2.5`n"
               Says = "Objects added: 1" }
            @{ Title = "a list with materials says how many it made and saves the model"
               List = "lamp-base.md"; Model = "lamp-base.3dm"
               Text = (Get-Content (Join-Path $root "examples\lamp-base.md") -Raw)
               Says = "Materials made: 3" }
        )
        $nodeExe = (Get-Command node).Source

        # The loop variable is not named $case: that is this script's own -Case parameter, a string.
        $passed = 0
        $failed = 0
        foreach ($runCase in $cases) {
            $listFile = Join-Path $runDir $runCase.List
            $modelFile = Join-Path $runDir $runCase.Model
            # What an earlier run left: the model, and the lock file of a Rhino that was stopped.
            foreach ($old in @($modelFile, ($modelFile + ".rhl"), ($modelFile + "bak"))) {
                if (Test-Path -LiteralPath $old) { Remove-Item -LiteralPath $old -Force }
            }
            [System.IO.File]::WriteAllText($listFile, $runCase.Text, (New-Object System.Text.UTF8Encoding($false)))

            # Standard input is closed at once, so nobody is at the terminal and no question is
            # asked. Standard output is the model's path. What the command says on standard
            # error is shown on the screen and kept, so a case can look for a line of it.
            $start = New-Object System.Diagnostics.ProcessStartInfo
            $start.FileName = $nodeExe
            $start.Arguments = "`"$toolDir`" --run `"$listFile`" --close --timeout $TimeoutSeconds"
            $start.UseShellExecute = $false
            $start.RedirectStandardInput = $true
            $start.RedirectStandardOutput = $true
            $start.RedirectStandardError = $true
            $started = [System.Diagnostics.Process]::Start($start)
            $started.StandardInput.Close()
            $reading = $started.StandardError.ReadToEndAsync()
            $output = $started.StandardOutput.ReadToEnd()
            $started.WaitForExit()
            $told = $reading.Result
            $code = $started.ExitCode
            $said = ("" + $output).Trim()
            if ($told) { Write-Host $told.TrimEnd() }

            $problems = @()
            if ($code -ne 0) { $problems += "the exit code is $code, not 0" }
            if ($runCase.Says -and -not ("" + $told).Contains($runCase.Says)) { $problems += "the command did not say '" + $runCase.Says + "'" }
            if ($said -ne $modelFile) { $problems += "standard output is '$said', not the model's path '$modelFile'" }
            if (-not (Test-Path -LiteralPath $modelFile)) { $problems += "the model is not there: $modelFile" }
            elseif ((Get-Item -LiteralPath $modelFile).Length -le 0) { $problems += "the model is empty: $modelFile" }

            if ($problems.Count -eq 0) {
                $passed++
                Write-Host ("PASS  run / " + $runCase.Title)
            }
            else {
                $failed++
                Write-Host ("FAIL  run / " + $runCase.Title) -ForegroundColor Red
                foreach ($problem in $problems) { Write-Host ("        " + $problem) -ForegroundColor Red }
            }
        }

        # --into: a part rebuilt from a list kept in another folder, as the script of a resolve
        # run rebuilds it. The list names no units (the part's are kept), its Import path starts
        # at the part's folder with ../, and the part is copied into a dated .backup first.
        $intoDir = Join-Path $runDir "into"
        if (Test-Path -LiteralPath $intoDir) { Remove-Item -LiteralPath $intoDir -Recurse -Force }
        foreach ($sub in @("parts", "kept", "lists")) { New-Item -ItemType Directory -Path (Join-Path $intoDir $sub) | Out-Null }
        $noBom = New-Object System.Text.UTF8Encoding($false)
        [System.IO.File]::WriteAllText((Join-Path $intoDir "kept\peg.md"),
            "# Document`n`n- FileName: peg`n`n# Element: Boolean`n`n## Peg`n`n- width: 0.2`n- height: 0.2`n- depth: 0.5`n- position: 1, 0.5`n- z-position: 0.25`n", $noBom)
        [System.IO.File]::WriteAllText((Join-Path $intoDir "parts\tab-start.md"),
            "# Document`n`n- FileName: tab`n`n# Element: Boolean`n`n## Tab`n`n- width: 2`n- height: 1`n- depth: 0.25`n- position: 1, 0.5`n- z-position: 0`n", $noBom)
        [System.IO.File]::WriteAllText((Join-Path $intoDir "lists\tab.md"),
            "# Element: Boolean`n`n## Tab`n`n- width: 2`n- height: 1`n- depth: 0.3`n- position: 1, 0.5`n- z-position: 0`n`n# Element: Peg`n`n## Peg`n`n- Import: ../kept/peg.3dm`n- position: 1, 0.5`n- z-position: 0.55`n", $noBom)
        $intoModel = Join-Path $intoDir "parts\tab.3dm"

        # One call of the command, as the cases above make it, with what it said.
        $callTool = {
            param([string] $arguments)
            $start = New-Object System.Diagnostics.ProcessStartInfo
            $start.FileName = $nodeExe
            $start.Arguments = "`"$toolDir`" $arguments --close --timeout $TimeoutSeconds"
            $start.UseShellExecute = $false
            $start.RedirectStandardInput = $true
            $start.RedirectStandardOutput = $true
            $start.RedirectStandardError = $true
            $started = [System.Diagnostics.Process]::Start($start)
            $started.StandardInput.Close()
            $reading = $started.StandardError.ReadToEndAsync()
            $null = $started.StandardOutput.ReadToEnd()
            $started.WaitForExit()
            if ($reading.Result) { Write-Host $reading.Result.TrimEnd() }
            return @{ Code = $started.ExitCode; Said = "" + $reading.Result }
        }

        $intoProblems = @()
        $peg = & $callTool ("--run `"" + (Join-Path $intoDir "kept\peg.md") + "`"")
        $first = & $callTool ("--run `"" + (Join-Path $intoDir "parts\tab-start.md") + "`"")
        if ($peg.Code -ne 0 -or $first.Code -ne 0) { $intoProblems += "the part and the peg to import were not built first" }
        else {
            $sizeBefore = (Get-Item -LiteralPath $intoModel).Length
            $into = & $callTool ("--run `"" + (Join-Path $intoDir "lists\tab.md") + "`" --into `"" + $intoModel + "`"")
            if ($into.Code -ne 0) { $intoProblems += "the exit code of --into is " + $into.Code + ", not 0" }
            if (-not $into.Said.Contains("The list is kept as the model's embedded list.")) { $intoProblems += "the command did not say the list is kept as the model's embedded list" }
            $checked = & node (Join-Path $root "tests\run\check-into.mjs") $intoModel $sizeBefore "Tab" "0,0,0" "2,1,0.3"
            if ($LASTEXITCODE -ne 0) { $intoProblems += $checked }
        }
        if ($intoProblems.Count -eq 0) {
            $passed++
            Write-Host "PASS  run / --into rebuilds a part from a list kept elsewhere: a dated copy first, the part's units, its coordinates, ../ imports, the list kept"
        }
        else {
            $failed++
            Write-Host "FAIL  run / --into rebuilds a part from a list kept elsewhere" -ForegroundColor Red
            foreach ($problem in $intoProblems) { Write-Host ("        " + $problem) -ForegroundColor Red }
        }

        Write-Host ""
        Write-Host ("run: " + $passed + " passed, " + $failed + " failed out of " + ($cases.Count + 1))
        Write-Host "models: tests/artifacts/list-modeling/run"
        if ($failed -gt 0) { $runOk = $false }
    }
}

# ---- resolve: a report carried out on stand-in models, by a stand-in AI -------

# Starts the command line tool with nobody at the terminal, and returns its exit code,
# what it wrote to standard output and what it wrote to standard error. A working folder
# can be given: a resolve run writes its lists into the folder it is run in.
function Invoke-ListModeling([string] $arguments, [string] $workingDirectory = "") {
    $start = New-Object System.Diagnostics.ProcessStartInfo
    $start.FileName = (Get-Command node).Source
    $start.Arguments = "`"$toolDir`" " + $arguments
    if ($workingDirectory -ne "") { $start.WorkingDirectory = $workingDirectory }
    $start.UseShellExecute = $false
    $start.RedirectStandardInput = $true
    $start.RedirectStandardOutput = $true
    $start.RedirectStandardError = $true
    $started = [System.Diagnostics.Process]::Start($start)
    $started.StandardInput.Close()
    $reading = $started.StandardError.ReadToEndAsync()
    $output = $started.StandardOutput.ReadToEnd()
    $started.WaitForExit()
    return @{ Code = $started.ExitCode; Out = ("" + $output).Trim(); Err = ("" + $reading.Result).TrimEnd() }
}

if (Wants "resolve") {
    $ranAnything = $true
    Write-Host ""
    if ($SkipGenerate) {
        Write-Host "== resolve suite: the stand-in models an earlier run built are resolved again ==" -ForegroundColor Cyan
    }
    else {
        Write-Host "== resolve suite (listModeling --resolve on stand-in models it builds first; no AI is called) ==" -ForegroundColor Cyan
    }

    $exampleDir = Join-Path $testsDir "resolve\electronics"
    $builtDir = Join-Path $testsDir "resolve\built"
    $partsDir = Join-Path $builtDir "parts"
    $sketchDir = Join-Path $builtDir "sketch"
    $keptDir = Join-Path $artifacts "resolve"
    $pristineDir = Join-Path $keptDir "built-models"
    $resolveLog = Join-Path $keptDir "resolve-run.log"
    $callsFile = Join-Path $keptDir "calls.json"
    $modelsFile = Join-Path $keptDir "models-before.json"
    $checkScript = Join-Path $testsDir "resolve\check.mjs"

    $ready = $true
    if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
        Write-Host "node was not found on PATH. The resolve suite needs Node.js 20 or later." -ForegroundColor Red
        $ready = $false
    }
    if ($ready -and -not (Test-Path $RhinoExe)) {
        Write-Host "Rhino was not found at $RhinoExe" -ForegroundColor Red
        $ready = $false
    }
    if ($ready -and $SkipGenerate -and -not (Test-Path (Join-Path $pristineDir "assembly.3dm"))) {
        Write-Host "No stand-in models are kept in tests/artifacts/resolve/built-models. Run the suite once without -SkipGenerate." -ForegroundColor Red
        $ready = $false
    }
    if ($ready) {
        # A resolve run reads every list with the checker, and --run does too.
        dotnet build $checkProject -c Release --nologo -v q
        if ($LASTEXITCODE -ne 0) {
            Write-Host "The list checker did not build; the resolve suite cannot run." -ForegroundColor Red
            $ready = $false
        }
    }
    if ($ready -and -not $SkipBuild -and -not $pluginBuilt) {
        dotnet build $project -c Release --nologo -v q
        if ($LASTEXITCODE -ne 0) {
            Write-Host "The plugin did not build; the resolve suite cannot run." -ForegroundColor Red
            $ready = $false
        }
    }

    if (-not $ready) {
        $resolveOk = $false
    }
    else {
        $env:RHINO_PACKAGE_DIRS = $binDir + "\"
        $env:_LIST_MODELING_RHINO = $RhinoExe
        if (-not (Test-Path $keptDir)) { New-Item -ItemType Directory -Path $keptDir | Out-Null }

        # Starts a Rhino of its own with a Python script, which reads its request from the
        # file named in an environment variable and writes a report. Returns the report, or
        # null when none was written. Only the Rhino started here is stopped, by its process id.
        function Invoke-RhinoScript([string] $script, [string] $variable, [hashtable] $request, [string] $reportPath) {
            if (Test-Path -LiteralPath $reportPath) { Remove-Item -LiteralPath $reportPath -Force }
            $requestPath = [System.IO.Path]::ChangeExtension($reportPath, ".request.json")
            $request["report"] = $reportPath
            $request["close"] = $true
            [System.IO.File]::WriteAllText($requestPath, ($request | ConvertTo-Json), (New-Object System.Text.UTF8Encoding($false)))
            Set-Item -Path ("Env:" + $variable) -Value $requestPath
            $started = Start-Process -FilePath $RhinoExe -ArgumentList "/nosplash /netcore /runscript=`"-_RunPythonScript $script`"" -PassThru
            $deadline = (Get-Date).AddSeconds(240)
            while ((Get-Date) -lt $deadline) {
                Start-Sleep -Seconds 2
                if (Test-Path -LiteralPath $reportPath) { break }
                $started.Refresh()
                if ($started.HasExited) { break }
            }
            $leave = (Get-Date).AddSeconds(30)
            while ((Get-Date) -lt $leave) {
                $started.Refresh()
                if ($started.HasExited) { break }
                Start-Sleep -Seconds 1
            }
            $started.Refresh()
            if (-not $started.HasExited) { Stop-Process -Id $started.Id -Force -Confirm:$false }
            Remove-Item ("Env:\" + $variable) -ErrorAction SilentlyContinue
            if (Test-Path -LiteralPath $reportPath) { return (Get-Content -LiteralPath $reportPath -Raw | ConvertFrom-Json) }
            return $null
        }

        # The folder of the run is made anew: the lists of the parts in parts/, the cover the
        # report adds in sketch/, and the list of the assembly beside them.
        if (Test-Path $builtDir) { Remove-Item -LiteralPath $builtDir -Recurse -Force }
        New-Item -ItemType Directory -Path $partsDir, $sketchDir | Out-Null
        Get-ChildItem (Join-Path $exampleDir "lists\*.md") | Where-Object { $_.Name -ne "cover.md" } | Copy-Item -Destination $partsDir
        Copy-Item (Join-Path $exampleDir "lists\cover.md") $sketchDir
        Copy-Item (Join-Path $exampleDir "assembly.md") $builtDir

        $resolveProblems = @()
        if ($SkipGenerate) {
            Copy-Item (Join-Path $pristineDir "parts\*.3dm") $partsDir
            Copy-Item (Join-Path $pristineDir "sketch\*.3dm") $sketchDir
            Copy-Item (Join-Path $pristineDir "assembly.3dm") $builtDir
            Write-Host "The stand-in models of an earlier run were put back as they were built."
        }
        else {
            # Every part and the cover first, then the housing is finished by hand (a solid its
            # list does not build, and the list it carries), and the assembly last: it links
            # the models of the parts.
            $lists = @(Get-ChildItem (Join-Path $partsDir "*.md") | Sort-Object Name | ForEach-Object { $_.FullName })
            $lists += (Join-Path $sketchDir "cover.md")
            foreach ($list in $lists) {
                $model = [System.IO.Path]::ChangeExtension($list, ".3dm")
                $built = Invoke-ListModeling ("--run `"$list`" --close --timeout $TimeoutSeconds")
                if ($built.Code -eq 0 -and (Test-Path -LiteralPath $model)) {
                    Write-Host ("built " + (Split-Path -Leaf $model))
                }
                else {
                    if ($built.Err) { Write-Host $built.Err }
                    $resolveProblems += ("the stand-in " + (Split-Path -Leaf $list) + " was not built (exit code " + $built.Code + ")")
                }
            }
            if ($resolveProblems.Count -eq 0) {
                $housing = Join-Path $partsDir "housing.3dm"
                $solid = Invoke-RhinoScript (Join-Path $testsDir "resolve\add-solid.py") "_LIST_MODELING_ADD_SOLID" @{ model = $housing; list = (Join-Path $partsDir "housing.md") } (Join-Path $keptDir "add-solid-report.json")
                if ($null -eq $solid -or -not $solid.ok) {
                    $resolveProblems += ("the hand-made solid could not be added to the housing" + $(if ($null -ne $solid) { ": " + $solid.problem } else { "" }))
                }
                else {
                    Write-Host ("add-solid: the Strain Relief added to parts/housing.3dm, which carries its list of " + $solid.embedded + " lines")
                }
            }
            if ($resolveProblems.Count -eq 0) {
                $assemblyList = Join-Path $builtDir "assembly.md"
                $built = Invoke-ListModeling ("--run `"$assemblyList`" --close --timeout $TimeoutSeconds")
                if ($built.Code -eq 0 -and (Test-Path -LiteralPath (Join-Path $builtDir "assembly.3dm"))) { Write-Host "built assembly.3dm" }
                else {
                    if ($built.Err) { Write-Host $built.Err }
                    $resolveProblems += ("the stand-in assembly was not built (exit code " + $built.Code + ")")
                }
            }
            if ($resolveProblems.Count -eq 0) {
                # Kept outside the folder of the run, so that -SkipGenerate starts from the same models.
                if (Test-Path $pristineDir) { Remove-Item -LiteralPath $pristineDir -Recurse -Force }
                New-Item -ItemType Directory -Path (Join-Path $pristineDir "parts"), (Join-Path $pristineDir "sketch") | Out-Null
                Copy-Item (Join-Path $partsDir "*.3dm") (Join-Path $pristineDir "parts")
                Copy-Item (Join-Path $sketchDir "*.3dm") (Join-Path $pristineDir "sketch")
                Copy-Item (Join-Path $builtDir "assembly.3dm") $pristineDir
            }
        }

        # Runs --resolve in the built folder with the stand-in AI, which gives the answers of a
        # folder in the order of their numbers, and returns what the command said and its exit
        # code. The settings folder is one of the suite, so a person's own choices are not read
        # and not changed. The lists are written into the built folder, where the run is started.
        function Invoke-StandInResolve([string] $answersDir, [string] $calls, [string] $log) {
            $answers = @(Get-ChildItem (Join-Path $answersDir "*.md") | Sort-Object { [int] ($_.Name -replace '-.*$', '') } | ForEach-Object { "@" + $_.FullName })
            if (Test-Path $calls) { Remove-Item $calls -Force }
            $kept = @{}
            foreach ($name in @("_LIST_MODELING_BIN_CLAUDE", "_LIST_MODELING_FAKE_ANSWER", "_LIST_MODELING_FAKE_RECORD", "_LIST_MODELING_HOME")) {
                $kept[$name] = [Environment]::GetEnvironmentVariable($name)
            }
            $env:_LIST_MODELING_BIN_CLAUDE = Join-Path $toolDir "test\fakes\fake-ai.mjs"
            $env:_LIST_MODELING_FAKE_ANSWER = ($answers -join ",")
            $env:_LIST_MODELING_FAKE_RECORD = $calls
            $env:_LIST_MODELING_HOME = Join-Path $keptDir "home"
            try {
                $resolved = Invoke-ListModeling ("--resolve `"$builtDir`" --close --ai-tool claude --timeout $TimeoutSeconds") $builtDir
            }
            finally {
                foreach ($name in $kept.Keys) { [Environment]::SetEnvironmentVariable($name, $kept[$name]) }
            }
            if ($resolved.Err) { Write-Host $resolved.Err }
            [System.IO.File]::WriteAllText($log, $resolved.Err + "`n", (New-Object System.Text.UTF8Encoding($false)))
            return $resolved
        }

        if ($resolveProblems.Count -eq 0) {
            Copy-Item (Join-Path $exampleDir "assembly-report.md") $builtDir
            # Every model of the folder, before any run: no run may change one.
            node $checkScript $builtDir --hash $modelsFile

            # The first run: entry 1 fails the parser once, entry 2 gives up once and answers
            # another way, entry 3 leaves out an object once, and entry 4 fails the parser and
            # gives up twice, so the run ends with exit code 1.
            $resolved = Invoke-StandInResolve (Join-Path $exampleDir "answers") $callsFile $resolveLog
            if ($resolved.Code -ne 1) { $resolveProblems += ("the first listModeling --resolve ended with exit code " + $resolved.Code + ", not 1") }

            Write-Host ""
            node $checkScript $builtDir --models $modelsFile --calls $callsFile
            if ($LASTEXITCODE -ne 0) { $resolveProblems += "the checks of what the first run left behind did not all pass" }

            # The retry: a person writes notes into the record of the first run, and a second
            # run tries entry 4 again with them; its list takes the name housing-1.md.
            Write-Host ""
            node (Join-Path $testsDir "resolve\add-notes.mjs") $builtDir
            if ($LASTEXITCODE -ne 0) { $resolveProblems += "the notes of the retry could not be written into the record" }
            else {
                $retryCalls = Join-Path $keptDir "calls-retry.json"
                $retried = Invoke-StandInResolve (Join-Path $exampleDir "retry-answers") $retryCalls (Join-Path $keptDir "resolve-retry.log")
                if ($retried.Code -ne 0) { $resolveProblems += ("the second listModeling --resolve ended with exit code " + $retried.Code + ", not 0") }
                Write-Host ""
                node $checkScript $builtDir --models $modelsFile --calls $retryCalls --retry
                if ($LASTEXITCODE -ne 0) { $resolveProblems += "the checks of what the retry left behind did not all pass" }
            }
        }

        # The size kits: printed parts sized one step at a time, from the outside in, each kit
        # built anew into tests/resolve/built/sizing/<kit>. run-sizing.mjs prints a line for
        # each check and starts and stops only the Rhinos it needs, by their process ids.
        foreach ($kit in @("nested", "side-by-side", "named")) {
            Write-Host ""
            node (Join-Path $testsDir "resolve\run-sizing.mjs") $kit (Join-Path $builtDir "sizing\$kit") (Join-Path $keptDir "sizing") --timeout $TimeoutSeconds
            if ($LASTEXITCODE -ne 0) { $resolveProblems += ("the checks of the size kit " + $kit + " did not all pass") }
        }

        Write-Host ""
        foreach ($problem in $resolveProblems) { Write-Host ("FAIL  resolve / " + $problem) -ForegroundColor Red }
        if ($resolveProblems.Count -eq 0) { Write-Host "resolve: the report was carried out and every check passed" }
        else { $resolveOk = $false }
        Write-Host "models and lists: tests/resolve/built   log and calls: tests/artifacts/resolve"
    }
}

# ---- summary ----------------------------------------------------------------

Write-Host ""
if (-not $ranAnything) {
    Write-Host "No suite matched -Suite '$Suite'. Use all, unit, tool, rhino, smoke, regression, ui, run, progress, image or resolve." -ForegroundColor Yellow
    exit 1
}
if ($unitOk -and $toolOk -and $imageOk -and $rhinoOk -and $runOk -and $resolveOk) {
    Write-Host "All requested suites passed." -ForegroundColor Green
    exit 0
}
Write-Host "Some suites failed." -ForegroundColor Red
exit 1
