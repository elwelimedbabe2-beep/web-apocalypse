# Used by start.bat: serves the game to this computer only, opens the browser and
# stops by itself once the game has been closed. A launched window keeps a
# request to /__alive open; the browser drops it when the window closes.
# Needs nothing beyond the PowerShell that ships with Windows.
$ErrorActionPreference = 'Stop'
trap { Write-Host "Error: $_"; exit 1 }

$separator = [IO.Path]::DirectorySeparatorChar
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..')).TrimEnd($separator)
$types = @{
    '.html' = 'text/html; charset=utf-8'
    '.js'   = 'text/javascript; charset=utf-8'
    '.css'  = 'text/css; charset=utf-8'
    '.json' = 'application/json; charset=utf-8'
    '.svg'  = 'image/svg+xml'
    '.png'  = 'image/png'
}

function Test-GameRunning($url) {
    try {
        $page = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 3
        return $page.Content -like '*<title>WEB APOCALYPSE</title>*'
    } catch {
        return $false
    }
}

# Seconds without a game window before the server stops.
$firstWindowWait = 90  # time for the browser to open
$closedWait = 6        # long enough to reload the page

function Test-LauncherServer($url) {
    try {
        $reply = Invoke-WebRequest -Uri ($url + '__expect') -UseBasicParsing -TimeoutSec 3
        return "$($reply.Content)" -eq 'web-apocalypse'
    } catch {
        return $false
    }
}

function Send-Text($response, [string]$text) {
    $bytes = [Text.Encoding]::ASCII.GetBytes($text)
    $response.OutputStream.Write($bytes, 0, $bytes.Length)
    $response.OutputStream.Flush()
}

function Send-File($context) {
    $response = $context.Response
    $path = [Uri]::UnescapeDataString($context.Request.Url.AbsolutePath).TrimStart('/')
    if ($path -eq '') { $path = 'index.html' }
    $file = [IO.Path]::GetFullPath((Join-Path $root $path))
    # Never serve anything outside the game folder.
    $inside = $file.StartsWith($root + $separator, [StringComparison]::OrdinalIgnoreCase)
    if (-not $inside -or -not [IO.File]::Exists($file)) {
        $response.StatusCode = 404
        $response.Close()
        return
    }
    $type = $types[[IO.Path]::GetExtension($file).ToLowerInvariant()]
    if (-not $type) { $type = 'application/octet-stream' }
    $bytes = [IO.File]::ReadAllBytes($file)
    $response.ContentType = $type
    $response.Headers.Add('Cache-Control', 'no-cache')
    $response.ContentLength64 = $bytes.Length
    if ($context.Request.HttpMethod -ne 'HEAD') {
        $response.OutputStream.Write($bytes, 0, $bytes.Length)
    }
    $response.Close()
}

# Take the first free port, or reuse a copy of the game that is already running.
$busy = [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() |
    ForEach-Object { $_.Port }
$listener = $null
foreach ($port in 8000..8020) {
    $url = "http://localhost:$port/"
    if ($busy -notcontains $port) {
        $candidate = New-Object Net.HttpListener
        $candidate.Prefixes.Add($url)
        try {
            $candidate.Start()
            $listener = $candidate
            break
        } catch {
            # Another program holds the port: try it below, then move on.
        }
    }
    if (Test-GameRunning $url) {
        Write-Host "The game is already running at $url"
        # A launcher server is told to expect the new window.
        if (Test-LauncherServer $url) { Start-Process ($url + '?launcher') } else { Start-Process $url }
        exit 0
    }
}
if (-not $listener) {
    Write-Host 'No free port between 8000 and 8020.'
    exit 1
}

Write-Host "WEB APOCALYPSE is running at $url"
Write-Host 'Keep this window open while playing. The server stops a few seconds after'
Write-Host 'you close the game; closing this window or pressing Ctrl+C also stops it.'
Start-Process ($url + '?launcher')

$windows = New-Object Collections.ArrayList
$clock = [Diagnostics.Stopwatch]::StartNew()
# Seconds on $clock. Kept apart: noticing a closed window must not cancel an
# expected one.
$expectedUntil = [double]$firstWindowWait
$reloadUntil = [double]0
$nextPulse = 0
try {
    $pending = $listener.GetContextAsync()
    while ($windows.Count -gt 0 -or $clock.Elapsed.TotalSeconds -lt [Math]::Max($expectedUntil, $reloadUntil)) {
        # Waiting in short steps keeps Ctrl+C responsive.
        if ($pending.Wait(250)) {
            $context = $pending.Result
            $pending = $listener.GetContextAsync()
            try {
                $response = $context.Response
                switch ($context.Request.Url.AbsolutePath) {
                    '/__alive' {
                        $response.ContentType = 'text/event-stream'
                        $response.Headers.Add('Cache-Control', 'no-store')
                        $response.SendChunked = $true
                        Send-Text $response "retry: 1000`n`n"
                        [void]$windows.Add($response)
                        $expectedUntil = [double]0
                    }
                    '/__expect' {
                        $expectedUntil = $clock.Elapsed.TotalSeconds + $firstWindowWait
                        $response.ContentType = 'text/plain'
                        Send-Text $response 'web-apocalypse'
                        $response.Close()
                    }
                    default { Send-File $context }
                }
            } catch {
                # A browser that cancels a request must not stop the server.
                try { $context.Response.Abort() } catch { }
            }
        }
        # Once a second, writing to a closed window fails: that window is gone.
        if ($clock.Elapsed.TotalSeconds -ge $nextPulse) {
            $nextPulse = $clock.Elapsed.TotalSeconds + 1
            foreach ($window in @($windows)) {
                try {
                    Send-Text $window ":`n`n"
                } catch {
                    $windows.Remove($window)
                    try { $window.Abort() } catch { }
                    if ($windows.Count -eq 0) { $reloadUntil = $clock.Elapsed.TotalSeconds + $closedWait }
                }
            }
        }
    }
    Write-Host 'The game was closed and the server has stopped.'
} finally {
    $listener.Stop()
}
