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

$puertsVersion = '3.0.5'
$sdkPath = Join-Path $projectPath ".dependencies/puerts-$puertsVersion"
New-Item -Path $sdkPath -ItemType Directory -Force | Out-Null
$packages = @(
    @{ Folder = 'core'; Asset = "PuerTS_Core_$puertsVersion.tar.gz"; Sha = 'E03A587C114343B524E31E2640D376B4A242A8C3B6AF9A3C4D9E74962351B8F5' },
    @{ Folder = 'quickjs'; Asset = "PuerTS_Quickjs_$puertsVersion.tar.gz"; Sha = '5B69AB2BA112878C990974EF12B3EA9463391C46C3387BB2CCD038DC98554D92' }
)
foreach ($package in $packages) {
    $packageJson = Join-Path $sdkPath ($package.Folder + '/package.json')
    if ((Test-Path -LiteralPath $packageJson) -and (Get-Content -LiteralPath $packageJson -Raw | ConvertFrom-Json).version -eq $puertsVersion) { continue }
    $archive = Join-Path $sdkPath $package.Asset
    if ($PackageDirectory) {
        Copy-Item -LiteralPath (Join-Path $PackageDirectory $package.Asset) -Destination $archive
    } elseif (!(Test-Path -LiteralPath $archive)) {
        $release = "https://github.com/Tencent/puerts/releases/download/Unity_v$puertsVersion/"
        Invoke-WebRequest -UseBasicParsing -Uri ($release + $package.Asset) -OutFile $archive
    }
    if ((Get-FileHash -LiteralPath $archive).Hash -ne $package.Sha) { throw "Unexpected archive checksum: $archive" }
    tar.exe -xzf $archive -C $sdkPath
    if ($LASTEXITCODE -or !(Test-Path -LiteralPath $packageJson)) { throw "Package extraction failed: $archive" }
}

# The stage loads a model by its `ModelSpec.asset` and a ground texture by its `textureAsset`.
$resources = Join-Path $projectPath 'Assets/Resources'
foreach ($old in @('PracticeModels', 'PracticeModels.meta', 'PracticeGround.png', 'PracticeGround.png.meta')) {
    $oldPath = Join-Path $resources $old
    if (Test-Path -LiteralPath $oldPath) { Remove-Item -LiteralPath $oldPath -Recurse -Force }
}
$modelsPath = Join-Path $resources 'StageModels'
New-Item -Path $modelsPath -ItemType Directory -Force | Out-Null
# Every hero's default outfit under its id (heroes without one wear their stand-in body), and
# the turrets the default Hof deploys under their file names.
$charactersPath = Join-Path $repoPath 'public/assets/raid/characters'
foreach ($hero in Get-ChildItem -LiteralPath $charactersPath -Directory) {
    $model = Join-Path $hero.FullName "models/$($hero.Name)-default.glb"
    if (!(Test-Path -LiteralPath $model)) { $model = Join-Path $hero.FullName "models/fallback/$($hero.Name).glb" }
    if (Test-Path -LiteralPath $model) { Copy-Item -LiteralPath $model -Destination (Join-Path $modelsPath "$($hero.Name).glb") }
}
Get-ChildItem -LiteralPath (Join-Path $charactersPath 'hof/turrets') -Filter 'hof-default-*.glb' |
    Copy-Item -Destination $modelsPath
Copy-Item -LiteralPath (Join-Path $repoPath 'public/assets/monsters/green-blob.glb') -Destination (Join-Path $modelsPath 'slime.glb')
# Images inks name by asset (painted effect particles) and the metal masks of hero finishes.
$imagesPath = Join-Path $resources 'StageImages'
New-Item -Path $imagesPath -ItemType Directory -Force | Out-Null
Get-ChildItem -LiteralPath (Join-Path $repoPath 'public/assets/raid/combat-feedback/particles') -Filter '*.png' |
    Copy-Item -Destination $imagesPath
Get-ChildItem -Path (Join-Path $charactersPath '*/materials/*-default-orm.png') | Copy-Item -Destination $imagesPath
# Unity cannot import WebP. Decode the web ground texture once into a lossless PNG.
$texturesPath = Join-Path $resources 'StageTextures'
New-Item -Path $texturesPath -ItemType Directory -Force | Out-Null
$groundSource = Join-Path $repoPath 'public/assets/raid/arena/textures/rock_pitted_mossy_diff_1k.webp'
$groundTarget = Join-Path $texturesPath 'ground.png'
if (!(Test-Path -LiteralPath $groundTarget) -or (Get-Item -LiteralPath $groundSource).LastWriteTimeUtc -gt (Get-Item -LiteralPath $groundTarget).LastWriteTimeUtc) {
    # uv reports downloads on stderr; its exit status says whether the conversion worked.
    & {
        $ErrorActionPreference = 'Continue'
        uv run --no-project --python 3.13 --with pillow==13.0.0 python -c "import sys; from PIL import Image; Image.open(sys.argv[1]).convert('RGB').save(sys.argv[2], optimize=True)" $groundSource $groundTarget
    }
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
