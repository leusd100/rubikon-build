import { useEffect, useState } from 'react';

type FrameModule = typeof import('./ConfiguratorFrameView');
let pending: Promise<FrameModule | 'failed'> | undefined;

// Share the tab's warm-up with keyboard navigation and direct selection.
function loadFrameView() {
  pending ??= import('./ConfiguratorFrameView').catch(() => 'failed' as const);
  return pending;
}

export function warmFrameView() {
  void loadFrameView();
}

export function useFrameView(active: boolean) {
  const [view, setView] = useState<FrameModule | 'failed' | null>(null);
  useEffect(() => {
    if (active && !view) void loadFrameView().then(setView);
  }, [active, view]);
  return view;
}
