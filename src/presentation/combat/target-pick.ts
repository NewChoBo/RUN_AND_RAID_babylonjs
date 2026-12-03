interface ScreenBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export function createTargetPicker<T>(
  bounds: ScreenBounds,
  cursor: { clientX: number; clientY: number },
  radius: number,
  direct?: T,
) {
  let nearest: T | undefined;
  let best = radius * radius;
  let nearestDepth = Infinity;
  let foundEligible = false;
  return {
    accepts(eligible: boolean) {
      return eligible || (!foundEligible && direct === undefined);
    },
    offer(target: T, eligible: boolean, { left, right, top, bottom }: ScreenBounds, depth: number) {
      if (right < bounds.left || left > bounds.right || bottom < bounds.top || top > bounds.bottom)
        return;
      const dx = Math.max(0, left - cursor.clientX, cursor.clientX - right);
      const dy = Math.max(0, top - cursor.clientY, cursor.clientY - bottom);
      const distance = dx * dx + dy * dy;
      if (distance > radius * radius) return;
      if (
        (eligible && !foundEligible) ||
        distance < best ||
        (distance === best && depth < nearestDepth)
      ) {
        foundEligible = eligible;
        nearest = target;
        best = distance;
        nearestDepth = depth;
      }
    },
    result: (directHit = direct) => (foundEligible ? nearest : (directHit ?? nearest)),
  };
}
