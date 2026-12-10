# 맵 표준 패키지와 업로드 설계안 (자체 맵 편집기 대체)

기준: 브랜치 `refactor/next-goals-stage1`, 2026-12-10. 읽기 전용 조사로 쓴 설계안이다. 웹 검색은 하지 않았다. 외부 도구의 동작 중 저장소에서 확인할 수 없는 부분은 **확인 필요**라고 적었다.

## 0. 요약

1. 지금 편집기(약 2,500행)는 안뜰 템플릿(28×32m) 위에 팔레트 모델 8종과 안뜰 블록을 놓고, 데이터 규칙(조건 6종·행동 4종)을 붙이고, 브라우저 `localStorage`의 v2 묶음에 저장하고, 생존전 훈련장으로 시험 플레이한다. 이 맵을 읽는 곳은 생존전 훈련장(`map-battle`)과 스타터 패키지뿐이다. 마차전·아레나·온라인 방은 편집기 맵을 읽지 않는다.
2. 표준은 **도구 중립**으로 잡는다. 교환 형식은 **glb 하나 + 노드 `extras.rr`의 마커 데이터**다. 변환기는 glb의 JSON 청크와 정점만 읽고, `.babylon`·스크립트 번들·도구 고유 메타데이터는 읽지 않는다. Blender(사용자 속성 → extras)를 1순위 경로로, Babylon Editor와 Unity는 "같은 extras를 쓰는 내보내기 도우미"로 둔다.
3. 변환은 `packages/map-kit`(새 패키지, 엔진·DOM 의존 없음)에서 glb → 엔진 중립 `MapData` JSON으로 한다. 경기 코어는 지금처럼 `TerrainSpec`만 안다. 충돌은 명시 마커 상자가 기본이고, 메시 자동 굽기는 이미 있는 `tools/terrain/bake-colliders.mjs`의 복셀 알고리즘을 패키지로 옮겨 변환 시점에 한 번만 돌린다. 지면 메시는 높이 격자로 샘플링하며, 이것만 코어에 새 지형 모양(`heightfield`)이 필요하다.
4. 업로드는 `.rrmap`(zip: `map.glb` + `manifest.json` + 썸네일) 형식으로 받는다. 실행 가능한 파일은 거부하고 extras는 허용 목록에 있는 키만 읽는다. 서버가 다시 변환해서 정규화한 JSON의 SHA-256을 맵 ID로 쓴다. 지금 저장소에는 HTTP 서버나 파일 저장소가 없어서 업로드 API와 객체 저장소는 새로 만들어야 한다. Photon에는 해시만 싣고, 참가자는 받은 파일의 해시를 확인한 뒤 RULES-ROADMAP 4-3의 핸드셰이크로 대조한다.
5. 브라우저 안에서 바로 하던 시험 플레이는 "맵 열기(파일 끌어놓기 → 검증 보고 → 훈련장)" 화면과 `rr-map dev`의 파일 감시·자동 새로고침으로 대체한다. 이렇게 하면 웹만 쓰는 사람은 맵을 만들 수 없게 된다. 이 손실은 받아들이는 쪽으로 제안한다. 지금 편집기는 3단계(새 경로로 성문 돌파 샘플을 재현한 뒤)에서 지운다.

---

## 1. 지금 맵 편집기가 하는 일

### 1-1. 기능 목록

| 항목               | 지금 동작                                                                                                                                                                                                                               | 근거                                                                                                                               |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| 맵 크기·템플릿     | 안뜰 `courtyard`(28×32m, 칸 0.5m, 바닥 높이 0)로 고정. 바깥 벽 4개와 단상·벽 블록이 초기 조각                                                                                                                                           | `src/content/terrain/courtyard.ts:3-20`, `map-draft.ts:36-40`                                                                      |
| 지형 블록          | 안뜰의 `platform`·`wall` 블록을 종류별로 하나씩 팔레트에 둔다. 배율에 따라 `halfX/halfZ/top`이 늘어난다. 경사로·위험 지대·언덕은 편집할 수 없다                                                                                         | `map-draft.ts:20,31-35,128-137`                                                                                                    |
| 소품 배치          | 팔레트 모델 8종(`crate, barrel, tent, tree-a, home-a, tower-a, wall-gate, well`), 위치 X·Z와 배율 0.25~3. 회전과 높이(Y)는 없다. 맵 경계 안으로 맞춘다(`fitPiece`)                                                                      | `map-draft.ts:9-18,58-69`                                                                                                          |
| 충돌               | 소품 충돌은 모델 메시를 복셀로 미리 구운 상자(`medieval-colliders.ts`, 생성 파일)를 배율에 맞춰 쓴다(`propPlacement`). 블록은 지형 모양 그대로                                                                                          | `medieval-props.ts:131-161`, `tools/terrain/bake-colliders.mjs`                                                                    |
| 파괴 가능한 구조물 | 규칙의 `destroyed` 조건이 가리키는 소품만 구조물(`MapStructureSpec`)이 되고, 편(`side`: defend/attack → team 0/1)을 갖는다                                                                                                              | `map-draft.ts:119-157`, `src/game/structures/map-structures.ts:10-19`                                                              |
| 스폰               | 편집 불가. 안뜰 `spawn: {x:0,z:-4}` 하나. 상대 AI 배치는 훈련장이 정한다                                                                                                                                                                | `courtyard.ts:9`, `map-draft.ts:38`                                                                                                |
| 규칙·이벤트        | 시점(`quarter`/`third`), 목표 점수, 제한 시간, 이벤트 목록. 조건: `start`, `kills`, `soleSurvivor`, `destroyed`, `elapsed`, `region`(원, 반경 0.5~16m). 행동: `win`, `lose`, `score`, `message`                                         | `src/game/session/map-scenario.ts:1-26`, `map-project.ts:29-55`                                                                    |
| 스크립트 이벤트    | 스타터 프로젝트의 JS 함수 `when(frame) => boolean`을 데이터 이벤트 다음에 실행한다. **신뢰하는 프로젝트 모듈 전제**다                                                                                                                   | `map-scenario.ts:38-49`, `examples/gate-starter/rules.js`, `map-playtest.ts:31-47`                                                 |
| 저장 형식          | `localStorage`의 `run-and-raid.map-editor.library.v2`에 `MapLibrary{version:2, active, maps: EditorMap[]}`를 저장한다. 맵 하나에는 버전이 없다. v1 단일 맵 키를 옮겨 오는 경로가 있다. 스타터는 같은 묶음을 `project.json`으로 저장한다 | `map-project.ts:4-21,64-98`, `map-editor.ts:48-50,272-280`                                                                         |
| 편집 뷰            | Babylon 전용 직교 카메라 뷰(확대·이동·맞춤, 조각 선택, 바닥 클릭 배치). 되돌리기와 키보드 단축키가 있다                                                                                                                                 | `src/platform/browser/babylon/map-editor-view.ts`(254행), `src/presentation/terrain/editor-scene.ts`(80행), `map-editor.ts`(539행) |
| 시험 플레이        | 생존전 훈련장 경기를 `draftFieldMap` 결과로 열고, `MapScenarioRun`을 `afterStep`에서 돌리고, 진행 HUD(처치·생존·구조물 체력·점수·시간)를 그린다. 렌더러는 Babylon과 Three 중 고르고, 영웅은 고를 수 있다                                | `src/features/map-editor/map-playtest.ts`                                                                                          |
| 배포               | `@run-and-raid/gate-editor` 0.1.0 로컬 tgz(편집기와 훈련장을 묶은 번들, 에셋 복사), 성문 돌파 스타터                                                                                                                                    | `tools/creator-kit/*`, `examples/gate-starter/`, `examples/maps/gate-break.json`                                                   |

