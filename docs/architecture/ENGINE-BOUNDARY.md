# 엔진 공통 코드와 어댑터 책임

2026년 12월 4일 기준 커밋 `ca943f9` 위에서 Babylon, Three, Unity Web·Windows와 예정된 Unreal의 경계를 점검하고 정리한 결과다. 목표 구조는 [웹과 네이티브 엔진 호스트 1차 목표](ENGINE-HOSTS.md)를 따른다. 생존전을 첫 적용 대상으로 삼았고, 레이드의 규칙·리플레이·추격 카메라는 옮기지 않았다.

## 책임 구분

| 항목               | 공용 코드                                                                                                                                                                                                                                                                                     | 엔진 어댑터가 맡는 일                                                                                                                                                                                                                |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 세션 틱            | `#game` 세션과 [`FixedTickStepper`](../../src/game/session/fixed-tick-stepper.ts). 브라우저와 Unity Windows의 WebView2 UI가 같은 TS 세션을 30Hz로 진행한다.                                                                                                                                   | Unity 에디터 연습장과 화면 캡처 모드는 PuerTS에서 같은 세션을 실행한다.                                                                                                                                                              |
| 입력 명령          | `PracticeInput`(이동·조준·시전·점프). 화면 입력은 [생존전 화면](../../src/features/survivors/survival-field.ts)이 명령으로 바꾼다.                                                                                                                                                            | 포인터·키·포커스를 받는다. Unity Web은 키보드 캡처를 끄고 페이지가 입력을 받는다. Unity Windows도 페이지가 입력을 받는다. 연습 씬의 진단용 입력은 [`PracticeFixture`](../../engines/unity/Assets/Scripts/PracticeFixture.cs)에 있다. |
| 좌표와 투영        | [`perspectiveViewport`](../../src/presentation/camera/perspective-viewport.ts)가 공용 카메라 자세와 렌즈로 광선·투영·대상 상자를 계산한다. 지면 조준과 대상 선택은 [`ground-aim`](../../src/presentation/combat/ground-aim.ts)·[`target-pick`](../../src/presentation/combat/target-pick.ts). | 게임 좌표(+X 오른쪽, +Y 위, +Z 전방)를 SDK 좌표로 바꾼다. Three는 X를 반전하고, Unity는 축이 같아 그대로 쓴다. Babylon·Three는 자체 카메라로 같은 값을 낸다.                                                                         |
| 카메라             | [`survivalCameraPose`](../../src/presentation/survivors/survival-camera.ts)와 렌즈.                                                                                                                                                                                                           | 자세를 SDK 카메라에 적용한다.                                                                                                                                                                                                        |
| 보간               | 플레이어 위치·높이는 화면이 직전 틱과 `subtick`으로 보간한다. 다른 주자는 [`survival-scene-frame`](../../src/presentation/survivors/survival-scene-frame.ts)이 `positionAfter`로 보간한다. Unity 네이티브 브리지도 같은 식을 쓴다.                                                            | 렌더 프레임마다 공용 프레임을 그린다.                                                                                                                                                                                                |
| 모션 선택과 레이어 | [`combat-motion`](../../src/presentation/actors/combat-motion.ts)이 클립을 고르고, [`LayeredPoseResolver`](../../src/presentation/actors/layered-pose.ts)가 상체·하체 레이어, 보폭 위상, 발 고정, 0.1초 전환을 정한다.                                                                        | 뼈 샘플링. Three는 AnimationMixer, Unity는 Legacy Animation 상태와 Mixing Transform, Babylon은 기존 `ModelMotion`을 쓴다.                                                                                                            |
| 체력·조준 표시     | [`health-display`](../../src/presentation/combat/health-display.ts), [`aim-guide`](../../src/presentation/combat/aim-guide.ts). 엔진 프레임에 막대 높이·폭과 조준 고리를 담는다.                                                                                                              | 막대·고리·선을 그린다. 피해 숫자는 공용 DOM UI가 어댑터의 투영 결과로 그린다.                                                                                                                                                        |
| 조명과 색 보정     | [`battleLightingLevels`](../../src/presentation/rendering/battle-lighting-levels.ts)가 그래픽 강도별 조명·노출·대비·채도·비네트 값을 낸다. 지형 색과 소품은 `#content/survivors`.                                                                                                             | Babylon ImageProcessing, Unity 조명·[`PracticeGrade`](../../engines/unity/Assets/Scripts/PracticeGrade.cs) 등 SDK 자원과 셰이더.                                                                                                     |
| 전투 FX            | 영웅 FX 데이터는 `src/content/combat/hero-fx/`, 시점과 모양은 `src/presentation/combat/`.                                                                                                                                                                                                     | Babylon·Three가 구현한다. Unity는 연습장의 공격 예고 고리와 피격 색만 그린다.                                                                                                                                                        |
| 오디오 이벤트      | [`combat-audio`](../../src/platform/browser/audio/combat-audio.ts)가 `CombatView`를 읽는다.                                                                                                                                                                                                   | Unity Web과 Windows 모두 같은 페이지 오디오를 사용한다.                                                                                                                                                                              |
| HUD                | Svelte·TS UI. 체력·쿨타임·처치 수와 피해 숫자.                                                                                                                                                                                                                                                | 브라우저와 Unity Windows는 공용 HUD, 에디터 연습장은 IMGUI 디버그 HUD를 사용한다.                                                                                                                                                    |
| 렌더 자원·생명주기 | [`RenderRuntime`](../../src/engine-interface/render-runtime.ts)과 [`bindRenderRuntime`](../../src/platform/browser/rendering/render-runtime.ts).                                                                                                                                              | 캔버스·컨텍스트·엔진 인스턴스 생성과 해제. Unity Web은 `Quit()`으로 해제한다.                                                                                                                                                        |

