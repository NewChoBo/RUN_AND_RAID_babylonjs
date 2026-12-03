# 엔진 로드맵

[엔진 구조](ENGINE.md)의 목표에 이르는 단계다. 각 단계가 끝나면 모든 렌더러가 동작하고 `npm run check`와 `npm test`가 통과해야 한다. 생존전에서 계약을 만들고 레이드에서 검증한 뒤 고정한다.

| 단계 | 내용                           | 끝나면 달라지는 것                                   |
| ---- | ------------------------------ | ---------------------------------------------------- |
| 0    | 기준선                         | 어댑터 규모와 화면을 수치와 캡처로 비교할 수 있다    |
| 1    | 계약에서 빼기                  | 생존전의 조준 판정이 세 렌더러에서 같다              |
| 2    | 코어 계약 v0과 생존전 드라이버 | 생존전이 `EngineStage` 하나로 돈다                   |
| 3    | FX 드로우 리스트               | Unity에 Three와 같은 전투 FX가 나온다                |
| 4    | 애니메이션 통합                | 세 드라이버가 같은 `PoseLayer`를 받는다              |
| 5    | 레이드 이전                    | 모드를 추가해도 드라이버를 고치지 않는다. 계약 `1.0` |
| 6    | 패키지 분리와 새 엔진          | Unreal 드라이버로 구조를 검증한다                    |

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

비교는 프레임마다 평균 채널 차이와 눈에 띄게 달라진 화소 비율을 낸다. 설치된 Chrome을 쓰며, 그래픽 장치가 다르면 화소가 달라지므로 기준과 비교 대상은 같은 기기에서 찍는다. 기준 화면에서 다음 차이를 확인했다.

- 조준 고리의 굵기가 렌더러마다 다르다.
- 같은 틱에서 타격 FX와 상태 문구는 Babylon에만 나온다.
- 레이드의 Three는 마차와 지형이 단순한 대체 표현이고, Babylon에 있는 바닥 격자와 점선 범위 표시가 없다.

## 1단계. 계약에서 빼기

완료. 대상은 생존전이고, 동작 변화는 Babylon의 대상 선택 방식 하나다.

- **계약.** [`SurvivalView`](../../src/platform/browser/rendering/survival-view.ts)는 `startRendering`, `present(frame)`, 모델 보고(`models`)만 가진다. 모드 화면은 [렌더 호스트](../../src/platform/browser/rendering/survival-renderer.ts)가 주는 `SurvivalStage`에 입력 객체 하나를 넘기고 조준 답을 받는다.
- **프레임.** [`createSurvivalFrames`](../../src/presentation/survivors/survival-frame.ts)가 세 렌더러가 받는 프레임 하나를 만든다. 카메라, 배우별 위치·방향·합성된 포즈 레이어·체력·체력바 치수, 공격 예고, 조준 미리보기가 들어 있다. Unity로 가는 평면 JSON은 [`encodeSurvivalFrame`](../../src/presentation/survivors/survival-transport.ts)이 같은 프레임에서 만든다. C#이 읽는 형식은 바뀌지 않았다.
- **질의.** [`createSurvivalAim`](../../src/presentation/survivors/survival-aim.ts)이 마지막 프레임의 카메라, 공용 렌즈, 화면 사각형으로 지면 조준점, 배치, 대상 선택, 피해 숫자 위치를 답한다. 어댑터에는 질의 코드가 없다. 대상 선택은 [`pickActorBox`](../../src/presentation/combat/target-pick.ts)가 보이는 배우의 상자를 투영해 고른다. Babylon 생존전은 메시 단위 경계 대신 모델 전체 상자를 쓴다(D2).
- **포즈.** Three [actor-model](../../src/platform/browser/three/actors/actor-model.ts)은 받은 레이어를 적용한다. 레이드 주자의 해석기는 [runner-view](../../src/platform/browser/three/raid/runner-view.ts)가 갖고 5단계에서 장면 빌더로 옮긴다.
- **치수.** 체력바 크기, 머리 높이, 연습 표적의 치수와 색, 피해 숫자 높이는 [`field-assets.ts`](../../src/content/survivors/field-assets.ts)에 있다.
- **옵션.** 호스트가 모션 줄이기를 프레임에, 품질·효과 강도·캡처·룩 스위치를 `SurvivalViewOptions`에 담아 넘긴다. 생존전 어댑터는 `matchMedia`와 URL 쿼리를 읽지 않는다.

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
- 프레임의 `playback`은 Babylon [`ModelMotion`](../../src/platform/browser/babylon/actors/model-motion.ts)만 읽는다. 4단계에서 포즈 레이어로 바꾸고 지운다.
- Three·Babylon의 전투 FX와 Babylon의 영웅 전용 표현(분신, 부착물, 검 잔상, 보호막)은 아직 경기 상태를 직접 읽는다. 3단계 대상이다.
- 선택 상자는 렌더러가 불러온 모델에서 잰다. 해머는 Babylon과 Three가 같은 값(높이 2.282 m, 반폭 1.029 m)을 내고, Unity는 C#이 잰 값(2.205 m, 1.078 m)이라 최대 8% 다르다. 2단계의 `AssetReport`에서 재는 방법을 하나로 맞춘다.

