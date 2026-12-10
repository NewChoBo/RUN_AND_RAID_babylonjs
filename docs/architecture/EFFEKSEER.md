# Effekseer 이전 설계

지금 코드로 그리는 전투 FX를 [Effekseer](https://github.com/effekseer/Effekseer)(MIT) 효과 파일로 한 효과씩 바꾸기 위한 설계다. 효과 파일 하나를 웹(Babylon)·Unity·Unreal이 각자의 Effekseer 런타임으로 같이 재생한다. [정리 계획](CLEANUP-PLAN.md#방향-결정)에서 Effekseer는 결정 후보이고, 이 문서의 0단계가 그 계획의 X1 실험이다. 효과가 무엇을 전해야 하는지는 그대로 [FX 표준](FX.md)을 따른다.

## 역할 나누기

| 바꾸는 것                                                                                         | 코드에 남기는 것                                                                                     |
| ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 연출. 피격 섬광과 폭발, 투사체의 본체와 꼬리, 장판과 지속 효과의 질감, 시전 기운, 상시 기운, 잔흔 | 정보를 전하는 표시. 범위 원·부채꼴·예고 원, 조준선과 레티클, 체력바, 팀 고리, 상태 문양, 발밑 그림자 |

정보 표시는 크기가 판정과 정확히 같아야 하고 엔진마다 같은 모양이어야 하므로 계약의 프리미티브(`ring`, `sector`, `polyline` 등)로 남긴다. 무기 잔상(`weaponTrail`)은 뼈를 따라가야 하므로 0~3단계에서는 코드에 두고, 리본을 매 프레임 `SetMatrix`로 옮기는 방식은 4단계에서 따로 잰다.

## 계약

새 프리미티브를 만들지 않고 계약 `1.0`의 `custom` 그리기를 쓴다. `params`는 JSON이라 브리지를 건너므로 Unity·Unreal 드라이버도 같은 값을 받는다. 키를 등록하지 않은 드라이버, 효과 파일을 아직 불러오지 못했거나 실패한 드라이버, FX 강도 `off`는 `fallback`의 지금 코드 그리기를 그린다.

```ts
// CustomDraw { kind: 'custom', key: 'effekseer', params, fallback }
interface EffekseerParams {
  effect: string; // 효과 목록의 id. URL이 아니다
  instance: string; // 경기 안에서 이 재생 하나를 가리키는 키(이벤트 id와 대상)
  frame: number; // 시작부터 흐른 60fps 프레임. 소수 가능
  seed: number; // instance에서 만든 난수 시드
  position: Vec3; // 게임 좌표(+X 오른쪽, +Y 위, +Z 전방, 미터)
  yaw: number;
  pitch?: number;
  roll?: number;
  scale?: number;
  color?: { color: string; opacity: number }; // sRGB hex. SetAllColor로 곱한다
  target?: Vec3; // 유도·연결 효과의 목표 지점
}
```

- **프레임은 표현 계층이 정한다.** 프레임은 늘 전체 스냅샷이다([엔진 구조](ENGINE.md)). 표현 계층이 경기 틱과 틱 사이 보간으로 `frame`을 계산하고, 드라이버는 그 프레임을 맞춘다. 드라이버는 처음 보는 `instance`를 재생하고 `SetRandomSeed(seed)` 뒤 `SetFrame(frame)`한다. 이어지는 `instance`는 직전 프레임과의 차이가 0~2프레임이면 그만큼 `UpdateHandle`하고, 그 밖(일시정지 해제, 리플레이 탐색, 되감기)이면 `SetFrame`한다. 프레임에서 빠진 `instance`는 `StopRoot`한다. 여운을 남길 효과는 표현 계층이 수명 끝까지 내보낸다.
- **같은 리플레이는 같은 모양.** 시드를 `instance`에서 만들어 리플레이와 다른 클라이언트에서도 같은 효과가 나온다.
- **승격.** 두 엔진에서 안정되면 계약 `1.x`에 `effect` 프리미티브로 올린다. 그때까지 키 이름과 `params`가 계약이다.

## 콘텐츠 설정

- **효과 목록.** `src/content/combat/effekseer-effects.ts`가 효과 id마다 파일 경로, 불러올 때의 배율, 길이(프레임), 출처를 적는다. 영웅 설정은 id만 쓴다.
- **영웅 설정.** [영웅 FX 설정](../../src/content/combat/hero-fx/types.ts)의 효과 스타일에 선택 필드 `effekseer`(`effect`, `scale`, `tint: 'hero' | 'team' | 색`, `speed`)를 더한다. 값이 있으면 [`combatEffectDraws`](../../src/presentation/combat/effects/combat-effect-draws.ts)가 그 효과를 `custom` `effekseer`로 내고 지금 그리기를 `fallback`에 넣는다. 공용 코드는 영웅 id로 분기하지 않는다.
- **미리 준비.** [`combatFxPreload`](../../src/presentation/combat/effects/fx-preload.ts)가 지금 `texture`를 모으는 것처럼 출전 영웅 설정의 `effekseer.effect`를 모은다. 경기 로딩 화면의 준비 단계에 효과 준비를 넣는다. 발렛 Q 착탄광의 `contactLight.texture`(불러오기 전과 실패 시 `pattern`으로 그림)와 같은 방식이다.

## 엔진별 구현

엔진 API는 각 드라이버와 어댑터 안에서만 쓴다([AGENTS.md](../../AGENTS.md#게임과-렌더러-경계)).

| 엔진           | 런타임                                                              | 연결                                                                                                                                                                                                                                          | 0단계에서 확인할 것                                           |
| -------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Babylon WebGL  | EffekseerForWeb WebGL 백엔드                                        | Babylon 엔진의 WebGL2 컨텍스트를 `graphicsContext`로 넘긴다. 장면을 그린 뒤 카메라의 투영·뷰 행렬을 넘기고 `draw()`, 이어서 Babylon 상태 캐시를 비운다. Babylon은 왼손 좌표, Effekseer 기본은 오른손 좌표라 Z를 뒤집는 행렬을 어댑터가 곱한다 | 깊이 가림, Babylon 반투명 메시와의 순서, 상태 복원            |
| Babylon WebGPU | EffekseerForWeb WebGPU 백엔드                                       | Babylon의 `GPUDevice`를 넘기고 장면 렌더 패스에 `drawToRenderPass(encoder)`로 그린다. Babylon의 현재 렌더 패스는 공개 API가 아니다                                                                                                            | 렌더 패스 접근 방법. 안 되면 WebGPU에서는 `fallback`을 그린다 |
| Unity          | [EffekseerForUnity](https://github.com/effekseer/EffekseerForUnity) | C# 드라이버가 같은 `params`를 읽는다. Unity 드라이버 전환([엔진 로드맵](ENGINE-ROADMAP.md#unity-드라이버-전환-호스트-실험-뒤)) 뒤                                                                                                             | 같은 효과 파일, 같은 프레임의 모양                            |
| Unreal         | [EffekseerForUE](https://github.com/effekseer/EffekseerForUE)       | X2 결과를 본 뒤                                                                                                                                                                                                                               | —                                                             |

웹 런타임의 공개 API는 [EffekseerForWeb 설계](https://github.com/effekseer/EffekseerForWeb/blob/main/docs/Design_en.md)에 있다. 이 설계가 쓰는 것은 `loadEffect`, `play`, `SetRandomSeed`, `SetFrame`, `updateHandle`, `SetLocation`·`SetRotation`·`SetScale`, `SetAllColor`, `SetTargetLocation`, `stopRoot`, `setProjectionMatrix`·`setCameraMatrix`, `draw`·`drawToRenderPass`, `getUpdateTime`·`getDrawTime`이다.

## 런타임과 효과 파일

- **런타임.** EffekseerForWeb 1.80.8(2026-10-30). npm 패키지와 GitHub 릴리스가 없고, 저장소의 빌드 산출물(약 90일 뒤 만료)로만 받을 수 있다. 받은 묶음을 에셋 드라이브에 보관하고 해시를 [에셋 잠금](../../tools/assets/asset-lock.json)처럼 고정한 뒤, 준비 스크립트가 `public/vendor/effekseer/`(git 제외)로 연결한다. 크기는 `effekseer.js` 47KB, WebGL `.js` 104KB와 `.wasm` 1.37MB, WebGPU `.wasm` 2.3MB다. 출전 영웅 설정에 Effekseer 효과가 있을 때만 불러온다.
- **효과 파일.** `.efkefc`와 텍스처·모델·재질은 에셋 저장소와 드라이브에서 관리하고, 패키징 단계가 `player-assets`로 복사한다. 출처와 라이선스는 [에셋 출처](../assets/ASSETS.md)에 적는다. 런타임 묶음에 든 공식 예제 효과는 라이선스를 확인하지 않았으므로 0단계 실험에만 쓴다.
- **제작.** 효과는 Effekseer 에디터(데스크톱 GUI)로 만든다. 텍스처는 이미 쓰는 Kenney Particle Pack(CC0)을 우선 쓴다.

## 단계

| 단계 | 일                                                                                                                                                | 통과 기준                                                                                                                              |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| 0    | X1 실험. FX 실험장에서 예제 효과 하나를 Babylon WebGL에 띄운다. WebGPU 연결을 시도한다                                                            | 깊이 가림과 반투명 순서가 맞다. `SetFrame` 탐색이 처음부터 재생한 모양과 같다. 효과 10개 동시 재생의 프레임 비용과 첫 로딩 시간을 잰다 |
| 1    | 경로. `custom` `effekseer` 계약, 효과 목록, 영웅 설정 필드, 미리 준비, Babylon 드라이버. 공용 드로우 경로에만 붙인다                              | 효과 파일이 없거나 실패하거나 FX가 `off`이면 지금 화면과 같다. 리플레이 탐색에서 모양이 같다                                           |
| 2    | 첫 효과. 플레어 화염 폭발 하나를 바꾸고, FX 실험장에서 원작·코드·Effekseer를 나란히 비교한다                                                      | [FX 표준](FX.md#7-검증)과 같은 틱 캡처 비교                                                                                            |
| 3    | 범주별 교체. 피격 섬광과 폭발 → 투사체 본체와 꼬리 → 장판과 지속 효과 → 시전 기운과 상시 기운                                                     | 범주마다 마차전·생존전·연습·데스매치와 좁은 화면을 함께 본다                                                                           |
| 4    | 정리. 바꾼 효과의 코드 그리기는 `fallback`으로 남긴다. Effekseer가 없는 엔진과 낮은 그래픽 설정이 쓰므로 지우지 않는다. 무기 잔상 리본을 시험한다 | —                                                                                                                                      |

Babylon 전용 효과(`src/platform/browser/babylon/effects/`)에는 Effekseer를 붙이지 않는다. 그렇게 하면 같은 효과가 세 벌이 된다. Babylon 전용 효과를 공용 그리기로 옮기는 정리 단계 C2를 1단계와 함께 진행하고, 옮긴 효과부터 Effekseer로 바꾼다.

## 정할 것

- 런타임 묶음을 드라이브에 둘지, MIT 코드이므로 이 저장소에 커밋할지
- 효과를 누가 어떤 출처로 만들지(직접 제작, CC0 효과 팩, 유료 팩)
- 첫 효과(위 표는 플레어 화염 폭발로 가정)
