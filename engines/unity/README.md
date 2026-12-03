# Unity 생존전 연습장

Unity 6000.6.0f1에서 [공용 TypeScript 생존전 세션](../../src/game/survivors/practice-session.ts)을 PuerTS QuickJS로 실행한다. Unity는 입력을 받아 30Hz 게임 틱으로 전달하고, 위치·체력·모션·카메라 스냅샷을 읽어 그린다. 해머와 슬라임의 모델은 저장소의 GLB를 glTFast로 가져온다. 지형의 색과 소품 배치는 웹과 같은 생존전 데이터를 사용한다. [PuerTS 3.0.2](https://github.com/Tencent/puerts/releases/tag/Unity_v3.0.2)

저장소 루트에서 웹 개발 의존성을 설치한 뒤 PowerShell로 준비한다.

```powershell
npm ci
./engines/unity/setup.ps1
```

스크립트는 PuerTS Core와 QuickJS를 프로젝트 내부에 가져오고, TS 번들을 만든 다음 Unity 에디터에서 이동·점프·양방향 피격을 150틱 검사한다. 기본 위치 외에 에디터를 설치했다면 `-Editor`로 `Unity.exe` 경로를 넘긴다. 이미 다운로드한 배포 압축본을 사용하려면 `-PackageDirectory`를 넘긴다. 코어를 변경한 뒤에는 스크립트를 다시 실행해 Unity용 번들을 갱신한다.

Windows에서 처음 의존성을 설치할 때 Package Manager가 `EPERM`으로 실패하면, 저장소 루트를 빈 드라이브 문자에 `subst R: (Get-Location).Path`로 매핑하고 `Set-Location R:\`에서 다시 실행한다.

Unity Hub에서 `engines/unity`를 열고 `Assets/Scenes/Practice.unity`의 Play를 누른다. 이동은 WASD 또는 방향키, 점프는 Space, 스킬은 1–4다. 마우스는 조준과 수동 평타에 쓰며 Tab으로 자동 평타를 전환한다.

```powershell
./engines/unity/setup.ps1 -BuildWindows
./engines/unity/Builds/Windows/RaidPractice.exe
```

웹은 Unity Hub에서 같은 버전의 Web Build Support를 설치하고 아래 명령을 저장소 루트에서 실행한다.

```powershell
./engines/unity/setup.ps1 -BuildWeb
python -m http.server 8096 --bind 127.0.0.1 --directory engines/unity/Builds/Web
```

브라우저에서 `http://127.0.0.1:8096/`를 열어 같은 연습장을 실행한다. 로컬 Python 서버에서 그대로 로드할 수 있도록 웹 빌드 압축을 끈다. [Unity 웹 빌드 서버 설정](https://docs.unity.com/en-us/engine/6000.0/manual/platform-specific/webgl/building-distribution/deploying)

Windows와 웹 빌드에 생존전 연습장이 포함된다. 마차전, 멀티플레이, 웹과 같은 애니메이션 레이어 혼합과 스킬 FX는 별도 작업이다.
