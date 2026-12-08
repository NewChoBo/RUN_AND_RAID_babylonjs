$ErrorActionPreference = 'Stop'
$sdkVersion = '1.0.4370.26'
$scratch = Join-Path $PSScriptRoot "../.dependencies/webview2/$sdkVersion"
New-Item -ItemType Directory -Force -Path $scratch | Out-Null
$scratch = (Resolve-Path -LiteralPath $scratch).Path
$package = Join-Path $scratch "Microsoft.Web.WebView2.$sdkVersion.nupkg"
if (!(Test-Path -LiteralPath $package)) {
    Invoke-WebRequest -UseBasicParsing -Uri "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$sdkVersion/microsoft.web.webview2.$sdkVersion.nupkg" -OutFile $package
}
if ((Get-FileHash -LiteralPath $package).Hash -ne '1C0DACAC84B70109B3FD42F90C53A0BA942ABC3A87590D7A4E0CCD86E4A06CF4') {
    throw 'Unexpected WebView2 SDK checksum.'
}
tar.exe -xf $package -C $scratch build/native/include build/native/x64
if ($LASTEXITCODE) { throw 'Could not extract the WebView2 SDK.' }

$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio/Installer/vswhere.exe'
$vcvars = & $vswhere -latest -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -find 'VC\Auxiliary\Build\vcvars64.bat' | Select-Object -First 1
if (!$vcvars) { throw 'Install the Visual Studio Desktop development with C++ workload.' }
$env:Path = "$(Split-Path -Parent $vswhere);$env:Path"
$compilerEnvironment = cmd.exe /d /c ('call "{0}" >nul && set' -f $vcvars)
if ($LASTEXITCODE) { throw 'Could not initialize the Visual C++ toolchain.' }
foreach ($line in $compilerEnvironment) {
    if ($line -match '^(Path|Include|Lib|LibPath)=(.*)$') {
        Set-Item -LiteralPath ("Env:" + $Matches[1]) -Value $Matches[2]
    }
}

$plugins = Join-Path $PSScriptRoot '../Assets/Plugins/x86_64'
New-Item -ItemType Directory -Force -Path $plugins | Out-Null
$plugins = (Resolve-Path -LiteralPath $plugins).Path
$includes = Join-Path $scratch 'build/native/include'
$loader = Join-Path $scratch 'build/native/x64/WebView2LoaderStatic.lib'
& cl.exe /nologo /std:c++17 /EHsc /LD /MT /O2 /DUNICODE /D_UNICODE /D_WIN32_WINNT=0x0A00 `
    "/I$includes" "/Fo:$scratch/WebViewHost.obj" (Join-Path $PSScriptRoot 'WebViewHost.cpp') `
    /link "/OUT:$plugins/RaidWebView.dll" "/IMPLIB:$scratch/RaidWebView.lib" `
    $loader dcomp.lib user32.lib ole32.lib oleaut32.lib version.lib advapi32.lib shlwapi.lib
if ($LASTEXITCODE) { throw 'The Windows UI host failed to compile.' }
