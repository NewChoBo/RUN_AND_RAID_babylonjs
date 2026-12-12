# Unity 드라이버와 연습 씬

Unity 6000.6.0f1에서 기존 Svelte 앱의 로비와 HUD를 사용한다. Windows는 WebView2로 로컬 UI 번들을 열고, 웹은 브라우저 페이지에서 Unity WebGL을 로드한다. 두 경로 모두 페이지가 [공용 TypeScript 세션](../../src/game/session/practice-session.ts), 입력과 HUD를 맡고, [Unity 스테이지 드라이버](../../src/platform/browser/unity/stage-driver.ts)가 Babylon과 같은 `StageSpec`과 `Frame`을 [전송 스키마](../../packages/engine-core/src/contract/wire.ts)의 JSON으로 보낸다. Unity는 이 메시지(`Stage`, `Models`, `Warm`, `Frame`, `Options`)를 받아 그리고 `Hello`, `Report`, 물어본 뼈의 `Poses`로 답한다. Unity 에디터, 독립 WebGL 연습 씬, 화면 캡처 모드는 PuerTS QuickJS로 같은 세션을 실행하고 [같은 메시지](practice-bridge.ts)를 만든다. [엔진 구조](../../docs/architecture/ENGINE.md)

저장소 루트에서 웹 개발 의존성을 설치한 뒤 PowerShell로 준비한다.

```powershell
npm ci
./engines/unity/setup.ps1
```

스크립트는 PuerTS Core와 QuickJS를 프로젝트 내부에 가져오고, [굽기 스크립트](bake-assets.py)(uv와 Pillow 사용)로 `public/assets`의 모든 GLB와 이미지(메뉴 그림 폴더 제외)를 `Assets/Resources/StageAssets/<public 아래 경로>`로 굽는다. Unity가 가져오지 못하는 WebP는 PNG로 바꾸고, GLB가 옆 폴더에서 부르는 이미지와 `EXT_texture_webp` 이미지는 PNG로 GLB 안에 넣는다. 실은 파일 목록은 `stage-assets.json`으로 `Assets/StreamingAssets/`에 써서 빌드와 함께 나가고, 페이지가 이 목록으로 장면이 부르는 파일이 모두 있는지 본다. 바뀐 파일만 다시 쓰고 사라진 파일은 지운다. 이어서 TS 번들을 만들고 Unity 에디터가 계약 경로를 검사한다: 세션의 `Stage`를 불러와 해머와 슬라임의 클립과 해머 무기 날 측정을 확인하고, `Warm`으로 이미지를 불러오고, 150틱 동안 이동·점프·양방향 피격을 확인하며 매 틱의 `Frame`을 예외 없이 그리고 `Poses`를 세션에 돌려주어 무기 궤적이 그려지는지 본다. 모든 영웅 모델과 포탑이 대체 원기둥 없이 클립·무기 날·조준 부위·금속 마스크 재질을 갖췄는지 보고, [적합성 장면](../../packages/engine-core/src/testing/conformance.ts)에 글자·궤적·안개·무늬 껍질을 더한 프레임에서 열두 드로 종류가 모두 그려지는지 본다. 끝으로 모드마다 장면 빌더가 만든 스테이지(연습장, 생존전 런, 중세 마을과 그 3인칭 시점, 마차전 협곡, 팀 데스매치 안뜰)를 불러 모든 모델이 원기둥 없이 들어오는지 보고 첫 프레임을 그려 노드·드로·인스턴스 수를 출력한다. 금속 마스크를 켠 glTF 셰이더 변형이 플레이어 빌드에서 빠지지 않도록 `Assets/Resources/StageVariants/`에 그 변형을 쓰는 재질을 만들고, 안개와 GPU 인스턴싱 변형은 그래픽 설정에서 남긴다. 통과하면 `Raid Unity practice PASS`를 출력한다. 색 공간은 Linear로 설정한다. 기본 위치 외에 에디터를 설치했다면 `-Editor`로 `Unity.exe` 경로를 넘긴다. 이미 다운로드한 배포 압축본을 사용하려면 `-PackageDirectory`를 넘긴다. 코어를 변경한 뒤에는 스크립트를 다시 실행해 Unity용 번들을 갱신한다.

