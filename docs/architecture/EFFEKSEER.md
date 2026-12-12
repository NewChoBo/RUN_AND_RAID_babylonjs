# Effekseer 제작 효과

연출 FX를 Effekseer(MIT) 효과 파일로 만들고 엔진마다 자기 런타임으로 재생하는 방향의 실험 기록과 다음 단계 제안이다. 코드로 그리는 효과는 대체본으로 남고, 위험 범위·사거리 같은 정보 표식은 계속 계약의 공용 드로로 그린다([엔진 구조](ENGINE.md#엔진-전용-표현)의 에셋 매핑).

## X1 요약

실험 X1(0단계)은 FX 실험장에서 Effekseer 예제 효과 하나를 Babylon WebGL과 WebGPU로 띄우고 여섯 가지를 확인했다. 측정 PC는 RTX 4070 Ti, Chrome(ANGLE D3D11)이다.

| 기준                       | 판정       | 근거                                                                                                      |
| -------------------------- | ---------- | --------------------------------------------------------------------------------------------------------- |
| 1. 깊이 가림과 반투명 순서 | 통과(조건) | 불투명 물체와의 가림은 맞다. Babylon의 반투명 드로와는 섞어 정렬하지 않고 효과가 언제나 그 뒤에 그려진다  |
| 2. 탐색(`seed` + `frame`)  | 통과(조건) | 처음부터 재생한 것과 건너뛴 것, 되감은 것이 픽셀까지 같다. 정수 프레임과 재생 순서 규칙, `Time` 재질 제외 |
| 3. 비용                    | 통과       | 효과 10개 런타임 2.2–2.9ms. 런타임은 처음 쓸 때만 받고(WebGL gzip 385KiB) Babylon 번들은 그대로           |
| 4. WebGPU                  | 실패(조건) | 단일 샘플·8비트 색 패스에는 그린다. 경기의 HDR(`rgba16float`)·MSAA 4 패스에는 그리지 못해 대체본으로 간다 |
| 5. Unity·Unreal            | 조사       | 둘 다 MIT 공식 플러그인 1.80.8. `seed`·`frame` 탐색은 플러그인에 작은 수정이 필요하다                     |
| 6. 에셋 라이선스           | 조사       | 실험에 쓴 공식 예제(ResourceData)는 라이선스가 없다. 공식 사이트의 기여 효과는 대부분 CC0                 |

## 실험 구성

- 계약에 실험용 선택 드로 `effect`를 더했다([`frame.ts`](../../packages/engine-core/src/contract/frame.ts)의 `EffectDraw`). 효과 ID, 복사본 키(`instance`), 경과 프레임(`frame`, 1/60초), `seed`, 위치·방향·크기·색조와 코드 대체본 `fallback`(공용 드로 목록)을 담는다. 드라이버는 `Capabilities.effects`에 읽을 수 있는 형식(`'effekseer'`)을 적고, 스테이지는 `WarmSpec.effects`로 효과 파일(`EffectSpec`: ID와 형식별 파일)을 미리 싣는다.
- 형식을 모르는 드라이버는 `fallback`을 그린다. Babylon Lite는 그 자리에서, Unity·Unreal은 [와이어 코덱](../../packages/engine-core/src/runtime/wire-codec.ts)이 대체본만 보내므로 바꿀 것이 없고 계약 버전도 그대로다.
- Babylon 드라이버는 `createBabylonDriver({ effekseer })`로 런타임 주소를 받고, `warm`에 효과가 처음 나올 때 [`effects/effect-player.ts`](../../packages/engine-driver-babylon/src/effects/effect-player.ts)를 동적 import한다. 그 모듈이 `public/vendor/effekseer-for-web/1.80.8/`의 런타임을 받는다. 런타임은 npm 패키지가 없어 원본을 [그 폴더](../../public/vendor/effekseer-for-web/1.80.8/README.md)에 LICENSE와 함께 두었다.
- 효과 목록은 [`effects.ts`](../../src/content/effects/effects.ts), 프레임·seed 계산은 게임을 모르는 [효과 모듈](#효과-모듈)이고, 틱을 프레임으로 바꾸는 곳은 [`authored-effect-draw.ts`](../../src/presentation/combat/effects/authored-effect-draw.ts)다. 표현 계층에는 엔진 이름이 없다.
- FX 실험장에 `제작 효과` 선택과 `10개 동시 재생` 단추를 더했다. 예제 효과는 git에 넣지 않고 무시되는 `public/player-assets/effekseer/`에 둔다. 출처는 [`effekseer/ResourceData`](https://github.com/effekseer/ResourceData)의 `samples/*/Resources`이고, EffekseerForWeb 산출물에도 같은 파일이 들어 있다.
- 측정은 [`tools/engine/effect-x1.mjs`](../../tools/engine/effect-x1.mjs)가 한다. 결과 JSON과 스크린숏은 `.playwright-mcp/effekseer/`(무시됨)에 남는다.

```
npx vite --port 5291
npx -y -p playwright node tools/engine/effect-x1.mjs --url http://127.0.0.1:5291/ --api webgl|webgpu [--plain]
```

`--plain`은 후처리와 안티에일리어싱을 끈다(캔버스에 바로 그린다).

## 기준별 결과

### 1. 깊이와 반투명 순서

효과는 장면 패스 안에서 렌더링 그룹 0의 불투명·반투명 메시 뒤, 후처리 앞에 그린다(`onAfterRenderingGroupObservable`, 카메라의 `renderPassId`와 같은 패스만). 같은 MSAA·HDR 버퍼와 깊이를 쓰므로 후처리(톤 매핑, 블룸)도 효과에 똑같이 걸린다.

- 가림: 보호막 돔(`Barrior01`)의 앞면이 허수아비 아랫몸을 덮고, 영웅과 바닥은 돔 뒤쪽을 가린다(`webgl-barrier-14.png`, `-25`, `-40`). 레이저는 바닥과 영웅에 가려진다.
- 반투명 순서: Effekseer는 효과끼리만 정렬하고 Babylon의 반투명 드로와 섞어 정렬하지 않는다. 깊이를 쓰는 코드 드로(불투명도 1의 `shape`)는 효과를 가리고, 깊이를 쓰지 않는 반투명·덧셈 드로(빛 스프라이트, 원판)는 거리와 상관없이 효과 밑에 깔린다(`webgl-order-12.png`, `-16`: 허수아비 피격 불꽃이 돔 안에 있다).
- 판정: 연출 효과를 정보 표식 위에 겹치는 지금 쓰임에는 문제가 없다. 코드 드로를 효과 앞에 보여야 하는 경우는 렌더링 그룹을 나눠야 한다(그룹 1 이상은 효과 뒤에 그린다).

### 2. 탐색

`seed`와 `frame`만으로 아무 지점의 그림을 만들 수 있는지 봤다. 같은 장면을 처음부터 한 프레임씩 재생(played), 바로 건너뛰기(jumped), 지난 지점에서 되감기(back), 30Hz처럼 두 프레임씩(coarse), 같은 건너뛰기 반복(again)으로 30틱(효과 40프레임)에 맞추고 캔버스 스크린숏을 비교했다. 효과가 없는 장면도 대조군으로 비교했다.

| 장면(1280×800 중 캔버스 152,337픽셀) | played↔jumped | jumped↔back | jumped↔again | played↔coarse |
| ------------------------------------ | ------------- | ----------- | ------------ | ------------- |
| 효과 없음(WebGL)                     | 0             | 0           | 0            | 0             |
| 보호막 돔(WebGL)                     | 0(최대차 1)   | 0(1)        | 0(1)         | 0(1)          |
| 레이저(WebGL)                        | 0             | 0           | 0            | 0             |
| 보호막 돔, 레이저(WebGPU `--plain`)  | 0             | 0           | 0            | 0             |

(값은 채널 차이가 2를 넘는 픽셀 수.) 처음 측정에서는 맞지 않았다(돔 28,562픽셀). 런타임만 띄운 [비교 페이지](../../.playwright-mcp/effekseer/seek-harness.html)(무시됨)로 원인을 나눴고, 드라이버가 지켜야 할 규칙이 넷 나왔다.

1. **재생은 업데이트 묶음 밖에서 시작한다.** `beginUpdate`와 `endUpdate` 사이에서 `play`한 핸들은 그 묶음의 `updateHandle`·`setFrame`이 듣지 않고 다음 묶음에서 0프레임부터 시작한다(돔 29,037픽셀 차이). 드라이버는 새 재생을 묶음 앞에서 만들고 묶음 안에서 `updateHandle(0)`, `setFrame(n)`을 부른다.
2. **정수 프레임으로만 진행한다.** `setFrame`은 1프레임씩 돌리므로, 0.5나 2프레임 단위로 진행하면 생성 시점이 달라진다(레이저 12,230·14,774픽셀). 드라이버는 `floor(frame)`까지 `updateHandle(1)`을 반복한다. 60Hz보다 빠른 화면에서는 효과가 1/60초 단위로 움직인다.
3. **되감기는 다시 재생한다.** 런타임의 되감기(`UpdateHandleToMoveToFrame`의 뒤로 가기)는 `play` 때의 seed로 다시 시작해 `SetRandomSeed`로 준 seed를 잃는다(Effekseer `Manager.cpp`의 `ResetAndPlayWithDataSet`; 돔 8,525픽셀). 드라이버는 뒤로 가거나 2프레임보다 멀리 건너뛰면 멈추고 다시 `play` → `setRandomSeed` → 위치 지정 → `setFrame` 한다.
4. **위치는 첫 업데이트 전에 준다.** 월드 공간에 남는 입자는 생겨난 때의 효과 위치를 쓰므로 `setMatrix`를 첫 업데이트 전에 부른다.

남는 한계: 재질 그래프의 `Time` 노드는 효과별 시간이 아니라 컨텍스트 전체의 시간(`EffekseerForWeb`의 `context->time`, `updateHandle`이 묶음마다 처음 한 번만 더한다)을 읽는다. `ToonHit`(`02_Tktk03`, `.efkmat` 재질 5개가 `Time` 사용)은 같은 seed·프레임으로 반복해도 1,063/1,110픽셀이 다르다. 탐색이 필요한 효과는 `Time` 노드를 쓰지 않게 만들거나(UV 스크롤·입자 시간으로), 런타임에 효과별 시간을 넣는 수정이 필요하다.

판정: 위 규칙을 지키면 통과. 리플레이·관전·되감기에 쓸 수 있다.

### 3. 비용

`present` 한 번의 동기 시간(메인 스레드)과 그중 런타임(업데이트+그리기)을 틱 60개에 걸쳐 쟀다. 돔 효과 기준, 단위 ms(평균 / p95).

| 구성                     | 효과 없음 present | 1개 present | 1개 런타임 | 10개 present | 10개 런타임 |
| ------------------------ | ----------------- | ----------- | ---------- | ------------ | ----------- |
| WebGL, 후처리·MSAA(기본) | 2.65 / 3.5        | 4.68 / 5.5  | 1.92 / 2.3 | 6.00 / 7.2   | 2.76 / 3.5  |
| WebGL `--plain`          | 1.15 / 1.9        | 2.73 / 3.3  | 1.40 / 1.9 | 3.78 / 4.6   | 2.18 / 2.6  |
| WebGPU `--plain`         | 3.78 / 4.8        | 4.98 / 6.2  | 1.50 / 2.1 | 6.58 / 7.6   | 2.88 / 3.7  |

- 같은 구성을 다시 재면 ±1ms쯤 움직인다(앞선 WebGL 기본 측정은 1.73 / 3.31 / 4.44). 1개에서 10개로 늘어도 런타임은 0.8ms쯤만 늘어서, 대부분은 효과 수와 상관없는 고정 비용(상태 저장·복원 `setRestorationOfStatesFlag`, `wipeCaches`)이다. 10개일 때 업데이트 0.6–1.5ms, 그리기 2.3–2.9ms.
- 번들: 정적 import는 `import('./effects/effect-player.ts')` 하나뿐이고 런타임은 실행 중에 받는다. `npm run audit`의 Babylon gzip은 아래 [검사](#검사)에 적었다.
- 런타임 크기(받을 때만):

| 파일                    | 원본 KiB | gzip KiB | brotli KiB |
| ----------------------- | -------: | -------: | ---------: |
| `effekseer.js`          |     46.5 |      8.7 |        7.7 |
| `effekseer-webgl.js`    |    101.3 |     24.5 |       21.0 |
| `effekseer-webgl.wasm`  |  1,340.9 |    351.6 |      252.7 |
| `effekseer-webgpu.js`   |    107.2 |     26.4 |       22.7 |
| `effekseer-webgpu.wasm` |  2,256.2 |    601.6 |      423.0 |

WebGL은 합계 gzip 385KiB(brotli 281KiB), WebGPU는 637KiB(453KiB). 돔 효과 파일과 텍스처 4장은 178KiB다.

- 첫 로드: 효과를 고른 때부터 재생까지 WebGL 696–851ms(런타임 받기, WASM 컴파일, 컨텍스트, 효과와 텍스처), WebGPU 239–473ms. 로컬 서버라 전송 시간은 수 ms이고 대부분 WASM 컴파일·초기화다. 경기 중에 처음 받으면 한 번 끊기므로 [예열](#예열)에서 미리 받는다.

### 4. WebGPU

EffekseerForWeb의 WebGPU 백엔드는 바깥 렌더 패스에 그리는 `drawToRenderPass(pass, { colorFormat, depthFormat })`를 공개 API로 준다. Babylon 쪽에서 필요한 것은 공개되지 않은 멤버다.

| 필요한 것           | Babylon에서 얻는 곳                                                                      |
| ------------------- | ---------------------------------------------------------------------------------------- |
| 같은 `GPUDevice`    | `engine._device`                                                                         |
| 지금 패스 인코더    | `engine._getCurrentRenderPass()`                                                         |
| 패스의 색·깊이 형식 | `_currentRenderTarget`이 있으면 `_rttRenderPassWrapper`, 아니면 `_mainRenderPassWrapper` |
| 샘플 수             | `engine.currentSampleCount`                                                              |

결과:

- 런타임이 그릴 수 있는 색 형식은 `rgba8unorm`, `bgra8unorm`, 그 sRGB, `rg11b10ufloat`이고 파이프라인은 단일 샘플이다. 경기 조명(`battle-lighting.ts`)의 `DefaultRenderingPipeline`은 HDR(`rgba16float`)과 MSAA 4 버퍼에 장면을 그린다. 단독 확인 페이지([`webgpu-probe.html`](../../.playwright-mcp/effekseer/webgpu-probe.html), 무시됨)에서 `bgra8unorm` ×1은 그렸고, `rgba8unorm` ×4는 예외 없이 파이프라인 불일치 GPU 오류로 **Babylon의 명령 버퍼 전체를 무효로 만들었고**, `rgba16float`는 예외를 냈다.
- 그래서 드라이버가 그리기 전에 샘플 수와 색 형식을 보고, 맞지 않으면 그 플레이어를 끄고 다음 프레임부터 대체본을 그린다(`webgpu-fallback.png`, `stats.error = "The pass has 4 samples"`).
- 후처리와 안티에일리어싱을 끄면(`--plain`) 캔버스 패스(`bgra8unorm`, 단일 샘플)에 그리고 깊이 가림, 탐색, 비용 모두 WebGL과 같다(`webgpu-plain-barrier-25.png`, `webgpu-plain-ten-barriers.png`).
- 캔버스 컨텍스트 없이 컨텍스트를 만들면 런타임이 문서의 `#canvas`를 찾다 실패한다. 화면에 없는 `OffscreenCanvas`를 넘겨 피했다.

필요한 것: (가) EffekseerForWeb에 다중 샘플(`multisample.count`)과 `rgba16float` 파이프라인을 더하는 수정(MIT, 업스트림 기여 후보). 파이프라인은 패스 형식마다 캐시하므로 규모는 작아 보인다. (나) 그 전까지는 WebGPU에서 HDR·MSAA를 쓰는 경기는 대체본, 끈 설정에서만 효과. (다) Babylon 내부 멤버는 버전마다 바뀔 수 있어 Babylon을 올릴 때 이 경로를 확인하는 검사가 필요하다.

### 5. Unity와 Unreal

같은 `.efkefc`를 각 엔진의 공식 플러그인으로 재생한다. 빌드는 하지 않았다.

| 항목             | Unity: EffekseerForUnity                                                                                                       | Unreal: EffekseerForUE                                                                                                                      |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 배포·라이선스    | MIT. 릴리스 `EffekseerForUnity1.80.8.zip`(17.2MB, Effekseer 1.80.8 릴리스), 저장소 마지막 갱신 2026-12-02                      | MIT. 릴리스 `EffekseerForUE_1.80.8.zip`(9.75MB), `Effekseer.uplugin`의 `VersionName` 1.80.8, 마지막 커밋 2026-10-30                         |
| 엔진 버전        | 패키지로 들임. Unity 6000.6은 직접 확인하지 않음                                                                               | README의 빌드 확인은 UE 4.27–5.8. 로컬 5.9 프리뷰는 확인하지 않음(빌드 필요)                                                                |
| 에셋 들이기      | `.efkefc`를 `Assets`에 넣으면 `EffekseerEffectAsset`으로 가져온다. 텍스처·모델·재질은 상대 경로 그대로                         | 플러그인의 가져오기 팩토리가 `UEffekseerEffect` 에셋을 만든다. 경로 구조 유지                                                               |
| 재생·배치        | `EffekseerSystem.PlayEffect`, `EffekseerHandle.SetLocation`·`SetRotation`·`SetScale`                                           | `UEffekseerSystemComponent::Play`, `SetEffectPosition`·`Rotation`·`Scaling`                                                                 |
| 색조             | `SetAllColor`                                                                                                                  | `SetEffectAllColor`                                                                                                                         |
| 동적 입력·트리거 | `SetDynamicInput`, `SendTrigger`                                                                                               | `SetEffectDynamicInput`, `SendTrigger`                                                                                                      |
| 탐색             | `UpdateHandleToMoveToFrame`은 있다. `SetRandomSeed`가 C# API에 없다 → 네이티브 플러그인에 한 함수 더하는 수정                  | 컴포넌트에 `SetFrame`·`SetRandomSeed`가 없다. 바탕의 `Manager.h`에는 둘 다 있어 컴포넌트에 노출하는 수정(MIT)                               |
| 이 프로젝트에서  | `setup.ps1`이 효과 폴더를 복사하고 `stage-assets.json`에 `effekseer/<경로>`를 적는다. `UnityStage`가 `effect` 드로를 받아 재생 | `setup.ps1`이 효과를 `/Game/Effekseer`로 들이고 목록에 적는다. `RaidStageActor`가 `effect` 드로를 받아 재생. 좌표는 코어가 이미 바꾸는 규칙 |

두 엔진 모두 위 [탐색 규칙](#2-탐색) 넷을 같은 방식으로 지켜야 같은 그림이 나온다. 재질 `Time`은 엔진마다 렌더러 시간이 따로라 마찬가지로 피한다.

### 6. 에셋 라이선스

- 실험에 쓴 예제는 `effekseer/ResourceData`의 것이다. 저장소에 라이선스 파일이 없고(GitHub 라이선스 없음, README는 Autodesk FBX 안내뿐) 효과별 표기도 없다. **실험에만 쓰고 배포하지 않는다.**
- [공식 사이트의 기여 효과](https://effekseer.github.io/en/contribute.html)는 "거의 모두 CC0"이고 게임에 쓰고 고칠 수 있다(Effekseer와 기여자 표기를 바라지만 요구하지 않는다). 효과마다 라이선스를 확인하고 들인다. 옛 예제("Sample Effects (Old)")는 "Effekseer로 재생할 때 자유"라는 옛 조건이다.
- 그 밖의 공개 묶음은 드물다. CC0 묶음 하나(itch.io [`nowis-337/effekseer-animation-mz`](https://nowis-337.itch.io/effekseer-animation-mz), RPG Maker MZ용, 309kB)를 찾았고, MIT로 낸 `.efkefc` 묶음은 찾지 못했다. 유료 묶음(Dreams Circle EVFX 등)은 표기·재배포 조건이 있다.
- 현실적인 길은 **Effekseer 에디터(MIT, Windows·macOS·Linux, 1.80.8)로 직접 만드는 것**이다. CC0 기여 효과와 이미 들인 CC0 텍스처(Kenney Particle Pack, [에셋](../ASSETS.md))를 출발점으로 종류별 범용 효과를 적은 수만 만들고 매개변수로 다양하게 쓴다(아래 배치 제안).

## 1단계 권고

### 계약

실험의 모양을 그대로 정식으로 올린다(계약 3.3).

```ts
interface EffectDraw {
  kind: 'effect';
  effect: string; // EffectSpec.id
  instance: string; // 같은 재생을 프레임마다 잇는 키
  frame: number; // 시작부터 지난 1/60초. 드라이버는 정수로 내린다
  seed: number;
  position: Vec3;
  yaw: number;
  pitch?: number;
  roll?: number;
  scale?: number;
  tint?: { color: string; opacity: number }; // 곱하기 색
  inputs?: readonly [number, number?, number?, number?]; // 동적 입력 0–3 (1단계에서 더함)
  fallback: readonly PlainDraw[]; // 효과를 그리지 못하면 이것
}
```

- 능력 `Capabilities.effects: ['effekseer']`, 예열 `WarmSpec.effects`/`StageSpec.effects`의 `EffectSpec { id, files: [{ format, url, asset, scale }] }`.
- 와이어: Unity·Unreal이 구현하면 평탄 스키마에 `Effect`를 더하고 `Hello`에 형식을 알린다. 그 전에는 지금처럼 대체본만 보낸다.
- 시간 규칙을 계약 주석에 적는다: 정수 프레임, 같은 `instance`에서 `frame`이 줄거나 크게 뛰면 다시 재생, `seed`·위치는 첫 업데이트 전.

### 드라이버별 할 일

| 드라이버     | 할 일                                                                                                                                                   |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Babylon      | 실험 코드를 정리해 유지. 동적 입력 전달. WebGPU HDR·MSAA는 런타임 수정 전까지 대체본. 고정 비용(상태 복원) 줄이기 측정. Babylon 내부 멤버 검사 추가     |
| Babylon Lite | 대체본(지금 그대로). 원하면 같은 런타임을 Lite의 WebGPU 패스에 연결(형식이 맞으면)                                                                      |
| Unity        | EffekseerForUnity 도입, `SetRandomSeed` 노출 수정, `setup.ps1` 굽기, `UnityStage`의 `effect` 처리(탐색 규칙 넷)                                         |
| Unreal       | EffekseerForUE를 `engines/unreal/Plugins`에 넣고 5.9 빌드 확인, `SetFrame`·`SetRandomSeed` 노출 수정, `setup.ps1` 가져오기, `RaidStageActor`의 `effect` |

### 콘텐츠 필드

효과 목록 한 곳(아래 [매니페스트](#매니페스트))에 효과마다: `id`, `kind`, `file`(효과 폴더 기준), `frames`(길이, 반복이면 `loop`), `scale`(파일 단위 → 미터), `anchor`(바닥·중심), `inputs`(이름 → 동적 입력 번호와 범위), `tint`(곱하기 색을 받는지), `variants`(seed만인지, 트리거 번호인지), `seekable`(재질 `Time` 없음), `source`(출처·라이선스). 영웅 FX 모듈은 파일이 아니라 ID와 매개변수만 고른다.

### 예열

- 스테이지를 열 때 그 경기에 나올 수 있는 효과(편성된 영웅의 FX 모듈이 고른 ID)를 `WarmSpec.effects`로 넘긴다. 드라이버는 런타임과 효과를 그때 받고, 다 받기 전에 오는 프레임에는 대체본을 그린다.
- `loadEffect`가 끝나도 텍스처 디코딩이 남아 첫 프레임이 비는 경우가 한 번 있었다. 예열 완료를 이미지 로드까지 기다리게(또는 첫 재생을 한 프레임 미루게) 한다.

## 에셋 배치 제안

다른 검토와 합칠 수 있도록 결정할 것을 항목으로 나눴다. 가장 중요한 기준은 **재사용**이다: 효과는 영웅별이 아니라 종류별 범용 효과이고, 색·크기·방향·seed·변형·동적 입력으로 여러 영웅, 모드, 다른 게임에 쓴다.

### 세 갈래: 엔진, 에셋, 게임 규칙

| 갈래            | 자리                                                                                      | git       |
| --------------- | ----------------------------------------------------------------------------------------- | --------- |
| 엔진(런타임)    | Web: `public/vendor/effekseer-for-web/<버전>/`. Unity·Unreal: 각 엔진 프로젝트의 플러그인 | 정할 일   |
| 에셋(효과 파일) | 아래 효과 폴더 하나                                                                       | 넣지 않음 |
| 게임 규칙·선택  | 매니페스트(`src/content/`), 영웅 FX 모듈(`src/content/combat/hero-fx/`), 표현 계층        | 넣음      |

### 효과 폴더

- 원본: Google Drive의 `RUN_AND_RAID_fx/effekseer/` 한 곳. 1.5 이후 에디터는 `.efkefc`에 편집 정보까지 담아 저장하므로 원본과 실행 파일이 같은 파일이다(`.efkproj`는 옛 형식). 원본에만 있는 것은 레이어 PSD, 큰 원본 텍스처, 참고 영상이다.

```
effekseer/
  hit/        spark/spark.efkefc, slash/..., burst/...
  projectile/ bolt/..., orb/..., arrow-trail/...
  area/       ring/..., field/..., pillar/...
  aura/       barrier/..., buff/..., heal/...
  shared/     textures/, models/, materials/   (효과끼리 쓰는 텍스처·.efkmodel·.efkmat)
  _source/    psd/, reference/                 (원본만, 실행에 안 감)
  LICENSES.md (효과마다 출처·라이선스·작성자)
```

- 실행 파일(`.efkefc`, PNG, `.efkmodel`, `.efkmat`)은 같은 구조로 `public/player-assets/effekseer/`(git 무시)에 받는다. 받는 도구는 `tools/assets/`의 동기화 스크립트 하나(Drive 폴더 → 로컬, `_source` 제외)로 두고 배포 빌드도 같은 도구로 채운다.
- 효과 원본과 큰 바이너리는 Drive에만 둔다. 에셋 전용 git 저장소에는 올리지 않는다. git에는 매니페스트와 파일별 해시 목록만 둔다.

### 매니페스트

- [`src/content/effects/effects.ts`](../../src/content/effects/effects.ts)(공용 폴더, 모드 이름 없음) 하나에 ID → 파일과 위 [콘텐츠 필드](#콘텐츠-필드). ID는 `종류/이름`(`hit/spark`, `area/ring`). 형식은 [효과 모듈](#효과-모듈)의 `EffectCatalog`다.
- 영웅 FX 모듈과 모드는 ID와 매개변수만 쓴다. 표현 계층 함수(`authoredEffectDraws`)가 ID, 위치, 방향, 크기, 색조, seed(경기 이벤트 ID와 `variant`에서), 경과 프레임(이벤트 틱부터)을 `EffectDraw`로 만들고, 같은 효과 종류의 기존 코드 그리기를 `fallback`으로 붙인다.
- 검사 둘:
  - 단위 검사(항상): 영웅 FX 모듈과 모드가 부르는 모든 ID가 매니페스트에 있고, 매니페스트의 ID·파일 경로가 유일하며 `kind`가 폴더와 맞다.
  - 에셋 검사(에셋 폴더가 있을 때, 배포 빌드에서는 필수): 매니페스트의 모든 파일과 각 `.efkefc`가 참조하는 텍스처·모델·재질이 `public/player-assets/effekseer/`에 있다. `.efkefc`의 참조 경로는 파일 안의 UTF-16 문자열이라 읽을 수 있다.

### 드라이버의 ID 매핑과 굽기

- `EffectSpec.files[].asset`은 효과 폴더 기준 경로(`effekseer/hit/spark/spark.efkefc`)다. Web은 `url`로 받는다.
- Unity·Unreal의 `setup.ps1`(공용 준비 `tools/engine/stage_assets.py`)이 효과 폴더를 엔진 프로젝트로 복사·가져오기하고 `stage-assets.json`에 같은 `asset` 키를 적는다. 드라이버는 키로 엔진 에셋을 찾고, 없으면 대체본을 그린다. 렌더러 선택의 요구사항(`StageRequirements`)에는 넣지 않는다: 효과가 없어도 경기는 그릴 수 있다.

### 한 파일을 여러 곳에: 호출마다 바꿀 수 있는 것

| 매개변수       | Web(EffekseerForWeb)             | Unity               | Unreal                  | 쓰는 법                                             |
| -------------- | -------------------------------- | ------------------- | ----------------------- | --------------------------------------------------- |
| 위치·방향·크기 | `setMatrix`(또는 위치·회전·크기) | `SetLocation` 등    | `SetEffectPosition` 등  | 계약 `position`, `yaw/pitch/roll`, `scale`          |
| 색조           | `setAllColor`(0–255 곱하기)      | `SetAllColor`       | `SetEffectAllColor`     | 흰색·회색으로 만든 효과에 영웅·편 색을 곱한다       |
| seed           | `setRandomSeed`                  | 없음 → 수정         | 없음 → 수정             | 같은 효과도 매번 다른 흩어짐, 리플레이는 같게       |
| 동적 입력 0–3  | `setDynamicInput`                | `SetDynamicInput`   | `SetEffectDynamicInput` | 반경, 길이, 세기, 개수처럼 효과 안의 수식이 읽는 값 |
| 트리거 0–3     | `sendTrigger`                    | `SendTrigger`       | `SendTrigger`           | 변형(꼬리 켜기, 끝 폭발)                            |
| 목표 위치      | `setTargetLocation`              | `SetTargetLocation` | 없음(확인 필요)         | 광선·연결선의 끝                                    |

- 동적 입력은 에디터의 동적 수식(Dynamic Parameter)이 읽는 값이라 어떤 항목(생성 수, 크기, 속도, 수명 등 숫자 매개변수)에 걸 수 있는지는 효과를 만들 때 정한다. 색은 동적 입력 대신 `AllColor` 곱하기로 바꾸는 것이 세 엔진 모두에서 확실하다.
- 그래서 효과는 흰색·회색 위주로 만들고, 크기는 1m 기준, 방향은 +Z 전방(에디터의 +Z가 게임 전방이 되도록 드라이버가 Z를 뒤집는다), 반경 같은 치수는 동적 입력으로 받는다. 영웅별 차이는 매니페스트가 아니라 영웅 FX 모듈의 매개변수에 둔다.

### 코드 대체본

- `effect` 능력이 없는 드라이버(지금 Lite, Unity, Unreal)와, 효과를 아직 못 받았거나 그리지 못하는 상황(WebGPU HDR·MSAA)은 `fallback`을 그린다. 대체본은 그 효과 종류의 지금 코드 그리기(`hit-draws.ts`, `action-body-draws.ts` 등)이므로 지금 화면보다 나빠지지 않는다.
- 정보 표식(위험 범위, 사거리, 예고)은 효과에 넣지 않고 언제나 공용 드로로 따로 그린다.

## 검토 합의

X1 제안과 별도 검토 둘(Claude, Codex)이 같은 결론에 닿았다. 가장 중요한 기준은 재사용이다.

- **세 층으로 재사용한다.**
  1. 요소: 효과 파일 하나. 흰색·회색, 1m·약 1초, +Z 전방으로 만들고 색·크기·방향·seed·변형은 호출이 정한다.
  2. 조합: 요소 여러 개와 각자의 위치·지연·크기·색(예: 화염 폭발 = 충격 고리 + 섬광 + 불씨). 공용 콘텐츠에 둔다.
  3. 연결: 영웅 FX 모듈은 조합 ID와 색만 고른다.
- **새 파일은 마지막이다.** 기존 조합을 쓰고, 안 되면 호출 매개변수로 바꾸고, 그래도 실루엣·움직임·재질이 다를 때만 파일을 만든다. 영웅 고유 모양은 `signature/` 아래 모양 이름으로 둔다(`signature/void-maw`, `abyss-r`가 아니다).
- **떼어 쓸 수 있게 둔다.** 매니페스트 형식, 조합 풀기, 대체본 선택, 검사는 게임을 모르는 모듈([`packages/fx/`](#효과-모듈))로 모으고, 영웅·모드 이름은 호출하는 쪽 설정에만 둔다.
- **검사를 더한다.** 위 단위 검사에 더해, ID에 영웅 ID나 모드 이름이 없을 것, 내용(해시)이 같은 파일이 두 번 등록되지 않을 것, 쓰이지 않는 파일이 없을 것.
- **규칙은 효과로 새지 않는다.** 판정 틱·반경·지속은 `src/game`이 정하고, 효과의 길이나 끝 알림을 판정에 쓰지 않는다. 경과 프레임은 이벤트 틱에서, seed는 이벤트 ID에서 계산한다.

## 효과 모듈

합의의 첫 단계로 게임을 모르는 패키지 [`packages/fx/`](../../packages/fx/src/)(`@run-and-raid/fx`)를 두었다. 자기 파일과 엔진 코어만 가져오고(lint와 [경계 검사](../../tests/unit/architecture/engine-boundary.test.mjs)), 영웅 ID·모드 이름·게임 규칙이 없어 다른 게임으로 그대로 떼어 갈 수 있다.

| 파일         | 내용                                                                                                                                                                                                                                                       |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `catalog.ts` | 요소(`EffectElement`: ID, 종류, 길이(1/60초), 형식별 파일 `EffectFile[]`, 출처)와 조합(`EffectRecipe`: 부분마다 요소 ID, 위치 차이, 지연(1/60초), 크기, 색조). 종류는 `hit`, `projectile`, `area`, `aura`, `signature`, `shared`. 둘은 ID 공간 하나를 쓴다 |
| `play.ts`    | `effectDraws`: ID와 재생 하나(복사본 키, 경과 프레임, 위치, `yaw`·`pitch`, 크기, 색조, `variant`, 부분별 대체본)로 지금 재생 중인 부분의 `EffectDraw`. `effectLength`, `effectSpecs`(예열할 파일)                                                          |
| `check.ts`   | `checkCatalog`: 문제를 한 줄씩 돌려준다. 금지어와 부르는 ID 목록은 호출하는 쪽이 넘긴다                                                                                                                                                                    |

- 조합의 부분은 재생의 방향·크기를 따라 돌고 늘어난다. 색조는 곱한다(흰색 부분은 재생의 색 그대로). 부분의 seed는 복사본 키·`variant`·부분 번호의 정수 해시(FNV-1a)라 엔진과 기기마다 같다. 대체본은 부분 번호로 붙는다.
- 파일 단위 → 미터 크기는 요소가 아니라 파일마다 `EffectFile.scale`에 둔다. 형식마다 단위가 다를 수 있다.
- 검사: ID 중복, `종류/이름` 꼴(소문자 단어)과 종류 일치, 조합이 부르는 없는 요소, 부르는 ID 중 없는 것, 금지어(단어 단위라 `orc`는 `hit/force`에 걸리지 않는다), 두 요소가 같은 파일 주소나 에셋 이름을 등록한 것.
- 게임 쪽: 카탈로그는 [`src/content/effects/effects.ts`](../../src/content/effects/effects.ts)다. 지금은 X1 예제 요소 넷(`hit/toon-sample`, `projectile/laser-sample`, `area/ring-sample`, `aura/barrier-sample`)뿐이고 FX 실험장만 부른다. 게임 틱을 아는 곳은 [`authored-effect-draw.ts`](../../src/presentation/combat/effects/authored-effect-draw.ts) 하나다. 틱을 1/60초로 바꿔 `effectDraws`를 부르고 길이를 틱으로 돌려준다.
- [내용 검사](../../tests/content/fx-catalog.test.mjs)가 실제 카탈로그를 검사한다. 금지어는 모든 영웅 ID와 [모드 경계 검사](../../tests/unit/architecture/mode-boundary.test.mjs)의 모드 이름, 부르는 ID는 FX 실험장 목록과 `src/`의 `종류/이름` 꼴 문자열이다.
- 아직 없는 것: 콘텐츠 필드의 `anchor`·`inputs`·`variants`·`seekable`, 파일 해시 비교, 쓰이지 않는 파일 검사, 에셋 폴더 검사.

## 위험

- **WebGPU HDR·MSAA**: 런타임 수정 전에는 경기 기본 설정의 WebGPU에서 효과가 보이지 않는다. 형식이 맞지 않는 패스에 그리면 예외 없이 프레임 전체가 사라지므로 드라이버의 사전 검사를 지운다면 안 된다.
- **Babylon 내부 멤버**: WebGPU 경로가 `_device`, `_getCurrentRenderPass` 등 비공개 멤버에 기댄다. WebGL 경로도 `_gl`과 `wipeCaches`로 상태를 맞춘다.
- **반투명 순서**: 효과는 Babylon 반투명 드로 뒤에 한 덩어리로 그린다.
- **색 공간**: 효과는 HDR 선형 버퍼에 그려 톤 매핑·블룸을 같이 받는다. 에디터 미리보기(감마)와 밝기가 다르게 보일 수 있어 경기 화면에서 확인하며 만든다. `03_Hanmado01` 예제는 HDR을 전제한다고 적혀 있다.
- **탐색 규칙**: 정수 프레임, 재질 `Time` 금지, 묶음 밖 재생. 어기면 리플레이와 실시간이 달라진다.
- **첫 로드**: WebGL 런타임 385KiB(gzip)와 WASM 컴파일 0.7–0.85초. 예열을 빼먹으면 경기 중 끊긴다.
- **배포 출처**: EffekseerForWeb 1.80.8은 npm·릴리스가 없고 Actions 산출물(2027-01-28 만료)에서 받았다(약 3.9MB). 지금은 로컬 `public/vendor/`에만 있고 git에 넣지 않아서, 배포판은 언제나 대체본을 그린다. 저장소에 넣을지, CI에서 직접 빌드할지 정해야 한다.
- **예제 라이선스**: ResourceData 예제는 배포 금지. 실험 폴더(`public/player-assets/effekseer/`)를 배포 빌드에 섞지 않게 매니페스트 검사로 막는다.
- **플러그인 수정 유지**: Unity·Unreal 플러그인에 seed·탐색 노출 수정을 얹으면 버전을 올릴 때마다 다시 적용해야 한다. 업스트림에 제안한다.

## 검사

- 이 작업을 지금 브랜치 위에 얹은 깨끗한 작업본에서 `npm test` 1308개, `oxlint`, `tsc`(게임·전체), `svelte-check`, `prettier --check`, `npm run build`, `npm run audit`가 모두 통과했다.
- `npm run audit`: `bundle.babylonGzipKiB`가 0.28KiB 늘었다(한도 680). 늘어난 것은 드라이버의 연결 코드(능력, `warm`의 효과 목록, `present`의 분기, 동적 import 한 줄)이고, 런타임과 플레이어는 들어가지 않는다.
