$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$port = 5173
$node = 'C:\Program Files\nodejs\node.exe'
$vite = 'node_modules\vite\bin\vite.js'
Set-Location -LiteralPath $repo

$logDir = Join-Path $env:LOCALAPPDATA 'SelfishGenes'
try {
    New-Item -ItemType Directory -Force -Path $logDir -ErrorAction Stop | Out-Null
} catch {
    # Fallback for confined contexts where LOCALAPPDATA is not writable.
    $logDir = Join-Path $repo '.dev-server'
    New-Item -ItemType Directory -Force -Path $logDir | Out-Null
}
$logFile = Join-Path $logDir 'dev-server.log'
$stdoutLog = Join-Path $logDir 'dev-server.stdout.log'
$stderrLog = Join-Path $logDir 'dev-server.stderr.log'

# Only one watcher may run in this Windows session. If it dies, Windows
# releases the mutex so the Startup shortcut can start a fresh watcher.
$mutex = New-Object System.Threading.Mutex($false, 'Local\SelfishGenesDevServerWatch')
$ownsMutex = $false
try {
    $ownsMutex = $mutex.WaitOne(0)
} catch [System.Threading.AbandonedMutexException] {
    $ownsMutex = $true
}
if (-not $ownsMutex) { exit 0 }

function Test-LocalDevPort {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $pending = $client.BeginConnect('127.0.0.1', $port, $null, $null)
        if (-not $pending.AsyncWaitHandle.WaitOne(250)) { return $false }
        $client.EndConnect($pending)
        return $true
    } catch {
        return $false
    } finally {
        $client.Close()
    }
}

if (-not (Test-Path -LiteralPath $node)) {
    Add-Content -LiteralPath $logFile -Value "$(Get-Date -Format o) Node was not found at $node"
    exit 1
}

while ($true) {
    if (Test-LocalDevPort) {
        Start-Sleep -Seconds 10
        continue
    }

    Add-Content -LiteralPath $logFile -Value "$(Get-Date -Format o) Starting Vite at http://127.0.0.1:$port"
    $process = Start-Process `
        -FilePath $node `
        -ArgumentList @($vite, '--host', '127.0.0.1', '--port', "$port", '--strictPort') `
        -WorkingDirectory $repo `
        -WindowStyle Hidden `
        -RedirectStandardOutput $stdoutLog `
        -RedirectStandardError $stderrLog `
        -PassThru
    $process.WaitForExit()
    Add-Content -LiteralPath $logFile -Value "$(Get-Date -Format o) Vite exited with code $($process.ExitCode); restarting."
    Start-Sleep -Seconds 2
}
