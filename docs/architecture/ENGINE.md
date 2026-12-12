# 엔진 구조

Babylon, Babylon Lite, Unity가 모든 경기(마차전, 생존전, TPS, 맵 테스트 플레이)를 엔진 계약 `3.2`로 그린다. 경기 밖의 화면(맵 에디터의 편집 화면, 상점과 에셋 라이브러리의 모델 미리보기, 상점의 FX 실험실)도 같은 계약과 같은 렌더러 선택으로 그린다([화면 스테이지](#화면-스테이지)). Unity는 같은 계약의 전송 형식으로 받는다. Three.js 드라이버는 지웠다(태그 `three-driver-final`).

## 원칙

1. **장면은 데이터다.** 게임은 엔진 객체를 호출하지 않고 직렬화 가능한 `StageSpec`과 `Frame`을 만든다. Unity·Unreal은 다른 프로세스나 언어에서 돌기 때문이다.
2. **드라이버에는 게임 지식과 시계가 없다.** 보간, 모션 합성, FX 시점은 공용 코드가 끝낸다. 드라이버는 받은 값을 SDK 객체에 적용한다.
3. **질의는 공용 수학으로 답한다.** 조준 광선, 화면 투영, 대상 선택은 공용 카메라 자세·렌즈·화면 사각형으로 계산한다. 엔진 계약의 질의는 드라이버만 아는 뼈 포즈를 묻는 `bonePoints` 하나다.
4. **프레임은 매번 전체 스냅샷이다.** 드라이버는 이전 프레임에 의존하지 않는다.
5. **엔진마다 다른 표현은 데이터로 고른다.** 아래 [엔진 전용 표현](#엔진-전용-표현)을 따른다.
6. **목표는 같은 장면 구성과 같은 조작 판정이다.** 픽셀 일치가 아니다.

## 계층

```text
src/presentation                   게임 상태 → Frame. 모드별 장면 빌더와 조준 도우미
packages/engine-core               게임을 모르는 계약(contract/), 런타임(runtime/), 적합성 검사(testing/)
packages/engine-driver-babylon     core + @babylonjs
packages/engine-driver-babylon-lite core + @babylonjs/lite
src/platform/browser/rendering/    렌더러 선택, 모드별 호스트, 화면 스테이지, 기기 설정 → RenderOptions
src/platform/browser/babylon/      Babylon 드라이버 등록. 게임 코드는 없다
src/platform/browser/unity/        Unity 연결
engines/unity                      C# 드라이버. 계약 타입은 TS에서 생성한다
```

패키지는 빌드 없이 TypeScript 원본을 `@run-and-raid/engine-core/contract/frame.ts`처럼 내보낸다. [경계 테스트](../../tests/unit/architecture/engine-boundary.test.mjs)와 [어댑터 상한](../../tests/unit/engine/engine-adapter-budget.test.mjs)이 import를 묶는다. Babylon Lite의 게임 계층 import 상한은 0이다.

## 계약

```ts
interface EngineDriver<Surface> {
  readonly id: string;
  readonly capabilities: Capabilities;
  available?(requirements: StageRequirements): Promise<boolean>;
  open(surface: Surface, options: RenderOptions, signal: StageSignal): Promise<EngineStage>;
}

interface EngineStage {
  load(spec: StageSpec): Promise<AssetReport>; // 무대를 준비하고 클립 길이·경계 상자를 보고
  prepare(models: readonly ModelSpec[]): Promise<AssetReport>; // 모델 추가
  warm?(spec: WarmSpec): Promise<void>; // 경기가 그릴 것을 미리 컴파일
  present(frame: Frame): void;
  bonePoints?(node: number, bone: string, points: readonly Vec3[]): Vec3[] | undefined; // 지난 프레임에 포즈한 뼈 공간의 점
  setOptions(options: Partial<RenderOptions>): void;
  extension<K extends keyof EngineExtensions>(key: K): EngineExtensions[K] | undefined;
}
```

- `StageSpec`: 렌즈, 환경(배경, 안개, 조명, 그림자, 색 보정), 모델(계약 3.2부터 뼈에 거는 기본 도형 `parts`와 이름으로 고른 표면을 한 색으로 칠하는 `paints`를 포함), 정적 요소, 잉크가 이름으로 부르는 이미지(`TextureSpec`: ID, 주소, 에셋 이름, 밝기와 알파 중 빛을 담은 채널).
- `Frame`: 카메라, 노드(`NodeFrame`: 모델, 위치, 방향, 크기 배율 `scale`, 포즈 레이어, 색조, 불투명도, `flash`, `textureOffset`, 부위 조준 `aims`), 드로(`ring`, `disc`, `sector`, `polyline`, `sprite`, `beam`, `shape`, `bar`, `blob`, `veil`, `trail`, `label`). 모든 드라이버가 같은 드로 목록을 받는다.
- 좌표는 +X 오른쪽, +Y 위, +Z 전방, 미터, 라디안, 초다. 색은 sRGB 16진수이고 선형 변환은 드라이버가 한다.
- 정의: [`contract/`](../../packages/engine-core/src/contract/frame.ts). 모드 화면은 드라이버 대신 [`StageSession`](../../packages/engine-core/src/runtime/stage-session.ts)을 쓴다.
- 맵의 원본은 엔진 중립 [맵 규격](MAP.md)의 문서다. 장면 빌더가 그 배치와 지면 모양으로 `StageSpec`의 모델과 정적 요소를 만든다. 엔진의 장면 파일은 원본이 아니다.

### 그래픽 설정

`RenderOptions`는 품질·강도 대신 기능별 값(그림자, 후처리, 안티에일리어싱, 색 보정, 윤곽광, 돌 질감, 영웅 재질, 금속)과 호스트가 화면과 렌더링 해상도 설정으로 계산한 픽셀 비율, 프레임 제한, 그래픽 API를 넘긴다. 렌더링 해상도는 프리셋과 따로 고르고, `자동`은 화면 밀도대로 그리되 약 2560×1440 픽셀에서 멈춘다. 품질·효과 강도 프리셋을 기능 값으로 바꾸는 일은 공용 [`graphicsPreset`](../../packages/engine-core/src/runtime/graphics-preset.ts)이 맡고, 드라이버는 받은 값만 적용한다. 드라이버는 적용하는 기능과 고를 수 있는 그래픽 API를 `capabilities.features`·`apis`로 알리고, 설정 화면은 나머지를 비활성으로 보인다. 엔진을 불러오기 전에 설정 화면이 읽도록 각 드라이버는 SDK를 가져오지 않는 `graphics.ts`에 이 목록을 둔다. 경기 중에 바꿔도 그 판에 적용하지 못하는 설정(Babylon의 그래픽 API, Unity의 색 보정·해상도)은 호스트의 엔진 정의 `onOpen`에 적고, 설정 화면은 경기 중에 그 항목 아래에 다음 판부터 적용된다고 알린다. 고른 API로 시작하지 못하면 드라이버는 WebGL로 그리고 실제로 쓰는 API를 `EngineStage.api`로 알리며, 설정 화면이 이를 경고한다.

### 에셋 준비

경기 중에는 아무것도 불러오거나 컴파일하지 않는다. 로딩이 끝나기 전에 `load`가 무대를 컴파일하고, 편성이 정해지면 `prepare`와 `warm`이 영웅 모델과 FX 재질, 잉크가 쓰는 이미지(`WarmSpec.textures`)를 준비한다. 무엇을 준비할지는 [`combatFxPreload`](../../src/presentation/combat/effects/fx-preload.ts)가 편성과 영웅 FX 설정에서 만든다. 준비는 최대 10초를 기다린다.

### 전송

같은 프로세스의 드라이버는 `Frame` 객체를 그대로 받는다. 브리지를 건너는 드라이버는 [평탄 스키마](../../packages/engine-core/src/contract/wire.ts)와 [코덱](../../packages/engine-core/src/runtime/wire-codec.ts)을 거친다. C# 계약은 [생성기](../../tools/engine/unity-contract.mjs)가 스키마에서 만든다.

### 화면 스테이지

경기 밖의 화면은 [`openScreenStage`](../../src/platform/browser/rendering/screen-stage.ts)로 스테이지를 연다. 화면은 자기 자리(`div`)와 장면의 요구만 넘기고, 경기와 같은 [공용 선택](../../src/platform/browser/rendering/battle-renderer.ts)이 렌더러를 고른 뒤 그 자리 안에 캔버스를 만든다. 고른 렌더러가 열리지 않으면 공용 대체 렌더러로 다시 연다. 입력은 화면이 자리에 붙이고, 그리는 것은 `src/presentation/`의 장면 빌더가 만든 `StageSpec`과 `Frame`뿐이다.

| 화면          | 장면 빌더                                                                        | 그리는 것                                                                                                |
| ------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 모델 미리보기 | [`model-preview-scene.ts`](../../src/presentation/actors/model-preview-scene.ts) | 모델 하나를 대각선 2m로 맞춘 노드(`NodeFrame.scale`)와 돌려 보는 궤도 카메라, 고른 클립의 반복 포즈      |
| 맵 에디터     | [`editor-scene.ts`](../../src/presentation/terrain/editor-scene.ts)              | 지면과 블록, 팔레트 모델, 2m 격자선, 시작 지점 고리, 선택 윤곽, 구역 원판. 집기는 공용 광선 판정         |
| FX 실험실     | [`fx-lab-scene.ts`](../../src/presentation/combat/effects/fx-lab-scene.ts)       | 영웅 모델, 허수아비 도형, 경기와 같은 피격 드로(`hitDraws`)와 빛 스프라이트, 올린 이미지는 `TextureSpec` |

화면의 모델 수가 늘면 `prepare`로 더 싣는다. 맵 에디터는 팔레트 모델마다 놓인 수의 2의 거듭제곱만큼 인스턴스를 준비한다.

## 엔진 전용 표현

드라이버는 엔진의 어휘(도형, 모델, 표면, 빛, 에셋)만 알고, 게임의 뜻은 `src/presentation/`이 그 어휘로 풀어 넘긴다. 엔진마다 다른 표현은 세 가지 데이터로 고른다.

| 방법      | 내용                                                                                                        |
| --------- | ----------------------------------------------------------------------------------------------------------- |
| 선택 어휘 | 드라이버가 `capabilities`에 지원을 적는다. 지원하지 않으면 장면 빌더가 공용 어휘의 대체 표현을 넘긴다       |
| 에셋 매핑 | 프레임은 에셋 ID만 넘기고 엔진별 매핑이 자기 자원(Niagara, VFX Graph, Effekseer)에 잇는다. 없으면 기본 자원 |
| 룩 프로필 | 조명·후처리·재질 마감을 엔진별 데이터로 둔다([`look.ts`](../../packages/engine-core/src/contract/look.ts))  |

- 판정·이동·물리는 TS 코어에 남는다. 엔진 전용 표현은 화면에만 영향을 준다.
- 위험 범위, 사거리, 공격 예고처럼 플레이에 필요한 정보는 항상 공용 어휘로 그린다. 엔진 전용은 장식만 맡는다.
- 표현 계층은 엔진 이름으로 분기하지 않는다. 능력 선언으로만 분기한다.
- 셰이더 코드가 필요한 표현은 어휘로 넣지 않고 에셋으로 넘긴다.
- 확장 핸들(`stage.extension`)은 계약에 남아 있지만 쓰는 화면은 없다. FX 실험실도 계약으로 그린다.

Babylon Lite는 계약만으로 그리므로, Lite가 Babylon과 같은 화면을 내는 부분은 Unity·Unreal도 코덱만으로 그릴 수 있다.

**공용 드로로 옮긴 표현.** 한때 Babylon에만 `custom` 드로로 등록하던 표현(`survival.combat`, `raid.training`, `raid.combat`)은 모두 공용 어휘로 옮겼고, 계약 3.0에서 `custom` 드로와 그 길(`CustomDraw`, `Capabilities.custom`·`sameProcess`, `WarmSpec.customs`, 평탄 스키마의 `Custom`·`Hello.custom`)을 지웠다. 모든 드라이버가 같은 프레임을 그리고, 대체 표현(`fallback`)은 없다. 보스 번개(`raid.hazard`)는 `src/presentation/raid/raid-hazard.ts`가 공용 드로(원판, 고리, 세운 리본 `polyline`)로, 팀 표식(`raid.marks`: 발밑 방향 화살표, 이동 핑 화살표, 공격 요청 칼)은 `raid-marks.ts`가, 비행 경로 화살표(`aim.lane`)는 `aim-guide.ts`가 모양을 준 리본으로 그린다. 소환 홀로그램(`aim.summon`)은 `summon-preview.ts`가 모델을 스테이지에 올려 한 색으로 칠한 노드(`flash`, `opacity`)와 껍질·주사선 드로로 그린다. 전장의 안개는 계약 2.1에서 더한 `veil` 드로(격자 칸마다 어둡기를 가진 시트)로 그린다. 전투 FX도 조각씩 옮긴다: 보호막 껍질은 `barrier-shell-draws.ts`가 `shape` 드로로 그리고, 표면 무늬(`facets`, `ripple`, `crackle`)는 `ShapeSurface`의 값이다. 연습장의 분신은 레이드처럼 영웅 모델의 두 번째 인스턴스를 노드로 세운다. 영웅이 지니는 것(앨리스의 구슬, 호프의 제트 불꽃, 어비스의 사거리 고리)은 `hero-attachment-draws.ts`가 그린다. 제트 불꽃처럼 뼈에 붙는 모양은 계약 2.2의 `ShapeDraw.socket`(노드와 뼈 이름)으로 뼈 공간에 놓는다. 뼈에 닿지 못하는 드라이버(Babylon Lite)는 그 모양을 빼고 그린다. 모두 모든 드라이버에 보인다. 무기 궤적은 계약 2.3의 `trail` 드로로 그린다: 드라이버가 `ModelSpec.edges`가 요청한 무기 날을 뼈 공간에서 재어 `ModelReport.edges`로 알리고, `weapon-trail.ts`가 `bonePoints`로 받은 지난 프레임의 날 위치로 이력·곡선·수명·색 띠를 계산하며, 드라이버는 이번 프레임에 포즈한 날(`TrailHead`)을 맨 앞에 붙인다. 해머의 회전 궤적은 `spin-trail.ts`가 같은 `trail` 드로의 띠 세 개로, 릴딘의 해방된 검은 `empowered-blade.ts`가 뼈에 붙인 원뿔 `shape`로 그린다. 한때 Babylon만 그리던 전투 FX는 `combat-shared-draws.ts`가 모든 드라이버에 그린다: 프리지아의 덫 빛, 연결 번개선, 제이드의 수호 구슬, 회오리 장판, 불기둥, 장판 불길, 화살비, 무기 궤적이 없는 휘두르기의 빛 칼날(`sword-cut.ts`). 불길은 계약에 더한 `flame` 빛 무늬로, 공허 장판의 회전은 계약 2.4의 `DiscDraw.yaw`로 그린다. 해머 던지기의 착탄(`hammer-impact-draws.ts`), 바닥 파동의 결 있는 고리·빛·불꽃(`ground-pulse-draws.ts`), 돌진 바람(`dash-wind.ts`), 충전 바람(`charge-wind.ts`), 칼리의 그림자 칼날(`shadow-blades.ts`), 스위프트의 사냥감 표식(`quarry-mark.ts`), 회복의 비행·인장·십자(`healing.ts`)도 같은 목록에 있다. 돌진·충전 바람은 `trail` 띠라서 트레일을 그리지 않는 Babylon Lite에는 보이지 않는다. 화가가 그린 입자 PNG는 계약 2.5의 텍스처 어휘로 그린다: 스테이지나 `warm`이 `TextureSpec`(ID, 주소, 에셋 이름, 빛을 담은 채널 `luminance`·`alpha`)을 나열하고, `Ink.texture`가 그 ID로 원판과 스프라이트의 모양을 `pattern` 대신 정한다. 이미지를 불러오지 못한 드라이버는 `pattern`으로 그린다. Babylon Lite는 이미지를 빛의 모양(알파)으로만 쓰고 그림의 색은 버린다. 상태 글자는 계약 2.6에서 더한 `label` 드로(카메라를 보는 굵은 글자, 줄마다 색이 다른 낱말과 외곽선)로 그린다. Babylon은 캔버스에 글자를 그린 평면으로, Babylon Lite는 같은 캔버스를 텍스처로 쓰는 평면으로 그린다. 상태 표시(`status-marks.ts`: 휴식 안개, 위상 오라, 발밑 빛, 기절 띠와 별, 감속·가속 띠, 문양, 침묵 아이콘, 이름), 피격(`hit-draws.ts`), 화상의 불꽃(`burn-draws.ts`), 날아가는 투사체(`flying-shot-draws.ts`: 유도탄, 화살과 꼬리 빛, 구체와 결 있는 꼬리, 탄환, 레이저, 충전 섬광), 롱샷의 공중 화살(`air-arrow-draws.ts`), 스위프트의 추적 단검(`tracking-dagger-draws.ts`), 드리즈의 손과 안개(`hand-draws.ts`), 프로즈의 얼음 수정·반격 검·창(`ice-draws.ts`), 해머가 던진 망치(`thrown-weapon-draws.ts`)도 같은 목록에 있다. 표식 글자의 문구는 경기 화면이 `statusName`으로 넣어 준다. 침묵 아이콘(`silence.svg`)은 알파 텍스처다. 모델의 일부를 떼어 쓰던 것은 기본 도형으로 바꿨다: 드리즈의 손은 손바닥 모양 타원체로, 던진 망치는 자루·머리·띠 상자로 그리고, 영웅의 손에 든 무기는 날아가는 동안에도 그대로 보인다. 단검과 공중 화살은 활·손 뼈 대신 시뮬레이션의 발사 위치에서 출발한다. 행동마다의 기본 타격 본체(문양·섬광·파편·범위 고리·부채꼴 테두리·장판 빛)는 `action-body-draws.ts`가 화가가 그린 PNG 문양을 텍스처로 쓰는 공용 드로로 그리고, `combatSharedDraws`가 목록 맨 앞에 넣는다. 호프의 포탑은 `deployed/turrets.ts`가 모델을 노드로 세우고 바닥 고리, 체력·연료 막대, 사격 섬광·예광·얼음 탄, 번개 광선, 원격 폭발을 드로로 그린다. 포탑 모양과 색, 포구 위치는 영웅 FX 설정(`turrets`)이 정한다. 포신은 계약 3.0에서 더한 부위 조준으로 겨눈다: `ModelSpec.aims`가 부위 키마다 그 부위의 이름(정규식)을 적고, `NodeFrame.aims`(`PartAim`: 부위 키와 세계 좌표 목표)가 포즈 뒤에 그 부위를 받침 축에서 좌우로, 이어 위아래로 돌려 앞(+Z)이 목표를 보게 한다. 부위를 돌리지 못하는 드라이버는 포즈대로 둔다. 훈련장은 `raid/training/`이 그린다: `training-dummy.ts`가 허수아비를 원기둥 `shape`로 세워 맞으면 흔들고, `training-gallery.ts`가 진열대의 이름표(`label`), 안개, 효과 아이콘과 각 효과(상태 표시, 화상, 피격, 회복, 보호막 껍질, 프로즈의 반격 검)를 위의 공용 드로로 그린다. 계약 3.2에서 Babylon 어댑터에 남았던 게임 코드를 모두 옮겼다. 대체 모델이 드는 장비(검, 방패, 지팡이, 망토 색)는 [`hero-equipment.ts`](../../src/content/characters/catalogs/hero-equipment.ts)가 `ModelSpec.parts`(뼈, 기본 도형, 뼈 공간의 중심·크기·회전, 색, 빛, 금속의 반사광 색과 세기)와 `ModelSpec.paints`(메시 이름 정규식, 색, 빛)로 넘기고, 드라이버가 뼈에 도형을 걸고 표면을 칠한다. 영웅 재질의 광택과 금속 마스크는 룩 프로필 마감 `CHARACTER_SURFACES_FINISH`(`{ surface: { highlight, roughness, mask? } }`)이고, Babylon은 [`character-surfaces.ts`](../../packages/engine-driver-babylon/src/character-surfaces.ts)로 적용한다. 모델 미리보기, 맵 에디터, FX 실험실은 [화면 스테이지](#화면-스테이지)로 옮겼다. Babylon 어댑터의 게임·콘텐츠·표현 계층 import 상한은 0이다.

### 구운 배경

레이드 협곡은 [굽기 도구](../../tools/assets/bake-raid-arena.mjs)가 만든 GLB이고 [배치 규칙](../../src/presentation/raid/raid-arena-scenery.ts)대로 노드로 나간다. 모델은 `public/assets/raid/arena/`에 두고 텍스처는 `EXT_texture_webp`로 옆 폴더를 가리킨다(Babylon 로더가 `..` 주소를 거부한다).

- `ModelSpec.keepOrigin`: 세계 좌표로 만든 배경을 파일 원점에 세운다.
- `ModelSpec.shadows`, `ModelSpec.fog`: 그림자를 드리우거나 받는지, 안개에서 뺄지.
- `NodeFrame.textureOffset`: 텍스처를 민다(폭포). V는 glTF처럼 아래로 커진다.
- 공성 마차와 지휘관은 움직이는 부품마다 GLB 하나다([부품 빌더](../../tools/assets/raid-arena/wagon-pieces.ts), `bake-raid-arena.mjs wagon`). 부품은 자기 축을 원점에 두고, [마차 리그](../../src/presentation/raid/raid-wagon-rig.ts)가 치수([`wagon-rig.ts`](../../src/content/raid/arena/wagon-rig.ts))로 흔들림, 바퀴 회전, 지휘관 몸짓, 파괴 연출을 계산해 노드로 넘긴다. 천(깃발, 지팡이 끈)은 쉬는 모양으로 굽고 기둥을 축으로 흔든다.
- `NodeFrame.flash`: 표면을 한 색 쪽으로 칠한다(마차 피격의 흰 번쩍임, 지팡이 띠의 번개 빛). Babylon은 덧칠(overlay)로, Lite는 기본색을 그 색 쪽으로 섞어 그린다.
- 돌 재질은 룩 프로필 마감 `surfaces.classic`을 단다. Babylon은 이 마감으로 PBR 재질을 Standard 재질로, Unity는 같은 조명식의 `StageLit` 재질로 바꾼다. 마감이 없는 드라이버(Babylon Lite)는 GLB 재질을 그린다.

## 애니메이션

클립 선택([`combat-motion`](../../src/presentation/actors/combat-motion.ts), [영웅 모션 설정](../../src/content/combat/hero-motion.ts))과 레이어 합성([`LayeredPoseResolver`](../../src/presentation/actors/layered-pose.ts): 상체·하체, 보폭 위상, 0.1초 전환)은 공용이다. 드라이버는 `PoseLayer`를 뼈에 적용한다. 점프·도약 시간은 [`air-timing.ts`](../../src/game/combat/movement/air-timing.ts)가 정하고 높이와 모션이 같은 값을 쓴다.

## 드라이버

드라이버는 엔진에 있는 기능으로 그리고 없는 것만 직접 쓴다. 기능마다 엔진의 기능과 드라이버의 지금 상태는 [엔진 기능 대조표](ENGINE-MATRIX.md)에 있다.

| 항목       | Babylon                | Babylon Lite                    | Unity                           | Unreal                                         |
| ---------- | ---------------------- | ------------------------------- | ------------------------------- | ---------------------------------------------- |
| 모드       | 전부                   | 전부                            | 전부                            | 전부                                           |
| 계약       | `EngineStage`          | `EngineStage`                   | `EngineStage`, 평탄 스키마 JSON | `EngineStage`, 평탄 스키마 JSON                |
| 전투 FX    | 공용 드로              | 공용 드로(궤적은 알파 섞기)     | 공용 드로                       | 공용 드로                                      |
| 그래픽 API | WebGPU, 없으면 WebGL 2 | WebGPU만                        | WebGL 2(Web)                    | 호스트의 기본(Windows는 D3D12)                 |
| 빠진 것    |                        | 기능별 그래픽 설정 전부, 외곽선 | 반사 금속의 환경 반사           | 포즈 레이어, 마감, 뼈 질의, 노드 모습, 부품·칠 |

- **Babylon**은 [`renderer.ts`](../../packages/engine-driver-babylon/src/renderer.ts)에서 WebGPU를 먼저 열고 실패하면 같은 캔버스에 WebGL을 만든다. 설정의 그래픽 API나 `?renderer=webgpu|webgl`로 고정한다. 직접 쓴 셰이더(마차 전기)는 GLSL과 WGSL 두 벌을 둔다.
- **Babylon Lite**는 뼈를 Lite의 스키닝 행렬(`mesh.skeleton.boneMatrices`)과 GLB 파일에서 읽은 역바인드 행렬로 구해 뼈에 붙는 모양(`ShapeDraw.socket`), 무기 날 측정(`ModelReport.edges`), `bonePoints`, `trail`과 `TrailHead`를 그린다. 부위 조준(`NodeFrame.aims`)은 받침 아래에 둔 회전축 노드로 돌린다. 행렬 계산은 Lite 함수(`multiplyMat4`, `invertMat4`, `composeMat4`, `decomposeMat4`)로 하고, Lite에 없는 점 변환·조준 각·날 측정만 [`rig/`](../../packages/engine-core/src/rig/)의 기준 함수를 부른다. 이 함수와 [수치 벡터](../../tests/fixtures/rig-vectors.json)가 모든 드라이버가 맞출 동작의 정의다. Lite는 관절 노드를 포즈하지 않아서 관절에 매달린 스키닝되지 않은 노드(호프 포탑의 포신)는 관절마다 둔 운반 노드가 포즈를 따라간다. Lite에는 덧셈 섞기가 없어 `ramp`가 있는 궤적(해머의 회전 궤적)도 알파 섞기로 그리고, 색 띠는 정점 색에 구워 넣는다. 모션 레이어는 Lite의 가중 믹서로 부위별 마스크를 겹쳐 섞는다. 장면의 자동 재생은 쓰지 않는다. WebGPU가 없으면 Babylon으로 실행한다. 메인 스레드 시간은 Babylon의 약 절반, 번들(gzip)은 Babylon 579KiB 대비 59KiB다(`npm run audit`).
- **Unity**는 Web(`SendMessage`), Windows(WebView2 위에 UI 번들), PuerTS(에디터 연습장) 세 경로로 계약의 메시지를 받는다. 브라우저 쪽은 [스테이지 드라이버](../../src/platform/browser/unity/stage-driver.ts)가 `StageSpec`·`Frame`·`WarmSpec`·`RenderOptions`를 [평탄 스키마](../../packages/engine-core/src/contract/wire.ts)의 JSON으로 보내고 `Hello`와 `Report`를 받는다. Unity는 응답을 보낸 순서대로 돌려준다(`warm`에는 모델 없는 `Report`). 모델, 바닥 텍스처, 입자와 금속 마스크 이미지는 주소(`public` 아래 경로)로 찾는다. `setup.ps1`이 `public/assets`의 GLB와 이미지를 모두 구워(WebP는 PNG로, GLB의 바깥 이미지는 파일 안으로) 프로젝트에 넣고, 실은 파일 목록 `stage-assets.json`을 빌드의 `StreamingAssets`에 둔다. 없는 모델은 원기둥으로 대신한다. 렌더러 선택은 모드를 모른다: 모드 호스트는 [공용 선택](../../src/platform/browser/rendering/battle-renderer.ts)에 장면의 요구(`StageRequirements`: 장면이 부르는 파일과 포즈 레이어)만 넘기고, Unity는 셸이나 Web 빌드가 있고 요구한 파일이 모두 목록에 있을 때만 고를 수 있다. 아니면 공용 대체 렌더러(Babylon)로 그린다. 다른 프로세스라 `bonePoints`는 계약 3.1의 포즈 왕복으로 답한다: 드라이버가 물어본 뼈를 다음 프레임의 `Frame.bones`로 묻고, Unity가 그 프레임을 그린 뒤 뼈의 원점과 뼈 공간 축을 세계 좌표로 담은 `Poses`를 돌려주며, [`bone-poses.ts`](../../packages/engine-core/src/runtime/bone-poses.ts)가 가장 최근 포즈로 점을 옮긴다. 그래서 무기 궤적은 한 프레임 늦은 포즈로 이력을 쌓고, 맨 앞 `TrailHead`는 Unity가 이번 프레임의 뼈에서 바로 그린다. 영웅 마감은 `ModelSpec.finish`의 값(광택 거칠기, 금속 마스크 재질과 이미지)을 읽어 적용한다. 모델의 `parts`는 뼈 아래에 단 `StageLit` 도형으로, `paints`는 이름이 맞는 렌더러의 재질을 바꿔 그리고, 금속 부품은 금속 설정에 따라 반사광 색과 세기를 바꾼다(반사 금속의 환경 반사는 없다). `NodeFrame.scale`은 노드의 크기다. 부위 조준, 텍스처 이동, 불투명도, `flash`, 색조, 그림 입자 텍스처, `keepOrigin`, 모델별 그림자와 안개 제외, 그림자·후처리(블룸, 비네트)·안티에일리어싱·윤곽광 설정도 적용한다. 돌 재질 마감 `surfaces.classic`은 GLB의 PBR 재질을 Standard 재질처럼 비추는 `StageLit` 셰이더로 바꾸고(색·법선 이미지, 정점 색, 태양 반사광), 돌 질감 설정이 법선의 세기를 정한다. 같은 바위·상자 묶음(`StageSpec.instances`)은 GPU 인스턴싱(`Graphics.RenderMeshInstanced`)으로 한 번에 그린다. 이전 경로(`PracticeView`, `practice-transport.ts`)는 지웠다. 빌드와 드로별 구현은 [Unity 안내](../../engines/unity/README.md)에 있다.
- **Unreal**은 `engines/unreal`의 플러그인 `RaidStage`가 같은 평탄 스키마 JSON을 엔진의 WebSocket 서버(`WebSocketNetworking`, `ws://127.0.0.1:7782`)나 기록 파일로 받는다. 브라우저 쪽은 Unity와 같은 [브리지 드라이버](../../src/platform/browser/rendering/bridge-stage.ts)에 [연결](../../src/platform/browser/unreal/unreal-link.ts)만 다르게 넘긴다. 호스트는 접속한 페이지에 바로 `Hello`를 보내 실은 파일과 그래픽 기능(그림자, 후처리, 안티에일리어싱, 색 보정, 윤곽광)을 알리고, 렌더러 선택은 페이지가 같은 PC(`localhost`)에서 열렸고 호스트가 답하며 장면이 요구한 파일이 모두 실려 있을 때만 Unreal을 고를 수 있게 한다. 아니면 Babylon으로 그린다. 모델과 이미지는 Unity처럼 주소(`public` 아래 경로)로 찾는다. `setup.ps1`이 Unity와 같은 준비(`tools/engine/stage_assets.py`)를 거쳐 엔진의 glTF 가져오기(Interchange)로 `/Game/StageModels`와 `/Game/StageTextures`에 넣고, 목록 `Content/StageAssets/stage-assets.json`을 쓴다. 글자는 같은 굽기에서 설치된 Noto Sans KR로 만든 한글 글꼴로 그린다. C++ 계약은 [생성기](../../tools/engine/unreal-contract.mjs)가 스키마에서 만들고, 엔진을 모르는 코어가 좌표를 +Z 전방 → +X, +X 오른쪽 → +Y, +Y 위 → +Z, ×100으로 바꿔 장면을 만든다. 두 공간 모두 왼손 좌표계라 축 교환은 회전이고, 피치·롤의 부호와 앞면 삼각형의 감기 순서만 바뀐다. 코어는 [적합성 하네스](../../tools/engine/unreal-conformance.mjs)가 C++ 컴파일러로 빌드해 검사하고, 플러그인은 호스트 프로젝트 `RaidHost`로 Unreal 5.9에서 컴파일해 확인한다. 드로 재질(빛을 받는 면, 반투명, 더하기, 껍질)도 굽기가 만든다. `bonePoints`의 포즈 왕복과 부위별 포즈 레이어, 모델 마감은 아직 없다. 모델의 부품과 칠(`ModelSpec.parts`, `paints`)도 그리지 않아 능력에 `modelParts: false`로 알리고, 그런 모델이 있는 장면은 공용 선택이 Babylon으로 그린다. 구성과 확인하지 못한 것은 [Unreal 안내](../../engines/unreal/README.md)에 있다.

로비·상점·설정·HUD는 엔진과 상관없이 하나의 TypeScript/Svelte UI다. 렌더러는 설정에서 고르고, 지원하지 않으면 Babylon으로 실행한다. 생존전은 경기 중 렌더러를 바꿔도 상태가 이어지고, 레이드는 다음 입장부터 적용한다.

## 검증

| 대상      | 방법                                                                                                                                       |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| 경계      | [엔진 경계](../../tests/unit/architecture/engine-boundary.test.mjs), [어댑터 상한](../../tests/unit/engine/engine-adapter-budget.test.mjs) |
| 조준      | [조준 일치](../../tests/integration/engine/engine-aim-parity.test.mjs)                                                                     |
| 드라이버  | [적합성 장면](../../packages/engine-core/src/testing/conformance.ts), 기록용 드라이버로 장면 빌더 출력 비교                                |
| 화면      | `npx -y -p playwright node tools/engine/capture-baseline.mjs <이름>`과 `--compare`. 같은 기기에서 찍는다                                   |
| 전송 비용 | `node --experimental-strip-types tools/engine/measure-transport.mjs`                                                                       |
