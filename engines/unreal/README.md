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

| 파일                                      | 역할                                                                                                       |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `RaidStage.uplugin`, `RaidStage.Build.cs` | 런타임 모듈. `ProceduralMeshComponent`, `Sockets`, `Networking`, `AssetRegistry`를 쓴다                    |
| `StageCore.h`, `StageCore.cpp`            | 엔진을 모르는 코어. 세션, 모델 보고, 노드 복사본, 포즈 샘플, 정적 요소, 열두 드로를 Unreal 공간으로 만든다 |
| `StageContract.h`, `StageContractJson.h`  | 생성한 계약                                                                                                |
| `StageJson.h`                             | JSON 읽기와 쓰기                                                                                           |
| `RaidStageLink.h`, `RaidStageLink.cpp`    | 127.0.0.1의 TCP 포트에서 호스트 하나를 받아 줄 단위 봉투를 주고받는다                                      |
| `RaidStageActor.h`, `RaidStageActor.cpp`  | 코어의 장면을 컴포넌트로 옮긴다                                                                            |

봉투는 Unity 데스크톱 호스트와 같은 `{"session", "kind", "data"}` JSON이고 한 줄에 하나다. 호스트가 `open`, `options`, `stage`, `models`, `frame`, `close`를 보내면 엔진은 `hello`, `stage`와 `models`마다 `report`, 실패하면 `failed`로 답한다. 한 틱에 받은 프레임 중 마지막 것만 그리고, `models` 앞에 온 프레임은 모델을 불러오기 전에 그린다. `ARaidStageActor`를 레벨에 놓고 플레이하면 `Port`(기본 7782)에서 호스트를 기다린다. `ReplayFile`에 하네스의 `session.jsonl`을 주면 포트 대신 그 파일을 틱마다 한 묶음씩 재생한다.

- 정적 요소: 지면은 정점 색, 높이, 텍스처 반복을 담은 절차적 메시다. 텍스처는 `TextureFolder/<에셋 이름>`에서 찾는다. 바위와 블록은 단위 메시다.
- 모델: `ModelFolder/<asset>`의 스켈레탈 메시, 없으면 스태틱 메시를 쓰고, 둘 다 없으면 Unity처럼 회색 원기둥(지름 0.8m, 높이 1.8m)으로 대신한다. 클립은 `ModelFolder/<asset>/` 폴더의 애니메이션 시퀀스 이름이고, 상자는 가져온 경계 상자로 잰다.
- 드로: 단위 메시(모양 여섯 개, 원판, 부드러운 원판, 화면 사각형)를 함께 쓰는 풀과 자기 메시를 만드는 풀(고리, 부채꼴, 폴리라인, 막대, 안개, 궤적)에서 꺼내 쓰고, 프레임이 쓰지 않은 항목은 숨긴다. 자기 메시는 모양이 바뀔 때만 다시 만든다. 글자는 `UTextRenderComponent`다.
- 카메라와 빛: 액터의 카메라를 시점으로 쓰고, 해와 윤곽광은 방향광, 안개는 지수 높이 안개, 배경은 색을 칠한 구다.

재질은 액터 속성으로 넣는다. 모두 벡터 매개변수 `Color`에 정점 색을 곱한다: `LitMaterial`(빛을 받는 불투명, 텍스처 매개변수 `Texture`), `InkMaterial`(무광, 반투명, 양면), `AdditiveMaterial`(더하기 혼합), `ShellMaterial`(외곽이 밝은 껍질). 비워 두면 엔진의 `BasicShapeMaterial`로 대신한다.

## 호스트 프로젝트

`RaidHost.uproject`는 플러그인을 여는 가장 작은 C++ 프로젝트다. 엔진 플러그인을 기본으로 끄고(`DisableEnginePluginsByDefault`) `RaidStage`와 그 의존만 켜므로, 소스 빌드 엔진에서도 에디터 대상 전체를 빌드하지 않는다. 게임 모드 `ARaidHostGameMode`가 `ARaidStageActor`를 놓고 그 카메라로 본다.

```powershell
<엔진>\Engine\Build\BatchFiles\Build.bat RaidHostEditor Win64 Development -Project=<저장소>\engines\unreal\RaidHost.uproject
<엔진>\Engine\Build\BatchFiles\Build.bat ShaderCompileWorker Win64 Development
<엔진>\Engine\Binaries\Win64\UnrealEditor.exe <저장소>\engines\unreal\RaidHost.uproject -game -windowed -ResX=1280 -ResY=720 -RaidReplay=<session.jsonl> -RaidShots=<폴더>
```

`-RaidReplay`는 포트 대신 기록 파일을 재생하고, `-RaidPort`는 포트를 바꾼다. `-RaidShots`를 주면 `-RaidShotEvery`초(0.5)마다 `-RaidShotCount`장(8)을 찍고 끝낸다. 하네스의 `session.jsonl`은 세션을 닫으며 끝나므로, 화면을 보려면 첫 세션의 두 번째 프레임까지만 남긴 파일을 재생한다. 처음 실행하면 셰이더를 컴파일하느라 몇 분 걸린다.

## 확인한 것과 확인하지 못한 것

Unreal 5.9 프리뷰 2에서 플러그인과 호스트를 경고 없이 컴파일하고, 하네스 장면을 재생해 지면, 바위, 모델 대신 원기둥, 고리, 원판, 부채꼴, 폴리라인, 모양, 막대, 글자가 제자리에 그려지는 것을 보았다. 상자와 구의 바깥면이 빛을 받으므로 감기 순서(반시계가 앞면)가 맞다. 기본 글꼴에 한글이 없어 `기절`이 네모로 보인다. 한글 글꼴 에셋을 `UTextRenderComponent`에 넣어야 한다.

아직 Babylon 화면과 나란히 비교하지 않은 것은 다음과 같다.

- 글자 폭 추정(라틴 문자 0.55, 그 밖 1.0 줄 높이), 빛 세기 단위(`LuxPerIntensity`), 안개 거리, 원평면.
- 뼈에 붙은 모양과 궤적 머리의 뼈 공간 축. 가져온 뼈의 축이 게임 축과 다를 수 있다.

아직 하지 않은 것은 다음과 같다.

- 호스트: 브라우저의 게임 세션을 TCP로 잇는 중계나 데스크톱 셸이 없다. 그래서 설정의 렌더러 목록에 Unreal을 넣지 않았다.
- 포즈: 몸 전체 샘플 중 가중치가 가장 큰 클립 하나만 재생한다. 코어는 부위별 샘플을 만들지만, 부위별 레이어를 적용하려면 애니메이션 블루프린트가 필요하다.
- 표현: 빛 무늬(`Ink.pattern`)는 가장자리로 흐려지는 메시로, 체력 막대는 정점 색 사각형으로 대신하고, 붓 결과 보호막 무늬는 없다. 색조, 번쩍임, 마감, 부위 조준, 텍스처 이동, `Ink.texture`, 글자 외곽선, 채움광, 그림자 상자는 적용하지 않고, 무기 날 측정(`ModelReport.edges`)도 보고하지 않는다. `Hello`는 그래픽 기능을 하나도 알리지 않는다.
