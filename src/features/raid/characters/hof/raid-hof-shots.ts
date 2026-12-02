import { Mesh, MeshBuilder, Vector3, type Scene, type StandardMaterial } from '@babylonjs/core';
import type { HofTurretShot } from '#game/heroes/hof/hof-turret-view.ts';
import { createFlightLights } from '../../../../platform/babylon/raid/effects/raid-flight-lights.ts';
import { raidLightMaterial } from '../../../../platform/babylon/raid/effects/raid-light-sprite.ts';
import { raidMaterial } from '../../../../platform/babylon/raid/effects/raid-material.ts';

function light(scene: Scene, name: string, color: string) {
  const ink = raidMaterial(scene, name, color, 1);
  ink.disableLighting = true;
  return ink;
}

/** Align the mesh's local +Y axis to the segment rather than to the camera. */
function line(mesh: Mesh, from: Vector3, to: Vector3, width: number) {
  const dx = to.x - from.x,
    dy = to.y - from.y,
    dz = to.z - from.z;
  Vector3.CenterToRef(from, to, mesh.position);
  mesh.rotation.set(Math.atan2(Math.hypot(dx, dz), dy), Math.atan2(dx, dz), 0);
  mesh.scaling.set(width, Math.hypot(dx, dy, dz), width);
}

function tube(scene: Scene, name: string, ink: StandardMaterial) {
  const mesh = MeshBuilder.CreateCylinder(name, { height: 1, diameter: 1, tessellation: 6 }, scene);
  mesh.material = ink;
  mesh.isPickable = false;
  mesh.setEnabled(false);
  return mesh;
}

