param(
    # The engine's root folder, holding Engine/. A source build at the usual place when unset.
    [string] $Engine = $(if ($env:UE_ROOT) { $env:UE_ROOT } else { 'E:\EpicGames\UE_5.9p2_src' }),
    # Bake only the stage files whose path below `public` matches one of these globs.
    [string[]] $Only = @(),
    # The installed font family labels are drawn with. Noto Sans KR (OFL) ships with Windows 11.
    [string] $FontFamily = 'Noto Sans KR',
    # A .ttf or .otf to draw labels with instead of an installed family; give its family too.
    [string] $FontFile = '',
    [switch] $SkipBuild,
    [switch] $SkipBake,
    # Open the host after the bake: it waits for the game's page on ws://127.0.0.1:7782.
    [switch] $Run,
    [string] $Shots = ''
)

$ErrorActionPreference = 'Stop'
$projectPath = $PSScriptRoot
$repoPath = (Resolve-Path (Join-Path $projectPath '../..')).Path
$project = Join-Path $projectPath 'RaidHost.uproject'
$binaries = Join-Path $Engine 'Engine/Binaries/Win64'
if (!(Test-Path -LiteralPath (Join-Path $binaries 'UnrealEditor.exe'))) { throw "Unreal editor missing below $Engine" }

# The derived data (shaders, imported meshes) stays with the project, not beside the engine.
$cache = Join-Path $projectPath 'DerivedDataCache'
[Environment]::SetEnvironmentVariable('UE-LocalDataCachePath', $cache, 'Process')
[Environment]::SetEnvironmentVariable('UE-ZenSubprocessDataPath', (Join-Path $cache 'Zen'), 'Process')

if (!$SkipBuild) {
    # Only the project and its plugin: engine modules come built, and must not be built again.
    & (Join-Path $Engine 'Engine/Build/BatchFiles/Build.bat') RaidHostEditor Win64 Development "-Project=$project" -WaitMutex -NoEngineChanges
    if ($LASTEXITCODE) { throw 'RaidHost build failed.' }
}

if (!$SkipBake) {
    # Step one, outside the engine: every file a stage can name, as the importer reads it best.
    $work = Join-Path $projectPath 'Intermediate/StageBake'
    & {
        # uv reports downloads on stderr; its exit status says whether the step worked.
        $ErrorActionPreference = 'Continue'
        uv run --no-project --python 3.13 --with pillow==13.0.0 python (Join-Path $projectPath 'Bake/prepare_assets.py') (Join-Path $repoPath 'public') (Join-Path $repoPath 'src/content/locales') $work @Only
    }
    if ($LASTEXITCODE) { throw 'Preparing the stage files failed. Install uv: https://docs.astral.sh/uv/' }
    # Step two, inside the editor: the engine's glTF importer, the label font and the list.
    $script = (Join-Path $projectPath 'Bake/import_assets.py').Replace('\', '/')
    $plan = (Join-Path $work 'plan.json').Replace('\', '/')
    $env:RAID_LABEL_FONT = $FontFamily
    $env:RAID_LABEL_FONT_FILE = $(if ($FontFile) { (Resolve-Path -LiteralPath $FontFile).Path } else { '' })
    $list = Join-Path $projectPath 'Content/StageAssets/stage-assets.json'
    $started = Get-Date
    & (Join-Path $binaries 'UnrealEditor-Cmd.exe') $project -run=pythonscript "-script=$script $plan" -AllowCommandletRendering -unattended -nop4 -nosplash -NoSound
    # Rendering is on for the stage's materials to compile. The commandlet fails on any error in its log, also on those of engine parts the host leaves off;
    # the bake worked when it wrote the list.
    if (!(Test-Path -LiteralPath $list) -or (Get-Item -LiteralPath $list).LastWriteTime -lt $started) { throw 'Importing the stage files failed. See engines/unreal/Saved/Logs.' }
    $global:LASTEXITCODE = 0
    $content = Join-Path $projectPath 'Content'
    $size = (Get-ChildItem -LiteralPath $content -Recurse -File | Measure-Object Length -Sum).Sum
    Write-Host ('Baked content: {0:N0} MB in {1}' -f ($size / 1MB), $content)
}

if ($Run) {
    $arguments = @($project, '-game', '-windowed', '-ResX=1280', '-ResY=720')
    if ($Shots) { $arguments += @("-RaidShots=$Shots", '-RaidShotEvery=1.5', '-RaidShotCount=3') }
    & (Join-Path $binaries 'UnrealEditor.exe') @arguments
}
