let probe: Promise<boolean> | undefined;

/**
 * Whether this browser offers a WebGPU adapter. Asked once: settings hide WebGPU where it cannot
 * start.
 */
export function webgpuSupported() {
  probe ??= (async () => {
    const gpu = (globalThis.navigator as (Navigator & { gpu?: GPU }) | undefined)?.gpu;
    if (!gpu) return false;
    try {
      return !!(await gpu.requestAdapter());
    } catch {
      return false;
    }
  })();
  return probe;
}
