import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ENGINE_CONTRACT_VERSION } from '@run-and-raid/engine-core/contract/driver.ts';
import { wireMessages, wireSchema } from '@run-and-raid/engine-core/contract/wire.ts';
import {
  decodeFrame,
  decodeHello,
  decodeModels,
  decodeOptions,
  decodeReport,
  decodeStage,
  decodeWarm,
  encodeFrame,
  encodeModels,
  encodeOptions,
  encodeReport,
  encodeStage,
  encodeWarm,
} from '@run-and-raid/engine-core/runtime/wire-codec.ts';
import {
  conformanceFrame,
  conformanceStage,
} from '@run-and-raid/engine-core/testing/conformance.ts';
import { practiceStageSpec } from '../../../src/presentation/field/practice-scene.ts';
import { currentUnityContract, unityContractFile } from '../../../tools/engine/unity-contract.mjs';
import {
  staleUnrealContract,
  unrealContractFiles,
} from '../../../tools/engine/unreal-contract.mjs';

const primitives = {
  float: (value) => typeof value === 'number' && Number.isFinite(value),
  int: Number.isInteger,
  bool: (value) => typeof value === 'boolean',
  string: (value) => typeof value === 'string',
};

/** Fail unless `value` has exactly the fields and types the schema gives `type`. */
function conforms(value, type, path) {
  if (type.endsWith('[]')) {
    assert.ok(Array.isArray(value), `${path} is a list`);
    for (const [index, item] of value.entries())
      conforms(item, type.slice(0, -2), `${path}[${index}]`);
    return;
  }
  if (type in primitives) return assert.ok(primitives[type](value), `${path} is a ${type}`);
  const fields = wireSchema[type];
  assert.ok(fields, `${path} has the known type ${type}`);
  assert.deepEqual(Object.keys(value).sort(), Object.keys(fields).sort(), `${path} fields`);
  for (const [field, fieldType] of Object.entries(fields))
    conforms(value[field], fieldType, `${path}.${field}`);
}

/** What a bridge delivers: the value after it has been JSON text. */
const carried = (value) => JSON.parse(JSON.stringify(value));

const hero = practiceStageSpec('hammer', 'slime', {
  url: './hammer.glb',
  outfitId: 'hammer/default',
  authored: true,
  loop: 'Animation',
  clips: ['idle', 'Animation', 'fall'],
}).models[0];

/** Draws grouped as the wire groups them. */
function grouped(frame) {
  const kinds = ['ring', 'disc', 'sector', 'polyline', 'shape', 'sprite', 'beam', 'bar', 'blob'];
  const draws = frame.draws.map((draw) => {
    // A bar's accents always carry a list of bottom edges once they have crossed.
    if (draw.kind === 'bar' && draw.accents)
      return { ...draw, accents: { ...draw.accents, bottom: draw.accents.bottom ?? [] } };
    // Ink lies over the scene unless it adds: a normal blend crosses as no blend at all.
    if (draw.ink?.blend === 'normal') {
      const { blend: _, ...ink } = draw.ink;
      return { ...draw, ink };
    }
    return draw;
  });
  return {
    ...frame,
    draws: kinds.flatMap((kind) => draws.filter((draw) => draw.kind === kind)),
  };
}

test('what a match draws crosses before it, and a frame asks for the bones it needs', () => {
  const warm = {
    lights: [{ pattern: 'burst', roughness: 0.5 }],
    textures: [{ id: './fx/spark.png', url: './fx/spark.png', asset: 'spark', mask: 'luminance' }],
  };
  const wire = encodeWarm(warm);
  conforms(wire, 'Warm', 'Warm');
  assert.deepEqual(decodeWarm(carried(wire)), warm);
  // A light without a roughness crosses as an unroughened one.
  assert.deepEqual(encodeWarm({ lights: [{ pattern: 'burst' }] }), {
    lights: [{ pattern: 'burst', roughness: 0 }],
    textures: [],
  });

  const frame = encodeFrame(conformanceFrame(hero, 0.25), [{ node: 0, bone: 'wp_bn' }]);
  conforms(frame, 'Frame', 'Frame');
  assert.deepEqual(frame.bones, [{ node: 0, bone: 'wp_bn' }]);
  conforms(
    {
      bones: [
        {
          node: 0,
          bone: 'wp_bn',
          origin: { x: 0, y: 1, z: 0 },
          x: { x: 1, y: 0, z: 0 },
          y: { x: 0, y: 1, z: 0 },
          z: { x: 0, y: 0, z: 1 },
        },
      ],
    },
    'Poses',
    'Poses',
  );
});

