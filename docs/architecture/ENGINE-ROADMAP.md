# 엔진 로드맵

[엔진 구조](ENGINE.md)의 목표에 이르는 단계다. 각 단계가 끝나면 모든 렌더러가 동작하고 `npm run check`와 `npm test`가 통과해야 한다. 생존전에서 계약을 만들고 레이드에서 검증한 뒤 고정한다.

이번 범위는 Babylon과 Three다. Unity 드라이버 전환과 Unreal 드라이버는 차기 작업으로 미뤘다(2026-12-04). 아래 각 단계의 Unity 항목은 그때 한다.

| 단계 | 내용                           | 끝나면 달라지는 것                                   |
| ---- | ------------------------------ | ---------------------------------------------------- |
| 0    | 기준선                         | 어댑터 규모와 화면을 수치와 캡처로 비교할 수 있다    |
| 1    | 계약에서 빼기                  | 생존전의 조준 판정이 세 렌더러에서 같다              |
| 2    | 코어 계약 v0과 생존전 드라이버 | 생존전이 `EngineStage` 하나로 돈다                   |
| 3    | FX 드로우 리스트               | Three가 공용 전투 FX를 그린다. Unity는 차기          |
| 4    | 애니메이션 통합                | Babylon과 Three가 같은 `PoseLayer`를 받는다          |
| 5    | 레이드 이전                    | 모드를 추가해도 드라이버를 고치지 않는다. 계약 `1.0` |
| 6    | 새 엔진 (차기)                 | Unreal 드라이버로 구조를 검증한다                    |

## 0단계. 기준선

완료. 이후 단계는 아래 세 가지로 변화를 잰다.

**어댑터 import 상한.** [검사](../../tests/unit/engine-adapter-budget.test.mjs)가 어댑터의 `src/game`·`src/content`·`src/presentation` import 수를 계층별 상한과 비교한다. 수가 늘면 실패하고, 줄었는데 상한을 낮추지 않아도 실패한다. 줄 수는 진단 출력으로 남긴다. 0단계 시점의 값은 다음과 같다.

| 어댑터  | 파일 | 줄     | game | content | presentation |
| ------- | ---- | ------ | ---- | ------- | ------------ |
| Babylon | 92   | 11,527 | 126  | 49      | 63           |
| Three   | 14   | 2,438  | 21   | 14      | 32           |
| Unity   | 5    | 393    | 2    | 0       | 6            |

**조준 일치.** [검사](../../tests/integration/engine-aim-parity.test.mjs)가 생존전·레이드 카메라와 두 화면 크기에서 커서 격자를 훑어 지면 조준점, 사거리 제한, 선택 대상을 공용 뷰포트, Three 카메라, Babylon 카메라에서 비교한다. 같은 상자 치수를 주면 Babylon의 메시 피킹도 공용 상자 피킹과 같은 대상을 고른다. 0단계에서 계산은 이미 같았고, 차이는 렌더러가 넣는 선택 상자, 연습 표적 포함 여부, 피해 숫자 기본 높이였다. 1단계가 이 셋을 공용 구현 하나로 옮겼다.

**기준 화면.** [`capture-baseline.mjs`](../../tools/engine/capture-baseline.mjs)가 빈 페이지에서 렌더러를 직접 열고, 같은 입력(정지 60틱, 이동 30틱, 스킬 네 개의 조준과 시전)을 고정 틱으로 진행하며 14개 시점을 저장한다. 생존전은 Babylon·Three·Unity Web, 레이드는 Babylon·Three다. 페이지 시계를 틱 사이에 멈추므로 같은 코드에서 다시 찍으면 70장이 픽셀 단위로 같다. 결과는 `output/playwright/engine-baseline/<이름>/`에 `index.html` 비교표와 함께 생기고 저장소에는 넣지 않는다.

```powershell
npx -y -p playwright node tools/engine/capture-baseline.mjs phase1
```

```powershell
npx -y -p playwright node tools/engine/capture-baseline.mjs --compare baseline phase1
```

비교는 프레임마다 평균 채널 차이와 눈에 띄게 달라진 화소 비율을 낸다. 설치된 Chrome을 쓰며, 그래픽 장치가 다르면 화소가 달라지므로 기준과 비교 대상은 같은 기기에서 찍는다.

**실시간 비교.** 바뀐 뒤의 화면은 캡처로 남기지 않고 실제로 그려서 본다. 아래 명령이 띄우는 [비교 화면](../../tools/engine/compare.html)은 왼쪽에 저장된 기준 캡처를, 오른쪽에 현재 코드가 같은 입력으로 같은 틱까지 실행한 화면을 놓는다. 캡처 도구와 같은 [시나리오](../../tools/engine/scripted-stages.js)를 쓰고, 캡처와 같은 크기의 프레임에서 페이지 시계를 같은 값에 멈춰 그리므로 같은 코드는 기준과 화소 단위로 같다. 시점을 고르고, 겹쳐 보거나, 달라진 화소를 표시하거나, 그 틱부터 이어서 진행할 수 있다. 캡처는 기준으로 삼을 리비전에서만 찍는다.

```sh
node tools/engine/capture-baseline.mjs --live phase1
```

기준 화면에서 다음 차이를 확인했다.

- 조준 고리의 굵기가 렌더러마다 다르다.
- 같은 틱에서 타격 FX와 상태 문구는 Babylon에만 나온다.
- 레이드의 Three는 마차와 지형이 단순한 대체 표현이고, Babylon에 있는 바닥 격자와 점선 범위 표시가 없다.

## 1단계. 계약에서 빼기

완료. 대상은 생존전이고, 동작 변화는 Babylon의 대상 선택 방식 하나다.

