# 공용 전투와 모드

세션, 전투, 스킬의 공용 계약과 모드가 넘기는 규칙을 다룬다. 폴더 자리는 [디렉토리 구조](STRUCTURE.md), 화면을 그리는 계약은 [엔진 구조](ENGINE.md)에 있다. 게임 코어를 고칠 때는 [게임 코어 작업 규칙](../../src/game/AGENTS.md)을 따른다.

## 책임

| 책임      | 자리                                                                                         |
| --------- | -------------------------------------------------------------------------------------------- |
| 입력      | 브라우저 UI가 키·포인터·패드를 이동 벡터와 조준으로 바꾼다. 조작 설정이 배치와 해석을 정한다 |
| 카메라    | `src/presentation/`이 추격·TPS·쿼터뷰 카메라와 화면 조준을 계산한다                          |
| 세션      | 코어가 명령의 유효성과 적용 순서를 정한다. 호스트가 틱 진행 시점을 정한다                    |
| 전투      | 피해, 방어, 쿨다운, 사거리와 선딜, 투사체와 장판. 이벤트에 틱과 월드 좌표를 담는다           |
| 모드 규칙 | 적 생성, 목표, 승패, 팀·부활. 봇과 자동 공격도 전투의 시전 검증 경로를 쓴다                  |

## 공용 로직과 모드의 경계

1. 공용 폴더는 모드 폴더를 가져오지 않는다.
2. 모드 폴더는 다른 모드 폴더를 가져오지 않는다.
3. 모드마다 다른 규칙은 공용 코드가 인터페이스로 받고 모드가 구현을 넘긴다.

[모드 경계 검사](../../tests/unit/architecture/mode-boundary.test.mjs)가 1과 2를 import 수로 잰다. 상한은 줄일 수만 있다. 남은 것은 모드를 등록하는 [`app/modes.ts`](../../src/app/modes.ts)와 마차전 문구다.

### 지면과 시야

[`CombatMatch`](../../src/game/combat/combat-match.ts)는 이동과 시야를 필수 옵션 두 개로 받는다. 공용 전투에는 기본 구현이 없다.

```ts
interface CombatGround {
  positionAfter(runner: CombatantView, ticks: number): CombatPoint;
  planDash(from: CombatantView, point: CombatPoint, ticks: number, travel: DashTravel): DashPlan;
  restingPoint(runner: CombatantView, point: CombatPoint): CombatPoint;
}

interface CombatSight {
  canSee(
    viewer: CombatantView,
    point: CombatPoint,
    height: number,
    aim?: 'target' | 'ward',
  ): boolean;
  basicReaches(runner: CombatantView, point: CombatPoint, aimYaw?: number): boolean;
}
```

| 모드   | 지면                                                                                          | 시야                                                                                       |
| ------ | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| 마차전 | [`raidRoad`](../../src/game/raid/movement/runner-motion.ts). 마차 기준 좌표, 땅이 뒤로 흐른다 | [`raidSight`](../../src/game/raid/movement/raid-sight.ts). 추격 카메라 화면 안만 보인다    |
| 필드   | [`terrainGround`](../../src/game/combat/combat-terrain.ts). 정지 지형의 이동과 경계           | [`openSight`](../../src/game/combat/combat-terrain.ts). 평타는 겨눈 방향의 부채꼴에 닿는다 |

모드는 그 밖에 가만히 있을 때의 방향(`idleFacing`), 스킬 조준의 경계(`skillGeometry`), 피격·부활 규칙(`hitRules`), 목표물(`objective`)을 넘긴다.

### 연습 필드와 런

영웅 한 명이 서는 필드([`HeroPractice`](../../src/game/session/hero-practice.ts))는 공용이고, 그 위의 런은 모드가 [`FieldRunRules`](../../src/game/session/field-run.ts)로 넘긴다. 생존전은 [`survivalRunRules`](../../src/game/survivors/survival-practice.ts)로 라운드·레벨·증강·승패를 담은 `SurvivalRun`을 넘기고, 공용 필드는 그 타입을 모른다.

## 세션

- 경기는 30Hz 고정 틱과 시드로 진행한다([`combat-tick.ts`](../../src/game/combat/combat-tick.ts)). 이동·쿨다운·시전 준비 시간은 틱 단위다.
- 입력은 승인 틱과 순서가 있는 월드 명령이다. 방향·지점·대상 입력을 구분하고, 대상은 개체 ID로 가리킨다.
- HUD·FX·소리·리플레이는 이벤트의 틱과 좌표를 같이 쓴다. 독립 타이머를 두지 않는다.
- 기록에는 모드, 규칙 버전, 시작 구성, 시드, 승인 입력을 둔다. 리플레이와 온라인 방은 규칙 버전으로 나뉜다. 판정이 바뀌면 규칙 버전을 올리고 [기준 경기](../../tests/integration/raid/raid-combat-baseline.test.mjs)를 다시 뽑는다.

## 스킬

스킬은 `vallet:e`처럼 ID를 가진 [정의 객체](../../src/game/heroes/hero-definition.ts)다. 조준 유형, 사거리, 공격 형태와 피해 규칙, 시전 동작, 효과 선택을 한 객체에서 읽는다.

- [공용 실행기](../../src/game/combat/skills/skill-execution.ts)가 해석된 시전을 받아 모드의 발사·설치·이동·피격 함수를 부른다.
- 피격·강제 이동·투사체·장판의 데이터는 [`attack-rule.ts`](../../src/game/combat/attack-rule.ts), 피격 대상 계약은 [`combat-target.ts`](../../src/game/combat/combat-target.ts)에 있다.
- 입력 버퍼와 시전 순서는 [전투 규칙](COMBAT.md#스킬-입력)에 있다.
- 공용 코드는 영웅 id로 분기하지 않는다. 영웅마다 다른 값은 `src/content/`의 표에서 읽는다.

## 시점

- **마차전**: 진행 방향이 정해진 추격 시점, 반원 패드의 좌우 이동·감속, 자동 평타.
- **TPS**: 왼쪽 이동과 오른쪽 시야 회전. 카메라 중심을 따라 조준하고 실제 발사점에서 가림을 검사한다.
- **쿼터뷰**: 회전이 고정된 추적 카메라와 화면 기준 360° 이동. 지점 스킬은 화면 광선과 지면의 교점을 쓴다.

## 남은 일

- `SkillGeometry`와 `CombatGround`가 같은 지면을 따로 묻는다. 하나로 합친다.
- 이동 입력 형식(`side`·`brake`·`yaw`)과 `appliedBrake`가 마차전의 반원 패드에서 왔다. 리플레이 판독 경로를 정한 뒤 공용 형식(방향과 세기)으로 바꾼다.
- 여덟 영웅이 `onOutgoingHit`에서 피해 배율을 직접 곱한다. [피해 계산](COMBAT.md#피해-계산)의 단계로 옮긴다.
- 레이드와 필드의 장면 빌더·조준 흐름·HUD 조립·렌더 호스트가 같은 일을 따로 한다. 세 번째 모드 전에 모은다.
- 모드 ID와 시작 구성을 받아 세션·화면·오디오를 열고 정리하는 공용 실행기가 없다. 라우트가 화면 이름으로 분기한다.
