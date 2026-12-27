import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { PRERENDER_UA } from "../lib/analytics";

const ROLES = [
  ["teacher", "Teacher"],
  ["accountant", "Accountant"],
  ["registered-nurse", "Registered Nurse"],
  ["software-engineer", "Software Engineer"],
  ["project-manager", "Project Manager"],
  ["graphic-designer", "Graphic Designer"],
  ["electrician", "Electrician"],
] as const;
const MID = (ROLES.length - 1) / 2;

/**
 * Seven example resumes that spread from a closed deck into a hand of cards.
 *
 * The closed deck is the markup's own state, so the page paints and works
 * without GSAP, which loads only once the deck is on screen. The prerenderer
 * is skipped because it would bake GSAP's inline styles into the served HTML.
 *
 * Sheets are buttons, not links: /examples/<role> is noindexed, and the
 * homepage should not pass crawl links to it.
 */
export default function HeroFan() {
  const navigate = useNavigate();
  const root = useRef<HTMLDivElement>(null);
  const active = useRef(MID);
  const lift = useRef<((i: number) => void) | null>(null);

  useEffect(() => {
    const el = root.current;
    if (!el || !("IntersectionObserver" in window) || navigator.userAgent.includes(PRERENDER_UA)) return;
    let unmounted = false;
    let revert = () => {};

    const spread = async () => {
      const { gsap } = await import("gsap");
      if (unmounted) return;
      const mm = gsap.matchMedia();
      revert = () => mm.revert();
      mm.add({ wide: "(min-width: 768px)", narrow: "(max-width: 767px)", still: "(prefers-reduced-motion: reduce)" }, (ctx) => {
        const { wide, still } = ctx.conditions!;
        const cards = gsap.utils.toArray<HTMLElement>("[data-card]", el);
        const labels = gsap.utils.toArray<HTMLElement>("[data-label]", el);
        const [step, part, drop, rise, tilt] = wide ? [118, 26, 11, 44, 5] : [54, 14, 8, 26, 5];
        const pose = {
          x: (i: number) => (i - MID) * step + Math.sign(i - active.current) * part,
          y: (i: number) => (i - MID) ** 2 * drop - (i === active.current ? rise : 0),
          rotation: (i: number) => (i - MID) * tilt * (i === active.current ? 0.35 : 1),
          scale: (i: number) => (i === active.current ? 1.07 : 1),
        };
        const settle = (duration: number) => {
          cards.forEach((card, i) => gsap.set(card, { zIndex: 20 - Math.abs(i - active.current) }));
          gsap.to(labels, { autoAlpha: (i: number) => (i === active.current ? 1 : 0), duration: duration / 2, overwrite: true });
        };

        gsap.set(labels, { autoAlpha: 0 }); // they are only `invisible`, so opacity would start at 1 and flash
        settle(still ? 0 : 0.5);
        gsap.to(cards, {
          ...pose,
          duration: still ? 0 : 1,
          ease: "back.out(1.35)",
          stagger: still ? 0 : { each: 0.035, from: "center" },
        });

        lift.current = (i) => {
          if (i === active.current) return;
          active.current = i;
          settle(still ? 0 : 0.5);
          gsap.to(cards, { ...pose, duration: still ? 0 : 0.55, ease: "power3.out", overwrite: true });
        };
        return () => {
          lift.current = null;
          gsap.killTweensOf([...cards, ...labels]);
        };
      });
    };

    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      spread().catch(() => {});
    }, { threshold: 0.2 });
    observer.observe(el);

    return () => {
      unmounted = true;
      observer.disconnect();
      revert();
    };
  }, []);

  return (
    <div ref={root} className="relative h-[240px] md:h-[370px] mt-24 md:mt-32">
      {ROLES.map(([slug, label], i) => (
        <button
          key={slug}
          type="button"
          data-card
          aria-label={`${label} resume example`}
          className={`absolute top-0 left-1/2 w-[150px] -ml-[75px] md:w-[270px] md:-ml-[135px] rounded-xl bg-white border border-black/[0.06] shadow-[0_2px_6px_rgba(0,0,0,0.05),0_14px_40px_rgba(0,0,0,0.12)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text focus-visible:ring-offset-2 ${
            Math.abs(i - MID) === MID ? "hidden md:block" : ""
          }`}
          style={{ zIndex: 20 - Math.abs(i - MID), transform: `rotate(${(i - MID) * 0.8}deg)` }}
          onPointerEnter={(e) => e.pointerType === "mouse" && lift.current?.(i)}
          onFocus={(e) => e.currentTarget.matches(":focus-visible") && lift.current?.(i)}
          onClick={(e) => {
            // Touch has no hover, so the first tap lifts a sheet and the second
            // opens it. Keyboard clicks report detail 0 and open straight away.
            const { pointerType } = e.nativeEvent as PointerEvent;
            if (lift.current && pointerType !== "mouse" && e.detail > 0 && active.current !== i) lift.current(i);
            else navigate(`/examples/${slug}`);
          }}
        >
          <img
            // Must precede src: React sets attributes in order, and a src set
            // first starts the download even for the sheets phones never show.
            // The outer pair is hidden on phones; any other sheet can be the LCP.
            loading={Math.abs(i - MID) === MID ? "lazy" : "eager"}
            src={`/hero/fan/${slug}-400.webp`}
            srcSet={`/hero/fan/${slug}-300.webp 300w, /hero/fan/${slug}-400.webp 400w, /hero/fan/${slug}-540.webp 540w`}
            sizes="(min-width: 768px) 270px, 150px"
            alt=""
            width={400}
            height={566}
            decoding="async"
            className="w-full h-auto rounded-xl"
            // React 18.3 drops the camelCase prop, so the hint must be lowercase.
            {...({ fetchpriority: Math.abs(i - MID) === MID ? "low" : "high" } as unknown as React.ImgHTMLAttributes<HTMLImageElement>)}
          />
          <span
            data-label
            aria-hidden="true"
            className="invisible absolute -top-10 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-lg bg-ink px-3 py-1.5 font-mono text-xs text-white"
          >
            {label}
          </span>
        </button>
      ))}
    </div>
  );
}
