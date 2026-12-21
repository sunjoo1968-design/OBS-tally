# SJ-Tally 1.9.1 · SunjooAn. Private 1.9.0 hub migration, without restarting live programs.
param([Parameter(Mandatory)][string]$Hub,[switch]$Apply)
$ErrorActionPreference='Stop'
$root=(Resolve-Path -LiteralPath $Hub).Path
$names='vtally-server-obs.exe','vtally-web-obs.exe'
$expected=@{
'vtally-server-obs.exe'='948B02D35D3B63B91EC0BFC125F9430563E0DBF16BDDAB82A4538E3E300601E8'
'vtally-web-obs.exe'='0A02D46A8C106E047975133FE998203A854BC460371633EF3A5DCDFC1A7C34E4'
}
$needed=$false
foreach($name in $names){
 $file=Get-Item -LiteralPath (Join-Path $root $name)
 if($file.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Linked executable'}
 if((Get-FileHash -LiteralPath $file.FullName).Hash -ne $expected[$name]){$needed=$true}
}
if(!$needed){'SJ-Tally 1.9.1 already installed';return}
if((Get-Item -LiteralPath "$root/vtally-web-obs.exe").VersionInfo.FileVersion -notmatch '^1\.9\.0(\.|$)'){throw 'Requires SJ-Tally 1.9.0'}
if(!$Apply){'SJ-Tally 1.9.1 available. Stop the hub before -Apply.';return}
function Assert-HubStopped {
 if(Get-Process -Name vtally-web-obs,vtally-server-obs,vtally-server,vtally-web -ErrorAction SilentlyContinue){throw 'Stop the hub first'}
}
Assert-HubStopped
$temp=New-Item -Type Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString()))
$zip=Join-Path $temp.FullName 'SJ-Tally-v1.9.1-OBS33-win64-sj1.zip'
$gh=(Get-Command gh.exe -ErrorAction SilentlyContinue).Source
if(!$gh){$gh="$env:ProgramFiles\GitHub CLI\gh.exe"}
& $gh release download obs-link-tally-v1.9.1-sj1 -R sunjoo1968-design/OBS-tally -p (Split-Path $zip -Leaf) -D $temp.FullName
if($LASTEXITCODE -or (Get-FileHash $zip).Hash -ne '988C49AC99B53026D1B64651C3DFBA95E114058EC773A336804C029AC0DA0810'){throw 'Download or checksum failed'}
Expand-Archive -LiteralPath $zip -DestinationPath "$temp/unpacked"
foreach($name in $names){if((Get-FileHash "$temp/unpacked/hub/$name").Hash -ne $expected[$name]){throw $name}}
Assert-HubStopped
$backup=New-Item -ItemType Directory -Path (Join-Path $root ('backup-190-'+[guid]::NewGuid()))
foreach($name in $names){Copy-Item -LiteralPath "$root/$name" -Destination $backup.FullName}
try {
 foreach($name in $names){
  Copy-Item -LiteralPath "$temp/unpacked/hub/$name" -Destination "$root/$name" -Force
  if((Get-FileHash -LiteralPath "$root/$name").Hash -ne $expected[$name]){throw $name}
 }
} catch {
 foreach($name in $names){Copy-Item -LiteralPath "$backup/$name" -Destination "$root/$name" -Force}
 throw
}
"SJ-Tally 1.9.1 updated. Backup: $backup"
