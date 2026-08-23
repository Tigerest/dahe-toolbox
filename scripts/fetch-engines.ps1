param(
  [string]$Destination = (Join-Path (Split-Path -Parent $PSScriptRoot) 'resources\engines')
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$downloadRoot = Join-Path $projectRoot '.downloads\engines'
$extractRoot = Join-Path $downloadRoot 'extract'

function Get-VerifiedArchive {
  param(
    [string]$Url,
    [string]$Target,
    [string]$Sha256
  )

  if (-not (Test-Path -LiteralPath $Target)) {
    Invoke-WebRequest -Uri $Url -OutFile $Target -UseBasicParsing
  }
  $actual = (Get-FileHash -LiteralPath $Target -Algorithm SHA256).Hash
  if ($actual -ne $Sha256) {
    throw "Archive checksum mismatch for $Target. Expected $Sha256, got $actual."
  }
}

New-Item -ItemType Directory -Force -Path $downloadRoot, $extractRoot, (Join-Path $Destination 'ffmpeg'), (Join-Path $Destination 'mkvtoolnix') | Out-Null

$ffmpegArchive = Join-Path $downloadRoot 'ffmpeg-9.0.1-essentials_build.zip'
Get-VerifiedArchive `
  -Url 'https://www.gyan.dev/ffmpeg/builds/packages/ffmpeg-9.0.1-essentials_build.zip' `
  -Target $ffmpegArchive `
  -Sha256 'FEC81AE03971D9DD4BE3EBE02E263BD2EC1D789483F931BDBA5F5715E65DA2E9'

$ffmpegExtract = Join-Path $extractRoot 'ffmpeg'
if (Test-Path -LiteralPath $ffmpegExtract) { Remove-Item -LiteralPath $ffmpegExtract -Recurse -Force }
Expand-Archive -LiteralPath $ffmpegArchive -DestinationPath $ffmpegExtract -Force
$ffmpegBinary = Get-ChildItem -LiteralPath $ffmpegExtract -Filter 'ffmpeg.exe' -File -Recurse
$ffprobeBinary = Get-ChildItem -LiteralPath $ffmpegExtract -Filter 'ffprobe.exe' -File -Recurse
if ($ffmpegBinary.Count -ne 1 -or $ffprobeBinary.Count -ne 1) { throw 'Could not uniquely locate FFmpeg binaries in the verified archive.' }
Copy-Item -LiteralPath $ffmpegBinary.FullName -Destination (Join-Path $Destination 'ffmpeg\ffmpeg.exe') -Force
Copy-Item -LiteralPath $ffprobeBinary.FullName -Destination (Join-Path $Destination 'ffmpeg\ffprobe.exe') -Force

$mkvArchive = Join-Path $downloadRoot 'mkvtoolnix-64-bit-100.0.7z'
Get-VerifiedArchive `
  -Url 'https://mkvtoolnix.download/windows/releases/100.0/mkvtoolnix-64-bit-100.0.7z' `
  -Target $mkvArchive `
  -Sha256 '061DE38BD10E7E28697B897E0B890B78D6F2EC8D668A9C198600ED45C19672AB'

$mkvExtract = Join-Path $extractRoot 'mkvtoolnix'
if (Test-Path -LiteralPath $mkvExtract) { Remove-Item -LiteralPath $mkvExtract -Recurse -Force }
New-Item -ItemType Directory -Force -Path $mkvExtract | Out-Null
& tar -xf $mkvArchive -C $mkvExtract
if ($LASTEXITCODE -ne 0) { throw "Windows bsdtar could not extract $mkvArchive." }

$mkvHashes = @{
  'mkvmerge.exe' = '74CD5C9756AF9025CD5577FE7602B5638B13B23A455D86152EB44D12D41C4116'
  'mkvextract.exe' = '25BE8171282593B2FE00D1F668DAE9B051F6E32A0F0ADD45C5C454C8C34F94EE'
  'mkvpropedit.exe' = '24F232FB40CBF9525A50F55FA1E840E064658CBD28918B32B50614CDEAF72F90'
  'mkvinfo.exe' = 'BB55D1BC04158924677DAD30576DB751D2402CD02F8EF1DEC4FE95E882CFF4B0'
}
foreach ($name in $mkvHashes.Keys) {
  $matches = Get-ChildItem -LiteralPath $mkvExtract -Filter $name -File -Recurse
  if ($matches.Count -ne 1) { throw "Could not uniquely locate $name in the verified archive." }
  if ((Get-FileHash -LiteralPath $matches.FullName -Algorithm SHA256).Hash -ne $mkvHashes[$name]) {
    throw "Executable checksum mismatch for $name."
  }
  Copy-Item -LiteralPath $matches.FullName -Destination (Join-Path $Destination "mkvtoolnix\$name") -Force
}

$finalHashes = Get-FileHash -Algorithm SHA256 -LiteralPath `
  (Join-Path $Destination 'ffmpeg\ffmpeg.exe'), `
  (Join-Path $Destination 'ffmpeg\ffprobe.exe'), `
  (Join-Path $Destination 'mkvtoolnix\mkvmerge.exe'), `
  (Join-Path $Destination 'mkvtoolnix\mkvextract.exe'), `
  (Join-Path $Destination 'mkvtoolnix\mkvpropedit.exe'), `
  (Join-Path $Destination 'mkvtoolnix\mkvinfo.exe')
$finalHashes | Format-Table -AutoSize
