param([int]$Port = 3000)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

if ($Port -lt 1 -or $Port -gt 65535) { throw 'Port must be between 1 and 65535.' }

& (Join-Path $root 'postgres/start.ps1')
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

& node (Join-Path $root 'postgres/check-connection.mjs')
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$socket = [System.Net.Sockets.TcpClient]::new()
try {
  $socket.Connect('127.0.0.1', $Port)
  throw "Port $Port is in use. Stop the old web server with Ctrl+C, or choose another port: npm run dev:local -- -Port 3002"
} catch [System.Net.Sockets.SocketException] {
  # No web server is listening on this port.
} finally {
  $socket.Dispose()
}

& npm run dev -- -p $Port
exit $LASTEXITCODE
