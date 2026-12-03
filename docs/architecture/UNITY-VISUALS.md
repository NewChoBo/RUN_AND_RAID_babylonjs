# Unity 생존전 비주얼 저하 원인과 개선

2026년 12월 4일, 해머·슬라임 생존전에서 Babylon·Three·Unity의 화면을 비교했다. 모든 화면은 1280×720, 같은 카메라 공식([`survivalCameraPose`](../../src/presentation/survivors/survival-camera.ts))과 30Hz 세션을 쓴다. 각 항목은 **확인**(같은 프레임에서 측정하거나 코드·설정으로 확인)과 **추정**을 구분한다.

## 비교 방법

- **Unity Windows**: `RaidPractice.exe -raidCapture <png> -raidCaptureTicks 90`이 입력 없이(자동 평타 켬, 조준 없음) 90틱을 진행한 뒤 한 프레임을 저장한다. 웹 생존전과 같은 입력이다. `-raidLookOff materials,ground,…`로 항목을 하나씩 끈다.
- **같은 웹 세션**: Playwright의 가짜 시계로 렌더 루프를 진행해 해머 생존전에 들어가고, 설정을 열어 경기를 멈춘 상태에서 Three → Unity Web으로 바꿔 같은 상태를 저장했다. 렌더러를 바꾸는 순간에는 같은 틱의 프레임을 한 번 그린다. Babylon은 가짜 시계에서 정지 중 다시 그리지 않아 멈추기 직전 프레임을 썼다.
- **변경 전**: 기준 커밋의 Windows 빌드를 보관해 3초 실행 후 창을 캡처했다. 변경 전 빌드는 캡처 모드가 없어 틱이 정확히 맞지 않는다.
- 페이지 URL의 `?raidLookOff=`도 Unity Web에 같은 항목 끄기를 전달한다.

![변경 전, 변경 후 빌드에서 모든 개선을 끈 화면, 변경 후](../images/engine/unity-windows-before-after.jpg)

![같은 세션의 Babylon, Three, Unity Web](../images/engine/renderers-same-session.jpg)

![같은 세션의 캐릭터 영역](../images/engine/renderers-same-session-crop.jpg)

## 원인별 결과

지면 표본은 화면 중앙 오른쪽(760–900, 420–480)의 평균 sRGB다. Babylon은 `(102, 93, 48)`, Three는 `(86, 77, 34)`이다.

| 원인                | 변경 전                                                                                              | 변경 후                                                                                                                                                                             | Windows                                              | Web                                   |
| ------------------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------- |
| 지면 텍스처         | 없음. 정점 색과 사인 무늬만 사용                                                                     | 웹과 같은 `rock_pitted_mossy_diff_1k`를 5m 반복. Unity가 WebP를 가져오지 못해 `setup.ps1`이 Pillow로 PNG 변환                                                                       | 확인: 끄면 `(163, 180, 114)`, 켜면 `(128, 113, 48)`  | 확인: 같은 프레임 값이 Windows와 같음 |
| 모델 재질 교체      | `PracticeSurface`가 glTF 재질을 고정 광원 셰이더로 교체. 기본색 텍스처만 남고 PBR·환경광·그림자 없음 | glTFast 기본 파이프라인 재질(`glTF/PbrMetallicRoughness`)을 유지. 피격 색은 `MaterialPropertyBlock`으로 곱함                                                                        | 확인                                                 | 확인                                  |
| 조명                | Unity 광원 없음. 셰이더 안의 고정 방향 `(-0.45, 0.8, -0.3)`                                          | 공용 프로필의 해·반구 채움·림을 [`battleLightingLevels`](../../src/presentation/rendering/battle-lighting-levels.ts)로 적용. 지면은 Babylon StandardMaterial처럼 감마 공간에서 합산 | 확인: 끄면 `(92, 79, 34)`                            | 확인                                  |
| 접촉 그림자·그림자  | 없음                                                                                                 | 해 그림자(부드러움, 강도 0.8 = Babylon darkness 0.2, 40m, 매우 높음, 캐스케이드 1). 그림자를 끄면 발밑 원형 그림자                                                                  | 확인                                                 | 확인                                  |
| 색 공간             | Gamma(`m_ActiveColorSpace: 0`)                                                                       | Linear. `PracticeProject.Prepare`가 설정한다. Babylon PBR과 Three도 선형 공간에서 조명한다.                                                                                         | 확인                                                 | 확인(WebGL2)                          |
| 톤매핑·색 보정      | 없음                                                                                                 | [`PracticeGrade`](../../engines/unity/Assets/Scripts/PracticeGrade.cs): 노출·대비·채도·비네트, 강도 중간·강함에서 ACES                                                              | 확인: 기본 강도(약함)에서 영향 작음 `(127, 112, 51)` | 확인                                  |
| 법선                | GLB의 `NORMAL` 사용, 법선 맵 없음                                                                    | 변화 없음. 원인 아님                                                                                                                                                                | 확인(GLB 구조)                                       | —                                     |
| 애니메이션 혼합     | 전신 클립 하나만 샘플링, 전환 없음                                                                   | 공용 [`LayeredPoseResolver`](../../src/presentation/actors/layered-pose.ts)의 하체 레이어·발 고정·0.1초 전환을 Legacy Animation 레이어로 적용                                       | 확인(에디터 검사 `layeredLegs=True`)                 | 확인                                  |
| 위치 보간           | 네이티브는 30Hz 틱 위치를 그대로 그림                                                                | 틱 사이 `subtick` 보간과 실시간 클립 시계를 공용 프레임으로 계산                                                                                                                    | 확인(코드)                                           | 웹 화면의 보간을 그대로 사용          |
| 해상도·안티앨리어싱 | Web은 MSAA 없음(WebGL 기본 품질 High의 설정), Windows는 Ultra의 2×                                   | MSAA 4×. Web은 `battlePixelRatio`로 장치 배율을 정함                                                                                                                                | 확인                                                 | 확인                                  |
| 파티클·블룸         | 없음                                                                                                 | 미구현. 기본 강도의 Babylon 블룸 가중치는 0.024로 작다. 스킬 FX는 Babylon·Three만 그린다.                                                                                           | —                                                    | —                                     |