### 1-2. 이 맵을 읽는 곳

- **편집기 맵(`EditorMap`)**: `map-playtest.ts` → `practice-fields.ts`의 훈련장 → `hero-practice.ts`(`encounter = 'map-battle'`, `MapStructures`) 경로 하나뿐이다. 그 밖에는 테스트 4개와 creator-kit이 읽는다.
- **공식 맵(코드)**: `fieldMaps.proving`과 `fieldMaps.village`(`field-maps.ts`)는 생존전·영웅 연습·`practice-frame/scene`이 읽는다. `courtyard`는 아레나 데스매치(`src/game/arena/deathmatch.ts:1,31`)가 직접 가져온다. 마차전은 지형 맵을 쓰지 않는다(도로).
- **온라인**: Photon 방(`arena-room.ts:334`의 방 이름은 `arena-3-${mode}-${version}-${code}`)에는 맵 식별자가 없다. 맵이 하나(안뜰)뿐이라 지금은 문제가 되지 않는다.

### 1-3. 맵 데이터가 코어·드라이버에서 쓰이는 방식

| 소비자                       | 쓰는 것                                                                                                                                                                                                                            | 성질                                                                                                                                                   |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 경기 코어 `src/game/terrain` | `TerrainSpec{sizeX,sizeZ,cell,base,shapes[],placements[],spawn}` → `buildTerrain`이 칸 격자로 굽는다(558행). 질의는 `groundAt/supportAt/move/rayBlocked/hazardAt`, 유동장(`flow-field.ts`)                                         | 결정론의 바탕이다. 렌더 메시는 묻지 않고 축 정렬 상자·경사로·타원 언덕만 다룬다. 배치물 회전은 **90도 단위**(`turns`)만 지원한다(`terrain.ts:103-108`) |
| 구조물 `src/game/structures` | `MapStructureSpec`(placement 색인, team, 상자 크기) → 체력, 파괴 시 `removePlacement`로 충돌 제거                                                                                                                                  | 결정론                                                                                                                                                 |
| 규칙 `MapScenarioRun`        | 이벤트 데이터 + (선택) 스크립트 함수                                                                                                                                                                                               | 데이터 이벤트는 결정론이다. 스크립트는 작성자가 결정론을 지켜야 한다                                                                                   |
| 표현 `src/presentation`      | `FieldMap.props`(모델 이름·배율) → `ModelSpec`·노드, 상자는 `InstancesSpec`, 단상 윗면은 `GroundSpec.heights`                                                                                                                      | 렌더 전용                                                                                                                                              |
| Babylon·Three 드라이버       | 엔진 계약 1.0의 `ModelSpec.url`로 glb를 런타임에 읽는다                                                                                                                                                                            | 업로드한 glb를 그대로 그릴 수 있다                                                                                                                     |
| Unity 드라이버               | 해머·슬라임 생존전의 **열린 들판만** 그린다(`PracticeTerrain.cs`: 색조 격자 + `Prop{kind: rock/stone}` 상자). `TerrainSpec` 맵·소품 모델을 그리는 경로는 없다. `ModelSpec.asset`은 "미리 가져온 에셋 이름"을 뜻한다(`stage.ts:80`) | 맵 지원 자체가 없다. 단 `com.unity.cloud.gltfast` 6.21.0이 `Packages/manifest.json`에 있어 런타임 glb 로드는 가능하다                                  |

---

## 2. 각 항목을 어떻게 옮기는가

범례: **도구** = 제작 도구(Blender, Babylon Editor, Unity)의 기본 기능으로 된다 / **마커** = 표준 패키지의 마커(`extras.rr`)로 된다 / **변환** = 변환기가 자동으로 만든다 / **불가** = 대체할 수 없거나 범위에서 뺀다.