test('every wire type is built from primitives and other wire types', () => {
  for (const [name, fields] of Object.entries(wireSchema))
    for (const [field, type] of Object.entries(fields)) {
      const element = type.replace(/\[\]$/, '');
      assert.ok(element in primitives || element in wireSchema, `${name}.${field}: ${type}`);
      assert.ok(!element.endsWith('[]'), `${name}.${field} is not a list of lists`);
    }
  for (const message of wireMessages) assert.ok(message in wireSchema, message);
});

test('an encoded frame has exactly the fields of the schema and survives the bridge', () => {
  const frame = conformanceFrame(hero, 0.25);
  const wire = encodeFrame(frame);
  conforms(wire, 'Frame', 'Frame');
  assert.deepEqual(decodeFrame(carried(wire)), grouped(frame));
});

test('the survival reference frames cross with their combat effects as primitives', () => {
  const frames = JSON.parse(
    readFileSync(new URL('../../fixtures/survival-scene-frames.json', import.meta.url), 'utf8'),
  );
  const kinds = new Set();
  for (const [shot, frame] of Object.entries(frames)) {
    const wire = encodeFrame(frame);
    conforms(wire, 'Frame', shot);
    assert.deepEqual(decodeFrame(carried(wire)), grouped(frame));
    for (const [kind, list] of Object.entries(wire)) if (list.length) kinds.add(kind);
  }
  // The scripted session casts every hammer skill: its effects use each light primitive.
  for (const kind of ['rings', 'discs', 'shapes', 'sprites', 'beams', 'polylines'])
    assert.ok(kinds.has(kind), `no frame carries ${kind}`);
});

test('a veil crosses with its cells, ground heights and shade', () => {
  const veil = {
    kind: 'veil',
    minX: -2,
    minZ: -1,
    cell: 1,
    columns: 2,
    rows: 2,
    color: '#050907',
    heights: Float32Array.of(0, 0.5, 1, 1.5),
    shade: Float32Array.of(0, 0.25, 0.5, 1),
    version: 7,
  };
  const plain = { ...veil, heights: [0, 0.5, 1, 1.5], shade: [0, 0.25, 0.5, 1] };
  const wire = encodeFrame({ ...conformanceFrame(), draws: [veil] });
  assert.equal(wire.veils.length, 1);
  assert.deepEqual({ kind: 'veil', ...wire.veils[0] }, plain);
  // A bridge carries plain JSON.
  const [back] = decodeFrame(JSON.parse(JSON.stringify(wire))).draws;
  assert.deepEqual(back, plain);
});

test('a shape hung on a bone crosses with its node and bone', () => {
  const flame = {
    kind: 'shape',
    shape: 'cone',
    center: { x: -0.2, y: 0, z: 0.23 },
    size: { x: 0.2, y: 0.7, z: 0.2 },
    yaw: 1.5,
    pitch: 1.2,
    surface: 'flat',
    ink: { color: '#7bdcff', opacity: 1 },
    socket: { node: 2, bone: 'Backbone' },
  };
  const wire = encodeFrame({ ...conformanceFrame(), draws: [flame] });
  assert.equal(wire.shapes[0].socketNode, 2);
  assert.equal(wire.shapes[0].socketBone, 'Backbone');
  assert.deepEqual(decodeFrame(JSON.parse(JSON.stringify(wire))).draws, [flame]);
  const loose = { ...flame, socket: undefined };
  delete loose.socket;
  const [back] = decodeFrame(encodeFrame({ ...conformanceFrame(), draws: [loose] })).draws;
  assert.equal(back.socket, undefined);
});

test('a turned patterned disc crosses with its yaw, and an unturned one without it', () => {
  const field = {
    kind: 'disc',
    center: { x: 1, y: 0.06, z: -2 },
    radius: 3,
    ink: { color: '#08040f', opacity: 0.88, pattern: 'void' },
    yaw: 0.7,
  };
  const wire = encodeFrame({ ...conformanceFrame(), draws: [field] });
  assert.equal(wire.discs[0].yaw, 0.7);
  assert.deepEqual(decodeFrame(JSON.parse(JSON.stringify(wire))).draws, [field]);
  const flat = { ...field };
  delete flat.yaw;
  const [back] = decodeFrame(encodeFrame({ ...conformanceFrame(), draws: [flat] })).draws;
  assert.equal(back.yaw, undefined);
});

