# 품질 예산과 lint

## `npm run audit`

[`tools/audit/audit.mjs`](../../tools/audit/audit.mjs)가 저장소를 재고 [`budgets.json`](../../tools/audit/budgets.json)과 비교한다. `npm audit`(의존성 보안 점검)과 다른 명령이다.

| 항목       | 재는 것                                                                                                                | 도구                                                                                                                                              |
| ---------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 죽은 코드  | 쓰이지 않는 파일, 값 export, 타입 export, 같은 것을 두 이름으로 내보내는 export                                        | [knip](https://knip.dev)과 루트 [`knip.json`](../../knip.json)                                                                                    |
| 다운로드   | 첫 화면(`index.html`)과 라우트, 필드 화면, Babylon·Lite·Unity 렌더러를 처음 열 때 더 받는 JS, 전체 JS. gzip 9단계, KiB | 임시 폴더에 `--manifest` 빌드 후 [`bundle.mjs`](../../tools/audit/bundle.mjs)                                                                     |
| 시뮬레이션 | 틱당 할당과 틱 시간 p99. 4인 레이드 기록, 10인 봇 레이드, 5대5 아레나 기록, 해머 생존전(시드 1, 카이트 봇)             | [`workloads.mjs`](../../tools/audit/workloads.mjs)                                                                                                |
| 프레임     | 60fps로 만든 프레임 하나의 할당, 전송 JSON 크기(평균·최대), 만드는 시간 p99. 생존전·레이드·아레나                      | [`workloads.mjs`](../../tools/audit/workloads.mjs)                                                                                                |
| 전송       | 레이드 규모 합성 프레임의 JSON 크기                                                                                    | [`transport-workload.mjs`](../../tools/engine/transport-workload.mjs), 시간은 [`measure-transport.mjs`](../../tools/engine/measure-transport.mjs) |

- 할당은 V8 샘플링 힙 프로파일러(4KB 간격, 수거된 객체 포함)로 센다. `measure-match.mjs`와 같은 방법이다.
- 시나리오는 영웅·시드·기록이 고정이라 크기와 개수는 실행마다 같고 할당은 5% 안에서 흔들린다. 시간만 기계를 따른다.
- `-- --dist <폴더>`는 `--manifest`로 만든 빌드를 다시 빌드하지 않고 잰다. `-- --json <파일>`은 측정값 전체를 남긴다.

## 예산

| 종류 | `budgets.json` | 넘으면             | 들어가는 값        |
| ---- | -------------- | ------------------ | ------------------ |
| 한도 | `limits`       | 실패(종료 코드 1)  | 바이트, 개수, 할당 |
| 경고 | `warnings`     | 표에 `warn`만 표시 | 틱·프레임 시간     |

- Pages 워크플로가 빌드 뒤에 `npm run audit`을 돌린다. CI 기계는 느리고 시간이 흔들리므로 시간은 경고로만 둔다.
- 처음 값은 점검 보고서의 제안값이다. 제안값보다 훨씬 작아진 다운로드(라우트, 필드 화면, Babylon·Lite·Unity, 전체 JS)와 제안이 없던 항목은 잰 값에 10~20% 여유를 둔 값이다. 죽은 코드는 잰 수가 상한이다.
- 예산은 줄이기만 한다. 기능 때문에 늘려야 하면 같은 변경에서 값을 올리고 커밋 본문에 이유와 잰 값을 적는다.
- 측정 항목을 더하면 `audit.mjs`의 이름과 `budgets.json`의 키를 같이 쓴다. 예산에 있는데 재지 못한 항목은 실패다.

## lint 단계

oxlint 설정은 [`.oxlintrc.json`](../../.oxlintrc.json)이다. `npm run lint`가 경고도 실패로 본다.

**1단계(켜져 있음).** 위반 없이 켜 둔 규칙이다.

| 규칙                                                   | 범위                                                      |
| ------------------------------------------------------ | --------------------------------------------------------- |
| `no-console`(`warn`·`error`만 허용), `no-empty`        | 전체                                                      |
| `typescript/no-empty-object-type`(빈 interface는 허용) | 전체                                                      |
| `unicorn/prefer-set-has`                               | `src/`, `packages/*/src/`                                 |
| `no-param-reassign`                                    | `src/game/`, `packages/engine-core/`                      |
| `Math.random`·`Date`·`performance` 금지(결정성)        | 게임 코어, 표현 계층, `engine-core`에 더해 `src/content/` |

**2단계(아직 끔).** 타입 정보가 필요한 규칙은 `oxlint-tsgolint`를 들여야 돌아간다. 도구를 들일 때 위반을 고치고 켠다.

| 규칙                                                                                 | 이유와 지금 위반                                  |
| ------------------------------------------------------------------------------------ | ------------------------------------------------- |
| `typescript/no-floating-promises`, `no-misused-promises`                             | 버린 Promise. 보이는 곳은 1단계에서 `void`로 고침 |
| `typescript/switch-exhaustiveness-check`                                             | 빠진 `case` 11곳                                  |
| `typescript/no-base-to-string`, `typescript/require-array-sort-compare`(`src/game/`) | 객체 문자열화 1곳, 비교 함수 없는 정렬 0곳        |
| `typescript/prefer-readonly`, `typescript/require-await`                             | 11곳, 약 30곳                                     |
| `typescript/consistent-type-definitions`                                             | 서식 규칙, 28곳                                   |
| `src/game/`의 `for...in` 금지                                                        | oxlint에 `no-restricted-syntax`가 없음            |