| 지금 기능                                       | 새 경로                                                                                             | 분류                 | 비고                                                                                                                                                                  |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------- | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 맵 크기·경계                                    | 루트(씬) 노드의 `rr.map{sizeX,sizeZ,cell,base}`. 없으면 `rr.bounds` 상자 마커의 AABB를 쓴다         | 마커                 | 안뜰 고정 제약이 없어진다                                                                                                                                             |
| 소품 배치(위치·배율)                            | 도구의 변환 기즈모                                                                                  | 도구                 | 자유 회전·Y 이동도 된다. 다만 충돌은 90도 단위만 표현하므로 아래 충돌 규칙을 따른다                                                                                   |
| 소품 외형·재질·조명·하늘                        | 도구가 만든 glb(PBR, KTX2/webp)                                                                     | 도구                 | 조명과 하늘은 glTF에 표준이 없다(`KHR_lights_punctual`은 점·스포트·방향광만 있다). 환경은 `rr.environment` 프리셋 이름으로 받는다. 업로드 맵은 임의 HDR을 받지 않는다 |
| 지형 블록(platform/wall)                        | 노드 `rr.collider{kind:'platform'\|'wall'}`. 노드의 로컬 AABB × 월드 변환에서 축 정렬 상자를 만든다 | 마커                 | yaw가 90도 배수에서 ±0.5° 넘게 벗어나면 오류를 낸다(자동 굽기를 쓰라고 안내)                                                                                          |
| 경사로·위험 지대·언덕                           | `rr.ramp{axis}`, `rr.hazard{effect:'pit'\|'mire'}`, `rr.hill`. 크기는 노드 AABB에서 얻는다          | 마커                 | 지금 편집기는 이 세 가지를 못 만든다. 새 경로에서 처음 열린다                                                                                                         |
| 소품 충돌(메시에서 굽기)                        | 노드 `rr.collider{kind:'auto', voxel?}` → 변환 시점에 복셀 굽기 → 상자 목록                         | 변환                 | `bake-colliders.mjs`의 알고리즘을 그대로 옮긴다. 자유 회전 메시도 축 정렬 상자로 근사한다                                                                             |
| 충돌 없는 장식                                  | 마커가 없는 메시. 기본값은 "충돌 없음"                                                              | 도구                 | 기본값을 명시해야 한다. 마커 누락으로 벽이 뚫리는 일은 검증 경고로 잡는다(아래 4-3)                                                                                   |
| 지면(굴곡 있는 땅)                              | 노드 `rr.ground` → 변환기가 칸마다 아래로 광선을 쏴 높이 격자를 만든다                              | 변환 + **코어 변경** | `TerrainShape`에 `heightfield`가 없다. TERRAIN.md의 초기 설계(`heights: Int16Array`, cm)를 되살려 추가해야 한다                                                       |
| 스폰                                            | `rr.spawn{team, slot?, role?}` (노드 위치·yaw)                                                      | 마커                 | 지금은 편집할 수 없다. RULES-ROADMAP 3-3("출생점을 맵 데이터로")과 바로 이어진다                                                                                      |
| 파괴 구조물                                     | `rr.structure{id, team, hp?}` + `rr.collider`                                                       | 마커                 | 지금은 `destroyed` 조건이 가리켜야만 구조물이 된다. 새 경로에서는 명시적으로 표시한다                                                                                 |
| 구역 트리거(`region`)                           | `rr.region{id, shape:'circle'\|'box'}` 노드. 이벤트는 `region` 조건에서 `id`로 참조한다             | 마커                 | 원형만 되던 제약이 풀린다                                                                                                                                             |
| 점령 지점(후보)                                 | `rr.capture{id, radius, team?}`                                                                     | 마커                 | 배틀로얄 `CaptureRule` 후보(RULES-ROADMAP 5)의 데이터 자리만 예약한다. 의미는 모드 레시피가 정한다                                                                    |
| 데이터 규칙(조건·행동·목표 점수·제한 시간·시점) | 루트 노드 `rr.scenario`(지금 `MapScenario` JSON과 같은 모양, 버전 포함)                             | 마커                 | 도구 인스펙터에서 긴 JSON을 쓰기 불편하다. Babylon Editor 마커 스크립트나 업로드 화면의 규칙 폼으로 보완한다(5-2)                                                     |
| 스크립트 이벤트(JS `when`)                      | **업로드 맵에서는 불가.** 공식 맵과 로컬 신뢰 프로젝트에서만 쓴다                                   | 불가                 | 보안 원칙(4-2). 필요한 조건은 데이터 조건 종류를 늘려서 받는다(예: `structureHp{object, below}`는 성문 절반 샘플을 대체한다)                                          |
| 편집 중 자동 저장·되돌리기                      | 도구 기능                                                                                           | 도구                 |                                                                                                                                                                       |
| 다중 맵 묶음(`MapLibrary`)                      | 맵 하나 = 파일 하나                                                                                 | 불가(필요 없음)      | FRAMEWORK.md도 "맵 하나를 버전 붙은 파일로"를 목표로 적고 있다(168행)                                                                                                 |
| 브라우저 즉시 시험 플레이                       | "맵 열기" 화면 + `rr-map dev` 감시 새로고침                                                         | 일부 대체            | 5-1 참고                                                                                                                                                              |
| 웹 안에서 만들기                                | —                                                                                                   | 불가                 | 5-2 참고                                                                                                                                                              |

---

## 3. 맵 표준 패키지 설계

### 3-1. 교환 형식: glb + `extras.rr`

- **왜 glb extras인가.** glTF 2.0은 노드·씬·메시·재질마다 자유 JSON `extras`를 허용한다. 모든 도구가 glb를 내보내고, 변환기는 JSON 청크만 읽으면 된다. 그래서 도구 하나에 묶이지 않는다. `.babylon`을 직접 읽으면 Babylon 직렬화 형식(버전마다 바뀜)과 스크립트 메타데이터 구조에 묶인다.
- **이름공간.** 마커는 `node.extras.rr`(객체) 하나만 읽는다. 다른 키는 무시한다. 장면 단위 값(`rr.map`, `rr.scenario`, `rr.environment`)은 `scenes[scene].extras.rr` 또는 이름이 `rr:map`인 빈 노드에 둔다. 씬 extras를 내보내지 않는 도구가 있으므로 노드 방식을 정식으로 둔다.
- **평탄 키 대안.** Blender 사용자 속성은 중첩 객체를 다루기 불편하다(입력 UI는 스칼라 위주이고, IDProperty 그룹은 되지만 UI가 거칠다). 그래서 `rr.kind = "spawn"`, `rr.team = 0`처럼 `rr.`으로 시작하는 평탄 키도 같은 의미로 받는다. 변환기가 처음에 둘을 하나의 정규 형태로 접는다.
- **마커 어휘(v1).**

| `kind`      | 필드                                              | 크기·위치 출처                            |
| ----------- | ------------------------------------------------- | ----------------------------------------- |
| `map`       | `sizeX, sizeZ, cell=0.5, base=0, environment?`    | 값                                        |
| `collider`  | `type: wall\|platform\|auto`, `voxel?`, `bottom?` | 노드 로컬 AABB × 월드 변환 / 메시 복셀    |
| `ramp`      | `axis: x\|z`(생략 시 긴 축)                       | AABB, `from/to` = AABB 아래·위            |
| `hazard`    | `effect: pit\|mire`                               | AABB                                      |
| `hill`      | —                                                 | AABB(타원 내접), `top` = AABB 높이        |
| `ground`    | `cell?`                                           | 메시를 광선으로 샘플링                    |
| `spawn`     | `team, slot?, role?`                              | 위치·yaw                                  |
| `structure` | `id, team, hp?`                                   | 같은 노드나 자식의 collider               |
| `region`    | `id, shape: circle\|box`                          | AABB(원은 반경 = max(halfX, halfZ))       |
| `capture`   | `id, radius?, team?`                              | 위치                                      |
| `scenario`  | `MapScenario` + `view`                            | 값                                        |
| `hidden`    | —                                                 | 렌더에서 빼는 마커용 메시(충돌 상자 표시) |

