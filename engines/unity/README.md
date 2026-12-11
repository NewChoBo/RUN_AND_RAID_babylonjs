# Unity 드라이버와 연습 씬

Unity 6000.6.0f1에서 기존 Svelte 앱의 로비와 HUD를 사용한다. Windows는 WebView2로 로컬 UI 번들을 열고, 웹은 브라우저 페이지에서 Unity WebGL을 로드한다. 두 경로 모두 페이지가 [공용 TypeScript 세션](../../src/game/session/practice-session.ts), 입력과 HUD를 맡고, [Unity 스테이지 드라이버](../../src/platform/browser/unity/stage-driver.ts)가 Babylon과 같은 `StageSpec`과 `Frame`을 [전송 스키마](../../packages/engine-core/src/contract/wire.ts)의 JSON으로 보낸다. Unity는 이 메시지(`Stage`, `Models`, `Warm`, `Frame`, `Options`)를 받아 그리고 `Hello`, `Report`, 물어본 뼈의 `Poses`로 답한다. Unity 에디터, 독립 WebGL 연습 씬, 화면 캡처 모드는 PuerTS QuickJS로 같은 세션을 실행하고 [같은 메시지](practice-bridge.ts)를 만든다. [엔진 구조](../../docs/architecture/ENGINE.md)

저장소 루트에서 웹 개발 의존성을 설치한 뒤 PowerShell로 준비한다.

```powershell
npm ci
./engines/unity/setup.ps1
```

스크립트는 PuerTS Core와 QuickJS를 프로젝트 내부에 가져오고, 모든 영웅의 기본 의상 모델(없으면 대체 모델)과 기본 호프의 포탑, 슬라임을 `Assets/Resources/StageModels/<에셋 이름>.glb`로, 그림 입자 PNG와 영웅 금속 마스크(ORM)를 `Assets/Resources/StageImages/`로 복사하고, 웹 지면 텍스처를 `Assets/Resources/StageTextures/ground.png`로 변환(uv와 Pillow 사용)하고, TS 번들을 만든다. 이어서 Unity 에디터가 계약 경로를 검사한다: 세션의 `Stage`를 불러와 해머와 슬라임의 클립과 해머 무기 날 측정을 확인하고, `Warm`으로 이미지를 불러오고, 150틱 동안 이동·점프·양방향 피격을 확인하며 매 틱의 `Frame`을 예외 없이 그리고 `Poses`를 세션에 돌려주어 무기 궤적이 그려지는지 본다. 모든 영웅 모델과 포탑이 대체 원기둥 없이 클립·무기 날·조준 부위·금속 마스크 재질을 갖췄는지 보고, [적합성 장면](../../packages/engine-core/src/testing/conformance.ts)에 글자·궤적·안개·무늬 껍질을 더한 프레임에서 열두 드로 종류가 모두 그려지는지 본다. 금속 마스크를 켠 glTF 셰이더 변형이 플레이어 빌드에서 빠지지 않도록 `Assets/Resources/StageVariants/`에 그 변형을 쓰는 재질을 만든다. 통과하면 `Raid Unity practice PASS`를 출력한다. 색 공간은 Linear로 설정한다. 기본 위치 외에 에디터를 설치했다면 `-Editor`로 `Unity.exe` 경로를 넘긴다. 이미 다운로드한 배포 압축본을 사용하려면 `-PackageDirectory`를 넘긴다. 코어를 변경한 뒤에는 스크립트를 다시 실행해 Unity용 번들을 갱신한다.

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

