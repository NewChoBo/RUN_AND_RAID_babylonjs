import type { AssetReport, ModelReport } from '@run-and-raid/engine-core/contract/report.ts';
import type { ModelSpec } from '@run-and-raid/engine-core/contract/stage.ts';

/**
 * Models a stage loads only once a frame needs them. A model on its way or that could not load is
 * not asked for again, unless it is wanted with more instances than before.
 */
export function createLazyModels(prepare: (models: readonly ModelSpec[]) => Promise<AssetReport>) {
  const asked = new Map<string, number>();
  const loaded = new Map<string, ModelReport>();
  return {
    want(specs: readonly ModelSpec[]) {
      for (const spec of specs) {
        const instances = spec.instances ?? 1;
        if ((asked.get(spec.id) ?? 0) >= instances) continue;
        asked.set(spec.id, instances);
        void prepare([spec]).then(
          (report) => {
            const model = report.models[spec.id];
            if (model) loaded.set(spec.id, model);
          },
          () => {},
        );
      }
    },
    model: (id: string) => loaded.get(id),
  };
}
