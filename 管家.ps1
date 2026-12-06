param(
  [ValidateSet('menu','start','startfull','hubstart','hubstop','stopall','status')]
  [string]$Action = 'menu',
  [int]$Minutes = 0
)

$ErrorActionPreference = 'Continue'
$root      = 'D:\QQ大肥鱼'
$hubDir    = Join-Path $root 'codex-qq-bot'
$settingsP = Join-Path $hubDir 'data\settings.json'
$localEnv  = Join-Path $hubDir 'config\local.env'
$bakDir    = Join-Path $root '备份'
$napcatBat = Join-Path $root '启动NapCat.bat'
$hubBat    = Join-Path $root '启动.bat'

function C([string]$t, [string]$c = 'Gray') { Write-Host $t -ForegroundColor $c }

function Get-HubProcId {
  $conn = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
    Where-Object { $_.LocalPort -eq 3789 } | Select-Object -First 1
  if ($conn) { return [int]$conn.OwningProcess }
  return 0
}

function Test-NapCatRunning {
  $p = Get-Process -Name 'QQ' -ErrorAction SilentlyContinue |
    Where-Object { try { $_.Path -like (Join-Path $root 'NapCat\*') } catch { $false } }
  if ($p) { return $true }
  return $false
}

function Get-OneBotToken {
  if (-not (Test-Path -LiteralPath $localEnv)) { return '' }
  $m = Select-String -LiteralPath $localEnv -Pattern '^ONEBOT_ACCESS_TOKEN=' -Encoding utf8 | Select-Object -First 1
  if (-not $m) { return '' }
  return ($m.Line -replace '^ONEBOT_ACCESS_TOKEN=','').Trim()
}

function Get-LoginInfo {
  $t = Get-OneBotToken
  if (-not $t) { return $null }
  try {
    return (Invoke-RestMethod -Uri ("http://127.0.0.1:3000/get_login_info?access_token=" + $t) -Headers @{ Authorization = ("Bearer " + $t) } -TimeoutSec 4)
  } catch { return $null }
}

function Get-SettingValue([string]$path) {
  if (-not (Test-Path -LiteralPath $settingsP)) { return '未知' }
  try {
    $j = Get-Content -LiteralPath $settingsP -Raw -Encoding utf8 | ConvertFrom-Json
    return $j.$path
  } catch { return '读取失败' }
}

function Get-ProactiveFlag {
  try {
    $j = Get-Content -LiteralPath $settingsP -Raw -Encoding utf8 | ConvertFrom-Json
    if ($j.qq.proactive.enabled) { return '开' }
    return '关'
  } catch { return '读取失败' }
}

function Get-ModelName {
  try {
    $j = Get-Content -LiteralPath $settingsP -Raw -Encoding utf8 | ConvertFrom-Json
    return $j.ai.model
  } catch { return '未知' }
}

function Set-ProactiveFlag([bool]$on) {
  $hubProcId = Get-HubProcId
  if ($hubProcId -ne 0) {
    C '  Hub 正在运行，此时改配置文件会被内存回写覆盖，请先挂机再改。' 'Yellow'
    return $false
  }
  if (-not (Test-Path -LiteralPath $bakDir)) { New-Item -ItemType Directory -Path $bakDir -Force | Out-Null }
  $bak = Join-Path $bakDir ('settings.json.' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.bak')
  Copy-Item -LiteralPath $settingsP -Destination $bak -Force
  $j = Get-Content -LiteralPath $settingsP -Raw -Encoding utf8 | ConvertFrom-Json
  $j.qq.proactive.enabled = $on
  $j.updatedAt = (Get-Date).ToString('o')
  $json = $j | ConvertTo-Json -Depth 12
  [IO.File]::WriteAllText($settingsP, $json, (New-Object Text.UTF8Encoding($false)))
  if ($on) { C '  主动接话：已开启（会定期跑判定，费 token）' 'Green' }
  else     { C '  主动接话：已关闭（没人说话时不再自动判定）' 'Green' }
  C ('  改前备份：' + $bak)
  return $true
}

function Start-NapCatIfNeeded {
  if (Test-NapCatRunning) { C '  NapCat 已在运行，跳过。'; return $true }
  C '  正在启动 NapCat（首次要扫码，用你的机器人QQ号扫）...'
  Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', $napcatBat -WorkingDirectory $root -WindowStyle Hidden
  for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Milliseconds 1000
    if (Test-NapCatRunning) { break }
  }
  if (Test-NapCatRunning) { C '  NapCat 已启动。' 'Green'; return $true }
  C '  NapCat 没起来，看 D:\QQ大肥鱼\logs。' 'Yellow'
  return $false
}

function Start-HubService {
  if ((Get-HubProcId) -ne 0) { C '  Hub 已在运行。'; return }
  C '  正在启动 Bridge（Hub）...'
  Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', $hubBat -WorkingDirectory $root -WindowStyle Hidden
  for ($i = 0; $i -lt 90; $i++) {
    Start-Sleep -Milliseconds 1000
    if ((Get-HubProcId) -ne 0) { break }
  }
  if ((Get-HubProcId) -ne 0) { C '  Hub 已启动：http://127.0.0.1:3789' 'Green' }
  else { C '  Hub 没起来，看 D:\QQ大肥鱼\codex-qq-bot\runtime\logs\hub.jsonl' 'Yellow' }
}

