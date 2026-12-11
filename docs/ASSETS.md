# 에셋 · Assets

## 원작 자료의 권리 · Original game rights

이 게임은 비공식 팬 프로젝트입니다. 원작 런앤레이드의 명칭·로고·캐릭터·일러스트·아이콘·모델·텍스처·애니메이션과 인용한 영상의 권리는 각 권리자에게 있습니다. 해당 자료의 이용 범위는 각 권리자의 허락 또는 적용되는 이용 조건을 따릅니다.

This is an unofficial fan project. Rights in the original game's name, logo, characters, illustrations, icons, models, textures and animations, and in referenced video footage, belong to their respective rights holders. Their permissions and terms govern use of those materials. [원작 공식 카페 · Original game's official cafe](https://cafe.naver.com/runandraid)

## 출처 · Sources

| 사용 위치                            | 출처                                                                                                                                                                                          |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 영웅 외형 106종                      | 개발진이 제공하고 공개를 승인한 Player 에셋. GLB는 `public/assets/raid/characters/<id>/models/`, 목록은 [`published-outfits.json`](../src/content/characters/catalogs/published-outfits.json) |
| 대체 영웅 GLB                        | KayKit Adventurers·Skeletons. `public/assets/licenses/KayKit-*.txt`                                                                                                                           |
| 원화, 얼굴, 스킬 아이콘, 장비 아이콘 | 운영진이 공식 카페에 올린 원본. 스킬 아이콘은 [5931](https://cafe.naver.com/runandraid/5931), 장비 아이콘별 출처는 [`gear-icons.json`](../src/content/items/gear-icons.json)                  |
| 모델 초상, 스킨 미리보기             | 출전 GLB를 다시 렌더했다([초상 도구](../tools/assets/portraits/raid-portrait-studio.html))                                                                                                    |
| 타이틀                               | 원작 영상([-Fh_uNWDOps](https://www.youtube.com/watch?v=-Fh_uNWDOps&t=9s)) 8.90초 프레임                                                                                                      |
| 마차, 보스, 이전 이미지              | [이전 웹판](https://github.com/NewChoBo/oblivion-archive/tree/3fcadc2)                                                                                                                        |
| 협곡 텍스처                          | Poly Haven(CC0). 암벽과 원경은 원작 영상을 참고해 만든 복각판 전용 이미지                                                                                                                     |
| 파티클                               | Kenney Particle Pack. `public/assets/licenses/Kenney-Particle-Pack.txt`                                                                                                                       |
| 마을 맵 모델                         | KayKit Medieval Hexagon Pack(CC0)                                                                                                                                                             |
| 주광 환경맵                          | 이 프로젝트가 수식으로 만들었다(`public/assets/terrain/daylight.env`)                                                                                                                         |
| 음악, 효과음                         | `public/assets/licenses/MUSIC-CREDITS.md`, `THIRD-PARTY.md`                                                                                                                                   |

## 들여오는 규칙

- 모델·애니메이션·텍스처는 glb로 들인다. 다른 엔진의 에셋도 Blender를 거쳐 glb로 바꾼다.
- 출처와 라이선스를 이 문서와 `public/assets/licenses/`에 적는다. 엔진을 제한하는 라이선스(Fab의 "UE 전용" 등)의 에셋은 쓰지 않는다.
- 엔진 전용 재질·효과(Niagara, 셰이더 그래프, VFX Graph)는 옮겨지지 않으므로 공용 효과 부품이나 에셋으로 다시 만든다.
- 공개 경로는 [`texture-url.ts`](../src/content/terrain/texture-url.ts), [`asset-paths.ts`](../src/content/combat/asset-paths.ts)의 함수로 읽는다.

## Player 에셋 작업

원본 MAX, 구운 FBX, Blender 작업본은 비공개 저장소 `NewChoBo/RUN_AND_RAID_assets`(Git LFS)에 있다. 이 프로젝트 옆에 클론하고 `python tools/assets/link_assets.py`로 연결한다. 원본 ZIP은 로컬에서만 쓴다.

- 경기용 영웅은 기본 모델 하나에 스킨과 클립 아홉 개(`run`, `walk`, `jump`, `death`, `basic`, `pulse`, `bolt`, `field`, `fury`)를 합친 GLB다. 등록은 `python tools/assets/activate.py <영웅> <파일.glb>`.
- 라이브러리 전체는 `tools/assets/player_archive.py`(blend → glb), `assemble_player.py`(외형), `package_players.py`(배포 묶음) 순서로 만든다. Python 3.13, uv, `bpy==5.3.0`이 필요하다.
- 무기 뼈(`Bip001 Prop1`, `Prop2`)는 [`weapon_bones.py`](../tools/assets/characters/weapon_bones.py)가 척추 밑으로 옮긴다. 상체·하체 레이어를 겹쳐 재생해도 무기가 손에 남는다.
- 가중치가 잘못된 외형은 Blender 작업본을 고쳐 다시 굽는다. GLB를 후처리하지 않는다. [외형 검사](../tests/integration/animation/outfit-skin.test.mjs)가 늘어난 정점을 잡는다.
- 기본 외형의 거칠기·금속도 마스크는 `tools/assets/characters/author_character_finishes.py`로 만든다.
- 레이드 협곡은 `node tools/assets/bake-raid-arena.mjs`로 굽는다([엔진 구조](architecture/ENGINE.md#구운-배경)).