엔진 프레임은 [`createSurvivalEngineFrames`](../../src/presentation/survivors/survival-engine-frame.ts)가 만든다. 모든 필드를 항상 채운 평면 JSON이라 Unity의 `JsonUtility`가 그대로 읽는다. Unity Web 어댑터와 Unity 네이티브 브리지가 같은 함수를 쓰므로, Windows와 Web에서 같은 틱의 화면이 같은 값으로 그려진다. Unreal도 같은 프레임을 받도록 설계했다.

## 이번에 정리한 중복

| 이전                                                                                               | 현재                                                                                                                                                   |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Three 생존전과 Unity 브리지가 각자 플레이어·슬라임 자세, 대기 클립 대체, 공격 예고를 계산          | 두 곳 모두 `createSurvivalSceneFrames`를 읽는다. Unity는 그 위의 엔진 프레임을 읽는다.                                                                 |
| Three `actor-model`이 보폭 위상과 하체 고정을 직접 계산하고 Unity는 레이어 없이 전신 클립만 샘플링 | `LayeredPoseResolver`를 Three와 Unity가 함께 쓴다. Unity는 하체 레이어와 0.1초 전환을 새로 적용했다.                                                   |
| Three가 대상 상자 투영을 직접 계산                                                                 | `projectActorBox`를 Three와 Unity Web이 함께 쓴다.                                                                                                     |
| Babylon만 그래픽 강도별 조명 값을 계산                                                             | `battleLightingLevels`를 Babylon과 Unity가 함께 쓴다. 프로필 타입도 표현 계층으로 옮겼다.                                                              |
| `SurvivalViewSource`를 플랫폼 계층에서 별도로 선언                                                 | 표현 계층의 `SurvivalSceneSource`를 별칭으로 쓴다.                                                                                                     |
| Unity 브리지가 지형 색·소품·렌즈를 직접 직렬화                                                     | `survivalEngineStage`가 Unity Web·네이티브에 같은 무대 설명을 준다.                                                                                    |
| 렌더러 설정이 레이드와 생존전에 같은 목록을 강제                                                   | [`battle-renderer`](../../src/platform/browser/rendering/battle-renderer.ts)가 모드별 지원 목록을 나눈다. 레이드는 Unity 선택 시 Babylon으로 진행한다. |