## 2단계. 코어 계약 v0과 생존전 드라이버

- `contract/`, `runtime/`, `testing/`을 `src/engine-interface/` 아래에 만든다. `Draw`는 생존전에 필요한 `ring`, `disc`, `sector`, `polyline`, `bar`, `blob`, `shape`부터 넣는다.
- `createSurvivalScene`이 `Frame`을, `survivalStageSpec`이 `StageSpec`을 낸다.
- `RenderOptions`와 `setOptions`를 넣고 Babylon의 해상도·조명·마감이 기기 설정을 직접 구독하지 않게 한다. 모델 경계 상자를 재는 방법을 `AssetReport`에서 하나로 맞춘다.
- 드라이버는 Three, Unity, Babylon 순서로 만든다. Three는 가장 작고 이미 프리미티브 구조다. Unity는 이미 프레임 기반이므로 C# `Practice*`를 범용 `Stage*`로 바꾸고 계약 생성기를 붙인다. Babylon은 노드와 프리미티브만 범용으로 구현하고 [전투 FX 처리기](../../src/platform/browser/babylon/effects/combat-effects.ts)는 `custom` 하나로 감싸 그대로 쓴다.
- 레이드 규모(주자 10명, 프리미티브 수백 개)의 합성 프레임으로 Unity Web 전송 비용을 측정한다.
- 완료 기준: 생존전이 세 드라이버에서 `EngineStage`로 돈다. Three·Unity의 생존전 코드에 게임 계층 import가 없다. `three/survivors/`, `unity/survival-view.ts`, 엔진별 지형 코드 세 벌이 사라진다. 기록용 드라이버로 생존전 기준 프레임 테스트가 생긴다.

## 3단계. FX 드로우 리스트

- [Three FX](../../src/platform/browser/three/combat/effects.ts)에서 무엇을 그릴지 정하는 로직을 `src/presentation/combat/`의 `combatEffectDraws`로 옮긴다. `flat`, `sprite`, `beam`, 방향이 있는 `shape`를 추가한다.
- Three FX 파일을 범용 프리미티브 렌더러로 대체한다. Unity는 C# 프리미티브 렌더러만으로 같은 FX를 얻는다.
- Babylon의 영웅 전용 효과를 단순한 것부터 `custom` 키로 나눈다. 어댑터의 영웅 id 분기는 `#content/combat/hero-fx`와 표현 계층으로 옮긴다.
- 완료 기준: Unity 생존전에 Three와 같은 FX가 나온다. 어댑터에 영웅 id 분기가 없다.

## 4단계. 애니메이션 통합

- Babylon에 `PoseLayer`를 적용하는 샘플러를 만들고 [`ModelMotion`](../../src/platform/browser/babylon/actors/model-motion.ts)의 내부 전환 상태를 없앤다. 레이드 주자 표현도 합성된 레이어를 낸다.
- `ModelMotion`은 전환 시작 시점의 실제 뼈 값에서 섞고 `LayeredPoseResolver`는 이전 클립의 마지막 표본에서 섞는다. 고정 틱에서 두 방식의 뼈 회전을 비교하는 테스트를 먼저 만들고 허용 오차를 정한다.
- 기본 이동 레이어 위에 상체 행동을 겹치고, 필요한 행동에 전신 우선권을 주는 구조로 넓힌다.

