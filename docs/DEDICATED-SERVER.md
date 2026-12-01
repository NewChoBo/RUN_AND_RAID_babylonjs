# 전용 경기 서버

현재 Photon 경기는 방장 브라우저에서 경기 시계를 진행하고 `RaidAuthority`로 입력과 틱을 확정한다. 다른 참가자는 확정 틱을 적용한다. 방장이 나가면 다음 방장이 권위를 이어받는다.

전용 서버에서는 경기 참가자와 별개인 프로세스가 같은 권위 코어를 실행한다. 참가자는 입력을 보내고 서버가 확정한 틱과 결과를 받는다. 매치 진행은 참가자 쪽 방장 승계에 의존하지 않는다.

## 서버 경기 진입점

`createRaidServerMatch`는 서버가 확정한 명단으로 참가 영웅을 로드하고 경기 객체를 만든다. 서버는 단조 시계로 카운트다운을 시작하고 `tickRate`에 맞춰 `advance()`를 호출한다. 서버가 발행한 `RaidFrames`는 기존 클라이언트의 `RaidRound.replay()`로 적용할 수 있다.

전송 계층은 세션과 좌석을 연결해 `submitInput(actor, payload)`에 인증된 좌석을 전달한다. 연결 상태가 바뀌면 전체 이탈 좌석을 `setDeparted()`에 전달한다. 경기 종료 시 서버가 `result`를 읽어 확정 결과를 발행한다.

## 서비스 구성

- Cloudflare Workers Static Assets에서 공개 클라이언트와 게임용 에셋을 배포한다. 브라우저는 Oracle의 HTTPS API와 WSS에 직접 연결한다. 로컬 `dist`는 2,523개 파일이며 최대 파일은 6.18 MiB다. 현재 무료 한도는 버전당 20,000개와 파일당 25 MiB다. 정적 에셋 요청은 무료다. [과금](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) · [한도](https://developers.cloudflare.com/workers/platform/limits/)
- Oracle은 로그인, 매칭, 전적, WSS 중계와 랭크 경기 서버를 맡는다. WebRTC를 도입할 때 시그널링과 TURN을 연결한다. OCI Always Free A1 기준은 2 OCPU와 메모리 12 GB이며, 월 외부 송신 10 TB가 제공된다. 무료 VM은 홈 리전 수용량과 유휴 인스턴스 회수 조건을 확인한다. [OCI Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)

| 모드        | 경기 권위     | 통신                                                                               |
| ----------- | ------------- | ---------------------------------------------------------------------------------- |
| 훈련·봇전   | 로컬          | 로컬                                                                               |
| 친구 초대   | 참가자 호스트 | WSS 중계에서 시작하고 WebRTC 직접 연결과 TURN을 추가                               |
| 공개 일반전 | 참가자 호스트 | WSS 중계 기본, WebRTC 도입 시 상대에게 직접 IP를 공개하지 않는 TURN 전용 연결 검토 |
| 무료 랭크   | 전용 서버     | 서버가 입력과 확정 틱을 처리하고 결과를 기록                                       |

TURN은 WebRTC의 중계 경로다. WSS 대체 경로는 클라이언트가 별도로 선택하도록 구현한다. 공개 일반전에 WebRTC 직접 연결을 허용하면 연결 후보로 상대방에게 IP가 노출될 수 있다. `iceTransportPolicy: 'relay'`는 중계 후보만 사용한다. [WebRTC 연결 정책](https://www.w3.org/TR/webrtc/#rtcicetransportpolicy-enum)

## 수용량과 통합 순서

- 200명 중 30%가 실제 4인 랭크 경기 중이면 15경기다. 경기당 틱 연산 0.50ms를 가정하면 30Hz에서 초당 CPU 시간 225ms다. 1코어에서 약 22.5%에 해당하고, 2 OCPU에 고르게 분산된다면 총 용량의 약 11.3%다. GC, 직렬화, 중계, DB는 이 계산에서 제외했다.
- 무료 일반전과 랭크를 운영 기준으로 삼는다. 랭크 수용량은 OCI에서 틱 처리 시간 p95·p99, 틱 지연, 중계 송신량을 측정해 정한다. 포화 시 신규 랭크 경기만 대기열에 두고 진행 중인 경기를 유지한다.
- 기존 Photon 경로로 운영하면서 OCI 세션 인증과 WSS 중계를 먼저 연결한다. 다음으로 WebRTC 직접 연결과 TURN의 연결 성공률, RTT, 송신량을 비교한다.
- 전용 서버와 브라우저 참가 경로를 연결하고 두 브라우저에서 입력, 확정 틱, 결과, 재접속을 검증한 뒤 무료 랭크를 연다.
