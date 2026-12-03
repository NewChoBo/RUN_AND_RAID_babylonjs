# 프로젝트 문서

## 아키텍처와 UI · `architecture/`

- [아키텍처 지도와 모드별 설계](architecture/README.md)에서 계층과 각 모드의 구현 범위를 확인한다.
- [공용 전투와 모드](architecture/SHARED.md)는 세션·입력·전투·스킬 장착 계약을, [엔진 구조](architecture/ENGINE.md)와 [엔진 로드맵](architecture/ENGINE-ROADMAP.md)은 여러 엔진이 같은 장면을 그리는 계약과 작업 단계를 다룬다.
- [공통 UI 점검](architecture/UI-AUDIT.md)은 화면별 공용 컴포넌트와 사용 예시를 다룬다.

## 원작 자료 · `original/`

- [공식 가이드 대조](original/OFFICIAL-GUIDE.md), [원작 주자](original/ORIGINAL-ROSTER.md), [원작 미확인 사항](original/ORIGINAL-QUESTIONS.md), [세계관](original/WORLD.md)

## 재현 검증 · `restoration/`

- [전투 점검](restoration/COMBAT-AUDIT.md), [스킬 완성도](restoration/SKILL-COMPLETENESS.md), [공격 연출](restoration/ATTACK-EFFECTS.md), [원거리 평타 사거리](restoration/RANGED-BASIC-REACH.md), [마차 보스 번개](restoration/BOSS-LIGHTNING.md), [카메라 실측](restoration/CAMERA.md)

## 에셋 작업 · `assets/`

- [에셋 출처](assets/ASSETS.md), [Player 에셋 준비](assets/PLAYER-ASSETS.md), [원본 Max 보존](assets/MAX-PRESERVATION.md), [Blender 피벗](assets/BLENDER-PIVOTS.md)

## 운영 · `operations/`

- [공개판 배포](../README.md#공개판-배포), [전용 경기 서버](operations/DEDICATED-SERVER.md)

문서에 삽입하는 이미지는 `images/`에 둔다. 구현 순서와 미완료 작업은 [작업 목록](../TODOS.md)에서 관리한다.
