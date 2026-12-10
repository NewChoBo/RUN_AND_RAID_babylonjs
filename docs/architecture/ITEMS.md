# 아이템

장비와 소모품을 모든 모드가 같은 정의로 쓰기 위한 설계다. 마차전의 픽창 장비, 쿼터뷰 RPG의 가방과 장착, 생존전의 획득 보상이 같은 아이템 정의와 같은 계산을 쓴다. 피해 계산에 들어가는 순서는 [피해 계산](DAMAGE.md)에 있다.

## 지금 있는 것

| 무엇               | 자리                                                                                                                                       | 한계                                                             |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| 능력치 키와 이름표 | [`stat-labels.ts`](../../src/content/items/stat-labels.ts), 합산은 [`item-stats.ts`](../../src/game/items/item-stats.ts)의 `itemModifiers` | 공용으로 옮겼다                                                  |
| 장비 묶음 2개      | [`gear-pages.ts`](../../src/content/items/gear-pages.ts)의 `equipmentPages`(`darkKnight`, `kaikenSet`). 칸 4개에 고정 수치                 | 아이템이 아니라 "묶음" 단위. 등급·무작위 옵션·아이템 ID가 없다   |
| 스킨 옵션 12종     | [`skin-options.ts`](../../src/content/raid/draft/skin-options.ts)의 `skinEffects`                                                          | 능력치 하나씩. 마차전 픽창 기능                                  |
| 경기에 넣는 방법   | `draftModifiers` → `CombatModifiers` → `runner.modifiers`                                                                                  | 고정 수치만. 맞힐 때 효과, 조건부 효과, 사용 효과가 없다         |
| 피해 계산          | [`stat-effects.ts`](../../src/game/combat/stat-effects.ts), [`damage.ts`](../../src/game/combat/damage/damage.ts)                          | 장비 수치와 스탯 효과를 한 번에 더한다. 아이템이 바로 쓸 수 있다 |
| RPG 설계 목록      | [가방·장착·장비 효과·소모품](modes/quarter-view-rpg/DESIGN-BACKLOG.md)                                                                     | 결정 대기                                                        |