Windows에서 처음 의존성을 설치할 때 Package Manager가 `EPERM`으로 실패하면, 저장소 루트를 빈 드라이브 문자에 `subst R: (Get-Location).Path`로 매핑하고 `Set-Location R:\`에서 다시 실행한다.

Unity Hub에서 `engines/unity`를 열고 `Assets/Scenes/Practice.unity`의 Play를 누른다. 이동은 WASD 또는 방향키, 점프는 Space, 스킬은 1–4다. 마우스는 조준과 수동 평타에 쓰며 Tab으로 자동 평타를 전환한다.

```powershell
./engines/unity/setup.ps1 -BuildWindows
./engines/unity/Builds/Windows/RaidPractice.exe
```

Windows 빌드에는 Visual Studio의 C++ 데스크톱 워크로드와 Windows SDK가 필요하며, 실행에는 Microsoft Edge WebView2 Runtime이 필요하다. **게임 시작 → 실험실 → 뱀서류 생존전 → 연습장 → 영웅**에서 Unity로 플레이한다. 설정과 로비 복귀는 웹과 같은 UI를 쓴다. UI만 바꾼 경우 실행 파일을 닫고 저장소 루트에서 `npm run build:unity-ui`를 실행하면 패키지의 `StreamingAssets/Ui`만 갱신된다.

웹은 Unity Hub에서 같은 버전의 Web Build Support를 설치하고 아래 명령을 저장소 루트에서 실행한다.

```powershell
./engines/unity/setup.ps1 -BuildWeb
python -m http.server 8096 --bind 127.0.0.1 --directory engines/unity/Builds/Web
```

브라우저에서 `http://127.0.0.1:8096/`를 열어 같은 연습장을 실행한다. 웹 앱에서는 프로젝트 루트의 `npm run dev`가 이 빌드를 `/unity/survival/`로 제공하며(배포 빌드는 `Build/`와 `StreamingAssets/stage-assets.json`을 복사한다), 설정 → 그래픽 → 렌더러에서 Unity를 선택한다. 로컬 Python 서버에서 그대로 로드할 수 있도록 웹 빌드 압축을 끈다. [Unity 웹 빌드 서버 설정](https://docs.unity.com/en-us/engine/6000.0/manual/platform-specific/webgl/building-distribution/deploying)

비교용 고정 화면은 `RaidPractice.exe -screen-width 1280 -screen-height 720 -screen-fullscreen 0 -raidCapture shot.png -raidCaptureTicks 90`으로 저장한다. `-raidLookOff ground,lights,shadows,grade,blend,msaa`(또는 `all`)는 화면 항목을 하나씩 끈다. 웹에서는 페이지 URL의 `?raidLookOff=`나 `RenderOptions.debug`가 같은 역할을 한다.

Unity는 모든 모드(마차전, 생존전, TPS, 맵 테스트 플레이)를 그린다. 렌더러 선택에는 모드 목록이 없다: 모드 호스트가 [공용 선택](../../src/platform/browser/rendering/battle-renderer.ts)에 장면이 부르는 파일과 포즈 레이어 요구만 넘기고, [Unity의 가능 여부](../../src/platform/browser/unity/stage-availability.ts)는 Windows 셸이나 웹 빌드가 있고 그 파일이 모두 `stage-assets.json`에 있는지로 정한다. 플레이어가 직접 넣은 모델처럼 목록에 없는 파일을 부르는 장면은 Babylon으로 그린다. Windows 패키지에도 Babylon이 포함된다. 설정 → 그래픽에서 선택한 렌더러는 다음 실행에도 유지된다. 스테이지는 구운 파일에 없는 주소의 모델을 회색 원기둥으로 그린다. Windows 터치 입력은 별도 검증 대상이다.

## 스테이지

| 파일                      | 역할                                                                                                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `StageHost.cs`            | 씬의 `Stage host` 오브젝트. 페이지·데스크톱·에디터 세션의 메시지를 받아 스테이지에 넘긴다                                                                    |
| `UnityStage.cs`           | 카메라, 렌즈, 빛과 단계, 그림자, 안개, 색 보정, 노드와 드로를 프레임마다 적용한다                                                                            |
| `StageAssets.cs`          | 주소(`ModelSpec.url`, `TextureSpec.url`, 바닥 `textureUrl`)로 구운 파일을 찾고, 실은 파일 목록을 읽는다                                                      |
| `StageAim.cs`             | 부위 조준. 부위를 받침 축에 걸고 `Quaternion.LookRotation`으로 좌우, 이어 위아래로 돌린다                                                                    |
| `StageFinish.cs`          | 마감(`ModelSpec.finish`): 영웅 마감의 광택 거칠기와 금속 마스크, 돌 재질 마감 `surfaces.classic`의 `StageLit` 재질                                           |
| `StageImages.cs`          | 잉크가 부르는 그림 입자 이미지                                                                                                                               |
| `StageGrade.cs`           | 색 보정, 블룸, 비네트(`OnRenderImage`)                                                                                                                       |
| `StageStatics.cs`         | 지면(정점 색, 높이, 텍스처)과 GPU 인스턴싱으로 그리는 바위·블록                                                                                              |
| `StageDraws.cs`           | 열두 드로 종류의 풀. 쓰지 않은 항목은 프레임 끝에 숨긴다                                                                                                     |
| `StageMeshes.cs`          | 계약의 기본 도형(Babylon Lite의 `geometry.ts`와 같은 치수)과 리본·띠·부채꼴 메시                                                                             |
| `StageMasks.cs`           | 빛 무늬, 붓 결, 보호막 무늬, 체력 막대를 코어의 화가와 같은 식으로 굽는다                                                                                    |
| `Resources/Stage*.shader` | 빛을 받는 표면(`StageLit`), 무광 잉크(`StageInk`), 껍질(`StageShell`), 궤적(`StageTrail`), 흐려지고 번쩍이는 모델(`StageBody`), 색 보정과 블룸(`StageGrade`) |

