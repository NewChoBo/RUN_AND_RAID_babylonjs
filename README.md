# RUN AND RAID · Babylon.js

브라우저에서 실행하는 런앤레이드 전용 프로젝트입니다. 기존 2대2 화물 추격 경기, 영웅 선택, 봇 연습, 터치 조준과 온라인 방 코드를 포함합니다.

비공식 팬 프로젝트입니다. 복각판 코드·문서의 권리 표기와 원작·외부 자료의 출처를 확인할 수 있습니다. [저작권 및 라이선스](LICENSE.md)

[![런앤레이드 복각본 플레이 영상](docs/images/gameplay-preview.jpg)](https://www.youtube.com/watch?v=49o_huQxVYE)

[유튜브에서 플레이 영상 보기 (33초)](https://www.youtube.com/watch?v=49o_huQxVYE)

[공개 게임](https://newchobo.github.io/RUN_AND_RAID_babylonjs/)에서 **게임시작 → 일반 게임**을 누르면 빠른 매칭에 참가합니다. 로비 상단에 경과 시간이 표시되고, 같은 버튼을 눌러 취소할 수 있습니다. 네 명이 모이면 캐릭터 선택창이 열리고 장비를 설정할 수 있습니다. 경기 시작 전에 누군가 나가면 남은 참가자는 다시 매칭을 기다립니다.

친구와 플레이하려면 **게임시작 → 커스텀 게임 → 방 만들기**에서 방 코드를 공유합니다. 코드를 받은 사람은 **참가하기**에서 입력합니다. 네트워크 연결 없이 연습하려면 게임 선택에서 **봇전**이나 **훈련장**을 선택합니다. 경기에는 원작 주자 17명이 출전하며, 고른 스킨은 팀 좌석 일러스트와 경기 모델에 함께 적용됩니다. 스킨과 연결되지 않은 모델은 상점 감상실에서 볼 수 있습니다. [캐릭터별 복원·창작 기록](docs/original/ORIGINAL-ROSTER.md)

**게임시작 → 훈련장**에서 혼자 허수아비를 공격해 볼 수 있습니다. 화면 상단에서 주자를 바꾸고, 같은 자리에서 평타와 스킬의 최근 피해·누적 피해를 확인할 수 있습니다. 훈련에서는 궁극기를 반복해 시험할 수 있습니다.

**경기 기록 → 다시 보기 → 주자 시점**에서 네 주자 중 한 명을 고를 수 있습니다. 일시정지 중에도 카메라를 바꿀 수 있고, 점수판과 팀 핑은 선택한 주자의 팀을 기준으로 표시됩니다.

경기 기록에서 **다운로드**를 눌러 `.raid-replay.json` 파일을 저장할 수 있습니다. 파일을 받은 사람은 **경기 기록 → 리플레이 열기**에서 선택하면 같은 플레이어로 재생할 수 있습니다. 공유 파일은 열린 브라우저 탭에서 재생하며 해당 기기의 경기 기록은 유지됩니다.
리플레이는 현재 경기 규칙 버전의 기록만 재생합니다. 이전 버전 경기의 점수와 결과는 경기 기록에서 계속 확인할 수 있습니다.

[원작 운영진 자료집](docs/original/OFFICIAL-GUIDE.md)에서 당시 픽창·상점·전장 화면과 경기 규칙, 장비·캐릭터 능력치를 볼 수 있습니다. [케이론 왕국 설정집](docs/original/WORLD.md)에는 공식 지도와 캐릭터 단편 네 편의 인물 관계가 정리되어 있습니다. 픽창에서는 주자를 고르고 **원작 스킬표**를 펼치면 당시 기술 순서를 확인할 수 있습니다.

당시 플레이 경험으로 점프 중 평타, 분노, 빠른 시전, 보스 패턴을 확인할 때는 [원작 플레이 확인 질문](docs/original/ORIGINAL-QUESTIONS.md)을 참고하세요.

## 실행

Node.js 22.12 이상에서 프로젝트 루트에서 실행합니다.

```sh
npm ci
npm run dev
```

브라우저에서 http://127.0.0.1:5198/ 을 엽니다. 봇 연습은 오프라인으로 실행할 수 있습니다. 온라인 경기는 프로젝트 루트의 `.env.local`에 이 프로젝트의 `VITE_PHOTON_APP_ID`를 설정한 뒤 서버를 다시 시작합니다.

```sh
npm run check
npm test
npm run build
```

`npm run check`는 Oxlint, Prettier, TypeScript 검사를 실행하며 GitHub Actions에서도 같은 명령을 사용합니다. `main`에 push하면 [Pages 워크플로](.github/workflows/pages.yml)가 검사 후 배포하고, 다른 브랜치와 PR은 [검사 워크플로](.github/workflows/ci.yml)가 `check`와 `test`를 돌립니다. `npm run hooks`를 한 번 실행하면 커밋 전에 스테이징한 파일의 서식을 검사합니다. `npm run test:coverage`는 `src`와 `packages`의 커버리지를 출력합니다. [Oxlint 설정](.oxlintrc.json)은 순환 의존과 중복 import, 타입 전용 import, 불필요한 조건 분기와 배열 검색을 검사합니다. 게임 코어의 엔진 의존성, 시간·난수 사용, 틱과 리플레이 기준은 [게임 코어 작업 규칙](src/game/AGENTS.md)을 따릅니다.

작은 배열의 포함 여부는 `includes()`로 간결하게 표현할 수 있습니다. `Set`은 반복 조회 비용과 자료의 수명을 보고 선택합니다. 길이만 있고 원소가 비어 있는 배열은 손상된 데이터를 만드는 테스트에 사용할 수 있습니다.

## UI 수정

로비 톱니바퀴와 경기 일시정지 메뉴의 **설정**에서 전체 화면을 켜거나 끌 수 있습니다. 작은 화면에서 경기 진입이 어려우면 화면 크기 안내창에서도 전체 화면을 요청할 수 있습니다.

로비에서는 Matthew Pablo의 _Woodland Fantasy_, 생존전에서는 *Wasteland Overdrive*의 무합창 루프가 재생됩니다. 마차전 주자 선택곡은 _Wasteland Showdown_, 전투곡은 *Heroic Demise (Updated Version)*입니다. 설정에서 배경음과 효과음의 음량을 따로 조절할 수 있습니다. [음악 크레딧과 배포 조건](public/assets/licenses/MUSIC-CREDITS.md)

경기 중 오른쪽 위 톱니바퀴에서 **HUD 가장자리 여백**, **스킬 버튼 크기**, **조준 커서 감도**를 조절할 수 있습니다. 여백을 늘리면 이동 패드와 점프·스킬 버튼, 점수판이 화면 안쪽으로 이동합니다. 감도는 지점이나 대상을 겨눌 때 같은 손가락 이동으로 커서가 얼마나 멀리 움직이는지를 정합니다. 기본은 100%이며, 25~300% 범위에서 선택할 수 있습니다. 세 값은 이 브라우저에 저장됩니다.

표시 언어는 **설정 → 언어**에서 한국어와 English 중 선택합니다. 첫 방문은 한국어이며, 선택은 이 브라우저에 저장됩니다. 대기실과 경기에서 선택한 언어는 로비로 돌아갈 때 적용됩니다. 메뉴와 경기 안내에 사용하는 번역은 `src/content/locales/`에서 관리합니다. 개발일지 글과 원작 작품 제목은 원문으로 표시합니다.

로비 홈·상점·에셋 열람은 `src/features/lobby/`, 경기 대기실·픽·전투·리플레이는 `src/features/raid/`에서 수정합니다. 각 기능 폴더에 화면 동작, 해당 HTML 조각과 스타일을 모았습니다. 공용 상단 메뉴와 SVG 심볼은 `src/ui/templates/`, 공통 버튼과 스타일은 `src/ui/`, 화면 전환은 `src/app/routes.ts`에서 관리합니다. [화면별 UI 점검과 공통 컴포넌트](docs/architecture/UI-AUDIT.md)

`index.html`에는 시작 화면, 게임 캔버스, 공통 대화상자와 각 템플릿의 위치가 있습니다. 예를 들어 `<!-- ui: shop -->` 위치에 Vite가 `shop.html`을 넣습니다. 개발 서버와 배포 빌드 모두 완성된 HTML을 브라우저에 전달하며, 템플릿 안의 이미지 경로는 `index.html` 기준으로 작성합니다.

## 게임 구현과 에셋

[프로젝트 문서 목차](docs/README.md)에서 공용 아키텍처, 모드별 설계, 원작 조사와 에셋 작업 문서를 찾을 수 있습니다.

조작 기본값·허용 범위와 스킬·핑 드래그 판정은 [조작 설정](src/content/raid/battle/controls.ts)에서 조정합니다. 2대2 좌석 배치·픽 순서·제한 시간은 [매칭 설정](src/content/raid/session/match-format.ts)에 있습니다. 마차 번개의 격자·공격 주기·피해·기절은 [번개 판정 설정](src/content/raid/arena/boss-lightning.ts)에서, 번개 색·기둥 크기·잔광은 [번개 연출 설정](src/content/raid/arena/boss-lightning-art.ts)에서 조정합니다.

경기 구현은 [기존 웹판의 3fcadc2](https://github.com/NewChoBo/oblivion-archive/tree/3fcadc2)에서 이식했습니다. 공용 전투는 `src/game/combat/`에 둡니다. 레이드의 마차·보스·승패 규칙은 `src/game/raid/`에서 적용합니다.

| 기능        | 경로                                                                                        | 수정하는 내용                              |
| ----------- | ------------------------------------------------------------------------------------------- | ------------------------------------------ |
| 조준        | `src/features/combat/aim/`, `src/presentation/combat/`, `src/presentation/raid/raid-aim.ts` | 공용 터치 패드, 조준선, 지면과 대상 선택   |
| 훈련장      | `src/features/raid/training/`, `src/content/raid/training/`                                 | 연습 HUD, 허수아비, 상태이상 갤러리        |
| 팀 핑       | `src/features/raid/ping/`                                                                   | 드래그 입력, 화면 안내, 경기장 화살표      |
| 전투 피드백 | `src/ui/combat-*.ts`, `src/presentation/combat/`                                            | 체력바, 피해 숫자, 피격·회복·상태이상 표시 |
| 해머 전투   | `src/game/heroes/hammer/`                                                                   | 스킬 슬롯, 패시브, 전투 수치               |
| 프로즈 전투 | `src/game/heroes/froze/`                                                                    | Q/W/E/R, 동상 패시브, 전투 수치            |

영웅별 스킬과 패시브는 `src/game/heroes/<id>/`에 두며, 레이드는 참가 영웅의 구현을 지연 로드합니다. 외형과 스킨 대응 데이터는 `src/content/characters/`에 있습니다. 모션 선택은 `src/presentation/actors/`에서 관리합니다. 화면은 `src/presentation/`의 장면 빌더가 만든 프레임을 엔진 드라이버가 그립니다. 엔진 계약과 Babylon·Babylon Lite 드라이버는 `packages/`에, 렌더러 선택과 모드별 호스트는 `src/platform/browser/rendering/`에, Babylon 전용 효과는 `src/platform/browser/babylon/`에 있습니다. [엔진 구조](docs/architecture/ENGINE.md) 공개 캐릭터 에셋은 `public/assets/raid/characters/<id>/`, 레이드 전장 리소스는 `public/assets/raid/arena/`에 있습니다. 에셋 제작은 `tools/assets/`, 공개 빌드와 이전 주소 호환 처리는 `tools/build/`가 담당합니다. [에셋 출처](docs/assets/ASSETS.md)

`src/game/pawn/`은 위치·체력·상태 이상을 포함한 개체 상태와 점프·제트 물리를 제공합니다. 레이드에서는 주자별 점프 구현을 등록하고, 마차를 기준으로 한 이동 경계와 팀·슬롯을 적용합니다.

상점 감상 화면은 `src/features/shop/`에 있습니다. 레이드 캐릭터·외형 데이터는 `src/features/raid/shop/raid-shop.ts`에서 주입하고, 픽 대기실 스타일은 `src/features/raid/lobby/draft-room.css`에서 관리합니다.

새로 정리하는 주자는 프로즈처럼 `skills.ts`에서 Q/W/E/R에 스킬을 연결하고, 패시브 상태는 주자별 실행 객체에서 관리합니다. 피해·상태이상·시전에는 공용 전투 계약을 사용합니다. 연출이 피해 영역을 표시할 때는 전투 이벤트의 범위와 발동 시점을 읽습니다. [공용 아키텍처](docs/architecture/SHARED.md)

현재 전투 설정은 빌드에 포함됩니다. 기존 리플레이를 재생할 때는 기록된 경기 규칙 버전을 따릅니다. 나중에 전투 설정을 별도로 배포한다면 경기 시작 전에 버전을 고정하고, 그 버전이나 설정 스냅샷을 리플레이에 남겨야 합니다.

개발진 제공 Player.zip의 전체 변환과 원작 모션 준비 절차는 [Player 에셋 준비](docs/assets/PLAYER-ASSETS.md)에 있습니다.

원본을 준비하면 [에셋 열람 화면](http://127.0.0.1:5198/#/assets)에서 캐릭터나 파일명으로 찾아 모델을 회전하고 변환 파일을 내려받을 수 있습니다.

## 공개판 배포

GitHub Actions의 Pages 워크플로는 `main` 푸시와 수동 실행을 지원합니다. 공개판의 Photon Realtime App ID는 저장소 Actions 변수 `VITE_PHOTON_APP_ID`에서 읽습니다. 값을 바꾸면 워크플로를 다시 실행하고, 독립 브라우저 두 개로 코드 방 참가·경기 시작·이동과 스킬 동기화를 확인합니다. [Pages 워크플로](.github/workflows/pages.yml)

### Cloudflare Workers Static Assets

공개판은 [run-and-raid.newchobo.workers.dev](https://run-and-raid.newchobo.workers.dev/)에서 접속할 수 있습니다.

Cloudflare 대시보드의 **Workers & Pages → Create application → GitHub**에서 이 저장소를 연결합니다. Worker 이름은 `run-and-raid`, 운영 브랜치는 `main`, 루트 디렉터리는 저장소 루트로 설정합니다. 빌드 명령은 `npm run build`, 배포 명령은 `npx wrangler@4.170.0 deploy`입니다. [Wrangler 설정](wrangler.jsonc) · [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/)

온라인 경기와 로비 채팅을 열려면 Cloudflare의 **Builds → Variables and secrets**에 해당 배포용 `VITE_PHOTON_APP_ID`를 설정합니다. Vite가 이 값을 브라우저 빌드에 포함합니다. Unity Web을 포함하려면 Vite 빌드 전에 `engines/unity/Builds/Web/Build`에 WebGL 산출물을 준비합니다. [Unity 빌드](engines/unity/README.md)