- **좌표계.** glTF는 오른손 좌표계(+Y 위, +Z 앞, +X는 모델 기준 왼쪽)이고, 게임 공간은 +X 오른쪽·+Y 위·+Z 앞이다(`engine-driver-three/src/game-coordinates.ts:1`은 게임 공간을 "왼손"이라 부른다). 그래서 변환기는 **x를 반전**해야 한다. 렌더 쪽에서도 같은 반전을 적용해야 충돌과 그림이 맞는다. 지금 `bake-colliders.mjs`는 반전하지 않는다. KayKit 모델은 좌우가 거의 대칭이라 드러나지 않았을 수 있다. **확인 필요**: 비대칭 시험 모델 하나로 Babylon 로더의 `__root__` 반전과 비교해 규약을 고정한다.

### 3-2. 도구별 경로 평가

| 도구                          | extras를 만드는 방법                                                                                                                                                                                                                                                                                                                                                                     | 평가                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Blender**(1순위)            | 오브젝트 사용자 속성(Custom Properties) → glTF 내보내기 옵션 "Include › Custom Properties"를 켜면 노드 `extras`로 나간다. 패키지가 Blender 애드온(`rr_markers.py`)을 준다: N 패널에서 마커 종류를 고르면 평탄 키를 채운다. 빈 오브젝트(Empty)를 스폰·구역 마커로, 와이어 큐브를 충돌 상자로 쓴다                                                                                         | 표준 경로로 확실하다. 저장소에 이미 Blender 파이프라인(`tools/assets/*.py`, `docs/assets/BLENDER-PIVOTS.md`의 사용자 속성 `max_node_name` 등)이 있어서 운영 경험을 재사용할 수 있다. Empty는 glTF에 메시 없는 노드로 나가 위치·회전이 유지된다                                                                                                                                                                                                                                                                                                                                   |
| **Babylon Editor**(편의 도구) | 노드에 마커 스크립트(`babylonjs-editor-tools` 데코레이터 `@visibleAs*`로 인스펙터 노출)를 붙인다. 내보낼 때 우리가 주는 **내보내기 단계**가 스크립트 속성값을 `node.metadata.gltf.extras.rr`로 복사하고, Babylon `GLTF2Export`로 glb를 쓴다                                                                                                                                              | **확인 필요**: (a) Editor가 스크립트 속성값을 `metadata`의 어느 경로에 저장하는지(버전마다 다를 수 있다), (b) `@babylonjs/serializers`의 glTF 내보내기가 `metadata.gltf.extras`를 노드 extras로 쓰는지(로더는 extras를 `metadata.gltf.extras`로 읽는다. 내보내기 쪽 지원 여부와 버전을 확인해야 한다). 안 되면 우리 내보내기 단계가 glb JSON 청크에 extras를 직접 끼워 넣는다(glb 재작성은 쉽다). **변환기는 `.babylon`과 스크립트 번들을 읽지 않는다.** 마커 스크립트는 런타임에 아무 일도 하지 않는 순수 데이터 클래스다. `pack`이 만드는 스크립트 번들은 업로드에 넣지 않는다 |
| **Unity**                     | `engines/unity`에 `Assets/MapKit/`(에디터 전용 어셈블리)를 둔다: 마커 컴포넌트(`RrSpawn`, `RrCollider`, `RrRegion` 등)와 "Export .rrmap" 메뉴. 저장소에 있는 glTFast 6.21의 내보내기 API로 glb를 쓴 뒤 extras를 JSON 청크에 끼워 넣는다(glTFast 내보내기에 extras 훅이 있는지 **확인 필요**). UnityGLTF를 쓰면 내보내기 플러그인 훅이 있는 것으로 알지만 새 의존성이 된다(**확인 필요**) | 가능하다. 다만 Unity 좌표(왼손, +Z 앞, +X 오른쪽)는 게임 공간과 같고, 내보내기 도구가 glTF로 바꿀 때 x를 반전한다. 변환기가 다시 반전하면 원래대로 돌아온다. 시험 맵으로 왕복을 검증해야 한다                                                                                                                                                                                                                                                                                                                                                                                    |

**Unity로 맵 만들기(지형 메시화 포함).** Unity `Terrain`은 메시가 아니어서 glTF로 나가지 않는다. 내보내기 메뉴가 다음을 한다.

1. Terrain 높이맵을 `cell`(기본 0.5m) 간격 격자 메시로 만든다. 큰 맵은 64×64 칸 조각으로 나누고, 렌더 LOD는 도구 밖 일로 둔다. 이 메시에 `rr.kind = ground`를 붙인다. 스플랫 텍스처는 한 장의 베이크 텍스처(KTX2)로 굽는다.
2. 나무·디테일(Tree/Detail) 인스턴스는 개별 노드로 펼치고, 프로토타입에 붙은 `RrCollider`를 복사한다. 수가 예산을 넘으면 경고한다. 렌더용으로는 `EXT_mesh_gpu_instancing` 사용을 검토한다(드라이버 지원 **확인 필요**).
3. `Collider` 컴포넌트(BoxCollider)를 `rr.collider` 상자 마커로 옮기는 옵션을 둔다. MeshCollider는 `auto`(복셀)로 옮긴다.

이렇게 해도 결과물은 같은 `.rrmap`이다. 변환기는 Unity에 대해 아무것도 모른다.

### 3-3. npm 패키지 구성

새 작업 공간 패키지 `packages/map-kit`(`@run-and-raid/map-kit`)를 둔다. AGENTS.md의 패키지 규칙("자기 파일만 참조")을 따라 `src/`를 가져오지 않는다. 게임 코어의 `TerrainSpec`으로 바꾸는 일은 `src/content/terrain/map-package.ts` 어댑터가 맡는다.

```
packages/map-kit/
  src/
    schema/        marker.ts (as const 종류 + 유니온), map-data.ts (MapData v1), scenario.ts
                   map-data.schema.json (생성물, 외부 도구용)
    glb/           read-glb.ts (JSON 청크·접근자 읽기: bake-colliders.mjs의 readGlb/accessor를 옮긴다)
                   write-extras.ts (내보내기 도우미용 extras 주입)
    convert/       markers.ts (extras 정규화: 평탄 키 → 객체)
                   boxes.ts (AABB × 변환 → 90도 상자, 각도 허용치)
                   voxel-colliders.ts (bake-colliders 알고리즘)
                   heightfield.ts (지면 광선 샘플링, cm 정수)
                   to-map-data.ts (진입점: glb bytes → {data, report})
    validate/      archive.ts (zip 구조·크기), budget.ts (삼각형·텍스처·재질), schema.ts,
                   gameplay.ts (스폰 수·서 있을 수 있는지·도달 가능한지)
    canonical.ts   정렬 키 JSON, 수치 양자화(mm), SHA-256
  bin/rr-map.mjs   check | convert | pack | dev
  editors/
    blender/rr_markers.py        (애드온)
    babylon-editor/markers.ts    (데이터 전용 마커 클래스 + 내보내기 단계)
    unity/ → engines/unity/Assets/MapKit 로 복사하거나 UPM 패키지로 배포(결정 필요)
```

