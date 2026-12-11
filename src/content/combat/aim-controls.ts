// Cursor and gesture distances use CSS pixels. Direction travel is relative to the stick width.
export const AIM_CONTROLS = {
  /** How far from the cursor a body is still picked: the radius of the aim circle drawn there. */
  targetRadiusPx: 32,
  skillDragThresholdPx: 12,
  directionDeadZone: 0.07,
  directionThumbTravel: 0.33,
  /**
   * Drag aim, where the skill button is the stick. Distances are shares of the button's width,
   * measured from where the thumb first touched it. A release that never left the dead zone is a
   * tap; one that came back into it cancels the aim.
   */
  dragAimDeadZone: 0.22,
  dragAimTravel: 0.75,
  /** How far to either side of the stick's direction a target skill looks for its target. */
  dragTargetConeDegrees: 45,
} as const;
