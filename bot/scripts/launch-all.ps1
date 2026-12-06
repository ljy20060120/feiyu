$ErrorActionPreference = 'Stop'

$root = 'D:\QQ大肥鱼'
$projectDir = Join-Path $root 'codex-qq-bot'
$logDir = Join-Path $root 'logs'
$tempDir = Join-Path $root 'runtime\temp'
$date = Get-Date -Format 'yyyyMMdd'
$launcherLog = Join-Path $logDir "launcher-$date.log"
$bridgeLog = Join-Path $logDir "bridge-console-$date.log"
$bridgeErrorLog = Join-Path $logDir "bridge-console-$date.err.log"
$napcatLauncherLog = Join-Path $logDir "napcat-launcher-$date.log"
$napcatLauncherErrorLog = Join-Path $logDir "napcat-launcher-$date.err.log"
$webUiConfigPath = Join-Path $root 'NapCat\NapCat.52230.Shell\versions\9.9.33-52230\resources\app\napcat\config\webui.json'
$localEnvPath = Join-Path $projectDir 'config\local.env'

New-Item -ItemType Directory -Path $logDir, $tempDir -Force | Out-Null
$env:TEMP = $tempDir
$env:TMP = $tempDir
$env:TMPDIR = $tempDir
$env:NCC_RESOURCE_PROFILE = 'low'

function Write-LauncherLog([string]$message) {
  $line = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $message"
  Add-Content -LiteralPath $launcherLog -Value $line -Encoding UTF8
}

function Test-LocalPort([int]$port) {
  $client = [System.Net.Sockets.TcpClient]::new()
  try {
    $connect = $client.BeginConnect('127.0.0.1', $port, $null, $null)
    if (-not $connect.AsyncWaitHandle.WaitOne(300)) { return $false }
    $client.EndConnect($connect)
    return $true
  } catch {
    return $false
  } finally {
    $client.Dispose()
  }
}

function Wait-LocalPort([int]$port, [int]$seconds) {
  for ($attempt = 0; $attempt -lt $seconds * 2; $attempt += 1) {
    if (Test-LocalPort $port) { return $true }
    Start-Sleep -Milliseconds 500
  }
  return $false
}

Write-LauncherLog '一键启动开始'

if (-not (Test-LocalPort 3789)) {
  Write-LauncherLog '桥服务未运行，正在启动'
  Start-Process `
    -FilePath (Get-Command node).Source `
    -ArgumentList @('--max-old-space-size=256', 'scripts\ncc.mjs', 'start') `
    -WorkingDirectory $projectDir `
    -RedirectStandardOutput $bridgeLog `
    -RedirectStandardError $bridgeErrorLog `
    -WindowStyle Hidden | Out-Null
} else {
  Write-LauncherLog '桥服务已运行'
}

if (-not (Wait-LocalPort 3789 60)) {
  Write-LauncherLog '桥服务启动超时'
  throw "桥服务启动超时，请查看 $bridgeLog"
}

if (-not (Test-LocalPort 6099)) {
  Write-LauncherLog 'NapCat 未运行，正在启动'
  Start-Process `
    -FilePath 'powershell.exe' `
    -ArgumentList @(
      '-NoProfile',
      '-ExecutionPolicy', 'Bypass',
      '-File', (Join-Path $projectDir 'scripts\start-napcat.ps1'),
      '-NoBrowser'
    ) `
    -WorkingDirectory $projectDir `
    -RedirectStandardOutput $napcatLauncherLog `
    -RedirectStandardError $napcatLauncherErrorLog `
    -WindowStyle Hidden | Out-Null
} else {
  Write-LauncherLog 'NapCat 已运行'
}

if (-not (Wait-LocalPort 6099 90)) {
  Write-LauncherLog 'NapCat 启动超时'
  throw "NapCat 启动超时，请查看 $napcatLauncherLog 和 $napcatLauncherErrorLog"
}

if (Test-Path -LiteralPath $webUiConfigPath) {
  $webUi = Get-Content -LiteralPath $webUiConfigPath -Raw -Encoding UTF8 | ConvertFrom-Json
  if ($env:XIAOYU_MANAGED_PAGES -ne '1') { Start-Process "http://127.0.0.1:6099/webui?token=$($webUi.token)" }
}
if ($env:XIAOYU_MANAGED_PAGES -ne '1') { Start-Process 'http://127.0.0.1:3789/' }

$token = $null
$envLine = Get-Content -LiteralPath $localEnvPath -Encoding UTF8 |
  Where-Object { $_ -match '^ONEBOT_ACCESS_TOKEN=' } |
  Select-Object -First 1
if ($envLine) {
  $token = ($envLine -split '=', 2)[1]
}

if ($token) {
  for ($attempt = 0; $attempt -lt 300; $attempt += 1) {
    try {
      $login = Invoke-RestMethod `
        -Uri 'http://127.0.0.1:3000/get_login_info' `
        -Headers @{ Authorization = "Bearer $token" } `
        -TimeoutSec 3
      if ($login.status -eq 'ok') {
        $channelBody = @{ channel = 'qq'; enabled = $true } | ConvertTo-Json
        Invoke-WebRequest `
          -UseBasicParsing `
          -Method Post `
          -Uri 'http://127.0.0.1:3789/api/channel' `
          -ContentType 'application/json' `
          -Body $channelBody `
          -TimeoutSec 5 | Out-Null
        Write-LauncherLog "QQ 已登录，通道已启用，账号=$($login.data.user_id)"
        break
      }
    } catch {
    }
    Start-Sleep -Seconds 2
  }
}

& (Get-Command node).Source (Join-Path $projectDir 'scripts\write-secret-doc.mjs') | Out-Null
Write-LauncherLog '一键启动完成'