Babylon, Three, Unity는 각자의 `battle-engine.ts`에서 지원하는 모드의 팩토리만 노출한다. [브라우저 계약](../../src/platform/browser/rendering/battle-engine.ts)은 캔버스와 생명주기를 다루고, [렌더러 선택](../../src/platform/browser/rendering/battle-renderer.ts)은 모드별 지원 여부와 기본 엔진을 결정한다. 실제 SDK와 씬 코드는 해당 모드에 들어갈 때 로드한다. Unity Web의 해머·슬라임과 빌드 확인은 Unity 등록 모듈에 둔다.

[ProjectedViewport](../../src/engine-interface/viewport.ts)는 게임 좌표를 왼쪽 위 원점의 정규화된 화면 좌표와 깊이로 투영한다. Babylon과 Three는 SDK 좌표를 이 계약으로 변환하고, Unity Web은 페이지의 공용 카메라로 같은 계약을 구현한다. 생존전의 피해 숫자 표시는 세 경로에서 같은 클리핑 규칙을 쓴다.

남은 중복과 이유는 아래와 같다.

- Babylon `ModelMotion`은 트랙 값을 직접 평가하며 전환 직전 자세를 고정해 섞는다. 레이드 모션 검사와 리플레이 비교가 이 구현에 맞춰져 있어 이번에는 교체하지 않았다. `LayeredPoseResolver`의 전환 규칙을 같은 0.1초로 맞췄으므로, 다음 단계에서 Babylon이 같은 결과를 소비하도록 옮길 수 있다.
- Babylon 생존전도 [공용 장면 프레임](../../src/presentation/survivors/survival-scene-frame.ts)에서 플레이어 자세, 체력, 슬라임 공격 예고, 타깃 피격과 카메라를 받는다. 장비·잔상·보호막·분신과 메시 기반 조준은 Babylon 어댑터에서 그린다.
- 체력 막대 구간선은 `healthMeterPainter`가 캔버스로 그린다. Unity는 체력·보호막 비율만 그리며 구간선은 아직 없다.

## 웹 렌더러 교체 경로

설정 → 그래픽의 렌더러 선택은 생존전 세션이 제공하는 목록을 따른다. 해머·슬라임 생존전이고 `./unity/survival/Build/Web.loader.js`가 응답하면 Unity가 활성화된다. 선택하면 [Unity 어댑터](../../src/platform/browser/unity/survival-view.ts)가 Unity 인스턴스를 같은 화면의 캔버스에 만들고, 무대 설정을 보낸 뒤 모델의 클립·크기 보고를 받아 엔진 프레임을 보낸다. 로드에 실패하면 이전 렌더러를 유지한다. 저장된 렌더러가 Unity인데 빌드가 없거나 다른 영웅이면 Babylon으로 시작한다.

로컬에서는 `engines/unity/setup.ps1 -BuildWeb` 뒤 `npm run dev`가 `engines/unity/Builds/Web`을 `/unity/survival/`로 제공한다. `npm run build`는 Unity 산출물이 있을 때 `dist/unity/survival/Build`에 복사한다. 산출물은 Git에 넣지 않는다.

Unity 인스턴스와 페이지의 연결은 [`RaidHost.jslib`](../../engines/unity/Assets/Plugins/WebGL/RaidHost.jslib)다. `createUnityInstance` 설정의 `raidHost` 콜백으로 시작·모델 보고·실패를 알리고, 페이지는 `SendMessage('Practice host', 'Configure' | 'ApplyFrame', json)`로 무대와 프레임을 보낸다. Unity의 `SendMessage`는 같은 게임 오브젝트의 모든 컴포넌트를 호출하므로 다른 컴포넌트에 같은 이름의 메서드를 두지 않는다.

### Unity Windows의 공용 UI

`npm run build:unity-ui`는 기존 Vite 입력에서 데스크톱용 UI 번들을 만들어 `StreamingAssets/Ui`에 넣는다. [WebView2 호스트](../../engines/unity/windows-ui/WebViewHost.cpp)는 이 폴더를 로컬 HTTPS 가상 호스트로 열고, 앱 위에 투명하게 합성한다. 페이지는 기존 [Unity 생존전 뷰](../../src/platform/browser/unity/survival-view.ts)를 사용하며, [데스크톱 메시지 연결](../../src/platform/browser/unity/unity-desktop.ts)만 교체한다. Unity는 활성 무대의 설정과 가장 최근 프레임을 메인 스레드에서 적용한다. 로비로 돌아가면 해당 무대를 정리한다.

