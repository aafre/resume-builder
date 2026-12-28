import { lazy, type ComponentType } from 'react';

type Module = { default: ComponentType };

/**
 * `lazy()` plus `preload()`. Once preloaded, the component resolves in the same
 * render instead of suspending.
 *
 * Hydration needs that: if any context above a prerendered Suspense boundary
 * updates while its chunk is still loading (auth does, on every visit), React
 * drops the prerendered HTML and shows the fallback.
 */
export function lazyRoute(load: () => Promise<Module>) {
  let loaded: Module | undefined;
  const Route = lazy(() =>
    loaded
      ? ({ then: (resolve: (m: Module) => void) => resolve(loaded!) } as unknown as Promise<Module>)
      : load()
  );
  return Object.assign(Route, {
    preload: async () => {
      loaded = await load();
    },
  });
}
