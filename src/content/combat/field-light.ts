/**
 * The light a field spreads over its ground when its skill brings none of its own
 * (`fieldLight`): the field's body, so as bright as any body (docs/architecture/FX.md, 값과 색),
 * swelling between the two values with the field's pulse and reaching out to its edge at the
 * height of it. It is a light on the ground under the combatants, added to what is there; it
 * never covers a runner or a health bar.
 */
export const defaultFieldLight = {
  opacity: [0.6, 0.9],
  widthInRadii: [1.75, 2],
} as const;
