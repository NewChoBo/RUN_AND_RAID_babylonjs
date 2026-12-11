# 원작 자료

런앤레이드(2014)는 2대2로 보스가 모는 마차를 쫓으며 피해를 겨루는 모바일 게임이었다. 복각판의 수치와 동작은 아래 자료를 근거로 한다. 측정 과정과 영상별 대조 기록은 git 히스토리에 있다.

## 출처 규칙

- 기준은 공식 카페(`https://cafe.naver.com/runandraid/<글 번호>`) 챔피언 게시판의 운영진 스킬 가이드 17편이다. 가이드는 5월 2일 공지까지 반영돼 있다.
- 그보다 나중 공지(5월 15일 [22016](https://cafe.naver.com/runandraid/22016), 6월 2일 [29581](https://cafe.naver.com/runandraid/29581), 6월 10일 [37323](https://cafe.naver.com/runandraid/37323)·[37411](https://cafe.naver.com/runandraid/37411), 6월 17일 [38524](https://cafe.naver.com/runandraid/38524))만 가이드를 덮어쓴다. 같은 값을 두고 다르면 가이드를 따른다.
- 가이드의 "범위 Nm"는 지름이다. 코드의 반경은 N/2다. "사정거리"는 시전 거리다.
- 피해·회복은 랭크별 기본값과 PD(장비로 늘어난 기본 공격력)·MD(마법력) 계수로 계산한다([`skill-amount.ts`](../src/game/combat/skill-amount.ts)). 쿨타임은 [`hero-cooldowns.ts`](../src/content/combat/hero-cooldowns.ts), 기본 능력치 보정은 [`hero-stats.ts`](../src/content/combat/hero-stats.ts)에 있다.
- 영상의 숫자는 방어가 적용된 표시값이다. 스킬 랭크와 장비를 모르는 경우가 많아 대조용으로만 쓴다.
- 원작 값을 알 수 없는 것은 복각판이 정하고 그렇다고 적는다.

## 주자

| 주자     | 패시브        | 1 → 2 → 3 → 4                                                     | 가이드                                           |
| -------- | ------------- | ----------------------------------------------------------------- | ------------------------------------------------ |
| 해머     | 굳건함        | 분쇄 → 도약공격 → 소용돌이 → 천벌의망치                           | [5734](https://cafe.naver.com/runandraid/5734)   |
| 롱샷     | 공중도약      | 다발사격 → 화살비 → 회전사격 → 관통사격                           | [5735](https://cafe.naver.com/runandraid/5735)   |
| 플레어   | 발화          | 화염구 → 화염 폭발 → 점화 → 불기둥                                | [5736](https://cafe.naver.com/runandraid/5736)   |
| 앨리스   | 신성한오라    | 신의분노 → 신성한서약 → 신성한심판 → 신성한구                     | [5737](https://cafe.naver.com/runandraid/5737)   |
| 호프     | 제트엔진      | 연발포탑 → 냉기포탑 → 전류포탑 → 원격폭발                         | [5738](https://cafe.naver.com/runandraid/5738)   |
| 칼리     | 그림자추적    | 그림자일격 → 중독 → 그림자밟기 → 어둠의칼날                       | [5739](https://cafe.naver.com/runandraid/5739)   |
| 카이켄   | 월광          | 반월 → 상월 → 만월 → 쾌속풍월참                                   | [5740](https://cafe.naver.com/runandraid/5740)   |
| 어비스   | 제물          | 어둠의 구체 → 왜곡 → 심연 속으로 → 공허의 구체                    | [5741](https://cafe.naver.com/runandraid/5741)   |
| 프로즈   | 동상          | 얼음 창 → 얼음 점멸 → 얼음 방패 → 얼어붙은 대지                   | [5742](https://cafe.naver.com/runandraid/5742)   |
| 매그너스 | 모드 변환     | 전투: 충격파 → 자기장 → 격노 / 방패: 돌격전차 → 도발 → 전투의외침 | [5743](https://cafe.naver.com/runandraid/5743)   |
| 스위프트 | 복수          | 십자 가르기 → 찌르기 → 추적의 표식 → 춤추는 칼날                  | [5744](https://cafe.naver.com/runandraid/5744)   |
| 릴딘     | 케이론식 검술 | 연속 베기 → 반격 → 진격 → 해방된 검                               | [5745](https://cafe.naver.com/runandraid/5745)   |
| 제이드   | 번개 친화력   | 번개 구 → 전격 폭발 → 연쇄 번개 → 번개 부름                       | [5746](https://cafe.naver.com/runandraid/5746)   |
| 테레사   | 신성 갑옷     | 치유의 외침 → 방패돌격 → 수호의 일격 → 신성한 부름                | [5747](https://cafe.naver.com/runandraid/5747)   |
| 드리즈   | 어둠가르기    | 어둠손아귀 → 올려치기 → 지면강타 → 파멸의 주먹                    | [17324](https://cafe.naver.com/runandraid/17324) |
| 발렛     | 사격광        | 폭발탄환 → 산탄사격 → 비상탈출 → 저격                             | [22713](https://cafe.naver.com/runandraid/22713) |
| 프리지아 | 꽃의 은총     | 꽃가루 폭탄 → 꽃가루 바람 → 숨바꼭질 → 거미줄덫                   | [36547](https://cafe.naver.com/runandraid/36547) |

능력치 등급표는 [3424](https://cafe.naver.com/runandraid/3424)에 있다. 세계관은 [케이론 왕국 전도](https://cafe.naver.com/runandraid/4122)와 캐릭터 단편(어비스 [6690](https://cafe.naver.com/runandraid/6690), 제이드 [11519](https://cafe.naver.com/runandraid/11519), 카이켄 [11512](https://cafe.naver.com/runandraid/11512), 릴딘 [16057](https://cafe.naver.com/runandraid/16057))에 있다.

머리 위 체력바는 영웅과 상관없이 길이가 같고, 눈금 간격이 최대 체력에 따라 달라진다. 5월 17~18일 개발사 방송(960×720)에서 가득 찬 막대는 약 73px였다.

- 롱샷(3등급)은 간격 약 14.6px로 정확히 다섯 칸이었다.
- 해머(4등급, 둠가드 스킨)는 간격 약 11.5px로 6.35~6.45칸이었다.

롱샷이 63과 72를 맞았을 때(1부 3:05~3:07) 막대가 약 11~12px 줄었다. 72, 63, 72를 맞았을 때(1부 4:07~4:08)는 약 15px 줄었다. 이 비율로 계산하면 롱샷 최대 체력은 850~1,000이다. 1px가 약 13의 체력이라 오차가 크다. 따라서 한 칸 200, 3등급 1,000은 측정과 맞는다. 4등급은 측정값이 1,270~1,290이다. 당시 스킨 옵션 체력 20을 빼도 1,250~1,270으로, 1,220보다 조금 높다.

## 경기

- 제한 시간 5분, 항복은 2분 30초 뒤에 열렸다. 끊겨도 종료 전에 다시 접속하면 복귀했다.
- 승리·패배 문구는 추격 시점과 HUD를 유지한 채 약 2.5초 떴다.
- 보스 공격 패턴은 약 네 단계이고 참가자 평균 점수로 난도를 조정했다(5월 25일).
- 마차는 6월 10일에 물리 방어가 소폭 올랐다. 복각판은 영상에서 역산한 물리 피해 9.5% 감소를 쓴다.
- 제이드의 번개 부름은 제이드 자리에 번개 기둥이 약 0.8초 솟아 있다가, 보라·흰 번개 다발 여러 개로 갈라져 바깥으로 나갔다([p8T0apEb8d0](https://www.youtube.com/watch?v=p8T0apEb8d0) 2:33, 4:16). 영상이 428×256이라 기둥이 나가는 속도는 재지 못했다. 복각판도 0.8초 동안 솟아 길을 예고한 뒤 0.4초 만에 고르게 터져 나간다. 짧게 퍼지는 속도는 플레이 영상을 다시 보고 맞춘 값이다.
- 적 주자가 쓰러져 있는 동안 상대 팀 점수 옆에 `BOSS DMG 15%`가 떴고, 부활하면 사라졌다(5월 17~18일 개발사 방송). 복각판은 쓰러진 적 한 명당 마차 피해 +15%를 준다.
- 마차에 꽂힌 평타 표시값: 무장비 롱샷 43(6월 28일, 쿨타임 책 4권), 흡혈발렛(공격력 +20.2) 롱샷 61(5월 18일), 검(+8.65)을 든 릴딘 52(6월 28일). 방어 적용 전 무장비 평타는 롱샷·릴딘 모두 50 안팎이다.

## 장비

픽창의 장비 수치는 원작 단위다. 5월 17~18일 개발사 방송의 장비 묶음 다섯 개는 아래 합계를 보였다. 파란 테두리는 희귀, 분홍은 영웅, 주황은 전설 등급으로 보인다. 같은 시기 스킨 옵션은 체력 20, 공격력 1.88, 방어력·마법 저항 3.75, 마법력 3, 방어 관통 4.8%, 마법 관통 6%, 공격 속도 1.5%였고 6월 17일에 두 배가 됐다.

| 묶음     | 구성                    | 합계                                                                  |
| -------- | ----------------------- | --------------------------------------------------------------------- |
| 극딜발렛 | 검(희귀)·검·창·활       | 공격력 19.7, 공속 8.3%, 치명타 8.6%, 마법력 17.6                      |
| 흡혈발렛 | 검(희귀)·검·활·목걸이   | 공격력 20.2, 공속 8.3%, 치명타 8.6%, 평타 흡혈 12.2%, 스킬 흡혈 9.36% |
| 물방발렛 | 검(희귀)·활·방패·창     | 방어력 22, 공격력 9.6, 공속 8.3%, 치명타 8.6%, 마법력 17.6            |
| 마방발렛 | 검(희귀)·창·망토·활     | 마법 저항 21.5, 공격력 9.6, 공속 8.3%, 치명타 8.6%, 마법력 17.6       |
| 관통발렛 | 검(희귀)·목걸이·장갑·활 | 방어 관통 28.4%, 공격력 9.6, 공속 8.3%, 치명타 8.6%, 평타·스킬 흡혈   |

복각판은 흡혈발렛 묶음을 픽창 장비 예시로 넣었다. 방송에는 합계만 보여서, 희귀 검은 공격력 9.6과 공속 8.3%, 일반 검은 공격력 10.6, 활은 치명타 8.6%, 목걸이는 두 흡혈을 준다고 나눴다. 묶음 다섯 개 모두 희귀 검과 활이 들어 있고, 희귀 검 하나만 있는 묶음의 공격력이 9.6이며, 일반 장비는 수치를 하나씩만 준다는 데서 나온 분배다. 원작 활 아이콘을 아직 찾지 못해서 활 칸에는 이름만 보인다.

치명타는 피해를 두 배로 한다. 원작 화면에서 치명타는 빨간 `Critical` 글자와 큰 숫자로 떴다(스위프트 평타 `Critical 138`, [jSlFzUSup7s](https://www.youtube.com/watch?v=jSlFzUSup7s&t=39s) 0:39; 릴딘 평타 `Critical 203`, [RggZbGW3Aao](https://www.youtube.com/watch?v=RggZbGW3Aao&t=82s) 1:22). 원작의 치명타 배율과 주자 기본 치명타율은 공개된 자료가 없다. 복각판은 배율 2배, 기본 0%로 둔다.

- 화면 배치: 양 팀 막대와 시간은 위쪽 중앙, 이동 패드는 왼쪽 아래, 점프와 기술은 오른쪽 아래. 핑은 느낌표를 위·아래·좌·우로 밀어 전진·후진·적 집중 신호를 보냈다.

## 영상

| 영상                                                        | 내용                            |
| ----------------------------------------------------------- | ------------------------------- |
| [eLLz8hqIJwU](https://www.youtube.com/watch?v=eLLz8hqIJwU)  | 카이켄 경기                     |
| [EaEP6Gz9U6U](https://www.youtube.com/watch?v=EaEP6Gz9U6U)  | 카이켄 미러전                   |
| [jSlFzUSup7s](https://www.youtube.com/watch?v=jSlFzUSup7s)  | 스위프트 경기                   |
| [-hAwkMhU1wQ](https://www.youtube.com/watch?v=-hAwkMhU1wQ)  | 해머 경기, 대기실과 픽창        |
| [-Fh_uNWDOps](https://www.youtube.com/watch?v=-Fh_uNWDOps)  | 타이틀, 해머·드리즈 패배        |
| [7hIH4F02Ags](https://www.youtube.com/watch?v=7hIH4F02Ags)  | 프로즈 시점                     |
| [nPybwaB1OBk](https://www.youtube.com/watch?v=nPybwaB1OBk)  | 9월 커스텀 경기, 보스 전기      |
| [NlktXbpbRLs](https://www.youtube.com/watch?v=NlktXbpbRLs)  | 보스 전기와 기둥                |
| [eHL7Gk8tbgA](https://www.youtube.com/watch?v=eHL7Gk8tbgA)  | 발렛 시점                       |
| [TE4sssa6bNE](https://www.youtube.com/watch?v=TE4sssa6bNE)  | 테레사 시점                     |
| [RggZbGW3Aao](https://www.youtube.com/watch?v=RggZbGW3Aao)  | 릴딘 경기                       |
| [OIz9KlrOhVg](https://www.youtube.com/watch?v=OIz9KlrOhVg)  | 칼리 경기                       |
| [N9XFgfg-YP8](https://www.youtube.com/watch?v=N9XFgfg-YP8)  | 호프 시점                       |
| [8LiKT3r3Ksg](https://www.youtube.com/watch?v=8LiKT3r3Ksg)  | 호프 무장비 1대1                |
| [14SXy2o1HjQ](https://www.youtube.com/watch?v=14SXy2o1HjQ)  | 어비스 무장비 1대1              |
| [QNW6ouZCRxw](https://www.youtube.com/watch?v=QNW6ouZCRxw)  | 앨리스 1대1                     |
| [p8T0apEb8d0](https://www.youtube.com/watch?v=p8T0apEb8d0)  | 제이드                          |
| [RcAu-\_BsHQM](https://www.youtube.com/watch?v=RcAu-_BsHQM) | 마차 피해 표시                  |
| [amkpAtZ4i2s](https://www.youtube.com/watch?v=amkpAtZ4i2s)  | 개발사 방송 5/18 1부(장비 묶음) |
| [kCttzTtPo3g](https://www.youtube.com/watch?v=kCttzTtPo3g)  | 개발사 방송 5/18 2부            |
| [yzJf3Kxgv4s](https://www.youtube.com/watch?v=yzJf3Kxgv4s)  | 개발사 방송 5/17 1부            |
| [fnM19NWlndY](https://www.youtube.com/watch?v=fnM19NWlndY)  | 개발사 방송 5/17 2부            |

본인 시점 녹화본 블로그: [플레어](https://m.blog.naver.com/skyj0814123/220151973852), [앨리스](https://m.blog.naver.com/skyj0814123/220183222452), [프리지아](https://m.blog.naver.com/skyj0814123/220134702070), [발렛](https://m.blog.naver.com/skyj0814123/220169524051).

## 미확인

- 일반 점프 중에 평타가 나갔는지. 복각판은 체공 중 새 평타를 시작하지 않는다.
- 평타 표적 우선순위(마차와 적 주자가 모두 사거리 안일 때).
- 분노가 보호막 흡수에도 찼는지, 부활 뒤에 남았는지.
- 번개의 실제 피격 너비, 낮은 전기의 기절 여부.
- 마차가 도로 폭의 어디까지 옮겨 다녔는지, 원작 맵 전체 길이.
- 원작 카메라 렌즈와 절대 축척. 복각판 카메라는 영상의 소실점과 발밑 링을 역투영해 맞췄다.
- 5등급 기본 체력(1,400)은 추정값이다.
