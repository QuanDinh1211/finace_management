$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$data = Join-Path $root 'data\postgres'
$log = Join-Path $root 'data\postgres.log'
$ctl = 'C:\Program Files\PostgreSQL\16\bin\pg_ctl.exe'
$ready = 'C:\Program Files\PostgreSQL\16\bin\pg_isready.exe'
& $ready -h 127.0.0.1 -p 5433 -t 2 *> $null
if ($LASTEXITCODE -eq 0) {
  Write-Output 'PostgreSQL is already accepting connections on port 5433.'
  exit 0
}
& $ctl -D $data status *> $null
if ($LASTEXITCODE -eq 0) {
  Write-Output 'PostgreSQL is already running.'
  exit 0
}
& $ctl -D $data -l $log -o '-p 5433 -h 127.0.0.1' -w start
if ($LASTEXITCODE -ne 0) { throw 'Could not start PostgreSQL.' }
& $ready -h 127.0.0.1 -p 5433 -t 5
if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL started but is not accepting connections on port 5433.' }
