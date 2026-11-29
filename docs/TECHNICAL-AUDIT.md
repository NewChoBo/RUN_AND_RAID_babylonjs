# 패키지 정리 후 기술 점검

원작 주자 17명과 공용 전투·화면 구조를 대상으로 규칙 버전 48의 동작을 점검했다. 이번 작업에서는 패키지와 경로를 정리했다. 스킬을 빌려 쓰는 임시 주자는 리소스 분류에 포함하고 스킬 개선 대상에서는 제외한다.

## 1. 원작 주자별 전투 수치와 FX

해머 R은 사거리 10m, 피해 계수 7, 기절 45틱, 폭발 반경 6m를 스킬 코드 안에서 정의한다. 호프의 포탑별 사거리 20·16·14m, 피해와 둔화, 폭파 중첩 계수도 실행 코드에 있다. 공용 FX는 많은 스킬에 궁극기 1.75와 평타 0.65의 강도를 일괄 적용한다. 해머와 호프부터 프로즈의 형식으로 수치를 옮기고, 단위와 원작 근거를 남긴다. [해머 R](../src/game/raid/characters/hammer/hammer.ts#L47) · [호프 포탑](../src/game/raid/characters/hof/hof.ts#L16) · [공용 FX](../src/platform/babylon/raid/effects/raid-effects.ts#L279)

## 2. 규칙 버전별 리플레이 기준

리플레이는 규칙 버전과 입력을 저장한다. v39~60의 시뮬레이터는 커밋 `e8e6b2b`를 기준으로 보스·봇·캐릭터 수치까지 묶어 보존한다. 최신 리플레이는 현재 게임 규칙을 쓰고 이전 리플레이는 재생을 요청할 때 과거 시뮬레이터를 가져온다. 기존 기록의 종료 점수와 되감기, v60의 분리 전후 경기 상태를 비교한다. [녹화 형식](../src/game/raid/replay/raid-replay.ts) · [재생기](../src/game/raid/replay/raid-replay-player.ts) · [회귀 테스트](../tests/integration/raid-replay.test.mjs)

전투 규칙이나 봇 판단을 변경할 때는 배포된 버전이 과거 시뮬레이터에 들어 있는지 확인하고 `RAID_RULES_VERSION`을 올린다. 빠진 버전은 배포 커밋에서 `node tools/build/freeze-raid-replay.js <revision> <snapshot.mjs>`로 생성하고 지원 버전 및 재생기에 등록한다. v60은 이미 보존돼 있다. 외부 전투 설정을 도입할 때는 경기 시작 시 설정 버전을 고정하고 공유 파일에도 기록한다. [버전 목록](../src/game/raid/replay/legacy/versions.ts)

## 설치물

`RaidDeployables`가 설치 시각·팀·체력·수명·충돌 반경을 관리하고, 경기 코어가 적의 공격 판정과 틱 종료 정리를 맡는다. 주자는 설치물 집합을 `HeroEvents.deployment`로 등록한다. 호프의 사격·침묵·교체·자폭은 호프 코드에 있다. 새 설치형 스킬은 지점 슬롯에 `placement: 'walkable'`을 지정해 조준·시전·봇 배치에 주자 이동 경계를 적용할 수 있다. [설치물 계약](../src/game/raid/combat/raid-deployables.ts) · [설치 판정](../src/game/raid/skills/skill-targeting.ts)

## 3. 경기 형식과 렌더 인스턴스

좌석 번호 2 미만이 팀을 결정하고, 스폰·적 좌석·기록이 네 자리를 가정한다. 전장 모델 캐시는 주자 ID를 키로 쓰므로 동일 주자가 두 자리에 들어오면 같은 렌더 객체를 참조한다. 2대2 팀·좌석을 경기 형식에서 제공하도록 모은다. 공용 모델 데이터와 좌석별 렌더 인스턴스를 분리하면 4인 협동과 중복 선택을 각각 검증할 수 있다. [팀과 스폰](../src/game/raid/raid-match.ts#L137) · [적 좌석](../src/game/raid/raid-view.ts#L47) · [렌더 캐시](../src/platform/babylon/raid/raid-course.ts#L139)

## 4. 경기 수명주기와 공용 전투 상태

경기 진입, 방 동기화, 프레임, 조준, 오디오와 리플레이가 `prepareRaid`의 상태를 공유한다. 공용 `HeroView`도 포탑·얼음 결정·추적 단검 등 주자 전용 데이터를 선택 필드로 함께 노출한다. 경기 수명주기와 시간 진행을 먼저 분리하고, 전투 화면이 필요한 상태만 읽도록 좁힌다. 훈련장 → 로비 → 사설방 → 리플레이 전환을 회귀 기준으로 삼는다. [경기 상태](../src/features/raid/battle/run-and-raid.ts#L51) · [네트워크 시계](../src/features/raid/battle/run-and-raid.ts#L686) · [주자 상태 계약](../src/game/raid/heroes/hero-definition.ts#L53)

## 5. 모델 캐시와 첫 경기 로딩

외형 교체 시 기존 모델은 해제되지만, 여러 주자를 바꿔 사용하면 이전 주자 캐시가 쌓이며 상한이 없다. 프로덕션 빌드의 공용 glTF 로더 청크는 약 4.71 MB, gzip 약 1.03 MB다. 훈련장에서 원작 주자를 반복 교체하며 활성 모델·GPU 메모리와 첫 경기 로딩을 측정한 뒤 캐시 상한과 로더 의존성을 조정한다. [주자 캐시](../src/platform/babylon/raid/raid-course.ts#L221) · [외형 해제](../src/platform/babylon/raid/actors/raid-actor.ts#L150)

첫 작업 단위는 해머·호프의 수치를 동작 변경 없이 분리하는 것이다. 실제 피해·쿨타임·CC 수치 조정은 리플레이 기준을 확보한 뒤 진행한다. 렌더러의 도형 좌표와 색상은 해당 기능에서 관리한다.

## 6. Unreal Engine 포팅 검토

| 영역        | 이식 범위                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 전투 규칙   | `src/game`은 DOM 없이 타입 검사한다. 피해·상태이상·스킬 슬롯·캐릭터별 튜닝과 30Hz 경기 입력 처리를 UE 구현의 기준으로 쓸 수 있다. 스킬 상태와 동작이 TypeScript 클래스에 들어 있어 실행부는 C++로 옮겨야 한다. [게임 타입 검사](../tsconfig.game.json) · [전투 규칙](../src/game/combat/damage.ts) · [경기 권한](../src/game/raid/session/raid-authority.ts)                                                                                                                        |
| 경기와 서버 | 독립된 마차 승패 규칙과 경기 권한은 2대2 추격전의 서버 `GameMode`에 대응시킬 수 있다. `GameState`에는 복제에 필요한 상태를 노출하고, Photon 방 이벤트와 동기화는 UE의 복제로 구현한다. 4인 협동 및 RPG는 팀·좌석·승패 규칙과 월드 수명주기가 다르므로 각 모드의 규칙을 정의해야 한다. [마차 승패](../src/game/raid/arena/wagon-contest.ts) · [Epic Game Mode and Game State](https://dev.epicgames.com/documentation/en-us/unreal-engine/game-mode-and-game-state-in-unreal-engine) |
| 모델과 모션 | 보존한 FBX·Blender 리그, 원본 텍스처 및 새 반사 마스크는 재사용 후보다. 해머 기본 외형 하나부터 본 계층, 재생 속도, 발 접지, 소켓 위치와 망치가 손을 떠나는 프레임을 기준 자료와 맞춘다. 맵 기하, 재질, FX와 HTML HUD는 UE의 메시·재질·Niagara·UMG로 구현한다. [에셋 보존](PLAYER-ASSETS.md) · [Epic FBX Animation Pipeline](https://dev.epicgames.com/documentation/unreal-engine/fbx-animation-pipeline-in-unreal-engine)                                                         |

첫 검증은 **해머가 움직이는 마차에 궁극기로 망치를 던지는 장면**이다. 스킬 ID·입력·발사 틱·적중 틱·피해량을 같은 테스트 데이터로 고정한다. 마차를 기준으로 한 웹 좌표를 UE 월드 축과 cm로 변환하고, 권한 측 판정과 애니메이션·FX의 동기화를 각 엔진에서 대조한다. 스킬 튜닝은 단위와 규칙 버전이 명시된 JSON으로 내보낼 수 있게 하고, 검증을 통과한 형식으로 다른 주자와 모드에 확장한다. 현재 검토는 웹 코드와 보존 에셋 목록 기준이다. UE 임포트와 실행 검증이 필요하다.
