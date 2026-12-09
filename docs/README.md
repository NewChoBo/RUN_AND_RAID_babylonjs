# 프로젝트 문서

[2026년 12월 1일~5일 패치노트](PATCH-NOTES-2026-12-01-05.md)

## 아키텍처와 UI · `architecture/`

- [아키텍처 지도와 모드별 설계](architecture/README.md)에서 계층과 각 모드의 구현 범위를 확인한다. 코드를 둘 자리는 [디렉토리 구조](architecture/STRUCTURE.md)를 따른다.
- 다음 작업의 계획, 사용자 맵의 흐름과 프레임워크 목표 설계는 [제작 프레임워크](architecture/FRAMEWORK.md)에 있다.
- [공용 전투와 모드](architecture/SHARED.md)는 세션·입력·전투·스킬 장착 계약을, [엔진 구조](architecture/ENGINE.md)와 [엔진 로드맵](architecture/ENGINE-ROADMAP.md)은 여러 엔진이 같은 장면을 그리는 계약과 작업 단계를 다룬다.
- [피해 계산](architecture/DAMAGE.md)은 방어·관통·버프·디버프의 계산 순서를, [아이템](architecture/ITEMS.md)은 장비 정의와 모드별 소유를 다룬다. [FX 표준](architecture/FX.md)은 효과의 단계와 요소 분류다.
- [공통 UI 점검](architecture/UI-AUDIT.md)은 화면별 공용 컴포넌트와 사용 예시를 다룬다.
- [Unity 비주얼 분석](architecture/UNITY-VISUALS.md)은 2026년 12월 4일 Unity 생존전 화면을 Babylon·Three와 비교한 조사 기록이다. 빌드와 실행은 [Unity 프로젝트 안내](../engines/unity/README.md)에 있다.

## 원작 자료 · `original/`

- [공식 가이드 대조](original/OFFICIAL-GUIDE.md), [스킬별 수치 증적](original/SKILL-EVIDENCE.md), [원작 주자](original/ORIGINAL-ROSTER.md), [원작 미확인 사항](original/ORIGINAL-QUESTIONS.md), [세계관](original/WORLD.md), [원작 캐릭터 자료](original/CHARACTERS.md)

## 재현 검증 · `restoration/`

- [전투 점검](restoration/COMBAT-AUDIT.md), [스킬 완성도](restoration/SKILL-COMPLETENESS.md), [현행 스킬·평타 증적 대조](restoration/SKILL-FIDELITY-STATUS.md), [스킬 이펙트 프레임 대조](restoration/SKILL-FX-FRAME-REVIEW.md), [원작 스킬 범위 전수조사](restoration/SKILL-RANGE-SURVEY.md)
- [공격 연출](restoration/ATTACK-EFFECTS.md), [원거리 평타 사거리](restoration/RANGED-BASIC-REACH.md), [마차 보스 번개](restoration/BOSS-LIGHTNING.md), [카메라 실측](restoration/CAMERA.md), [사운드 제작 목록](restoration/SOUND-PRODUCTION.md), [영웅 목소리 설정표](restoration/VOICE-CASTING.md)

## 에셋 작업 · `assets/`

- [에셋 출처](assets/ASSETS.md), [Player 에셋 준비](assets/PLAYER-ASSETS.md), [원본 Max 보존](assets/MAX-PRESERVATION.md), [Blender 피벗](assets/BLENDER-PIVOTS.md)

## 운영 · `operations/`

- [공개판 배포](../README.md#공개판-배포), [전용 경기 서버](operations/DEDICATED-SERVER.md), [전투 코어 네이티브 검증](../tools/native-poc/README.md)

문서에 삽입하는 이미지는 `images/`에 둔다. 구현 순서와 미완료 작업은 [작업 목록](../TODOS.md)에서 관리한다.
