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
