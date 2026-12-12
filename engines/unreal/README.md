# Unreal 드라이버

Unreal Engine 5 플러그인 `RaidStage`가 Unity와 같은 [전송 스키마](../../packages/engine-core/src/contract/wire.ts)의 메시지(`Stage`, `Models`, `Frame`, `Options`)를 받아 그리고 `Hello`와 `Report`로 답한다. 메시지를 읽어 Unreal 공간의 장면으로 만드는 일은 엔진을 모르는 코어(`StageCore`)가 맡고, 액터는 그 장면을 컴포넌트에 옮기기만 한다. 코어와 생성한 C++ 계약은 적합성 하네스가 C++ 컴파일러로 빌드해 TypeScript 쪽과 대조한다. Unreal API를 쓰는 액터와 연결은 호스트 프로젝트 `RaidHost`로 컴파일하고 실행해 확인한다. [엔진 구조](../../docs/architecture/ENGINE.md)

## 계약 생성

`Plugins/RaidStage/Source/RaidStage/Public/`의 `StageContract.h`(구조체)와 `StageContractJson.h`(구조체별 JSON 읽기·쓰기, 메시지별 `Decode`·`Encode`)는 스키마에서 생성한 파일이므로 직접 고치지 않는다. 스키마를 바꾼 뒤 저장소 루트에서 다시 만든다.

```powershell
node --experimental-strip-types tools/engine/unreal-contract.mjs
```

`--check`는 파일이 낡았으면 실패하고, `npm test`가 같은 대조를 한다. 구조체는 Unreal 타입 없이 C++17의 `std::string`·`std::vector`만 쓰고 필드 이름은 스키마와 같다. Windows 헤더가 빈 매크로로 정의하는 `near`·`far`만 `near_`·`far_`로 바꾸고 JSON 키는 그대로 둔다. JSON은 손으로 쓴 `StageJson.h`가 예외, 로캘, 엔진 타입 없이 읽고 쓴다. JSON에 빠진 필드는 기본값으로 남는다(Unity의 `JsonUtility`와 같다).

## 적합성 하네스

```powershell
node --experimental-strip-types tools/engine/unreal-conformance.mjs
```

스크립트는 [적합성 장면](../../packages/engine-core/src/testing/conformance.ts)에 글자, 궤적, 안개, 뼈에 붙은 모양, 정적 요소 이동, 안개 거리를 더한 프레임과 모델 추가·교체, 다른 계약 버전, 두 세션을 코덱으로 인코딩해 `Harness/Build/session.jsonl`에 봉투로 쓴다. 이어 `Harness/StageCoreTest.cpp`를 코어와 함께 컴파일한다. Windows에서는 MSVC(Visual Studio C++ 도구)를 개발자 프롬프트나 `vswhere`로 찾고, 그 밖에서는 `c++`를 쓴다. Unreal 모듈처럼 예외와 RTTI를 끄고 경고를 오류로 다루며, Windows에서는 `windows.h`를 먼저 포함해 매크로 충돌도 본다. 원본이 그대로면 다시 컴파일하지 않는다.

C++ 프로그램은 봉투를 코어의 세션에 넣고 혼자 할 수 있는 검사를 한다: 무작위 회전 500개에서 게임의 회전과 Unreal 회전기(`FRotationMatrix`의 식)가 같은 벡터를 만드는지, 축 교환이 손잡이를 지키는지, 시선·위 방향 회전기, 단위 메시가 바깥을 향하는 감기 순서와 법선, 색 변환, JSON의 이스케이프·숫자·잘못된 입력, 바이트를 아무 데서나 잘라 보내도 같은 줄로 읽는지. 스크립트는 그 결과를 TypeScript 쪽과 대조한다: 모든 메시지가 생성한 구조체로 읽혀 같은 JSON으로 다시 쓰이는지(float 정밀도), 응답의 순서(`hello`, 메시지마다 `report`, `failed`), 보고의 클립(테이크와 별칭)과 상자, 에셋이 없는 모델의 원기둥, 프레임마다 카메라 위치와 방향, 종류별 드로 개수와 위치·회전·크기·혼합, 노드 위치와 회전, 포즈 레이어 샘플, 모델 복사본의 재사용, 정적 요소 이동과 안개. 컴파일러가 없으면 건너뛰었다고 알리고, `npm test`의 [하네스 테스트](../../tests/unit/engine/unreal-conformance.test.mjs)도 건너뛴다.