| 소유 범위          | 할 일                                                                                                 |
| ------------------ | ----------------------------------------------------------------------------------------------------- |
| 전투 코어          | 승인·발사·착지·중단 틱과 실제 이동을 제공한다                                                         |
| 모드               | 시뮬레이션이 허용한 이동 상태와 속도를 전달한다. 레이드는 도로 기준 속도와 걷기·달리기 전환을 준다    |
| 캐릭터·리그 데이터 | 모션 프로필에 행동별 상체·전신 적용 범위와 클립 키를 둔다. 필요한 트랙이 없는 모델은 전신 클립을 쓴다 |
| 표현 계층          | 이동 위상과 행동 시간을 따로 표본화하고 착지·경직·사망과 이동 전환의 우선순위를 한곳에서 정한다       |

- 완료 기준: [레이드 모션 검사](../../tests/integration/raid-motion.test.mjs)와 리플레이 비교가 통과한다. 팔을 휘두르는 동안 발걸음이 이어지고 걷기·달리기 전환에서 발 위상이 튀지 않는다. 도약·돌진·회전·경직·사망, 방패 자세, 공중 시전과 낙하를 확인한다.

## 5단계. 레이드 이전

- `RaidPresentationFrame`을 `createRaidScene`의 `Frame`으로 바꾼다. 주자 한 명의 구성 요소(모델, 팀 고리, 체력바, 보호막, 분신, 부착물)를 3·4단계 결과로 표현한다.
- 마차, 도로, 지평선, 훈련장은 `custom`으로 감싸고 대체 표현을 붙인다.
- `RaidCourse`를 지우고 [`run-and-raid.ts`](../../src/features/raid/battle/run-and-raid.ts)를 입력, 세션 구동(로컬·Photon·리플레이), 렌더 루프, 화면 흐름으로 나눈다.
- 완료 기준: 레이드가 Babylon·Three에서 `EngineStage`로 돈다. [리플레이](../../tests/integration/raid-replay.test.mjs)와 [전투 기준 경기](../../tests/integration/raid-combat-baseline.test.mjs)가 통과한다. 계약을 `1.0`으로 고정한다.

## 6단계. 패키지 분리와 새 엔진

- npm 워크스페이스로 `engine-core`와 드라이버 패키지를 나눈다. C# 드라이버는 Unity 패키지로 만든다. 드라이버 작성 안내와 적합성 검사를 문서화한다.
- Unreal 드라이버를 만든다. 합격 기준은 `src/presentation/`과 `src/features/`를 고치지 않고 생존전이 Unreal에서 도는 것이다.
- FX 실험실과 모델 미리보기는 Babylon 전용 도구로 남기고 확장 핸들을 쓴다.

## 병행 작업

엔진 계약과 무관하게 진행할 수 있다.

- [`survival-field.ts`](../../src/features/survivors/survival-field.ts)에서 고정 틱 진행·보간·일시정지 루프와 입력 → 명령 변환을 분리해 레이드와 공유한다.
- Babylon에서 `createRaid*` 이름을 가진 공용 FX(피격, 상태, 치유)의 이름을 정리한다.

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
- **Babylon 모션 교체.** 레이드 모션 검사가 현재 구현에 맞춰져 있다. 4단계를 따로 두고 비교 테스트를 먼저 만든다.
- **같은 영역의 동시 작업.** 조준 가이드와 지형 공통화가 이 계획과 같은 파일을 고친다. 단계를 시작할 때 대상 파일의 진행 중인 변경을 먼저 확인한다.

## 결정 사항

| 번호 | 질문                   | 권장                                                              |
| ---- | ---------------------- | ----------------------------------------------------------------- |
| D1   | 라이브러리 범위        | 3D 표현만. 오디오와 입력은 페이지에 둔다                          |
| D2   | Babylon 대상 선택      | 공용 상자 피킹으로 통일한다                                       |
| D3   | 프레임 모델            | 매 프레임 전체 스냅샷                                             |
| D4   | 엔진 간 화면 일치 수준 | 장면 구성과 조작 판정 일치. 룩은 엔진별로 조정한다                |
| D5   | 패키지 분리 시점       | 6단계. 그전에는 저장소 안에서 경계 검사로 강제한다                |
| D6   | 이름                   | `engine-core`, `engine-driver-*`                                  |
| D7   | 장비 대체 메시         | 에셋 파이프라인에서 GLB에 굽는다. 어렵다면 `custom` 부착물로 둔다 |
