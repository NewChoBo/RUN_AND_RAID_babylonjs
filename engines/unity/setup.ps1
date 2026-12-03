param(
    [string] $Editor,
    [string] $PackageDirectory,
    [switch] $BuildWindows,
    [switch] $BuildWeb
)

$ErrorActionPreference = 'Stop'
$projectPath = $PSScriptRoot
$repoPath = (Resolve-Path (Join-Path $projectPath '../..')).Path
if (!$Editor) {
    $Editor = Join-Path $env:ProgramFiles 'Unity/Hub/Editor/6000.6.0f1/Editor/Unity.exe'
}
if (!(Test-Path -LiteralPath $Editor -PathType Leaf)) { throw "Unity editor missing: $Editor" }

$sdkPath = Join-Path $projectPath '.dependencies'
New-Item -Path $sdkPath -ItemType Directory -Force | Out-Null
$packages = @(
    @{ Folder = 'core'; Asset = 'PuerTS_Core_3.0.2.tar.gz'; Sha = 'DD04464B73D7BB5E379BEC1F9F6892F3456F28CC67D7CCB7631858038D4C8BCD' },
    @{ Folder = 'quickjs'; Asset = 'PuerTS_Quickjs_3.0.2.tar.gz'; Sha = '9DEDE2AE8360083CC2E3700985C97DBF4C417F235A4F24DAA351758A57F8F1C3' }
)
foreach ($package in $packages) {
    $packageJson = Join-Path $sdkPath ($package.Folder + '/package.json')
    if ((Test-Path -LiteralPath $packageJson) -and (Get-Content -LiteralPath $packageJson -Raw | ConvertFrom-Json).version -eq '3.0.2') { continue }
    $archive = Join-Path $sdkPath $package.Asset
    if ($PackageDirectory) {
        Copy-Item -LiteralPath (Join-Path $PackageDirectory $package.Asset) -Destination $archive
    } elseif (!(Test-Path -LiteralPath $archive)) {
        $release = 'https://github.com/Tencent/puerts/releases/download/Unity_v3.0.2/'
        Invoke-WebRequest -UseBasicParsing -Uri ($release + $package.Asset) -OutFile $archive
    }
    if ((Get-FileHash -LiteralPath $archive).Hash -ne $package.Sha) { throw "Unexpected archive checksum: $archive" }
    tar.exe -xzf $archive -C $sdkPath
    if ($LASTEXITCODE -or !(Test-Path -LiteralPath $packageJson)) { throw "Package extraction failed: $archive" }
}

if ($BuildWeb) {
    # PuerTS 3.0.2's WebGL branch still names the old TypeUtils namespace.
    $jsEnvPath = Join-Path $sdkPath 'core/Runtime/Src/JsEnv.cs'
    $jsEnv = [IO.File]::ReadAllText($jsEnvPath)
    $webJsEnv = $jsEnv.Replace('PuertsIl2cpp.TypeUtils.GetType("Puerts.BackendWebGL")', 'Puerts.TypeUtils.GetType("Puerts.BackendWebGL")')
    if ($webJsEnv -ne $jsEnv) { [IO.File]::WriteAllText($jsEnvPath, $webJsEnv) }

    # Unity 6000.6 no longer exposes vm::Object::Unbox; the public IL2CPP API is unchanged.
    $cppPaths = @(
        (Join-Path $sdkPath 'core/Editor/Resources/puerts/xil2cpp/Puerts_il2cpp.cpp.txt'),
        (Join-Path $projectPath 'Assets/Gen/Plugins/puerts_il2cpp/Puerts_il2cpp.cpp')
    )
    foreach ($cppPath in $cppPaths) {
        if (!(Test-Path -LiteralPath $cppPath)) { continue }
        $cpp = [IO.File]::ReadAllText($cppPath)
        $webCpp = $cpp -replace '(?:il2cpp::vm::)?Object::Unbox\(', 'il2cpp_object_unbox('
        if ($webCpp -ne $cpp) { [IO.File]::WriteAllText($cppPath, $webCpp) }
    }
}

