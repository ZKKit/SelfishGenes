[CmdletBinding()]
param(
    [ValidateRange(1, 1000000)]
    [int]$Games = 64,

    # Optional overrides. Zero keeps the config value (160 steps; 120 iterations).
    [ValidateRange(0, 1000000)]
    [int]$Steps = 0,

    [ValidateRange(0, 100000)]
    [int]$Simulations = 0,

    [ValidateRange(0, 1000000)]
    [int]$Iterations = 0,

    [ValidateRange(0.01, 100000)]
    [double]$MaxHours = 12,

    [string]$RunDir = 'training\runs\az_15x15_cpu_v1',

    [switch]$NoEval
)

$ErrorActionPreference = 'Stop'
$repo = $PSScriptRoot
Set-Location -LiteralPath $repo

$python = Join-Path $repo '.venv\Scripts\python.exe'
$config = Join-Path $repo 'training\configs\az_15x15_cpu_v1.json'
if ([IO.Path]::IsPathRooted($RunDir)) {
    $resolvedRun = $RunDir
} else {
    $resolvedRun = Join-Path $repo $RunDir
}
$latest = Join-Path $resolvedRun 'latest.pt'

if (-not (Test-Path -LiteralPath $python)) {
    throw "Python environment not found at $python"
}
if (-not (Test-Path -LiteralPath $config)) {
    throw "Training config not found at $config"
}

$trainArgs = @(
    '-m', 'training.selfishgenes.train',
    '--config', $config,
    '--run-dir', $resolvedRun,
    '--games', "$Games",
    '--max-hours', "$MaxHours",
    '--progress'
)

if ($Steps -gt 0) {
    $trainArgs += @('--steps', "$Steps")
}
if ($Simulations -gt 0) {
    $trainArgs += @('--simulations', "$Simulations")
}
if ($Iterations -gt 0) {
    $trainArgs += @('--iterations', "$Iterations")
}

if (Test-Path -LiteralPath $latest) {
    Write-Host "Resuming from $latest"
    $trainArgs += @('--resume', $latest)
} else {
    Write-Host "Starting a fresh run in $resolvedRun"
}
if ($NoEval) {
    $trainArgs += '--no-eval'
}

& $python @trainArgs
exit $LASTEXITCODE