- **경계.** 변환기의 `gameplay.ts`(도달 가능성)에는 유동장이 필요하다. 그런데 유동장은 `src/game/terrain/flow-field.ts`에 있다. 패키지가 `src/`를 가져올 수 없으므로 둘 중 하나를 고른다. (가) 도달 검사는 앱·서버 쪽 `src/content/terrain/map-package.ts`에서 코어로 수행한다. (나) 지형 굽기·유동장을 `packages/terrain-core`로 내린다. (가)를 권한다. 코어 이동은 범위가 크고 결정론 위험이 있다.
- **`MapData` v1(엔진 중립 JSON).**

```ts
interface MapData {
  format: 'rr-map';
  version: 1;
  terrain: {
    sizeX;
    sizeZ;
    cell;
    base;
    shapes: TerrainShape[];
    heightfield?: { cell; cm: number[] };
    placements: { x; z; y?; turns; colliders: TerrainCollider[]; render?: string }[];
  };
  spawns: { team; slot; x; z; yaw }[];
  structures: { id; team; hp?; placement }[];
  regions: { id; shape; x; z; halfX; halfZ }[];
  captures: { id; x; z; radius; team? }[];
  scenario?: MapScenario & { view: 'quarter' | 'third' };
  render: { glb: string /* 묶음 안 경로 */; hiddenNodes: string[]; environment?: string };
}
```

`TerrainShape`·`TerrainCollider`의 모양은 지금 `src/game/terrain/terrain.ts`와 **같은 필드**로 맞춘다. 어댑터는 복사만 하고 의미를 바꾸지 않는다. 패키지에 같은 타입을 두 번 적는 중복은 타입 대조 테스트(`satisfies`)로 묶는다.

- **어댑터 `src/content/terrain/map-package.ts`.** `MapData` → `FieldMap`(`spec`, `props`, `battle`)으로 바꾼다. `FieldMap.props`가 지금은 KayKit 모델 이름이어서, `render` 쪽을 "glb URL + 노드 목록"으로 받도록 `FieldMap`과 표현 계층에 새 분기가 필요하다. `FieldMapSource`에 `{ kind: 'package', data, assetBase }`를 더한다.
- **코어 변경(결과가 바뀔 수 있는 부분).**
  1. `TerrainShape`에 `heightfield`를 더한다. 쿼리 의미는 "칸마다 그 칸 높이의 바닥"이다. 칸 안 보간 여부는 결정해야 한다. 기존 `hill`처럼 연속면으로 할지, 칸 계단으로 할지에 따라 0.45m 걸음 규칙과 유동장이 달라진다. 기존 맵은 이 모양을 쓰지 않아 기준 경기가 그대로다.
  2. 스폰 목록: 아레나 `deathmatch.ts`의 `spawnRows/spawnColumns`가 맵 데이터를 읽게 한다. 이것은 RULES-ROADMAP 3-3과 **같은 작업**이므로 거기에 연결하고 따로 제안하지 않는다.
  3. `MapScenario`의 `region` 조건에 `regionId` 참조를 더하고, 조건 `structureHp`를 더한다.
- **결정론.** 변환 결과를 **mm 단위로 양자화**하고(높이 격자는 cm 정수) 키를 정렬한 JSON으로 만든다. 코어는 이 JSON만 받는다. 변환은 부동소수 연산을 쓰므로 Node와 브라우저에서 결과가 1ulp 다를 수 있다. 그래서 **서버 변환 결과만 정본**으로 삼는다. 클라이언트 변환은 미리보기에만 쓴다. 런타임 굽기(`buildTerrain`)는 지금과 같이 모든 참가자가 같은 JS로 돈다. Unity도 PuerTS QuickJS로 같은 TS 코어를 돌린다(README). 다만 QuickJS와 V8의 `Math.hypot/cos` 결과가 같은지는 **확인 필요**하다. 이것은 맵과 별개로 이미 있는 위험이다.
- **버전 관리.** 세 가지를 따로 올린다(FRAMEWORK.md "계약과 버전"의 규칙을 잇는다).
  - `marker` 어휘 버전(`rr.v`, 생략 시 1): 새 종류·필드를 추가할 때는 올리지 않는다. 의미가 바뀔 때만 올린다.
  - `MapData.version`: 저장 JSON 형식. 이전 판독기는 지우지 않는다.
  - `converterVersion`(패키지 semver): 같은 glb에서 다른 `MapData`가 나오면 major를 올린다. 서버는 원본 glb를 보관하므로 새 변환기로 다시 굽고 새 해시를 발급할 수 있다. 옛 해시는 리플레이용으로 남긴다.
  - 맵 해시는 **규칙 버전과 독립**이다. 방 일치 조건은 `(규칙 버전, 맵 해시)` 쌍이다.

### 3-4. 충돌·지형 추출 요약

| 원천             | 방법                                                                              | 결과                                                  | 비용                                                            |
| ---------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------- | --------------------------------------------------------------- |
| 명시 상자 마커   | 노드 AABB × 월드 행렬. yaw를 90도로 반올림하고, 허용치를 넘으면 오류              | `placements[].colliders` 또는 `shapes`(wall/platform) | 즉시. 권장 기본값                                               |
| `auto` 메시      | 월드 공간 삼각형 → 복셀(기본 0.25m) → 외부 공기 채우기 → 탐욕 병합(지금 알고리즘) | 상자 목록                                             | 메시당 수십 ms~초. 상자 수 상한 검증(예: 노드당 64, 맵당 4,000) |
| `ground` 메시    | `cell` 격자 중심마다 위에서 아래로 광선을 쏴 가장 높은 교차점을 cm 정수로 기록    | `heightfield`                                         | 격자 수 × 삼각형 BVH. 서버에서 한 번                            |
| 경사로·언덕·위험 | AABB에서 바로 만든다                                                              | 기존 모양                                             | 즉시                                                            |

렌더 메시와 충돌이 어긋나는 문제는 검증 단계의 **디버그 겹쳐 보기**(변환 결과 상자를 반투명으로 그림)로 작성자가 직접 확인하게 한다.

---

## 4. 업로드 설계

### 4-1. 형식 `.rrmap`

zip 하나:

```
manifest.json   { format:'rr-map-package', version:1, name, author, license, modes?: string[],
                  kitVersion, created }
map.glb         텍스처·버퍼 포함(외부 URI 금지)
thumbnail.webp  선택, ≤ 512×512
```