## 좌표

| 게임      | Unreal         |
| --------- | -------------- |
| +Z 전방   | +X             |
| +X 오른쪽 | +Y             |
| +Y 위     | +Z             |
| 미터      | 센티미터(×100) |

점 (x, y, z)는 (100z, 100x, 100y)가 된다. 축을 순환해 바꾼 것이라 거울이 아니라 회전이다. 두 공간 모두 왼손 좌표계여서 길이, 각, 외적이 그대로 옮겨 간다. 요는 두 엔진 모두 전방을 오른쪽으로 돌려 부호가 같다. 게임의 피치는 윗면을 앞으로 기울이고 롤은 오른쪽을 들어 올리는데 Unreal의 `Pitch`·`Roll`은 그 반대라, 회전은 `FRotator(-pitch°, yaw°, -roll°)`이다. 삼각형은 엔진의 앞면 규칙 때문에 뒤집는다. Unity는 보는 쪽에서 시계 방향이 앞면이고 Unreal은 반시계 방향이 앞면이라, 코어는 Unity의 삼각형 (a, b, c)를 (a, c, b)로 쓰고 법선은 앞면 밖을 향한다. 카메라는 계약의 수직 시야각(라디안)을 뷰포트 비율로 Unreal의 수평 시야각(도)으로 바꾼다. 색은 sRGB 16진수를 선형으로 바꾼다.

## 플러그인

| 파일                                      | 역할                                                                                                                                         |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `RaidStage.uplugin`, `RaidStage.Build.cs` | 런타임 모듈. `ProceduralMeshComponent`와 엔진의 `WebSocketNetworking`을 쓴다                                                                 |
| `StageCore.h`, `StageCore.cpp`            | 엔진을 모르는 코어. 세션, 파일 주소, 모델 보고, 노드 복사본, 포즈 샘플, 정적 요소, 열두 드로를 Unreal 공간으로 만든다                        |
| `StageContract.h`, `StageContractJson.h`  | 생성한 계약                                                                                                                                  |
| `StageJson.h`                             | JSON 읽기와 쓰기                                                                                                                             |
| `RaidStageLink.h`, `RaidStageLink.cpp`    | 127.0.0.1의 WebSocket 서버. 접속한 페이지에 `hello`로 인사하고 봉투를 주고받는다                                                             |
| `RaidStageActor.h`, `RaidStageActor.cpp`  | 구운 파일 목록과 글꼴을 읽고 코어의 장면을 컴포넌트로 옮긴다                                                                                 |
| `RaidStagePoseInstance.h`, `.cpp`         | 포즈 레이어를 섞는 `UAnimInstance`. 프록시가 클립을 표본으로 뽑아 `FAnimationRuntime::BlendTwoPosesTogetherPerBone`으로 뼈마다 차례로 섞는다 |