![Unity Windows 90틱, 항목별로 끈 화면](../images/engine/unity-cause-ablation.jpg)

영향이 큰 순서는 지면 텍스처 > 조명 > 모델 재질 > 그림자 > 혼합·보간 > MSAA > 색 보정이다. 지면이 화면 대부분을 차지하므로 텍스처와 조명이 전체 인상을 결정했다. 캐릭터는 재질과 그림자에서 차이가 컸다.

### 남은 차이

- **지면 밝기**: Unity 지면이 Babylon보다 R·G가 약 20–25% 밝고 B는 같다. Three는 Babylon보다 약 15% 어둡다. Babylon과 같은 감마 합산을 쓰므로 조명 세기 차이는 아니다. 추정 원인은 Babylon 이미지 처리(색 곡선·비네트)의 채널별 효과이며, 확인하지 않았다. 측정 값으로 임의 보정하지 않았다.
- **무기 방향**: 같은 세션의 같은 프레임에서 Unity 해머 머리의 방향이 Three와 다른 틱이 있다. 레이어를 끄면 달라진다(아래 그림 위: 레이어, 아래: 전신). Legacy Animation의 레이어 가중치나 `Bip001` 루트 처리 차이로 추정하며, 틱별 뼈 회전 비교가 남아 있다. `raidLookOff=blend`로 전신 재생과 비교할 수 있다.
- **체력 막대 구간선**: Unity는 체력·보호막 비율만 그린다.
- **프레임 지연**: Unity Web은 페이지의 rAF에서 `SendMessage`로 받은 프레임을 다음 Unity 루프에서 그린다. 한 프레임 지연 여부는 실제 브라우저에서 측정하지 않았다.

![레이어 적용과 전신 재생의 틱별 비교](../images/engine/unity-layer-sequence.jpg)

## Blender 내보내기 비교

[`unity_model_check.py`](../../tools/assets/unity_model_check.py)로 런타임 GLB, Blender FBX 내보내기, 로컬 원본 FBX를 비교했다. 원본 FBX는 저장소에 없는 로컬 자료이며 결과물은 `.asset-work/unity-export/`에만 둔다.

```powershell
uv run --no-project --python 3.13 --with bpy==5.3.0 python tools/assets/unity_model_check.py public/assets/raid/characters/hammer/models/hammer-default.glb --source asset-sources/baked-fbx/hammer/hammer-default-scene.fbx
```

| 경로                                                                                 | 크기    | 뼈  | 정점(가중치)  | 텍스처            | 클립                                                       |
| ------------------------------------------------------------------------------------ | ------- | --- | ------------- | ----------------- | ---------------------------------------------------------- |
| 런타임 GLB, glTFast가 직접 가져옴                                                    | 1.03 MB | 58  | 1,407 (1,365) | 512×512 1장       | 10개, 이름 그대로                                          |
| Blender FBX(Unity용: 미터, Y 위, −Z 전방, 리프 뼈 없음, 전 액션 베이크, 텍스처 포함) | 3.64 MB | 58  | 1,407 (1,365) | 512×512 2장(중복) | 10개, `Bip001.033\|…\|basic`처럼 이름이 바뀌고 1프레임부터 |
| 원본 FBX(로컬)                                                                       | 2.27 MB | 58  | 1,049 (1,049) | 512×512           | 181프레임 Take 1개(게임 클립으로 분할 전)                  |

GLB가 원본의 뼈·가중치·텍스처 해상도를 그대로 보존하고, 원본에 더 높은 해상도 텍스처가 없다. Blender FBX는 품질 이득 없이 3.5배 커지고 클립 이름 매핑이 추가로 필요하다. 따라서 새 Unity 전용 에셋을 만들지 않았다. 품질 차이는 에셋이 아니라 재질 교체·조명·지면·색 공간에서 나왔다.

## 패키지와 성능

| 산출물        | 변경 전                           | 변경 후                                                 |
| ------------- | --------------------------------- | ------------------------------------------------------- |
| Unity Web     | 23 MB(data 5.44 MB, wasm 17.4 MB) | 24 MB(data 6.21 MB, wasm 17.7 MB). 지면 텍스처가 대부분 |
| Unity Windows | 98 MB                             | 99 MB                                                   |

프레임 시간은 측정하지 않았다. 추가된 비용은 해 그림자 1장(캐스케이드 1), MSAA 4×, 전체 화면 색 보정 1패스, 프레임마다 JSON 약 2 KB 파싱이다. 저사양 Web 기기에서는 그림자와 MSAA를 그래픽 품질에 연결하는 작업이 남아 있다.