`.gltf`+외부 파일 형식은 받지 않는다. 경로 정규화와 URI 검사 범위를 줄이기 위해서다. `modes`는 목록 노출용 태그다. 코어는 이 값으로 분기하지 않는다(AGENTS.md "모드 이름으로 분기하지 않는다").

### 4-2. 보안: 스크립트는 실행하지 않고 데이터만 읽는다

- zip의 파일은 위 세 이름만 허용한다. 다른 파일이 하나라도 있으면 거부한다(`.js`, `.ts`, `.wasm`, `.html`, `.babylon`, 스크립트 번들 등). 경로 이탈(`..`, 절대 경로, 심볼릭 링크 항목)과 중복 이름도 거부한다.
- glb: `buffers[].uri`와 `images[].uri`는 없어야 한다(glb 내장만 허용). `data:`·`http(s):` URI도 거부한다. 확장은 허용 목록만 받는다(`KHR_texture_basisu`, `KHR_mesh_quantization`, `KHR_materials_*` 일부, `KHR_texture_transform`, 필요하면 `EXT_meshopt_compression`). 디코더 공격면을 줄이기 위해 Draco는 기본으로 거부한다(드라이버 디코더 로드 비용도 크다).
- extras: `rr` 키만 읽고, 스키마로 검증한 값만 통과시킨다(문자열 길이 상한, 숫자 유한성·범위, 배열 길이). 나머지 extras와 노드 이름은 표시용으로도 쓰지 않거나, 쓸 때는 문자열로 이스케이프한다.
- `MapScriptEvent`(함수)는 업로드 경로에 들어올 자리가 아예 없다. `MapData`에는 함수 필드가 없다. `MapScenarioRun` 생성자의 `scripts` 인자는 공식·로컬 신뢰 경로에서만 넘긴다. 업로드 맵 경로에서는 타입으로 막는다(어댑터가 `scripts`를 받지 않는 별도 진입점을 쓴다).
- 파서 격리: 서버 변환은 작업자 프로세스에서 시간 제한(예: 30초)과 메모리 상한을 걸고 돌린다. 브라우저 미리보기는 Web Worker에서 돌린다.
- 렌더: 사용자 glb는 Babylon·Three 로더가 연다. 로더가 실행하는 코드는 없지만, 텍스처 디코딩(KTX2 트랜스코더) 메모리 폭주는 예산 검증으로 미리 막는다.

### 4-3. 검증 (서버 정본, 클라이언트 미리보기 공통 코드)

| 단계      | 기준(초안 수치. 측정 후 조정)                                                                                                                            |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 묶음      | zip ≤ 32MB, 압축 해제 합 ≤ 128MB, 압축률 ≤ 20:1, 항목 ≤ 3                                                                                                |
| glb 구조  | glTF 2.0, 씬 1개, 노드 ≤ 5,000, 외부 URI 없음, 허용 확장만                                                                                               |
| 렌더 예산 | 삼각형 ≤ 300k, 재질 ≤ 64, 메시 프리미티브(대략 드로우 콜) ≤ 512, 텍스처 한 변 ≤ 2048, GPU 텍스처 메모리 추정 ≤ 96MB(KTX2 권장), 스킨·애니메이션 없음(v1) |
| 맵 크기   | sizeX·sizeZ ≤ 256m, 격자 칸 ≤ 512×512(굽기 시간·유동장 메모리)                                                                                           |
| 스키마    | `rr` 마커 스키마, id 유일, 참조 무결성(`scenario`의 `destroyed.object`는 `structure` id를, `region`은 `region` id를 가리켜야 한다)                       |
| 게임성    | 각 팀 스폰 ≥ 1, 스폰이 `standable`, 팀 스폰 사이 유동장 도달 가능, 상자 수 상한, 경계 밖 마커 경고, "충돌 없는 큰 메시"(높이 2m 넘고 마커 없음) 경고     |
| 산출      | `report.json`(오류·경고, 노드 경로 포함) + `map.json` + 해시                                                                                             |

### 4-4. 저장 위치

- 지금 상태: `src/platform/server/`에는 `raid/raid-server-match.ts`(35행, 전송 계층 없는 경기 라이브러리)만 있고 HTTP 서버·DB·파일 저장소가 없다. Photon(`src/platform/photon/*`)은 방 중계뿐이다. Photon 방 속성은 작은 값을 위한 것이어서 맵 파일을 실을 수 없다(크기 한도 **확인 필요**).
- 제안: 정적 객체 저장소(R2·S3 같은 것, 결정 필요) + 업로드 API 하나(`POST /maps` → 검증 작업자 → 저장). 내용 주소 방식을 쓴다.
  - `maps/<mapHash>/map.json`(정본, 불변), `maps/<mapHash>/map.glb`, `thumbnail.webp`, `report.json`
  - `uploads/<uploadId>/source.rrmap`(원본 보관. 변환기를 바꾸면 다시 굽는다)
  - 목록·작성자·신고·삭제 상태는 작은 메타데이터 저장소에 둔다.
- 코드 자리: 업로드 처리와 변환 호출은 `src/platform/server/maps/`(새 공용 폴더, 경계 검사 등록), 내려받기와 해시 검사는 `src/platform/browser/maps/`, 화면은 `src/features/map-library/`.

### 4-5. 멀티플레이에서 같은 맵을 쓰는 방법

- `mapHash = SHA-256(정규화된 map.json)`. 렌더 glb의 해시 `assetHash`는 따로 둔다(그림만 다르면 판정은 같다. 그래도 공정성을 위해 함께 대조한다).
- 호스트가 방 속성에 `{ map: mapHash, asset: assetHash }`를 넣는다. 방 이름 규칙(`arena-3-${mode}-${version}-${code}`)은 바꾸지 않는다. 맵이 달라도 같은 방 코드를 쓸 수 있게 하기 위해서다.
- 참가자는 `maps/<mapHash>/`에서 받아 해시를 직접 다시 계산해 확인한다. 받는 중에는 로비에 진행률을 표시한다. 실패하면 참가할 수 없다.
- 경기 시작 핸드셰이크에 `(rulesVersion, mapHash, assetHash, recipe, seed)`를 넣는다. 이것은 **RULES-ROADMAP 4-3과 같은 작업**("로스터 핸드셰이크에 시드·맵·레시피")이므로 거기에 필드만 얹는다. 프레임 상태 다이제스트(4-3)가 어긋나면 경기를 멈춘다.
- 리플레이에 `mapHash`를 기록하고, 저장소의 불변 경로에서 다시 받는다.
- 로컬(오프라인) 맵: 업로드하지 않은 `.rrmap`은 솔로 연습에서만 연다. 해시는 클라이언트 변환 결과로 계산하고 "비공식"으로 표시한다.

