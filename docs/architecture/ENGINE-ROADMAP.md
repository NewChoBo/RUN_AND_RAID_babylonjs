# 엔진 로드맵

[엔진 구조](ENGINE.md)의 목표에 이르는 단계와 남은 일이다. 단계가 끝날 때마다 모든 렌더러가 동작하고 `npm run check`와 `npm test`가 통과해야 한다. 계약은 생존전에서 만들고 레이드에서 검증한 뒤 `1.0`으로 고정했다.

## 진행 상황

Babylon과 Three는 0~5단계와 패키지 분리를 마쳤다. Three 드라이버는 2026-12-11에 지웠다(태그 `three-driver-final`). 아래의 Three 항목은 그때까지의 기록이다. 2026-12-04에는 Unity 드라이버 전환과 Unreal 드라이버를 차기 작업으로 정했으나, 2026-12-09에 순서를 바꿨다. Babylon 화질 측정과 웹 샘플이 먼저이고, Unity는 작은 호스트 실험의 결과로 전환 범위를 정한다([제작 프레임워크 F5](FRAMEWORK.md#결정)). Unity 쪽은 [준비 스크립트](../../engines/unity/setup.ps1)가 Unity 6000.6.0f1 에디터에서 돌리는 검사로 확인하며, 2026-12-04의 코드에서 통과했다. 드라이버 전환은 아직 시작하지 않았다.

| 단계 | 내용                          | Babylon·Three                          | Unity                                       |
| ---- | ----------------------------- | -------------------------------------- | ------------------------------------------- |
| 0    | 기준선                        | 완료                                   | 생존전 캡처만                               |
| 1    | 계약에서 조준·질의 빼기       | 완료                                   | 완료                                        |
| 2    | 코어 계약과 생존전 드라이버   | 완료                                   | 전송 형식과 C# 계약 생성까지. 전환은 미착수 |
| 3    | FX 드로우 리스트              | Babylon `custom`을 공용 어휘로 이관 중 | 미착수                                      |
| 4    | 애니메이션 통합               | 완료                                   | 미착수                                      |
| 5    | 레이드 이전, 계약 `1.0`       | 완료                                   | 해당 없음                                   |
| —    | 패키지 분리                   | 완료                                   | 미착수                                      |
| 6    | Unity 드라이버 전환과 새 엔진 | —                                      | 호스트 실험 뒤 범위 결정                    |

현재 규모는 다음과 같다. game·content·presentation은 그 계층에서 가져오는 import 수다.

| 위치                            | 파일 | 줄     | game | content | presentation |
| ------------------------------- | ---- | ------ | ---- | ------- | ------------ |
| `engine-core`                   | 23   | 2,060  | 0    | 0       | 0            |
| `engine-driver-babylon`         | 14   | 1,685  | 0    | 0       | 0            |
| `engine-driver-three`           | 7    | 1,215  | 0    | 0       | 0            |
| `src/platform/browser/babylon/` | 76   | 10,083 | 109  | 46      | 55           |
| `src/platform/browser/three/`   | 2    | 14     | 0    | 0       | 0            |
| `src/platform/browser/unity/`   | 5    | 326    | 0    | 0       | 2            |

import 수의 기준값은 [어댑터 상한 검사](../../tests/unit/engine/engine-adapter-budget.test.mjs)에 있고, 파일과 줄 수는 2026-12-04 값이다. 0단계 시점에는 Babylon 어댑터가 92개 파일 11,527줄에 import 238회, Three 어댑터가 14개 파일 2,438줄에 67회였다.

## 끝난 단계

### 0단계. 기준선

이후 단계의 변화를 재는 도구 네 가지를 만들었다. 지금도 회귀 확인에 쓴다.

**어댑터 import 상한.** [검사](../../tests/unit/engine/engine-adapter-budget.test.mjs)가 `src/platform/browser/{babylon,babylon-lite,unity}/`의 `src/game`·`src/content`·`src/presentation` import 수를 상한과 비교한다. 수가 늘면 실패하고, 줄었는데 상한을 낮추지 않아도 실패한다. 드라이버 패키지는 자기 파일·코어·자기 SDK만 가져오는지 검사한다. 파일과 줄 수는 진단 출력으로 남긴다.

**조준 일치.** [검사](../../tests/integration/engine/engine-aim-parity.test.mjs)가 생존전·레이드 카메라와 두 화면 크기에서 커서 격자를 훑어 지면 조준점, 사거리 제한, 선택 대상을 공용 뷰포트, Three 카메라, Babylon 카메라에서 비교한다. 두 엔진의 카메라 투영 코드는 [테스트 보조 파일](../../tests/fixtures/)에만 있다.

**기준 화면.** [`capture-baseline.mjs`](../../tools/engine/capture-baseline.mjs)가 빈 페이지에서 렌더러를 직접 열고, 같은 입력(정지 60틱, 이동 30틱, 스킬 네 개의 조준과 시전)을 고정 틱으로 진행하며 14개 시점을 저장한다. 생존전은 Babylon·Three·Unity Web, 레이드는 Babylon·Three다. 페이지 시계를 틱 사이에 멈추므로 같은 틱의 화면을 화소 단위로 비교할 수 있다. `manifest.json`에는 브라우저 버전과 장면별 백엔드, GPU 식별 정보, 드로잉 버퍼 해상도, 기기 픽셀 비율, 호스트가 요청한 그래픽 설정을 기록한다. GPU 정보의 상세도는 브라우저가 제공하는 범위에 따른다. 결과는 `output/playwright/engine-baseline/<이름>/`에 `index.html` 비교표와 함께 생기고 저장소에는 넣지 않는다.

```powershell
npx -y -p playwright node tools/engine/capture-baseline.mjs phase1
npx -y -p playwright node tools/engine/capture-baseline.mjs --compare baseline phase1
```

[조명 비교](FRAMEWORK.md#babylon-조명-비교)는 같은 장면을 기본 조명으로 한 번, 실험 옵션으로 한 번 실행한다. `--profile`은 실제 브라우저 시계에서 화면 갱신 간격과 GPU 소요 시간(ms)을 재고, 이후 새 장면에서 고정 틱 화면을 찍는다. GPU 타이머를 쓸 수 없는 기기에서는 `manifest.json`의 `gpuMs`가 `null`이다.

```powershell
npx -y -p playwright node tools/engine/capture-baseline.mjs base --only survival/babylon,raid/babylon --profile
npx -y -p playwright node tools/engine/capture-baseline.mjs ibl --only survival/babylon,raid/babylon --look-trial ibl --profile
```

비교는 프레임마다 평균 채널 차이와 눈에 띄게 달라진 화소 비율을 낸다. 설치된 Chrome을 쓰며, 그래픽 장치가 다르면 화소가 달라지므로 기준과 비교 대상은 같은 기기에서 찍는다. `--only conformance/three,conformance/babylon`은 드라이버 적합성 장면만 찍는다.

**실시간 비교.** 아래 명령이 띄우는 [비교 화면](../../tools/engine/compare.html)은 왼쪽에 저장된 기준 캡처를, 오른쪽에 현재 코드가 같은 [시나리오](../../tools/engine/scripted-stages.js)를 같은 틱까지 실행한 화면을 놓는다. 시점을 고르고, 겹쳐 보거나, 달라진 화소를 표시하거나, 그 틱부터 이어서 진행할 수 있다. 캡처는 기준으로 삼을 리비전에서만 찍는다.

```sh
node tools/engine/capture-baseline.mjs --live phase1
```

### 1단계. 계약에서 빼기

생존전의 조준과 질의를 렌더러 밖으로 옮겼다.

- [`createPracticeAim`](../../src/presentation/field/practice-aim.ts)이 마지막 프레임의 카메라, 공용 렌즈, 화면 사각형으로 지면 조준점, 배치, 대상 선택, 피해 숫자 위치를 답한다. 어댑터에는 질의 코드가 없다.
- 대상 선택은 [`pickActorBox`](../../packages/engine-core/src/runtime/pick.ts)가 보이는 배우의 상자를 투영해 고른다(D2).
- 체력바 크기, 머리 높이, 연습 표적의 치수와 색, 피해 숫자 높이는 [`field-assets.ts`](../../src/content/combat/field-assets.ts)에 있다.
- 어댑터는 `matchMedia`와 URL 쿼리를 읽지 않는다. 호스트가 값을 넘긴다.

Unity가 쓰는 [`PracticeView`](../../src/platform/browser/rendering/practice-view.ts)와 [`createPracticeFrames`](../../src/presentation/field/practice-frame.ts)는 이 단계의 계약이다. Unity 드라이버를 전환하면 지운다.

### 2단계. 코어 계약과 생존전 드라이버

- **계약과 런타임.** [`contract/`](../../packages/engine-core/src/contract/)에 드라이버·무대(`StageSpec`)·프레임(`Frame`)·옵션(`RenderOptions`)·모델 보고(`AssetReport`)가 있다. [`openStage`](../../packages/engine-core/src/runtime/stage-session.ts)가 드라이버를 열어 `StageSession`을 주고, 뷰포트와 상자 피킹은 세션이 마지막 프레임의 카메라로 답한다.
- **장면 빌더.** [`practice-scene.ts`](../../src/presentation/field/practice-scene.ts)의 `practiceStageSpec`이 지형·소품·조명·모델을, `createPracticeScene`이 프레임을 낸다. 지형 높이와 색, 바위 배치를 여기서 한 번 계산하므로 엔진별 지형 코드가 없다.
- **옵션.** 호스트가 기기 설정을 `RenderOptions`로 바꿔 열 때 넘기고, 바뀐 항목만 `setOptions`로 보낸다. `src/platform/browser/babylon/`은 기기 설정 모듈을 가져오지 않는다.
- **상자.** 두 드라이버가 불러온 모델에서 잰 상자를 `AssetReport`의 같은 형식(`foot`, `head`, `halfWidth`, `halfDepth`)으로 보고한다.
- **전송.** [`wire.ts`](../../packages/engine-core/src/contract/wire.ts)가 브리지용 평탄 스키마이고 [`wire-codec.ts`](../../packages/engine-core/src/runtime/wire-codec.ts)가 프레임·무대·옵션·보고를 바꾸고 되돌린다. 받는 엔진이 그리지 못하는 `custom`은 보내는 쪽에서 `fallback`으로 바꾼다. 코덱은 `Hello`와 `Stage`를 읽을 때 계약 버전을 대조한다. [`unity-contract.mjs`](../../tools/engine/unity-contract.mjs)가 같은 스키마에서 [`StageContract.cs`](../../engines/unity/Assets/Scripts/StageContract.cs)를 만들고 [전송 검사](../../tests/unit/engine/engine-wire.test.mjs)가 저장소의 파일과 대조한다.

전송 비용은 [`measure-transport.mjs`](../../tools/engine/measure-transport.mjs)로 페이지 쪽만 쟀다. 노드 11개(포즈 레이어 3개씩)와 프리미티브 303개인 프레임 2,000개를 Node 24에서 세 번 돌린 값이다.

| 항목                        | 평균         | p95          |
| --------------------------- | ------------ | ------------ |
| 평탄화(`encodeFrame`)       | 0.02 ms      | 0.04 ms      |
| JSON 쓰기(`JSON.stringify`) | 0.40–0.45 ms | 0.71–0.80 ms |
| JSON 읽기(`JSON.parse`)     | 0.45–0.50 ms | 0.81–0.95 ms |

2026-12-04 측정에서 JSON 문자열은 프레임당 83.0 KiB(60 fps에서 초당 4.9 MiB)이고, 보내는 쪽 비용은 60 fps 프레임 시간의 약 2.5–2.8%다. 읽기는 V8로 대신 잰 값이라 Unity의 `JsonUtility`와 `SendMessage` 문자열 복사 비용은 들어 있지 않다. 크기의 대부분은 자릿수가 긴 실수다.

```powershell
node --experimental-strip-types tools/engine/measure-transport.mjs
```

2026-12-09(`a4a26433`)에 같은 도구를 다시 돌린 값과 쓸 수 있는 범위는 [과거 증적의 범위](FRAMEWORK.md#과거-증적의-범위)에 있다. 마차전·5대5의 브라우저 측정값과 재현 명령은 [실제 경기 비용](FRAMEWORK.md#실제-경기-비용)에 있다.

### 3단계. FX 드로우 리스트

- **프리미티브.** `sprite`와 `beam`을 추가했다. `shape`는 `pitch`·`roll`로 기울고 `surface`가 `lit`·`flat`·`shell`을 고른다. 모양에 `octahedron`이 생겼다. 광원 마스크는 [`runtime/light-mask.ts`](../../packages/engine-core/src/runtime/light-mask.ts)에 있다.
- **드로우 리스트.** [`combatEffectDraws`](../../src/presentation/combat/effects/combat-effect-draws.ts)가 공격·장판·비행체·피격 FX를 `Draw` 목록으로 낸다. 장면 빌더가 이 목록을 `custom`의 `fallback`에 넣고, 엔진 전용 FX를 등록한 드라이버(Babylon)에는 빈 목록을 보낸다.
- **Three.** 엔진 전용 FX 코드를 지웠다. 생존전과 레이드 모두 이 목록을 드라이버의 프리미티브로 그린다.
- **Babylon.** 드라이버가 모든 프리미티브를 그리지만, 생존전과 레이드는 자체 FX(`custom`)를 쓴다. `custom` 등록을 임시로 빼면 공용 목록만으로 Three와 같은 FX가 나오는 것을 확인했다.
- **영웅 분기.** 공용 효과 파일과 `combatEffectDraws`의 영웅 id·키트 분기를 [영웅 FX 설정](../../src/content/combat/hero-fx/types.ts)으로 옮겼다. 무기 잔상(`weaponTrail`), 부착물(`attachment`), 시전 색(`castColors`), 수호 구슬(`wardOrb`), 충전 섬광(`chargeFlash`), 화살(`arrowColors`·`shotDraw`)이다. Babylon의 영웅 폴더(`effects/heroes/<영웅>/`)에는 자기 영웅의 주자와 투사체를 키트로 고르는 코드가 남아 있다.

### 4단계. 애니메이션 통합

- **포즈 샘플러.** Babylon 드라이버의 [`pose.ts`](../../packages/engine-driver-babylon/src/pose.ts)가 glTF 테이크의 키를 직접 읽어 `PoseLayer`를 뼈에 적용한다. 애니메이션 그룹은 재생하지 않는다. 마스크는 `ModelSpec.masks`의 뼈 이름 패턴으로 나누고, 어느 레이어도 움직이지 않는 뼈는 모델을 불러온 자세로 돌아간다.
- **전환.** [`LayeredPoseResolver`](../../src/presentation/actors/layered-pose.ts)가 레이어 목록을 직접 낸다. 전신 클립이 바뀌면 그때 화면에 나가던 레이어 묶음을 멈춘 채 아래에 깔고 새 클립을 0.1초 동안 위에 섞는다. 멈춘 레이어는 6개까지 유지한다.
- **공용 합성.** [`createActorPoses`](../../src/presentation/actors/actor-poses.ts)가 대기·1회 재생·반복·구간 지정·전투 재생·사망을 레이어로 바꾸고, 두 모드와 두 렌더러가 함께 쓴다.
- **노드 표현.** Babylon 드라이버가 노드의 `tint`와 `opacity`를 적용한다.

[비교 테스트](../../tests/integration/animation/pose-layer-parity.test.mjs)가 이전 구현을 [기준 믹서](../../tests/fixtures/reference-track-mixer.ts)로 남겨 두고, 자기 모델이 있는 영웅 30종의 레이드 각본(대기, 달리기, 정지, 스킬 네 개, 사망)을 두 방식으로 재생해 회전하는 모든 노드를 프레임마다 비교한다. 영웅별 평균 차이는 0.01° 이하, 최대는 0.23°이고 허용 오차는 0.5°다. 이 각본에 점프와 공중 시전은 없다.

### 5단계. 레이드 이전

Babylon과 Three의 레이드가 생존전과 같은 `EngineStage`를 쓴다.

- **장면 빌더.** [`raid-scene.ts`](../../src/presentation/raid/raid-scene.ts)의 `raidStageSpec`이 렌즈·조명·그림자 범위·안개를, `createRaidScene`이 `RaidPresentationFrame`에서 `Frame`을 낸다. 주자는 영웅 모델의 노드와 포즈 레이어, 팀 고리(`ring`), 발밑 그림자(`blob`), 체력바(`bar`), 제트 연료 게이지(`sprite`), 분신(같은 모델의 두 번째 노드)으로 나간다. 모델은 출전 영웅이 정해질 때 `prepare`로 불러오고 그동안은 원기둥(`shape`)을 그린다. 불러오지 못한 모델은 다음 경기에 다시 요청한다.
- **질의.** [`createRaidAim`](../../src/presentation/raid/raid-aim.ts)이 세션 뷰포트와 화면에 나간 장면으로 답한다. 대상은 주자와 마차의 곧은 상자다. 커서 광선이 상자에 닿으면 그 대상을 고르고, 닿지 않으면 조준 반경 안에서 화면상 가장 가까운 상자를 고른다.
- **호스트.** [`raid-stage.ts`](../../src/platform/browser/rendering/raid/raid-stage.ts)가 드라이버로 세션을 열고 장면 빌더와 조준 도우미를 잇는다. 모드 화면은 호스트가 돌려주는 `RaidStage`를 쓴다.
- **Babylon 전용 표현.** [`customs/raid-course.ts`](../../src/platform/browser/babylon/raid/raid-course.ts)가 마차와 지휘관(`raid.wagon`), 번개 장판(`raid.hazard`), 팀 핑과 방위 화살표(`raid.marks`), 훈련장(`raid.training`), 전투 FX와 장비·보호막·검 잔상(`raid.combat`)을 등록한다.
- **구운 협곡.** 둑길·난간·협곡·폭포·성문·지평선은 [구운 GLB](ENGINE.md#구운-배경)이고 [`raid-arena-scenery.ts`](../../src/presentation/raid/raid-arena-scenery.ts)가 모든 드라이버에 같은 노드로 낸다. 처음엔 Babylon `custom`(`raid.arena`)과 `Frame.statics` 대체 표현이었다.
- **대체 표현.** [`raid-arena-draws.ts`](../../src/presentation/raid/raid-arena-draws.ts)가 `custom`이 없는 드라이버의 마차와 번개를 낸다. 마차는 상자와 원기둥, 번개는 넓은 `polyline`과 `beam`, 핑은 상자다. Three는 이것과 공용 FX 목록으로 레이드를 그린다.
- **계약 추가.** 안개, 모델 추가 로드(`prepare`), 모델 인스턴스, 직사각형 지면, 상자 인스턴스, 프레임별 정적 요소 이동, 노드의 `pitch`·`roll`을 넣고 `1.0`으로 고정했다.

### 패키지 분리

3단계 뒤로 앞당겼다(D5). 코어와 두 드라이버가 이미 게임 계층을 import하지 않아 폴더를 옮기는 것으로 끝났다.

- [`packages/engine-core`](../../packages/engine-core/package.json), `packages/engine-driver-three`(지움), [`packages/engine-driver-babylon`](../../packages/engine-driver-babylon/package.json)을 npm 워크스페이스로 묶고 `@run-and-raid/<이름>/<파일>.ts`로 가져온다.
- 패키지는 자기 `package.json`을 따르므로 앱의 `#game`·`#content`·`#presentation` 별칭이 풀리지 않는다. [패키지 검사](../../tests/unit/engine/engine-adapter-budget.test.mjs)와 [경계 테스트](../../tests/unit/architecture/engine-boundary.test.mjs), lint가 경계를 지킨다.
- 패키지는 빌드 산출물 없이 TypeScript 원본을 그대로 내보내고, 공개 진입점을 따로 추리지 않았다.

### 화면 분리

엔진 계약과 별개로 모드 화면에서 구동 코드를 떼어 냈다.

- **프레임 시계.** [`FrameTickClock`](../../src/game/session/frame-tick-clock.ts)이 프레임 간격과 고정 틱 진행, 다음 틱까지의 비율을 맡고 생존전과 레이드의 로컬 경기가 함께 쓴다.
- **레이드.** [레이드 화면](../../src/features/raid/battle/run-and-raid.ts)은 로비와 경기 전환을 맡는다. [입력](../../src/features/raid/battle/raid-battle-input.ts)과 [렌더 루프](../../src/features/raid/battle/raid-battle-frames.ts)를 분리했고, 경기 구동은 [로컬](../../src/features/raid/battle/raid-local-session.ts)·[Photon](../../src/features/raid/battle/raid-online-session.ts)·[리플레이](../../src/features/raid/battle/raid-replay-session.ts) 세션이 맡는다.
- **생존전.** [프레임 루프](../../src/features/combat/field-frames.ts), [입력 → 명령 변환](../../src/features/combat/field-input.ts), [조준 판단](../../src/features/combat/field-aim.ts), [키보드](../../src/features/combat/field-keys.ts), [HUD](../../src/features/combat/field-hud.ts)를 분리했다. 화면 본체에는 세션 시작, 설정과 렌더러 전환, 모듈 연결이 남는다.
- **호스트.** 고를 수 있는 렌더러 목록, 시작 렌더러와 Babylon 폴백은 [캔버스 호스트](../../src/platform/browser/rendering/practice-render-host.ts)가 정한다. 기기 설정을 `RenderOptions`로 바꾸는 일은 두 모드가 [`stage-options.ts`](../../src/platform/browser/rendering/stage-options.ts)를 함께 쓴다.
- **오디오.** 생존전 효과음과 브라우저 오디오 잠금 해제는 레이드의 `raid-audio.ts`처럼 [`field-audio.ts`](../../src/platform/browser/audio/field-audio.ts)가 맡는다.

명령 변환은 공유하지 않았다. 생존전은 틱마다 방향 벡터와 한 번짜리 점프·스킬을 넘기고, 레이드는 조향 값과 명령 이름을 세션에 보내서 형식이 다르다.

## 이전 구현과 달라진 동작

기준 화면이나 이전 빌드와 비교할 때 아래 차이는 의도한 것이다.

- **대상 선택.** Babylon의 메시 경계 피킹을 곧은 상자로 바꿨다. 무기나 망토 끝을 눌러도 잡히던 대상이 몸통 상자 기준으로 잡힌다. 레이드에서 커서 아래 지점은 도로 메시 대신 높이 0의 평면에서 구한다.
- **모션 전환.** 전신 동작이 끝난 뒤 보폭이 시작될 때 하체가 0.1초 동안 섞인다. 이전 믹서는 하체를 한 번에 바꿨다. Babylon 생존전의 슬라임과 Three 레이드 주자의 클립 전환도 0.1초 동안 섞인다. `idle` 클립이 없는 모델이 발을 고정하면 하체가 재생 중인 클립을 따른다.
- **팀 고리.** 조명을 받는 토러스에서 단색 고리가 됐다. 색은 이전 화면에 맞췄고 음영은 없다.
- **체력바.** 모델을 불러오는 동안의 높이가 모든 영웅에서 같다.
- **Three.** 지면 색을 sRGB에서 보간하고 조준 고리 굵기가 Babylon과 같다. 레이드는 드라이버의 조명, Babylon과 같은 체력바·고리 치수, 영웅 크기 1배를 쓰고 분신·제트 연료 게이지·기본 공격 범위선이 나온다. 전장은 대체 표현이 그려 둥근 언덕이던 절벽이 각진 바위가 됐다. 지면 균열은 `polyline`이라 끝으로 갈수록 가늘어지는 모양이 없다.
- **모델 접지.** 자기 크기가 없는 영웅 모델(렌드, 바스티온, 라임)은 드라이버가 발을 지면에 맞춘다.

## 남은 일

### Unity 드라이버 전환 (호스트 실험 뒤)

2~4단계의 Unity 항목이다. [제작 프레임워크 계획 5](FRAMEWORK.md#계획)의 호스트 실험에서 도착하지 않거나 그릴 수 없는 필드를 확인한 뒤, 아래 중 할 범위를 정한다. C# 변경은 [준비 스크립트](../../engines/unity/setup.ps1)가 에디터에서 돌리는 150틱 검사로 확인한다.

- C# `Practice*`를 `StageContract`를 읽는 범용 `Stage*`로 바꾸고, 페이지 쪽 [`unity/survival-view.ts`](../../src/platform/browser/unity/practice-view.ts)를 `wire-codec`을 쓰는 드라이버로 바꾼다. 끝나면 [`practice-frame.ts`](../../src/presentation/field/practice-frame.ts), [`practice-transport.ts`](../../src/presentation/field/practice-transport.ts), `PracticeView`, C# `PracticeTerrain`, [호스트](../../src/platform/browser/rendering/practice-renderer.ts)의 `createPracticeStage` 경로를 지운다.
- C# 프리미티브 렌더러를 만들어 공용 FX 목록을 그린다. 지금 Unity는 공격 예고와 피격 색만 그린다.
- 호스트가 `LayeredPose`의 `body`·`legs`·`fade`로 자기 레이어를 만드는 대신 `layers`를 받게 하고 이 필드를 지운다.
- 모델 상자를 `AssetReport` 형식으로 보고한다. 지금은 C#이 따로 재서 해머 기준 높이 2.205 m, 반폭 1.078 m로 Babylon·Three(2.282 m, 1.029 m)와 최대 8% 다르다.
- 시작 이벤트(`Hello`)의 버전 대조를 C# 쪽에 넣고, Unity 쪽 전송 비용을 잰다. 예산을 넘으면 실수 자릿수 제한을 먼저 시도하고 그다음 이진 코덱을 본다.
- 적합성 장면과 기준 화면을 찍고, 생성한 `StageContract.cs`를 `JsonUtility`로 읽어 본다. 지금까지는 에디터 검사에서 Unity가 컴파일하는 것까지만 확인했다.
- C# 드라이버를 Unity 패키지로 만들고 페이지 쪽 연결을 `engine-driver-unity` 패키지로 옮긴다.

### 새 엔진 (6단계, 보류)

Unreal 연동 자체는 목표가 아니다([F1](FRAMEWORK.md#결정)). Unity 호스트 실험과 저장소 밖 스타터가 끝난 뒤 다시 정한다.

- 드라이버 작성 안내와 적합성 검사를 문서화한다.
- Unreal 드라이버를 만든다. 합격 기준은 `src/presentation/`과 `src/features/`를 고치지 않고 생존전이 Unreal에서 도는 것이다.
- FX 실험실과 모델 미리보기는 Babylon 전용 도구로 남기고 확장 핸들을 쓴다.

### Babylon·Three에 남은 것

- **Babylon `custom`의 경기 상태 의존.** `survival.combat`과 레이드 `custom` 여섯 개는 같은 프로세스 전용 인자(`local`)로 경기 상태를 직접 읽는다. 브리지를 건널 수 없으므로 다른 엔진은 대체 표현을 그린다. [엔진 전용 기능](ENGINE.md#엔진-전용-기능)의 순서로 공용 어휘로 옮겨 걷어낸다.
- **영웅 폴더의 키트 분기.** `effects/heroes/<영웅>/` 모듈이 자기 영웅의 주자와 투사체를 키트로 고른다. 영웅 전용 효과를 `custom` 키로 나누지는 않았다.
- **Three 룩.** 효과 강도별 조명 값과 그림자를 적용하지 않고 `off` 단계 값으로 조명한다.
- **Babylon 셰이더 지연.** 프리미티브 종류를 처음 그릴 때 셰이더 컴파일이 끝날 때까지 몇 프레임 늦게 나온다. 캡처 도구는 틱 사이에 시계를 멈추므로 같은 틱에 다른 메시가 만들어지면 선이 캡처에서 빠질 수 있다. 무대를 불러올 때 미리 컴파일하는 처리는 하지 않았다.
- **Babylon 전투 FX 수명.** `survival.combat` 그리기가 프레임에서 빠져도 이미 재생 중인 효과는 끝까지 재생된다.
- **상체·전신 적용 범위.** 이동 레이어 위에 지상 공격을 겹치고 도약·돌진·회전·경직·사망에 전신을 주는 판단은 [`combat-motion`](../../src/presentation/actors/combat-motion.ts) 한곳에 있고, 영웅별 예외는 [모션 프로필](../../src/content/combat/hero-motion.ts)의 `fullBodyAttacks`다. 행동별 적용 범위 표로 넓히지 않았다.

고치지 않기로 한 차이도 있다. 팀 고리가 일부만 겹치면 교차하는 곳에서 보이는 고리가 드라이버마다 다르다. 중심이 0.3 m 어긋나면 Babylon은 두 튜브의 깊이로 정해져 교차점마다 다른 고리가 보이고, Three는 평평한 고리를 카메라 거리로 정렬해 한쪽이 모두 덮는다. 고리의 입체 표현에서 오는 차이라서 엔진별 룩(D4)으로 둔다.

### 확인하지 못한 것

- Photon 다중 클라이언트 실접속은 레이드 화면 분리 뒤에 확인하지 않았다.
- 방패 자세와 점프·공중 시전·낙하 모션은 기준 각본의 샷과 뼈 비교로만 확인했고 사람이 플레이하며 보지 않았다.
- 기준 화면에 나오지 않는 영웅의 FX는 검 잔상 테스트와 설정값 대조로만 확인했다.
- Unity는 에디터 검사(이동, 점프, 양방향 피격, 프레임별 클립과 하체 레이어 150틱)가 통과하는 것만 확인했다. Windows와 Web 빌드는 다시 만들거나 실행하지 않았다.

## 검증

| 대상      | 방법                                                                                                                                                                                                                 |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 장면 빌더 | 기록용 드라이버로 고정 틱의 `Frame`을 기준 파일과 비교한다. [생존전](../../tests/unit/survivors/survival-scene.test.mjs) · [레이드](../../tests/unit/raid/raid-scene.test.mjs)                                       |
| 질의      | [카메라 검사](../../tests/integration/presentation/scene-camera.test.mjs)와 [조준 일치 검사](../../tests/integration/engine/engine-aim-parity.test.mjs)가 공용 투영, Three, Babylon의 투영·조준·대상 선택을 비교한다 |
| 드라이버  | 적합성 장면(표식 노드 격자, 프리미티브 종류별 한 개, 포즈 레이어, 색과 투명도)을 그려 화면 위치를 확인한다                                                                                                           |
| 모션      | [포즈 레이어 비교](../../tests/integration/animation/pose-layer-parity.test.mjs)와 [레이드 모션 검사](../../tests/integration/animation/raid-motion.test.mjs)                                                        |
| 경계      | 드라이버는 core와 자기 SDK만, 라이브러리는 자기 자신만 import하는지 검사한다                                                                                                                                         |
| 전송      | 생성한 C# 계약과 TS 전송 타입의 필드를 비교한다. 프로토콜 버전 불일치를 실패로 보고한다                                                                                                                              |
| 회귀      | 단계마다 `npm run check`, `npm test`, [기준 화면](#0단계-기준선) 비교                                                                                                                                                |
| 코어 이식 | 같은 초기 설정과 명령으로 위치·타격·결과를 대조한다. [네이티브 호스트 검증](../../tools/native-poc/README.md)                                                                                                        |

## 위험

- **계약을 근거보다 앞서 만든다.** 계약 `1.0`은 두 모드와 두 드라이버로 검증했다. 브리지를 건너는 드라이버로는 아직 검증하지 못했으므로, Unity 전환에서 스키마를 바꿔야 하면 버전을 올린다.
- **최소공배수로 수렴한다.** Babylon의 표현을 줄이지 않는다. `custom`을 공용 어휘로 옮길 때마다 Babylon 전후를 촬영해 비교하고, 어휘로 담기 어려운 효과는 에셋(Effekseer, 엔진별 매핑)으로 넘긴다.
- **프레임 전송 비용.** 페이지 쪽만 쟀다. Unity 쪽 측정이 남았고 이진 코덱을 대안으로 둔다.
- **두 경로의 공존.** Unity 전환 전까지 생존전 호스트가 `EngineStage`와 `PracticeView` 두 경로를 가진다. 생존전 프레임에 필드를 추가하면 두 빌더를 모두 고쳐야 한다.

## 결정 사항

| 번호 | 질문                   | 결정                                                                                                               |
| ---- | ---------------------- | ------------------------------------------------------------------------------------------------------------------ |
| D1   | 라이브러리 범위        | 3D 표현만. 오디오와 입력은 페이지에 둔다                                                                           |
| D2   | Babylon 대상 선택      | 공용 상자 피킹으로 통일했다                                                                                        |
| D3   | 프레임 모델            | 매 프레임 전체 스냅샷                                                                                              |
| D4   | 엔진 간 화면 일치 수준 | 장면 구성과 조작 판정 일치. 룩은 엔진별로 조정한다                                                                 |
| D5   | 패키지 분리 시점       | 3단계 뒤로 앞당겼다                                                                                                |
| D6   | 이름                   | `@run-and-raid/engine-core`, `@run-and-raid/engine-driver-*`                                                       |
| D7   | 장비 대체 메시         | 에셋 파이프라인에서 GLB에 굽는다. 어렵다면 부착 모델 노드로 둔다                                                   |
| D8   | 엔진 전용 표현         | `custom`을 걷어내고 선택 어휘·에셋 매핑·룩 프로필로 고른다(2026-12-11, [엔진 전용 기능](ENGINE.md#엔진-전용-기능)) |
