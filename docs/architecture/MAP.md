# 맵 규격

맵은 엔진 중립 문서(`MapDocument`)다. Babylon 장면, Unity 씬, Blender 파일은 원본이 아니다. 저작 도구는 이 규격으로 내보내는 어댑터이고, 게임은 문서만 읽는다. 정의는 [`map-document.ts`](../../src/game/terrain/map-document.ts), 읽기와 쓰기는 [`map-document-io.ts`](../../src/game/terrain/map-document-io.ts)에 있다. 지형 판정은 [전투 규칙](COMBAT.md#지형), 화면을 그리는 계약은 [엔진 구조](ENGINE.md)에 있다.

## 원칙

1. **보이는 것은 GLB, 규칙은 데이터다.** `visual`은 GLB 에셋과 그 배치를, `rules`는 판정에 쓰는 지면 모양, 몸(충돌 상자), 스폰, 구역, 시나리오, 내비게이션 힌트를 담는다. 코어는 `rules`와 배치의 위치만 읽고 에셋은 열지 않는다. 브라우저 없이 읽고 검사한다.
2. **좌표는 게임 공간 그대로다.** +X 오른쪽, +Y 위, +Z 전방, 미터, 라디안이다(`Vec3`). 문서는 `space.units`와 `space.axes`에 이를 적고, 읽는 쪽은 다른 값을 거부한다. 도구의 축 변환은 내보내는 어댑터가 끝낸다.
3. **판정은 메시에 묻지 않는다.** 충돌 상자는 내보낼 때 상자로 굽는다. 게임은 GLB의 모양을 보지 않는다.
4. **버전이 있다.** `format`(`run-and-raid.map`)과 `version`이 첫 필드다. 형식이 바뀌면 버전을 올리고, 지난 버전은 읽는 경계에서 현재 형식으로 바꾼다. 게임 코드에는 버전 분기를 두지 않는다.
5. **큰 월드는 처음부터 구역으로 나눈다.** 같은 문서를 격자 구역 파일로 쪼개고, 위치 근처의 구역만 읽어 하나의 문서로 합친다.

## 문서

```ts
interface MapDocument {
  format: 'run-and-raid.map';
  version: 1;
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
    bodies: { id; position: Vec3; ground?; turns?: 1 | 2 | 3; boxes: TerrainCollider[] }[];
    spawns: { id; position: Vec3; ground?; yaw?; team? }[]; // 첫 스폰이 플레이어의 시작점
    regions: { id; area: rect | circle; tags? }[];
    structures: { id; body; team; x; z; halfX; halfZ; height }[];
    scenario: MapScenario;
    navigation?: { radius?; links?: { from; to; both? }[] };
  };
}
```

- `ground: true`면 그 위치의 땅 위에 선다. 이때 `position.y`는 0이다. 아니면 `y`가 바닥 높이다.
- `yaw`는 `NodeFrame.yaw`와 같다. 사분의 일 바퀴가 +Z를 +X로 돌린다. 몸의 상자는 맵과 평행해야 하므로 몸은 `turns`(사분의 일 바퀴)로만 돈다.
- 배치의 `body`는 그 배치가 보여 주는 몸이다. 몸이 없는 배치는 판정에 아무것도 더하지 않는다. 보이지 않는 벽은 배치가 없는 몸이다.
- `structures`는 부술 수 있는 몸과 타격 상자다. 시나리오에 처치·최후 생존·파괴 조건이 있으면 경기는 전투가 된다.
- 에셋의 `shadows`·`fog`·`keepOrigin`은 엔진 계약의 `ModelSpec` 값과 같은 뜻이다. `bounds`는 에셋 단위의 발자국으로, 도구와 가림 반투명에 쓴다.
- `readMapDocument(json)`은 값마다 검사하고 아는 필드만 복사한다. 실패하면 첫 오류를 `$.rules.ground[3].halfX: must be a number`처럼 경로로 알린다. `writeMapDocument`는 JSON이 담지 못하는 수(NaN, 무한)를 거부한다.

## 게임이 읽는 길

- [`mapRuntime`](../../src/game/terrain/map-runtime.ts)이 문서에서 `TerrainSpec`, 시나리오, 전투 구조물을 만든다. 배치 순서는 보이는 배치마다 그 몸, 그다음 보이지 않는 몸이다. 이 순서가 런타임의 배치 번호다. 지형은 원점을 중심으로 굽는다.
- [`fieldMapFromDocument`](../../src/content/terrain/field-map-document.ts)가 에셋 ID를 콘텐츠의 모델(`medieval/<모델>`)로 풀어 `FieldMap`을 만든다. 게임에 없는 에셋은 거부한다.
- 연습장과 중세 마을은 정의에서 만든 문서(`shippedMapDocuments`)를 읽어 돌린다. 정의 → 문서 → 런타임이 같은 `TerrainSpec`과 배치를 내는지 [테스트](../../tests/unit/terrain/map-document.test.mjs)가 확인한다.
- 맵 에디터는 테스트 플레이를 문서로 열고, 맵을 문서로 내보내고 가져온다. 브라우저에 저장하는 에디터 목록(버전 2)은 그대로다. 에디터는 안뜰 크기, 템플릿 블록을 늘린 지면, 돌리지 않고 땅에 세운 팔레트 모델만 편집한다.

## 구역

[`map-sectors.ts`](../../src/game/terrain/map-sectors.ts)가 문서를 격자 구역으로 나누고 합친다.

- `splitMapDocument(doc, size)`는 맵의 가장 낮은 모서리에서 `size`미터 격자를 잡는다. 지면 모양, 몸, 배치는 중심이 선 칸의 구역으로 가고, 몸을 보여 주는 배치는 그 몸을 따라간다. 맵 밖의 배경은 가까운 칸으로 간다. 빈 칸은 파일을 만들지 않는다.
- 목록 파일(`run-and-raid.map-sectors`)은 메타, 공간, 에셋, 색, 스폰, 구역, 구조물, 시나리오, 내비게이션을 `shared`에 두고, 구역마다 ID, 칸(`bounds`), 내용이 닿는 범위(`extent`), 파일 주소를 적는다.
- 구역 파일(`run-and-raid.map-sector`)은 지면 모양, 몸, 배치와 각 항목의 원래 순서(`order`)를 담는다. 합칠 때 이 순서로 겹침과 배치 번호를 되살린다.
- `sectorsNear(manifest, point, radius)`는 `extent`가 원에 닿는 구역을 고른다. 칸 경계를 넘는 큰 모양도 이웃 칸에서 찾는다.
- `loadMapSectors(manifest, read, near)`는 호스트가 넘긴 `read`로 구역 파일을 받아 하나의 문서로 합친다. 코어는 네트워크를 모른다. 일부만 읽으면 몸이 없는 구조물은 빠진다. 모두 읽으면 나누기 전의 문서와 같다.

## 저작 도구

저작 도구는 어느 것이든 이 문서(또는 목록과 구역 파일)를 내보낸다. 도구의 장면 파일은 작업 파일일 뿐 게임에 들어가지 않는다.

- **보이는 것**: 메시를 GLB로 내보내 `visual.assets`에 ID와 주소로 적고, 놓인 자리마다 에셋 ID, 위치, `yaw`, 균일 배율을 적는다. 같은 에셋은 한 번만 적는다.
- **규칙**: 충돌, 스폰, 구역, 트리거는 보이는 메시와 따로 만든다. 도구 안에서 빈 객체나 상자 객체에 표시를 달고, 내보낼 때 `rules`의 값으로 바꾼다. 충돌 상자는 맵과 평행한 상자이고 배치 기준의 미터 값이다.
- **축**: Unity와 Babylon(왼손 좌표계)은 게임과 축이 같다. 위치는 그대로, Y축 회전이 `yaw`다. Blender(Z 위, -Y 앞)는 게임 좌표 (x, y, z)를 Blender의 (−x, z, −y)에서 얻고, Z축 회전 θ는 `yaw = −θ`다. glTF는 게임의 X를 뒤집은 것이다.
- **검사**: 내보낸 파일은 `readMapDocument`(구역은 `readMapSectorManifest`, `readMapSector`)를 통과해야 한다. 큰 월드는 문서 하나를 내보낸 뒤 `splitMapDocument`로 나누거나, 도구가 같은 형식의 구역 파일을 바로 쓴다.

## 남은 일

- 런타임의 에셋 목록은 중세 모델뿐이다. 다른 GLB를 쓰려면 `TerrainProp`를 에셋 ID와 주소로 넓힌다.
- 내비게이션 힌트와 구역(`regions`)은 아직 읽는 곳이 없다. 유동장은 지형 격자에서만 길을 찾는다.
- 구역 일부를 읽어도 지형은 맵 전체 크기의 격자 하나로 굽는다. 구역별 굽기와 경기 중 구역 교체는 아직 없다.
- 레이드 협곡([구운 배경](ENGINE.md#구운-배경))은 아직 문서가 아니다.
