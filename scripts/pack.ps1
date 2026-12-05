#requires -Version 7
<#
.SYNOPSIS
Builds the standalone and bundled XSOverlay Keyboard IME archives.
#>
[CmdletBinding()]
param(
    [ValidateSet('Debug', 'Release')]
    [string]$Configuration = 'Release',

    [string]$GameDir,
    [string]$LoaderArchive,
    [ValidatePattern('^[0-9A-Fa-f]{64}$')][string]$LoaderSha256,
    [string]$RuntimeArchive,
    [string]$OutputDir = 'dist'
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$pluginName = 'XSOverlayKeyboardIme'
$pluginProject = Join-Path $repo "$pluginName/$pluginName.csproj"
$pluginFolder = "BepInEx/plugins/$pluginName"
$properties = ([xml](Get-Content -LiteralPath $pluginProject -Encoding UTF8 -Raw)).Project.PropertyGroup
if (!$GameDir) { $GameDir = $properties.GameDir.InnerText }
$game = (Resolve-Path -LiteralPath ([IO.Path]::GetFullPath($GameDir, $repo))).Path
$output = (New-Item -ItemType Directory -Force -Path ([IO.Path]::GetFullPath($OutputDir, $repo))).FullName

if ($LoaderArchive) {
    if ($RuntimeArchive) { throw 'Use -RuntimeArchive when building the loader from source.' }
    $LoaderArchive = [IO.Path]::GetFullPath($LoaderArchive, $repo)
}
else {
    if ($LoaderSha256) { throw 'Pass -LoaderArchive with -LoaderSha256.' }
    $loaderPack = Join-Path $repo 'BepInEx-XSOverlay/pack-xsoverlay.ps1'
    $arguments = @{ OutputDirectory = $output }
    if ($RuntimeArchive) { $arguments.RuntimeArchive = [IO.Path]::GetFullPath($RuntimeArchive, $repo) }
    $LoaderArchive = (& $loaderPack @arguments).FullName
}

$staging = (New-Item -ItemType Directory -Force -Path (Join-Path $repo 'temp/pack')).FullName
$work = (New-Item -ItemType Directory -Path (Join-Path $staging ([Guid]::NewGuid().ToString('N')))).FullName
# Use one archive snapshot for compilation and packaging, even if the caller replaces its input file.
$snapshot = Join-Path $work 'loader.zip'
Copy-Item -LiteralPath $LoaderArchive -Destination $snapshot
$archiveHash = (Get-FileHash -LiteralPath $snapshot).Hash
if ($LoaderSha256 -and $archiveHash -ne $LoaderSha256) { throw 'The loader archive SHA-256 does not match.' }
Write-Host "Loader archive: $LoaderArchive (SHA-256 $archiveHash)"
$bundle = Join-Path $work 'bundle'
Expand-Archive -LiteralPath $snapshot -DestinationPath $bundle
$bundleApp = Join-Path $bundle '.BepInEx-XSOverlay-Payload'
$loaderCore = Join-Path $bundleApp 'BepInEx/core'
foreach ($name in 'BepInEx.Core.dll', 'BepInEx.NET.Common.dll', '0Harmony.dll', 'XSOverlayCompatibility.json') {
    if (!(Test-Path -LiteralPath (Join-Path $loaderCore $name) -PathType Leaf)) { throw "The loader archive is missing $name." }
}
$compatibility = Get-Content -LiteralPath (Join-Path $loaderCore 'XSOverlayCompatibility.json') -Raw -Encoding UTF8 | ConvertFrom-Json -AsHashtable
$hook = $compatibility.hook
if ($hook -notmatch '^[A-Za-z0-9.]+$' -or !(Test-Path -LiteralPath (Join-Path $loaderCore "$hook.dll") -PathType Leaf) -or
    !(Test-Path -LiteralPath (Join-Path $bundle 'Install-XSOverlayLoader.ps1') -PathType Leaf) -or
    !(Test-Path -LiteralPath (Join-Path $bundle 'Install-XSOverlayLoader.bat') -PathType Leaf)) {
    throw 'The loader archive is missing its startup hook or installer.'
}
if ((Test-Path -LiteralPath (Join-Path $bundleApp 'XSOverlay.App.deps.json')) -or
    (Test-Path -LiteralPath (Join-Path $bundleApp 'XSOverlay.App.runtimeconfig.json'))) {
    throw 'The loader archive must merge the installed XSOverlay configuration.'
}
$combinedPlugin = Join-Path $bundleApp $pluginFolder
if (Test-Path -LiteralPath $combinedPlugin) { throw 'The loader archive already contains the IME plugin.' }

& pnpm --dir (Join-Path $repo 'web') build
if ($LASTEXITCODE -ne 0) { throw "The page script build failed ($LASTEXITCODE)." }
& pwsh -NoProfile -File (Join-Path $repo 'native/build.ps1') -Configuration $Configuration
if ($LASTEXITCODE -ne 0) { throw "The native library build failed ($LASTEXITCODE)." }
& dotnet build $pluginProject -c $Configuration "-p:GameDir=$game" "-p:LoaderDir=$loaderCore"
if ($LASTEXITCODE -ne 0) { throw "The plugin build failed ($LASTEXITCODE)." }

$pluginOnly = Join-Path $work 'plugin'
$pluginStage = (New-Item -ItemType Directory -Force -Path (Join-Path $pluginOnly $pluginFolder)).FullName
$files = [ordered]@{
    "$pluginName.dll"        = "$pluginName/bin/$Configuration/$($properties.TargetFramework)/$pluginName.dll"
    'IngameIME.dll'          = "native/build/$Configuration/IngameIME.dll"
    'LICENSE'                = 'LICENSE'
    'LICENSE-LGPL-2.1.txt'   = 'native/LICENSE-LGPL-2.1.txt'
    'THIRD-PARTY-NOTICES.md' = 'THIRD-PARTY-NOTICES.md'
}
foreach ($file in $files.GetEnumerator()) {
    Copy-Item -LiteralPath (Join-Path $repo $file.Value) -Destination (Join-Path $pluginStage $file.Key)
}
$null = New-Item -ItemType Directory -Force -Path (Split-Path -Parent $combinedPlugin)
Copy-Item -LiteralPath $pluginStage -Destination $combinedPlugin -Recurse

$archives = [ordered]@{
    "$pluginName-$($properties.Version).zip"          = $pluginOnly
    "$pluginName-$($properties.Version)+BepInEx.zip" = $bundle
}
foreach ($archive in $archives.GetEnumerator()) {
    [IO.Compression.ZipFile]::CreateFromDirectory($archive.Value, (Join-Path $work $archive.Key), [IO.Compression.CompressionLevel]::Optimal, $false)
}
foreach ($name in $archives.Keys) {
    $destination = Join-Path $output $name
    [IO.File]::Move((Join-Path $work $name), $destination, $true)
    Write-Output $destination
}