test('a stage lists the images inks name, and a textured sprite crosses with its image', () => {
  const textures = [
    { id: 'spark', url: './spark_05.png', asset: 'spark_05', mask: 'luminance' },
    { id: 'icon', url: './silence.svg', asset: 'silence', mask: 'alpha' },
  ];
  const spec = { ...conformanceStage(), textures };
  const wire = encodeStage(spec);
  conforms(wire, 'Stage', 'Stage');
  assert.deepEqual(decodeStage(carried(wire)).textures, textures);
  assert.equal(decodeStage(carried(encodeStage(conformanceStage()))).textures, undefined);
  const mark = {
    kind: 'sprite',
    center: { x: 1, y: 2.4, z: -3 },
    width: 0.8,
    height: 1.25,
    rotation: 0,
    ink: { color: '#ff49e7', opacity: 1, blend: 'add', texture: 'spark' },
  };
  const frame = encodeFrame({ ...conformanceFrame(), draws: [mark] });
  assert.equal(frame.sprites[0].ink.texture, 'spark');
  assert.deepEqual(decodeFrame(JSON.parse(JSON.stringify(frame))).draws, [mark]);
  const plain = { ...mark, ink: { color: '#ff49e7', opacity: 1 } };
  const [back] = decodeFrame(encodeFrame({ ...conformanceFrame(), draws: [plain] })).draws;
  assert.equal(back.ink.texture, undefined);
});

test('a trail crosses with its rows, its live head on a bone and its colour ramp', () => {
  const row = (x, alpha) => ({
    inner: { x, y: 1, z: 0 },
    outer: { x, y: 2, z: 0.5 },
    alpha,
    along: x * 0.12,
  });
  const trail = {
    kind: 'trail',
    rows: [row(1, 0.8), row(2, 0.4), row(3, 0)],
    head: {
      socket: { node: 3, bone: 'Bip001 Prop1' },
      inner: { x: 0, y: 0, z: 0.2 },
      outer: { x: 0, y: 0, z: 1.1 },
      alpha: 0.9,
      along: 0.5,
    },
    innerColor: '#fffcf2',
    outerColor: '#fffceb',
    innerOpacity: 0.6,
    outerOpacity: 0.6,
    roughness: 0.75,
    ramp: { key: 'Full Moon', width: 2, rgba: [255, 203, 120, 0, 255, 226, 165, 41] },
  };
  const wire = encodeFrame({ ...conformanceFrame(), draws: [trail] });
  conforms(wire, 'Frame', 'Frame');
  assert.equal(wire.trails[0].headBone, 'Bip001 Prop1');
  assert.equal(wire.trails[0].rampKey, 'Full Moon');
  assert.deepEqual(decodeFrame(carried(wire)).draws, [trail]);
  const plain = { ...trail };
  delete plain.head;
  delete plain.ramp;
  const sent = encodeFrame({ ...conformanceFrame(), draws: [plain] });
  assert.equal(sent.trails[0].headBone, '');
  assert.deepEqual(sent.trails[0].ramp, []);
  assert.deepEqual(decodeFrame(carried(sent)).draws, [plain]);
});

test('weapon edges a model asks for, and the ones a driver measured, cross the bridge', () => {
  const edges = [{ bone: 'wp_bn', axis: 'x', innerFraction: 0.7 }];
  assert.deepEqual(hero.edges, edges, 'Hammer asks for the edge of his hammer');
  const wire = encodeModels([hero]);
  conforms(wire, 'Models', 'Models');
  assert.deepEqual(decodeModels(carried(wire)), [hero]);
  const bare = { ...hero };
  delete bare.edges;
  assert.deepEqual(decodeModels(carried(encodeModels([bare]))), [bare]);
  const report = {
    models: {
      hero: {
        clips: [{ name: 'idle', seconds: 1.5 }],
        box: { foot: 0, head: 1.8, halfWidth: 0.4, halfDepth: 0.3 },
        edges: { wp_bn: { inner: { x: 1.2, y: 0, z: 0 }, tip: { x: 2, y: 0, z: 0.1 } } },
      },
    },
  };
  conforms(encodeReport(report), 'Report', 'Report');
  assert.deepEqual(decodeReport(carried(encodeReport(report))), report);
});

