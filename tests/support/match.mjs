/** Step `match` one tick at a time, `ticks` times. */
export function advance(match, ticks) {
  for (let i = 0; i < ticks; i++) match.step();
}

/** Step `match` one tick at a time until its tick reaches `tick`. */
export function advanceTo(match, tick) {
  while (match.tick < tick) match.step();
}
