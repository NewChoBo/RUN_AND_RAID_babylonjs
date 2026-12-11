# 모드

모드는 공용 규칙 부품의 조합이다. 모드 폴더에는 부품을 고르고 `src/content/<모드>/`의 수치를 넘기는 레시피, 그 모드만의 규칙, 화면, 기록 형식만 남긴다. 공용 계약은 [공용 전투와 모드](architecture/SHARED.md)에 있다.

| 모드        | 진입                   | 시점        | 상태                               |
| ----------- | ---------------------- | ----------- | ---------------------------------- |
| 마차전      | 로비                   | 추격        | 봇전, 훈련장, 온라인 방, 다시 보기 |
| 생존전      | 실험실 → 뱀서류 생존전 | 쿼터뷰, TPS | 열 라운드, 연습장, 지형 연습장     |
| 영웅 TPS    | 실험실 → 영웅 TPS      | TPS         | 생존전, 훈련장                     |
| 팀 데스매치 | 실험실 → 팀 데스매치   | TPS         | Photon 온라인 방                   |
| 맵 테스트   | 맵 에디터              | 쿼터뷰, TPS | 생존전 훈련장으로 연다             |

## 마차전

2대2로 보스가 모는 마차를 쫓으며 마차에 준 피해를 겨룬다. 원작을 복각한 주 모드이고, 공용화 전후 동작을 비교하는 기준이다. 규칙은 [`raid-rules.ts`](../src/game/raid/raid-rules.ts), 규칙 버전은 [`raid-version.ts`](../src/game/raid/raid-version.ts)에 있다.

