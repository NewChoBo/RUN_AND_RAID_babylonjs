# 전투 코어 네이티브 PoC

게임의 TypeScript 함수를 직접 가져와 30Hz에서 방향 이동, 점프, 방어력·보호막·체력, 스킬 쿨다운을 시뮬레이션한다. 각 60틱 동안 기본 점프, 이단 점프, 기본 점프 순으로 실행한다. 공중 점프 허용 횟수, 착지와 재점프, 피해 반올림, 보호막 소진, 쿨다운이 끝나는 틱, 처치 후 공격 차단을 확인한다.

Node에서 별도로 계산한 체크포인트 19개와 초기화 후 재실행 결과를 확인한다. Windows에서는 C 호스트가 scriptc 정적 라이브러리를 직접 호출하고, WASM에서는 Node의 WASI Preview 1 호스트가 같은 함수를 호출한다. 각 대상의 186개 스냅샷을 Node 결과와 허용 오차 없이 비교한다. 보호막이 소진되면 스냅샷의 잔여 보호막 값은 `-1`이다.

## 실행

Windows x64, Node.js 24, scriptc 0.5.1, Zig 0.16.0을 사용한다. 저장소 밖에 빌드 도구를 설치한다. [scriptc 플랫폼 지원](https://scriptc.dev/docs/platforms) · [Zig 다운로드](https://ziglang.org/download/)

```powershell
$toolchain = Join-Path $env:TEMP 'run-and-raid-aot-scriptc-0.5.1'
npm install --prefix $toolchain --no-save --package-lock=false scriptc@0.5.1 @scriptc/runtime-win32-x64-msvc@0.5.1 @scriptc/runtime-wasm32-wasi@0.5.1
$zig = 'C:\path\to\zig.exe'
node tools/native-poc/check.mjs $toolchain $zig
```

Node 기준값만 확인할 때는 `node tools/native-poc/check.mjs --node-only`를 실행한다. 빌드 산출물은 실행 때 출력하는 임시 폴더에 생성된다.

## 범위

`reset / step / read`는 단일 전투 상태를 가진 검증용 인터페이스다. 위치는 조준 방향과 주어진 속도를 사용해 계산하고, 공격 대상은 사거리 안에 고정한다. 전체 매치·리플레이, 가속·충돌, 영웅 로딩, 동시 인스턴스, 브라우저 WASI 어댑터, Unity·Unreal 연동은 별도 검증 대상이다.

## 엔진 이식 시 경기 결과 비교

[규칙 100 해머 봇전](../../tests/fixtures/raid/hammer-current.replay.json)은 게임의 다시 보기에서 열 수 있다. [원 경기의 체크포인트](../../tests/fixtures/raid/hammer-current.trace.json)에는 네 좌석의 위치·체력·부활·쿨다운, 팀별 마차 피해, 직전 체크포인트 이후의 모든 피격이 들어 있다. 피격 배열의 각 행은 틱, 공격자, 대상, 스킬, 체력 변화량, 흡수량 순이다. [회귀 테스트](../../tests/integration/raid/raid-combat-baseline.test.mjs)는 두 번 독립적으로 재생해 원 경기와 비교한다. 다른 런타임의 규칙 100 출력은 다음 명령으로 비교한다.

```powershell
node tools/native-poc/compare-match.mjs --current --reference
node tools/native-poc/compare-match.mjs --current --compare C:\path\to\engine-trace.json
```

[해머 봇전 기준 경기](../../tests/fixtures/raid/hammer-bot-match.json)는 규칙 61로 진행된 30Hz 리플레이다. 새 엔진의 검증 호스트는 `tape`의 영웅, 장비, 입력을 재생하고 `checkpoints`에 있는 틱과 경기 종료 시점의 상태를 JSON으로 기록한다. 웹 기준 경기 테스트와 새 엔진 출력은 같은 비교 함수를 사용한다.

```powershell
node tools/native-poc/compare-match.mjs --reference
node tools/native-poc/compare-match.mjs --compare C:\path\to\engine-trace.json
```

`--reference`가 출력하는 필드와 배열 순서를 출력 형식으로 사용한다. 각 체크포인트에서 지정한 좌석만 기록한다. 좌표는 마차 기준 미터로 변환해 `x`(가로), `z`(전방), `height`(높이)를 기록한다. 좌표 허용 오차는 0.0001m다. 틱·피격 순서·체력·부활·쿨다운·마차 피해·최종 승패는 정확히 일치해야 한다. 틱 N의 입력은 체크포인트 N을 기록한 뒤, N+1로 진행하기 전에 적용한다.

이 경기로 검증하는 범위는 기록된 버전의 전투 재현이다. 현재 마차전 규칙은 99이고 현재 리플레이 플레이어는 이 기록을 거부한다([보관 경기 검사](../../tests/integration/raid/raid-combat-baseline.test.mjs)). `--reference`는 저장된 값을 출력할 뿐 지금 코드로 다시 계산하지 않는다. 현행 코드를 다른 런타임에서 비교하려면 [제작 프레임워크 계획 1](../../docs/architecture/FRAMEWORK.md#계획)의 현행 기준 경기를 쓴다. 자유 이동 전장, 각 엔진의 렌더링과 조작감은 별도 플레이 장면으로 검증한다.

## 최신 생존전 코어의 JavaScript 호스트 검증

`check-practice.mjs`는 현재 웹 생존전과 같은 `HeroPractice`와 실제 영웅 정의를 단일 JavaScript 파일로 묶는다. 슬라임과 해머의 교전, 롱샷의 대상 지정 궁극기와 이동 중 공중 스킬을 각각 150틱 실행한다. 원본 TypeScript 결과를 기준으로 틱, 시전과 피격, HP, 쿨다운은 정확히 비교하고 위치와 높이는 0.0001m 오차를 허용한다.

웹 생존전과 검증 코드는 같은 `step(input)`을 사용한다. `previewSkill`과 `previewRepeat`는 월드 지점이나 대상 슬롯에서 조준 결과를 계산하고, 실제 시전은 틱에 적용할 때 다시 판정한다. `releaseControls`는 틱을 진행하지 않고 제트를 해제한다. 검증 기록은 `readSnapshot()`으로 복사하며, 현재 Babylon의 애니메이션과 FX는 별도로 전투 상태를 읽는다.

[PracticeSession](../../src/game/survivors/practice-session.ts)은 브라우저와 네이티브 호스트가 공유하는 입력·조준·스냅샷 계약이다. 번들의 `RaidPracticeProbe.openPracticeSession('hammer', 'slime')`를 호출하면 이 계약의 객체를 반환한다. 호스트는 `tickRate`에 맞춰 입력을 전달하고 사본인 스냅샷을 읽는다.

```powershell
node tools/native-poc/check-practice.mjs

$quickjs = Join-Path $env:TEMP 'run-and-raid-quickjs-0.32.0'
npm install --prefix $quickjs --no-save --package-lock=false quickjs-emscripten@0.32.0
node tools/native-poc/check-practice.mjs --quickjs $quickjs
```

출력에 표시된 임시 폴더의 `practice.js`를 호스트에서 실행하고 `RaidPracticeProbe.runPracticeTrace()`가 반환하는 Promise를 처리한다. 결과 객체를 JSON으로 저장한 뒤 비교한다.

```powershell
node tools/native-poc/check-practice.mjs --compare C:\path\to\engine-trace.json
```

기본 실행은 Node의 격리된 JavaScript 컨텍스트에서 번들을 실행한다. QuickJS 옵션은 별도의 JavaScript 엔진에서도 같은 번들을 검증한다.

`RaidPracticeProbe.runPresentationProbe()`는 같은 번들에서 공용 카메라 기준 이동 방향, 지면 조준, 체력과 보호막 상태를 계산한다. 기본 검사와 QuickJS 옵션에서 브라우저 없이 이 값을 비교한다. 이 호출은 기존 `runPracticeTrace()`의 경기 비교 형식을 그대로 사용할 수 있도록 별도 진입점으로 둔다.

### Unity 에디터에서 실행

`engines/unity/`에 빈 Unity 프로젝트를 만들고 [PuerTS 3.0.5](https://github.com/Tencent/puerts/releases/tag/Unity_v3.0.5)의 Core와 Quickjs 패키지를 추가한다. [에디터 스크립트](unity/RaidPracticeProbe.cs)를 프로젝트의 `Assets/Editor`에 복사한다. PowerShell에서 `RAID_PROBE_BUNDLE`을 생성된 `practice.js`의 절대 경로로, `RAID_PROBE_TRACE`를 기록할 JSON의 절대 경로로 지정한다.

Unity 에디터를 `-batchmode -nographics -quit -projectPath <Unity 프로젝트> -executeMethod RaidPracticeProbe.Run -logFile <로그 파일>`로 실행하고, 생성된 JSON을 `--compare`로 검사한다. Windows Unity 6000.6.0f1 에디터에서 300틱 일치를 확인했다. 이 경로는 전투 시뮬레이션을 실행한다. 패키징과 실제 입력·카메라·애니메이션 연동은 이후 빌드에서 검증한다.

### Unreal 5.9 프로젝트 준비

UE 5.9에서 빈 C++ 게임 프로젝트를 만들고 저장소의 `engines/unreal/`에 프로젝트 파일이 오도록 한다. [PuerTS](https://puerts.github.io/en/docs/puerts/unreal/install/)를 프로젝트의 `Plugins/Puerts/`에 설치한 뒤 에디터 타깃을 빌드한다. Windows 빌드에서 `NetFxSDK` 오류가 나면 Visual Studio Installer의 개별 구성 요소에서 **.NET Framework 4.8 SDK**를 추가한다. [Microsoft 설치 안내](https://learn.microsoft.com/en-us/dotnet/framework/install/guide-for-developers)

에디터 타깃이 빌드되면 PuerTS 호스트에서 같은 `practice.js`를 로드하고 JSON을 출력해 `--compare`로 검사한다. UE 5.9 Windows 검증에서 SDK 설치 후 PuerTS Unreal 1.0.9 QuickJS 패키지의 C++ 컴파일 오류가 확인됐다. Unreal 호스트 실행과 패키징은 검증 대기 상태다.

## 웹 렌더러 비교

`npm run dev`로 서버를 실행하고, 로비에서 **설정 → 그래픽 → 렌더러**를 연다. 기본값은 Babylon.js다. Babylon.js와 Three.js는 엔진 계약 `EngineStage`로 같은 장면을 그린다. 구조는 [엔진 구조](../../docs/architecture/ENGINE.md)에 있다.

Unity Web 빌드가 있으면 해머·슬라임 생존전의 **설정 → 그래픽 → 렌더러**에서 Unity를 선택할 수 있다. Unity는 아직 이전 계약인 [SurvivalView](../../src/platform/browser/rendering/survivors/survival-view.ts)를 쓴다. Unreal 웹 어댑터는 아직 구현되지 않았다. UE 5.9의 Wasm 툴체인은 Emscripten 6.0.10을 요구한다. 설치 뒤 `RunUAT.bat Turnkey -command=VerifySdk -platform=Wasm`로 확인할 수 있다. [Unity 웹 빌드](../../engines/unity/README.md) · [UE 5.9 WebAssembly 패키징](https://dev.epicgames.com/documentation/unreal-engine/packaging-your-project-for-webassembly)