test('absent node and draw fields cross as their stand-in values and come back absent', () => {
  const frame = {
    camera: { eye: { x: 0, y: 5, z: -5 }, look: { x: 0, y: 0, z: 0 } },
    nodes: [
      { id: 3, model: 'hero', visible: true, position: { x: 1, y: 0, z: 2 }, yaw: 0.5 },
      {
        id: 4,
        model: 'hero',
        visible: false,
        position: { x: 0, y: 0, z: 0 },
        yaw: 0,
        pitch: 0.1,
        roll: -0.2,
        pose: [],
        tint: '#ff0000',
        opacity: 0.5,
      },
    ],
    draws: [
      {
        kind: 'bar',
        anchor: { x: 0, y: 2, z: 0 },
        width: 1,
        thickness: 0.2,
        hp: 5,
        barrier: 0,
        max: 10,
        ally: true,
      },
      {
        kind: 'disc',
        center: { x: 0, y: 0, z: 0 },
        radius: 1,
        ink: { color: '#fff', opacity: 1, pattern: 'haze', roughness: 0, blend: 'add' },
      },
    ],
  };
  const wire = encodeFrame(frame);
  conforms(wire, 'Frame', 'Frame');
  assert.deepEqual(
    wire.nodes.map(({ posed, tint, opacity, pitch }) => ({ posed, tint, opacity, pitch })),
    [
      { posed: false, tint: '', opacity: 1, pitch: 0 },
      { posed: true, tint: '#ff0000', opacity: 0.5, pitch: 0.1 },
    ],
  );
  assert.deepEqual(decodeFrame(carried(wire)), grouped(frame));
});

test('a stage crosses the bridge with its statics grouped by kind', () => {
  const survival = practiceStageSpec('hammer', 'slime', { url: './hammer.glb', authored: false });
  for (const spec of [conformanceStage(hero), conformanceStage(), survival]) {
    const wire = encodeStage(spec);
    conforms(wire, 'Stage', 'Stage');
    assert.deepEqual(decodeStage(carried(wire)), carried(spec));
  }
  const model = encodeStage(conformanceStage(hero)).models[0];
  assert.equal(model.everyTake, false);
  assert.deepEqual(model.takes, ['idle', 'Animation', 'fall']);
  assert.deepEqual(model.aliases, [
    { name: 'death', take: 'fall' },
    { name: 'run', take: 'Animation' },
  ]);
  assert.equal(model.finishKey, 'hero');
});

test('fog, a larger shadow box, model instances and moving statics cross the bridge', () => {
  const plain = conformanceStage(hero);
  const [model] = plain.models;
  const spec = {
    ...plain,
    environment: {
      ...plain.environment,
      shadow: {
        min: { x: -8, y: 0, z: -8 },
        max: { x: 8, y: 6, z: 8 },
        mapSize: 1024,
        frustumPadding: 1,
        depthBias: 0.001,
        normalBias: 0.01,
        darkness: 0.4,
        enhanced: { min: { x: -8, y: 0, z: -8 }, max: { x: 8, y: 30, z: 8 } },
      },
      fog: { color: [0.5, 0.75, 0.25], start: 40, end: 120 },
    },
    models: [{ ...model, instances: 2 }],
    statics: [
      {
        kind: 'ground',
        id: 'road',
        size: 14,
        length: 220,
        y: 0,
        subdivisions: 1,
        color: '#beb6a1',
        receiveShadows: false,
      },
      {
        kind: 'instances',
        id: 'rails',
        mesh: 'box',
        color: '#989386',
        items: [{ position: { x: 7, y: 0.3, z: 0 }, yaw: 0, size: { x: 0.35, y: 0.3, z: 3.5 } }],
      },
    ],
  };
  const wire = encodeStage(spec);
  conforms(wire, 'Stage', 'Stage');
  assert.deepEqual(decodeStage(carried(wire)), carried(spec));
  // A stage without them says so, and they come back absent.
  const bare = encodeStage(plain);
  assert.throws(() => decodeStage({ ...bare, version: '0.3' }), /Expected engine contract/);
  assert.equal(bare.environment.fog.enabled, false);
  assert.equal(bare.models[0].instances, 1);
  assert.equal(decodeStage(bare).environment.fog, undefined);
  // A 1.0 sender from before environment probes has neither optional value.
  const oldEnvironment = { ...bare.environment };
  delete oldEnvironment.probeUrl;
  delete oldEnvironment.probeIntensity;
  assert.deepEqual(decodeStage({ ...bare, environment: oldEnvironment }), decodeStage(bare));

  const models = encodeModels(spec.models);
  conforms(models, 'Models', 'Models');
  assert.deepEqual(decodeModels(carried(models)), carried(spec.models));

  const frame = {
    ...conformanceFrame(hero),
    statics: [{ id: 'road', offset: { x: 0, y: 0, z: 3.5 } }],
    fog: { start: 44, end: 124 },
  };
  const sent = encodeFrame(frame);
  conforms(sent, 'Frame', 'Frame');
  const back = decodeFrame(carried(sent));
  assert.deepEqual(back.fog, frame.fog);
  assert.deepEqual(back.statics, frame.statics);
  const still = decodeFrame(encodeFrame(conformanceFrame(hero)));
  assert.equal(still.fog, undefined);
  assert.equal(still.statics, undefined);
});

