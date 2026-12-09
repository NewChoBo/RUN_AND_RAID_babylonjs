# 성문 돌파 스타터

기존 맵 에디터에서 성문과 규칙을 편집하고 롱샷으로 플레이할 수 있는 로컬 웹 프로젝트다. 편집 화면은 Babylon, 플레이 화면은 Babylon과 Three를 지원한다. 제3자 에셋이 포함된 설치본은 로컬 제작 검증용이다.

## 설치와 실행

Node.js 22.12 이상과 개발 의존성이 설치된 저장소에서 아래 PowerShell 명령을 실행한다. 새 프로젝트 폴더는 저장소 밖에 둔다.

```powershell
npm run creator:pack
$projectDir = Join-Path $env:TEMP ('my-gate-' + [guid]::NewGuid())
Copy-Item examples/gate-starter $projectDir -Recurse
Copy-Item output/creator-kit/run-and-raid-gate-editor-0.1.0.tgz (Join-Path $projectDir gate-editor.tgz)
Set-Location $projectDir
npm install --offline ./gate-editor.tgz
npm run build
python -m http.server 8080 --bind 127.0.0.1 --directory dist
```

브라우저에서 `http://127.0.0.1:8080`을 연다. 첫 빌드가 `project.json`에 v2 성문 샘플을 복사한다. 다음 빌드부터는 작업 폴더에 있는 맵 파일을 읽는다.

## 성문과 승리 조건 편집

1. **맵 편집 → 장면**에서 성문을 고르고 바닥을 클릭하거나 Enter로 중앙에 놓는다. 인스펙터에서 X·Z와 크기를 조정한다. 기존 성문을 교체하려면 장면 오브젝트 목록에서 먼저 선택해 삭제한다.
2. **규칙**에서 플레이 시점을 3인칭, 승리 목표 점수를 2로 설정한다. **이벤트**에서 성문 파괴 이벤트를 고르고 파괴 대상을 새 성문, 소속을 **적군 · 플레이어가 공격**, 동작을 **점수 추가**, 추가 점수를 2로 지정한다.
3. **플레이 테스트 → 롱샷**으로 확인한다. 3인칭은 전장 클릭으로 조준을 시작하고 W로 이동하며 좌클릭 또는 F로 발사한다. Esc로 마우스를 해제한다.
4. 편집기로 돌아와 **로비로 → 맵 파일 저장**을 누른다. 받은 파일을 프로젝트의 `project.json`에 저장하고 다시 빌드한다. 편집 중에는 브라우저에 자동 저장한다. 새 브라우저 프로필에서도 완성 맵을 열 수 있는 배포 단위는 `dist/`다.

## 스크립트 규칙

[rules.js](rules.js)의 `events(map)`은 맵 ID와 이름을 받아 스크립트 이벤트를 등록한다. 각 이벤트의 `when` 함수는 틱, 틱 속도, 플레이어 위치와 전투 상태를 읽고 조건이 맞으면 `true`를 반환한다. 샘플은 성문 체력이 절반 이하로 떨어진 첫 틱에 메시지를 표시한다. `action`에는 승리·패배·점수·메시지를 지정할 수 있다. 이벤트마다 고유 ID를 쓰고, 조건은 입력 상태만으로 판단하도록 작성한다. 편집기 이벤트 다음 순서로 한 번씩 실행하며 경기가 끝나면 멈춘다. 코드는 프로젝트의 JS 모듈에 두고 맵 파일에는 데이터만 저장한다.

스크립트를 수정한 뒤 `npm run build`를 실행한다. 브라우저·TypeScript 진입점은 `@run-and-raid/gate-editor`의 `openEditor`, `EditorProject`, `MapScriptEvent`다. Node 빌드는 `@run-and-raid/gate-editor/build`의 `copyEditor`로 실행 파일과 에셋을 복사한다. 빌드 결과는 정적 HTTP 서버에서 제공할 수 있다.
