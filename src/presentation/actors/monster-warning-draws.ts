import type { Draw, Ink } from '@run-and-raid/engine-core/contract/frame.ts';
import { fadeOut, heldFade } from '@run-and-raid/engine-core/runtime/envelope.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { monsterWarningLooks, monsterWarningStyle } from '#content/monsters/monster-warnings.ts';
import type { MonsterWarning } from '#game/monsters/monster-acts.ts';

export interface MonsterWarningScene {
  readonly warnings: readonly MonsterWarning[];
  /** The monsters a mending just gave health to, and when. */
  readonly mended: readonly { readonly slot: number; readonly tick: number }[];
  /** The match's tick with the fraction of the frame. */
  readonly clock: number;
  readonly tickRate: number;
  /** Height of the ground at a point. */
  ground(x: number, z: number): number;
  /** Where the body in `slot` is drawn this frame, and how high its head is above that. */
  bodyAt(slot: number): { readonly position: Vec3; readonly head: number } | undefined;
}

type Line = Extract<MonsterWarning, { shape: 'line' }>;
type Ring = Extract<MonsterWarning, { shape: 'ring' }>;

const style = monsterWarningStyle;
const mix = (from: number, to: number, share: number) => from + (to - from) * share;
/** How far the warning has run toward the moment its act lands, from 0 to 1. */
const charge = (warning: MonsterWarning, clock: number) =>
  Math.max(
    0,
    Math.min(
      1,
      (clock - warning.warnedTick) / Math.max(1, warning.strikeTick - warning.warnedTick),
    ),
  );

/** A circle laid on the ground it crosses, up a ledge and down a cliff. */
function groundRing(
  scene: MonsterWarningScene,
  { x, z }: { x: number; z: number },
  radius: number,
  width: number,
  ink: Ink,
): Draw {
  return {
    kind: 'polyline',
    points: Array.from({ length: 40 }, (_, index) => {
      const angle = (index / 40) * 2 * Math.PI;
      const px = x + Math.sin(angle) * radius;
      const pz = z + Math.cos(angle) * radius;
      return { x: px, y: scene.ground(px, pz) + style.lift, z: pz };
    }),
    closed: true,
    width,
    ink,
  };
}

/** The blow of a burst or a shell: a dome and a flash that spread at once, hold and fade. */
function blowDraws(
  scene: MonsterWarningScene,
  center: { x: number; z: number },
  radius: number,
  seconds: number,
  look: { color: string; core: string },
): Draw[] {
  const floor = scene.ground(center.x, center.z);
  const spread = Math.min(1, seconds / style.blow.spread);
  const fade = heldFade(seconds, style.blow.life);
  const draws: Draw[] = [];
  const trace = fadeOut(seconds / style.scorch.life);
  if (trace > 0)
    draws.push({
      kind: 'disc',
      center: { x: center.x, y: floor + style.lift * 0.5, z: center.z },
      radius: radius * 0.8,
      ink: { color: style.scorch.color, opacity: style.scorch.opacity * trace },
    });
  if (fade <= 0) return draws;
  const size = radius * 2 * mix(0.25, 1, spread);
  draws.push(
    {
      kind: 'shape',
      shape: 'dome',
      center: { x: center.x, y: floor, z: center.z },
      size: { x: size, y: size * 0.55, z: size },
      yaw: 0,
      surface: 'shell',
      ink: { color: look.core, opacity: 0.6 * fade, blend: 'add' },
    },
    // The flash lies on the ground: a standing sprite would be cut off where it meets it.
    {
      kind: 'disc',
      center: { x: center.x, y: floor + style.lift, z: center.z },
      radius: size * 0.65,
      ink: { color: look.color, opacity: 0.85 * fade, pattern: 'burst', blend: 'add' },
    },
    groundRing(scene, center, radius * mix(0.4, 1, spread), style.rim.width * 1.4, {
      color: look.core,
      opacity: fade,
    }),
  );
  return draws;
}