- **계약.** [`SurvivalView`](../../src/platform/browser/rendering/survival-view.ts)는 `startRendering`, `present(frame)`, 모델 보고(`models`)만 가진다. 모드 화면은 [렌더 호스트](../../src/platform/browser/rendering/survival-renderer.ts)가 주는 `SurvivalStage`에 입력 객체 하나를 넘기고 조준 답을 받는다.
- **프레임.** [`createSurvivalFrames`](../../src/presentation/survivors/survival-frame.ts)가 세 렌더러가 받는 프레임 하나를 만든다. 카메라, 배우별 위치·방향·합성된 포즈 레이어·체력·체력바 치수, 공격 예고, 조준 미리보기가 들어 있다. Unity로 가는 평면 JSON은 [`encodeSurvivalFrame`](../../src/presentation/survivors/survival-transport.ts)이 같은 프레임에서 만든다. C#이 읽는 형식은 바뀌지 않았다.
- **질의.** [`createSurvivalAim`](../../src/presentation/survivors/survival-aim.ts)이 마지막 프레임의 카메라, 공용 렌즈, 화면 사각형으로 지면 조준점, 배치, 대상 선택, 피해 숫자 위치를 답한다. 어댑터에는 질의 코드가 없다. 대상 선택은 [`pickActorBox`](../../packages/engine-core/src/runtime/pick.ts)가 보이는 배우의 상자를 투영해 고른다. Babylon 생존전은 메시 단위 경계 대신 모델 전체 상자를 쓴다(D2).
- **포즈.** 드라이버는 받은 레이어를 적용한다. 레이드 주자의 해석기는 5단계에서 [레이드 장면 빌더](../../src/presentation/raid/raid-scene.ts)로 옮겼다.
- **치수.** 체력바 크기, 머리 높이, 연습 표적의 치수와 색, 피해 숫자 높이는 [`field-assets.ts`](../../src/content/survivors/field-assets.ts)에 있다.
- **옵션.** 호스트가 모션 줄이기를 프레임에, 품질·효과 강도·캡처·룩 스위치를 `StageViewOptions`(당시 이름 `SurvivalViewOptions`)에 담아 넘긴다. 생존전 어댑터는 `matchMedia`와 URL 쿼리를 읽지 않는다.

| 어댑터  | 파일 | 줄     | game | content | presentation |
| ------- | ---- | ------ | ---- | ------- | ------------ |
| Babylon | 92   | 11,514 | 124  | 49      | 61           |
| Three   | 14   | 2,397  | 19   | 14      | 29           |
| Unity   | 5    | 329    | 0    | 0       | 2            |

검증 결과는 다음과 같다.

- 기준 화면 70장이 0단계 캡처와 픽셀 단위로 같다.
- 조준 일치 검사에 생존전 조준 도우미를 실제 연습 세션 프레임으로 돌려 Three·Babylon 카메라와 비교하는 경우가 추가됐다. Babylon 메시 피킹 비교는 레이드 카메라에만 남았고 5단계에서 없앤다.
- 실제 페이지에서 Babylon → Three → Unity로 경기 중 전환하며 대상 지정 스킬의 조준 표시, 대상 선택, 피해 숫자를 확인했다.

다음 단계로 넘긴 것은 다음과 같다.

- Babylon의 해상도·조명·마감은 레이드와 공유하는 코드가 기기 설정을 직접 구독한다. 2단계의 `RenderOptions`와 `setOptions`로 옮긴다.
- 프레임의 `playback`은 Babylon [`ModelMotion`](../../src/platform/browser/babylon/actors/model-motion.ts)만 읽는다. 4단계에서 포즈 레이어로 바꾸고 지웠다.
- Three·Babylon의 전투 FX와 Babylon의 영웅 전용 표현(분신, 부착물, 검 잔상, 보호막)은 아직 경기 상태를 직접 읽는다. 3단계 대상이다.
- 선택 상자는 렌더러가 불러온 모델에서 잰다. 해머는 Babylon과 Three가 같은 값(높이 2.282 m, 반폭 1.029 m)을 내고, Unity는 C#이 잰 값(2.205 m, 1.078 m)이라 최대 8% 다르다. 2단계의 `AssetReport`에서 재는 방법을 하나로 맞춘다.

## 2단계. 코어 계약 v0과 생존전 드라이버

Three와 Babylon은 완료, Unity는 미완이다. 작업한 PC에 Unity 에디터와 Unity 빌드가 없어 C# 변경을 컴파일하거나 실행해 볼 수 없었다. Unity 호스트는 1단계 경로(`SurvivalView`와 C# `Practice*`)를 그대로 쓰고, 이 PC에서 확인할 수 있는 준비(전송 형식, 코덱, C# 계약 생성기, 전송 비용 측정)까지만 했다.

- **계약.** [`contract/`](../../packages/engine-core/src/contract/)에 드라이버·무대(`StageSpec`)·프레임(`Frame`)·옵션(`RenderOptions`)·모델 보고(`AssetReport`)가 있다. `Draw`는 `ring`, `disc`, `sector`, `polyline`, `bar`, `blob`, `shape`, `custom`이다. 버전은 `0.1`이다.
- **런타임.** [`openStage`](../../packages/engine-core/src/runtime/stage-session.ts)가 드라이버를 열어 `StageSession`을 준다. 뷰포트와 상자 피킹은 마지막 프레임의 카메라로 세션이 답한다. 체력바 그림, 클립 표, 렌더 루프도 [`runtime/`](../../packages/engine-core/src/runtime/)에 있다.
- **장면 빌더.** [`survival-scene.ts`](../../src/presentation/survivors/survival-scene.ts)의 `survivalStageSpec`이 지형·소품·조명·모델을, `createSurvivalScene`이 프레임을 낸다. 지형 높이와 색, 바위 배치를 여기서 한 번 계산하므로 Three와 Babylon의 지형 코드가 없어졌다.
- **Three.** [`three/driver/`](../../packages/engine-driver-three/src/)가 모델·정적 요소·프리미티브·포즈 레이어를 그린다. 전투 FX는 `custom` 하나로 등록한다(3단계에서 공용 드로우 리스트로 바꾸며 지웠다). `three/survivors/`를 지웠다.
- **Babylon.** [`babylon/driver/`](../../packages/engine-driver-babylon/src/)가 모델·정적 요소·프리미티브를 그린다. 영웅 마감은 `finish`로, 전투 FX와 모션·부착물·분신·보호막은 [`survival.combat`](../../src/platform/browser/babylon/customs/survival-combat.ts)으로, 도약 조준선은 [`aim.lane`](../../src/platform/browser/babylon/customs/aim-lane.ts)으로 등록한다. `babylon/survivors/`를 지웠다.
- **옵션.** 호스트가 기기 설정을 `RenderOptions`로 바꿔 열 때 넘기고, 바뀐 항목만 `setOptions`로 보낸다. Babylon의 해상도·조명·그래픽·캐릭터 마감 코드는 값을 인자로 받는다. 레이드는 5단계부터 [레이드 호스트](../../src/platform/browser/rendering/raid-stage.ts)가 같은 방식으로 넘긴다.
- **상자.** Three와 Babylon 드라이버가 불러온 모델에서 잰 상자를 `AssetReport`의 같은 형식(`foot`, `head`, `halfWidth`, `halfDepth`)으로 보고하고, 세션이 그 값으로 대상을 고른다. Unity는 아직 C#이 잰 값을 따로 보고한다.
- **전송.** [`wire.ts`](../../packages/engine-core/src/contract/wire.ts)가 브리지용 평탄 스키마다. 선택 필드·유니온·맵이 없고 그리기 종류마다 배열이 있다. [`wire-codec.ts`](../../packages/engine-core/src/runtime/wire-codec.ts)가 프레임·무대·옵션·보고를 바꾸고 되돌린다. 받는 엔진이 그리지 못하는 `custom`은 보내는 쪽에서 `fallback`으로 바꾼다. [`unity-contract.mjs`](../../tools/engine/unity-contract.mjs)가 같은 스키마에서 [`StageContract.cs`](../../engines/unity/Assets/Scripts/StageContract.cs)를 만들고 `--check`로 대조한다.

