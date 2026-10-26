$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$version = (Get-Content "$root/source/hub/package.json" -Raw | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+-(obs\.\d+|obs33\.(rc)?\d+)$') { throw 'OBS development version expected' }
$output = Join-Path $root "release/v$version"
New-Item -ItemType Directory -Force "$output/hub","$output/obs-plugin/obs-plugins/64bit","$output/licenses" | Out-Null
Copy-Item "$root/source/hub/portable/vtally-server.exe" "$output/hub/vtally-server-obs.exe" -Force
Copy-Item "$root/source/hub/portable/obs-single-build/vtally-web.exe" "$output/hub/vtally-web-obs.exe" -Force
Copy-Item "$root/source/hub/firmware" "$output/hub" -Recurse -Force
Copy-Item $(if ($version -match "obs33") { "$root/.build-tools/obs33-bridge/Release/obs-tally-bridge.dll" } else { "$root/.build-tools/bridge-build/Release/obs-tally-bridge.dll" }) "$output/obs-plugin/obs-plugins/64bit" -Force
Copy-Item "$root/docs/OBS_CONTROLLER_COMPAT.md" "$output/README.md" -Force
Copy-Item "$root/LICENSE" "$output/licenses/LICENSE-wifi-tally-MIT" -Force
Copy-Item "$root/source/obs-tally-bridge/LICENSE" "$output/licenses/LICENSE-OBS-bridge-GPL" -Force
Copy-Item "$root/source/obs-tally-bridge/vendor/obs-websocket-api.h" "$output/licenses/obs-websocket-api.h" -Force
# Explicit allowlist: runtime artifacts, unchanged shipped firmware, licenses and guide only.
$files = @(
    Get-Item -LiteralPath "$output/hub/vtally-server-obs.exe","$output/hub/vtally-web-obs.exe","$output/obs-plugin/obs-plugins/64bit/obs-tally-bridge.dll","$output/README.md"
    Get-ChildItem -LiteralPath "$output/hub/firmware","$output/licenses" -Recurse -File
)
$hashes = ($files | Sort-Object FullName | ForEach-Object { "$((Get-FileHash -LiteralPath $_.FullName).Hash.ToLower())  $([IO.Path]::GetRelativePath($output,$_.FullName).Replace('\','/'))" }) -join "`n"
[IO.File]::WriteAllText("$output/SHA256SUMS.txt", $hashes + "`n", [Text.UTF8Encoding]::new($false))
$files += Get-Item -LiteralPath "$output/SHA256SUMS.txt"
Add-Type -AssemblyName System.IO.Compression.FileSystem
$stream = [IO.File]::Open((Join-Path $root "release/wifi-tally-$version-OBS-compat.zip"),[IO.FileMode]::Create)
$zip = [IO.Compression.ZipArchive]::new($stream,[IO.Compression.ZipArchiveMode]::Create)
try { foreach ($file in $files) { [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$file.FullName,[IO.Path]::GetRelativePath($output,$file.FullName).Replace('\','/')) | Out-Null } }
finally { $zip.Dispose(); $stream.Dispose() }
Get-Item -LiteralPath (Join-Path $root "release/wifi-tally-$version-OBS-compat.zip") | Select-Object FullName,Length

if (Test-Path -LiteralPath "$PSScriptRoot/package-obs-link.ps1") { & "$PSScriptRoot/package-obs-link.ps1" }
