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

| 파일                                      | 역할                                                                                                                  |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `RaidStage.uplugin`, `RaidStage.Build.cs` | 런타임 모듈. `ProceduralMeshComponent`와 엔진의 `WebSocketNetworking`을 쓴다                                          |
| `StageCore.h`, `StageCore.cpp`            | 엔진을 모르는 코어. 세션, 파일 주소, 모델 보고, 노드 복사본, 포즈 샘플, 정적 요소, 열두 드로를 Unreal 공간으로 만든다 |
| `StageContract.h`, `StageContractJson.h`  | 생성한 계약                                                                                                           |
| `StageJson.h`                             | JSON 읽기와 쓰기                                                                                                      |
| `RaidStageLink.h`, `RaidStageLink.cpp`    | 127.0.0.1의 WebSocket 서버. 접속한 페이지에 `hello`로 인사하고 봉투를 주고받는다                                      |
| `RaidStageActor.h`, `RaidStageActor.cpp`  | 구운 파일 목록과 글꼴을 읽고 코어의 장면을 컴포넌트로 옮긴다                                                          |

봉투는 Unity 데스크톱 호스트와 같은 `{"session", "kind", "data"}` JSON이고 WebSocket 메시지 하나에 하나다. 브라우저는 따로 중계 없이 `ws://127.0.0.1:7782`에 바로 붙는다. 호스트는 접속한 페이지마다 세션 0의 `hello`를 먼저 보내 계약 버전, 구운 파일 목록, 그래픽 기능을 알린다. 페이지가 `open`, `options`, `stage`, `warm`, `models`, `frame`, `close`를 보내면 엔진은 `open`에 `hello`, `stage`·`warm`·`models`마다 `report`(`warm`에는 모델 없는 보고), 실패하면 `failed`로 답한다. 답은 말을 건 페이지에 보내고, 말을 건 페이지가 모두 떠나면 열린 세션을 닫는다. 한 틱에 받은 프레임 중 마지막 것만 그리고, `models` 앞에 온 프레임은 모델을 불러오기 전에 그린다. `ARaidStageActor`를 레벨에 놓고 플레이하면 `Port`(기본 7782)에서 페이지를 기다린다. `ReplayFile`에 하네스의 `session.jsonl`을 주면 포트 대신 그 파일을 틱마다 한 묶음씩 재생한다.

- 파일: 모델과 이미지는 Unity처럼 주소(`public` 아래 경로, `assets/monsters/green-blob.glb`)로 찾는다. 코어의 `BakedKey`가 TypeScript의 `bakedAssetKey`와 같은 규칙으로 주소를 바꾸고, 액터는 굽기가 쓴 목록 `Content/StageAssets/stage-assets.json`(`AssetList`)에서 메시, 클립 시퀀스, 텍스처 경로를 읽는다.
- 정적 요소: 지면은 정점 색, 높이, 텍스처 반복을 담은 절차적 메시다. 바위와 블록은 단위 메시다.
- 모델: 목록의 스켈레탈 메시, 없으면 스태틱 메시를 쓰고, 노드의 `scale`을 모델의 `scale`에 곱한다. 둘 다 없으면 Unity처럼 회색 원기둥(지름 0.8m, 높이 1.8m)으로 대신한다. 클립은 glTF 애니메이션 이름으로 목록에서 찾고, 상자는 가져온 경계 상자로 잰다.
- 드로: 단위 메시(모양 여섯 개, 원판, 부드러운 원판, 화면 사각형)를 함께 쓰는 풀과 자기 메시를 만드는 풀(고리, 부채꼴, 폴리라인, 막대, 안개, 궤적)에서 꺼내 쓰고, 프레임이 쓰지 않은 항목은 숨긴다. 자기 메시는 모양이 바뀔 때만 다시 만든다. 글자는 `UTextRenderComponent`이고 굽기가 만든 한글 글꼴(`LabelFont`)로 그린다.
- 카메라와 빛: 액터의 카메라를 시점으로 쓰고, 해와 윤곽광은 방향광, 안개는 지수 높이 안개, 배경은 색을 칠한 구다.
- 그래픽 설정: `hello`가 `shadows`, `postProcessing`, `antialiasing`, `grading`, `rimLight`를 알리고 모두 엔진 기능으로 적용한다. 색 보정은 카메라 `FPostProcessSettings`의 `AutoExposureBias`(노출의 log2), `ColorContrast`, `ColorSaturation`, 블룸과 비네트는 `BloomIntensity`, `VignetteIntensity`(후처리를 끄면 0), 안티에일리어싱은 `r.AntiAliasingMethod`(켜면 TSR), 그림자 거리는 `SetDynamicShadowDistanceMovableLight`(가까이 40m, 넓게 150m)다. 윤곽광은 설정을 끄면 끈다.

