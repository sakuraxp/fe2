# Rasterize the localization's LOGFONT through Windows GDI without opening a window.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
$request = [Console]::In.ReadToEnd() | ConvertFrom-Json
$fontName = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($request.family))
$chars = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($request.chars))
$size = [int]$request.size
$font = [Drawing.Font]::new($fontName, $size, [Drawing.FontStyle]::Regular, [Drawing.GraphicsUnit]::Pixel)
$bitmap = [Drawing.Bitmap]::new($size,$size)
$graphics = [Drawing.Graphics]::FromImage($bitmap)
$graphics.TextRenderingHint = [Drawing.Text.TextRenderingHint]::SingleBitPerPixelGridFit
$flags = [Windows.Forms.TextFormatFlags]'NoPadding,NoPrefix,SingleLine'
$bounds = [Drawing.Rectangle]::new(0,0,$size,$size)
$output = [IO.MemoryStream]::new()
try {
 foreach ($ch in $chars.ToCharArray()) {
  $graphics.Clear([Drawing.Color]::Black)
  if ($ch -ne ' ') {
   [Windows.Forms.TextRenderer]::DrawText($graphics,[string]$ch,$font,$bounds,[Drawing.Color]::White,[Drawing.Color]::Black,$flags)
  }
  for ($y=0;$y -lt $size;$y++) {
   $bits=0
   for ($x=0;$x -lt $size;$x++) {
    if ($bitmap.GetPixel($x,$y).G -ge 128) { $bits=$bits -bor (1 -shl $x) }
   }
   $output.WriteByte($bits -band 255)
   $output.WriteByte($bits -shr 8)
  }
 }
 [Console]::Write([Convert]::ToBase64String($output.ToArray()))
} finally {
 $output.Dispose()
 $graphics.Dispose()
 $bitmap.Dispose()
 $font.Dispose()
}
