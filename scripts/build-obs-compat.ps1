param([string]$ObsPath = 'C:\Program Files\obs-studio', [switch]$SkipDependencies, [string]$ObsSourceDir = '', [string]$ObsBuildDir = '.build-tools/bridge-build')
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
    $version = (Get-Content source/hub/package.json -Raw | ConvertFrom-Json).version
    if ($version -match 'obs33' -and ((-not $ObsSourceDir) -or ((Get-Item "$ObsPath/bin/64bit/obs.dll").VersionInfo.FileVersion -notmatch '^33\.'))) { throw 'Use build-obs33.ps1 with an OBS33 source SDK and OBS33 runtime' }
    $sdk = if ($ObsSourceDir) { $ObsSourceDir } else { Join-Path $root '.build-tools/obs-studio-32.2.2' }
    New-Item -ItemType Directory -Force .build-tools | Out-Null
    if (-not (Test-Path -LiteralPath "$sdk/libobs/obs.h")) {
        Invoke-WebRequest 'https://codeload.github.com/obsproject/obs-studio/zip/refs/tags/32.2.2' -OutFile .build-tools/obs-32.2.2.zip
        Expand-Archive -LiteralPath .build-tools/obs-32.2.2.zip -DestinationPath .build-tools -Force
    }
    $vsRoot = & "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe" -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
    if (-not $vsRoot) { throw 'MSVC 2022 x64 required' }
    $toolset = Get-ChildItem "$vsRoot/VC/Tools/MSVC" -Directory | Sort-Object Name -Descending | Select-Object -First 1
    $toolDir = Join-Path $toolset.FullName 'bin/Hostx64/x64'
    $imports = Join-Path $root '.build-tools/obs-imports'
    New-Item -ItemType Directory -Force $imports | Out-Null
    foreach ($module in @('obs','obs-frontend-api')) {
        $exports = & "$toolDir/dumpbin.exe" /nologo /exports "$ObsPath/bin/64bit/$module.dll"
        if ($LASTEXITCODE -ne 0) { throw 'Cannot inspect OBS DLL' }
        $names = @($exports | ForEach-Object { if ($_ -match '^\s+\d+\s+[0-9A-F]+\s+[0-9A-F]+\s+(\S+)') { $Matches[1] } })
        if ($names.Count -lt 10) { throw 'Missing OBS exports' }
        @("LIBRARY $module.dll",'EXPORTS') + $names | Set-Content -LiteralPath "$imports/$module.def" -Encoding ascii
        & "$toolDir/lib.exe" /nologo "/def:$imports/$module.def" /machine:x64 "/out:$imports/$module.lib"
        if ($LASTEXITCODE -ne 0) { throw 'OBS import library failed' }
    }
    cmake -S source/obs-tally-bridge -B $ObsBuildDir "-DOBS_SOURCE_DIR=$sdk" "-DOBS_IMPORT_DIR=$imports" -G 'Visual Studio 17 2022' -A x64 "-DCMAKE_GENERATOR_INSTANCE=$vsRoot"
    if ($LASTEXITCODE -ne 0) { throw 'Native configure failed' }
    cmake --build $ObsBuildDir --config Release --parallel 1
    if ($LASTEXITCODE -ne 0) { throw 'Native build failed' }
    Push-Location source/hub
    try {
        if (-not $SkipDependencies) { npm ci --legacy-peer-deps --no-audit --no-fund; if ($LASTEXITCODE -ne 0) { throw 'Dependencies failed' } }
        npm run build:backend; if ($LASTEXITCODE -ne 0) { throw 'Backend build failed' }
        $env:CI = 'true'
        npm test -- --watchAll=false --runInBand --silent; if ($LASTEXITCODE -ne 0) { throw 'Tests failed' }
        $env:CI = 'false'; $env:NODE_OPTIONS = '--openssl-legacy-provider'
        npm run build:frontend; if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed' }
        New-Item -ItemType Directory -Force dist/frontend,portable | Out-Null
        Copy-Item build/* dist/frontend -Recurse -Force
        npx --no-install pkg dist/server.js --config .pkgrc.json --targets node18-win-x64 --output portable/vtally-server.exe
        if ($LASTEXITCODE -ne 0) { throw 'Server packaging failed' }
        dotnet publish tray-launcher/VtallyTray.csproj -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -p:EnableCompressionInSingleFile=true -o portable/obs-single-build
        if ($LASTEXITCODE -ne 0) { throw 'Tray packaging failed' }
    } finally { Pop-Location }
    & "$PSScriptRoot/package-obs-compat.ps1"
} finally { Pop-Location }
