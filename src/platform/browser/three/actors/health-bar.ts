import { CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace } from 'three';
import type { CombatVitals } from '../../../../presentation/combat/health-display.ts';
import { healthMeterPainter } from '../../../../ui/combat-health-meter.ts';

export function createCombatHealthBar(
  document: Document,
  width: number,
  height: number,
  signal: AbortSignal,
) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 32;
  const paint = healthMeterPainter(canvas.getContext('2d')!, canvas.width, canvas.height);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const sprite = new Sprite(new SpriteMaterial({ map: texture, depthWrite: false }));
  sprite.scale.set(width, height, 1);
  signal.addEventListener(
    'abort',
    () => {
      texture.dispose();
      sprite.material.dispose();
    },
    { once: true },
  );
  return {
    sprite,
    draw(vitals: CombatVitals, ally: boolean) {
      sprite.visible = vitals.hp > 0;
      if (sprite.visible && paint(vitals, ally)) texture.needsUpdate = true;
    },
  };
}