브라우저에서 `http://127.0.0.1:8096/`를 열어 같은 연습장을 실행한다. 웹 앱에서는 프로젝트 루트의 `npm run dev`가 이 빌드를 `/unity/survival/`로 제공하며, 해머 생존전의 설정 → 그래픽 → 렌더러에서 Unity를 선택한다. 로컬 Python 서버에서 그대로 로드할 수 있도록 웹 빌드 압축을 끈다. [Unity 웹 빌드 서버 설정](https://docs.unity.com/en-us/engine/6000.0/manual/platform-specific/webgl/building-distribution/deploying)

비교용 고정 화면은 `RaidPractice.exe -screen-width 1280 -screen-height 720 -screen-fullscreen 0 -raidCapture shot.png -raidCaptureTicks 90`으로 저장한다. `-raidLookOff ground,lights,shadows,grade,blend,msaa`(또는 `all`)는 화면 항목을 하나씩 끈다. 웹에서는 페이지 URL의 `?raidLookOff=`나 `RenderOptions.debug`가 같은 역할을 한다.

Unity 생존전의 현재 지원 조합은 슬라임 연습장의 모든 영웅이다. Windows 패키지에도 Babylon이 포함된다. 첫 실행에서 슬라임 연습장은 Unity를, 다른 생존전과 마차전은 Babylon을 사용한다. 설정 → 그래픽에서 선택한 렌더러는 다음 실행에도 유지된다. 스테이지는 `Resources/StageModels`에 없는 에셋 이름의 모델을 회색 원기둥으로 그린다. 조합을 넓히려면 그 조합이 부르는 모델을 이름대로 넣고 [지원 조합](../../src/platform/browser/unity/stage-transport.ts)에 더한다. Windows 터치 입력은 별도 검증 대상이다.

## 스테이지

| 파일                      | 역할                                                                                                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `StageHost.cs`            | 씬의 `Stage host` 오브젝트. 페이지·데스크톱·에디터 세션의 메시지를 받아 스테이지에 넘긴다                                                                    |
| `UnityStage.cs`           | 카메라, 렌즈, 빛과 단계, 그림자, 안개, 색 보정, 노드와 드로를 프레임마다 적용한다                                                                            |
| `StageModels.cs`          | `ModelSpec.asset` 이름의 모델과 복사본, 포즈 레이어, 무기 날 측정, 색조·투명도·번쩍임                                                                        |
| `StageAim.cs`             | 부위 조준. 부위를 받침 축에 걸고 `Quaternion.LookRotation`으로 좌우, 이어 위아래로 돌린다                                                                    |
| `StageFinish.cs`          | 영웅 마감(`ModelSpec.finish`의 값): 광택 거칠기와 금속 마스크                                                                                                |
| `StageImages.cs`          | 잉크가 이름으로 부르는 그림 입자 이미지(`Resources/StageImages`)                                                                                             |
| `StageGrade.cs`           | 색 보정, 블룸, 비네트(`OnRenderImage`)                                                                                                                       |
| `StageStatics.cs`         | 지면(정점 색, 높이, 텍스처)과 바위·블록 인스턴스                                                                                                             |
| `StageDraws.cs`           | 열두 드로 종류의 풀. 쓰지 않은 항목은 프레임 끝에 숨긴다                                                                                                     |
| `StageMeshes.cs`          | 계약의 기본 도형(Babylon Lite의 `geometry.ts`와 같은 치수)과 리본·띠·부채꼴 메시                                                                             |
| `StageMasks.cs`           | 빛 무늬, 붓 결, 보호막 무늬, 체력 막대를 코어의 화가와 같은 식으로 굽는다                                                                                    |
| `Resources/Stage*.shader` | 빛을 받는 표면(`StageLit`), 무광 잉크(`StageInk`), 껍질(`StageShell`), 궤적(`StageTrail`), 흐려지고 번쩍이는 모델(`StageBody`), 색 보정과 블룸(`StageGrade`) |

포즈 레이어는 레거시 `Animation`의 상태를 클립·뼈 영역·쓰임마다 하나씩 두고, Babylon Lite의 `poseSamples`처럼 위 레이어가 덮은 만큼 아래 레이어의 가중치를 줄여 샘플한다. `Ink.add`는 더하기 혼합으로, 나머지 잉크는 알파 혼합으로 그린다. `Ink.texture`는 `Warm`·`Stage`가 나열한 이미지를 쓰고(밝기 마스크는 밝기를 빛의 양으로, 알파 이미지는 그림 그대로), 없는 이미지(침묵 아이콘 SVG)는 `pattern`으로 그린다.

엔진 기능을 먼저 쓴다. 뼈에 붙는 모양은 뼈 `Transform` 아래에 붙이고 뼈 공간 오프셋을 둔다. 무기 날과 `Poses`의 축은 뼈의 `TransformPoint`·`TransformVector`로 옮긴다. glTFast가 노드를 X축으로 뒤집어 들여오므로 계약의 뼈 공간(glTF 노드 공간)은 X를 뒤집어 Unity 뼈 공간에 놓는다. 부위 조준은 `Quaternion.LookRotation`(받침의 위쪽 축)으로 좌우 뒤 위아래 순서를 맞춘다. 그림자, 안티에일리어싱(MSAA), 윤곽광은 Unity의 빛과 품질 설정이다. 직접 쓴 코드는 엔진에 없는 것만 맡는다: 무기 날 측정(뼈에만 묶인 정점을 바인드 포즈로 옮겨 날 끝과 안쪽 점을 고른다)과 부위의 앞면 중심(정점을 읽는다), 계약이 행마다 주는 궤적 띠(`TrailRenderer`는 움직임으로 띠를 만들어 행·투명도·`along`을 받지 못하므로 메시로 그린다), 블룸과 비네트(빌트인 파이프라인에는 후처리 패키지 없이 블룸이 없어 `OnRenderImage`로 그린다), 투명도·`flash`·텍스처 이동(glTF 셰이더의 혼합·텍스처 변환 변형은 플레이어 빌드에서 빠질 수 있어, 그 노드는 `StageBody` 재질로 바꿔 그린다). 영웅 마감은 `ModelSpec.finish`의 값만 읽어 광택 거칠기와 금속 마스크를 적용한다. Babylon 코드에 있는 대체 모델의 장비와 반사광 세기는 없다.

`Assets/Scripts/StageContract.cs`는 [엔진 계약의 전송 스키마](../../packages/engine-core/src/contract/wire.ts)에서 생성한 파일이므로 직접 고치지 않는다. 스키마를 바꾼 뒤 저장소 루트에서 `node --experimental-strip-types tools/engine/unity-contract.mjs`로 다시 만든다. `npm test`가 저장소의 파일과 생성 결과를 대조한다. [엔진 드라이버](../../docs/architecture/ENGINE.md#드라이버)
