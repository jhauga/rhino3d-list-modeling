<#
.SYNOPSIS
    Runs the List Modeling test suites.

.DESCRIPTION
    Five everyday suites, in the order they should fail in, and two on request:

      unit        xUnit over the syntax layer, no Rhino needed
      tool        the listFromImage command line tool, no Rhino and no AI needed
      smoke       the plugin loads, registers and does its headline actions
      regression  fixture geometry against hand worked numbers and golden files
      ui          the panel driven by control id, click and keystroke
      progress    tests/progress.md against the model in tests/progress.3dm
      image       lists made from the test images by a real AI tool, built in Rhino

    The unit suite runs with dotnet test. The tool suite builds the list checker
    in tools/listCheck and runs node --test in tools/listFromImage; it starts no
    AI tool and needs Node.js 20 or later. The others run inside Rhino, which is
    launched with a script that writes tests/artifacts/rhino-report.json. Rhino's
    own exit code says nothing about the results, so this script reads that
    report.

    The progress suite runs only when it is named. Its model is edited by hand
    between releases, so a moved model should not fail the everyday run.

    The image suite runs only when it is named too. It has listFromImage make a
    list from each test image with a real AI tool, which needs that tool signed
    in and the network, costs usage, and gives another answer on every run. Each
    list is checked with the parser, and the lists marked for it are then built
    in Rhino and tested. Its reports are in tests/artifacts/list-from-image.

.PARAMETER Suite
    all (default), unit, tool, rhino, smoke, regression, ui, progress or image.
    Comma separated values are accepted, for example "unit,ui". Neither all nor
    rhino includes progress or image. On a machine without Node.js, "unit,rhino"
    is everything but the tool suite.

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
$toolDir = Join-Path $root "tools\listFromImage"
$toolLog = Join-Path $artifacts "tool-tests.log"
$liveRunner = Join-Path $toolDir "test\live\run-live.mjs"
$imageCases = Join-Path $artifacts "list-from-image\cases.json"
$binDir = Join-Path $root "src\ListModeling\bin\Release\net8.0"

$requested = @()
foreach ($name in $Suite.Split(",")) { $requested += $name.Trim().ToLower() }

function Wants([string] $name) {
    if ($requested -contains $name) { return $true }
    # Only a request by name runs the progress suite or the image suite.
    if ($name -eq "progress" -or $name -eq "image") { return $false }
    if ($requested -contains "all") { return $true }
    if ($requested -contains "rhino") {
        if ($name -eq "smoke" -or $name -eq "regression" -or $name -eq "ui") { return $true }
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

# ---- summary ----------------------------------------------------------------

Write-Host ""
if (-not $ranAnything) {
    Write-Host "No suite matched -Suite '$Suite'. Use all, unit, tool, rhino, smoke, regression, ui, progress or image." -ForegroundColor Yellow
    exit 1
}
if ($unitOk -and $toolOk -and $imageOk -and $rhinoOk) {
    Write-Host "All requested suites passed." -ForegroundColor Green
    exit 0
}
Write-Host "Some suites failed." -ForegroundColor Red
exit 1