## 검증 결과

Unity Windows 실행 파일의 WebView2에서 로비 → 해머 생존전 → 그래픽 설정으로 들어가 Unity → Three → Babylon → Unity 전환과 Q 시전 후 쿨타임을 확인했다. 롱샷으로 교체하면 Babylon으로 시작하고 저장된 Unity 선호값은 유지됐다. 로비에서 훈련장에 들어간 뒤 Babylon 전투 화면과 피해 HUD도 확인했다. 이 검증은 데스크톱 키보드·브라우저 자동화로 수행했다.

| 항목                                           | 결과                                                                                                                                                                                                                                                                                |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run check`, `npm test`                    | 통과. 테스트 619개, 이 중 4개가 새 [엔진 공용 표현 검사](../../tests/unit/engine-shared-presentation.test.mjs). 작업 중 다른 변경이 만든 `.wrangler/tmp`는 lint·format 대상에서 제외하고 확인했다. 공용 투영은 Three `PerspectiveCamera`와 1e-9 이내로 일치한다.                    |
| Unity 에디터 검사(`setup.ps1`)                 | 150틱 이동·점프·양방향 피격, 프레임마다 영웅 클립 존재, 하체 레이어 사용, Linear 색 공간 확인                                                                                                                                                                                       |
| Unity Windows·Web 빌드                         | Unity 6000.6.0f1, 둘 다 성공                                                                                                                                                                                                                                                        |
| 같은 세션에서 Babylon → Three → Unity Web 전환 | 설정을 연 일시정지 상태에서 전환. 체력·처치 수·위치가 유지되고 HUD·조작 버튼·피해 숫자가 같은 DOM으로 남는다. Unity 피해 숫자 위치는 공용 투영으로 Three와 같은 화면 좌표에 표시된다. 이어서 Unity 화면에서 W 이동과 Q 시전이 페이지 입력으로 처리되고 쿨타임·피해 숫자가 표시된다. |
| Unity Windows와 Unity Web의 같은 프레임        | 같은 엔진 프레임에서 지면 표본 평균 RGB가 세 영역 모두 같다(예: 128, 113, 48). [Unity 비주얼 분석](UNITY-VISUALS.md)                                                                                                                                                                |

실기 확인이 남은 항목은 Unity Web의 양손 터치, Windows의 포인터 입력과 창 크기·배율 변경, 장시간 메모리다. Unity Web 전환은 가짜 시계와 별도 실제 브라우저 검증을 거쳤고, 렌더 지연은 측정하지 않았다.

## Unreal

로컬에 Unreal Engine 5.9.0(CL 60738873, 런처 설치)이 있다. 확인한 사실은 다음과 같다.

- Windows: `Engine/Plugins/Runtime/WebBrowserWidget`과 CEF3 Win64 바이너리가 있어 공용 UI 번들을 Web Browser 위젯에서 로드하는 경로를 쓸 수 있다.
- Web: `Engine/Platforms/Wasm`이 Preview 1로 포함되어 있다. 문서 기준 요구 사항은 emscripten 6.0.10, WebGPU, 교차 출처 격리(COOP/COEP, `SharedArrayBuffer`), 64비트 WebAssembly 메모리다. 이 PC에는 emsdk가 없어(`EMSDK`, `WASM_EMSDK_ROOT` 미설정) Wasm 빌드를 검증하지 못했다.
- Unreal Web을 같은 Svelte 페이지에 넣으려면 앱 전체를 교차 출처 격리로 제공해야 한다. Photon·외부 리소스가 COEP 아래에서 로드되는지 먼저 확인해야 한다. 별도 iframe으로 격리하면 입력·포커스·투영 연결이 달라진다.
- Unreal 프로젝트는 아직 저장소에 없다. 프레임 계약은 Unity와 같은 [엔진 프레임](../../src/presentation/survivors/survival-engine-frame.ts)을 쓰고, 좌표는 Unreal의 cm·Z-up·왼손 좌표로 어댑터에서 바꾼다(게임 +Z 전방 → Unreal +X, +X 오른쪽 → +Y, +Y 위 → +Z, ×100).