| 어댑터  | 파일 | 줄     | game | content | presentation |
| ------- | ---- | ------ | ---- | ------- | ------------ |
| Babylon | 99   | 12,139 | 122  | 46      | 60           |
| Three   | 18   | 2,958  | 17   | 10      | 27           |
| Unity   | 5    | 329    | 0    | 0       | 2            |

두 드라이버 폴더(지금의 `engine-driver-three`, `engine-driver-babylon` 패키지)의 게임 계층 import는 0이고 [검사](../../tests/unit/engine-adapter-budget.test.mjs)가 이를 강제한다. 줄 수가 늘어난 것은 범용 드라이버가 추가됐고 레이드가 아직 이전 코드를 쓰기 때문이다. 코어는 22개 파일 1,724줄이다.

완료 기준별 결과는 다음과 같다.

| 기준                                              | 결과                                                                                                         |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| 생존전이 세 드라이버에서 `EngineStage`로 돈다     | Three·Babylon만. Unity는 `SurvivalView`를 쓴다                                                               |
| Three·Unity의 생존전 코드에 게임 계층 import 없음 | Three 드라이버는 0. Three 전투 FX `custom`은 경기 상태를 읽는다(3단계). Unity는 presentation import 2회 유지 |
| `three/survivors/` 삭제                           | 삭제                                                                                                         |
| `unity/survival-view.ts` 삭제                     | 남아 있다                                                                                                    |
| 엔진별 지형 코드 세 벌 삭제                       | Three·Babylon 삭제. C# `PracticeTerrain`은 남아 있다                                                         |
| 기록용 드라이버 기준 프레임 테스트                | [`survival-scene.test.mjs`](../../tests/unit/survival-scene.test.mjs)                                        |
| Unity Web 전송 비용 측정                          | 페이지 쪽만 측정. Unity 쪽은 미측정                                                                          |

검증 결과는 다음과 같다.

- `npm run check`와 `npm test`(667개)가 통과한다.
- 기준 화면을 1단계 캡처와 비교했다. Babylon은 생존전 14장과 레이드 14장이 픽셀 단위로 같다. Three는 레이드 14장이 같고, 생존전은 평균 채널 차이가 약 4.7/255이며 눈에 띄게 달라진 화소는 0%다. 지면 색을 sRGB에서 보간하고, 조준 고리 굵기가 Babylon과 같아지고, 클립 전환이 섞이기 때문이다.
- 적합성 장면을 Three와 Babylon에서 그려 표식 9개의 화면 위치와 색이 공용 뷰포트의 투영과 맞는지 확인했다. 이때 Babylon은 포즈 레이어를 받지 않아 이 장면의 모델이 기본 자세로 섰다. 4단계부터 Three와 같은 자세로 선다.

```powershell
npx -y -p playwright node tools/engine/capture-baseline.mjs conformance --only conformance/three,conformance/babylon
```

- 실제 페이지에서 Babylon과 Three로 해머 생존전을 열어 렌더 루프와 HUD, 경기 중 품질·효과 강도 변경이 적용되는 것을 확인했다.
- 전송 형식은 [검사](../../tests/unit/engine-wire.test.mjs)가 스키마와 필드 일치, JSON을 거친 왕복, 저장소의 `StageContract.cs`와 생성 결과의 일치를 본다. 생성한 C#은 Visual Studio의 `csc`로 단독 컴파일했다. Unity에서 컴파일하거나 `JsonUtility`로 읽어 보지는 않았다.
- Unity 경로는 이 단계에서 실행하지 못했다. TS 쪽은 타입 검사만 거쳤다.

전송 비용은 [`measure-transport.mjs`](../../tools/engine/measure-transport.mjs)로 쟀다. 노드 11개(포즈 레이어 3개씩)와 프리미티브 303개인 프레임 2,000개를 Node 24(V8)에서 세 번 돌린 값이다.

| 항목                        | 평균         | p95          |
| --------------------------- | ------------ | ------------ |
| 평탄화(`encodeFrame`)       | 0.02 ms      | 0.04 ms      |
| JSON 쓰기(`JSON.stringify`) | 0.40–0.45 ms | 0.71–0.80 ms |
| 보내는 쪽 합계              | 0.42–0.47 ms | 0.73–0.85 ms |
| JSON 읽기(`JSON.parse`)     | 0.45–0.50 ms | 0.81–0.95 ms |

JSON 문자열은 프레임당 83.0 KiB(60 fps에서 초당 4.9 MiB)다. 보내는 쪽 비용은 60 fps 프레임 시간의 약 2.5–2.8%다. 읽기는 V8의 `JSON.parse`로 대신 잰 값이고, Unity의 `JsonUtility`와 `SendMessage` 문자열 복사 비용은 들어 있지 않다. 크기의 대부분은 자릿수가 긴 실수이므로, Unity 쪽 측정에서 예산을 넘으면 자릿수 제한을 먼저 시도하고 그다음 이진 코덱을 본다.

```powershell
node --experimental-strip-types tools/engine/measure-transport.mjs
```

다음으로 넘긴 것은 다음과 같다.