봉투는 Unity 데스크톱 호스트와 같은 `{"session", "kind", "data"}` JSON이고 WebSocket 메시지 하나에 하나다. 브라우저는 따로 중계 없이 `ws://127.0.0.1:7782`에 바로 붙는다. 호스트는 접속한 페이지마다 세션 0의 `hello`를 먼저 보내 계약 버전, 구운 파일 목록, 그래픽 기능을 알린다. 페이지가 `open`, `options`, `stage`, `warm`, `models`, `frame`, `close`를 보내면 엔진은 `open`에 `hello`, `stage`·`warm`·`models`마다 `report`(`warm`에는 모델 없는 보고), 실패하면 `failed`로 답한다. 답은 말을 건 페이지에 보내고, 말을 건 페이지가 모두 떠나면 열린 세션을 닫는다. 한 틱에 받은 프레임 중 마지막 것만 그리고, `models` 앞에 온 프레임은 모델을 불러오기 전에 그린다. `ARaidStageActor`를 레벨에 놓고 플레이하면 `Port`(기본 7782)에서 페이지를 기다린다. `ReplayFile`에 하네스의 `session.jsonl`을 주면 포트 대신 그 파일을 틱마다 한 묶음씩 재생한다.

- 파일: 모델과 이미지는 Unity처럼 주소(`public` 아래 경로, `assets/monsters/green-blob.glb`)로 찾는다. 코어의 `BakedKey`가 TypeScript의 `bakedAssetKey`와 같은 규칙으로 주소를 바꾸고, 액터는 굽기가 쓴 목록 `Content/StageAssets/stage-assets.json`(`AssetList`)에서 메시, 클립 시퀀스, 텍스처 경로를 읽는다.
- 정적 요소: 지면은 정점 색, 높이, 텍스처 반복을 담은 절차적 메시다. 바위와 블록은 단위 메시다.
- 모델: 목록의 스켈레탈 메시, 없으면 스태틱 메시를 쓰고, 노드의 `scale`을 모델의 `scale`에 곱한다. Interchange가 가져온 모델은 게임의 +X 대신 Unreal +Y를 보므로 몸을 요 -90°(`ImportYaw`) 돌린다. 둘 다 없으면 Unity처럼 회색 원기둥(지름 0.8m, 높이 1.8m)으로 대신한다. 클립은 glTF 애니메이션 이름으로 목록에서 찾고, 상자는 가져온 경계 상자로 잰다. 포즈 레이어는 `URaidStagePoseInstance`가 코어의 `PoseSample`(몫과 앞 결과 위에 섞을 비율 `Blend`)대로 뼈마다 섞고, 마스크의 지역은 정규식(`FRegexMatcher`)으로 뼈 이름에서 나눈다. 물어본 뼈는 `Poses` 메시지로 돌려준다. 노드의 색조, 불투명도, 텍스처 이동은 glTF 머티리얼 사본의 파라미터로, 번쩍임은 오버레이 머티리얼로 그린다. 무기 날 측정(`ModelReport.edges`)은 에디터가 가진 가져온 스킨(`FSkeletalMeshLODModel`)에서 한 뼈에만 묶인 정점을 그 뼈의 바인드 공간으로 옮겨 코어에 넘기고, 코어가 [기준 함수](../../packages/engine-core/src/rig/bone-edges.ts)와 같은 규칙으로 날 끝과 안쪽 끝을 고른다. 쿠킹한 게임은 그 자료가 없어 재지 않는다. 모델의 부품은 뼈 소켓에 붙인 기본 도형이고, 칠은 이름이 맞는 머티리얼 슬롯을 바꾼다. Interchange는 스킨이 없는 메시를 빼므로 굽기가 뼈에 매달린 메시(모자, 망토, 손 슬롯의 무기)를 그 뼈에 온전히 묶은 스킨 메시로 바꾸고(`skin_rigid_parts`), 메시를 머티리얼별 섹션으로 합치므로 다른 노드와 머티리얼을 나눠 쓰는 노드에 그 노드 이름(Babylon의 메시 이름)을 단 머티리얼 사본을 주어 노드마다 슬롯이 남는다. 금속 부품은 코어가 `metals` 설정과 부품의 반사광 색·세기로 정한 `Shine`·`ShinePower`와 해의 방향·세기를 재질에 넘긴다.
- 드로: 단위 메시(모양 여섯 개, 원판, 부드러운 원판, 바닥·화면 사각형)를 함께 쓰는 풀과 자기 메시를 만드는 풀(고리, 부채꼴, 폴리라인, 안개, 궤적)에서 꺼내 쓰고, 프레임이 쓰지 않은 항목은 숨긴다. 자기 메시는 모양이 바뀔 때만 다시 만든다. 스프라이트와 무늬·이미지가 있는 원판은 사각형이고, 재질의 텍스처 `Mask`가 모양을 낸다. 잉크가 이름을 댄 구운 이미지가 있으면 그 이미지를(`luminance`면 밝기, 아니면 그림), 없으면 코어가 [빛 무늬](../../packages/engine-core/src/runtime/light-mask.ts)를 그대로 옮겨 만든 픽셀을 한 번 텍스처로 만들어 쓴다. 두께가 있고 거칠기를 받은 고리와 궤적은 코어가 옮긴 [붓 무늬](../../packages/engine-core/src/runtime/brush-mask.ts)를 획을 따라 반복하고, `facets`·`ripple`·`crackle` 표면의 도형은 둘레로 U, 발에서 꼭대기로 V를 단 껍질 메시에 [보호막 무늬](../../packages/engine-core/src/runtime/barrier-mask.ts)를 두른다. 체력 막대는 코어가 [막대 그림](../../packages/engine-core/src/runtime/bar-painter.ts)을 옮겨 256×32 픽셀로 칠하고, 액터가 바뀔 때만 텍스처에 올려 카메라를 향한 사각형에 그림으로 붙인다. 글자는 `UTextRenderComponent`이고 굽기가 만든 한글 굵은 글꼴(`LabelFont`)로 그린다. 글자 크기, 줄 간격, 덩어리 사이는 Babylon이 쓰는 [글자 그림](../../packages/engine-core/src/runtime/label-painter.ts)의 치수를 코어가 옮기고, 외곽선은 글자 재질이 글꼴의 거리장을 넓혀 그린다. 줄은 Babylon의 글자 판처럼 앵커보다 판 높이 절반 위에 중심을 두고 카메라를 향한 판의 아래 끝에서 쌓는다. 브라우저 드라이버는 글자 판의 색을 sRGB 한 단계 더 어둡게 보이므로(#ff955c가 #ff4e1b로) 코어가 글자와 외곽선의 색을 그만큼 낮춘다.
- 카메라와 빛: 액터의 카메라를 시점으로 쓰고, 해와 윤곽광은 방향광, 채움광은 흰 큐브맵의 스카이 라이트(아래 반구는 땅색), 안개는 지수 높이 안개, 배경은 색을 칠한 구다. 계약의 빛 세기 1은 π럭스(`LuxPerIntensity`)라 노출 1에서 빛을 마주한 흰 면이 희게 보인다.
- 그래픽 설정: `hello`가 `shadows`, `postProcessing`, `antialiasing`, `grading`, `rimLight`를 알리고 모두 엔진 기능으로 적용한다. 색 보정은 카메라 `FPostProcessSettings`의 수동 노출(`AutoExposureBias`는 노출의 log2), `ColorContrast`, `ColorSaturation`, 계약의 `toneMapping`을 따르는 `ToneCurveAmount`, 블룸과 비네트는 `BloomIntensity`, `VignetteIntensity`(후처리를 끄면 0), 안티에일리어싱은 `r.AntiAliasingMethod`(켜면 TSR), 그림자 거리는 `SetDynamicShadowDistanceMovableLight`(가까이 40m, 넓게 150m)다. 윤곽광은 설정을 끄면 끈다.

드로와 정적 요소의 재질은 액터 속성이다. 모두 벡터 매개변수 `Color`에 정점 색을 곱한다: `LitMaterial`(빛을 받는 불투명, 텍스처 매개변수 `Texture`), `InkMaterial`(무광, 반투명, 양면), `AdditiveMaterial`(더하기 혼합), `ShellMaterial`(옆에서 볼수록 진한 껍질). `LitMaterial`은 스칼라 `Glow`만큼 제 색으로 빛나 모델 부품과 칠에도 쓴다. 기본 조명 모델은 기본색을 다 칠한 면에 색 있는 반사광을 낼 수 없으므로, `LitMaterial`은 벡터 `Shine`·`SunDirection`·`SunLight`와 스칼라 `ShinePower`로 해의 블린-퐁 반사광을 발광에 더한다(기본 `Shine`은 검정). 빛을 받지 않는 세 재질은 텍스처 `Mask`(흰색이면 그대로, 반복 여부는 텍스처 에셋의 주소 지정)로 모양을 내고, 스칼라 `Luminance`면 밝기를(브라우저 드라이버처럼 저장된 sRGB 값에 가깝게 되돌려), `Picture`면 그림의 색을 곱해 읽는다. `LabelMaterial`(글자, 거리장의 외곽선 `Outline`·`Reach`)과 `FlashMaterial`(번쩍임 오버레이)도 있다. 비워 두면 굽기가 만든 `/Game/StageMaterials`의 재질을, 그것도 없으면 엔진의 `BasicShapeMaterial`을 쓴다. 모델은 가져올 때 만들어진 glTF 재질을 그대로 쓴다.

## 호스트 프로젝트

`RaidHost.uproject`는 플러그인을 여는 가장 작은 C++ 프로젝트다. 엔진 플러그인을 기본으로 끄고(`DisableEnginePluginsByDefault`) `RaidStage`와 그 의존만 켜므로, 소스 빌드 엔진에서도 에디터 대상 전체를 빌드하지 않는다. 굽기에 쓰는 `PythonScriptPlugin`, `Interchange`, `InterchangeEditor`는 에디터 대상에서만 켠다. 게임 모드 `ARaidHostGameMode`가 `ARaidStageActor`를 놓고 그 카메라로 본다.

`setup.ps1`이 빌드, 굽기, 실행을 한 번에 한다. 엔진은 `-Engine`이나 `UE_ROOT`, 없으면 `E:\EpicGames\UE_5.9p2_src`다.

```powershell
engines\unreal\setup.ps1                     # 빌드하고 public/assets를 모두 굽는다
engines\unreal\setup.ps1 -SkipBuild -Only 'assets/monsters/*','assets/raid/arena/textures/*'
engines\unreal\setup.ps1 -SkipBuild -SkipBake -Run   # 호스트를 열어 페이지를 기다린다
```

1. 빌드: `Build.bat RaidHostEditor Win64 Development -Project=... -WaitMutex -NoEngineChanges`. 엔진 모듈은 다시 빌드하지 않는다.
2. 준비([`prepare_assets.py`](Bake/prepare_assets.py), uv의 Python 3.13): Unity와 같은 [공용 준비](../../tools/engine/stage_assets.py)로 장면이 부를 수 있는 GLB와 이미지를 모두 `Intermediate/StageBake/Sources`에 쓴다. GLB의 바깥 이미지는 파일 안으로 넣고 WebP는 PNG로 바꾼다. Interchange는 관절이 아닌 조상 노드의 변환을 휴식 자세에만 넣고 애니메이션에서는 빼므로, 그런 조상의 변환을 뼈대의 뿌리 관절과 그 키에 접어 넣는다(`fold_skeleton_roots`). 로캘(`src/content/locales/*.ts`)이 쓰는 글자를 모아 `Chars/chars.txt`에 쓴다.
3. 가져오기([`import_assets.py`](Bake/import_assets.py), `UnrealEditor-Cmd -run=pythonscript`): 엔진의 glTF 가져오기(Interchange)로 모델은 `/Game/StageModels/<경로>/` 폴더에, 이미지는 `/Game/StageTextures/<경로>`에 넣는다. glTF 기본 파이프라인은 메시를 나누므로 이 과정에서만 같은 뼈대의 메시를 하나로 합친다. 내용이 그대로인 파일은 다시 가져오지 않는다. 라벨 글꼴은 `UTrueTypeFontFactory`가 설치된 글꼴(`-FontFamily`, 기본 Noto Sans KR)의 굵은 꼴에서 모은 글자와 ASCII를 거리 필드 비트맵 페이지로 구운 오프라인 `UFont`(`/Game/StageFonts/LabelFont`)다. `UTextRenderComponent`는 오프라인 글꼴만 그리고, 엔진의 글자 재질은 엔진의 Roboto처럼 거리 필드를 읽는다. Noto Sans KR(SIL OFL)은 Windows 11에 들어 있어 저장소에 글꼴 파일을 두지 않는다. 설치되지 않았으면 `-FontFile`로 .ttf를 주면 그 과정에서만 쓴다.
4. 재질: 위의 네 재질과 글자·번쩍임 재질을 머티리얼 그래프로 만든다. 재질을 컴파일하려고 명령줄 도구를 렌더링과 함께 띄운다(`-AllowCommandletRendering`).

`Content/`, `DerivedDataCache/`, `Intermediate/`, `Saved/`는 만들어지는 것이라 커밋하지 않는다. 스크립트는 엔진의 로컬 파생 데이터 캐시를 `UE-LocalDataCachePath`로 이 폴더의 `DerivedDataCache/`에 둔다. 2026-12 기준 191개 모델과 이미지 29장을 처음 모두 굽는 데 약 5분, `Content/`는 약 430MB다. 바뀐 파일이 없어도 재질과 글꼴을 다시 만드느라 2~5분 걸린다. `DerivedDataCache/`(셰이더와 가져온 메시)는 수백 MB다.

```powershell
<엔진>\Engine\Binaries\Win64\UnrealEditor.exe <저장소>\engines\unreal\RaidHost.uproject -game -windowed -ResX=1280 -ResY=720 -RaidShots=<폴더>
```

`-RaidReplay`는 포트 대신 기록 파일을 재생하고, `-RaidPort`는 포트를 바꾼다. `-RaidShots`를 주면 `-RaidShotEvery`초(0.5)마다 `-RaidShotCount`장(8)을 찍고 끝낸다. 하네스의 `session.jsonl`은 세션을 닫으며 끝나므로, 화면을 보려면 첫 세션의 두 번째 프레임까지만 남긴 파일을 재생한다. 처음 실행하거나 새 재질을 구운 뒤에는 셰이더를 컴파일하느라 몇 분 걸리고, 그동안은 소켓도 느리게 답한다.

## 게임에서 고르기

설정의 렌더러 목록에 Unreal이 있다. [공용 선택](../../src/platform/browser/rendering/battle-renderer.ts)은 페이지가 같은 PC(`localhost`, `127.0.0.1`)에서 열렸고, 호스트가 `hello`로 답하며, 장면이 요구한 파일이 모두 목록에 있고, 포즈 레이어 같은 능력이 맞을 때만 Unreal을 고른다. 아니면 Babylon으로 그린다. 다른 주소에서 열린 페이지는 호스트를 찾지 않는다. 브라우저 쪽 연결은 [`unreal-link.ts`](../../src/platform/browser/unreal/unreal-link.ts)이고 세션 흐름은 Unity와 같은 [브리지 드라이버](../../src/platform/browser/rendering/bridge-stage.ts)가 맡는다. 호스트를 띄워 두지 않은 개발 서버에서는 브라우저 콘솔에 연결 실패가 한 번씩 찍힌다.

## 확인한 것과 확인하지 못한 것

Unreal 5.9 프리뷰 2에서 플러그인과 호스트를 경고 없이 컴파일하고, 하네스 장면을 재생해 지면, 바위, 모델 대신 원기둥, 고리, 원판, 부채꼴, 폴리라인, 모양, 막대, 글자가 제자리에 그려지는 것을 보았다. 상자와 구의 바깥면이 빛을 받으므로 감기 순서(반시계가 앞면)가 맞다.

전체 에셋(모델 191개, 그림 29장, 글꼴)을 구운 뒤 개발 서버 페이지에서 렌더러를 Unreal로 고르고 생존전 연습장에 해머로 들어가, 호스트 창이 같은 경기를 그리는 것을 보았다. 거리 필드 글꼴로 구운 Noto Sans KR 덕분에 `기절` 같은 한글 상태 글자가 읽힌다. 일반 알파 글꼴로 구우면 글자가 네모 덩어리로 그려진다.

2026-12-12에 Babylon과 나란히 비교했다.

- 생존전 연습장 60틱: 카메라 구도, 영웅·몬스터의 크기와 방향이 Babylon과 같다. 화면 평균 밝기는 Babylon 0.347, Unreal 0.371(전에는 0.495), 채도는 0.550과 0.628(전에는 0.656)이다. Babylon은 정적 메시를 감마 공간에서 비추고 잘라 내므로 똑같이 맞지는 않는다.
- 뼈: 해머를 클립 하나, 몸 전체와 다리 마스크 두 레이어, 반 가중치 세 레이어로 세우고 골반·머리·손·발·종아리의 위치와 축을 `bonePoints`로 물었다. 모두 Babylon과 1mm, 축 성분 0.001 안에서 같다.
- 글자: 줄이 Babylon처럼 0번 줄부터 위로 쌓인다. 세 줄 라벨에서 줄마다 글자 상자의 위아래가 Babylon과 2픽셀, 좌우가 5픽셀 안에서 같고, 글자 색은 채널마다 8/255 안에서 같다. 굵은 글꼴과 어두운 외곽선도 보인다.
- 레이드 훈련장: 렌더러를 Unreal로 고르고 메뉴에서 훈련장에 들어가면 Unreal 호스트가 다리, 폭포, 영웅, 허수아비를 그린다. 코스의 요구사항(구운 파일 20개, 포즈 레이어)을 모두 맞춘다. 코스는 들어갈 때마다 렌더러를 한 번 고른다. 맵을 불러오거나 셰이더를 컴파일하느라 바쁜 호스트는 연결을 받아 두고 늦게 답하므로 `hello`를 20초까지 기다린다. 아직 듣지 않는 호스트(시작 중인 에디터)는 곧바로 연결을 거절하므로 그 코스는 Babylon으로 그리고, 다음에 들어갈 때 다시 고른다. 연습장과 대전처럼 렌더러를 바꿀 수 있는 필드는 Babylon으로 연 뒤 3초마다 다시 물어 3분 안에 호스트가 올라오면 Unreal로 넘어간다.

아직 Babylon 화면과 나란히 비교하지 않은 것은 다음과 같다.

- 글자 폭 추정(라틴 문자 0.55, 그 밖 1.0 글자 크기), 안개 거리, 원평면. 외곽선 굵기(`ReachPerLetter`)는 글꼴 가져오기의 거리장 식에서 정했고 눈으로만 비교했다. 글자 칸 밖으로 나가는 외곽선은 칸에서 잘린다.
- 노드의 색조, 불투명도, 번쩍임, 텍스처 이동, 모델 부품의 화면. 하네스는 코어가 만든 값만 본다.

아직 하지 않은 것은 다음과 같다.

- 반사 탐침. 반사 금속(`reflective`)도 해의 반사광만 그리고, 채움광과 윤곽광은 반사광을 내지 않는다.
- 표현: 모델 마감(`ModelSpec.finish`), 부위 조준, 그림자 상자, 렌더링 해상도는 적용하지 않는다.
- 배포: 호스트는 에디터 실행 파일로 띄운다. 쿠킹한 실행 파일과 데스크톱 셸은 없다.
