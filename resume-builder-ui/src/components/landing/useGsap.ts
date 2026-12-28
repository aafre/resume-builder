import { useEffect, useRef } from 'react';

export type Gsap = typeof import('gsap')['gsap'];

/**
 * Loads GSAP shortly before the returned ref scrolls into view, runs `setup` once and undoes
 * all of it on unmount. The markup must be the finished state: that is what reduced motion,
 * a failed download and the prerendered page get. The prerenderer never scrolls, so this must
 * stay lazy, or start states end up in the saved HTML.
 */
export function useGsap<T extends HTMLElement = HTMLDivElement>(setup: (gsap: Gsap, root: T) => void | (() => void), onFail?: () => void) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    let gone = false;
    let undo = () => {};
    const near = new IntersectionObserver(async ([entry]) => {
      if (!entry.isIntersecting) return;
      near.disconnect();
      try {
        const [{ gsap }, { ScrollTrigger }] = await Promise.all([import('gsap'), import('gsap/ScrollTrigger')]);
        if (gone) return;
        gsap.registerPlugin(ScrollTrigger);
        const mm = gsap.matchMedia();
        mm.add('(prefers-reduced-motion: no-preference)', () => setup(gsap, el), el);
        // Ads and sections above change height after load, which moves the triggers. A change
        // further down does not, and a refresh then would interrupt the scrubbing.
        const place = () => Math.round(el.getBoundingClientRect().top + window.scrollY);
        let at = place();
        const resized = new ResizeObserver(() => {
          if (place() === at) return;
          at = place();
          ScrollTrigger.refresh();
        });
        resized.observe(document.getElementById('root') ?? document.body);
        undo = () => { resized.disconnect(); mm.revert(); };
      } catch {
        onFail?.();
      }
    }, { rootMargin: '300px 0px' });
    near.observe(el);
    return () => { gone = true; near.disconnect(); undo(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per mount
  }, []);
  return ref;
}
