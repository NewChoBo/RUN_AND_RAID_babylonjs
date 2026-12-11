# 온라인과 서버

## 지금

Photon 경기는 방장 브라우저가 경기 시계를 진행하고 `RaidAuthority`로 입력과 틱을 확정한다. 다른 참가자는 확정 틱을 적용한다. 방장이 나가면 다음 방장이 권위를 이어받는다. 30명 실접속은 현재 Photon 앱의 동시 접속 한도 오류(`32757`)로 막혀 있다.

## 전용 서버

경기 참가자와 별개인 프로세스가 같은 권위 코어를 실행한다([`src/platform/server/`](../src/platform/server/raid)). `createRaidServerMatch`가 서버가 확정한 명단으로 경기를 만들고, 서버가 단조 시계로 `advance()`를 부른다. 전송 계층은 인증된 좌석으로 `submitInput(actor, payload)`을, 연결이 끊기면 `setDeparted()`를 부른다.

| 모드        | 경기 권위     | 통신                                    |
| ----------- | ------------- | --------------------------------------- |
| 훈련·봇전   | 로컬          | 로컬                                    |
| 친구 초대   | 참가자 호스트 | WSS 중계, 이후 WebRTC와 TURN            |
| 공개 일반전 | 참가자 호스트 | WSS 중계. WebRTC는 TURN 전용(IP 비공개) |
| 무료 랭크   | 전용 서버     | 서버가 입력과 확정 틱을 처리하고 기록   |

## 배포 계획

- 클라이언트와 에셋은 Cloudflare Workers Static Assets(버전당 20,000개, 파일당 25 MiB)로 배포한다. 공개판 배포는 [README](../README.md#공개판-배포)에 있다.
- 로그인, 매칭, 전적, WSS 중계, 랭크 서버는 OCI Always Free A1(2 OCPU, 12 GB)에 둔다.
- 순서: 라즈베리파이에서 자체 인증과 WSS 중계 검증 → OCI 연결 → WebRTC·TURN 비교 → 전용 서버로 무료 랭크.
- 30Hz 4인 경기의 WSS 송신은 방당 약 0.11~0.36 Mbps다. 랭크 수용량은 OCI에서 틱 처리 시간 p95·p99와 송신량을 재서 정한다.

## 이용 통계

공개판 Worker([`play-stats-worker.ts`](../src/platform/server/stats/play-stats-worker.ts))는 `/api/*` 요청만 받는다. 다른 경로는 정적 빌드가 그대로 응답한다([Wrangler 설정](../wrangler.jsonc)). `/api/event`가 받은 이벤트는 Workers Analytics Engine의 `run_and_raid_events` 데이터셋에 쌓인다. 무료 플랜 한도는 하루 기록 10만 건, 조회 1만 건이다.

지금은 데이터셋 바인딩(`EVENTS`)을 빼 두었다. 바인딩을 넣은 뒤로 Workers Builds 배포가 매번 실패했기 때문이다. 바인딩이 없으면 Worker는 이벤트를 받고 기록하지 않는다. 계정에서 Analytics Engine을 켠 뒤 [Wrangler 설정](../wrangler.jsonc)의 `analytics_engine_datasets` 주석을 풀면 다시 기록한다.

브라우저([`play-stats.ts`](../src/platform/browser/stats/play-stats.ts))는 Cloudflare 공개 빌드에서만 센다. 개발 서버, Unity 셸, `VITE_PLAY_STATS=off`로 만든 빌드(GitHub Pages)는 보내지 않는다. 처음 들어온 플레이어에게 묻는 창은 지금 꺼 두었다(`askOnArrival`). 켜면 처음 들어온 플레이어에게 보낼 항목을 표로 보여 주고 수집 동의를 묻는다([`play-stats-consent.ts`](../src/features/launch/play-stats-consent.ts)). 기본값은 비동의다. 답하기 전에는 아무것도 세거나 보내지 않고, 동의한 순간의 방문과 열린 화면부터 센다. 답하지 않고 닫으면 다음 방문에 다시 묻는다. 설정의 "익명 이용 통계 보내기"로 답을 바꾸고 "수집 항목 보기"로 같은 표를 다시 볼 수 있다. 거부하면 보내지 않은 이벤트와 방문자 번호를 지운다. 브라우저가 Global Privacy Control을 보내면 묻지 않고 세지 않는다. 항목이 바뀌면 동의 창의 표도 함께 고친다.

이벤트는 모아 두었다가 탭이 숨겨질 때나 10개가 차면 `sendBeacon`으로 보낸다. 전송이 실패하거나 브라우저가 거절해도 오류를 내지 않고 버린다. 방문자는 이 브라우저의 `localStorage`에 둔 임의 번호로만 구분한다.

| 열        | 값                                                                              |
| --------- | ------------------------------------------------------------------------------- |
| `blob1`   | `visit`(페이지 로드), `enter`(화면이나 경기 시작), `time`(화면에 머문 시간)     |
| `blob2`   | 화면(`title`, `home`, `ready`, `survival`, `third-person` 등) 또는 `raid-match` |
| `blob3`   | `visit`은 렌더러, `raid-match`는 `solo`·`online`·`tutorial`                     |
| `blob4`   | `mobile` 또는 `desktop`                                                         |
| `blob5`   | Cloudflare가 판정한 국가 코드                                                   |
| `double1` | `time`의 초. 숨긴 탭의 시간은 빼고, 한 구간은 6시간에서 자른다                  |
| `index1`  | 방문자 번호                                                                     |

조회는 [SQL API](https://developers.cloudflare.com/analytics/analytics-engine/sql-api/)로 한다. 계정 ID와 `Account Analytics: Read` 권한 토큰이 필요하다. 표본 추출을 고려해 건수는 `count()` 대신 `sum(_sample_interval)`으로 센다.

```sh
curl "https://api.cloudflare.com/client/v4/accounts/$ACCOUNT_ID/analytics_engine/sql" \
  -H "Authorization: Bearer $API_TOKEN" \
  -d "SELECT blob2 AS screen, sum(_sample_interval) AS starts, count(DISTINCT index1) AS players
      FROM run_and_raid_events
      WHERE blob1 = 'enter' AND timestamp > NOW() - INTERVAL '7' DAY
      GROUP BY screen ORDER BY starts DESC"
```

머문 시간은 `WHERE blob1 = 'time'`에서 `sum(double1 * _sample_interval)`으로, 일별 방문자는 `WHERE blob1 = 'visit'`에서 `toStartOfDay(timestamp)`로 묶어 `count(DISTINCT index1)`로 구한다.