원작 장비는 열두 종류에 일반·마법·희귀·고유·전설 다섯 등급이다([공식 가이드](../original/OFFICIAL-GUIDE.md#등급과-장비)).

| 종류   | 능력치        | 종류   | 능력치                  |
| ------ | ------------- | ------ | ----------------------- |
| 검     | 공격력        | 갑옷   | 최대 체력               |
| 지팡이 | 마법 공격력   | 투구   | 체력 재생력 %           |
| 장갑   | 방어 관통력 % | 마법서 | 재사용 시간 감소 %      |
| 목걸이 | 마법 관통력 % | 활     | 공격 속도 %, 치명타율 % |
| 방패   | 방어력        | 귀걸이 | 평타·스킬 흡혈 %        |
| 망토   | 마법 저항력   | 신발   | 이동 속도 %             |

## 원칙

- **정의는 공용, 소유와 획득은 모드.** 아이템이 무엇인지(종류, 등급, 수치 범위, 효과)는 공용 폴더에 둔다. 누가 가졌는지, 어떻게 얻는지, 경기에 몇 개를 들고 가는지는 모드가 정한다.
- **경기 안에서는 수치만 본다.** 전투 코어는 아이템 ID를 모른다. 장착 구성이 경기 시작 전에 `CombatModifiers`(고정 수치)와 `ItemEffect` 목록(동작)으로 바뀌어 들어간다. 경기 중 장착이 바뀌는 모드는 같은 변환을 명령으로 다시 한다.
- **무작위는 획득 때 한 번.** 옵션 수치를 굴리는 것은 아이템을 얻을 때이고, 굴린 값을 아이템 인스턴스에 저장한다. 경기 시작마다 다시 굴리지 않는다. 경기 기록에는 변환된 수치를 남겨 정의가 바뀌어도 재생이 같다.
- **영웅 ID로 분기하지 않는다.** 특정 영웅 전용 장비(카이켄 세트 등)는 아이템의 착용 조건 데이터로 표현한다.

## 계층과 자리

```text
src/game/items/            규칙. 타입, 장착 검사, 구성 → 수치·효과 변환
  item-stats.ts              능력치 키와 itemModifiers(보너스 목록) → CombatModifiers  (있음)
  item.ts                    ItemDefinition, ItemInstance, ItemEffect
  loadout.ts                 장착 칸 검사, 장착 구성 → 보너스 목록·효과
src/content/items/         데이터
  stat-labels.ts             능력치 이름표  (있음)
  gear-pages.ts              마차전 픽창의 장비 묶음  (있음)
  slots.ts                   종류 12개와 칸
  grades.ts                  등급 5개와 종류별 수치 범위(원작 4월 표)
  catalog.ts                 아이템 정의. 원작 아이콘 60개에 대응
  sets.ts                    묶음(지금의 equipmentPages)과 세트 효과
src/content/locales/       아이템 이름과 능력치 이름표
src/ui/                    아이템 칸, 툴팁, 능력치 비교 표(공용 컴포넌트)
src/features/<모드>/        가방·상점·픽창 화면. 공용 컴포넌트를 배치만 한다
src/platform/browser/storage/  가진 아이템 저장. 온라인은 서버가 권위
```

[모드 경계 검사](../../tests/unit/architecture/mode-boundary.test.mjs)에 `items/`를 공용 폴더로 등록한다.

## 정의

```ts
interface ItemDefinition {
  id: string; // 'sword:knight'
  kind: ItemKind; // 'sword' | 'staff' | ... 열두 종류
  grade: ItemGrade; // 'common' | 'magic' | 'rare' | 'unique' | 'legend'
  stats: readonly StatRoll[]; // [키, 최소, 최대]. 등급 표에서 기본값을 받는다
  effects?: readonly ItemEffect[];
  requires?: { heroes?: readonly HeroId[]; level?: number };
  icon: string;
}

interface ItemInstance {
  id: string; // 인스턴스 고유 ID
  item: ItemDefinition['id'];
  rolls: readonly number[]; // stats와 같은 순서로 굴린 값
  rank?: number; // 강화 단계(모드가 쓰면)
}

type ItemEffect =
  | { kind: 'stats'; stats: CombatStatChanges; when?: ItemCondition } // 조건부 상시 수치
  | { kind: 'onHit'; effects: readonly StatEffect[]; chancePercent?: number; skillOnly?: boolean }
  | { kind: 'onHitSelf'; effects: readonly StatEffect[] } // 맞힐 때 자신에게
  | { kind: 'active'; skill: SkillId; charges?: number } // 사용 아이템
  | { kind: 'infusion'; infusion: Infusion }; // 공격에 속성 부여. ELEMENTS.md

type ItemCondition =
  | { kind: 'hpBelowPercent'; percent: number }
  | { kind: 'enemiesWithin'; metres: number; count: number }
  | { kind: 'afterSkillSeconds'; seconds: number };
```

- **고정 수치**는 `CombatModifiers`에 더한다. 지금 픽창 장비와 스킨 옵션이 쓰는 길과 같다.
- **조건부 수치**는 영웅의 `passiveStats`와 같은 자리에서 매 피해 묶음마다 조건을 읽어 더한다. 해머 패시브(6m 안의 적마다 방어력)와 같은 꼴이다.
- **맞힐 때 효과**는 피해 계산 11단계에서 타격 규칙의 `statEffects`와 같이 건다. "맞힌 적의 방어력 5 감소, 3초, 최대 3중첩"은 `defenseBreak({ key: 'item:cleaver', ticks: 90, armor: 5, maxStacks: 3, timing: 'refresh' })`다. 확률이 있으면 경기 시드에서 뽑는다.
- **사용 아이템**은 스킬 정의를 그대로 쓴다. 쿨다운과 충전은 스킬에 귀속한다(공용 [스킬 장착](SHARED.md#스킬-습득-장착-발동)).

## 계산

장착 구성 → 경기 수치의 순서다. 반올림은 피해 계산 단계에서만 하고 여기서는 실수로 둔다.

1. 영웅 기본 능력치(등급표에서 환산한 값).
2. 아이템의 고정 수치를 더한다. 같은 키는 합한다.
3. 세트 효과를 더한다(묶음에 정해진 개수 이상 장착했을 때).
4. 스킨 옵션을 더한다.
5. 상한을 적용한다. 관통 %는 100, 재사용 시간 감소는 40%, 이동 속도 증가는 30%를 넘지 않는다(복각판 값, 원작 미확인).
6. 경기 중에는 피해 계산의 네 출처(장비, 영웅 규칙, 오라, 스탯 효과)로 합쳐진다.

비율 능력치(체력 +10% 같은)는 아직 원작에 없다. 필요해지면 2단계 뒤에 "기본 능력치에만 곱한다"로 정한다.

## 모드별 쓰임

| 모드       | 소유                                   | 경기에 들고 가는 것                         | 지금           |
| ---------- | -------------------------------------- | ------------------------------------------- | -------------- |
| 마차전     | 계정이 가진 장비. 지금은 고정 묶음 2개 | 픽창에서 고른 묶음 하나(칸 4개)와 스킨 옵션 | 묶음 → 수치만  |
| 쿼터뷰 RPG | 가방(칸 제한, 스택)                    | 장착 칸 전부. 전투 중 장착 변경은 명령      | 설계 목록 단계 |
| 생존전     | 판 안에서 줍는 것                      | 판이 끝나면 사라짐                          | 없음           |

마차전의 묶음은 "아이템 네 개의 이름 붙은 조합"으로 바뀐다. 묶음 데이터는 아이템 ID 네 개와 굴린 값으로 적고, 지금의 수치(`darkKnight`의 검 8.65 등)는 그 굴린 값이 된다. 경기 결과는 바뀌지 않는다.

## 경기 기록과 온라인

- 경기 시작 상태에 참가자마다 **변환된 수치와 효과 목록**을 남긴다. 아이템 정의나 등급 표가 바뀌어도 기록은 같은 결과를 낸다.
- 온라인에서는 방장(또는 서버)이 참가자가 낸 장착 구성을 정의 표와 대조해 검사한다. 범위를 벗어난 굴림 값, 가지지 않은 아이템, 착용 조건이 맞지 않는 아이템은 빈 칸으로 바꾼다.
- 장비 정의가 판정을 바꾸면 `RAID_RULES_VERSION`을 올린다.

## 구현 순서

1. **공용으로 옮기기(완료).** 능력치 이름표는 `src/content/items/stat-labels.ts`, 장비 묶음은 `src/content/items/gear-pages.ts`, 합산은 `src/game/items/item-stats.ts`로 옮겼다. 마차전의 스킨 옵션과 픽창 구성의 합산(`equipmentModifiers`)은 `content/raid/draft/skin-options.ts`에 남는다. 경계 검사에 `items/`를 등록했다.
2. **정의와 등급 표.** 종류 12개, 등급 5개의 수치 범위, 원작 아이콘 60개를 정의로 옮긴다. 지금의 묶음 2개를 아이템 인스턴스 네 개씩으로 다시 적는다.
3. **효과.** 조건부 수치와 맞힐 때 효과를 `ItemEffect`로 넣고, 피해 계산의 해당 단계에서 읽는다. 장비 하나로 시험한다.
4. **공용 UI.** 아이템 칸, 툴팁, 장착 전후 비교를 `src/ui/`에 만들고 픽창이 쓴다.
5. **치명타.** 활 장비의 치명타율이 들어오려면 [피해 계산](DAMAGE.md#아직-이-계산-밖에-있는-것)의 치명타 단계가 먼저다.
6. **소유와 저장.** RPG 가방, 획득, 굴림, 저장. 온라인 검사.

## 정할 것

- 마차전에서 장비를 경기 밖에서 모으게 할지, 지금처럼 정해진 묶음만 고르게 할지.
- 등급 표의 수치 범위 안에서 굴릴지, 등급마다 한 값으로 둘지(원작은 범위였다).
- 상한 값(재사용 시간 감소, 이동 속도)과 치명타 피해 배율. 원작 자료가 없다.