---

## 5. 위험과 잃는 것

| 잃는 것·위험                                                              | 영향                                                                                                       | 완화                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **브라우저 안 즉시 시험 플레이**(편집 → 한 번 클릭 → 플레이)              | 제작 순환이 길어진다                                                                                       | (1) 앱에 "맵 열기" 화면: `.rrmap`이나 `.glb`를 끌어놓으면 Worker에서 변환·검증하고, 보고서와 충돌 겹쳐 보기를 보여 준 뒤 훈련장을 연다. 지금 `map-playtest.ts`의 HUD·진행 로직을 거의 그대로 쓴다. (2) `rr-map dev <file.glb>`: 파일 감시 → 다시 변환 → 열린 탭에 새로고침 신호(Vite HMR 또는 SSE). Blender나 Babylon Editor에서 저장할 때마다 1~2초 안에 반영된다 |
| **웹만 쓰는 사용자**                                                      | 데스크톱 도구가 없으면 맵을 만들 수 없다                                                                   | 받아들이기를 제안한다. 대신 업로드 화면에 **데이터 규칙 폼**을 둔다(목표 점수·시간·이벤트를 glb의 `rr.scenario` 대신 manifest 옆 `scenario.json`으로 덮어쓰기). 지금 `scenario-panel.ts`(364행)를 옮겨 쓸 수 있는 유일한 부분이다. 이 폼이 필요한지는 2단계 뒤 사용 신호를 보고 정한다                                                                             |
| **Unity 드라이버**                                                        | 지금도 맵을 못 그린다. 업로드 맵은 런타임 glb라서 "미리 가져온 에셋"(`ModelSpec.asset`) 가정과 맞지 않는다 | (1) 판정은 TS 코어가 하므로 Unity는 그리기만 하면 된다. (2) 1차는 FRAMEWORK의 폴백 규칙대로 충돌 상자를 `InstancesSpec` 상자로 그린다(그림은 거칠지만 플레이할 수 있다). (3) 2차는 이미 의존성에 있는 glTFast로 `ModelSpec.url`을 런타임에 연다. 엔진 계약에 "런타임 URL 허용" 능력 플래그를 더한다(`driver.ts`의 능력 보고에)                                     |
| **결정론**                                                                | 변환의 부동소수 차이, 자유 회전 메시의 상자 근사, 높이 격자 보간 규칙                                      | 서버 변환본만 정본으로 쓰고, mm·cm 양자화와 해시로 확인한다. 런타임은 정수 격자 코어를 그대로 쓴다. 새 `heightfield`는 기준 경기에 들어가지 않으므로 별도 고정 입력 테스트(두 번 재생해 결과 틱이 같은지)를 추가한다                                                                                                                                               |
| 외부 도구 형식 변화(Babylon Editor 메타데이터 경로, glTFast 내보내기 API) | 도우미가 깨진다                                                                                            | 정본 입력은 glb extras뿐이다. 도구별 도우미는 "있으면 편한 것"으로 두고 버전별로 고정한다. 깨져도 Blender 경로는 남는다                                                                                                                                                                                                                                            |
| 좌표 반전 규약 실수                                                       | 충돌과 그림이 좌우 반대가 된다                                                                             | 비대칭 기준 glb(`fixtures/map-kit/handedness.glb`)로 변환·렌더 대조 테스트를 둔다                                                                                                                                                                                                                                                                                  |
| 회전 제약(충돌 90도)                                                      | 비스듬한 벽을 표현할 수 없다                                                                               | `auto`(복셀)로 근사한다. 필요해지면 코어에 회전 상자를 더한다(결정론 영향이 커서 별도 설계)                                                                                                                                                                                                                                                                        |
| 저장소·서버 운영 비용, 유해 콘텐츠                                        | 새 운영 범위가 생긴다                                                                                      | 1~2단계는 업로드 없이 로컬 파일과 공식 맵만 다룬다. 업로드(4단계)는 운영 결정 뒤에 연다                                                                                                                                                                                                                                                                            |
| 라이선스                                                                  | 사용자 glb 재배포 권리                                                                                     | manifest의 `license` 필수, 업로드 약관. creator-kit이 이미 "공개 에셋 재배포 권리는 별도 확인"을 남겨 두었다(FRAMEWORK.md 143행)                                                                                                                                                                                                                                   |

---

## 6. 단계별 이행 계획

| 단계 | 일                                                                                                                                                                                                                                                                                          | 완료 기준                                                                                                                               | 경기 결과 영향                      |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| 0    | 결정: 좌표 반전 규약, `heightfield` 보간 방식, 저장소 후보, 웹 규칙 폼 유지 여부                                                                                                                                                                                                            | 이 문서에 결정 기록                                                                                                                     | 없음                                |
| 1    | `packages/map-kit` 뼈대: 스키마, `read-glb`(bake-colliders에서 옮김), 마커 정규화, 상자·경사로·위험·스폰·구조물·구역 변환, 정규화·해시, `rr-map check/convert`. `bake-colliders.mjs`는 패키지의 복셀 함수를 호출하도록 바꾼다(생성물 `medieval-colliders.ts`가 그대로인지 `--check`로 확인) | 안뜰·성문 돌파를 Blender로 다시 만든 glb의 변환 결과가 지금 `draftFieldMap(gate-break)`과 같은 `TerrainSpec`·구조물을 낸다(골든 테스트) | 없음(새 경로)                       |
| 2    | 앱 "맵 열기" 화면 + 어댑터 `map-package.ts` + `FieldMapSource`의 패키지 분기 + 표현 계층의 glb 렌더. `map-playtest.ts`의 진행 HUD를 `features/map-library/`로 옮긴다. `rr-map dev`                                                                                                          | 성문 돌파 `.rrmap`으로 Babylon·Three 쿼터뷰·TPS 승리를 재현한다(`verify-gate.mjs`를 새 경로로 바꿈)                                     | 없음                                |
| 3    | **지금 편집기를 지운다**(아래 목록). creator-kit과 gate-starter를 `map-kit` 기반 스타터로 바꾸거나 없앤다. 문서 갱신                                                                                                                                                                        | `npm run check`와 `npm test` 통과, 경계 검사 상한을 낮춘다                                                                              | 없음                                |
| 4    | 코어 `heightfield` + `rr.ground` 샘플링. 스폰 마커를 아레나 출생점에 연결(RULES-ROADMAP 3-3에 합침)                                                                                                                                                                                         | 굴곡 지면 고정 입력의 두 번 재생 일치, 아레나 기준 경기 불변                                                                            | **있음**(새 모양. 기존 맵은 불변)   |
| 5    | 도구 도우미: Blender 애드온, Babylon Editor 마커 클래스 + 내보내기 단계, Unity `Assets/MapKit` 내보내기(Terrain 메시화)                                                                                                                                                                     | 세 도구로 같은 시험 맵을 만들면 `mapHash`가 같다(마커 배치가 같다는 전제)                                                               | 없음                                |
| 6    | 업로드 API·저장소·목록 화면, Photon 방 속성, 핸드셰이크(RULES-ROADMAP 4-3과 함께)                                                                                                                                                                                                           | 어긋난 해시의 참가자가 거절된다. 리플레이가 `mapHash`로 다시 받아 재생된다                                                              | 없음(프로토콜 변경은 4-3에서 한 번) |
| 7    | Unity 런타임 glb(glTFast) 또는 상자 폴백                                                                                                                                                                                                                                                    | Unity에서 업로드 맵 연습                                                                                                                | 없음                                |

