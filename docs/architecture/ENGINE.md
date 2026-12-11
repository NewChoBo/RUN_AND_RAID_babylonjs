# 엔진 구조

Babylon과 Babylon Lite는 생존전, 레이드, TPS 경기와 맵 에디터의 테스트 플레이를 엔진 계약 `1.0`으로 그린다. Three.js 드라이버는 2026-12-11에 지웠고, 지우기 직전 코드는 git 태그 `three-driver-final`에 있다. 맵 에디터의 편집 화면은 [Babylon 전용 뷰](../../src/platform/browser/rendering/map-editor-view.ts)다. Unity는 해머·슬라임 생존전을 이전 계약으로 그린다. 끝난 단계와 남은 일은 [엔진 로드맵](ENGINE-ROADMAP.md)에, 엔진 작업의 우선순위는 [제작 프레임워크](FRAMEWORK.md#계획)에 있다.

## 원칙

1. **장면은 데이터다.** 게임은 엔진 객체를 호출하지 않고 직렬화 가능한 `StageSpec`과 `Frame`을 만든다. Unity·Unreal은 다른 프로세스나 다른 언어에서 돌기 때문에 객체 단위 호출을 감싼 API는 브리지를 건널 수 없다.
2. **드라이버에는 게임 지식과 시계가 없다.** 보간, 모션 레이어 합성, FX 시점 계산은 공용 코드가 끝낸다. 드라이버는 받은 값을 SDK 객체에 적용한다. 일시정지, 따라잡기, 리플레이 탐색이 모든 엔진에서 같은 화면을 낸다.
3. **질의는 공용 수학으로 답한다.** 조준 광선, 화면 투영, 대상 선택은 공용 카메라 자세·렌즈·화면 사각형으로 계산한다. 엔진을 바꿔도 조준 판정이 같다.
4. **프레임은 매번 전체 스냅샷이다.** 드라이버가 이전 프레임에 의존하지 않으므로 경기 중 렌더러 전환과 기준 프레임 비교가 단순하다. 전송 비용은 코덱에서 줄인다.
5. **엔진마다 다른 표현은 코드가 아니라 데이터로 고른다.** 공용 어휘는 모든 대상 엔진이 구현할 수 있게 작게 두고, 한 엔진만 가능한 표현은 능력 선언으로 켜는 선택 어휘, 에셋의 엔진별 매핑, 엔진별 룩 프로필로 연다. 게임을 아는 엔진 코드(`custom`)는 새로 만들지 않고 걷어낸다([엔진 전용 기능](#엔진-전용-기능)).
6. **라이브러리는 게임을 모른다.** 영웅, 레이드, 전투 타입을 import하지 않는다. 게임 → 장면 변환은 `src/presentation/`에 남는다.

범위는 3D 표현이다. 시뮬레이션, 입력, 오디오, HUD는 공용 TypeScript와 페이지가 맡는다. 엔진별 룩(머티리얼·셰이더·후처리)과 에셋 임포트 설정은 드라이버에 남는다. 목표는 같은 장면 구성과 같은 조작 판정이며 픽셀 일치가 아니다.

## 계층

```text
src/game, src/content        시뮬레이션과 데이터
src/presentation             게임 상태 → Frame. 모드별 장면 빌더와 조준 도우미
packages/engine-core         게임을 모르는 라이브러리
  src/contract/              StageSpec, Frame, Draw, AssetReport, Capabilities, EngineDriver
  src/runtime/               StageSession, 투영·피킹, 코덱, 체력바 그림, 광원 마스크
  src/testing/               드라이버 적합성 장면, 기록용 드라이버
packages/engine-driver-babylon   core + @babylonjs
packages/engine-driver-babylon-lite  core + @babylonjs/lite (WebGPU 실험)
engine-driver-unity (계획)   core. 전송 3종(Web SendMessage, WebView2, PuerTS)
engines/unity                C# 드라이버. 계약 타입은 TS에서 생성
src/platform/browser/
  rendering/                 렌더러 선택, 모드별 호스트, 기기 설정 → RenderOptions
  babylon/                   게임 전용 엔진 코드(custom 구현, 영웅 FX, FX 실험실)
  babylon-lite/              드라이버 등록과 WebGPU 확인
  unity/                     패키지로 옮기기 전의 Unity 연결
src/features                 모드 화면: 입력, HUD, 세션 루프
```

`packages/`의 세 폴더는 npm 워크스페이스 패키지다. 이름은 `@run-and-raid/engine-core`, `@run-and-raid/engine-driver-babylon`, `@run-and-raid/engine-driver-babylon-lite`이고, 빌드 없이 TypeScript 원본을 `@run-and-raid/engine-core/contract/frame.ts`처럼 파일 단위로 내보낸다. 드라이버 패키지는 SDK를 `peerDependencies`로 받으므로 앱과 드라이버가 SDK 사본 하나를 쓴다. 패키지 안에서는 앱의 `#game`·`#content`·`#presentation` 별칭이 풀리지 않는다.

| 계층                                          | import할 수 있는 것                         | 현재 검사                                                                                                                                   |
| --------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `engine-core`                                 | 자기 자신                                   | [경계 테스트](../../tests/unit/architecture/engine-boundary.test.mjs)가 패키지 밖 import를 막는다                                           |
| 드라이버 패키지                               | 자기 파일, core, 자기 SDK                   | [패키지 검사](../../tests/unit/engine/engine-adapter-budget.test.mjs)가 그 밖의 import를 막고, lint가 SDK와 드라이버의 교차 import를 막는다 |
| `src/presentation`                            | `#game`, `#content`, core                   | lint와 `tsconfig.game.json`이 DOM·SDK·플랫폼 import를 막는다                                                                                |
| `src/features`                                | 표현 계층, core의 `StageSession`, 공용 UI   | lint가 어댑터와 드라이버 패키지의 직접 import를 막는다                                                                                      |
| `src/platform/browser/{babylon,babylon-lite}` | 자기 드라이버 패키지와 SDK, core, 게임 계층 | [상한 검사](../../tests/unit/engine/engine-adapter-budget.test.mjs)가 게임 계층 import 수를 묶는다. Babylon Lite의 상한은 0이다             |

Unity 연결은 아직 패키지가 아니고 `src/platform/browser/unity/`에 있다.

## 호스트와 배포

로비, 상점, 설정, HUD, 결과 화면은 하나의 TypeScript/Svelte UI다. 엔진마다 복제하지 않는다.

| 배포 대상              | 기본 렌더러 | 함께 제공               | UI와 세션이 도는 곳                 |
| ---------------------- | ----------- | ----------------------- | ----------------------------------- |
| 웹                     | Babylon     | Babylon Lite, Unity Web | 브라우저 페이지                     |
| Unity Windows          | Unity       | Babylon, Babylon Lite   | 앱에 포함한 UI 번들을 여는 WebView2 |
| Unreal 네이티브 (계획) | Unreal      | 호스트 검증 후 결정     | Web Browser 위젯                    |

- 세션은 한 곳에서만 진행한다. 페이지가 30Hz 세션을 돌리고 프레임을 만들어 엔진에 보낸다. Unity 에디터 연습장과 캡처 모드는 같은 TypeScript를 PuerTS에서 실행한다.
- 렌더러 선택은 설정 → 그래픽에 있다. 저장한 선택을 우선하고, 현재 모드나 기기가 지원하지 않으면 Babylon으로 실행한다. 로드에 실패하면 이전 렌더러를 유지한다.
- 생존전은 경기 중 렌더러를 바꿔도 위치·체력·쿨타임이 이어진다. 레이드는 다음 입장부터 적용한다.
- 입력은 페이지가 받아 의미가 정해진 명령으로 바꾼다. Unity Web은 키보드 캡처를 끈다. 버튼을 누른 입력이 같은 프레임에 월드 공격으로 전달되지 않게 호스트가 포커스와 포인터 캡처를 연결한다.
- 엔진을 바꿔도 화면 순서, 문구, HUD 배치, 키보드·터치 조작, 노치 여백은 같다. 화면 배치가 같은 것과 조작감이 같은 것은 따로 검증한다. [UI 기준](UI-AUDIT.md)

빌드와 실행 명령은 [Unity 프로젝트 안내](../../engines/unity/README.md)에 있다. Unity·Unreal 산출물은 Git에 넣지 않는다.

## 계약

### 드라이버

```ts
interface EngineDriver<Surface> {
  readonly id: string;
  readonly capabilities: Capabilities;
  available?(requirements: StageRequirements): Promise<boolean>;
  open(surface: Surface, options: RenderOptions, signal: StageSignal): Promise<EngineStage>;
}

interface EngineStage extends RenderRuntime {
  /** 모델·지형·조명을 준비하고 클립 길이와 경계 상자를 보고한다. */
  load(spec: StageSpec): Promise<AssetReport>;
  /** 로드한 무대에 모델을 더 올린다. 같은 id는 교체하고, 실패한 모델은 보고에서 빠진다. */
  prepare(models: readonly ModelSpec[]): Promise<AssetReport>;
  /** 경기가 그릴 것을 시작 전에 준비한다. 없는 드라이버는 프레임이 요청할 때 만든다. */
  warm?(spec: WarmSpec): Promise<void>;
  present(frame: Frame): void;
  setOptions(options: Partial<RenderOptions>): void;
  extension<K extends keyof EngineExtensions>(key: K): EngineExtensions[K] | undefined;
}
```

### 경기 에셋은 로딩 중에 모두 준비한다

로딩 화면이 있는 이유는 경기 중에 아무것도 불러오거나 컴파일하지 않기 위해서다. 첫 시전에서 모델을 내려받거나 텍스처를 굽거나 셰이더를 컴파일하면 그 프레임이 끊긴다. 그래서 무대는 로딩이 끝났다고 알리기 전에 그 경기에 나오는 것을 모두 준비한다.

- `load`는 무대와 `custom` 드로가 만든 재질을 모두 컴파일하고 텍스처를 기다린 뒤 끝난다(Babylon: [`warmScene`](../../packages/engine-driver-babylon/src/warm-scene.ts)).
- 편성이 정해지면 호스트가 모델을 `prepare`한 뒤 `warm(WarmSpec)`을 부른다. `WarmSpec.customs`는 `custom` 드로마다 넘길 값이고, `lights`는 프레임의 잉크가 쓸 빛 무늬다. 드라이버는 무늬를 굽고, 처음 쓸 때 만드는 프리미티브를 하나씩 만들고, `custom` 드로의 `warm`을 부른 뒤 다시 전부 컴파일한다.
- 무엇을 준비할지는 [`combatFxPreload`](../../src/presentation/combat/effects/fx-preload.ts)가 편성(영웅·의상)에서 만든다. 영웅 FX 설정에 선언된 빛 스타일(`color`+`pattern`)과 빛 그림(`texture`), `effectModels`(의상별 효과 모델, 예: 호프 포탑), 공격 모습(입자 시트를 쓰는 재질)을 읽는다. 공용 코드는 영웅 이름으로 분기하지 않는다. 영웅이 경기 중에 새로 불러오는 파일이 생기면 그 영웅의 FX 설정에 선언한다.
- 레이드는 [코스 로더](../../src/features/raid/loading/raid-course-loader.ts)가 모델 준비 뒤 `warmMatch`와 효과음 준비를 기다린 뒤 로딩을 끝낸다. 온라인 시작 시각이 가까우면 기존처럼 1초 전에 끊는다. 연습 필드는 [`openPracticeStage`](../../src/platform/browser/rendering/practice-renderer.ts), TPS 아레나는 [`arenaRenderHost`](../../src/platform/browser/rendering/arena-renderer.ts)가 무대를 연 직후 준비한다.
- 준비는 최대 10초를 기다린다. 받지 못한 텍스처는 영영 준비되지 않으므로, 그때까지 안 된 것은 처음 그릴 때 컴파일한다.
- 아직 처음 쓸 때 만드는 것: 동시에 도는 효과가 늘 때 새로 만드는 풀 메시, 선 메시(제이드 번개, 부채꼴 테두리), 상태 이름표의 글자 텍스처, 레이드 훈련장의 전시물. 재질 설정이 이미 컴파일된 것과 같아 셰이더는 다시 컴파일하지 않는다. Three 드라이버에는 아직 `warm`이 없다.

`RenderOptions`는 품질, 조명 강도, 픽셀 비율, FPS 제한, 모션 줄이기, 캡처용 버퍼 보존, 디버그 스위치다. 호스트가 기기 설정을 읽어 넘기고 바뀌면 `setOptions`를 호출한다. 드라이버는 `device/`, `matchMedia`, `location`을 읽지 않는다. 조명·노출·대비 값은 [`battleLightingLevels`](../../src/presentation/rendering/battle-lighting-levels.ts)가 강도별로 계산해 `StageSpec`에 담는다.

### 무대와 프레임

```ts
interface StageSpec {
  readonly lens: PerspectiveLens;
  readonly environment: EnvironmentSpec; // 배경색, 안개, 조명 프로필, 그림자, 색 보정
  readonly models: readonly ModelSpec[]; // id, url, scale, 뼈 마스크, 마감 프로필, 인스턴스 수, 원점·그림자·안개
  readonly statics: readonly StaticSpec[]; // 정점색 지면 격자, 인스턴스 소품
}

interface Frame {
  readonly camera: CameraPose;
  readonly nodes: readonly NodeFrame[];
  readonly draws: readonly Draw[];
  readonly statics?: readonly StaticFrame[]; // 이 프레임에 옮길 정적 요소의 id와 위치
  readonly fog?: { readonly start: number; readonly end: number }; // 이 프레임의 안개 거리
}

interface NodeFrame {
  readonly id: number;
  readonly model: string;
  readonly visible: boolean;
  readonly position: Vec3;
  readonly yaw: number;
  readonly pitch?: number;
  readonly roll?: number;
  readonly pose?: readonly PoseLayer[];
  readonly tint?: string;
  readonly opacity?: number;
  readonly textureOffset?: { readonly u: number; readonly v: number }; // 흐르는 물처럼 텍스처를 민다
}

interface PoseLayer {
  readonly clip: string;
  readonly seconds: number;
  readonly loop: boolean;
  readonly weight: number;
  /** ModelSpec에 선언한 뼈 마스크 이름. 없으면 전신. */
  readonly mask?: string;
}

type Draw =
  | { kind: 'ring' | 'disc'; center: Vec3; radius: number; thickness?: number; ink: Ink }
  | { kind: 'sector'; center: Vec3; yaw: number; halfAngle: number; radius: number; ink: Ink }
  | { kind: 'polyline'; points: readonly Vec3[]; closed: boolean; width: number; ink: Ink }
  | { kind: 'sprite'; center: Vec3; width: number; height: number; rotation: number; ink: Ink }
  | { kind: 'beam'; from: Vec3; to: Vec3; width: number; ink: Ink }
  | {
      kind: 'shape';
      shape: Shape;
      center: Vec3;
      size: Vec3;
      yaw: number;
      pitch?: number;
      roll?: number;
      surface?: 'lit' | 'flat' | 'shell';
      ink: Ink;
    }
  | {
      kind: 'bar';
      anchor: Vec3;
      width: number;
      thickness: number;
      hp: number;
      barrier: number;
      max: number;
      ally: boolean;
    }
  | { kind: 'blob'; center: Vec3; radius: number; ink: Ink }
  | { kind: 'custom'; key: string; params: JsonValue; fallback: readonly Draw[]; local?: unknown };

type Shape = 'box' | 'sphere' | 'cylinder' | 'cone' | 'dome' | 'octahedron';

interface Ink {
  readonly color: string; // sRGB 16진수. 선형 변환은 드라이버가 한다
  readonly opacity: number;
  readonly pattern?: LightPattern;
  readonly roughness?: number;
  readonly blend?: 'normal' | 'add';
}
```

좌표는 +X 오른쪽, +Y 위, +Z 전방, 미터, 라디안, 초다. 화면 좌표는 왼쪽 위 원점의 정규화 값이다. SDK 좌표로의 변환은 드라이버가 한다(Unreal은 cm·Z 위).

### 공용 런타임

모드 화면은 드라이버를 직접 다루지 않고 `StageSession`을 쓴다.

```ts
const session = await openStage(driver, surface, spec, options, signal, rect);
const scene = createPracticeScene(practice, session.report, session.capabilities); // src/presentation
session.startRendering(() => session.present(scene(input)));
session.viewport; // 마지막 Frame의 카메라 + 렌즈 + 화면 사각형
session.pick(cursor, radius, candidates); // AssetReport 경계 상자 × NodeFrame 변환
```

조준 지점, 대상 선택, 피해 숫자 위치, 카메라 위치, 화면 비율은 세션과 `src/presentation/`의 모드별 조준 도우미가 계산한다. 엔진 계약에는 질의 메서드가 없다. `testing/`의 기록용 드라이버는 `Frame`을 저장만 하므로 장면 빌더의 출력을 브라우저 없이 기준 프레임과 비교할 수 있다.

### 전송

같은 프로세스의 드라이버(Babylon, Babylon Lite)는 `Frame` 객체를 그대로 받는다. 브리지를 건너는 드라이버는 코덱을 거친다.

- Unity `JsonUtility`는 유니온, 선택 필드, 사전을 읽지 못한다. 전송 형식은 종류별 배열(`rings[]`, `sprites[]`, …)에 모든 필드를 채운 평면 JSON이다. 작성 형식과 전송 형식의 변환은 코덱이 맡는다.
- C# 계약 클래스는 TS 전송 타입에서 생성한다. Unreal 구조체도 같은 생성기로 만든다. 시작 이벤트에 프로토콜 버전을 담고 다르면 실패로 보고한다.
- 프레임을 만드는 위치가 페이지든 엔진 안의 PuerTS든 같은 전송 형식을 쓴다.
- 프레임 비용이 예산을 넘으면 실수 자릿수 제한을 먼저 시도하고, 그래도 넘으면 `Float32Array` 기반 이진 코덱을 추가한다.

### 엔진 전용 기능

2026-12-11에 정했다. 드라이버는 엔진의 어휘(도형, 모델, 표면, 빛, 에셋 재생)만 알고, 게임의 뜻은 `src/presentation/`이 그 어휘로 풀어 넘긴다. 엔진마다 다른 표현은 아래 세 가지 데이터로 고른다.

| 방법            | 내용                                                                                                                                       | 예                                                   |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------- |
| 선택 어휘       | 계약에 엔진 용어로 정의하고 드라이버가 `capabilities`에 지원을 적는다. 장면 빌더는 지원하지 않는 드라이버에 공용 어휘의 대체 표현을 넘긴다 | 체적 안개, 실시간 GI. 처음엔 한 엔진만 지원해도 된다 |
| 에셋 매핑       | 프레임은 에셋 ID와 직렬화되는 인자만 넘긴다. 엔진마다 매핑이 그 ID를 자기 자원에 잇고, 매핑이 없으면 기본 자원(GLB, Effekseer)을 쓴다      | `fx/wagon-lightning` → Niagara, VFX Graph, Effekseer |
| 룩 프로필       | 조명·후처리·그림자 방식을 엔진별 데이터로 두고, 프레임의 환경 값(태양, 안개, 강도 단계)을 각 엔진이 자기 방식으로 해석한다                 | Lumen, HDRP 체적 조명, Babylon 블룸                  |
| 확장 핸들(도구) | `stage.extension('babylon')`이 `scene`, `camera`를 준다. 타입은 모듈 보강으로 선언한다                                                     | FX 실험실, 모델 미리보기. 경기 화면에는 쓰지 않는다  |

지키는 경계는 다음과 같다.

- **결과는 엔진과 무관하다.** 판정, 이동, 물리는 TS 게임 코어에 남는다. 엔진 전용 표현은 화면에만 영향을 준다. 리플레이, 봇, 다른 렌더러를 쓰는 플레이어가 같은 경기를 본다.
- **정보는 공용, 장식만 엔진별.** 위험 범위, 사거리, 공격 예고처럼 플레이에 필요한 것은 항상 공용 어휘로 그린다. 엔진 전용 표현은 그 위의 장식만 맡는다.
- **대체 표현이 필수다.** 선택 어휘와 에셋 ID에는 공용 대체 표현이나 기본 자원이 있어야 한다.
- **어휘는 모든 대상 엔진에서 구현할 수 있어야 한다.** 셰이더 코드가 필요한 표현은 어휘로 넣지 않고 에셋으로 넘긴다.
- **분기는 능력으로만 한다.** 표현 계층은 엔진 이름으로 분기하지 않는다. 매핑과 프로필은 `src/content/`의 데이터다.
- **프레임은 직렬화를 왕복한다.** 같은 프로세스 전용 인자(`local`)는 새로 쓰지 않는다.

Babylon Lite는 계약만으로 그리고 게임 import가 0이므로, Lite가 Babylon과 같은 화면을 내는 부분은 Unity·Unreal도 코덱만으로 그릴 수 있다. 이관의 검증은 Babylon 전후와 Lite를 함께 비교한다.

**남은 `custom`.** 이관이 끝날 때까지 `custom` 드로는 드라이버에 키별 구현을 등록하고, 없는 드라이버는 `fallback`을 그린다. 직렬화할 수 없는 인자는 `local`로 넘기고 `sameProcess`를 선언한 드라이버만 받는다. `raid.arena`는 [구운 모델](#구운-배경)로 옮겼다. 남은 순서는 `raid.wagon` → `raid.hazard` → `raid.marks`·`raid.training`·조준 키(`aim.lane`·`aim.summon`)·`veil` → `raid.combat`·`survival.combat`이다. 키가 남지 않으면 계약에서 `custom`을 지우고 [어댑터 import 상한](../../tests/unit/engine/engine-adapter-budget.test.mjs)의 Babylon 값을 0으로 내린다.

### 구운 배경

레이드 협곡은 [굽기 도구](../../tools/assets/bake-raid-arena.mjs)가 절차적으로 만든 Babylon 메시를 GLB로 내보낸 모델이다. 장면 빌더가 [배치 규칙](../../src/presentation/raid/raid-arena-scenery.ts)대로 노드를 내므로 모든 드라이버가 같은 협곡을 그린다. 모델은 `public/assets/raid/arena/`에 있고, 텍스처는 `EXT_texture_webp`로 옆의 `textures/`와 `environment/`를 가리켜 여러 모델이 한 번만 받는다. Babylon 로더가 `..`이 든 주소를 거부하므로 모델은 텍스처 폴더 위에 둔다.

- `ModelSpec.keepOrigin`은 세계 좌표로 만든 배경을 파일 원점에 세운다. 없으면 배우처럼 가장 낮은 점을 노드에 맞춘다.
- `ModelSpec.shadows`는 태양 그림자를 드리우는지, 받는지 고른다. Lite는 그림자 패스가 없어 무시한다.
- `ModelSpec.fog: false`는 안개 끝 너머의 그린 산맥을 안개에서 뺀다. Lite는 안개가 장면 전체 값이라 무시한다.
- `NodeFrame.textureOffset`은 모델의 모든 텍스처를 민다. V는 glTF처럼 그림 아래쪽으로 커진다.
- 돌 재질은 [룩 프로필](../../packages/engine-core/src/contract/look.ts) `surfaces.classic` 마감을 단다. Babylon 드라이버가 [기본으로 등록한다](../../packages/engine-driver-babylon/src/classic-surfaces.ts). 장면의 빛은 Babylon Standard 재질에 맞춰 조정됐으므로 Babylon은 이 마감으로 금속-거칠기 재질을 같은 텍스처의 Standard 재질로 바꾼다. glTF 색 텍스처와 정점색은 선형으로 읽히므로 Standard가 쓰는 표시 색으로 되돌린다. 마감이 없는 드라이버는 GLB 재질을 그대로 그린다.
- Lite는 모델이 든 채 등록한 장면에서 뒤에 넣은 스킨 모델을 바인드 포즈로 둔다. 그래서 무대 모델도 영웅처럼 장면 등록 뒤에 넣는다.

## 화면 요소와 계약의 대응

| 화면 요소                                        | 계약 표현                                                                                            |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| 영웅·슬라임 모델, 상체·하체 레이어, 0.1초 전환   | `NodeFrame` + `PoseLayer` 목록(전환 전 화면의 레이어, 새 전신 클립, `legs` 마스크)                   |
| 분신                                             | 같은 `model`의 두 번째 `NodeFrame`과 `opacity`                                                       |
| 체력바                                           | `bar`                                                                                                |
| 제트 연료 게이지                                 | 카메라를 보는 `sprite` 두 장                                                                         |
| 조준 가이드(사거리, 착탄, 장판, 부채꼴, 도약 호) | `ring`, `disc`, `sector`, `polyline`                                                                 |
| 공격 예고, 팀 고리, 기본 공격 범위               | `ring`, `sector`                                                                                     |
| 발밑 그림자                                      | `blob` 지면 표시. Babylon은 그림자 맵 사용 중 접촉 실험을 켜면 `contact`(0~1)로 발밑 농도를 조절한다 |
| 연습 표적, 로딩 중 캡슐                          | `shape`                                                                                              |
| 지면 펄스, 균열, 돔, 섬광, 궤적, 화살            | 패턴이 있는 `disc`, `ring`, `polyline`, `shape`, `sprite`, `beam`                                    |
| 생존전 지형과 소품                               | `StageSpec.statics`                                                                                  |
| 레이드 둑길, 난간, 협곡, 폭포, 성문, 지평선      | [구운 모델](#구운-배경)의 `NodeFrame`. 폭포는 `textureOffset`으로 흐른다                             |
| 마차, 훈련장                                     | `custom`. 대체 표현은 [공용 레이드 전장](../../src/presentation/raid/raid-arena-draws.ts)의 `shape`  |
| 검 잔상, 호프 포탑, 드리즈 손 등 영웅 전용 FX    | `custom`. 대체 표현은 공용 프리미티브                                                                |

## 애니메이션

- 클립 선택은 공용이다. [`combat-motion`](../../src/presentation/actors/combat-motion.ts)이 전투 상태에서 클립을 고르고 [캐릭터별 모션 설정](../../src/content/combat/hero-motion.ts)이 연계기·자세 전환·스킬 상태의 클립을 정한다.
- 레이어 합성도 공용이다. [`LayeredPoseResolver`](../../src/presentation/actors/layered-pose.ts)가 상체·하체 레이어, 보폭 위상, 발 고정, 0.1초 전환을 정해 `PoseLayer` 목록으로 낸다. 전환은 그때 화면에 나가던 레이어를 멈춰 아래에 두고 새 클립을 위에 섞는다. [`createActorPoses`](../../src/presentation/actors/actor-poses.ts)가 대기·사망·전투 재생을 같은 목록으로 바꿔 모든 렌더러에 준다. 생존전은 합성 가능한 지상 공격에서 `Bip001` 하체 트랙으로 이동 중 보행을 유지한다. 도약·돌진·회전기와 레이드의 평타·스킬은 전신 클립을 쓴다.
- 드라이버는 `PoseLayer`를 뼈에 적용한다. Babylon은 테이크의 키를 직접 읽는 [샘플러](../../packages/engine-driver-babylon/src/pose.ts)를 쓴다. Unity는 아직 `PoseLayer` 목록 대신 같은 합성 결과의 `body`·`legs`·`fade`를 받아 Legacy Animation 레이어와 Mixing Transform으로 적용한다. Unreal은 Slot과 Layered Blend per Bone을 쓸 계획이다.
- 점프와 도약의 지속시간은 [공용 전투](../../src/game/combat/movement/air-timing.ts)가 정하고 높이 계산과 모션 재생이 같은 값을 쓴다.

## 전투 FX

- 색·크기·패턴과 효과 선택은 [`src/content/combat/hero-fx/`](../../src/content/combat/hero-fx/types.ts), 시점과 모양 계산은 `src/presentation/combat/`에 둔다. 드라이버는 계산된 프리미티브를 그린다.
- 발동 이벤트에 조준 종류, 발동 영역, 장판 간격, 후속 타격의 접점과 반경을 기록한다. 시전 뒤 상태가 바뀌어도 FX는 판정과 같은 크기와 시점을 쓴다.
- FX는 경기 틱을 표본화한다. 독립 타이머를 두지 않는다.
- 모드는 [FX 좌표 계약](../../src/presentation/combat/effects/effect-space.ts)으로 움직이는 지면, 캐릭터 경로, 목표물의 접점을 제공한다. 레이드는 [도로 좌표와 마차 접점](../../src/presentation/raid/raid-effect-space.ts)을 준다.

## 현재 구현

| 항목             | Babylon                 | Babylon Lite                          | Unity                         |
| ---------------- | ----------------------- | ------------------------------------- | ----------------------------- |
| 모드             | 레이드, 생존전          | 레이드, 생존전                        | 해머·슬라임 생존전            |
| 생존전 계약      | `EngineStage`           | `EngineStage`                         | `PracticeView`와 평면 JSON    |
| 생존전 모션 합성 | 프레임의 포즈 레이어    | 프레임의 포즈 레이어                  | 프레임의 `body`·`legs`·`fade` |
| 생존전 조준·선택 | 세션과 공용 조준 도우미 | 세션과 공용 조준 도우미               | 공용 조준 도우미              |
| 레이드 계약      | `EngineStage`           | `EngineStage`                         | 없음                          |
| 레이드 조준·선택 | 세션과 공용 조준 도우미 | 세션과 공용 조준 도우미               | 없음                          |
| 전투 FX          | 전체(`custom`)          | 공용 드로우 리스트와 레이드 대체 표현 | 공격 예고와 피격 색           |
| 그래픽 API       | WebGPU, 없으면 WebGL 2  | WebGPU만                              | WebGL 2(Web)                  |

Babylon은 [`renderer.ts`](../../packages/engine-driver-babylon/src/renderer.ts)에서 WebGPU를 먼저 연다. 어댑터나 장치를 얻지 못하면 캔버스에 WebGPU 문맥이 생기기 전이므로 같은 캔버스에 WebGL 엔진을 만든다. `?renderer=webgpu`와 `?renderer=webgl`은 한쪽을 고집하고 실패하면 폴백하지 않는다. 게임의 셰이더는 모두 WGSL로 그려 WebGPU에서도 GLSL 번역기(glslang·twgsl, 약 2.6MB)를 받지 않는다. 직접 쓴 셰이더는 [마차 전기](../../src/platform/browser/babylon/raid/arena/raid-counter-visual.ts) 하나이고 GLSL과 WGSL 두 벌을 둔다. 렌더 루프 밖에서 그리는 `present`는 스스로 프레임을 열고 닫아 WebGPU가 명령을 제출한다.

파일·줄·import 수는 [로드맵의 현재 규모](ENGINE-ROADMAP.md#진행-상황)에 있다. Unity 쪽 C#은 1,701줄이고 그중 생성한 `StageContract.cs` 368줄은 Unity 호스트가 아직 쓰지 않는다(2026-12-04).

### Babylon Lite

[Babylon Lite](https://www.npmjs.com/package/@babylonjs/lite) 1.44는 WebGPU 전용의 함수형 Babylon이다. [Lite 드라이버](../../packages/engine-driver-babylon-lite/src/lite-driver.ts)는 `custom`을 등록하지 않고 대체 표현으로 생존전과 레이드를 그린다. 설정 → 그래픽에서 고른다. WebGPU 어댑터가 없는 브라우저에서는 경기 중 설정의 선택지가 꺼지고, 로비에서 고른 선택은 경기를 시작할 때 Babylon으로 실행한다.

- `registerScene`이 그때 장면에 있는 머티리얼의 파이프라인을 만든다. 드로 풀은 종류마다 숨긴 메시 하나를 등록 전에 만든다.
- 조명 없는 Standard 머티리얼의 색은 `emissive × diffuse`다. 드로의 잉크는 emissive에 칠하고 diffuse는 흰색으로 둔다. 실행 중에 바꾼 머티리얼 값은 `markMaterialUboDirty`를 불러야 반영된다.
- 반투명 메시는 중심 거리로 정렬되므로 체력바는 불투명 사각형을 카메라 쪽으로 2cm씩 띄워 쌓는다.
- `setParent`는 월드 변환을 유지한다. 모델은 rig에 붙인 뒤 크기를 정한다.
- 길이가 바뀌는 선은 `updateMeshGeometryCapacity`로 버퍼를 늘린다.
- 한계: 모션 레이어를 섞지 않고 부위마다 가장 많이 보이는 레이어 하나를 쓴다. 외곽선 셰이더가 없어 `shell` 도형은 옅은 면으로 그린다. 영웅 FX와 마차·도로는 `fallback`이다. 실시간 그림자와 효과 강도별 조명 값은 적용하지 않는다.
- 모델 사본은 모델마다 모아 둔다. 프레임에서 빠진 노드의 사본을 다음 노드가 쓰고, 하나를 미리 만들어 둔다. 사본이 모자랄 때만 GLB를 다시 읽는다. 적이 한꺼번에 나올 때의 끊김은 재지 않았다.

2026-12-11 개발 서버에서 잰 프레임당 메인 스레드 시간이다. 게임 시뮬레이션을 포함하고, CPU 6배 감속은 Chrome의 CPU 제한 에뮬레이션이다. 감속하지 않으면 세 렌더러 모두 모니터 주사율(약 130fps)에 걸린다. Lite는 그리는 것이 적으므로 차이의 일부는 드라이버가 아니라 표현의 차이다. GPU 시간은 재지 않았다.

| 장면                         | Babylon        | Lite           | Three          |
| ---------------------------- | -------------- | -------------- | -------------- |
| 연습장, 감속 없음            | 1.22ms         | 0.97ms         | 0.91ms         |
| 레이드 훈련장, 감속 없음     | 2.59ms         | 1.05ms         | 1.03ms         |
| 생존전 2라운드, 감속 없음    | 1.80ms         | 1.42ms         | 1.55ms         |
| 연습장, CPU 6배 감속         | 11.9ms · 83fps | 5.1ms · 130fps | 5.2ms · 131fps |
| 레이드 훈련장, CPU 6배 감속  | 19.7ms · 51fps | 6.1ms · 128fps | 5.5ms · 131fps |
| 생존전 2라운드, CPU 6배 감속 | 11.5ms · 74fps | 5.6ms · 108fps | 11.0ms · 90fps |

JS 힙은 생존전에서 Babylon 143MB, Three 115~135MB, Lite 67~71MB였다. 정적 import 기준 드라이버 번들(gzip)은 Babylon 2,026kB, Three 492kB, Lite 104kB다.

모드별 연결은 다음과 같다.

- **생존전.** [호스트](../../src/platform/browser/rendering/practice-renderer.ts)의 `openPracticeStage`가 `openStage`로 세션을 열고 [`createPracticeScene`](../../src/presentation/field/practice-scene.ts)의 프레임을 넘긴다. 렌더러 목록과 폴백, 전환할 때의 캔버스 교체는 [`practice-render-host.ts`](../../src/platform/browser/rendering/practice-render-host.ts)가 맡는다. Unity는 모드 단위 계약인 [`PracticeView`](../../src/platform/browser/rendering/practice-view.ts)를 쓰므로 같은 호스트에 `createPracticeStage` 경로가 따로 있다.
- **레이드.** [레이드 호스트](../../src/platform/browser/rendering/raid/raid-stage.ts)가 [`createRaidScene`](../../src/presentation/raid/raid-scene.ts)의 프레임을 넘기고 [`createRaidAim`](../../src/presentation/raid/raid-aim.ts)이 질의에 답한다. 모드 화면은 호스트가 돌려주는 `RaidStage`에 경기 상태를 넘기고 조준 답을 받는다.
- **옵션.** 두 호스트가 [`stage-options.ts`](../../src/platform/browser/rendering/stage-options.ts)로 기기 설정을 `RenderOptions`로 바꾸고 달라진 값만 `setOptions`로 넘긴다.

공용인 것은 다음과 같다.

- 카메라 자세와 렌즈, [투영·광선](../../packages/engine-core/src/runtime/viewport.ts), [지면 조준](../../src/presentation/combat/aim/ground-aim.ts), [대상 선택 규칙](../../packages/engine-core/src/runtime/pick.ts)
- [생존전 무대와 장면 빌더](../../src/presentation/field/practice-scene.ts), [조준 도우미](../../src/presentation/field/practice-aim.ts), 지형·소품·배우 치수
- [레이드 무대와 장면 빌더](../../src/presentation/raid/raid-scene.ts), [조준 도우미](../../src/presentation/raid/raid-aim.ts), [협곡 배치](../../src/presentation/raid/raid-arena-scenery.ts), `custom`이 없는 드라이버가 그리는 [마차·번개·핑 대체 표현](../../src/presentation/raid/raid-arena-draws.ts). 주자의 모델·포즈·팀 고리·체력바·분신·제트 연료 게이지가 프레임에 들어 있다.
- [전투 FX 드로우 리스트](../../src/presentation/combat/effects/combat-effect-draws.ts)와 [영웅 FX 설정](../../src/content/combat/hero-fx/types.ts). 공용 코드와 Babylon의 공용 효과 파일은 영웅 id로 분기하지 않고 설정을 읽는다.
- [조준 가이드](../../src/presentation/combat/aim/aim-guide.ts)의 형상과 배치. 도약 조준선은 공용 코드가 선을 정하고 엔진이 받은 선을 그린다.
- 포즈 레이어 합성, 그래픽 강도별 조명 값, 체력·보호막 표시 값, [광원 마스크](../../packages/engine-core/src/runtime/light-mask.ts)
- [브리지용 평탄 스키마](../../packages/engine-core/src/contract/wire.ts)와 [코덱](../../packages/engine-core/src/runtime/wire-codec.ts), 스키마에서 C# 계약을 만드는 [생성기](../../tools/engine/unity-contract.mjs). 코덱은 `Hello`와 `Stage`를 읽을 때 계약 버전을 대조한다.

## 목표 구조와의 차이

| 목표                                     | 현재                                                                                                                                                                                                                                                                             | 처리                                                                                          |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| 모든 엔진이 `EngineStage` 하나로 돈다    | Unity 생존전은 `PracticeView`로 돈다. C# 호스트는 손으로 옮긴 `Practice*` 계약을 읽고 지형과 모델 상자를 따로 만든다. 이 때문에 [이전 프레임](../../src/presentation/field/practice-frame.ts)과 [JSON 전송 형식](../../src/presentation/field/practice-transport.ts)이 남아 있다 | [호스트 실험](FRAMEWORK.md#계획) 뒤 전환 범위를 정한다. 전환하면 이전 경로를 지운다           |
| 드라이버에 게임 지식이 없다              | 드라이버 패키지의 게임 계층 import는 0이고 검사가 강제한다                                                                                                                                                                                                                       | 달성                                                                                          |
| 엔진 전용 표현을 데이터로 고른다         | Babylon의 `custom` 아홉 개(`survival.combat`, `aim.lane`, `aim.summon`, `veil`, `raid.*` 다섯 개)가 등록돼 있다. `survival.combat`과 `raid.*` 여섯 개는 같은 프로세스 전용 인자로 경기 상태를 직접 읽는다. 협곡은 구운 모델로 옮겼다                                             | `raid.wagon`부터 공용 어휘로 옮긴다. 키가 남지 않으면 계약에서 `custom`을 지운다              |
| 게임 전용 엔진 코드가 게임을 덜 읽는다   | `src/platform/browser/babylon/`이 게임 계층을 import하는 수는 [상한 검사](../../tests/unit/engine/engine-adapter-budget.test.mjs)에 있다(0단계 238회). 영웅 폴더의 모듈은 자기 영웅의 주자와 투사체를 키트로 고른다                                                              | 상한 검사가 늘어나는 것을 막는다. 줄이는 작업은 따로 잡지 않았다                              |
| 엔진을 바꿔도 장면 구성이 같다           | Babylon Lite는 협곡을 Babylon과 같은 모델로 그리지만 마차와 일부 전투 FX는 대체 표현으로 그려 아트가 다르다. 효과 강도별 조명 값과 그림자도 적용하지 않는다                                                                                                                      | 엔진별 룩으로 둔다(로드맵 D4)                                                                 |
| 모드를 추가해도 드라이버를 고치지 않는다 | 레이드를 옮기며 계약에 일곱 항목을 더했다. 세 번째 모드로는 검증하지 않았다                                                                                                                                                                                                      | 새 모드는 `src/presentation/<모드>/`의 장면 빌더·조준 도우미와 `rendering/`의 호스트만 더한다 |
| 드라이버가 독립 패키지다                 | 코어와 Babylon·Babylon Lite 드라이버는 워크스페이스 패키지다. Unity 연결은 `src/platform/browser/unity/`에 있다                                                                                                                                                                  | Unity 전환과 함께 `engine-driver-unity`로 옮긴다                                              |
| 저장소 밖에서 패키지를 설치해 쓴다       | 세 패키지 모두 `private`이고 빌드 산출물·타입 선언 없이 원본 TypeScript 경로 전체(`./*`)를 내보낸다                                                                                                                                                                              | [제작 프레임워크 계획 6](FRAMEWORK.md#계획)에서 스타터가 쓴 진입점만 공개한다                 |

## Unity와 Unreal

Unity는 세 경로로 같은 프레임을 받는다. 자세한 비교는 [Unity 비주얼 분석](UNITY-VISUALS.md)에 있다.

| 경로          | 연결                                                                                                                                                                                                     |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unity Web     | 페이지가 `SendMessage('Practice host', 'Configure' \| 'ApplyFrame', json)`로 보낸다. 시작·모델 보고·실패는 [`RaidHost.jslib`](../../engines/unity/Assets/Plugins/WebGL/RaidHost.jslib) 콜백으로 받는다   |
| Unity Windows | [WebView2 호스트](../../engines/unity/windows-ui/WebViewHost.cpp)가 UI 번들을 앱 위에 투명하게 합성한다. 페이지는 [메시지 연결](../../src/platform/browser/unity/unity-desktop.ts)만 바꿔 같은 뷰를 쓴다 |
| PuerTS        | 에디터 연습장과 캡처 모드가 [브리지 번들](../../engines/unity/practice-bridge.ts)을 QuickJS에서 실행한다                                                                                                 |

Unity의 `SendMessage`는 같은 게임 오브젝트의 모든 컴포넌트를 호출하므로 다른 컴포넌트에 같은 이름의 메서드를 두지 않는다.

Unreal 프로젝트는 아직 저장소에 없다. Unreal Engine 5.9.0 설치본에서 확인한 사실은 다음과 같다.

- Windows: Web Browser 위젯과 CEF3 바이너리가 있어 공용 UI 번들을 로드할 수 있다.
- Web: Wasm 플랫폼이 Preview 1이다. emscripten 6.0.10, WebGPU, 교차 출처 격리, 64비트 WebAssembly 메모리가 필요하다. 웹 빌드는 검증하지 않았다.
- Unreal Web을 같은 페이지에 넣으려면 앱 전체를 교차 출처 격리로 제공해야 한다. Photon과 외부 리소스가 COEP 아래에서 로드되는지 먼저 확인한다.
- 좌표는 게임 +Z 전방 → Unreal +X, +X 오른쪽 → +Y, +Y 위 → +Z, ×100으로 바꾼다.

## 남은 확인

- Unity Web의 양손 터치, Windows의 포인터 입력과 창 크기·배율 변경, 장시간 메모리
- Unity Web이 `SendMessage`로 받은 프레임을 한 프레임 늦게 그리는지 여부와 프레임 시간
- Unity에서 레이어 적용 시 해머 머리 방향이 Three와 다른 틱의 원인
