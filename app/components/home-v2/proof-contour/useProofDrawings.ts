import { useRef, useState } from 'react';

export function useProofDrawings() {
  const [drawings, setDrawings] = useState<typeof import('../ProofDrawings').drawings | 'failed' | null>(null);
  const requested = useRef(false);
  // All entry points, including the tour, go through showNode. Scrolling past the sheet needs no drawings.
  function loadDrawings() {
    if (requested.current) return;
    requested.current = true;
    void import('../ProofDrawings').then(
      (module) => setDrawings(module.drawings),
      () => setDrawings('failed'),
    );
  }

  return { drawings, loadDrawings };
}