드로와 정적 요소의 재질은 액터 속성이다. 모두 벡터 매개변수 `Color`에 정점 색을 곱한다: `LitMaterial`(빛을 받는 불투명, 텍스처 매개변수 `Texture`), `InkMaterial`(무광, 반투명, 양면), `AdditiveMaterial`(더하기 혼합), `ShellMaterial`(옆에서 볼수록 진한 껍질). 비워 두면 굽기가 만든 `/Game/StageMaterials`의 재질을, 그것도 없으면 엔진의 `BasicShapeMaterial`을 쓴다. 모델은 가져올 때 만들어진 glTF 재질을 그대로 쓴다.

## 호스트 프로젝트

`RaidHost.uproject`는 플러그인을 여는 가장 작은 C++ 프로젝트다. 엔진 플러그인을 기본으로 끄고(`DisableEnginePluginsByDefault`) `RaidStage`와 그 의존만 켜므로, 소스 빌드 엔진에서도 에디터 대상 전체를 빌드하지 않는다. 굽기에 쓰는 `PythonScriptPlugin`, `Interchange`, `InterchangeEditor`는 에디터 대상에서만 켠다. 게임 모드 `ARaidHostGameMode`가 `ARaidStageActor`를 놓고 그 카메라로 본다.

`setup.ps1`이 빌드, 굽기, 실행을 한 번에 한다. 엔진은 `-Engine`이나 `UE_ROOT`, 없으면 `E:\EpicGames\UE_5.9p2_src`다.

```powershell
engines\unreal\setup.ps1                     # 빌드하고 public/assets를 모두 굽는다
engines\unreal\setup.ps1 -SkipBuild -Only 'assets/monsters/*','assets/raid/arena/textures/*'
engines\unreal\setup.ps1 -SkipBuild -SkipBake -Run   # 호스트를 열어 페이지를 기다린다
```

1. 빌드: `Build.bat RaidHostEditor Win64 Development -Project=... -WaitMutex -NoEngineChanges`. 엔진 모듈은 다시 빌드하지 않는다.
2. 준비([`prepare_assets.py`](Bake/prepare_assets.py), uv의 Python 3.13): Unity와 같은 [공용 준비](../../tools/engine/stage_assets.py)로 장면이 부를 수 있는 GLB와 이미지를 모두 `Intermediate/StageBake/Sources`에 쓴다. GLB의 바깥 이미지는 파일 안으로 넣고 WebP는 PNG로 바꾼다. 로캘(`src/content/locales/*.ts`)이 쓰는 글자를 모아 `Chars/chars.txt`에 쓴다.
3. 가져오기([`import_assets.py`](Bake/import_assets.py), `UnrealEditor-Cmd -run=pythonscript`): 엔진의 glTF 가져오기(Interchange)로 모델은 `/Game/StageModels/<경로>/` 폴더에, 이미지는 `/Game/StageTextures/<경로>`에 넣는다. glTF 기본 파이프라인은 메시를 나누므로 이 과정에서만 같은 뼈대의 메시를 하나로 합친다. 내용이 그대로인 파일은 다시 가져오지 않는다. 라벨 글꼴은 `UTrueTypeFontFactory`가 설치된 글꼴(`-FontFamily`, 기본 Noto Sans KR)에서 모은 글자와 ASCII를 거리 필드 비트맵 페이지로 구운 오프라인 `UFont`(`/Game/StageFonts/LabelFont`)다. `UTextRenderComponent`는 오프라인 글꼴만 그리고, 엔진의 글자 재질은 엔진의 Roboto처럼 거리 필드를 읽는다. Noto Sans KR(SIL OFL)은 Windows 11에 들어 있어 저장소에 글꼴 파일을 두지 않는다. 설치되지 않았으면 `-FontFile`로 .ttf를 주면 그 과정에서만 쓴다.
4. 재질: 위의 네 재질을 머티리얼 그래프로 만든다. 재질을 컴파일하려고 명령줄 도구를 렌더링과 함께 띄운다(`-AllowCommandletRendering`).

`Content/`, `DerivedDataCache/`, `Intermediate/`, `Saved/`는 만들어지는 것이라 커밋하지 않는다. 스크립트는 엔진의 로컬 파생 데이터 캐시를 `UE-LocalDataCachePath`로 이 폴더의 `DerivedDataCache/`에 둔다. 2026-12 기준 191개 모델과 이미지 29장을 처음 모두 굽는 데 약 5분, `Content/`는 약 430MB다. 바뀐 파일이 없어도 재질과 글꼴을 다시 만드느라 2~5분 걸린다. `DerivedDataCache/`(셰이더와 가져온 메시)는 수백 MB다.

```powershell
<엔진>\Engine\Binaries\Win64\UnrealEditor.exe <저장소>\engines\unreal\RaidHost.uproject -game -windowed -ResX=1280 -ResY=720 -RaidShots=<폴더>
```

