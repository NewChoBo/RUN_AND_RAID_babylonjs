import { HeroPractice } from '../../src/game/survivors/hero-practice.ts';
import { survivalEngine } from '../../src/platform/browser/rendering/battle-renderer.ts';
import { perspectiveViewport } from '@run-and-raid/engine-core/runtime/viewport.ts';
import { encodeFrame, encodeStage } from '@run-and-raid/engine-core/runtime/wire-codec.ts';

/** Observe the editor playtest's real commands, terrain and renderer submissions in a fresh page. */
export async function observeGate(renderer) {
  let practice, first, projection, stage, frame, driverId;
  let moved = false;
  let attacks = 0;
  const blocked = () => practice.terrain.rayBlocked({ x: 0, y: 1, z: -3 }, { x: 0, y: 1, z: 5 });
  const step = HeroPractice.prototype.step;
  HeroPractice.prototype.step = function (input) {
    practice = this;
    first ??= { position: this.position, blocked: blocked() };
    if (input.shoot || input.directBasic || input.skill) attacks++;
    step.call(this, input);
    moved ||=
      Math.hypot(this.position.x - first.position.x, this.position.z - first.position.z) > 0.1;
  };
  const driver = await survivalEngine(renderer).driver();
  const open = driver.open.bind(driver);
  driver.open = async (canvas, ...args) => {
    const target = await open(canvas, ...args);
    driverId = driver.id;
    const load = target.load.bind(target);
    const present = target.present.bind(target);
    let spec;
    target.load = (next) => {
      spec = next;
      stage = encodeStage(spec);
      return load(next);
    };
    target.present = (next) => {
      if (!projection) {
        const viewport = perspectiveViewport(
          () => next.camera,
          spec.lens,
          () => canvas.getBoundingClientRect(),
        );
        projection = viewport.project({ x: 0, y: 1, z: 1 });
        frame = encodeFrame(next);
      }
      present(next);
    };
    return target;
  };
  return {
    wire: () => ({ stage, frame }),
    read: () => ({
      driverId,
      projection,
      first,
      moved,
      attacks,
      tick: practice?.tick,
      position: practice?.position,
      objects: practice?.mapBattleState?.objects,
      destroyed: [...(practice?.mapBattleState?.destroyed ?? [])],
      blocked: practice && blocked(),
    }),
  };
}
