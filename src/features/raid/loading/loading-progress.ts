export type LoadingStep = 'arena' | 'rules' | 'runners' | 'effects' | 'sounds';

export interface LoadingProgress {
  /** From 0 to 1. */
  readonly fraction: number;
  /** The first step still loading, in the order the screen names them. */
  readonly step: LoadingStep | 'done';
  readonly runners: { readonly count: number; readonly total: number };
}

/**
 * How much of the wait each step is. Timing a training entry put most of it in the arena's models
 * and textures; the effects that compile after the runners come next.
 */
const stepWeights: Readonly<Record<LoadingStep, number>> = {
  arena: 55,
  rules: 5,
  runners: 20,
  effects: 15,
  sounds: 5,
};
const steps = Object.keys(stepWeights) as LoadingStep[];
const totalWeight = steps.reduce((sum, step) => sum + stepWeights[step], 0);

/**
 * Count the steps of a match entry as they finish. The steps run side by side, so the fraction
 * only moves when one ends, and each runner model counts as its share of the runner step.
 */
export function createLoadingProgress(
  runnerTotal: number,
  report: (progress: LoadingProgress) => void,
) {
  const done = new Set<LoadingStep>(runnerTotal > 0 ? [] : ['runners']);
  let runners = 0;
  let complete = false;
  function emit() {
    let weight = 0;
    for (const step of steps)
      if (done.has(step)) weight += stepWeights[step];
      else if (step === 'runners') weight += (stepWeights.runners * runners) / runnerTotal;
    report({
      fraction: complete ? 1 : weight / totalWeight,
      step: complete ? 'done' : (steps.find((step) => !done.has(step)) ?? 'done'),
      runners: { count: runners, total: runnerTotal },
    });
  }
  function finish(step: LoadingStep) {
    if (done.has(step)) return;
    done.add(step);
    emit();
  }
  return {
    start: emit,
    finish,
    /** Finish `step` when `work` settles successfully, and pass its value on. */
    track<T>(step: LoadingStep, work: T | Promise<T>) {
      return Promise.resolve(work).then((value) => {
        finish(step);
        return value;
      });
    },
    runnerReady() {
      if (runners >= runnerTotal) return;
      runners++;
      if (runners === runnerTotal) done.add('runners');
      emit();
    },
    /** The entry is ready, even when a guest stopped waiting for a slow model. */
    complete() {
      if (complete) return;
      complete = true;
      emit();
    },
  };
}
