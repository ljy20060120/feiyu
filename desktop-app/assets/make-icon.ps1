Add-Type -AssemblyName System.Drawing

$srcPath = (Join-Path  '..\..\小鱼.png')
$assets  = 'D:\QQ大肥鱼\app\assets'
if (-not (Test-Path -LiteralPath $assets)) { New-Item -ItemType Directory -Path $assets -Force | Out-Null }

$src = [System.Drawing.Bitmap]::FromFile($srcPath)
$w = $src.Width; $h = $src.Height
Write-Output "原图: ${w}x${h}"

# --- 1. 找非白区域外框（每 4 像素取样，够用且快）---
$rect = New-Object System.Drawing.Rectangle 0, 0, $w, $h
$data = $src.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$stride = $data.Stride
$buf = New-Object byte[] ($stride * $h)
[System.Runtime.InteropServices.Marshal]::Copy($data.Scan0, $buf, 0, $buf.Length)
$src.UnlockBits($data)

$minX = $w; $minY = $h; $maxX = 0; $maxY = 0
for ($y = 0; $y -lt $h; $y += 4) {
  $row = $y * $stride
  for ($x = 0; $x -lt $w; $x += 4) {
    $i = $row + $x * 4
    $b = $buf[$i]; $g = $buf[$i + 1]; $r = $buf[$i + 2]
    if ($r -lt 245 -or $g -lt 245 -or $b -lt 245) {
      if ($x -lt $minX) { $minX = $x }
      if ($x -gt $maxX) { $maxX = $x }
      if ($y -lt $minY) { $minY = $y }
      if ($y -gt $maxY) { $maxY = $y }
    }
  }
}
Write-Output "内容外框: ($minX,$minY) - ($maxX,$maxY)"

# --- 2. 取正方形裁切区（居中，留 8% 余量）---
$cw = $maxX - $minX; $ch = $maxY - $minY
$side = [Math]::Max($cw, $ch)
$side = [int]($side * 1.12)
if ($side -gt $w) { $side = $w }
if ($side -gt $h) { $side = $h }
$cx = [int](($minX + $maxX) / 2); $cy = [int](($minY + $maxY) / 2)
$sx = $cx - [int]($side / 2); $sy = $cy - [int]($side / 2)
if ($sx -lt 0) { $sx = 0 }; if ($sy -lt 0) { $sy = 0 }
if ($sx + $side -gt $w) { $sx = $w - $side }; if ($sy + $side -gt $h) { $sy = $h - $side }
Write-Output "裁切: ${side}x${side} @ ($sx,$sy)"

# --- 3. 白底转透明 + 按尺寸缩放 ---
$sizes = @(16, 24, 32, 48, 64, 128, 256)
$pngFiles = @{}
foreach ($s in $sizes) {
  $bmp = New-Object System.Drawing.Bitmap $s, $s
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.Clear([System.Drawing.Color]::Transparent)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $dest = New-Object System.Drawing.Rectangle 0, 0, $s, $s
  $srcRect = New-Object System.Drawing.Rectangle $sx, $sy, $side, $side
  # 把接近白色的像素做成透明
  $ia = New-Object System.Drawing.Imaging.ImageAttributes
  $ia.SetColorKey([System.Drawing.Color]::FromArgb(246,246,246), [System.Drawing.Color]::White)
  $g.DrawImage($src, $dest, $sx, $sy, $side, $side, [System.Drawing.GraphicsUnit]::Pixel, $ia)
  $g.Dispose()
  $png = Join-Path $assets ("icon_$s.png")
  $bmp.Save($png, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  $pngFiles[$s] = $png
}

# --- 4. 组装多尺寸 .ico（PNG 压缩条目，Vista+ 支持）---
$icoPath = Join-Path $assets 'xiaoyu.ico'
$ms = New-Object System.IO.MemoryStream
$bw = New-Object System.IO.BinaryWriter($ms)
$count = $sizes.Count
$bw.Write([UInt16]0)      # reserved
$bw.Write([UInt16]1)      # type = icon
$bw.Write([UInt16]$count)
$pngData = @{}
$offset = 6 + 16 * $count
foreach ($s in $sizes) {
  $bytes = [IO.File]::ReadAllBytes($pngFiles[$s])
  $pngData[$s] = $bytes
  $dim = if ($s -ge 256) { 0 } else { $s }
  $bw.Write([Byte]$dim)   # width
  $bw.Write([Byte]$dim)   # height
  $bw.Write([Byte]0)      # colors
  $bw.Write([Byte]0)      # reserved
  $bw.Write([UInt16]1)    # planes
  $bw.Write([UInt16]32)   # bpp
  $bw.Write([UInt32]$bytes.Length)
  $bw.Write([UInt32]$offset)
  $offset += $bytes.Length
}
foreach ($s in $sizes) { $bw.Write($pngData[$s]) }
$bw.Flush()
[IO.File]::WriteAllBytes($icoPath, $ms.ToArray())
$bw.Dispose(); $ms.Dispose()

# --- 5. 覆盖托盘用 tray.png（备份旧图）---
$oldTray = Join-Path $assets 'tray.png'
if (Test-Path -LiteralPath $oldTray) { Copy-Item -LiteralPath $oldTray -Destination (Join-Path $assets 'tray-blue.bak.png') -Force }
Copy-Item -LiteralPath $pngFiles[64] -Destination (Join-Path $assets 'tray.png') -Force

$src.Dispose()

Write-Output ('ico: ' + $icoPath + ' 大小=' + (Get-Item -LiteralPath $icoPath).Length + ' 字节')
foreach ($s in $sizes) { Write-Output ('  ' + $s + 'px -> ' + (Get-Item -LiteralPath $pngFiles[$s]).Length + ' 字节') }
