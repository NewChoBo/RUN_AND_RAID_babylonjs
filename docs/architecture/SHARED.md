# 공용 전투와 신규 모드 설계

세션, 입력, 전투, 스킬 장착의 공용 계약과 신규 모드의 구현 순서를 다룬다. 화면을 그리는 구조는 [엔진 구조](ENGINE.md)에 있다. 신규 모드 규칙과 구현 순서는 제안이며 기존 마차전을 호환 기준으로 삼는다.

첫 구현은 **오프라인 쿼터뷰 액션 RPG의 방 한 개**다. 주자 한 명이 근접 적과 원거리 적을 수동 평타·방향 스킬·지점 스킬로 상대한다. 같은 전투에서 평타 요청을 자동 발동으로 바꾼 검증 시나리오를 추가한다. 이 두 경로로 카메라, 입력, 공격 발동, 피격 판정이 각각 교체 가능한지 확인한 뒤 웨이브 디펜스부터 확장한다.

## 책임

| 책임                        | 입력과 출력                                                                      | 소유 범위                                                                                                                        |
| --------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 디바이스 입력과 모드별 조작 | 키·포인터·패드 → 이동 벡터, 시야 조작, 조준 시도와 취소                          | 브라우저 UI가 포인터 캡처, 해제, 데드존을 처리한다. 조작 설정이 버튼 배치와 해석을 정한다.                                       |
| 카메라와 화면 투영          | 읽기용 캐릭터 상태와 뷰포트 → 카메라 자세, 화면 투영, 월드 조준 후보             | `src/presentation/`이 추격·TPS·쿼터뷰 카메라와 조준을 계산한다. 화면 좌표와 시각적 흔들림은 여기서 처리한다.                     |
| 세션                        | 모드·규칙 버전·맵·시드·시작 장착 구성, 참가자에게 결합된 명령 → 틱별 상태와 결과 | 코어가 명령의 유효성과 적용 순서를 정한다. 로컬 호스트나 권위 있는 호스트가 틱 진행 시점을 정한다.                               |
| 전투                        | 시전자, 스킬, 방향·지점·대상 입력 → 시전·발사·적중·상태·처치 이벤트              | 피해, 방어, 쿨다운, 사거리와 선딜, 투사체와 장판. 이벤트에 발생 틱과 월드 좌표를 담아 HUD·FX·오디오·리플레이가 같은 시점을 쓴다. |
| 모드 규칙                   | 틱, 전투 이벤트, 플레이어의 선택 → 적 생성, 목표 진행, 승패                      | 모드가 이동 규칙, 공격 발동 방식, 팀·부활, 목표와 증강을 고른다. 봇과 자동 공격은 전투의 시전 검증 경로를 함께 쓴다.             |
| 스토리와 저장               | 임무 ID, 모드 설정, 확정 결과 → 클리어 기록과 다음 임무 해금                     | 스토리가 여러 모드를 실행하고 결과를 저장한다. 한 판의 증강, 영구 성장, PvP 시작 능력치는 각각 적용 범위를 지정한다.             |

코드 위치는 다음과 같다. 영웅 ID·로더·영웅별 스킬은 [`src/game/heroes`](../../src/game/heroes/hero-kit-loader.ts), 공용 공격 정의와 충돌 계산은 [`src/game/combat`](../../src/game/combat/combat-match.ts), 기본 스탯과 스킬 데이터는 `src/content/combat/`, 외형·스킨·아이콘은 `src/content/characters/`다. 참가 영웅만 세션 시작 전에 로드한다. 게임 코어를 고칠 때는 [게임 코어 작업 규칙](../../src/game/AGENTS.md)을 따른다.

현재 구현이 이 표와 다른 점은 다음과 같다.