포즈 레이어는 레거시 `Animation`의 상태를 클립·뼈 영역·쓰임마다 하나씩 두고, Babylon Lite의 `poseSamples`처럼 위 레이어가 덮은 만큼 아래 레이어의 가중치를 줄여 샘플한다. `Ink.add`는 더하기 혼합으로, 나머지 잉크는 알파 혼합으로 그린다. `Ink.texture`는 `Warm`·`Stage`가 나열한 이미지를 쓰고(밝기 마스크는 밝기를 빛의 양으로, 알파 이미지는 그림 그대로), 없는 이미지(침묵 아이콘 SVG)는 `pattern`으로 그린다.

엔진 기능을 먼저 쓴다. 뼈에 붙는 모양은 뼈 `Transform` 아래에 붙이고 뼈 공간 오프셋을 둔다. 무기 날과 `Poses`의 축은 뼈의 `TransformPoint`·`TransformVector`로 옮긴다. glTFast가 노드를 X축으로 뒤집어 들여오므로 계약의 뼈 공간(glTF 노드 공간)은 X를 뒤집어 Unity 뼈 공간에 놓는다. 부위 조준은 `Quaternion.LookRotation`(받침의 위쪽 축)으로 좌우 뒤 위아래 순서를 맞춘다. 그림자, 안티에일리어싱(MSAA), 윤곽광은 Unity의 빛과 품질 설정이다. 직접 쓴 코드는 엔진에 없는 것만 맡는다: 무기 날 측정(뼈에만 묶인 정점을 바인드 포즈로 옮겨 날 끝과 안쪽 점을 고른다)과 부위의 앞면 중심(정점을 읽는다), 계약이 행마다 주는 궤적 띠(`TrailRenderer`는 움직임으로 띠를 만들어 행·투명도·`along`을 받지 못하므로 메시로 그린다), 블룸과 비네트(빌트인 파이프라인에는 후처리 패키지 없이 블룸이 없어 `OnRenderImage`로 그린다), 투명도·`flash`·텍스처 이동(glTF 셰이더의 혼합·텍스처 변환 변형은 플레이어 빌드에서 빠질 수 있어, 그 노드는 `StageBody` 재질로 바꿔 그린다). 영웅 마감은 `ModelSpec.finish`의 값만 읽어 광택 거칠기와 금속 마스크를 적용한다. 대체 모델이 드는 장비(`ModelSpec.parts`)는 기본 도형을 뼈 `Transform` 아래에 `StageLit` 재질로 걸고, 금속 부품은 금속 설정을 따라 반사광 색과 세기를 바꾼다(반사 금속의 환경 반사는 없다). 망토 색(`ModelSpec.paints`)은 이름이 맞는 렌더러의 재질을 바꾼다. 노드 크기(`NodeFrame.scale`)는 노드의 `localScale`이다. 돌 재질 마감(`surfaces.classic`)은 Babylon이 PBR 재질을 Standard 재질로 바꾸듯 빛을 받는 glTF 재질을 `StageLit`로 바꾼다: 색·법선 이미지와 정점 색을 그대로 쓰고, 무광(거칠기 0.9 이상)이면 옅은 회색, 아니면 색에 `sheen`을 곱한 태양 반사광을 더한다. 법선 이미지는 접선 없이 화면 미분으로 표면에 놓고, 돌 질감 설정(`surfaceRelief`)이 그 세기를 정한다. 반복 정적은 `Graphics.RenderMeshInstanced`로 Unity가 그리는 매 프레임에 묶음마다 한 번(1023개씩) 그린다.

`Assets/Scripts/StageContract.cs`는 [엔진 계약의 전송 스키마](../../packages/engine-core/src/contract/wire.ts)에서 생성한 파일이므로 직접 고치지 않는다. 스키마를 바꾼 뒤 저장소 루트에서 `node --experimental-strip-types tools/engine/unity-contract.mjs`로 다시 만든다. `npm test`가 저장소의 파일과 생성 결과를 대조한다. [엔진 드라이버](../../docs/architecture/ENGINE.md#드라이버)
