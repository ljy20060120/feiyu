param(
  [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'

$root = 'D:\QQ大肥鱼'
$napcatRoot = Join-Path $root 'NapCat\NapCat.52230.Shell'
$napcatApp = Join-Path $napcatRoot 'versions\9.9.33-52230\resources\app\napcat'
$qqPath = Join-Path $napcatRoot 'QQ.exe'
$bootMain = Join-Path $napcatApp 'NapCatWinBootMain.exe'
$hookPath = Join-Path $napcatApp 'NapCatWinBootHook.dll'
$logDir = Join-Path $root 'logs'
$webUiConfigPath = Join-Path $napcatApp 'config\webui.json'
$date = Get-Date -Format 'yyyyMMdd'
$stdoutLog = Join-Path $logDir "napcat-console-$date.log"
$stderrLog = Join-Path $logDir "napcat-console-$date.err.log"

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

function Open-WebUi {
  if (-not (Test-Path -LiteralPath $webUiConfigPath)) { return }
  $webUi = Get-Content -LiteralPath $webUiConfigPath -Raw -Encoding UTF8 | ConvertFrom-Json
  Start-Process "http://127.0.0.1:6099/webui?token=$($webUi.token)"
}

$existingQq = @(
  Get-Process -Name QQ -ErrorAction SilentlyContinue |
    Where-Object {
      try { $_.Path -eq $qqPath } catch { $false }
    }
)
if ($existingQq.Count -gt 0) {
  for ($attempt = 0; $attempt -lt 20; $attempt += 1) {
    if (Test-LocalPort 6099) { break }
    Start-Sleep -Milliseconds 250
  }
  if (Test-LocalPort 6099) {
    Write-Host '[NapCat] 已检测到运行中的实例，不重复启动 QQ。'
    if (-not $NoBrowser) { Open-WebUi }
    exit 0
  }
  throw '检测到 QQ.exe 已在运行，但 NapCat 6099 尚未就绪。请关闭重复 QQ 后重试，避免继续增加内存占用。'
}

New-Item -ItemType Directory -Path $logDir -Force | Out-Null
foreach ($logPath in @($stdoutLog, $stderrLog)) {
  if (Test-Path -LiteralPath $logPath) {
    $size = (Get-Item -LiteralPath $logPath).Length
    if ($size -gt 10MB) {
      $archive = "$logPath.$(Get-Date -Format 'yyyyMMdd-HHmmss').bak"
      Move-Item -LiteralPath $logPath -Destination $archive -Force
    }
  }
}

$env:NAPCAT_PATCH_PACKAGE = Join-Path $napcatApp 'qqnt.json'
$env:NAPCAT_LOAD_PATH = Join-Path $napcatApp 'loadNapCat.js'
$env:NAPCAT_INJECT_PATH = $hookPath
$env:NAPCAT_LAUNCHER_PATH = $bootMain
$env:NAPCAT_MAIN_PATH = Join-Path $napcatApp 'napcat.mjs'
$env:TEMP = Join-Path $root 'runtime\temp'
$env:TMP = $env:TEMP
$env:TMPDIR = $env:TEMP
New-Item -ItemType Directory -Path $env:TEMP -Force | Out-Null

Write-Host '[NapCat] 正在启动隔离的 QQ + NapCat...'
Write-Host "[NapCat] QQ：$qqPath"
Write-Host "[NapCat] 控制台日志：$stdoutLog"

$launcherArguments = @(
  "`"$qqPath`"",
  "`"$hookPath`"",
  '-q',
  $env:BOT_QQ,
  '--no-zygote',
  '--in-process-gpu'
)

$process = Start-Process `
  -FilePath $bootMain `
  -ArgumentList $launcherArguments `
  -WorkingDirectory $napcatApp `
  -RedirectStandardOutput $stdoutLog `
  -RedirectStandardError $stderrLog `
  -WindowStyle Hidden `
  -PassThru

$portReady = $false
for ($attempt = 0; $attempt -lt 120; $attempt += 1) {
  $client = [System.Net.Sockets.TcpClient]::new()
  try {
    $connect = $client.BeginConnect('127.0.0.1', 6099, $null, $null)
    if ($connect.AsyncWaitHandle.WaitOne(350)) {
      $client.EndConnect($connect)
      $portReady = $true
      break
    }
  } catch {
  } finally {
    $client.Dispose()
  }
  Start-Sleep -Milliseconds 750
}

if ($portReady -and -not $NoBrowser -and (Test-Path -LiteralPath $webUiConfigPath)) {
  $webUi = Get-Content -LiteralPath $webUiConfigPath -Raw -Encoding UTF8 | ConvertFrom-Json
  $url = "http://127.0.0.1:6099/webui?token=$($webUi.token)"
  Write-Host '[NapCat] WebUI 已就绪，正在打开登录页面。'
  Start-Process $url
} else {
  Write-Warning 'WebUI 尚未就绪，请查看日志或稍后手动打开 http://127.0.0.1:6099/webui/'
}

Wait-Process -Id $process.Id -ErrorAction SilentlyContinue
$exitCode = if ($null -ne $process.ExitCode) { $process.ExitCode } else { 0 }
Add-Content -LiteralPath $stdoutLog -Encoding UTF8 -Value "[launcher] NapCatWinBootMain exit=$exitCode"
exit $exitCode
