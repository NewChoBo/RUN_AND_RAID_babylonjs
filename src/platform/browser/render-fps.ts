/** Counts intervals between rendered frames. No separate animation loop or timer is needed. */
export class RenderFps {
  private started: number | null = null;
  private intervals = 0;

  reset() {
    this.started = null;
    this.intervals = 0;
  }

  frame(now: number): number | null {
    if (this.started === null) {
      this.started = now;
      return null;
    }
    this.intervals++;
    const elapsed = now - this.started;
    if (elapsed < 1000) return null;
    const fps = Math.round((this.intervals * 1000) / elapsed);
    this.started = now;
    this.intervals = 0;
    return fps;
  }
}
