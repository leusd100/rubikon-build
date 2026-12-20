/** Fetch the decoration shortly before its block enters view. The static artwork stays
 * in place during loading and if the optional chunk is unavailable. */
export function deferScene<T>(
  block: HTMLElement,
  load: () => Promise<T>,
  mount: (module: T) => (() => void) | undefined,
) {
  let disposed = false;
  let stop: (() => void) | undefined;
  const observer = new IntersectionObserver((entries) => {
    if (disposed || !entries.at(-1)?.isIntersecting) return;
    observer.disconnect();
    void load().then((module) => {
      if (!disposed && block.isConnected) stop = mount(module);
    }, () => { /* Keep the still picture. */ });
  }, { rootMargin: '640px 0px' });
  observer.observe(block);
  return () => {
    disposed = true;
    observer.disconnect();
    stop?.();
  };
}