- **Unity 드라이버.** C# `Practice*`를 `StageContract`를 읽는 범용 `Stage*`로 바꾸고, 페이지 쪽 [`unity/survival-view.ts`](../../src/platform/browser/unity/survival-view.ts)를 `wire-codec`을 쓰는 드라이버로 바꾼다. 끝나면 [`survival-frame.ts`](../../src/presentation/survivors/survival-frame.ts), [`survival-transport.ts`](../../src/presentation/survivors/survival-transport.ts), `SurvivalView`, C# `PracticeTerrain`과 호스트의 이전 경로를 지운다. 시작 이벤트(`Hello`)의 버전 대조, Unity 쪽 전송 비용 측정, 적합성 장면과 기준 화면 캡처도 이때 한다. Unity 에디터가 있는 PC에서 해야 한다. 차기 작업이다.
- **Babylon 노드.** 이 단계의 드라이버는 포즈 레이어, `tint`, 노드 `opacity`, 같은 모델의 복사본을 적용하지 않았고 생존전은 `survival.combat`이 `ModelMotion`으로 움직였다. 복사본을 뺀 나머지는 4단계에서 채웠다.
- **Three 표현.** `Ink`의 `pattern`과 `roughness`, 효과 강도별 조명 값, 그림자를 적용하지 않는다. 조명은 `off` 단계 값을 쓴다.
- **Babylon 전투 FX.** `survival.combat` 그리기가 프레임에서 빠져도 이미 재생 중인 효과는 끝까지 재생된다.
- Three·Babylon의 전투 FX `custom`은 같은 프로세스 전용 인자(`local`)로 경기 상태를 받는다. 3단계에서 드로우 리스트로 바꾼다.

## 3단계. FX 드로우 리스트

Three 부분은 완료, Unity와 Babylon 부분은 미완이다.

- **계약 `0.2`.** `sprite`와 `beam`을 추가했다. `shape`는 `pitch`·`roll`로 기울고, `surface`가 조명을 받는 면(`lit`), 색을 그대로 내는 면(`flat`), 윤곽이 밝은 껍질(`shell`)을 고른다. 모양에 `octahedron`이 생겼다. 계획의 `flat`은 따로 만들지 않고 `Ink.pattern`이 있는 `disc`로 표현한다. 광원 마스크는 [`runtime/light-mask.ts`](../../packages/engine-core/src/runtime/light-mask.ts)로 옮겨 드라이버가 직접 쓴다.
- **드로우 리스트.** [`combatEffectDraws`](../../src/presentation/combat/combat-effect-draws.ts)가 공격·장판·비행체·피격 FX를 `Draw` 목록으로 낸다. 이전 Three FX 파일의 판단 로직을 옮긴 것이다. 지면 균열은 삼각형 메시 대신 `polyline`으로 내므로 끝으로 갈수록 가늘어지는 모양이 없다.
- **생존전.** 장면 빌더가 `survival.combat`의 `fallback`에 이 목록을 넣는다. 엔진 전용 FX를 등록한 드라이버(Babylon)에는 빈 목록을 보낸다. 피격 색(`tint`)은 보내지 않는다.
- **Three.** `combat/effects.ts`, `combat/light-pools.ts`, `combat/combat-custom.ts`를 지웠다. 생존전은 등록한 `custom` 없이 돌고, 레이드는 같은 목록을 드라이버의 프리미티브 풀로 그린다. 2단계에서 넘긴 `Ink.pattern`·`roughness`도 이 단계에서 적용했다.
- **Babylon.** 드라이버가 새 프리미티브를 모두 그린다. 생존전과 레이드는 여전히 자체 FX를 쓴다.
- **전송.** 스키마, 코덱, `StageContract.cs`에 새 종류를 넣었다.

| 어댑터  | 파일 | 줄     | game | content | presentation |
| ------- | ---- | ------ | ---- | ------- | ------------ |
| Babylon | 99   | 12,311 | 122  | 46      | 59           |
| Three   | 15   | 2,193  | 13   | 5       | 13           |
| Unity   | 5    | 329    | 0    | 0       | 2            |

검증 결과는 다음과 같다.

- `npm run check`와 `npm test`(668개)가 통과한다. Babylon과 Three의 FX를 비교하던 테스트는 Babylon과 공용 드로우 리스트를 비교한다.
- Three의 생존전 14장과 레이드 14장을 전환 전 캡처와 비교하면 평균 채널 차이가 0.06/255 이하, 달라진 화소가 0.13% 이하다. Babylon의 생존전 14장과 레이드 14장은 1단계 캡처와 픽셀 단위로 같다.
- 적합성 장면에 패턴 디스크, 스프라이트, 빔, 기울인 팔면체, 껍질 돔을 추가했다. Three와 Babylon에서 같은 위치와 방향으로 나온다.
- Babylon에서 `survival.combat` 등록을 임시로 빼고 캡처해, 공용 드로우 리스트만으로 Three와 같은 FX가 나오는 것을 확인했다. 이 구성은 커밋하지 않았다.
- 기록용 드라이버의 [기준 프레임](../../tests/fixtures/survival-scene-frames.json)에 FX 프리미티브가 들어 있고, [전송 검사](../../tests/unit/engine-wire.test.mjs)가 이 프레임들이 스키마 그대로 브리지를 건너는지 본다.

확인한 문제와 남은 일은 다음과 같다.

- Babylon은 프리미티브 종류를 처음 그릴 때 셰이더 컴파일이 끝날 때까지 몇 프레임 늦게 나온다. 캡처 도구는 틱 사이에 시계를 멈추므로, 같은 틱에 다른 메시가 만들어지면 선이 캡처에서 빠질 수 있다. 새 프리미티브의 원본 메시는 처음 쓸 때 만든다. 무대를 불러올 때 셰이더를 미리 컴파일하는 처리는 하지 않았다.
- **Unity.** C# 프리미티브 렌더러가 없다. 2단계의 Unity 드라이버 전환과 함께 차기에 한다.
- **Babylon 영웅 전용 효과.** `custom` 키로 나누지 않았다. 공용 효과 파일의 영웅 id·키트 분기 22곳은 [영웅 FX 설정](../../src/content/combat/hero-fx/types.ts)으로 옮겼다. 무기 잔상(`weaponTrail`), 부착물(`attachment`), 시전 색(`castColors`), 수호 구슬(`wardOrb`), 충전 섬광(`chargeFlash`), 화살(`arrowColors`·`shotDraw`)이다. 영웅 폴더(`effects/heroes/<영웅>/`)의 모듈 네 곳은 자기 영웅의 주자와 투사체를 키트로 고르는 코드가 남아 있다. Babylon 생존전 14장과 레이드 14장이 `phase5` 캡처와 화소 단위로 같다. 캡처에 나오지 않는 영웅은 검 잔상 테스트와 값 대조로만 확인했다. 설정을 읽는 import가 늘어 Babylon 어댑터의 [import 상한](../../tests/unit/engine-adapter-budget.test.mjs)을 content 45에서 48로 올리고 game은 110에서 109로 내렸다.
- `combatEffectDraws`의 영웅 id 분기(롱샷의 화살과 궁극기 궤적, 해머 투척)는 [영웅 FX 설정](../../src/content/combat/hero-fx/types.ts)의 `arrowColors`와 스킬별 `shotDraw`로 옮겼다. 해머와 롱샷의 스킬 네 개와 평타를 각본으로 돌려 옮기기 전후의 드로우 목록이 같은 것을 확인했다. 공중 연사·화살비·해머 충격처럼 효과 종류로 갈리는 부분은 그 영웅의 설정을 직접 읽는다.
- 원래 완료 기준은 두 가지다. Unity 생존전에 Three와 같은 FX가 나온다. 어댑터에 영웅 id 분기가 없다. 첫째는 차기 작업이고, 둘째는 영웅 폴더의 모듈 네 곳을 빼고 충족한다.

