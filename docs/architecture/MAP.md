# 맵 규격

맵은 엔진 중립 문서(`MapDocument`)다. Babylon 장면, Unity 씬, Blender 파일은 원본이 아니다. 저작 도구는 이 규격으로 내보내는 어댑터이고, 게임은 문서만 읽는다. 정의는 [`map-document.ts`](../../src/game/terrain/map-document.ts), 읽기와 쓰기는 [`map-document-io.ts`](../../src/game/terrain/map-document-io.ts)에 있다. 지형 판정은 [전투 규칙](COMBAT.md#지형), 화면을 그리는 계약은 [엔진 구조](ENGINE.md)에 있다.

## 원칙

1. **보이는 것은 GLB, 규칙은 데이터다.** `visual`은 GLB 에셋과 그 배치를, `rules`는 판정에 쓰는 지면 모양, 몸(충돌 상자), 스폰, 영역, 시나리오, 내비게이션 힌트를 담는다. 코어는 `rules`와 배치의 위치만 읽고 에셋은 열지 않는다. 브라우저 없이 읽고 검사한다.
2. **좌표는 게임 공간 그대로다.** +X 오른쪽, +Y 위, +Z 전방, 미터, 라디안이다(`Vec3`). 문서는 `space.units`와 `space.axes`에 이를 적고, 읽는 쪽은 다른 값을 거부한다. 도구의 축 변환은 내보내는 어댑터가 끝낸다.
3. **판정은 메시에 묻지 않는다.** 충돌 상자는 내보낼 때 상자로 굽는다. 게임은 GLB의 모양을 보지 않는다.
4. **버전이 있다.** `format`(`run-and-raid.map`)과 `version`이 첫 필드다. 형식이 바뀌면 버전을 올리고, 지난 버전은 읽는 경계에서 현재 형식으로 바꾼다. 게임 코드에는 버전 분기를 두지 않는다. 지금은 버전 2이고, 버전 1은 2의 부분집합이라 바꾸지 않고 읽는다.
5. **큰 월드는 처음부터 구역으로 나눈다.** 같은 문서를 격자 구역 파일로 쪼개고, 위치 근처의 구역만 읽어 그 부분만 굽는다.

## 문서

```ts
interface MapDocument {
  format: 'run-and-raid.map';
  version: 2;
  meta: { id; name; description?; view?: 'quarter' | 'third'; generator? };
  space: {
    units: 'metre';
    axes: { right: '+x'; up: '+y'; forward: '+z' };
    bounds: MapRect;
    base;
    cell;
  };
  visual: {
    assets: { id; uri; name?; shadows?: 'cast' | 'receive' | 'none'; fog?; keepOrigin?; bounds? }[];
    placements: { id; asset; position: Vec3; ground?; yaw; scale; body? }[];
    look?: Partial<Record<'platform' | 'wall' | 'ramp' | 'pit' | 'mire', string>>;
  };
  rules: {
    ground: TerrainShape[]; // 뒤의 모양이 앞의 모양을 덮는다
    colliders?: { id; kind: 'wall' | 'platform'; rows: [x, z, halfX, halfZ, bottom, height][] }[];
    bodies: {
      id;
      position: Vec3;
      ground?;
      turns?: 1 | 2 | 3;
      colliders?: { set; scale };
      boxes: TerrainCollider[];
    }[];
    spawns: { id; position: Vec3; ground?; yaw?; team?; region? }[]; // 첫 스폰이 플레이어의 시작점
    regions: { id; area: rect | circle; tags? }[];
    structures: { id; body; team; x; z; halfX; halfZ; height }[];
    scenario: MapScenario;
    navigation?: {
      radius?;
      links?: { from; to; both?; cost? }[];
      areas?: { area: rect | circle; cost?; blocked? }[];
    };
  };
}
```

- `ground: true`면 그 위치의 땅 위에 선다. 이때 `position.y`는 0이다. 아니면 `y`가 바닥 높이다.
- `yaw`는 `NodeFrame.yaw`와 같다. 사분의 일 바퀴가 +Z를 +X로 돌린다. 몸의 상자는 맵과 평행해야 하므로 몸은 `turns`(사분의 일 바퀴)로만 돈다.
- 배치의 `body`는 그 배치가 보여 주는 몸이다. 몸이 없는 배치는 판정에 아무것도 더하지 않는다. 보이지 않는 벽은 배치가 없는 몸이다.
- `colliders`는 여러 몸이 같이 쓰는 상자 묶음이다. 한 줄이 상자 하나이고, 묶음 단위의 값이다. 몸이 `colliders: { set, scale }`로 묶음을 부르면 그 몸의 상자는 줄마다 `scale`을 곱한 상자, 그다음 몸의 `boxes`다. 메시에서 구운 상자처럼 같은 에셋이 여러 번 놓이는 상자를 한 번만 적는다.
- `structures`는 부술 수 있는 몸과 타격 상자다. 시나리오에 처치·최후 생존·파괴 조건이 있으면 경기는 전투가 된다.
- 에셋의 `shadows`·`fog`·`keepOrigin`은 엔진 계약의 `ModelSpec` 값과 같은 뜻이다. `name`은 미리 가져오는 엔진에서 쓰는 모델 이름이다. `bounds`는 에셋 단위의 발자국으로, 도구와 가림 반투명에 쓴다.
- `readMapDocument(json)`은 값마다 검사하고 아는 필드만 복사한다. 실패하면 첫 오류를 `$.rules.ground[3].halfX: must be a number`처럼 경로로 알린다. 없는 묶음·영역을 부르는 몸·스폰·이벤트도 거부한다. `writeMapDocument`는 JSON이 담지 못하는 수(NaN, 무한)를 거부한다.

## 게임이 읽는 길

- [`mapRuntime`](../../src/game/terrain/map-runtime.ts)이 문서에서 `TerrainSpec`, 시나리오, 영역, 스폰, 내비게이션 힌트, 전투 구조물을 만든다. 배치 순서는 보이는 배치마다 그 몸, 그다음 보이지 않는 몸이다. 이 순서가 런타임의 배치 번호다. 지형은 원점을 중심으로 굽는다.
- [`fieldMapFromDocument`](../../src/content/terrain/field-map-document.ts)가 `FieldMap`을 만든다. `medieval/<모델>` 에셋은 게임의 중세 모델로 풀고, 그 밖의 에셋은 문서가 적은 주소의 GLB를 그대로 쓴다(`TerrainProp`의 `asset`). 주소는 `.glb`나 `.gltf` 파일이어야 하고, 게임에 없는 `medieval/` 이름은 거부한다. 무대(`StageSpec`)의 모델은 에셋의 주소, `name`, `shadows`·`fog`·`keepOrigin`을 그대로 받는다. 크기(`bounds`)를 모르는 에셋은 가림 반투명에서 빠진다.
- 연습장과 중세 마을은 정의에서 만든 문서(`shippedMapDocuments`)를 읽어 돌린다. 마을의 건물·바위·나무처럼 메시에서 구운 상자를 쓰는 몸은 모델마다 묶음(`medieval/<모델>`) 하나를 부른다. 정의 → 문서 → 런타임이 같은 `TerrainSpec`과 배치를 내는지 [테스트](../../tests/unit/terrain/map-document.test.mjs)가 확인한다. 마을 문서는 상자 4,037개를 하나씩 적던 467 KB에서 묶음 27개를 부르는 106 KB가 되었다.
- 맵 에디터는 테스트 플레이를 문서로 열고, 맵을 문서로 내보내고 가져온다. 브라우저에 저장하는 에디터 목록(버전 2)은 그대로다. 에디터는 안뜰 크기, 템플릿 블록을 늘린 지면, 돌리지 않고 땅에 세운 팔레트 모델, 손으로 찍은 원 조건만 편집한다.

## 영역

[`map-regions.ts`](../../src/game/terrain/map-regions.ts)가 `rules.regions`를 ID와 태그로 찾는다. 모드와 시나리오는 좌표 대신 영역 이름을 쓴다.

- `MapRegions`는 `get(id)`, `contains(id, point)`, `at(point)`, `tagged(tag)`를 답한다. 사각형과 원의 가장자리는 안이다.
- 시나리오 이벤트의 `region` 조건은 손으로 찍은 원(`{ x, z, radius }`) 말고 영역 ID(`{ region }`)도 받는다. `MapScenarioRun`은 넷째 인자로 받은 영역에서 이 이름을 찾고, 없는 이름이면 시작하지 않는다.
- 스폰의 `region`은 그 영역 안 아무 곳에서 시작한다는 뜻이다. `spawnPlace`가 재생 가능한 난수로 영역 안의 점을 뽑아 `fit`(보통 `placementNear`)에 넘기고, 맞는 점이 없으면 스폰의 `position`을 쓴다.
- 연습 필드의 맵 전투는 팀 1 스폰이 있으면 상대를 그 스폰에서 차례로 세운다. 없으면 전처럼 플레이어 앞에 세운다.

## 내비게이션 힌트

[`createFlowField`](../../src/game/terrain/flow-field.ts)의 `hints`가 `rules.navigation`의 `areas`와 `links`를 받는다. 연습 필드는 맵이 준 힌트를 몬스터의 유동장에 넘긴다.

- `areas`의 `cost`는 그 안 칸을 지나는 비용에 곱한다. 1보다 크면 피하고 작으면 고른다. `blocked`면 길이 그 칸에 들어가지 않는다. 밀려서 들어간 몸은 빠져나오는 길을 받는다. 겹치면 뒤의 영역이 이긴다.
- `links`는 격자가 잇지 못하는 길(사다리, 뛰어내리기)을 `from` 칸에서 `to` 칸으로 잇는다. 비용은 `cost` 미터, 없으면 직선 거리다. `both`면 양쪽으로 잇는다. 유동장은 길을 가리킬 뿐이고, 건너는 동작은 따라가는 몸이 해야 한다.
- 힌트가 있으면 비용이 칸마다 달라 힙으로 찾는다. 없으면 전처럼 두 큐로 찾는다. 힌트가 있는 칸을 지나거나 링크·싼 영역이 직선보다 싸면 목표를 곧장 겨누지 않고 유동장을 따른다.
- `radius`는 아직 읽지 않는다. 연습 필드는 몸 반지름 0.5 m를 쓴다.

## 구역

[`map-sectors.ts`](../../src/game/terrain/map-sectors.ts)가 문서를 격자 구역으로 나누고 합친다.

- `splitMapDocument(doc, size)`는 맵의 가장 낮은 모서리에서 `size`미터 격자를 잡는다. 지면 모양, 몸, 배치는 중심이 선 칸의 구역으로 가고, 몸을 보여 주는 배치는 그 몸을 따라간다. 맵 밖의 배경은 가까운 칸으로 간다. 빈 칸은 파일을 만들지 않는다.
- 목록 파일(`run-and-raid.map-sectors`, 버전 2)은 메타, 공간, 에셋, 색, 상자 묶음, 스폰, 영역, 구조물, 시나리오, 내비게이션을 `shared`에 두고, 구역마다 ID, 칸(`bounds`), 내용이 닿는 범위(`extent`), 파일 주소를 적는다.
- 구역 파일(`run-and-raid.map-sector`)은 지면 모양, 몸, 배치와 각 항목의 원래 순서(`order`)를 담는다. 합칠 때 이 순서로 겹침과 배치 번호를 되살린다.
- `sectorsNear(manifest, point, radius)`는 `extent`가 원에 닿는 구역을 고른다. 칸 경계를 넘는 큰 모양도 이웃 칸에서 찾는다.
- `loadMapSectors(manifest, read, near)`는 호스트가 넘긴 `read`로 구역 파일을 받아 하나의 문서로 합친다. 코어는 네트워크를 모른다. 일부만 읽으면 몸이 없는 구조물은 빠진다. 모두 읽으면 나누기 전의 문서와 같다.

### 경기 중 구역 교체

[`MapSectorStream`](../../src/game/terrain/map-stream.ts)이 위치 주변의 구역만 굽고, 위치가 움직이면 구역을 들이고 내보낸다.

- `update(point)`는 칸(`bounds`)이 `radius` 안에 드는 구역을 고르고, 그 칸들을 덮는 창만 굽는다. 이미 구운 구역은 `radius + keep`까지 남겨 경계를 오가는 몸 때문에 다시 굽지 않는다. 바뀐 구역을 `added`와 `removed`로 알린다.
- 창에 내용이 닿는 구역과, 그 구역들의 칸에 내용이 닿는 구역까지 읽는다. 창 밖에 중심을 둔 몸도 제 땅 높이에 서므로, 창 안의 답은 맵 전체를 구웠을 때와 같다. 마을을 가로질러 걸어도 위치가 한 걸음씩 같은지 [테스트](../../tests/unit/terrain/map-stream.test.mjs)가 확인한다.
- `buildTerrain(spec, limits, breakable, window)`의 `window`가 맵 격자의 칸 단위로 넓힌 창만 굽는다. 몸은 창 밖에 서지 못한다.
- `ground`는 교체를 거쳐도 같은 객체이고 마지막 굽기로 답한다. `bounds`와 `shapes`는 교체마다 바뀐다. 유동장은 `shapes`가 바뀌면 다시 굽는다.

## 레이드 협곡

[`raidArenaMapDocument`](../../src/presentation/raid/raid-arena-map.ts)가 레이드 코스를 문서로 내보낸다. 형식은 공용이고, 변환기는 레이드 폴더에 있다. 레이드 경기는 여전히 자기 코드로 돈다.

- **담는 것**: 코스의 GLB 일곱 개(난간, 둑, 폭포, 포장길, 이음매, 성문, 원경)를 주소, `name`, 그림자, 안개, 원점 유지와 함께 적고, 첫 틱에 장면이 놓는 자리를 배치로 적는다. 규칙은 도로 양쪽의 난간을 벽으로, 도로를 `road` 영역으로, 주자의 몸 여유를 `navigation.radius`로 적는다. 이 문서는 필드 맵으로도 읽혀 난간 사이를 걷는다.
- **담지 못하는 것**: 코스는 멈춘 마차를 기준으로 땅이 뒤로 흐른다. 구간은 시점 뒤에서 재활용되고, 포장길은 보스 격자 행에 맞춰 붙는다. 폭포의 텍스처는 흐르고(`textureOffset`), 돌은 드라이버의 고전 마감(`finish`)을 쓴다. 이동은 `TerrainQuery`가 아니라 `raidRoad`가 마차 기준 좌표로 판정하고, 번개 격자도 도로 틱을 따라 움직인다. 이를 담으려면 문서에 움직이는 기준 틀과 배치의 반복 규칙, 재질 매개변수가 필요하다.

## 저작 도구

저작 도구는 어느 것이든 이 문서(또는 목록과 구역 파일)를 내보낸다. 도구의 장면 파일은 작업 파일일 뿐 게임에 들어가지 않는다.

- **보이는 것**: 메시를 GLB로 내보내 `visual.assets`에 ID와 주소로 적고, 놓인 자리마다 에셋 ID, 위치, `yaw`, 균일 배율을 적는다. 같은 에셋은 한 번만 적는다.
- **규칙**: 충돌, 스폰, 영역, 트리거, 내비게이션 힌트는 보이는 메시와 따로 만든다. 도구 안에서 빈 객체나 상자 객체에 표시를 달고, 내보낼 때 `rules`의 값으로 바꾼다. 충돌 상자는 맵과 평행한 상자이고 배치 기준의 미터 값이다. 같은 에셋의 상자는 묶음으로 한 번 적고 몸에서 배율과 함께 부른다.
- **축**: Unity와 Babylon(왼손 좌표계)은 게임과 축이 같다. 위치는 그대로, Y축 회전이 `yaw`다. Blender(Z 위, -Y 앞)는 게임 좌표 (x, y, z)를 Blender의 (−x, z, −y)에서 얻고, Z축 회전 θ는 `yaw = −θ`다. glTF는 게임의 X를 뒤집은 것이다.
- **검사**: 내보낸 파일은 `readMapDocument`(구역은 `readMapSectorManifest`, `readMapSector`)를 통과해야 한다. 큰 월드는 문서 하나를 내보낸 뒤 `splitMapDocument`로 나누거나, 도구가 같은 형식의 구역 파일을 바로 쓴다.

## 남은 일

- 경기 모드는 아직 구역을 흘려 넣지 않는다. 테스트만 `MapSectorStream`을 쓴다. 연습 필드에 넣으려면 `mapTerrain`이 만들 때 잡는 `bounds`를 매번 읽고, 교체 뒤 유동장과 부술 수 있는 구조물의 배치 번호를 다시 맞춰야 한다.
- `navigation.radius`를 읽는 곳이 없다. 링크를 건너는 동작(점프, 낙하)은 몬스터 조종이 아직 하지 않는다.
- 에디터는 영역, 영역 이름 조건, 팀 스폰, 내비게이션 힌트, 중세 밖의 에셋을 편집하지 못한다.
- 레이드 협곡 문서는 내보내기일 뿐이다. 레이드 장면은 문서가 아니라 자기 코드에서 모델과 배치를 만든다. 흐르는 코스를 문서로 담는 형식은 위의 [담지 못하는 것](#레이드-협곡)에 있다.
- 상자를 메시에서 굽는 도구는 중세 모델용([`bake-colliders.mjs`](../../tools/terrain/bake-colliders.mjs))뿐이다. 다른 GLB의 묶음은 저작 도구가 만들어야 한다.