export function createHofShotEffects(scene: Scene) {
  const lights = createFlightLights(scene, 'Hof turret flight light');
  const yellow = light(scene, 'Hof shell gold', '#ffe78a');
  const frost = raidMaterial(scene, 'Hof frost crystal', '#8ee6ff', 0.52);
  frost.specularColor.set(0.9, 1, 1);
  const mist = light(scene, 'Hof frost dust', '#c6f4ff');
  mist.alpha = 0.36;
  mist.disableDepthWrite = true;
  const orange = light(scene, 'Hof current corona', '#ff651a');
  orange.alpha = 0.52;
  orange.disableDepthWrite = true;
  const white = light(scene, 'Hof current filament', '#fff1d1');
  const spark = light(scene, 'Hof muzzle light', '#fff5af');
  const guns: Mesh[] = [],
    ice: { shard: Mesh; dust: Mesh }[] = [],
    flashes: Mesh[] = [];
  const beams: { core: Mesh; glow: Mesh; contact: Mesh }[] = [];
  const origins = new WeakMap<HofTurretShot, Vector3>();
  const to = Vector3.Zero(),
    leading = Vector3.Zero(),
    trailing = Vector3.Zero();
  let nGun = 0,
    nIce = 0,
    nBeam = 0,
    nFlash = 0;
  let clock = 0,
    reducedMotion = false;
  return {
    begin(tick = 0, reduce = false) {
      clock = tick;
      reducedMotion = reduce;
      nGun = nIce = nBeam = nFlash = 0;
    },
    beam(from: Vector3, target: Vector3, overload: boolean) {
      let beam = beams[nBeam++];
      if (!beam) {
        const contact = MeshBuilder.CreateIcoSphere(
          'Hof current contact',
          { radius: 1, subdivisions: 1 },
          scene,
        );
        contact.material = white;
        contact.isPickable = false;
        beam = beams[nBeam - 1] = {
          core: tube(scene, 'Hof current beam', white),
          glow: tube(scene, 'Hof current glow', orange),
          contact,
        };
      }
      beam.core.setEnabled(true);
      beam.glow.setEnabled(true);
      beam.contact.setEnabled(true);
      beam.contact.position.copyFrom(target);
      beam.contact.scaling.setAll(overload ? 0.15 : 0.072);
      line(beam.core, from, target, overload ? 0.058 : 0.043);
      const wave = reducedMotion ? 0 : Math.sin(clock * 0.36);
      line(beam.glow, from, target, (overload ? 0.15 : 0.102) * (1 + 0.09 * wave));
      // Keep the observed straight beam. A moving highlight follows the live barrel-to-target line.
      if (!reducedMotion) {
        const phase = (((clock % 16) + 16) % 16) / 16;
        Vector3.LerpToRef(from, target, phase, leading);
        lights.draw(
          leading.x,
          leading.y,
          leading.z,
          overload ? 0.76 : 0.58,
          0.55 * Math.sin(Math.PI * phase),
          raidLightMaterial(scene, '#ffad49'),
        );
      }
    },
    shot(shot: HofTurretShot, age: number, origin: () => Vector3) {
      const flight = shot.impactTick - shot.tick;
      if (age < 0 || age >= Math.max(5, flight) || clock >= (shot.cancelledAt ?? Infinity)) return;
      let from = origins.get(shot);
      if (!from) {
        from = origin();
        origins.set(shot, from);
      }
      to.set(shot.x, shot.toY, shot.z);
      if (age < 2.4) {
        const flash = (flashes[nFlash++] ??= MeshBuilder.CreateIcoSphere(
          'Hof muzzle flash',
          { radius: 1, subdivisions: 1 },
          scene,
        ));
        flash.isPickable = false;
        flash.setEnabled(true);
        flash.material = shot.slot === 1 ? frost : spark;
        flash.position.copyFrom(from);
        flash.scaling.setAll((shot.slot === 0 ? 0.24 : 0.15) * (1 - age / 2.4));
      }
      if (shot.slot === 2) return;
      const distance = Vector3.Distance(from, to);
      if (distance < 0.01) return;
      const duration = flight || Math.max(2, Math.min(5, distance / 2.8));
      if (age >= duration) return;
      const travel = age / duration;
      Vector3.LerpToRef(from, to, travel, leading);
      if (shot.slot === 0) {
        const tracer = (guns[nGun++] ??= MeshBuilder.CreateSphere(
          'Hof gun tracer',
          { diameter: 1, segments: 6 },
          scene,
        ));
        tracer.isPickable = false;
        tracer.material = yellow;
        tracer.setEnabled(true);
        Vector3.LerpToRef(from, to, Math.max(0, travel - 0.9 / distance), trailing);
        line(tracer, trailing, leading, 0.075);
      } else {
        let item = ice[nIce++];
        if (!item) {
          const shard = MeshBuilder.CreateIcoSphere(
            'Hof ice shard',
            { radius: 0.24, subdivisions: 1, flat: true },
            scene,
          );
          shard.material = frost;
          const grains = Array.from({ length: 4 }, (_, i) => {
            const grain = MeshBuilder.CreateIcoSphere(
              'frost grain',
              { radius: 0.074 - 0.011 * i, subdivisions: 1 },
              scene,
            );
            grain.position.set(
              0.055 * Math.sin(i * 2.4),
              0.045 * Math.cos(i * 2.4),
              -0.23 - 0.15 * i,
            );
            return grain;
          });
          const dust = Mesh.MergeMeshes(grains, true)!;
          dust.name = 'Hof frost dust';
          dust.material = mist;
          shard.isPickable = dust.isPickable = false;
          item = ice[nIce - 1] = { shard, dust };
        }
        const { shard, dust } = item;
        shard.setEnabled(true);
        shard.position.copyFrom(leading);
        const turn = reducedMotion ? 0 : travel;
        shard.rotation.set(0.38 + turn * 2.4, 0.2 + turn * 3.2, 0.13);
        lights.draw(
          leading.x,
          leading.y,
          leading.z,
          0.92 + 0.1 * Math.sin(turn * Math.PI * 2),
          0.66,
          raidLightMaterial(scene, '#8ae4ff', 'glint'),
        );
        dust.setEnabled(true);
        dust.position.copyFrom(leading);
        to.subtractToRef(from, trailing);
        dust.setDirection(trailing);
        dust.scaling.setAll(Math.min(1, travel * distance));
      }
    },
    end() {
      lights.end();
      for (let i = nGun; i < guns.length; i++) guns[i]!.setEnabled(false);
      for (let i = nIce; i < ice.length; i++) {
        ice[i]!.shard.setEnabled(false);
        ice[i]!.dust.setEnabled(false);
      }
      for (let i = nFlash; i < flashes.length; i++) flashes[i]!.setEnabled(false);
      for (let i = nBeam; i < beams.length; i++) {
        beams[i]!.core.setEnabled(false);
        beams[i]!.glow.setEnabled(false);
        beams[i]!.contact.setEnabled(false);
      }
    },
  };
}