- 경기는 5분이다. 마차를 먼저 파괴하거나 시간이 끝났을 때 피해가 많은 팀이 이긴다. 같으면 무승부다. 마차 체력은 40,000이다.
- 도로 폭은 16m이고 가로 8칸(2m)으로 나뉜다. 주자는 좌우 ±7.1m, 마차 뒤 1.6~56m 사이를 달린다. 도로는 초속 6m로 흐른다.
- 마차 기준 자유 달리기 +2.8m/s, 최대 제동 −4.2m/s, 측면 4.8m/s다. 일반 점프는 정점 3.2m, 체공 22틱이다.
- 추격 카메라는 높이 3.63m, 뒤 8.34m, 하향각 10.9°, 수직 시야각 0.94rad다. 조준 중에는 더 물러난다([`raid-sight.ts`](../src/game/raid/movement/raid-sight.ts)). 타깃 시야 판정도 같은 카메라를 쓰고 리플레이가 화면 비율을 기록한다.
- 보스는 바닥 번개로 도로를 공격한다. 부활은 10+5n초(최대 35초)다.
- 협곡 배경은 구운 GLB다([엔진 구조](architecture/ENGINE.md#구운-배경)).

완료 확인: [리플레이](../tests/integration/raid/raid-replay.test.mjs), [시야](../tests/integration/raid/raid-sight.test.mjs), [경기 권위](../tests/integration/multiplayer/raid-authority.test.mjs), [기준 경기](../tests/integration/raid/raid-combat-baseline.test.mjs). 온라인 방은 방장이 틱과 입력 순서를 확정한다([전용 서버](SERVER.md)).

## 생존전

넓은 전장에서 몰려오는 몬스터를 버티며 한 판 동안 성장한다. 규칙의 뼈대는 장르 기준작(Vampire Survivors)의 구조에서 가져오고, 내용은 이 게임의 영웅과 몬스터로 만든다.

- 한 판은 열 라운드(약 8분)다. 라운드는 몬스터 무리, 전기 피하기, 보스 레이드 중 하나다. 표는 [`survival-stage.ts`](../src/content/survivors/survival-stage.ts)에 있다.
- 몬스터는 열두 종류이고 모델은 슬라임·벌·버섯 셋에 크기와 색조를 달리 입힌다. 모든 공격은 예고 뒤에 나온다.
- 쓰러진 몬스터가 보석을 떨어뜨리고, 레벨이 오르면 스킬 포인트와 증강 카드 세 장 중 하나를 얻는다.
- 몬스터는 판을 만들 때 예비 칸으로 미리 만들고, 웨이브가 빈 칸을 되살린다.

| 공용 부품                         | 자리                                                                         |
| --------------------------------- | ---------------------------------------------------------------------------- |
| 웨이브 진행(최소 수 채우기, 상한) | [`waves/wave-director.ts`](../src/game/waves/wave-director.ts)               |
| 경험치와 레벨                     | [`progression/experience.ts`](../src/game/progression/experience.ts)         |
| 몬스터의 몸·공격·움직임           | [`monsters/`](../src/game/monsters/monster-kinds.ts)                         |
| 몬스터 예비 칸, 번개, 판 종료     | [`session/field-match.ts`](../src/game/session/field-match.ts)               |
| 라운드·보석·레벨·승패(생존전)     | [`survivors/run/survival-run.ts`](../src/game/survivors/run/survival-run.ts) |

라운드 수치는 봇으로 판을 돌려 맞춘다: `node --experimental-strip-types --import ./tests/load-raid-heroes.mjs tools/survivors/simulate-run.mjs --heroes hammer,longshot --seeds 1,2,3 --bot kite`.

연습장은 슬라임 한 마리나 표적이 있는 필드다. 맵은 평원(120m)과 중세 마을(80m)이 있다.

## 영웅 TPS

오른쪽 어깨 뒤 카메라와 화면 중앙 조준점으로 싸운다. 평타와 투사체는 발사 위치에서 조준점의 월드 좌표를 향한다. 카메라와 영웅 사이의 적은 대상에서 빼고, 발사 위치에서 가려진 적에게는 대상 지정 스킬을 쓸 수 없다. 조작은 `src/features/third-person/`, 카메라와 빠른 시전은 `src/presentation/third-person/`에 있다.

## 아레나와 멀티플레이

참가자(`ArenaSeat`), 진영, 경기 규칙이 따로 교체된다. 규칙은 `src/game/arena/`에 있다.

- **팀 데스매치**: 기본 5대5(2대2~10대10), 3분, 3점 선취. 처치당 1점, 2초 뒤 부활하고 1초 보호된다. 처치 전 5초 안에 피해를 준 아군이 도움을 받는다.
- **배틀로얄**: 줄어드는 안전 구역과 최후 생존 진영. 경기 코어만 있다.
- 방은 Photon Realtime으로 열고 방장이 30Hz 고정 틱을 진행해 3틱씩 명령 묶음을 보낸다. 방장이 나가면 후임이 마지막으로 적용한 배치 다음 틱부터 이어 간다.
- 실접속 검증: `node --env-file=.env.local --experimental-strip-types tools/arena/verify-room.mjs 5`와 `--drop-host`.

## 맵

맵 에디터(`#/map-editor`)는 안뜰 위에 팔레트 모델을 놓고 규칙(조건·행동)을 붙여 `localStorage`의 `MapLibrary` v2로 저장한다. 테스트 플레이는 생존전 훈련장으로 연다. 자체 편집기는 도구 중립 표준(glb + 노드 `extras.rr` 마커)과 업로드로 대체할 계획이다. 업로드한 맵의 스크립트는 실행하지 않는다.

## 다음 모드

- **규칙 부품**: 편성, 부활, 승리, 환경 위험, 점수, 회복, 목표물을 `src/game/rules/`로 모으고 마차전을 그 조합으로 옮긴다. 옮길 때마다 기준 경기가 그대로여야 한다.
- **배틀로얄**: 이터널리턴과 브롤스타즈를 참고하고 파밍은 최소로 한다. 생존 → 다운(팀원이 살림) → 사망 → 최종 탈락. 존버를 막는 장치(팀원 부활, 점령 강화, 처치 비례 강화)를 둔다. 시점, 솔로·스쿼드, 성장 방식은 정해야 한다.
- 섬멸전, 점령전, 화물 밀기, 공성전, 쿼터뷰 RPG, 웨이브 디펜스, 협동전, 스토리는 아이디어 단계다.