- 레이드 화면의 [`prepareRaid`](../../src/features/raid/battle/run-and-raid.ts)는 로비·로딩·경기 전환과 모듈 연결을 맡는다. 입력, 렌더 루프, 로컬·Photon·리플레이 세션 구동은 `src/features/raid/battle/`의 모듈로 나뉘어 있고, 생존전 화면도 같은 방식으로 나뉘어 있다. 두 모드는 [`FrameTickClock`](../../src/game/session/frame-tick-clock.ts)으로 고정 틱을 진행한다. 모드 ID와 시작 구성을 받아 세션과 화면을 여는 공용 실행기는 없고, [라우트](../../src/app/routes.ts)가 모드 화면을 직접 연다.
- 추격 카메라 공식이 렌더링과 [타깃 판정](../../src/game/raid/movement/raid-sight.ts)에 함께 쓰이고 [리플레이](../../src/game/raid/replay/raid-replay-recorder.ts)가 화면 비율을 기록한다. 마차전은 이 공식을 보존한다. 새 모드는 화면에서 찾은 조준 후보를 월드 입력으로 바꾼 뒤 코어의 거리·가림·팀 규칙으로 검증한다.
- 마차전은 이번 프레임에 그릴 추격 카메라와 주자 위치를 구한 뒤 조준 미리보기를 갱신한다. 화면 커서는 같은 카메라의 광선으로 읽고, 방향 패드의 벡터는 주자 위치를 기준으로 읽는다. 시전 검증에는 경기 틱의 좌표를 사용하며 도약 착지 표시는 그려지는 위치 기준으로 도로 경계를 적용한다.
- [`PawnState`](../../src/game/pawn/pawn.ts)는 모드들이 함께 쓰는 상태 경계다. [`GameSession`](../../src/game/session/game-session.ts)은 지금 테스트만 쓰고 실제 세션(`RaidAuthority`, `FieldRun`)은 쓰지 않는다. 공용 규칙 부품을 만들 때 실제 세션이 쓰게 할지 지울지 정한다.

## 공용 로직과 모드의 경계