## 4단계. 애니메이션 통합

Babylon과 Three 부분은 완료다. Unity는 2단계의 드라이버 전환과 함께 차기에 한다.

- **포즈 샘플러.** Babylon 드라이버의 [`pose.ts`](../../packages/engine-driver-babylon/src/pose.ts)가 glTF 테이크의 키를 직접 읽어 `PoseLayer`를 뼈에 적용한다. 애니메이션 그룹은 재생하지 않고, 자세는 그 프레임의 레이어만으로 정해진다. 마스크는 `ModelSpec.masks`의 뼈 이름 패턴으로 나눈다. 어느 레이어도 움직이지 않는 뼈는 모델을 불러온 자세로 돌아간다. 드라이버는 `poseLayers: true`를 보고한다.
- **전환.** [`LayeredPoseResolver`](../../src/presentation/actors/layered-pose.ts)가 드라이버에 넘길 레이어 목록을 직접 낸다. 전신 클립이 바뀌면 그때 화면에 나가던 레이어 묶음을 멈춘 채 아래에 깔고 새 클립을 0.1초 동안 위에 섞는다. 전환 도중에 클립이 또 바뀌어도 화면의 자세에서 이어진다. 이전 `ModelMotion`이 실제 뼈 값에서 섞던 것과 같은 결과다. 멈춘 레이어는 6개까지 유지한다.
- **공용 합성.** [`createActorPoses`](../../src/presentation/actors/actor-poses.ts)가 대기·1회 재생·반복·구간 지정·전투 재생·사망을 레이어로 바꾼다. Babylon [`ModelMotion`](../../src/platform/browser/babylon/actors/model-motion.ts)은 전환 상태 없이 이 레이어를 샘플러에 넘긴다(197줄에서 76줄). Three 레이드 주자도 같은 함수를 쓴다. 생존전은 장면 빌더가 노드의 `pose`로 보내고 `survival.combat`은 모델을 움직이지 않는다.
- **노드 표현.** Babylon 드라이버가 노드의 `tint`와 `opacity`를 적용한다. 적합성 장면에 색과 투명도를 준 샷(`tinted`)을 추가했다.
- **프레임 정리.** Babylon만 읽던 `playback`과 `holdRunStart`를 `SurvivalActorFrame`에서 지웠다.

검증한 내용은 다음과 같다.