function Stop-HubService {
  $hubProcId = Get-HubProcId
  if ($hubProcId -eq 0) { C '  Hub 本来就没运行。'; return }
  Stop-Process -Id $hubProcId -Force -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 2
  C '  Hub 已停（QQ 仍在线，token 消耗归零，可一键恢复）' 'Green'
}

function Stop-Everything {
  Stop-HubService
  $procs = @()
  foreach ($name in @('QQ','NapCatWinBootMain')) {
    $p = Get-Process -Name $name -ErrorAction SilentlyContinue |
      Where-Object { try { $_.Path -like (Join-Path $root 'NapCat\*') } catch { $false } }
    if ($p) { $procs += $p }
  }
  foreach ($p in $procs) {
    try { Stop-Process -Id $p.Id -Force -ErrorAction Stop; C ('  已结束 ' + $p.ProcessName + ' PID=' + $p.Id) }
    catch { C ('  结束失败 PID=' + $p.Id + '：' + $_.Exception.Message) 'Yellow' }
  }
  Start-Sleep -Seconds 2
  C '  全部服务已下线。' 'Green'
}

function Schedule-HubStop([int]$mins) {
  if ($mins -le 0) { return }
  $cmd = 'Start-Sleep -Seconds ' + ($mins * 60) + '; & ''' + $PSCommandPath + ''' -Action hubstop'
  Start-Process -FilePath 'powershell.exe' -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-Command',$cmd -WindowStyle Hidden
  C ('  已设定：' + $mins + ' 分钟后自动挂机（只停 Hub，QQ 保持在线）') 'Green'
}

function Show-Status {
  C ''
  C '---------------- 大肥鱼 状态 ----------------' 'Cyan'
  $hubProcId = Get-HubProcId
  if ($hubProcId -ne 0) {
    $p = Get-Process -Id $hubProcId -ErrorAction SilentlyContinue
    $up = '-'
    if ($p) { $up = ((Get-Date) - $p.StartTime).ToString('hh\:mm\:ss') }
    C ('  Hub      : 运行中 (PID ' + $hubProcId + '，已跑 ' + $up + ')') 'Green'
  } else {
    C '  Hub      : 未运行（token 消耗为 0）' 'Yellow'
  }
  if (Test-NapCatRunning) { C '  QQ/NapCat : 运行中' 'Green' } else { C '  QQ/NapCat : 未运行' 'Yellow' }
  $info = Get-LoginInfo
  if ($info -and $info.data) { C ('  登录账号 : ' + $info.data.user_id + ' (' + $info.data.nickname + ')') 'Green' }
  elseif (Test-NapCatRunning) { C '  登录账号 : 未登录 / 等扫码中' 'Yellow' }
  else { C '  登录账号 : -' }
  C ('  主动接话 : ' + (Get-ProactiveFlag))
  C ('  模型     : ' + (Get-ModelName))
  C '--------------------------------------------' 'Cyan'
}

function Show-Menu {
  C ''
  C '============================================' 'Cyan'
  C '              大肥鱼 管家' 'Cyan'
  C '============================================' 'Cyan'
  C '  1  上线（省 Token：关主动接话）'
  C '  2  上线（完整：开主动接话）'
  C '  3  挂机（停 Hub，QQ 在线，零消耗）'
  C '  4  全部下线（Hub + QQ 都停）'
  C '  5  上线 + 定时挂机'
  C '  6  查看状态'
  C '  0  退出'
  C ''
}

if ($Action -eq 'status')  { Show-Status; exit 0 }
if ($Action -eq 'hubstop') { Stop-HubService; exit 0 }
if ($Action -eq 'hubstart'){ Start-HubService; exit 0 }
if ($Action -eq 'stopall') { Stop-Everything; exit 0 }
if ($Action -eq 'start') {
  if (Set-ProactiveFlag $false) { Start-NapCatIfNeeded | Out-Null; Start-HubService }
  Schedule-HubStop $Minutes
  exit 0
}
if ($Action -eq 'startfull') {
  if (Set-ProactiveFlag $true) { Start-NapCatIfNeeded | Out-Null; Start-HubService }
  Schedule-HubStop $Minutes
  exit 0
}

while ($true) {
  Show-Menu
  $k = Read-Host '  选择'
  if ($k -eq '0') { break }
  switch ($k) {
    '1' { if (Set-ProactiveFlag $false) { Start-NapCatIfNeeded | Out-Null; Start-HubService }; Show-Status }
    '2' { if (Set-ProactiveFlag $true)  { Start-NapCatIfNeeded | Out-Null; Start-HubService }; Show-Status }
    '3' { Stop-HubService }
    '4' { Stop-Everything }
    '5' {
      $m = Read-Host '  多少分钟后自动挂机（回车默认 60）'
      if ([string]::IsNullOrWhiteSpace($m)) { $m = '60' }
      if (Set-ProactiveFlag $false) { Start-NapCatIfNeeded | Out-Null; Start-HubService }
      Schedule-HubStop ([int]$m)
      Show-Status
    }
    '6' { Show-Status }
    default { C '  没有这个选项。' 'Yellow' }
  }
}