/** A ring mark that fills from its middle as the act nears. */
function markDraws(
  scene: MonsterWarningScene,
  warning: Ring,
  share: number,
  color: string,
): Draw[] {
  const floor = scene.ground(warning.x, warning.z);
  return [
    groundRing(scene, warning, warning.radius, style.rim.width, {
      color,
      opacity: mix(style.rim.from, style.rim.to, share),
    }),
    {
      kind: 'disc',
      center: { x: warning.x, y: floor + style.lift * 0.5, z: warning.z },
      radius: warning.radius * Math.max(0.08, share),
      ink: { color, opacity: mix(style.fill.from, style.fill.to, share) },
    },
  ];
}

/** A charge: the lane it will run, filling from its start, then the streak of the run. */
function chargeDraws(scene: MonsterWarningScene, warning: Line): Draw[] {
  const look = monsterWarningLooks.charge;
  const { from, to, halfWidth } = warning;
  const { clock, tickRate } = scene;
  const length = Math.hypot(to.x - from.x, to.z - from.z) || 1;
  const along = { x: (to.x - from.x) / length, z: (to.z - from.z) / length };
  const side = { x: along.z, z: -along.x };
  const at = (share: number, offset = 0): Vec3 => {
    const x = from.x + along.x * length * share + side.x * offset;
    const z = from.z + along.z * length * share + side.z * offset;
    return { x, y: scene.ground(x, z) + style.lift, z };
  };
  const strip = (end: number, offset: number, width: number, ink: Ink): Draw => ({
    kind: 'polyline',
    points: Array.from({ length: 9 }, (_, index) => at((end * index) / 8, offset)),
    closed: false,
    width,
    ink,
  });
  const share = charge(warning, clock);
  const running = clock >= warning.strikeTick && clock < warning.endTick;
  const after = Math.max(0, clock - warning.endTick) / tickRate;
  const fade = clock < warning.endTick ? 1 : heldFade(after, style.blow.life);
  if (fade <= 0) return [];
  const rim = mix(style.rim.from, style.rim.to, share) * fade;
  const draws: Draw[] = [
    // The whole lane, faint, and the part filled so far.
    strip(1, 0, halfWidth * 2, { color: look.color, opacity: style.fill.from * fade }),
    strip(share, 0, halfWidth * 2, {
      color: look.color,
      opacity: mix(style.fill.from, style.fill.to, share) * fade,
    }),
    strip(1, halfWidth, style.rim.width, { color: look.color, opacity: rim }),
    strip(1, -halfWidth, style.rim.width, { color: look.color, opacity: rim }),
    {
      kind: 'polyline',
      points: [at(1, halfWidth), at(1, -halfWidth)],
      closed: false,
      width: style.rim.width,
      ink: { color: look.color, opacity: rim },
    },
  ];
  // Arrow heads point the way it will run.
  const head = Math.min(halfWidth, length * 0.08);
  for (const mark of style.chevrons)
    draws.push({
      kind: 'polyline',
      points: [
        at(mark - head / length, halfWidth * 0.7),
        at(mark, 0),
        at(mark - head / length, -halfWidth * 0.7),
      ],
      closed: false,
      width: style.rim.width * 1.2,
      ink: { color: look.core, opacity: rim },
    });
  const body = running ? scene.bodyAt(warning.slot)?.position : undefined;
  if (body) {
    // The run itself: a streak of light behind the body.
    const tail = Math.min(3, Math.hypot(body.x - from.x, body.z - from.z));
    draws.push({
      kind: 'beam',
      from: { x: body.x, y: body.y + 0.9, z: body.z },
      to: { x: body.x - along.x * tail, y: body.y + 0.9, z: body.z - along.z * tail },
      width: halfWidth * 1.1,
      ink: { color: look.core, opacity: 0.75, blend: 'add' },
    });
  }
  return draws;
}