test('options, reports and greetings cross the bridge', () => {
  const options = {
    shadows: 'near',
    postProcessing: false,
    antialiasing: true,
    grading: 'weak',
    rimLight: true,
    surfaceRelief: 'medium',
    characterFinish: 'off',
    metals: 'polished',
    pixelRatio: 1.5,
    fpsLimit: null,
    api: 'webgl',
    reducedMotion: false,
    capture: true,
    debug: 'ground',
  };
  conforms(encodeOptions(options), 'Options', 'Options');
  assert.deepEqual(decodeOptions(carried(encodeOptions(options))), options);
  assert.equal(decodeOptions(encodeOptions({ ...options, fpsLimit: 30 })).fpsLimit, 30);
  const report = {
    models: {
      hero: {
        clips: [{ name: 'idle', seconds: 1.5 }],
        box: { foot: 0, head: 1.8, halfWidth: 0.4, halfDepth: 0.3 },
      },
    },
  };
  conforms(encodeReport(report), 'Report', 'Report');
  assert.deepEqual(decodeReport(carried(encodeReport(report))), report);
  const hello = {
    version: ENGINE_CONTRACT_VERSION,
    finishes: [],
    assets: ['hammer', 'slime'],
    poseLayers: true,
    features: ['shadows', 'grading', 'unknown'],
    apis: ['webgpu'],
  };
  conforms(hello, 'Hello', 'Hello');
  assert.throws(() => decodeHello({ ...hello, version: '0.3' }), /Expected engine contract/);
  assert.deepEqual(decodeHello(hello), {
    finishes: [],
    poseLayers: true,
    features: ['shadows', 'grading'],
    apis: ['webgpu'],
  });
});

test('the C# contract in the Unity project is the one the schema generates', async () => {
  const written = readFileSync(unityContractFile, 'utf8').replaceAll('\r\n', '\n');
  assert.equal(
    written,
    await currentUnityContract(),
    'Run: node --experimental-strip-types tools/engine/unity-contract.mjs',
  );
  for (const name of Object.keys(wireSchema))
    assert.match(written, new RegExp(`public (sealed class|struct) ${name}\\b`));
});

test('the C++ contract in the Unreal plugin is the one the schema generates', async () => {
  assert.deepEqual(
    await staleUnrealContract(),
    [],
    'Run: node --experimental-strip-types tools/engine/unreal-contract.mjs',
  );
  const structs = readFileSync(unrealContractFiles['StageContract.h'], 'utf8');
  const json = readFileSync(unrealContractFiles['StageContractJson.h'], 'utf8');
  for (const name of Object.keys(wireSchema)) {
    assert.match(structs, new RegExp(`^struct ${name}\\r?$`, 'm'));
    assert.match(
      json,
      new RegExp(`^inline void ReadValue\\(const Json::Value& value, ${name}& out\\)`, 'm'),
    );
  }
  for (const message of wireMessages)
    assert.match(
      json,
      new RegExp(`^inline bool Decode\\(const std::string& text, ${message}& out`, 'm'),
    );
});