편집기 삭제 시점: **2단계 완료 직후(3단계)**. 근거: (1) 편집기 맵은 훈련장에서만 쓰이고 온라인·기록 형식에 들어가지 않아서, 지워도 경기 결과와 리플레이에 영향이 없다. (2) 2단계에서 성문 돌파 샘플과 시험 플레이 순환이 새 경로로 재현되어야 기능 공백이 없다. (3) v2 `MapLibrary` 파일을 새 형식으로 옮기는 변환은 만들지 않는다. 사용자 저장본은 로컬 `localStorage`뿐이고, 공개 샘플은 `gate-break.json` 하나라서 손으로 다시 만들면 된다. 옮기는 도구가 필요하면 `rr-map import-legacy` 한 파일로 따로 둔다.

### 6-1. 지울 파일 목록 (3단계)

| 파일                                                                           | 행  | 비고                                                          |
| ------------------------------------------------------------------------------ | --- | ------------------------------------------------------------- |
| `src/features/map-editor/map-editor.ts`                                        | 539 |                                                               |
| `src/features/map-editor/scenario-panel.ts`                                    | 364 | 웹 규칙 폼을 유지하기로 하면 `features/map-library/`로 옮긴다 |
| `src/features/map-editor/map-playtest.ts`                                      | 124 | 진행 HUD는 2단계에서 옮긴 뒤 지운다                           |
| `src/features/map-editor/rule-text.ts`                                         | 36  | `mapObjectLabel`이 HUD에 필요하면 함께 옮긴다                 |
| `src/features/map-editor/map-editor.css`                                       | 205 | `.map-trial-status`는 옮긴다                                  |
| `src/platform/browser/babylon/map-editor-view.ts`                              | 254 |                                                               |
| `src/platform/browser/rendering/map-editor-view.ts`                            | 23  |                                                               |
| `src/presentation/terrain/editor-scene.ts`                                     | 80  |                                                               |
| `src/content/terrain/map-draft.ts`                                             | 173 | `draftGroundAt`, `palette` 등 전부                            |
| `src/content/terrain/map-project.ts`                                           | 98  | `validMapAction`·이벤트 검증은 map-kit 스키마로 옮긴다        |
| `tools/creator-kit/` (index.ts, pack.mjs, verify.mjs, runtime.js, build-web.*) | 352 | `package.json`의 `creator:pack` 스크립트 포함                 |
| `examples/gate-starter/`, `examples/maps/gate-break.json`                      | —   | 새 `.rrmap` 샘플(`examples/maps/gate-break/`)로 바꾼다        |
| `tools/engine/verify-gate.mjs`                                                 | 92  | 2단계에서 새 경로로 바꾼다(지우지 않고 다시 씀)               |
| `tests/unit/terrain/map-draft.test.mjs`                                        | 48  |                                                               |
| `tests/unit/terrain/map-scenario.test.mjs`                                     | 100 | `MapScenarioRun` 부분은 남겨 새 스키마로 바꾼다               |
| `tests/integration/terrain/map-outcomes.test.mjs`                              | 115 | 새 어댑터 입력으로 다시 쓴다                                  |
| `tests/integration/terrain/gate-break-sample.test.mjs`                         | 44  | `.rrmap` 샘플로 다시 쓴다                                     |

함께 고칠 곳:

- `src/app/routes.ts`(`map-editor` 라우트, `openMapEditor`·`testEditorMap` import)
- `src/platform/browser/navigation/game-navigation.ts:19`(`#/map-editor` 해시)
- `src/features/raid/lobby/MatchMenu.svelte:27`(`['mapEditor', '/map-editor']`)
- `src/content/locales/ko.ts`·`en.ts`의 `editor` 이름공간(각 약 100행. HUD 문구는 남긴다)
- `tests/unit/architecture/mode-boundary.test.mjs:39`(`features`의 `map-editor` 목록)
- `tsconfig.json`·`.oxlintrc.json`의 creator-kit·map-editor 항목
- 문서 `docs/architecture/ENGINE.md:3`, `FRAMEWORK.md` "사용자 맵 한 개의 흐름"·creator-kit 단락(127-189행), `STRUCTURE.md:25,80`, `TERRAIN.md:126`

**남기는 것**: `src/game/session/map-scenario.ts`(`MapScenarioRun`은 업로드 맵의 데이터 규칙이 쓴다. 단 `MapScriptEvent`는 신뢰 경로 전용으로 표시한다), `src/game/structures/map-structures.ts`, `src/content/terrain/field-maps.ts`, `courtyard.ts`·`medieval-*`(공식 맵), `tools/terrain/bake-colliders.mjs`(패키지 함수를 쓰는 얇은 실행 파일로).

---

## 7. 열린 질문 (확인 필요 모음)

1. Babylon Editor 5.5가 스크립트 속성값을 저장하는 `metadata` 경로와, `@babylonjs/serializers` glTF 내보내기가 `metadata.gltf.extras`를 쓰는지(쓰지 않으면 우리 단계가 glb에 직접 넣는다).
2. glTFast 6.21 내보내기에 노드 extras 훅이 있는지. 없으면 내보낸 glb를 다시 써서 넣거나 UnityGLTF를 들인다.
3. glTF ↔ 게임 공간 x 반전 규약. 지금 `bake-colliders.mjs`가 반전 없이 굽는 것이 렌더와 맞는지.
4. Photon 방 속성 크기 한도와 사용자 콘텐츠 해시를 싣는 관례.
5. QuickJS(Unity)와 V8의 수학 함수 결과가 같은지. 이것은 맵과 별개로 이미 있는 위험이다.
6. 저장소·업로드 서버 호스팅 선택과 운영(신고·삭제) 범위.
