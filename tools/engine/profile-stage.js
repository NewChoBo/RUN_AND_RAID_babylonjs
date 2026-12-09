/** Runs in the page on its real animation clock, before the fixed-clock screenshot pass. */
export async function profileStage(
  timeline,
  scripted = globalThis.scripted,
  gl = globalThis.captureContext,
) {
  const timer = gl?.createQuery && gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const nextFrame = () => new Promise((resolve) => globalThis.requestAnimationFrame(resolve));
  const pending = [];
  const gpu = [];
  const frames = [];
  let disjoint = 0;
  function collect() {
    if (!timer) return;
    if (gl.getParameter(timer.GPU_DISJOINT_EXT)) {
      disjoint++;
      for (const q of pending.splice(0)) gl.deleteQuery(q);
      return;
    }
    while (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = pending.shift();
      gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
      gl.deleteQuery(q);
    }
  }
  for (let i = 0; i < 60; i++) {
    await nextFrame();
    scripted.redraw();
  }
  let previous = await nextFrame();
  for (const { ticks, move, aim, cast } of timeline) {
    for (let i = 0; i < ticks; i++) {
      collect();
      const q = timer && gl.createQuery();
      if (q) gl.beginQuery(timer.TIME_ELAPSED_EXT, q);
      scripted.step({ move, aim, cast: i === 0 ? cast : undefined });
      if (q) {
        gl.endQuery(timer.TIME_ELAPSED_EXT);
        pending.push(q);
      }
      const now = await nextFrame();
      frames.push(now - previous);
      previous = now;
    }
  }
  for (let i = 0; pending.length && i < 60; i++) {
    await nextFrame();
    collect();
  }
  for (const q of pending) gl.deleteQuery(q);
  function summary(values) {
    if (!values.length) return null;
    values.sort((a, b) => a - b);
    const percentile = (p) => values[Math.ceil(values.length * p) - 1];
    return {
      samples: values.length,
      p50: percentile(0.5),
      p95: percentile(0.95),
      p99: percentile(0.99),
    };
  }
  return { frameMs: summary(frames), gpuMs: summary(gpu), timerAvailable: !!timer, disjoint };
}