/** A lobbed shell: the mark where it will fall, the shell on its arc, then its burst. */
function lobDraws(scene: MonsterWarningScene, warning: Extract<Ring, { act: 'lob' }>): Draw[] {
  const look = monsterWarningLooks.lob;
  const { clock, tickRate } = scene;
  if (clock >= warning.strikeTick)
    return blowDraws(scene, warning, warning.radius, (clock - warning.strikeTick) / tickRate, look);
  const draws = markDraws(scene, warning, charge(warning, clock), look.color);
  const { from, launchTick, strikeTick } = warning;
  const start = scene.ground(from.x, from.z) + style.shell.launchHeight;
  if (clock < launchTick) {
    // The thrower gathers the shell before it leaves.
    const gather = Math.max(0, (clock - warning.warnedTick) / (launchTick - warning.warnedTick));
    draws.push({
      kind: 'sprite',
      center: { x: from.x, y: start, z: from.z },
      width: mix(0.4, 1.3, gather),
      height: mix(0.4, 1.3, gather),
      rotation: 0,
      ink: { color: look.color, opacity: mix(0.35, 0.9, gather), pattern: 'halo', blend: 'add' },
    });
    return draws;
  }
  const arc = (flight: number): Vec3 => {
    const x = mix(from.x, warning.x, flight);
    const z = mix(from.z, warning.z, flight);
    const end = scene.ground(warning.x, warning.z);
    return { x, y: mix(start, end, flight) + style.shell.apex * 4 * flight * (1 - flight), z };
  };
  const flight = (clock - launchTick) / Math.max(1, strikeTick - launchTick);
  const shell = arc(flight);
  const size = style.shell.size;
  const { shadow } = style.shell;
  draws.push(
    // Its shadow runs along the ground under it, so its way to the mark reads from above.
    {
      kind: 'disc',
      center: { x: shell.x, y: scene.ground(shell.x, shell.z) + style.lift, z: shell.z },
      radius: shadow.radius,
      ink: { color: shadow.color, opacity: shadow.opacity },
    },
    {
      kind: 'beam',
      from: arc(Math.max(0, flight - 0.07)),
      to: shell,
      width: size * 0.5,
      ink: { color: look.color, opacity: 0.6, blend: 'add' },
    },
    {
      kind: 'shape',
      shape: 'sphere',
      center: shell,
      size: { x: size, y: size, z: size },
      yaw: 0,
      surface: 'flat',
      ink: { color: style.shell.color, opacity: 1 },
    },
    {
      kind: 'sprite',
      center: shell,
      width: size * 3,
      height: size * 3,
      rotation: 0,
      ink: { color: look.color, opacity: 0.55, pattern: 'halo', blend: 'add' },
    },
  );
  return draws;
}

/** A burst: the ring it will fill, a glow swelling on the body, then the blow. */
function explodeDraws(scene: MonsterWarningScene, warning: Ring): Draw[] {
  const look = monsterWarningLooks.explode;
  const { clock, tickRate } = scene;
  if (clock >= warning.strikeTick)
    return blowDraws(scene, warning, warning.radius, (clock - warning.strikeTick) / tickRate, look);
  const share = charge(warning, clock);
  const body = scene.bodyAt(warning.slot);
  const draws = markDraws(scene, warning, share, look.color);
  // The glow hangs over its head: inside the body it would be hidden.
  if (body)
    draws.push({
      kind: 'sprite',
      center: {
        x: body.position.x,
        y: body.position.y + body.head + style.overhead,
        z: body.position.z,
      },
      width: mix(0.7, 1.8, share),
      height: mix(0.7, 1.8, share),
      rotation: 0,
      ink: { color: look.color, opacity: mix(0.45, 0.95, share), pattern: 'halo', blend: 'add' },
    });
  return draws;
}

