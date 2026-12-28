param(
  [string]$Destination = (Join-Path (Split-Path -Parent $PSScriptRoot) 'resources\engines')
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$downloadRoot = Join-Path $projectRoot '.downloads\engines'
$extractRoot = Join-Path $downloadRoot 'extract'

# The copies in System32 are named explicitly: started from Git Bash, `tar` would be GNU tar,
# which cannot read 7z, and Git's curl reports success when only some downloads failed.
$curl = Join-Path $env:SystemRoot 'System32\curl.exe'
$tar = Join-Path $env:SystemRoot 'System32\tar.exe'

# Every archive is pinned by SHA-256, so the host only has to be reliable, not trusted.
# gyan.dev deletes superseded builds; the publisher keeps each release on GitHub.
$archives = @(
  @{
    Url = 'https://github.com/GyanD/codexffmpeg/releases/download/9.0.1/ffmpeg-9.0.1-essentials_build.zip'
    Target = Join-Path $downloadRoot 'ffmpeg-9.0.1-essentials_build.zip'
    Sha256 = 'FEC81AE03971D9DD4BE3EBE02E263BD2EC1D789483F931BDBA5F5715E65DA2E9'
  },
  @{
    Url = 'https://mkvtoolnix.download/windows/releases/100.0/mkvtoolnix-64-bit-100.0.7z'
    Target = Join-Path $downloadRoot 'mkvtoolnix-64-bit-100.0.7z'
    Sha256 = '061DE38BD10E7E28697B897E0B890B78D6F2EC8D668A9C198600ED45C19672AB'
  }
)
$ffmpegArchive = $archives[0].Target
$mkvArchive = $archives[1].Target

function Get-VerifiedArchives {
  $missing = @($archives | Where-Object { -not (Test-Path -LiteralPath $_.Target) })
  if ($missing.Count) {
    $curlArguments = @('--parallel', '--fail', '--location', '--retry', '3', '--silent', '--show-error')
    foreach ($archive in $missing) { $curlArguments += @('--output', "$($archive.Target).partial", $archive.Url) }
    & $curl @curlArguments
    if ($LASTEXITCODE -ne 0) { throw "Engine download failed (curl exit code $LASTEXITCODE)." }
    # Renaming only after curl succeeds keeps an interrupted download from being reused.
    foreach ($archive in $missing) { Move-Item -LiteralPath "$($archive.Target).partial" -Destination $archive.Target -Force }
  }
  foreach ($archive in $archives) {
    $actual = (Get-FileHash -LiteralPath $archive.Target -Algorithm SHA256).Hash
    if ($actual -ne $archive.Sha256) {
      # Left in place, the damaged file would make every later run fail as well.
      Remove-Item -LiteralPath $archive.Target -Force
      throw "Archive checksum mismatch for $($archive.Url). Expected $($archive.Sha256), got $actual. The file was deleted; run the script again."
    }
  }
}

New-Item -ItemType Directory -Force -Path $downloadRoot, $extractRoot, (Join-Path $Destination 'ffmpeg'), (Join-Path $Destination 'mkvtoolnix') | Out-Null

Get-VerifiedArchives

$ffmpegExtract = Join-Path $extractRoot 'ffmpeg'
if (Test-Path -LiteralPath $ffmpegExtract) { Remove-Item -LiteralPath $ffmpegExtract -Recurse -Force }
Expand-Archive -LiteralPath $ffmpegArchive -DestinationPath $ffmpegExtract -Force
$ffmpegBinary = Get-ChildItem -LiteralPath $ffmpegExtract -Filter 'ffmpeg.exe' -File -Recurse
$ffprobeBinary = Get-ChildItem -LiteralPath $ffmpegExtract -Filter 'ffprobe.exe' -File -Recurse
if ($ffmpegBinary.Count -ne 1 -or $ffprobeBinary.Count -ne 1) { throw 'Could not uniquely locate FFmpeg binaries in the verified archive.' }
Copy-Item -LiteralPath $ffmpegBinary.FullName -Destination (Join-Path $Destination 'ffmpeg\ffmpeg.exe') -Force
Copy-Item -LiteralPath $ffprobeBinary.FullName -Destination (Join-Path $Destination 'ffmpeg\ffprobe.exe') -Force

$mkvExtract = Join-Path $extractRoot 'mkvtoolnix'
if (Test-Path -LiteralPath $mkvExtract) { Remove-Item -LiteralPath $mkvExtract -Recurse -Force }
New-Item -ItemType Directory -Force -Path $mkvExtract | Out-Null
& $tar -xf $mkvArchive -C $mkvExtract
if ($LASTEXITCODE -ne 0) { throw "Windows bsdtar could not extract $mkvArchive." }

$mkvHashes = @{
  'mkvmerge.exe' = '74CD5C9756AF9025CD5577FE7602B5638B13B23A455D86152EB44D12D41C4116'
  'mkvextract.exe' = '25BE8171282593B2FE00D1F668DAE9B051F6E32A0F0ADD45C5C454C8C34F94EE'
  'mkvpropedit.exe' = '24F232FB40CBF9525A50F55FA1E840E064658CBD28918B32B50614CDEAF72F90'
  'mkvinfo.exe' = 'BB55D1BC04158924677DAD30576DB751D2402CD02F8EF1DEC4FE95E882CFF4B0'
}
foreach ($name in $mkvHashes.Keys) {
  $found = Get-ChildItem -LiteralPath $mkvExtract -Filter $name -File -Recurse
  if ($found.Count -ne 1) { throw "Could not uniquely locate $name in the verified archive." }
  if ((Get-FileHash -LiteralPath $found.FullName -Algorithm SHA256).Hash -ne $mkvHashes[$name]) {
    throw "Executable checksum mismatch for $name."
  }
  Copy-Item -LiteralPath $found.FullName -Destination (Join-Path $Destination "mkvtoolnix\$name") -Force
}

$finalHashes = Get-FileHash -Algorithm SHA256 -LiteralPath `
  (Join-Path $Destination 'ffmpeg\ffmpeg.exe'), `
  (Join-Path $Destination 'ffmpeg\ffprobe.exe'), `
  (Join-Path $Destination 'mkvtoolnix\mkvmerge.exe'), `
  (Join-Path $Destination 'mkvtoolnix\mkvextract.exe'), `
  (Join-Path $Destination 'mkvtoolnix\mkvpropedit.exe'), `
  (Join-Path $Destination 'mkvtoolnix\mkvinfo.exe')
$finalHashes | Format-Table -AutoSize
