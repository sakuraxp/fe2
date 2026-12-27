#requires -Version 5.1
param([string]$Rom = (Join-Path $PSScriptRoot 'fe2.nes'))
$ErrorActionPreference = 'Stop'
$expected = '2153ae9a7b1c63e8d4d83a807f1c8c1f482f7293'
function Read-Source([string]$file) {
    [IO.File]::ReadAllText((Join-Path $PSScriptRoot $file)).Replace("`r","")
}
function Convert-Banks([byte[]]$data, [int]$language) {
    $lines = [Text.StringBuilder]::new()
    $lengths = $rules.lengths
    $defaults = $rules.defaults
    $templates = $rules.templates
    for ($bank = 0; $bank -lt 16; $bank++) {
        $plan = $rules.paths[$language][$bank]
        [void]$lines.Append("{const b=routines[$bank];`n")
        $overrides = @{}
        foreach ($row in $plan.fix) { $overrides[[int]$row[0]] = $row[1] }
        $base = if ($bank -eq 15) {49152} else {32768}
        foreach ($run in $plan.runs) {
            $i = [int]$run[0]
            while ($i -lt $run[1]) {
                $p = 16 + $bank * 16384 + $i
                $op = $data[$p]
                $size = [int]$lengths[$op]
                $key = $defaults[$op]
                if ($overrides.ContainsKey($i)) { $key = $overrides[$i] }
                if (!$size -or $key -lt 0 -or ($i+$size) -gt $run[1]) { throw "Unexpected instruction at $p" }
                $pc = $base + $i
                $end = $pc + $size
                $arg = [int]$data[$p+1]
                $dest = $end + ($arg -bxor 128) - 128
                if ($size -eq 3) { $arg += 256 * $data[$p+2] }
                $pair = $end + 2 + ($data[$p+$size+1] -bxor 128) - 128
                # Expand the same JS templates as init.py and strip compiled instructions.
                $line = $templates[$key] -f $i,$end,$arg,$dest,($end-1),($end+2),($end+3),$pair,$pc
                [void]$lines.Append($line).Append("`n")
                if (!$language) { [Array]::Clear($resources,$p,$size) }
                $i += $size
            }
        }
        [void]$lines.Append("}`n")
    }
    $lines.ToString().TrimEnd()
}
if (!(Test-Path -LiteralPath $Rom -PathType Leaf)) { throw "Missing ROM: $Rom" }
$original = [IO.File]::ReadAllBytes((Resolve-Path -LiteralPath $Rom).ProviderPath)
$sha = [Security.Cryptography.SHA1]::Create()
try { $digest = [BitConverter]::ToString($sha.ComputeHash($original)).Replace('-','') }
finally { $sha.Dispose() }
if ($digest -ne $expected) { throw "Wrong Japanese ROM. Expected SHA-1 $expected" }
$rules = Read-Source 'PC/rules.json' | ConvertFrom-Json
$bundled = Test-Path -LiteralPath (Join-Path $PSScriptRoot 'zh-CN.json') -PathType Leaf
$pack = if ($bundled) { (Read-Source 'zh-CN.json').Trim() } else { '{"names":[],"blocks":[]}' }
$localized = $original.Clone()
foreach ($block in ($pack | ConvertFrom-Json).blocks) {
    [Convert]::FromBase64String($block[1]).CopyTo($localized,[int]$block[0])
}
$resources = $original.Clone()
[Array]::Clear($resources,0,16)
$banks = Convert-Banks $original 0
$layout = if ($bundled) { Convert-Banks $localized 1 } else { '' }
$parts = @(
    'const routines=Array.from({length:16},()=>new Array(16384));'
    $banks
    'const resources=Uint8Array.from(atob("' + [Convert]::ToBase64String($resources) + '"),c=>c.charCodeAt(0));'
    $rules.entry
    Read-Source 'PC/state.js'
    $rules.state
    Read-Source 'PC/sound.js'
    Read-Source 'PC/display.js'
    Read-Source 'PC/machine.js'
    'function useChineseLayout(){'
    $layout
    '}'
    'const chinesePack=' + $pack + ';'
    'const storyData=' + $rules.story + ';'
    foreach ($name in 'localize','menu','tactics','debug-pad','original','controls') {
        Read-Source "PC/$name.js"
    }
    'bootOriginal()'
)
$html = (Read-Source 'PC/page.html').Replace('/*GAME*/',($parts -join "`n"))
$file = Join-Path $PSScriptRoot 'game.html'
[IO.File]::WriteAllText("$file.tmp",$html,[Text.UTF8Encoding]::new($false))
if ([IO.File]::Exists($file)) { [IO.File]::Replace("$file.tmp",$file,[NullString]::Value) }
else { [IO.File]::Move("$file.tmp",$file) }
Write-Host "Ready: $file"
