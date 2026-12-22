param([Parameter(Mandatory)][string]$Build,[Parameter(Mandatory)][string]$Bridge,[Parameter(Mandatory)][string]$Output)
$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot
$v=(Get-Content "$root/source/hub/package.json" -Raw|ConvertFrom-Json).version
if((Get-Item "$Build/tray/vtally-web.exe").VersionInfo.ProductVersion.Split('+')[0] -ne $v){throw 'Tray version mismatch'}
if(Test-Path $Output){throw 'Use a new output directory'}
$hub="$Output/Hub/hub"
$plugin="$Output/Bridge/plugins/sj-tally"
New-Item -ItemType Directory "$hub/firmware","$Output/Hub/licenses","$plugin/data"|Out-Null
Copy-Item "$Build/tray/vtally-web.exe" "$hub/vtally-web-obs.exe"
Copy-Item "$Build/server.exe" "$hub/vtally-server-obs.exe"
foreach($n in 'D3DCompiler_47_cor3.dll','PenImc_cor3.dll','PresentationNative_cor3.dll','vcruntime140_cor3.dll','wpfgfx_cor3.dll'){Copy-Item "$Build/tray/$n" $hub}
$fw="$root/source/hub/firmware"
$files=@(git -C $root ls-files source/hub/firmware)
if($files.Count -ne 13 -or (git -C $root status --porcelain -- source/hub/firmware)){throw 'Verify firmware inventory'}
foreach($file in $files){
 $path="$hub/"+$file.Substring('source/hub/'.Length)
 New-Item -ItemType Directory (Split-Path $path) -Force|Out-Null
 Copy-Item -LiteralPath "$root/$file" -Destination $path
}
node "$root/scripts/verify-listener-binaries.cjs" "$hub/firmware"
if($LASTEXITCODE -or (Get-Item "$hub/firmware/esptool.exe").Length -lt 1000000){throw 'Check Git LFS firmware files'}
Copy-Item "$root/LICENSE" "$Output/Hub/licenses/LICENSE-wifi-tally-MIT"
$license=@(Get-ChildItem "$Build/dist/frontend/static/js/*.LICENSE.txt")
if($license.Count -ne 1){throw 'Review frontend licenses'}
Copy-Item $license[0].FullName "$Output/Hub/licenses/frontend.txt"
Copy-Item $Bridge "$plugin/sj-tally.dll"
Copy-Item "$root/source/obs-tally-bridge/LICENSE" "$plugin/data/bridge-LICENSE"
@{name='sj-tally';id='com.sunjoo.obs-link.obs-tally-bridge';display_name='SJ-Tally';version=$v;os_arch='windows-x64';authors=@('SunjooAn');description='SunjooAn / OBS 33';urls=@{}}|ConvertTo-Json|Set-Content "$plugin/data/manifest.json" -Encoding utf8NoBOM
foreach($part in 'Hub','Bridge'){
 Copy-Item "$root/README.md" "$Output/$part"
 [IO.Compression.ZipFile]::CreateFromDirectory((Resolve-Path "$Output/$part").Path,"$Output/SJ-Tally-$part-v$v-win64.zip")
}