- [비교 테스트](../../tests/integration/pose-layer-parity.test.mjs)가 이전 `ModelMotion`을 [기준 믹서](../../tests/fixtures/reference-track-mixer.ts)로 남겨 두고, 자기 모델이 있는 영웅 30종의 레이드 경기 각본(대기, 달리기, 정지, 스킬 네 개, 사망)을 두 방식으로 재생해 회전하는 모든 노드를 프레임마다 비교한다. 영웅별 평균 차이는 0.01° 이하, 최대는 0.23°(플레어의 머리카락 뼈)이고 허용 오차는 0.5°다. 이 각본에 점프와 공중 시전은 없다.
- [레이드 모션 검사](../../tests/integration/raid-motion.test.mjs)와 리플레이 비교를 포함해 `npm run check`와 `npm test`(697개)가 통과한다.
- [실시간 비교](#0단계-기준선)에서 3단계 캡처와 맞춰 봤다. 60장 가운데 54장이 화소 단위로 같다. Babylon은 생존전 14장과 레이드 14장이 모두 같고, 적합성 장면 2장은 영웅이 포즈를 받아 달라졌다(평균 0.24~0.27/255). Three는 생존전 14장이 같고 레이드 4장이 다르다(평균 0.13~0.41/255). 그 4장은 조작하는 영웅의 클립이 바뀌는 중이고, 이제 같은 틱의 Babylon과 같은 자세다.

이전과 달라진 동작은 다음과 같다.

- 전신 동작이 끝난 뒤 보폭이 시작될 때 하체가 0.1초 동안 섞인다. 이전 믹서는 지난 프레임의 플래그를 읽어 하체를 한 번에 바꿨고, 롱샷에서 5프레임 동안 최대 113° 차이가 났다. 기준 믹서에는 이 한 곳만 고쳐 넣었다.
- `idle` 클립이 없는 모델이 발을 고정하면 하체가 재생 중인 클립을 따른다. 이전에는 불러온 자세로 섰다.
- Babylon 생존전의 슬라임과 Three 레이드 주자의 클립 전환이 0.1초 동안 섞인다. 이전에는 바로 바뀌었다.

남은 일은 다음과 같다.

- **모델 복사본.** 5단계에서 `ModelSpec.instances`로 만들었다. 같은 모델을 여러 노드가 쓰면 드라이버가 복사본을 하나씩 배정한다.
- **상체·전신 적용 범위.** 이동 레이어 위에 지상 공격을 겹치고 도약·돌진·회전·경직·사망에 전신을 주는 판단은 [`combat-motion`](../../src/presentation/actors/combat-motion.ts) 한곳에 있다. 영웅별 예외는 [모션 프로필](../../src/content/combat/hero-motion.ts)의 `fullBodyAttacks` 목록이다. 행동별 적용 범위 표로 넓히지는 않았다.
- **Unity.** 호스트가 `LayeredPose`의 `body`·`legs`·`fade`로 자기 레이어를 만든다. 드라이버 전환 때 `layers`를 받게 바꾸고 이 필드를 지운다.
- 원래 완료 기준은 레이드 모션 검사와 리플레이 비교의 통과, 그리고 화면 확인(팔을 휘두르는 동안 이어지는 발걸음, 걷기·달리기 전환의 발 위상, 도약·돌진·회전·경직·사망, 방패 자세, 공중 시전과 낙하)이다. 두 검사는 통과한다. 화면은 기준 각본의 샷과 뼈 비교로 확인했고, 방패 자세와 공중 동작을 사람이 플레이하며 본 것은 아니다.

## 5단계. 레이드 이전

Babylon과 Three의 레이드가 생존전과 같은 `EngineStage` 계약 `1.0`을 쓴다. [레이드 화면](../../src/features/raid/battle/run-and-raid.ts)은 로비와 경기 전환을 맡는다. [입력](../../src/features/raid/battle/raid-battle-input.ts)과 [렌더 루프](../../src/features/raid/battle/raid-battle-frames.ts)를 분리했고, 경기 구동은 [로컬](../../src/features/raid/battle/raid-local-session.ts)·[Photon](../../src/features/raid/battle/raid-online-session.ts)·[리플레이](../../src/features/raid/battle/raid-replay-session.ts) 세션이 맡는다.

- **장면 빌더.** [`raid-scene.ts`](../../src/presentation/raid/raid-scene.ts)의 `raidStageSpec`이 렌즈·조명·그림자 범위·안개를, `createRaidScene`이 `RaidPresentationFrame`에서 `Frame`을 낸다. 주자는 영웅 모델의 노드와 포즈 레이어, 팀 고리(`ring`), 발밑 그림자(`blob`), 체력바(`bar`), 제트 연료 게이지(`sprite`), 분신(같은 모델의 두 번째 노드)으로 나간다. 모델은 출전 영웅이 정해질 때 `prepare`로 불러오고, 그동안은 원기둥(`shape`)을 그린다. 불러오지 못한 모델은 다음 경기에 다시 요청한다.
- **질의.** [`createRaidAim`](../../src/presentation/raid/raid-aim.ts)이 세션 뷰포트와 화면에 나간 장면으로 지면 조준점, 방향, 대상 선택, 피해 숫자 위치를 답한다. 대상은 주자와 마차의 곧은 상자다. 커서 광선이 상자에 닿으면 그 대상을 고르고, 닿지 않으면 조준 반경 안에서 화면상 가장 가까운 상자를 고른다. Babylon의 메시 피킹을 지웠다(D2).
- **호스트.** [`raid-stage.ts`](../../src/platform/browser/rendering/raid-stage.ts)가 드라이버로 세션을 열고 장면 빌더와 조준 도우미를 잇는다. 손으로 적던 `RaidCourse` 인터페이스를 지웠고, 모드 화면은 호스트가 돌려주는 `RaidStage`를 쓴다. 기기 설정은 `RenderOptions`로 넘긴다. [엔진 선택](../../src/platform/browser/rendering/battle-renderer.ts)은 렌더러마다 레이드용 드라이버 하나만 안다.
- **Babylon 전용 표현.** [`customs/raid-course.ts`](../../src/platform/browser/babylon/customs/raid-course.ts)가 둑길과 지평선(`raid.arena`), 마차와 지휘관(`raid.wagon`), 번개 장판(`raid.hazard`), 팀 핑과 방위 화살표(`raid.marks`), 훈련장(`raid.training`), 전투 FX와 장비·보호막·검 잔상(`raid.combat`)을 등록한다. 여섯 개 모두 같은 프로세스 전용 인자(`RaidSceneLocal`)로 경기 상태를 읽는다.
- **대체 표현.** [`raid-arena-draws.ts`](../../src/presentation/raid/raid-arena-draws.ts)가 `custom`이 없는 드라이버의 전장을 낸다. 도로·난간·절벽은 `StageSpec.statics`와 프레임별 위치(`Frame.statics`), 마차는 상자와 원기둥, 번개는 넓은 `polyline`과 `beam`, 핑은 상자다. Three는 이것과 공용 전투 FX 드로우 리스트로 레이드를 그린다.
- **계약 0.3.** 이 단계에서 안개, 모델 추가 로드(`prepare`), 모델 인스턴스, 직사각형 지면, 상자 인스턴스, 프레임별 정적 요소 이동, 노드의 `pitch`·`roll`을 넣었다.
- **지운 것.** `three/raid/`·`three/actors/`·`three/combat/` 전체와 Babylon의 레이드 코스·주자 배우·제트 연료 게이지·조준 가이드·메시 피킹·뷰포트 투영·접지 그림자다. 두 엔진의 카메라로 투영하는 코드는 [테스트 보조 파일](../../tests/fixtures/)로 옮겨 공용 투영과 비교하는 데만 쓴다.

| 위치                            | 파일 | 줄     | game | content | presentation |
| ------------------------------- | ---- | ------ | ---- | ------- | ------------ |
| `engine-core`                   | 23   | 2,051  | 0    | 0       | 0            |
| `engine-driver-babylon`         | 14   | 1,685  | 0    | 0       | 0            |
| `engine-driver-three`           | 7    | 1,215  | 0    | 0       | 0            |
| `src/platform/browser/babylon/` | 76   | 10,026 | 110  | 45      | 55           |
| `src/platform/browser/three/`   | 2    | 14     | 0    | 0       | 0            |
| `src/platform/browser/unity/`   | 5    | 329    | 0    | 0       | 2            |

검증한 내용은 다음과 같다.

- `npm run check`, `npm test`(706개), `npm run build`가 통과한다. [리플레이](../../tests/integration/raid-replay.test.mjs)와 [전투 기준 경기](../../tests/integration/raid-combat-baseline.test.mjs)가 들어 있다.
- 화면 분리 후 Three와 Babylon 각각에서 브라우저로 훈련장의 이동 키 누름·해제와 일시정지·재개, 봇전 시작을 확인했다. 저장된 리플레이는 재생 중 틱이 진행됐고, 기록 화면으로 돌아가면 렌더 캔버스와 재생 컨트롤이 해제됐다.
- [레이드 장면 검사](../../tests/unit/raid-scene.test.mjs)가 모델 로딩 전후의 노드와 그리기, 팀 고리와 기본 공격 범위, `custom`별 대체 표현, 로드 실패 뒤 재요청, 분신, 안개, 도로 조각의 위상을 확인한다. 조준 가이드·대상 선택·제트 연료·그림자 검사는 삭제한 Babylon·Three 구현 대신 공용 그리기와 조준 도우미를 검사한다.
- [실시간 비교](#0단계-기준선)에서 4단계 캡처와 맞춰 봤다. Babylon 레이드 14장은 평균 0.03~0.10/255, 달라진 화소 0.04~0.14%다. 차이는 팀 고리에서 난다. 생존전 8장과 적합성 장면 4장은 화소 단위로 같다. Three 레이드는 확인한 6장이 평균 12.0~13.5/255로 다르고, 아래에 적은 의도한 변화다.

이전과 달라진 동작은 다음과 같다.

- Babylon 레이드의 대상 선택이 메시 경계에서 곧은 상자로 바뀌었다. 무기나 망토 끝을 눌러도 잡히던 대상이 몸통 상자 기준으로 잡힌다. 커서 아래 지점은 도로 메시 대신 높이 0의 평면에서 구한다.
- 팀 고리가 조명을 받는 토러스에서 단색 고리가 됐다. 색은 이전 화면에 맞췄고 음영은 없다.
- 모델을 불러오는 동안의 체력바 높이가 모든 영웅에서 같다. 어비스만 더 높던 예외를 없앴다.
- Three 레이드가 드라이버의 조명과 Babylon과 같은 체력바·고리 치수, 영웅 크기(0.96배에서 1배)를 쓴다. 분신, 제트 연료 게이지, 기본 공격 범위선이 새로 나온다. 전장은 Three 전용 코드 대신 대체 표현이 그리고, 둥근 언덕이던 절벽이 각진 바위가 됐다.
- 자기 크기가 없는 영웅 모델(렌드, 바스티온, 라임)은 드라이버가 발을 지면에 맞춘다.

남은 일은 다음과 같다.

- ~~Babylon의 둑길, 마차 재질, 분신용 영웅 로더가 기기의 그래픽 설정을 직접 구독한다.~~ 세 곳 모두 스테이지가 넘기는 `watchLook`으로 품질과 강도를 받는다. `src/platform/browser/babylon/`은 이제 기기 설정 모듈을 가져오지 않는다. 변경 전 커밋의 캡처(`phase5`)와 Babylon 레이드 14장, 생존전 5장이 화소 단위로 같다.
- 팀 고리가 일부만 겹치면 교차하는 곳에서 보이는 고리가 드라이버마다 다르다. 적합성 무대에 고리 두 개를 그려 쟀다. 중심이 같으면 두 드라이버 모두 목록에서 뒤에 있는 고리가 보인다. 중심이 0.3 m 어긋나면 Babylon은 두 튜브의 깊이로 정해져 교차점마다 다른 고리가 보이고, Three는 평평한 고리를 카메라 거리로 정렬해 한쪽이 모두 덮는다. 그리는 순서나 높이 1 mm 차이로는 맞춰지지 않았다. 고리의 입체 표현에서 오는 차이라서 엔진별 룩(D4)으로 두고 고치지 않는다.
- Photon 다중 클라이언트 실접속은 이번 화면 분리 검증 범위에 포함하지 않았다.

## 패키지 분리

6단계에서 앞당겨 3단계 뒤에 했다. 코어와 Three·Babylon 드라이버가 이미 게임 계층을 import하지 않아 폴더를 옮기는 것으로 끝났다.

- **패키지.** [`packages/engine-core`](../../packages/engine-core/package.json)(이전 `src/engine-interface/`), [`packages/engine-driver-three`](../../packages/engine-driver-three/package.json)(이전 `three/driver/`와 좌표 변환·렌더러·카메라), [`packages/engine-driver-babylon`](../../packages/engine-driver-babylon/package.json)(이전 `babylon/driver/`와 조명·해상도·렌더러·카메라·그림자·효과 머티리얼)이다. npm 워크스페이스로 묶고 `@run-and-raid/<이름>/<파일>.ts`로 가져온다. 앱의 `#engine-interface` 별칭은 없앴다.
- **경계.** 패키지는 자기 `package.json`을 따르므로 앱의 `#game`·`#content`·`#presentation` 별칭이 풀리지 않는다. [패키지 검사](../../tests/unit/engine-adapter-budget.test.mjs)가 드라이버 패키지의 import를 자기 파일·코어·자기 SDK로 묶고, [경계 테스트](../../tests/unit/hero-mode-boundary.test.mjs)가 코어의 import를 자기 파일로 묶는다. lint는 SDK와 드라이버 패키지의 교차 import, 화면·게임 계층의 드라이버 import를 막는다.
- **남긴 것.** 게임 전용 엔진 코드(레이드 어댑터, Babylon의 `custom` 구현과 FX)는 `src/platform/browser/{babylon,three}/`에 있고 드라이버 패키지의 파일을 가져다 쓴다. 패키지는 빌드 산출물 없이 TypeScript 원본을 그대로 내보내고, 공개 진입점을 따로 추리지 않았다. Unity 연결(`src/platform/browser/unity/`)과 C# 드라이버의 패키지화는 Unity 드라이버 전환과 함께 차기에 한다.
- **검증.** `npm run check`, `npm test`, `npm run build`가 통과한다. [실시간 비교](#0단계-기준선)에서 Three·Babylon의 생존전·레이드·적합성 장면이 옮기기 전 캡처와 화소 단위로 같다.

| 위치                            | 파일 | 줄     | game | content | presentation |
| ------------------------------- | ---- | ------ | ---- | ------- | ------------ |
| `engine-core`                   | 23   | 1,929  | 0    | 0       | 0            |
| `engine-driver-babylon`         | 12   | 1,315  | 0    | 0       | 0            |
| `engine-driver-three`           | 7    | 1,187  | 0    | 0       | 0            |
| `src/platform/browser/babylon/` | 87   | 11,035 | 122  | 46      | 59           |
| `src/platform/browser/three/`   | 8    | 1,015  | 13   | 5       | 13           |
| `src/platform/browser/unity/`   | 5    | 329    | 0    | 0       | 2            |

## 6단계. 새 엔진

Unity 드라이버 전환과 함께 차기 작업이다.

- C# 드라이버를 Unity 패키지로 만들고 페이지 쪽 Unity 연결을 `engine-driver-unity` 패키지로 옮긴다. 드라이버 작성 안내와 적합성 검사를 문서화한다.
- Unreal 드라이버를 만든다. 합격 기준은 `src/presentation/`과 `src/features/`를 고치지 않고 생존전이 Unreal에서 도는 것이다.
- FX 실험실과 모델 미리보기는 Babylon 전용 도구로 남기고 확장 핸들을 쓴다.

## 병행 작업

엔진 계약과 무관하게 진행할 수 있다.

- **프레임 루프 분리(완료).** [`FrameTickClock`](../../src/game/session/frame-tick-clock.ts)이 프레임 간격과 고정 틱 진행, 다음 틱까지의 비율을 맡고, 생존전과 레이드의 로컬 경기가 함께 쓴다. 생존전 화면에서 [프레임 루프](../../src/features/survivors/survival-field-frames.ts)(틱 진행·보간·정지 후 재개)와 [입력 → 명령 변환](../../src/features/survivors/survival-field-input.ts)을 떼어 냈다. 명령 변환은 공유하지 않았다. 생존전은 틱마다 방향 벡터와 한 번짜리 점프·스킬을 넘기고, 레이드는 조향 값과 명령 이름을 세션에 보내서 형식이 다르다. 두 렌더러에서 생존전의 이동·스킬·설정 열기와 닫기, 레이드 봇전의 일시정지와 재개를 브라우저로 확인했다.
- **생존전 화면 분리(완료).** 생존전 화면에서 [조준 판단](../../src/features/survivors/survival-field-aim.ts)(커서·방향 입력을 스킬 미리보기로 바꾼다), [키보드](../../src/features/survivors/survival-field-keys.ts)(이동·점프·스킬 키와 조준 중 화살표 조작), [HUD](../../src/features/survivors/survival-field-hud.ts)(자동 공격·점수·스킬 버튼·점프 버튼과 그 갱신)를 떼어 냈다. 화면 본체에는 세션 시작, 설정과 렌더러 전환, 모듈 연결이 남는다. 두 렌더러에서 키보드 조준과 확정, 점프, 자동 공격 전환, 설정 열기와 닫기를 브라우저로 확인했다. 고를 수 있는 렌더러 목록, 시작 렌더러와 Babylon 폴백은 [캔버스 호스트](../../src/platform/browser/rendering/survival-render-host.ts)가 정하고, 화면은 전환하는 동안 경기를 멈추는 일만 한다. Unity를 고른 상태의 폴백과 세션 중 Babylon ↔ Three 전환을 브라우저로 확인했다. 효과음 재생기와 브라우저 오디오 잠금 해제는 레이드의 `raid-audio.ts`처럼 [`survival-audio.ts`](../../src/platform/browser/audio/survival-audio.ts)가 맡는다. 영웅을 바꿔 두 번 진행하고 나갈 때까지 오디오 컨텍스트가 하나로 유지되다 닫히는 것을 확인했다.
- **공용 FX 이름 정리(완료).** Babylon [`effects/`](../../src/platform/browser/babylon/effects/)에서 생존전과 레이드가 함께 쓰는 FX의 이름에서 `Raid`를 뺐다. 피격·상태·치유·보호막·돌진 바람·불기둥과 영웅 FX의 `createRaid*` 11개, 그리고 `barrierDiameter`, `lightSpriteMaterial`, `createEditableLight`, `statusGlyphs`, `hasStatusLabel`, `GlyphStroke`다. 동작은 바꾸지 않았다.

## 검증

| 대상      | 방법                                                                                                                                                                                             |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 장면 빌더 | 기록용 드라이버로 고정 틱의 `Frame`을 기준 파일과 비교한다                                                                                                                                       |
| 질의      | [카메라 검사](../../tests/integration/scene-camera.test.mjs)와 [조준 일치 검사](../../tests/integration/engine-aim-parity.test.mjs)가 공용 투영, Three, Babylon의 투영·조준·대상 선택을 비교한다 |
| 드라이버  | 적합성 장면(표식 노드 격자, 프리미티브 종류별 한 개, 포즈 레이어)을 그려 화면 위치를 확인한다                                                                                                    |
| 경계      | 드라이버는 core와 자기 SDK만, 라이브러리는 자기 자신만 import하는지 검사한다                                                                                                                     |
| 전송      | 생성한 C# 계약과 TS 전송 타입의 필드를 비교한다. 프로토콜 버전 불일치를 실패로 보고한다                                                                                                          |
| 회귀      | 단계마다 `npm run check`, `npm test`, [기준 화면](#0단계-기준선) 비교                                                                                                                            |
| 코어 이식 | 같은 초기 설정과 명령으로 위치·타격·결과를 대조한다. [네이티브 호스트 검증](../../tools/native-poc/README.md)                                                                                    |

## 위험

- **계약을 근거보다 앞서 만든다.** 모드는 둘이고 Unity는 영웅 하나만 그린다. 계약은 생존전에서 시작하고 레이드를 옮길 때까지 고정하지 않는다.
- **최소공배수로 수렴한다.** Babylon의 표현을 줄이지 않는다. 공통 프리미티브로 옮기기 어려운 효과는 `custom`으로 남긴다.
- **프레임 전송 비용.** 2단계에서 측정하고 이진 코덱을 대안으로 둔다.
- **Babylon 모션 교체.** 레이드 모션 검사가 이전 구현에 맞춰져 있었다. 4단계에서 비교 테스트를 먼저 만들고 바꿨다.
- **같은 영역의 동시 작업.** 조준 가이드와 지형 공통화가 이 계획과 같은 파일을 고친다. 단계를 시작할 때 대상 파일의 진행 중인 변경을 먼저 확인한다.

## 결정 사항

| 번호 | 질문                   | 권장                                                                           |
| ---- | ---------------------- | ------------------------------------------------------------------------------ |
| D1   | 라이브러리 범위        | 3D 표현만. 오디오와 입력은 페이지에 둔다                                       |
| D2   | Babylon 대상 선택      | 공용 상자 피킹으로 통일한다                                                    |
| D3   | 프레임 모델            | 매 프레임 전체 스냅샷                                                          |
| D4   | 엔진 간 화면 일치 수준 | 장면 구성과 조작 판정 일치. 룩은 엔진별로 조정한다                             |
| D5   | 패키지 분리 시점       | 3단계 뒤로 앞당겼다. 코어와 Three·Babylon 드라이버가 npm 워크스페이스 패키지다 |
| D6   | 이름                   | `@run-and-raid/engine-core`, `@run-and-raid/engine-driver-*`                   |
| D7   | 장비 대체 메시         | 에셋 파이프라인에서 GLB에 굽는다. 어렵다면 `custom` 부착물로 둔다              |
