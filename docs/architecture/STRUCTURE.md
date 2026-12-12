# 디렉토리 구조

폴더만 보고 두 가지를 알 수 있어야 한다. 어느 계층의 코드인지, 그리고 모든 모드가 쓰는 코드인지 한 모드만 쓰는 코드인지다. 경계 규칙은 [작업 규칙](../../AGENTS.md#공용-로직과-모드-경계)에 있다.

## 계층

첫 단계 폴더가 계층이다. lint, 타입 검사, import 별칭(`#game`, `#content`, `#presentation`)이 경로를 기준으로 import 방향을 강제한다.

| 계층                | 내용                                          | 가져올 수 있는 것                                      |
| ------------------- | --------------------------------------------- | ------------------------------------------------------ |
| `packages/`         | 엔진 계약, 드라이버, 제작 효과. 게임을 모른다 | 자기 파일, 코어, 자기 SDK                              |
| `src/shared/`       | 수학 같은 기초 함수                           | 없음                                                   |
| `src/game/`         | 시뮬레이션. 브라우저 타입 없이 검사한다       | `shared`, `content`의 수치                             |
| `src/content/`      | 수치, 스킬·FX 설정, 문구, 에셋 경로           | `game`의 타입과 상수                                   |
| `src/presentation/` | 게임 상태 → 장면. 브라우저 타입 없이 검사한다 | `game`, `content`, 엔진 코어                           |
| `src/ui/`           | 게임 상태를 모르는 공용 UI 부품               | 없음. 문구는 앱이 `uiText()`로 넣는다                  |
| `src/platform/`     | 브라우저·엔진·네트워크·저장소 연결            | 아래 계층 전부. `features`·`app`은 안 된다             |
| `src/features/`     | 화면. 입력, HUD, 세션 구동                    | 아래 계층 전부. 엔진은 `platform/browser/rendering/`만 |
| `src/app/`          | 시작, 라우트, 모드 등록                       | 전부                                                   |

## 모드와 공용

- **모드**: 모드 이름 폴더(`raid/`, `survivors/`, `third-person/`)와 그 아래 전부. 모든 계층에서 같은 이름을 쓴다.
- **공용**: 그 밖의 폴더. 이름은 하는 일을 적는다(`combat/`, `heroes/`, `actors/`, `rendering/`).
- **앱**: 모드 밖의 화면(`app/`, `features/{launch,lobby,shop,settings,map-editor}/`).

파일 이름 접두사(`raid-*.ts`)로는 모드를 구분하지 않는다. 경로에 모드 폴더가 있어야 [경계 검사](../../tests/unit/architecture/mode-boundary.test.mjs)가 모드 코드로 센다.

영웅·몬스터·마차 같은 개체의 **정의**(몸, 수치, 공격, 움직임, 모델, 모션)는 공용이고, **역할**(편, 등장 시점, 추격 대상, 목표물 여부)은 모드가 정한다. 처음 쓰는 모드가 하나뿐이어도 정의는 공용 폴더에 두고, 모드마다 다른 값은 인자로 받는다.

## 구조

```text
packages/
  engine-core/  engine-driver-babylon/  engine-driver-babylon-lite/
  fx/           제작 효과의 카탈로그·재생·검사(코어만 가져온다)
src/
  shared/
  game/
    session/  pawn/  combat/  terrain/  vision/      공용 규칙
    arena/  waves/  progression/                     공용 경기 규칙과 성장
    heroes/<영웅>/  monsters/  structures/  items/   공용 개체
    raid/  survivors/                                모드
  content/
    combat/  characters/  monsters/  items/  terrain/  locales/
    effects/                                         제작 효과 카탈로그
    raid/  survivors/
  presentation/
    actors/  combat/  field/  rendering/  terrain/  vision/
    raid/  third-person/
  ui/
  platform/
    browser/
      rendering/<모드>/   렌더러 선택, 모드별 호스트, 경기 밖 화면의 스테이지(모델 미리보기, 맵 에디터, FX 실험실)
      babylon/            Babylon 드라이버 등록(게임 코드 없음)
      babylon-lite/  unity/  audio/  storage/  device/  assets/  navigation/  performance/
    photon/<모드>/  server/<모드>/
  features/
    combat/                                          경기 화면 공용 부품, 연습 필드
    raid/  survivors/  third-person/
    launch/  lobby/  shop/  settings/  map-editor/
  app/
tests/        unit/  integration/  content/  fixtures/
tools/        assets/  audio/  audit/  build/  engine/
engines/unity/
public/assets/
```

공용 전투 판정은 `src/game/combat/`의 `projectiles/`, `skills/`, `movement/`, `damage/`로, 전투 표현은 `src/presentation/combat/`의 `aim/`, `audio/`, `hud/`, `effects/`로 나눈다. 혼자 조작하는 영웅이 서는 연습 필드는 공용이다([`hero-practice.ts`](../../src/game/session/hero-practice.ts), `src/presentation/field/`, [`practice-fields.ts`](../../src/features/combat/practice-fields.ts)). 생존전은 그 위에 런만 얹는다. 맵은 엔진 중립 문서로 읽는다. 규격, 읽기·쓰기, 구역 나누기는 `src/game/terrain/`에, 내장 맵과 에셋 목록은 `src/content/terrain/`에 둔다([맵 규격](MAP.md)).

## 새 모드

모드 이름을 정하고 필요한 계층에만 같은 이름의 폴더를 만든다. 진입점은 [`src/app/modes.ts`](../../src/app/modes.ts)에, 이름은 경계 검사의 `modes`에 등록한다. 다른 모드 폴더의 코드가 필요하면 가져오지 않고 공용 폴더로 옮긴다.

## 남은 일

- 마차전 문구가 공용 문구 파일(`content/locales`)에서 레이드 설정을 읽는다. 문구를 모드별로 나눈다.
- `public/assets/raid/` 아래에 모든 모드가 쓰는 영웅 모델, 스킬 FX, 효과음, 장비 아이콘이 있다. [이전 주소 처리](../../tools/build/legacy-assets.js)와 함께 `heroes/`·`combat/`으로 옮긴다.
- 얼굴 크롭·원화·스킬 아이콘 연결이 `features/raid/characters/`에 있다. 공용으로 옮긴다.
- 몬스터는 영웅 정의를 빌려 명단에 들어가고, `CombatMatch`는 구조물을 목표물 하나로만 받는다.
- 테스트 이름은 검사 대상을 앞에 둔다(`hero-<영웅>-`, `combat-`, `raid-`). 기존 파일은 고칠 때 바꾼다.
