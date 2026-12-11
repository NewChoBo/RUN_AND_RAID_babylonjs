# 공용 UI

화면을 만들거나 고치기 전에 아래 부품을 먼저 찾는다. 규칙은 [작업 규칙](../../AGENTS.md#공용-ui-사용)에 있다.

## 공통 컴포넌트

| 부품           | 내용                                                                                                                                                                                                                                                                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 버튼           | [`uiButton`](../../src/ui/elements.ts)의 `variant`가 색을 정한다. `raised`(기본 크림색), `primary`(확정), `go`(진행), `menu`, `card`. 색은 [tokens.css](../../src/ui/styles/tokens.css)의 `--ui-control-*`                                                                                                               |
| 아이콘         | SVG 심볼은 [ui-icons.html](../../src/ui/templates/ui-icons.html)에 한 번 들어간다. 동적 화면은 [`uiIcon`, `setButtonIcon`, `setButtonIconLabel`](../../src/ui/icons.ts)을 쓴다                                                                                                                                           |
| 대화상자       | [`dialogHeader`](../../src/ui/dialog.ts)와 [dialog.css](../../src/ui/styles/dialog.css)의 `ui-dialog`가 가운데 제목, 오른쪽 닫기, 배경을 공유한다                                                                                                                                                                        |
| 탭, 표, 페이지 | [tabs.ts](../../src/ui/tabs.ts), [table.ts](../../src/ui/table.ts), [UiPager](../../src/ui/UiPager.svelte)                                                                                                                                                                                                               |
| 캐러셀         | [`installCarousel`](../../src/ui/carousel.ts)과 [carousel.css](../../src/ui/styles/carousel.css). `.ui-carousel-track`의 자식이 한 장이고 터치 밀기, 마우스 끌기, 점, 자동 넘김을 붙인다. 로비 배너가 쓴다                                                                                                               |
| 배너           | [`uiBanner`](../../src/ui/banner.ts)가 표준 규격 `BannerSpec`(배치 `center`·`feature`·`art`, 그림, 제목, 한 줄 글, 링크 하나)을 [banner.css](../../src/ui/styles/banner.css)의 `ui-banner` 클래스로 그린다. 글자 크기는 배너 상자에서 정한다. 로비 배너는 [banners.json](../../public/banners.json)을 이 규격으로 읽는다 |
| 설정           | 로비와 경기가 같은 [설정 화면](../../src/features/settings/BattleSettings.svelte)을 쓴다                                                                                                                                                                                                                                 |
| 스킬 버튼      | [combat-skill-button](../../src/ui/combat-skill-button.ts)(아이콘, 쿨타임, 조준 유형, 분노 막대)과 [combat-skill-gestures](../../src/ui/combat-skill-gestures.ts)(탭, 끌기, 드래그 조준)                                                                                                                                 |
| 전투 HUD       | [시전 게이지](../../src/ui/combat-cast-gauge.ts), [상태 목록](../../src/features/combat/combat-status.ts), [처치 콜아웃](../../src/ui/kill-callout.ts). 값은 `src/presentation/combat/hud/`가 계산한다                                                                                                                   |
| 영웅 능력치    | [hero-stat-sheet](../../src/features/combat/hero-stat-sheet.ts), [hero-comparison-table](../../src/features/combat/hero-comparison-table.ts). 상점, 픽창, 점수판이 공유한다                                                                                                                                              |
| 뽑기 카드      | [draw-cards](../../src/ui/draw-cards.ts). 생존전의 증강·파워 선택                                                                                                                                                                                                                                                        |
| 안전영역       | [shell.css](../../src/ui/styles/shell.css)의 공통 여백. 사용자 HUD 여백은 그 안쪽에 더한다                                                                                                                                                                                                                               |

## 테마

[tokens.css](../../src/ui/styles/tokens.css)의 `:root`가 클래식 테마(원작 로비의 양피지 타일과 입체 버튼)이고, `:root[data-ui-theme='modern']`이 모던 테마(어두운 남색 바탕, 반투명 패널, 호박색 강조)로 같은 토큰을 덮어쓴다. 설정 대화상자에서 고르고 [ui-theme.ts](../../src/platform/browser/device/ui-theme.ts)가 `localStorage`에 남기며, `index.html`이 첫 그리기 전에 적용한다.

- 화면 CSS는 색을 직접 쓰지 않고 토큰을 읽는다. 새 색이 필요하면 두 테마에 같은 이름의 토큰을 함께 더한다.
- 상단 바(`--ui-bar`, `--ui-tile-*`), 게임시작 버튼(`--ui-cta-*`), 화면 제목 줄(`--ui-header-*`), 기록 표(`--ui-table-*`), 경기 메뉴(`--ui-menu-*`), 대기실·편성·로딩(`--ui-room-*`), 경기 결과 카드(`--ui-card-*`), 슬라이더(`--ui-slider-*`), 진행 막대(`--ui-progress-*`), 대화상자 틀(`--ui-dialog-*`, `--ui-backdrop*`)이 토큰을 쓴다. 팀 색(블루·레드)과 타이틀 화면은 두 테마가 같다. 인게임 HUD는 아직 테마를 따르지 않는다.

## 확인

- 지원하는 가장 좁은 화면은 740×360이다. 844×390에 노치를 넣고, 1280×720과 함께 한국어·영어로 확인한다.
- 터치 영역은 44×44px 이상이다. 닫기와 전투 설정 톱니도 같다.
- 기능 CSS는 버튼 색·테두리·비활성 상태를 정하지 않는다.