$modelsPath = Join-Path $projectPath 'Assets/Resources/PracticeModels'
New-Item -Path $modelsPath -ItemType Directory -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $repoPath 'public/assets/raid/characters/hammer/models/hammer-default.glb') -Destination (Join-Path $modelsPath 'Hammer.glb')
Copy-Item -LiteralPath (Join-Path $repoPath 'public/assets/survivors/enemies/green-blob.glb') -Destination (Join-Path $modelsPath 'Slime.glb')
# Unity cannot import WebP. Decode the web ground texture once into a lossless PNG.
$groundSource = Join-Path $repoPath 'public/assets/raid/arena/textures/rock_pitted_mossy_diff_1k.webp'
$groundTarget = Join-Path $projectPath 'Assets/Resources/PracticeGround.png'
if (!(Test-Path -LiteralPath $groundTarget) -or (Get-Item -LiteralPath $groundSource).LastWriteTimeUtc -gt (Get-Item -LiteralPath $groundTarget).LastWriteTimeUtc) {
    uv run --no-project --python 3.13 --with pillow==11.1.0 python -c "import sys; from PIL import Image; Image.open(sys.argv[1]).convert('RGB').save(sys.argv[2], optimize=True)" $groundSource $groundTarget
    if ($LASTEXITCODE) { throw 'Ground texture conversion failed. Install uv: https://docs.astral.sh/uv/' }
}

Push-Location $repoPath
try {
    node node_modules/typescript/bin/tsc -p engines/unity/tsconfig.json
    if ($LASTEXITCODE) { throw 'TypeScript bridge type check failed.' }
    node engines/unity/build-bridge.mjs
    if ($LASTEXITCODE) { throw 'TypeScript bundle build failed.' }
} finally { Pop-Location }

$logs = Join-Path $projectPath 'Logs'
New-Item -Path $logs -ItemType Directory -Force | Out-Null
if ($BuildWindows) { & (Join-Path $projectPath 'windows-ui/build.ps1') }
function Invoke-PracticeEditor([string] $method, [string] $logName, [string] $buildTarget) {
    $log = Join-Path $logs $logName
    $unityArgs = @('-batchmode', '-nographics', '-quit', '-projectPath', ('"' + $projectPath + '"'),
        '-executeMethod', "RunAndRaid.UnityEditorHost.PracticeProject.$method", '-logFile', ('"' + $log + '"'))
    if ($buildTarget) { $unityArgs += @('-buildTarget', $buildTarget) }
    # -Wait would also wait for helper services Unity leaves running, such as its data service.
    $process = Start-Process -FilePath $Editor -ArgumentList $unityArgs -WindowStyle Hidden -PassThru
    $null = $process.Handle  # Keeps the exit code readable after the process ends.
    $process.WaitForExit()
    if ($process.ExitCode) { throw "Unity exited with $($process.ExitCode). See $log" }
    Get-Content -LiteralPath $log | Select-String 'Raid Unity practice PASS|Build Finished|Build Result'
}
Invoke-PracticeEditor 'Prepare' 'practice-setup.log'
if ($BuildWindows) {
    Invoke-PracticeEditor 'BuildWindows' 'practice-build.log' 'Win64'
    $uiOutput = Join-Path $projectPath 'Builds/Windows/RaidPractice_Data/StreamingAssets/Ui'
    Push-Location $repoPath
    try {
        # npm writes bundler warnings to stderr even on success. Keep them visible in
        # redirected Windows PowerShell logs and use npm's exit status for this step.
        & {
            $ErrorActionPreference = 'Continue'
            npm.cmd run build:unity-ui
        }
        if ($LASTEXITCODE -or !(Test-Path -LiteralPath (Join-Path $uiOutput 'index.html'))) {
            throw 'Could not package the shared UI into the Unity Windows build.'
        }
    } finally { Pop-Location }
}
if ($BuildWeb) { Invoke-PracticeEditor 'BuildWeb' 'practice-web.log' 'WebGL' }