`-RaidReplay`는 포트 대신 기록 파일을 재생하고, `-RaidPort`는 포트를 바꾼다. `-RaidShots`를 주면 `-RaidShotEvery`초(0.5)마다 `-RaidShotCount`장(8)을 찍고 끝낸다. 하네스의 `session.jsonl`은 세션을 닫으며 끝나므로, 화면을 보려면 첫 세션의 두 번째 프레임까지만 남긴 파일을 재생한다. 처음 실행하거나 새 재질을 구운 뒤에는 셰이더를 컴파일하느라 몇 분 걸리고, 그동안은 소켓도 느리게 답한다.

## 게임에서 고르기

설정의 렌더러 목록에 Unreal이 있다. [공용 선택](../../src/platform/browser/rendering/battle-renderer.ts)은 페이지가 같은 PC(`localhost`, `127.0.0.1`)에서 열렸고, 호스트가 `hello`로 답하며, 장면이 요구한 파일이 모두 목록에 있고, 포즈 레이어 같은 능력이 맞을 때만 Unreal을 고른다. 아니면 Babylon으로 그린다. 다른 주소에서 열린 페이지는 호스트를 찾지 않는다. 브라우저 쪽 연결은 [`unreal-link.ts`](../../src/platform/browser/unreal/unreal-link.ts)이고 세션 흐름은 Unity와 같은 [브리지 드라이버](../../src/platform/browser/rendering/bridge-stage.ts)가 맡는다. 호스트를 띄워 두지 않은 개발 서버에서는 브라우저 콘솔에 연결 실패가 한 번씩 찍힌다.

## 확인한 것과 확인하지 못한 것

Unreal 5.9 프리뷰 2에서 플러그인과 호스트를 경고 없이 컴파일하고, 하네스 장면을 재생해 지면, 바위, 모델 대신 원기둥, 고리, 원판, 부채꼴, 폴리라인, 모양, 막대, 글자가 제자리에 그려지는 것을 보았다. 상자와 구의 바깥면이 빛을 받으므로 감기 순서(반시계가 앞면)가 맞다.

전체 에셋(모델 191개, 그림 29장, 글꼴)을 구운 뒤 개발 서버 페이지에서 렌더러를 Unreal로 고르고 생존전 연습장에 해머로 들어가, 호스트 창이 같은 경기를 그리는 것을 보았다. 설정의 렌더러 목록에 Unreal이 나오고, 지면 텍스처, 바위, 영웅과 몬스터의 모션, 평타 효과, 체력 막대가 그려진다. 구운 재질로 지면에 텍스처가 입혀지고 효과가 반투명으로 섞인다. 거리 필드 글꼴로 구운 Noto Sans KR 덕분에 `기절` 같은 한글 상태 글자가 읽힌다. 일반 알파 글꼴로 구우면 글자가 네모 덩어리로 그려진다. 같은 설정에서 레이드 훈련장은 장면 요구사항을 맞추지 못해 Babylon으로 그렸다.

글자 여러 줄의 순서가 Babylon과 반대로 쌓여 보이고, 글자 색이 Babylon보다 옅다.

아직 Babylon 화면과 나란히 비교하지 않은 것은 다음과 같다.

- 글자 폭 추정(라틴 문자 0.55, 그 밖 1.0 줄 높이), 빛 세기 단위(`LuxPerIntensity`), 안개 거리, 원평면.
- 뼈에 붙은 모양과 궤적 머리의 뼈 공간 축. 가져온 뼈의 축이 게임 축과 다를 수 있다.

아직 하지 않은 것은 다음과 같다.

- 포즈: 몸 전체 샘플 중 가중치가 가장 큰 클립 하나만 재생한다. 코어는 부위별 샘플을 만들지만, 부위별 레이어를 적용하려면 애니메이션 블루프린트가 필요하다. `bonePoints`를 `Poses` 메시지로 돌려주지 않는다.
- 모델의 부품과 칠(`ModelSpec.parts`, `paints`): 그리지 않는다. 능력에 `modelParts: false`로 알려 그런 모델이 있는 장면(장비를 그려 넣는 대체 영웅 모델 등)은 Babylon으로 그린다.
- 표현: 빛 무늬(`Ink.pattern`)는 가장자리로 흐려지는 메시로, 체력 막대는 정점 색 사각형으로 대신하고, 붓 결과 보호막 무늬는 없다. 색조, 번쩍임, 모델 마감(`ModelSpec.finish`), 부위 조준, 텍스처 이동, `Ink.texture`, 글자 외곽선, 채움광, 그림자 상자, 렌더링 해상도는 적용하지 않고, 무기 날 측정(`ModelReport.edges`)도 보고하지 않는다.
- 배포: 호스트는 에디터 실행 파일로 띄운다. 쿠킹한 실행 파일과 데스크톱 셸은 없다.
