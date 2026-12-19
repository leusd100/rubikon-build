import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

export function useProofDrawings(stageRef: RefObject<HTMLDivElement | null>) {
  const [drawings, setDrawings] = useState<typeof import('../ProofDrawings').drawings | 'failed' | null>(null);
  const requested = useRef(false);
  const loadDrawings = useCallback(() => {
    if (requested.current) return;
    requested.current = true;
    void import('../ProofDrawings').then(
      (module) => setDrawings(module.drawings),
      () => setDrawings('failed'),
    );
  }, []);

  // Start before the controls scroll into view. Direct navigation or keyboard activation
  // can beat the observer, so showNode also starts the same request.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      loadDrawings();
    }, { rootMargin: '320px 0px' });
    observer.observe(stage);
    return () => observer.disconnect();
  }, [stageRef, loadDrawings]);

  return { drawings, loadDrawings };
}
