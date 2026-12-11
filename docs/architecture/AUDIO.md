# 전투 사운드

## 원칙

1. **게임 코어는 소리를 모른다.** 코어는 시전·발사·착탄·피해·KO 같은 사실만 남긴다. 어떤 소리는 콘텐츠가, 언제 몇 번은 표현 계층이, 어떻게 섞는지는 플랫폼이 정한다.
2. **소리는 생산자가 있는 사건에만 붙인다.** 사건이 없는 단계는 코어에 의미 사건을 먼저 추가한다.
3. **한 사건은 한 번 울린다.** 리플레이 탐색·재접속·늦은 로딩으로 두 번 내지 않는다. 0.3초보다 늦게 도착한 사건은 건너뛴다.
4. **공용 코드는 영웅 id나 모드로 분기하지 않는다.**

| 계층   | 자리                                                                                 | 맡는 일                                             |
| ------ | ------------------------------------------------------------------------------------ | --------------------------------------------------- |
| 콘텐츠 | [`hero-sounds/<영웅>.ts`](../../src/content/combat/hero-sounds/), `sound-takes.json` | 영웅·슬롯·단계 → 소리 id, 채택한 변형의 파일과 구간 |
| 표현   | [`combat-sounds.ts`](../../src/presentation/combat/audio/combat-sounds.ts)           | 재생 요청: 중복 제거, 간격, 역할·거리 음량, 변형    |
| 플랫폼 | `src/platform/browser/audio/`                                                        | 버스, 리미터, 우선순위와 교체, 로딩                 |
| 모드   | `src/platform/browser/audio/<모드>/`                                                 | 모드 고유음과 참가자 역할                           |

## 단계

| 단계            | 읽는 사건                                                     |
| --------------- | ------------------------------------------------------------- |
| `cast`          | 행동의 최초 기록                                              |
| `release`       | `releaseTick`, 없으면 행동 틱                                 |
| `impact`        | 영역 사건, 지연 장판 폭발, 확정된 `motionImpact`              |
| `hit`           | 체력을 깎은 `HealthChange`. 흡수만 된 접촉과 지속 피해는 제외 |
| `ally`          | 아군 회복·보호막                                              |
| `pulse`         | 장판·오라의 주기 작동                                         |
| `sustain`/`end` | 회전·변신 같은 지속음과 그 끝                                 |
| `cues.<이름>`   | 영웅 고유 의미 사건                                           |

변형 축은 `steps`(콤보 차수), `forms`(시전 당시 형태), `empowered`(강화 상태)다. 대체 순서는 영웅 채택본 → 공용 계열음 → 합성음 → 무음이다.

## 섞기

- 한 갱신에서 한 스킬이 여러 대상을 맞히면 대표 1회만 낸다. 같은 스킬 `hit`의 최소 간격은 75ms(반복 140ms, 지속 피해 500ms)다.
- 듣는 사람 기준 배율: 내 스킬 1.0, 내 평타 0.65, 적 영웅·보스 0.85, 아군 0.55, 몬스터 0.30.
- 거리 감쇠는 4m까지 1, 그 너머 ((R − d)/(R − 4))^1.6. R은 궁극기·보스·폭발 26m, 일반 18m, 펄스·몬스터 12m.
- 음높이는 평타·타격 ±5%, 일반 스킬 ±2.5% 흔든다. 음성·궁극기·UI는 흔들지 않는다.
- 일반 몬스터의 공격·피격·사망음은 몬스터 전체에서 한 번씩만, 12m 안에서 가장 가까운 한 마리만 낸다.
- 영웅 음성은 궁극기 첫 시전에만 재생한다.
- 변형은 섞은 묶음에서 차례로 꺼내고 직전과 같은 것을 피한다.

## 재생

- 출력에 소프트 리미터(임계 −6dB, 비율 8)를 단다.
- 동시 재생은 효과음 12개(모바일 8), 음성 3개(모바일 2)다. 한도에 닿으면 더 낮은 우선순위 중 가장 오래되고 작은 소리를 15ms 줄이며 바꾼다. 우선순위는 경고 → 궁극기 → 내 스킬 → 다른 영웅 → 반복음·몬스터 순이다.
- 참가 영웅의 채택본은 로딩 화면 동안 받는다. 사건 순간에 없으면 대체 순서대로 낸다.
- 시전 취소·기절·KO·세션 종료에 지속음을 80ms 줄여 끈다.
- 소리 제작과 채택 도구는 `tools/audio/`에 있다.

## 제작 도구

효과음과 음성은 ElevenLabs로 만들고 들어 보고 채택한다. [생성 목록](../../tools/audio/sound-plan.json)에 프롬프트·길이, 영웅 목소리 설계, 대사, 원작 참조를 적는다. API 키는 `ELEVENLABS_API_KEY`나 git이 무시하는 루트의 `.env`에서 읽는다.

```powershell
node tools/audio/elevenlabs.mjs design                 # 영웅 목소리 미리듣기
node tools/audio/elevenlabs.mjs cast <영웅> <미리듣기 id>  # 목소리 고정(tools/audio/voices.json)
node tools/audio/elevenlabs.mjs generate <영웅>         # 효과음 5개, 음성 3개씩 후보
node tools/audio/elevenlabs.mjs review                 # http://127.0.0.1:5390/
python tools/audio/pick-takes.py . ../RUN_AND_RAID_assets/audio picks.json tools/audio/excluded-takes.txt
node tools/audio/elevenlabs.mjs adopt picks.json --replace
```

- 효과음은 후보 5개 중 3개, 음성은 3개 중 1개를 채택한다. 채택본은 `public/assets/heroes/<영웅>/audio/`에 복사되고 `sound-takes.json`에 기록된다.
- 자동 채택(`pick-takes.py`)은 클리핑, 작은 소리, 중간 빈 구간, 길이 차이가 적은 순으로 고른다. 단어로 들리는 음성은 제외 목록에 적는다.
- 원작 표본은 [`originals.mjs`](../../tools/audio/originals.mjs)가 영상에서 잘라 검토 화면에 나란히 둔다.

### 녹음본 효과음

같은 효과를 따로 녹음한 테이크 셋 이상을 모아 잡음을 줄인 한 벌로 합친다. 음악과 음성은 끄고, 테이크마다 원본 경로와 효과 시간을 남긴다.

```powershell
py -m pip install numpy scipy
py tools/audio/stack-recordings.py take1.wav take2.wav take3.wav --start-ms 150 --length-ms 440 --output reviewed-impact.wav
```

- 입력은 같은 샘플레이트의 모노 16비트 PCM WAV다. [`stack-recordings.py`](../../tools/audio/stack-recordings.py)가 상관도로 정렬하고 잘 맞은 테이크의 중앙값을 낸다. 유효 테이크가 3개보다 적으면 저장하지 않는다.
- 가장 깨끗한 단일 테이크와 같은 음량으로 비교한다. 모든 테이크에 같은 배경음이나 클리핑이 있으면 다시 녹음한다.
- 채택한 WAV는 `public/assets/raid/audio/recordings/`에 넣고 [큐별 녹음 설정](../../src/content/combat/sound-recordings.ts)에 파일명을 적는다(예: `impact: 'approved-impact-v1.wav'`). 불러오지 못하면 기본음을 낸다. 공용 큐는 여러 영웅이 쓰므로 대표 스킬로 들어 보고, 배포용 정적 파일 해시도 갱신한다.
