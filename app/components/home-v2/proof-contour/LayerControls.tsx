import type { CSSProperties, ReactNode } from 'react';
import { queueProofEvent } from '../../../lib/proofAnalytics';
import { LAYERS, LAYER_ORDER, type Layer, dataFlag } from './layers';

/** Each load's way, link by link, in its own words, each word lit with its part of the drawing (n: ProofFrame's --n) —
 *  in the legend under the layers, not on the frame: on a laptop's crop the frame has no free room for it (review, 04.10) */
const CHAINS: Record<Exclude<Layer, 'frame'>, readonly (readonly [string, number])[]> = {
  load: [['Сніг', 0], ['покрівля', 1], ['прогони', 2], ['ферма', 3], ['стіни й колони', 4], ['фундаменти', 5], ['ґрунт', 6]],
  wind: [['Вітер', 0], ['стіна', 2], ['ферма', 3], ['стіна й колона', 4], ['фундаменти', 5], ['ґрунт', 6]],
};

const legendLine = <svg viewBox="0 0 28 4" aria-hidden="true" focusable="false"><path d="M2 2H26" /></svg>;

type LayerProps = Readonly<{
  layer: Layer;
  ready: boolean;
  choose: (name: Layer) => void;
  loadRun: number;
  windRun: number;
  stepOn: number | null;
  toggleStep: (n: number) => void;
  setStepPeek: (n: number | null) => void;
  children: ReactNode;
}>;

export function LayerControls({ layer, ready, choose, loadRun, windRun, stepOn, toggleStep, setStepPeek, children }: LayerProps) {
  // A layer's place in the legend: «Каркас»'s five nodes; a load's way, link by link
  const legendSet = (name: Layer) => {
    // «Каркас»'s own row: its five nodes, named, at once (owner, 09.10: «Детальніше» hid them, and the letters on the
    // scheme were found by chance); the draughtsman's key gave it its place
    if (name === 'frame') return children;
    // A load's legend is its way: its tint's key, then each link lit as the drawing reaches it (replayed with it on
    // every press)
    return (
      <span className="hv2-contour-legend-chain" data-load={name} key={name === 'load' ? loadRun : windRun}>
        <span data-key={name}>{legendLine}</span>
        {CHAINS[name].map(([word, n]) => (
          <button
            key={word}
            type="button"
            className="hv2-chain-step"
            disabled={!ready}
            style={{ '--n': n } as CSSProperties}
            aria-pressed={layer === name && stepOn === n}
            onClick={() => toggleStep(n)}
            onPointerEnter={() => setStepPeek(n)}
            onPointerLeave={() => setStepPeek(null)}
            onFocus={() => setStepPeek(n)}
            onBlur={() => setStepPeek(null)}
          >
            {word}
          </button>
        ))}
      </span>
    );
  };

  return (
    <>
      <fieldset className="hv2-contour-layers" aria-label="Що показати праворуч">
        {LAYER_ORDER.map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={layer === name}
            disabled={!ready}
            onClick={() => {
              choose(name);
              queueProofEvent('layer', name);
            }}
          >
            {LAYERS[name].button}
          </button>
        ))}
      </fieldset>
      <span className="hv2-contour-legend">
        {LAYER_ORDER.map((name) => (
          <span key={name} className="hv2-contour-legend-set" data-layer={name} data-on={dataFlag(name === layer)}>
            {legendSet(name)}
          </span>
        ))}
      </span>
    </>
  );
}
