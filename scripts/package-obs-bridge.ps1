$ErrorActionPreference = 'Stop'
$tallyBridgeRoot = Split-Path $PSScriptRoot -Parent
$tallyBridgeVersion = (Get-Content -LiteralPath (Join-Path $tallyBridgeRoot 'source/hub/package.json') -Raw | ConvertFrom-Json).version
if ($tallyBridgeVersion -notmatch '^[0-9A-Za-z.-]+$') { throw 'Invalid version' }
$tallyBridgePackage = Join-Path $tallyBridgeRoot "release/obs-tally-bridge-$tallyBridgeVersion-hybrid-fix"
New-Item -ItemType Directory -Force "$tallyBridgePackage/obs-plugins/64bit", "$tallyBridgePackage/source/obs-tally-bridge/vendor", "$tallyBridgePackage/source/hub" | Out-Null
Copy-Item -LiteralPath (Join-Path $tallyBridgeRoot '.build-tools/bridge-build/Release/obs-tally-bridge.dll') -Destination "$tallyBridgePackage/obs-plugins/64bit" -Force
Copy-Item -LiteralPath (Join-Path $tallyBridgeRoot 'docs/OBS_HYBRID_TALLY_FIX.md') -Destination "$tallyBridgePackage/README.md" -Force
foreach ($tallyBridgeFile in @('bridge.cpp','CMakeLists.txt','LICENSE','README.md')) {
  Copy-Item -LiteralPath (Join-Path $tallyBridgeRoot "source/obs-tally-bridge/$tallyBridgeFile") -Destination "$tallyBridgePackage/source/obs-tally-bridge" -Force
}
Copy-Item -LiteralPath (Join-Path $tallyBridgeRoot 'source/obs-tally-bridge/vendor/obs-websocket-api.h') -Destination "$tallyBridgePackage/source/obs-tally-bridge/vendor" -Force
Copy-Item -LiteralPath (Join-Path $tallyBridgeRoot 'source/hub/package.json') -Destination "$tallyBridgePackage/source/hub" -Force
$tallyBridgeManifest = Get-ChildItem -LiteralPath $tallyBridgePackage -File -Recurse | Where-Object Name -ne 'SHA256SUMS.txt' | ForEach-Object {
  $tallyBridgeRelative = $_.FullName.Substring($tallyBridgePackage.Length + 1).Replace('\','/')
  "$( (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLower() )  $tallyBridgeRelative"
}
$tallyBridgeManifest | Set-Content -LiteralPath "$tallyBridgePackage/SHA256SUMS.txt" -Encoding utf8
Compress-Archive -Path "$tallyBridgePackage/*" -DestinationPath "$tallyBridgePackage.zip" -Force
Write-Output "SunjooAn / $tallyBridgeVersion / $tallyBridgePackage.zip"