test('a label crosses with its lines of coloured words and its outline', () => {
  const label = {
    kind: 'label',
    anchor: { x: 1, y: 3.1, z: -2 },
    size: 0.285,
    lines: [
      [
        { text: 'Stunned', color: '#ffc457' },
        { text: 'Burning', color: '#ff955c' },
      ],
      [{ text: 'Slowed', color: '#86baff' }],
    ],
    outline: '#211d26',
  };
  const wire = encodeFrame({ ...conformanceFrame(), draws: [label] });
  conforms(wire, 'Frame', 'Frame');
  assert.deepEqual(
    wire.labels[0].spans.map(({ line }) => line),
    [0, 0, 1],
  );
  assert.deepEqual(decodeFrame(carried(wire)).draws, [label]);
  const plain = { ...label };
  delete plain.outline;
  const sent = encodeFrame({ ...conformanceFrame(), draws: [plain] });
  assert.equal(sent.labels[0].outline, '');
  assert.deepEqual(decodeFrame(carried(sent)).draws, [plain]);
});

test('parts a model lets frames aim, and the aims of a node, cross the bridge', () => {
  const turret = {
    id: 'turret',
    url: './turret.glb',
    asset: 'turret',
    scale: 1,
    keepOrigin: true,
    aims: { gun: 'Turret_Gun(?:\\.|$)' },
  };
  const models = encodeModels([turret]);
  conforms(models, 'Models', 'Models');
  assert.deepEqual(models.models[0].aims, [{ name: 'gun', pattern: 'Turret_Gun(?:\\.|$)' }]);
  assert.deepEqual(decodeModels(carried(models)), [turret]);
  const node = {
    id: 4000,
    model: 'turret',
    visible: true,
    position: { x: 1, y: 0, z: 2 },
    yaw: 0,
    aims: [{ part: 'gun', target: { x: 3, y: 1.5, z: 6 } }],
  };
  const wire = encodeFrame({ ...conformanceFrame(), nodes: [node], draws: [] });
  conforms(wire, 'Frame', 'Frame');
  assert.deepEqual(decodeFrame(carried(wire)).nodes, [node]);
  const still = { ...node };
  delete still.aims;
  const sent = encodeFrame({ ...conformanceFrame(), nodes: [still], draws: [] });
  assert.deepEqual(sent.nodes[0].aims, []);
  assert.deepEqual(decodeFrame(carried(sent)).nodes, [still]);
});

test('parts a model carries on its bones, its painted surfaces and a scaled node cross the bridge', () => {
  const hero = {
    id: 'hero',
    url: './rend.glb',
    asset: 'rend',
    scale: 1,
    parts: [
      {
        bone: 'handslot.r',
        shape: 'cone',
        center: { x: 0, y: 0.6, z: 0 },
        size: { x: 0.05, y: 1, z: 0.02 },
        yaw: 0,
        pitch: 0.1,
        roll: 0.2,
        color: '#c8d2dc',
        glow: 0.1,
        metal: { specular: '#bfdbf0', power: 48 },
      },
      {
        bone: 'handslot.l',
        shape: 'box',
        center: { x: 0, y: 0, z: 0 },
        size: { x: 0.3, y: 0.3, z: 0.05 },
        yaw: 0,
        color: '#7a5230',
      },
    ],
    paints: [{ mesh: '_(?:Cape|Cloak)$', color: '#a64028', glow: 0.12 }],
  };
  const models = encodeModels([hero]);
  conforms(models, 'Models', 'Models');
  // A matte part crosses without a specular colour, and an untilted one with no turn.
  assert.equal(models.models[0].parts[1].specular, '');
  assert.equal(models.models[0].parts[1].pitch, 0);
  assert.deepEqual(decodeModels(carried(models)), [hero]);
  const node = {
    id: 0,
    model: 'hero',
    visible: true,
    position: { x: 0, y: 0, z: 0 },
    yaw: 0,
    scale: 1.5,
  };
  const wire = encodeFrame({ ...conformanceFrame(), nodes: [node], draws: [] });
  conforms(wire, 'Frame', 'Frame');
  assert.deepEqual(decodeFrame(carried(wire)).nodes, [node]);
  const unscaled = { ...node };
  delete unscaled.scale;
  const sent = encodeFrame({ ...conformanceFrame(), nodes: [unscaled], draws: [] });
  assert.equal(sent.nodes[0].scale, 1);
  assert.deepEqual(decodeFrame(carried(sent)).nodes, [unscaled]);
});