모드가 늘어날 것이므로 모든 모드가 쓰는 로직은 모드 폴더 밖에 둔다. 규칙은 [작업 규칙](../../AGENTS.md#공용-로직과-모드-경계)에 있고 요지는 세 가지다.

1. 공용 폴더는 모드 폴더를 가져오지 않는다.
2. 모드 폴더는 다른 모드 폴더를 가져오지 않는다.
3. 모드마다 달라지는 규칙은 공용 코드가 인터페이스로 받고 모드가 구현을 넘긴다.

[모드 경계 검사](../../tests/unit/architecture/mode-boundary.test.mjs)가 1과 2를 import 수로 잰다. 경로에 모드 이름 폴더가 있으면 모드 코드로 본다. 상한은 줄일 수만 있고, 계층에 새 폴더가 생기면 공용인지 모드인지 등록해야 통과한다. 폴더를 두는 자리는 [디렉토리 구조](STRUCTURE.md)에 있다.

### 지면과 시야 계약

모드마다 달라지는 이동과 시야는 [`CombatMatch`](../../src/game/combat/combat-match.ts)가 두 계약으로 받는다. 둘 다 필수 옵션이고 공용 전투에는 기본 구현이 없다.

```ts
interface CombatGround {
  /** 자기 달리기·돌진·도약으로 ticks 뒤에 있을 자리. 0이면 지금 자리. */
  positionAfter(runner: CombatantView, ticks: number): CombatPoint;
  planDash(from: CombatantView, point: CombatPoint, ticks: number, travel: DashTravel): DashPlan;
  /** 피격으로 밀리거나 끌린 몸이 멈추는 자리. */
  restingPoint(runner: CombatantView, point: CombatPoint): CombatPoint;
}

interface CombatSight {
  canSee(
    viewer: CombatantView,
    point: CombatPoint,
    height: number,
    aim?: 'target' | 'ward',
  ): boolean;
  /** 보이는 지점에 평타가 닿는지. aimYaw는 공격자가 겨누는 방향이다. */
  basicReaches(runner: CombatantView, point: CombatPoint, aimYaw?: number): boolean;
}
```

| 모드   | 지면                                                                                                                  | 시야                                                                                                                      |
| ------ | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 마차전 | [`raidRoad`](../../src/game/raid/movement/runner-motion.ts). 마차 기준 좌표라 서 있는 땅이 뒤로 흐르고 차선 폭이 있다 | [`raidSight`](../../src/game/raid/movement/raid-sight.ts). 추격 카메라 화면 안만 보이고, 평타는 도로 전방 부채꼴에 닿는다 |
| 생존전 | [`terrainGround`](../../src/game/combat/combat-terrain.ts). 정지 지형의 이동과 경계                                   | [`openSight`](../../src/game/combat/combat-terrain.ts). 가리는 것이 없고, 평타는 겨눈 방향의 부채꼴에 닿는다              |

새 모드는 지형이 서 있으면 `terrainGround`에 자기 이동과 경계만 넘기고, 움직이는 발판이나 시야 제한이 있으면 두 계약을 직접 구현한다. 플레이어 화면 비율은 마차전의 시야 규칙이라 [`RaidMatch`](../../src/game/raid/raid-match.ts)가 갖는다. 가만히 있을 때의 방향(`idleFacing`), 스킬 조준의 경계와 착지 계산(`skillGeometry`), 피격·부활 규칙(`hitRules`), 목표물(`objective`)도 모드가 넘긴다.

두 지면이 함께 쓰는 계산은 공용 전투에 있다. 몸이 제자리에 묶였는지와 돌진 진행률은 [`combat-ground.ts`](../../src/game/combat/combat-ground.ts), 밀기·당기기·띄우기와 이동 중단은 [`forced-motion.ts`](../../src/game/combat/movement/forced-motion.ts), 감속 입력이 따라붙는 시간은 [`movement-input.ts`](../../src/game/combat/movement/movement-input.ts)다.

### 연습 필드와 런

영웅 한 명이 서는 필드는 공용이고, 그 위에서 도는 런은 모드의 것이다. [`HeroPractice`](../../src/game/session/hero-practice.ts)는 지형, 명단, 피격·부활 규칙, 슬라임과 맵 전투를 맡고, 런은 [`FieldRunRules`](../../src/game/session/field-run.ts)로 받는다.

```ts
interface FieldRunRules<Run extends FieldRun> {
  /** 필드가 자리를 잡아 둘 몬스터 종류와 수. */
  readonly pool: FieldMonsterPool;
  start(setup: FieldRunSetup): Run;
}
```

`FieldRun`은 필드가 틱마다 부르는 것(`beforeStep`, `afterStep`, `choose`, `upgrade`, `spawnPoint`)과 장면이 그리는 것(`FieldRunView`: 몬스터 종류, 예고, 보석, 번개, 보스 칸)이다. 생존전은 [`survivalRunRules`](../../src/game/survivors/survival-practice.ts)로 스테이지의 라운드를 [`SurvivalRun`](../../src/game/survivors/run/survival-run.ts)에 담아 넘긴다. 라운드, 레벨, 증강, 승패는 `SurvivalRun`에만 있고 공용 필드는 그 타입을 모른다. 화면도 같다. [`createPracticeFields`](../../src/features/combat/practice-fields.ts)가 세션·렌더 호스트·효과음을 열고, 생존전 화면은 런 HUD와 음악만 더한다.

### 남은 결합

게임·콘텐츠 계층에 남은 참조는 아래와 같다. 화면과 플랫폼 쪽은 [디렉토리 구조](STRUCTURE.md#남은-교차-import)에 있다.

| 위치                                                                                            | 가져오는 것                                                                                                   | 처리                                                  |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| 문구 파일 [`ko.ts`](../../src/content/locales/ko.ts)·[`en.ts`](../../src/content/locales/en.ts) | 마차전 [단축키](../../src/content/raid/battle/controls.ts)와 [라운드 시간](../../src/game/raid/raid-rules.ts) | 마차전 문구를 모드 파일로 나누거나 값을 인자로 받는다 |

import로 드러나지 않는 결합도 있다.

- **공용 상태의 마차전 개념(일부 정리됨).** [`combat-state.ts`](../../src/game/combat/combat-state.ts)의 전투원에서 차선 폭(`runLimitX`)을 뺐다. 폭은 경기마다 달라지지 않는 마차전 규칙이라 [도로 지면](../../src/game/raid/movement/runner-motion.ts)이 `RAID_RUN_LIMIT_X`를 직접 읽는다. 마차 피해(`wagonDamage`)는 모드의 목표물에 준 피해(`objectiveDamage`)로, 돌진의 도로 고정 여부(`aerialRoadAnchored`)는 지면 고정(`aerialGroundAnchored`)으로, 공격자가 없는 피해 표시(`bossLightning`)는 `environmental`로 이름을 바꿨다. 구덩이 낙하와 필드의 번개도 같은 표시를 쓴다. 표현 계층의 `roadTick`은 지면을 읽는 시각이라 `groundTick`이 됐다. 저장된 경기 기록의 `wagonDamage` 키는 그대로이고 [기록 저장소](../../src/platform/browser/storage/raid/raid-history.ts)가 읽고 쓸 때 바꾼다. 남은 것은 감속 입력(`brake`·`appliedBrake`)과 이동 입력의 형식(`side`·`brake`·`yaw`)이다. 마차전의 반원 패드에서 온 형식이지만 리플레이가 명령을 이 형식으로 저장하고 공용 전투의 틱 진행이 `appliedBrake`를 갱신하므로, 아래 분리 순서 4의 입력 형식 변환과 함께 옮긴다. 정지 지형은 `brake`를 읽지 않는다.
- **공용 전투의 이름(정리됨).** 공용 전투가 전투원을 마차전 용어인 `runner`로 부르던 것을 `combatant`로 바꿨다. 경기와 뷰의 `combatants`, `combatantAt`, 공용 폴더의 변수와 주석이 해당한다. 마차전 코드 안의 `runner`는 모드 용어라 그대로 둔다. 저장된 경기 기록과 기준 경기 추적 파일의 `runners` 키는 데이터 형식이라 유지한다.
- **지면 계약이 둘로 나뉘어 있다.** 스킬 조준이 쓰는 [`SkillGeometry`](../../src/game/combat/skills/skill-targeting.ts)(경계, 설 수 있는 자리, 지면 지점의 이동, 돌진 끝)와 `CombatGround`가 같은 지면을 따로 묻는다. `SkillGeometry`는 전투원마다 하나씩 만든다.
- **공용 코드의 영웅 분기(정리됨).** 공용 코드가 영웅 id를 비교하던 곳을 콘텐츠 표로 바꿨다. 스킬 아이콘 배치는 [`skill-icon-sheets.ts`](../../src/content/characters/skill-icon-sheets.ts), 평타 접촉 프레임과 초 단위 발사 지연은 [`attack-timing.ts`](../../src/content/combat/attack-timing.ts)의 표, 방패 모드의 공격 분류는 [`attack-effects.ts`](../../src/content/combat/attack-effects.ts)의 `shieldLoadouts`, 영웅 한 명에게만 있는 편성 필드(`counterRank`, `iceShieldRank`, `swiftRageBonus`)는 [`hero-loadout-fields.ts`](../../src/content/combat/hero-loadout-fields.ts)가 갖는다. 세 필드의 이름은 경기 기록과 방 메시지에 저장된 형식이라 그대로 두고, 스킬 랭크 판독·분노 획득·편성 검증·드래프트 변환이 이 표를 읽는다. FX 검토 화면의 측정 준비 동작은 [`fx-review-cases.ts`](../../src/features/shop/fx-review/fx-review-cases.ts)에 있다. 카이켄 Q·W의 방향 유지 시간과 해머 R의 착탄점 기록은 [영웅 모션 설정](../../src/content/combat/hero-motion.ts)에 있다. 남은 비교는 영웅 모듈 자신(`src/game/heroes/<영웅>/`, `hero-fx/`, Babylon의 `effects/heroes/<영웅>/`), 영웅 정의를 불러오는 [`hero-kit-loader.ts`](../../src/game/heroes/hero-kit-loader.ts), 마차전 폴더의 달리기 클립과 기본 장비 선택이다.
- **레이드 이름의 별칭(정리됨).** `src/game/raid/`와 `src/content/raid/`의 모듈이 공용 타입과 함수를 `Raid` 이름으로 다시 내보내던 것을 지웠다(`RaidHero`, `RaidRunner`, `RaidPoint`, `raidRunnerHeight`, `raidChampionDamage` 등). 레이드 코드와 테스트는 `HeroId`, `CombatantView`, `CombatPoint`, `combatantHeight`, `championDamage`를 선언한 공용 모듈에서 직접 가져온다. 영웅 정의를 읽는 얇은 함수(`heroSkill`, `heroSkillAimKind`, `heroBasicReach`, `canUseHeroSkill`, `heroBattleStats`)는 [공용 영웅 목록](../../src/game/heroes/hero-catalog.ts)으로 옮겼다. 레이드 폴더에는 `RaidView`, `RaidPing`, `raidSkillCooldown`처럼 마차전에만 있는 것이 남는다.
- **장면 빌더의 중복.** [레이드](../../src/presentation/raid/raid-scene.ts)와 [생존전](../../src/presentation/field/practice-scene.ts) 장면 빌더가 배우의 노드, 체력바, 고리를 각자 조립한다. 배우 한 명을 노드와 그리기로 바꾸는 부분을 `src/presentation/actors/`로 모은다.
- **모드 화면의 중복.** 조준 입력, 키보드, HUD 조립이 `src/features/raid/battle/`과 `src/features/survivors/`에 따로 있다. 버튼과 패드는 `src/ui/`와 `src/features/combat/`을 함께 쓰지만, 스킬을 누르고 조준하고 확정하는 흐름은 모드마다 다시 구현했다.
- **렌더 호스트의 중복.** [레이드](../../src/platform/browser/rendering/raid/raid-stage.ts)와 [생존전](../../src/platform/browser/rendering/practice-renderer.ts) 호스트는 옵션 처리만 공유하고, 세션을 열어 장면 빌더와 조준 도우미를 잇는 부분은 각자 가진다.
- **아이템 정의는 아직 묶음 단위다.** 능력치 이름표와 장비 묶음은 공용 [`items/`](../../src/content/items/gear-pages.ts)로 옮겼지만, 아이템 하나하나의 정의와 등급은 없다. 마차전의 스킨 옵션은 [`content/raid/draft/skin-options.ts`](../../src/content/raid/draft/skin-options.ts)에 남는다. 다음 단계는 [아이템](ITEMS.md#구현-순서)에 있다.
- **영웅의 피해 배율.** 여덟 영웅이 `onOutgoingHit` 안에서 각자 곱하고 반올림한다. 시간에 달린 배율은 스탯 효과로, 대상과 스킬에 달린 배율은 타격 규칙으로 옮긴다([피해 계산](DAMAGE.md#아직-이-계산-밖에-있는-것)).
- **모드 실행기는 첫 단계만 있다.** [라우트](../../src/app/routes.ts)는 [`modes.ts`](../../src/app/modes.ts)에 등록된 모드를 [`LobbyMatchMode`](../../src/features/lobby/lobby-mode.ts) 계약과 필드를 여는 함수로 받는다. 모드 ID와 시작 구성을 받아 세션·화면·오디오를 열고 정리하는 공용 실행기는 아직 없고, 라우트가 화면 이름으로 분기한다.

### 분리 순서

1. **이름만 레이드인 공용 함수(완료).** 점프 입력과 공중 진행은 [`air-movement.ts`](../../src/game/combat/movement/air-movement.ts), 피격 뒤 위치 보정은 [`displacement.ts`](../../src/game/combat/movement/displacement.ts), 이동 입력의 형식과 판독은 [`movement-input.ts`](../../src/game/combat/movement/movement-input.ts)로 옮겼다.
2. **지면과 시야 계약(완료).** `CombatMatch`의 `terrain` 분기와 레이드 기본값을 없애고 위 두 계약을 필수로 받게 했다. 계산식은 `terrain`이 있던 쪽과 없던 쪽을 그대로 두 구현으로 갈랐다. 공용 전투와 생존전 연습은 레이드의 이동·시야 모듈을 가져오지 않는다. 달라진 동작은 하나다. 유도 공격이 쫓는 대상의 현재 위치를 생존전에서도 도로 식으로 구하던 것을 정지 지형 식으로 구한다. 지금 생존전에는 돌진하거나 도약하는 대상을 쫓는 공격이 없어 결과는 같다.
3. **공용 코드의 영웅 분기와 레이드 별칭 정리(완료).** 위 목록의 두 항목이다. 동작은 바꾸지 않았다.
4. **지면 계약 통합과 공용 상태 정리.** `SkillGeometry`를 `CombatGround`에 합쳐 지면을 한 번만 묻게 한다. 전투원 상태에서 마차전 전용 값을 모드가 소유하는 상태로 옮기고, 이동 입력을 모드가 자기 형식에서 공용 형식(방향과 세기)으로 바꿔 넘기게 한다. 리플레이 형식에 닿으므로 마차전 기록의 판독 경로를 먼저 정한다.
5. **전투 수치와 아이템.** 장비 정의를 공용 `items/`로 옮기고(완료), 영웅마다 따로 곱하는 피해 배율을 [피해 계산](DAMAGE.md)의 단계로 옮긴다. 전투 상태 목록과 대상 고르기를 두 모드가 같이 쓰게 한다(완료). 남은 것은 영웅의 피해 배율 다섯 곳이다. 경기 결과는 바꾸지 않는다.
6. **조작 설정과 에셋 경로(완료).** [전장 텍스처 경로](../../src/content/terrain/texture-url.ts)와 [전투 에셋 경로](../../src/content/combat/asset-paths.ts), HUD 여백·버튼 크기·조준 감도의 [허용 범위](../../src/content/combat/control-ranges.ts)는 공용 콘텐츠에 있다. 저장 키(`raidSkillSize`, `raidHudPadding`)는 기기에 저장된 이름이라 그대로 둔다.
7. **표현과 화면의 공용화.** 배우 그리기, 조준 흐름, HUD 조립, 렌더 호스트에서 두 모드가 같은 일을 하는 부분을 모은다. 세 번째 모드를 만들기 전에 한다.
8. **모드 실행기.** 모드가 진입점을 등록하는 것까지 했다. 실행기가 세션과 화면을 여는 것은 세 번째 모드와 함께 만든다.

게임 코어를 바꾸는 1~4는 단계마다 [리플레이](../../tests/integration/raid/raid-replay.test.mjs), [생존전 연습](../../tests/unit/survivors/survival-hero-practice.test.mjs) 검사로 결과가 같은지 확인한다. [전투 기준 경기 검사](../../tests/integration/raid/raid-combat-baseline.test.mjs)는 [현행 규칙 봇전](../../tests/fixtures/raid/hammer-current.replay.json)을 두 번 재생해 원 경기의 체크포인트와 대조한다. 규칙 버전을 올리면 기준 경기를 다시 뽑는다.

## 세션

```ts
interface ModeSession<Command, View, Event, Result> {
  submit(actorId: ActorId, command: Command): boolean;
  step(): void;
  readView(): Readonly<View>;
  readEvents(afterSequence: number): readonly Event[];
  readResult(): Readonly<Result> | null;
}
```

이름과 타입은 구현 전 검토 대상이다.

- `submit`은 명령을 접수한다. 시전의 승인과 거부는 틱에 적용할 때 정한다.
- 입력은 승인 틱과 순서가 있는 월드 명령으로 확정한다. 방향과 지점은 서로 다른 입력이고 대상 입력은 개체 ID를 쓴다. 화면 메시나 주자 슬롯을 개체 ID로 쓰지 않으며 한 세션 안에서 ID를 재사용하지 않는다.
- HUD와 FX는 이벤트 순번으로 이미 소비한 이벤트를 건너뛴다. 결과는 세션이 종료를 확정했을 때 읽는다.
- 처리 순서는 **명령 적용 → 이동 → 시전·투사체 → 피격·상태 → 모드 목표 → 읽기 상태와 이벤트 발행**에서 시작한다. 마차전의 기존 순서는 따로 유지한다.
- 경기 생성 시 [틱 주기](../../src/game/combat/combat-tick.ts)를 고정한다. 이동·점프·부활·쿨다운·시전 준비 시간은 틱 주기에 맞춰 계산한다. 현재 허용 주기는 30Hz다. 자동 공격과 적 생성은 고정 틱과 시드에서 재현되어야 한다.
- 모드 선택이나 스토리 임무는 모드 ID와 시작 구성을 실행기에 전달한다. 실행기는 세션과 화면을 로드하고 취소·재시도·로비 복귀 때 입력, 렌더 루프, 오디오를 정리한다. 모드의 실행 가능 여부는 진입점이 등록됐는지로 판단한다.
- 새 형식의 기록에는 모드 ID, 규칙 버전, 틱 주기, 맵과 시작 구성, 시드, 승인 입력의 틱·순서를 둔다. 마차전 기록은 현재 판독과 버전 체계를 유지한다.

## 시점과 조작

- **마차전**: 진행 방향이 정해진 추격 시점과 반원 패드의 좌우 이동·감속. 추격 시야, 점프, 자동 평타는 마차전의 정책이다.
- **TPS**: 왼쪽 이동과 오른쪽 시야 회전을 독립적으로 처리한다. 카메라 중심을 따라 조준하되 실제 발사점에서 가림을 검사한다.
- **쿼터뷰**: 회전이 고정된 추적 카메라와 화면 기준 360° 이동. 모바일은 왼쪽 연속 입력과 오른쪽 평타·스킬, PC는 WASD와 포인터 조준이다. 지점 스킬은 화면 광선과 지면의 교점을 쓰고 방향 스킬은 카메라 기준 입력을 월드 방향으로 바꾼다.
- **이동 스틱**: 플레이 화면 왼쪽의 첫 터치가 기준점이다. 조준 터치를 놓아도 이동이 유지되고 이동 터치를 놓으면 중립으로 돌아간다. 모드가 스틱 모양과 응답을 정한다. [터치 패드](../../src/ui/touch-pad.ts) · [조준 패드](../../src/features/combat/aim/aim-pad.ts)
- **스킬 조준**: 터치는 설정에서 조준 패드와 드래그 조준(스킬 버튼이 스틱) 가운데 하나를 고른다. 두 방식 모두 마차전과 필드가 같은 부품을 쓴다. [터치 스킬 조작](SKILL-INPUT.md#터치-스킬-조작)

## 스킬 습득, 장착, 발동

스킬은 `vallet:e`처럼 고유 ID를 가진 [정의 객체](../../src/game/heroes/hero-definition.ts)다. 조준 유형, 사거리, 공격 형태와 피해 규칙, 시전 동작, 시각 효과 선택을 같은 객체에서 읽는다. 같은 전투 키트를 빌리는 영웅은 스킬 객체를 공유하고 규칙이 다른 변형은 독자 ID를 쓴다.

- 조준 유형과 발동 동작을 따로 정의한다. 투사체, 지상 돌진, 공중 연사는 각자의 필수 값을 갖는다. 돌진 중 재시전, 아군 지원, 대상까지의 돌진과 순간이동도 별도 계약이다.
- [공용 실행기](../../src/game/combat/skills/skill-execution.ts)는 해석된 시전을 받아 모드가 제공한 투사체 발사·설치·이동·피격 함수를 호출한다. 마차전은 [조준 좌표와 유효 표적](../../src/game/raid/skills/skill-targeting.ts), 부활 보호, 마차 차체 충돌을 계산한다.
- 피격·강제 이동·투사체·장판의 데이터는 [공용 전투](../../src/game/combat/attack-rule.ts)에서 정의한다. 영웅, 설치물, 마차는 같은 [피격 계약](../../src/game/combat/combat-target.ts)으로 접촉 시점과 폭발 범위의 기준점을 제공한다.
- [공용 입력 규칙](../../src/game/combat/skills/skill-input.ts)은 이동 방향을 따르는 스킬을 즉발로 분류한다. 스킬 선택과 아이콘의 조준 표시가 이 분류를 함께 쓴다.

RPG의 습득 스킬과 등급은 프로필에, 슬롯별 스킬 ID는 장착 구성에 둔다.

1. 전투 준비 화면에서 **습득 → 장착 → 슬롯 맞바꾸기 → 다른 스킬로 교체 → 저장 후 다시 입장**을 구현한다. 배운 스킬만 장착할 수 있고 빈 슬롯은 시전할 수 없다. 초기 시험에서는 중복 장착을 막고 평타와 회피를 별도 버튼으로 둔다.
2. 슬롯을 누르면 시작 구성에서 스킬 ID를 조회한다. 승인된 시전과 발사체는 그 스킬 ID를 끝까지 쓴다. 쿨다운과 충전 횟수도 스킬에 귀속한다. 전투 중 교체를 허용하는 모드는 변경 명령을 권위 있는 세션에서 순서대로 적용하고, 조준 도중 장착이 바뀐 입력은 취소한다.
3. **수동 발동**은 플레이어의 요청으로 시작한다. **자동 발동**은 무기별 간격에 따라 코어가 요청한다. 둘은 같은 입력 종류·거리·쿨다운·피격 판정을 쓰고 목표 선택과 발동 조건만 다르다.

## 모드 조합과 구현 순서

모드별 카메라·공격 방식과 고유 규칙은 [모드별 설계](README.md#모드)에 있다.

1. **기존 경기 기준을 고정한다.** 지원하는 리플레이 버전의 대표 입력으로 중간 위치, 시전·발사·피격 틱, 최종 점수와 결과를 확보한다. [제작 프레임워크 계획 1](FRAMEWORK.md#계획)과 같은 일이다.
2. **쿼터뷰 시험판을 완주할 수 있게 만든다.** 싱글플레이로 방 한 개, 주자 한 명, 근접·원거리 적 각 한 종류를 제공한다. 두 장착 칸에 넣을 스킬 세 개를 준비한다. 준비 화면의 장착 편집, 방 클리어·패배·재시도까지 연결한 뒤 실험실의 해당 버튼을 활성화한다.
3. **다른 발동 방식으로 공통 전투를 검증한다.** 같은 스킬의 수동·자동 발동에서 발사·적중·피해를 대조한다. 그다음 전방 생성·웨이브·증강을 붙이고 쿼터뷰와 자동 발동을 묶어 뱀서류를 만든다.
4. **TPS 목표전과 협동을 붙인다.** TPS의 카메라·시야·입력을 거점 점령에서 검증하고 AOS에 재사용한다. 웨이브와 TPS가 검증되면 좀비 협동전과 협동 작전에 연결한다. 로컬 파티 규칙이 안정된 뒤 친구방에서 참가자·봇·재접속·권위 있는 결과를 확인한다.
5. **스토리에 두 모드를 연결한다.** 클리어한 임무에만 기록과 보상을 반영하고, 서로 다른 모드로 이어지는 두 임무에서 해금·재시도·새로고침을 검증한다.

## 완료 확인

| 범위             | 통과 조건                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 마차전           | 현행 규칙의 리플레이가 중간 위치·체력·쿨다운·시전·피격과 최종 결과를 재현한다. 도로 이동, 점프, 자동 평타 범위, 조준 시야와 화면 비율 기록, Photon 명령 순서에 회귀가 없다. [시야](../../tests/integration/raid/raid-sight.test.mjs) · [리플레이](../../tests/integration/raid/raid-replay.test.mjs) · [경기 권위](../../tests/integration/multiplayer/raid-authority.test.mjs) |
| 쿼터뷰           | 카메라 줌·화면 크기와 무관하게 같은 월드 명령은 같은 결과를 낸다. 이동 중 평타와 스킬 조준, 조준 취소, 적이 겹친 상황, 방 클리어와 실패·재시도를 키보드와 터치에서 확인한다.                                                                                                                                                                                                    |
| 스킬 장착        | 습득 전 장착 거부, 빈 슬롯, 교체와 맞바꾸기, 재입장 저장 복원, 쿨다운 유지, 조준 중 교체 취소, 발사 뒤 슬롯 변경을 각각 검증한다. 첫 RPG에서 전투 중 장착 변경은 거부한다.                                                                                                                                                                                                      |
| 자동 발동·웨이브 | 같은 초기 상태와 시드, 같은 승인 입력을 반복해 자동 발동 틱·적중·처치·최종 결과가 일치한다. 적 수를 늘리며 코어 틱 시간과 렌더 프레임 시간을 따로 측정한다.                                                                                                                                                                                                                     |
| 세션 전환        | 입장·취소·재시도·로비 복귀에서 이전 렌더 루프와 입력이 해제된다. 초기 구성과 입력 기록으로 신규 세션을 재현하고, 마차전 기록은 기존 판독 경로를 쓴다.                                                                                                                                                                                                                           |