/** A mending: a ring that closes outward as the chant ends, then light on those it mends. */
function mendDraws(scene: MonsterWarningScene, warning: Ring): Draw[] {
  const look = monsterWarningLooks.mend;
  const { clock, tickRate } = scene;
  if (clock < warning.strikeTick) {
    const share = charge(warning, clock);
    return [
      groundRing(scene, warning, warning.radius, style.rim.width, {
        color: look.color,
        opacity: mix(style.rim.from, style.rim.to, share) * 0.7,
      }),
      groundRing(scene, warning, warning.radius * Math.max(0.08, share), style.rim.width, {
        color: look.core,
        opacity: mix(style.rim.from, style.rim.to, share),
      }),
    ];
  }
  const seconds = (clock - warning.strikeTick) / tickRate;
  const fade = heldFade(seconds, style.blow.life);
  if (fade <= 0) return [];
  return [
    groundRing(
      scene,
      warning,
      warning.radius * (1 + 0.08 * Math.min(1, seconds / style.blow.life)),
      style.rim.width * 1.4,
      { color: look.core, opacity: fade },
    ),
  ];
}

/**
 * The fuse of the body in `slot` while it is about to burst: how far it has run, from 0 to 1, and
 * for how many seconds.
 */
export function monsterFuse(
  warnings: readonly MonsterWarning[],
  slot: number,
  clock: number,
  tickRate: number,
) {
  for (const warning of warnings)
    if (warning.act === 'explode' && warning.slot === slot && clock < warning.strikeTick)
      return {
        share: charge(warning, clock),
        seconds: Math.max(0, clock - warning.warnedTick) / tickRate,
      };
  return undefined;
}

/**
 * The tint of a body on a fuse: it blinks between its own tint and the fuse's, faster as the
 * burst nears. Still under reduced motion, where the ring alone warns.
 */
export function fuseTint(
  tint: string | undefined,
  fuse: { readonly share: number; readonly seconds: number },
  reducedMotion: boolean,
) {
  if (reducedMotion) return tint;
  const { from, to } = style.fuse.blinksPerSecond;
  // Blinks so far: the rate, rising evenly from `from` to `to`, summed over the fuse until now.
  const blinks = fuse.seconds * (from + ((to - from) * fuse.share) / 2);
  return blinks % 1 < 0.5 ? style.fuse.tint : tint;
}

/**
 * What monsters' acts lay on the field: each warning from the moment it appears, the blow as it
 * lands, and its fading trace. Plain draws, so every renderer shows the same marks.
 */
export function monsterWarningDraws(scene: MonsterWarningScene): Draw[] {
  const draws: Draw[] = [];
  for (const warning of scene.warnings) {
    if (warning.shape === 'line') draws.push(...chargeDraws(scene, warning));
    else if (warning.act === 'lob') draws.push(...lobDraws(scene, warning));
    else if (warning.act === 'explode') draws.push(...explodeDraws(scene, warning));
    else draws.push(...mendDraws(scene, warning));
  }
  const look = monsterWarningLooks.mend;
  for (const { slot, tick } of scene.mended) {
    const body = scene.bodyAt(slot);
    const seconds = (scene.clock - tick) / scene.tickRate;
    const fade = heldFade(seconds, style.blow.life);
    if (!body || fade <= 0) continue;
    // Light rises from over its head.
    const rise = Math.min(1, seconds / style.blow.life) * 0.6;
    const { x, z } = body.position;
    const top = body.position.y + body.head + style.overhead;
    draws.push(
      {
        kind: 'sprite',
        center: { x, y: top + rise, z },
        width: 1.5,
        height: 1.5,
        rotation: 0,
        ink: { color: look.color, opacity: 0.9 * fade, pattern: 'halo', blend: 'add' },
      },
      {
        kind: 'beam',
        from: { x, y: top - style.overhead, z },
        to: { x, y: top + 0.9 + rise, z },
        width: 0.16,
        ink: { color: look.core, opacity: 0.8 * fade, blend: 'add' },
      },
    );
  }
  return draws;
}
