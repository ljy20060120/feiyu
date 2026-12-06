$ErrorActionPreference = 'Stop'

$adminScript = Join-Path $PSScriptRoot 'start-napcat-admin.ps1'

if (-not (Test-Path -LiteralPath $adminScript)) {
  throw "NapCat 管理脚本不存在：$adminScript"
}

& $adminScript @args
exit $LASTEXITCODE
