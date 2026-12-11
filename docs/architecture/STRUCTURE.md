# 디렉토리 구조

모드를 계속 추가할 것이므로 폴더만 보고 두 가지를 알 수 있어야 한다. 이 코드가 어느 계층인지, 그리고 모든 모드가 쓰는지 한 모드만 쓰는지다. 경계 규칙은 [작업 규칙](../../AGENTS.md#공용-로직과-모드-경계), 게임 코어의 계약은 [공용 전투와 모드](SHARED.md)에 있다.

## 두 축

**계층**은 첫 단계 폴더다. 누가 누구를 가져올 수 있는지를 정하고, lint와 타입 검사가 경로로 강제한다.

| 계층                | 내용                                          | 가져올 수 있는 것                                 |
| ------------------- | --------------------------------------------- | ------------------------------------------------- |
| `packages/`         | 엔진 계약과 드라이버. 게임을 모른다           | 자기 파일, 코어, 자기 SDK                         |
| `src/shared/`       | 수학 같은 기초 함수                           | 없음                                              |
| `src/game/`         | 시뮬레이션. 브라우저 타입 없이 검사한다       | `shared`, `content`의 수치                        |
| `src/content/`      | 수치, 스킬·FX 설정, 문구, 에셋 경로           | `game`의 타입과 상수(영웅 id, 틱 시간, 영웅 튜닝) |
| `src/presentation/` | 게임 상태 → 장면. 브라우저 타입 없이 검사한다 | `game`, `content`, 엔진 코어                      |
| `src/ui/`           | 게임 상태를 모르는 공용 UI 부품               | 없음. 문구는 앱이 `uiText()`로 넣어 준다          |
| `src/platform/`     | 브라우저·엔진·네트워크·저장소 연결            | 아래 계층 전부. `features`·`app`은 안 된다        |
| `src/features/`     | 화면. 입력, HUD, 세션 구동                    | 아래 계층 전부. 엔진은 `rendering/`만             |
| `src/app/`          | 시작, 라우트, 계층 연결(공용 UI 문구 등)      | 전부                                              |

**범위**는 계층 안의 폴더 이름이다.

- **모드**: 모드 이름을 가진 폴더(`raid/`, `survivors/`, `third-person/`)와 그 아래 전부. 그 모드의 규칙과 화면이다.
- **공용**: 그 밖의 폴더. 모든 모드가 쓰고, 이름은 하는 일을 적는다(`combat/`, `heroes/`, `actors/`, `rendering/`).
- **앱**: 모드 밖의 화면과 시작 코드(`app/`, `features/launch/`, `features/lobby/`, `features/shop/`, `features/settings/`, `features/map-editor/`).

경로에 모드 이름 폴더가 있으면 모드 코드다. 파일 이름의 접두사(`raid-*.ts`)로는 구분하지 않는다. 모드 전용 파일이 공용 폴더에 놓이면 검사가 공용 코드로 세기 때문이다.

## 개체와 역할

영웅, 몬스터, 마차 같은 개체는 어느 모드의 것도 아니다. 다른 장르의 모드가 같은 개체를 다른 일에 쓸 수 있으므로, 개체가 무엇인지와 모드가 그것에 무슨 일을 시키는지를 나눠 둔다.

| 나누는 것 | 내용                                                                                      | 자리                                                                                                |
| --------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| 정의      | 몸의 크기와 닿는 범위, 체력·공격 수치, 공격 동작, 움직이는 방식, 모델과 모션, FX와 소리   | 공용. `src/game/`의 `heroes/`·`monsters/`·`structures/`, `src/content/`, `src/presentation/actors/` |
| 역할      | 어느 편인지, 언제 어디에 나오는지, 누구를 쫓는지, 목표물인지, 쓰러지면 무슨 일이 생기는지 | 모드. `src/game/<모드>/`                                                                            |

지금 있는 개체는 다음과 같이 나뉜다.

| 개체   | 공용 정의                                                                                                                                                                          | 모드의 역할                                                                                                                                                                                                                           |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 영웅   | [`src/game/heroes/`](../../src/game/heroes/hero-definition.ts)의 스킬과 패시브, `src/content/`의 수치와 외형                                                                       | 마차전은 2대2 주자로 편성한다. 생존전 연습은 혼자 조작하는 주인공으로 쓴다                                                                                                                                                            |
| 슬라임 | [몸과 물기, 대상에게 다가가는 움직임](../../src/game/monsters/slime.ts), [모델과 높이](../../src/content/monsters/slime.ts), [모션](../../src/presentation/actors/slime-motion.ts) | 생존전 연습이 [플레이어를 쫓는 적으로 두고 쓰러지면 근처에 다시 낸다](../../src/game/session/slime-encounter.ts)                                                                                                                      |
| 마차   | [차체 크기와 공격이 닿는 지점](../../src/game/structures/wagon.ts). 위치는 모드가 틱마다 알려 준다                                                                                 | 마차전이 [주자 앞에서 차선을 오가는 경로](../../src/game/raid/arena/wagon.ts)를 주고, [두 팀이 피해를 겨루는 목표물](../../src/game/raid/arena/wagon-contest.ts)로 삼는다. 호위 대상이나 엄폐물로 쓰는 모드는 다른 경로와 규칙을 준다 |

새 개체를 만들 때는 처음 쓰는 모드가 하나뿐이어도 정의를 공용 폴더에 둔다. 정의는 모드의 값을 읽지 않고, 모드마다 달라지는 값(쫓을 대상, 지면의 이동 속도, 다시 나오는 시간, 위치)은 인자로 받는다.

## 구조

```text
packages/
  engine-core/  engine-driver-babylon/  engine-driver-babylon-lite/
src/
  shared/
  game/
    session/  pawn/  combat/  terrain/  vision/      공용 규칙
    arena/  waves/  progression/                     공용 경기 규칙과 성장
    heroes/<영웅>/  monsters/  structures/  items/   공용 개체
    raid/  survivors/                                모드
  content/
    combat/  characters/  monsters/  items/  terrain/  locales/  공용
    raid/  survivors/                                모드
  presentation/
    actors/  combat/  field/  rendering/  terrain/  vision/  공용
    raid/  third-person/                             모드
  ui/                                                공용 UI 부품, styles/, templates/
  platform/
    browser/
      rendering/        렌더러 선택, 옵션, 연습 필드와 아레나 호스트.  rendering/<모드>/  모드별 호스트
      audio/            효과음 재생기.        audio/<모드>/      모드별 음악과 연결
      storage/                                storage/<모드>/    모드별 저장 기록
      babylon/          actors/ effects/ customs/ 공용.  babylon/<모드>/  모드 전용 표현
      babylon-lite/  unity/
      device/  assets/  navigation/  performance/
    photon/                                   photon/<모드>/     모드별 방
    server/                                   server/<모드>/
  features/
    combat/                                          경기 화면이 함께 쓰는 부품, 필드 화면과 연습 필드
    raid/  survivors/  third-person/                 모드 화면
    launch/  lobby/  shop/  settings/  map-editor/   앱 화면
  app/
tests/        unit/  integration/  content/  fixtures/
tools/        assets/  audio/  build/  engine/  native-poc/
engines/unity/
public/assets/
docs/architecture/modes/<모드>.md
```

혼자 조작하는 영웅이 서는 연습 필드는 공용이다. 세션은 [`src/game/session/hero-practice.ts`](../../src/game/session/hero-practice.ts), 장면 빌더와 조준은 `src/presentation/field/`, 렌더 호스트는 `src/platform/browser/rendering/practice-*.ts`, 화면은 [`src/features/combat/practice-fields.ts`](../../src/features/combat/practice-fields.ts)에 있다. 훈련장, 지형 시험장, 맵 전투, 3인칭 전투가 이것을 쓰고, 생존전은 그 위에 [런](SHARED.md#연습-필드와-런)만 얹는다.

데스매치와 배틀로얄의 참가자 편성, 고정 틱과 승패 판정은 `src/game/arena/`에 둔다. 시점별 입력은 같은 월드 좌표 명령을 만든다. 가변 정원 팀전 방과 방장 승계는 [공용 아레나와 멀티플레이](modes/third-person-multiplayer.md)에 정리했다.

공용 전투 판정은 `src/game/combat/` 아래에서 투사체(`projectiles/`), 스킬(`skills/`), 이동(`movement/`), 피해 처리(`damage/`)로 나눈다. 전투 표현은 `src/presentation/combat/` 아래의 `aim/`, `audio/`, `hud/`, `effects/`에 둔다. 범위·동작·상태에 붙는 효과는 각각 `effects/area/`, `effects/motion/`, `effects/status/`에서 찾을 수 있다.

영웅 녹음은 `public/assets/heroes/<영웅>/audio/`에 둔다. 제작 도구는 `tools/assets/` 아래에서 3ds Max 작업(`max/`), 캐릭터 모션과 외형(`characters/`), 초상화 렌더링(`portraits/`)으로 나눈다.

단위 테스트와 통합 테스트는 각각 `tests/unit/`과 `tests/integration/` 아래에 검증 대상으로 묶는다. 예를 들어 음성 재생 조건은 `unit/audio/`, 경기 이벤트와 녹음의 연결은 `integration/audio/`에서 확인한다. 콘텐츠 목록과 규격 검사는 `tests/content/`에 둔다.

## 새 모드가 두는 자리

모드 이름을 하나 정하고 모든 계층에서 같은 이름의 폴더를 쓴다. 필요한 계층에만 만든다.

| 자리                                                                        | 넣는 것                                                                                                          |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `src/game/<모드>/`                                                          | 승패와 목표, 개체의 역할(편성, 생성, 경로), 지면(`CombatGround`)과 시야(`CombatSight`) 구현, 세션, 봇, 기록 형식 |
| `src/content/<모드>/`                                                       | 그 모드만의 수치, 전장 데이터, 편성                                                                              |
| `src/presentation/<모드>/`                                                  | 장면 빌더, 조준 도우미, 카메라                                                                                   |
| `src/platform/browser/rendering/<모드>/`                                    | 드라이버로 세션을 열어 장면 빌더와 조준 도우미를 잇는 호스트                                                     |
| `src/platform/browser/babylon/<모드>/`                                      | Babylon 전용 표현(`custom`). 다른 엔진은 장면 빌더의 대체 표현을 그린다                                          |
| `src/platform/browser/audio/<모드>/`                                        | 그 모드의 음악과 효과음 연결                                                                                     |
| `src/platform/{photon,server}/<모드>/`                                      | 온라인 방과 서버 경기                                                                                            |
| `src/features/<모드>/`                                                      | 화면, 입력, HUD, 세션 구동                                                                                       |
| `public/assets/<모드>/`                                                     | 그 모드만 쓰는 에셋                                                                                              |
| `docs/architecture/modes/<모드>.md`                                         | 규칙과 완료 확인                                                                                                 |
| [`src/app/modes.ts`](../../src/app/modes.ts)                                | 모드의 진입점. 라우트는 여기에 등록된 것만 연다                                                                  |
| [경계 검사](../../tests/unit/architecture/mode-boundary.test.mjs)의 `modes` | 모드 이름. 등록해야 검사가 그 폴더를 모드로 본다                                                                 |

만들다가 다른 모드도 쓸 로직이 나오면 처음부터 공용 폴더에 둔다. 다른 모드 폴더에 있는 코드가 필요하면 가져오지 않고 공용 폴더로 옮긴 뒤 두 모드가 함께 쓴다.

## 모드 우선 구조를 고르지 않은 이유

`src/modes/<모드>/{game,content,presentation,screens,browser}`처럼 모드를 첫 단계에 두면 한 모드가 한 폴더에 모인다. 고르지 않은 이유는 세 가지다.

- 이 저장소에서 가장 중요한 경계는 계층이다. `src/game/`과 `src/presentation/`은 브라우저 없이 검사하고, Unity의 PuerTS와 네이티브 검증이 그 폴더를 그대로 묶어 간다. lint, 타입 검사, import 별칭(`#game`, `#content`, `#presentation`), 어댑터 상한 검사가 모두 계층 경로를 기준으로 한다.
- 모드가 늘수록 코드의 무게는 공용 쪽으로 옮겨 가야 한다. 모드 폴더는 규칙과 화면만 남아 얇아지므로 계층마다 흩어져도 찾기 어렵지 않다.
- 모드 폴더가 계층마다 같은 이름이라 검색 한 번으로 모드 전체가 나오고, 경로만으로 검사할 수 있다.

## 현재 구조와 다른 점

### 남은 교차 import

[경계 검사](../../tests/unit/architecture/mode-boundary.test.mjs)는 `src/` 전체에서 공용 코드가 모드 폴더를, 모드가 다른 모드를 가져오는 수를 센다.

| 가져오는 쪽       | 수  | 내용                                                                       | 없애는 방법                                                      |
| ----------------- | --- | -------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `app`             | 3   | [`modes.ts`](../../src/app/modes.ts)가 세 모드를 한 번씩 이름으로 등록한다 | 등록하는 자리라 남는다. 모드를 추가하면 이 파일에 한 줄을 더한다 |
| `content/locales` | 2   | 마차전 문구가 단축키와 라운드 시간을 레이드 설정에서 읽어 채운다           | 문구 파일을 모드별로 나누거나 값을 인자로 받는다                 |

[라우트](../../src/app/routes.ts)는 모드를 가져오지 않는다. 로비의 방·리플레이·경기 기록·상점·이어하기는 [`LobbyMatchMode`](../../src/features/lobby/lobby-mode.ts) 계약으로 받고, 마차전이 [`raid-lobby-mode.ts`](../../src/features/raid/raid-lobby-mode.ts)에서 구현한다. 생존전과 3인칭 전투는 필드를 여는 함수를 `modes.ts`에 등록한다. 렌더러 선택은 [`rendering/raid/raid-engine.ts`](../../src/platform/browser/rendering/raid/raid-engine.ts)가 렌더러별 마차전 드라이버를 갖고, 엔진 계약(`BattleEngine`)에는 모드 칸이 없다. 상점의 FX 검토는 측정할 경기를 [`FxArena`](../../src/features/shop/fx-review/fx-arena.ts)로 받는다.

모드 간 직접 import는 0개다. 생존전과 마차전은 경기 규칙 버전을 각각 관리한다. 공용 전투 규칙이 바뀌면 영향을 받는 각 모드의 기록 호환성을 확인한다.

### 자리가 맞지 않는 것

- **문구.** 영웅·스킬·상태 이름과 공용 HUD 단어는 `combat`, 필드 화면의 문구는 `field` 네임스페이스에 있고 `raid`와 `survivors`에는 그 모드의 문구만 남는다. `ui` 네임스페이스에는 앱 문구와 마차전 문구가 아직 섞여 있다.
- **공개 에셋.** `public/assets/raid/` 아래에 모든 모드가 쓰는 영웅 모델(`characters/`), 스킬 FX(`skill-fx/`), 전투 효과음(`audio/effects/`), 피격 표시(`combat-feedback/`)가 있다. 목표는 영웅과 전투 에셋을 `public/assets/heroes/`와 `public/assets/combat/`에, 전장·픽창·음악처럼 마차전만 쓰는 것을 `public/assets/raid/`에 두는 것이다. 공개 주소가 바뀌므로 [이전 주소 처리](../../tools/build/legacy-assets.js)와 함께 옮긴다. 그때까지 공용 코드는 경로를 [콘텐츠의 함수](../../src/content/combat/asset-paths.ts)로 읽는다. Babylon 효과 몇 곳(입자 마스크, 상태 아이콘)은 아직 경로 문자열을 그대로 쓴다. 어댑터도 콘텐츠를 가져올 수 있으므로 손댈 때 콘텐츠 함수로 바꾼다.
- **장비 아이콘.** 아이템 정의는 공용 `src/content/items/`에 있지만 아이콘은 `public/assets/raid/draft/gear-icons/`에 있다. 위의 공개 에셋과 함께 옮긴다.
- **영웅 화면 부품.** 얼굴 크롭, 주자 원화, 스킬 아이콘 연결이 `src/features/raid/characters/`에 있다. 영웅은 모든 모드가 쓰므로 `src/features/combat/`이나 `src/content/characters/`로 옮긴다.
- **방과 기록.** 방·준비·채팅·경기 기록·리플레이 화면이 `src/features/raid/`에, 세션과 기록 형식이 `src/game/raid/`에 있다. 마차전은 이 경로를 사용한다. 아레나 팀전 방은 `src/platform/photon/arena/`에서 고정 틱의 참가자 입력을 동기화한다.
- **몬스터가 영웅 정의를 빌린다.** 전투원 명단은 영웅만 받는다. 생존전 연습은 슬라임을 렌드의 영웅 정의에 슬라임 수치를 덮어 넣고, 공격(근접 물기, 원거리 탄)은 `CombatMatch`의 `npcBasicAttack` 옵션으로 따로 넘긴다. 몬스터가 자기 정의(수치, 공격, 움직임)로 명단에 들어가게 해야 여러 종류를 섞어 낼 수 있다.
- **구조물은 목표물 하나만 받는다.** `CombatMatch`는 구조물을 `objective` 하나로 받고 이름도 역할을 가리킨다. 마차를 호위 대상이나 엄폐물로 쓰거나 포탑·성문을 여럿 두려면, 구조물을 여러 개 받고 목표물인지는 모드가 정하게 바꿔야 한다. 차체의 부채꼴 판정은 공격자가 +Z를 본다고 가정한다.
- **마차의 외형.** Babylon의 마차 모델·재질·깃발이 `src/platform/browser/babylon/raid/arena/`에, 다른 엔진이 그리는 대체 표현이 [`raid-arena-draws.ts`](../../src/presentation/raid/raid-arena-draws.ts)에 있고, 둘 다 지휘관과 번개 같은 마차전 상태를 함께 그린다. 차체를 그리는 부분을 공용으로 떼어 낸다. 마차 텍스처도 `public/assets/raid/arena/`에 있다.
- **테스트 이름.** `tests/unit/`과 `tests/integration/`의 174개 가운데 62개가 `raid-`로 시작하고(그중 39개는 `raid/` 폴더 밖), 그중에는 마차전 경기를 빌려 영웅 스킬과 공용 전투를 검사하는 것이 섞여 있다. 검사 대상을 이름 앞에 둔다. 영웅은 `hero-<영웅>-`, 공용 전투는 `combat-`, 마차·보스·세션·리플레이만 `raid-`다. 새 테스트부터 적용하고 기존 파일은 내용을 고칠 때 바꾼다.
- **쓰지 않는 공개 에셋.** `public/assets/chapters/`는 [이전 주소 처리](../../tools/build/legacy-assets.js)만 가리키고, `public/assets/raid/arena/textures/old_wooden_floor_01_diff_1k.jpg`와 `public/assets/monsters/`의 `armabee.glb`·`mushnub.glb`는 코드가 읽지 않는다. 이전 주소를 유지할지, 적 모델을 쓸 계획인지에 따라 지운다.

### 옮기는 순서

1. **개체 정의(슬라임과 마차의 게임 코어는 완료).** 슬라임의 정의·모델 설정·모션·에셋과 마차의 차체 판정을 공용으로 옮겼다. 몬스터를 명단에 직접 넣는 일, 구조물을 여럿 받는 일, 마차의 외형은 남아 있다.
1. **플랫폼의 모드 폴더(완료).** 파일 이름으로만 구분하던 모드 전용 파일 열네 개를 `rendering/`, `audio/`, `storage/`, `babylon/`, `unity/`, `photon/`, `server/` 아래의 모드 폴더로 옮기고, 경계 검사를 `src/` 전체로 넓혔다.
1. **게임 코어.** [분리 순서](SHARED.md#분리-순서)의 3단계(별칭과 영웅 분기)는 끝났고 `features/shop`의 다섯 개가 없어졌다. 4단계의 지면 계약 통합과 이동 입력 형식이 남았다.
1. **연습 필드(완료).** 생존전 폴더에 있던 필드 세션, 장면 빌더, 렌더 호스트, 화면을 공용 폴더로 옮기고 런만 생존전에 남겼다. `rendering`·`babylon`·`unity`의 세 개가 없어졌다.
1. **조작 설정과 채팅 형식(완료).** 조작 범위는 [`control-ranges.ts`](../../src/content/combat/control-ranges.ts), 채팅 형식은 [`session/chat.ts`](../../src/game/session/chat.ts)로 옮겼다. 네 개가 없어졌다. 텍스처 경로는 [공용 콘텐츠](../../src/content/terrain/texture-url.ts)에 있다.
1. **영웅 화면 부품과 공개 에셋.** 이전 주소 처리와 함께 옮긴다.
1. **모드 등록(첫 단계 완료).** 라우트는 `modes.ts`에 등록된 것만 열고, 렌더러 선택과 Babylon 드라이버 구성은 마차전 호스트 폴더로 갔다. 라우트에는 아직 마차전 방의 화면 이름(`ready`, `replay`)과 필드 세 화면의 분기가 남아 있다. 모드가 자기 주소와 화면을 목록으로 등록해 라우트가 화면 이름을 모르게 하는 일은 세 번째 모드와 함께 한다.
