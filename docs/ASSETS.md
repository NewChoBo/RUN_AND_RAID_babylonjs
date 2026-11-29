# 배포 에셋 출처 · Published asset sources

## 원작 자료의 권리 · Original game rights

이 게임은 비공식 팬 프로젝트입니다. 원작 런앤레이드의 명칭·로고·캐릭터·일러스트·아이콘·모델·텍스처·애니메이션과 인용한 영상의 권리는 각 권리자에게 있습니다. 해당 자료의 이용 범위는 각 권리자의 허락 또는 적용되는 이용 조건을 따릅니다.

This is an unofficial fan project. Rights in the original game's name, logo, characters, illustrations, icons, models, textures and animations, and in referenced video footage, belong to their respective rights holders. Their permissions and terms govern use of those materials. [원작 공식 카페 · Original game's official cafe](https://cafe.naver.com/runandraid)

## 에셋 출처 · Asset sources

[기존 런앤레이드 웹판](https://github.com/NewChoBo/oblivion-archive/tree/3fcadc2)에서 같은 영웅 ID와 애니메이션 클립 이름으로 가져왔습니다.

첫 접속 타이틀은 원작 1.28 해머 영상 8.90초의 같은 프레임에서 게임 화면 1196×560을 직접 추출해 WebP로 저장했다. 금색 로고 아래 배급사 문구의 기존 보수만 유지했고 얼굴과 시선은 원본에서 가져왔다. 로비 배너는 기존 2100×700 제작본을 사용한다. 협곡 원경과 환경 반사에는 제작 원본 크기인 2098×749를 사용한다. [원작 타이틀 장면](https://www.youtube.com/watch?v=-Fh_uNWDOps&t=9s)

경기 진입 화면은 원작의 두 명씩 마주 보는 초상 카드와 금색 VS 배치를 참고했다. 복각판 카드는 실제로 출전하는 주자와 스킨에 연결된 일러스트를 사용한다. [원작 경기 로딩 0:52](https://www.youtube.com/watch?v=-hAwkMhU1wQ&t=52s) · [스킨을 착용한 로딩 카드 1:28](https://www.youtube.com/watch?v=-Fh_uNWDOps&t=88s)

| 사용 위치                 | 출처                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 기본 영웅 GLB             | KayKit Adventurers와 Skeletons를 결합한 기존 게임 배포본입니다. 라이선스는 `public/assets/licenses/KayKit-*.txt`에 있습니다. [원본 제작 기록](https://github.com/NewChoBo/oblivion-archive/blob/3fcadc2/asset-sources/Art/ThirdParty/KayKit/SOURCES.md)                                                                                                                                                                                                                                       |
| 화염·타격·마법 파티클     | Kenney Particle Pack. `public/assets/licenses/Kenney-Particle-Pack.txt`                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 마차·보스와 선택창 초상화 | 기존 프로젝트의 이미지 및 GLB를 사용한다. [기존 제작 원본](https://github.com/NewChoBo/oblivion-archive/tree/3fcadc2/asset-sources/Art)                                                                                                                                                                                                                                                                                                                                                       |
| 협곡 경기장               | 판석과 석조 구조물에는 Poly Haven의 CC0 색상 텍스처와 그래픽 품질이 중·상이고 효과 강도가 약 이상일 때 적용하는 512px 노멀 맵을 사용한다. 암벽 표면(`canyon-rock.webp`)과 원경(`canyon-horizon.webp`)은 원작 플레이 영상의 협곡 구도와 색을 참고해 생성한 복각판 전용 이미지다. 폭포와 석문은 게임 안에서 그린다. [원작 장면 대조](OFFICIAL-GUIDE.md#보스의-전기-공격과-추격로) · [포장석](https://polyhaven.com/a/cobblestone_floor_001) · [석재](https://polyhaven.com/a/rock_pitted_mossy) |

개발진 제공 Player 에셋 중 공개가 승인된 외형 106종을 배포한다. GLB는 `public/assets/raid/characters/<id>/models/`, 외형과 클립 목록은 `src/content/raid/catalogs/published-outfits.json`에 있다. 상점에서 캐릭터와 스킨을 선택하면 해당 모델을 미리 볼 수 있다. 85종에는 이름이 지정된 이동 클립이 있으며, 그중 72종에는 경기 클립 9개가 모두 들어 있다. 제작용 FBX와 Blender 작업본, 전체 장면 GLB는 개인 Google Drive에 그룹별로 보관한다. [변환 및 복원 절차](PLAYER-ASSETS.md)

픽창·팀 좌석·경기 로딩·결과·상점에는 운영진이 올린 원본 JPEG를 게임 파일로 제공한다. 카페 글 20개에서 확인한 이미지 주소 56개 중 공동 원화와 중복 게시를 합치면 서로 다른 그림은 53장이다. 원본 폭은 800~2460px다. 상세·로딩·감상실에는 원본을 쓰고, 팀 좌석과 감상실 목록에는 640px 미리보기와 원본 중 표시 폭과 기기 픽셀 밀도에 맞는 파일을 내려받는다. 출전 스킨 54종과 원화 매핑은 픽창, 로딩, 경기에서 같은 외형을 가리킨다. [일러스트별 원본 주소](../src/content/raid/catalogs/illustrations.json) · [출전 스킨과 감상실 전용 모델](PLAYER-ASSETS.md)

픽 목록과 핑·결과표의 원작 주자 17명은 기본 원화, 운영진의 소개 카드 또는 스킬 가이드 얼굴을 원래 픽 아이콘 구도로 잘라 WebP로 보관했다. 얼굴당 유효 폭은 118~227px이며 원본의 시선과 표정을 유지했다. 카이켄·롱샷·앨리스·어비스·프로즈·릴딘은 운영진의 스킬 공략 PNG에서 잘랐고, 제이드는 소개 카드, 프리지아는 기존 가이드 원본을 사용했다. [주자별 공략과 원화](ORIGINAL-ROSTER.md) · [제이드 소개 카드](https://cafe.naver.com/runandraid/52)

기본 모델 초상 33장과 스킨 미리보기 37장은 출전 GLB로 768×768에 다시 렌더했다. 미확인 주자 13명의 얼굴은 각자의 기본 모델을 256×256으로 렌더했다. 연습 주자 3명은 기존 장비·포즈·투명 배경을 유지한다. 개발 서버에서 모델과 외형을 고르면 같은 이미지를 다시 추출할 수 있다. [모델 초상 생성 도구](../tools/assets/raid-portrait-studio.html)

픽창의 원작 스킬표는 패시브 17개와 액티브 72개의 원본 도안을 가이드 순서로 표시한다. 매그너스의 두 모드가 각각 네 칸이다. 96×96 PNG 중 84장은 운영진 공략용 모음에서, 프리지아의 5장은 개별 가이드에서 확인했다. 개발판과 배포판 모두 `public/assets/raid/characters/<id>/skill-icons/`의 PNG를 읽는다. [운영진 아이콘 모음](https://cafe.naver.com/runandraid/5931) · [프리지아 가이드](https://cafe.naver.com/runandraid/36547) · [파일별 출처](../src/content/raid/catalogs/skill-icons.json)

픽창 장비 두 세트의 아이콘 8종은 카페에 게시된 PNG를 `public/assets/raid/draft/gear-icons/`에 저장해 제공한다. README의 플레이 영상 미리보기는 업로드한 영상의 썸네일을 `docs/images/gameplay-preview.jpg`에 저장한다. [장비 아이콘별 출처](../src/content/raid/draft/gear-icons.json) · [플레이 영상](https://www.youtube.com/watch?v=49o_huQxVYE)

전투 버튼과 픽창의 플레이판 기술에는 같은 도안을 사용한다. 호프·어비스·발렛을 포함해 기본 액티브 네 칸은 1·2·3·4번 그림을 쓴다. 매그너스는 현재 태세에 따라 앞의 세 그림이 바뀌고, 태세 전환 버튼은 누르면 들어갈 태세의 그림을 쓴다. 원작 기술명과 그림의 조합은 픽창의 **원작 스킬표**에서 확인할 수 있다. [버튼별 그림 선택 코드](../src/features/raid/characters/presentation/raid-skill-icon.ts) · [호프](https://cafe.naver.com/runandraid/5738) · [어비스](https://cafe.naver.com/runandraid/5741) · [발렛](https://cafe.naver.com/runandraid/22713) · [매그너스](https://cafe.naver.com/runandraid/5743)
