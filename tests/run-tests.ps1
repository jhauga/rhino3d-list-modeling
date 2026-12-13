<#
.SYNOPSIS
    Runs the List Modeling test suites.

.DESCRIPTION
    Six everyday suites, in the order they should fail in, and two on request:

      unit        xUnit over the syntax layer, no Rhino needed
      tool        the listModeling command line tool, no Rhino and no AI needed
      smoke       the plugin loads, registers and does its headline actions
      regression  fixture geometry against hand worked numbers and golden files
      ui          the panel driven by control id, click and keystroke
      run         listModeling --run builds a list in a Rhino of its own and saves the model
      progress    tests/progress.md against the model in tests/progress.3dm
      image       lists made from the test images by a real AI tool, built in Rhino

    The unit suite runs with dotnet test. The tool suite builds the list checker
    in tools/listCheck and runs node --test in tools/listModeling; it starts no
    AI tool and needs Node.js 20 or later. The others run inside Rhino, which is
    launched with a script that writes tests/artifacts/rhino-report.json. Rhino's
    own exit code says nothing about the results, so this script reads that
    report.

    The run suite calls the command line tool for real: node tools/listModeling
    --run <list> --close, three times. Each call starts a Rhino of its own, has
    the plugin build a list in a new model, saves the model under
    tests/artifacts/list-modeling/run and closes that Rhino again. Two of the
    lists are an example list; the third imports a mesh by a relative path. It
    needs Node.js, the built checker and the built plugin, and no AI tool.

    The progress suite runs only when it is named. Its model is edited by hand
    between releases, so a moved model should not fail the everyday run.

    The image suite runs only when it is named too. It has listModeling make a
    list from each test image with a real AI tool, which needs that tool signed
    in and the network, costs usage, and gives another answer on every run. Each
    list is checked with the parser, and the lists marked for it are then built
    in Rhino and tested. Its reports are in tests/artifacts/list-modeling.

.PARAMETER Suite
    all (default), unit, tool, rhino, smoke, regression, ui, run, progress or
    image. Comma separated values are accepted, for example "unit,ui". rhino is
    smoke, regression, ui and run. Neither all nor rhino includes progress or
    image. On a machine without Node.js, "unit,smoke,regression,ui" is
    everything but the tool suite and the run suite.

.PARAMETER SkipGenerate
    For the image suite: calls no AI tool. The lists an earlier run left are
    checked and built again, which is how a change to the in-Rhino tests is tried
    without paying for new lists.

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
    # Only a request by name runs the progress suite or the image suite.
    if ($name -eq "progress" -or $name -eq "image") { return $false }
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

        # Three lists: the example as it is, whose model is named after the list file, the
        # example with a line that names its model, and a list that imports a mesh by a path
        # that starts at the folder of the list file.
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

        Write-Host ""
        Write-Host ("run: " + $passed + " passed, " + $failed + " failed out of " + $cases.Count)
        Write-Host "models: tests/artifacts/list-modeling/run"
        if ($failed -gt 0) { $runOk = $false }
    }
}

# ---- summary ----------------------------------------------------------------

Write-Host ""
if (-not $ranAnything) {
    Write-Host "No suite matched -Suite '$Suite'. Use all, unit, tool, rhino, smoke, regression, ui, run, progress or image." -ForegroundColor Yellow
    exit 1
}
if ($unitOk -and $toolOk -and $imageOk -and $rhinoOk -and $runOk) {
    Write-Host "All requested suites passed." -ForegroundColor Green
    exit 0
}
Write-Host "Some suites failed." -ForegroundColor Red
exit 1
