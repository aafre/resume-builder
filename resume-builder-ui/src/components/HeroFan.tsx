import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRightIcon } from "@heroicons/react/24/solid";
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
 * Where all seven fit, hover lifts a sheet. Below that the hand turns like a
 * wheel instead: swiping or tapping only browses, and the button above the
 * hand names the front sheet and opens it.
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
  const [front, setFront] = useState(MID); // names the button on small screens
  const hovers = useRef(false);
  const dragged = useRef(false);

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
      mm.add({ wide: "(min-width: 1120px)", tablet: "(min-width: 768px) and (max-width: 1119px)", phone: "(max-width: 767px)", still: "(prefers-reduced-motion: reduce)" }, (ctx) => {
        const { wide, phone, still } = ctx.conditions!;
        const cards = gsap.utils.toArray<HTMLElement>("[data-card]", el);
        const labels = gsap.utils.toArray<HTMLElement>("[data-label]", el);
        const [step, part, drop, rise, tilt] = phone ? [62, 16, 8, 24, 5] : [118, 26, 11, 44, 5];
        const settle = (duration: number) => {
          gsap.to(labels, { autoAlpha: (i: number) => (i === active.current ? 1 : 0), duration: duration / 2, overwrite: true });
        };

        gsap.set(labels, { autoAlpha: 0 }); // they are only `invisible`, so opacity would start at 1 and flash
        const deal = { duration: still ? 0 : 1, ease: "back.out(1.35)", stagger: still ? 0 : { each: 0.035, from: "center" as const } };
        hovers.current = wide!;
        dragged.current = false; // a drag before a rotation must not eat taps after it

        if (!wide) {
          const hand = { pos: active.current };
          const off = (i: number) => gsap.utils.wrap(-ROLES.length / 2, ROLES.length / 2, i - hand.pos);
          const near = (i: number) => Math.max(0, 1 - Math.abs(off(i)));
          const pose = {
            x: (i: number) => off(i) * step + gsap.utils.clamp(-1, 1, off(i)) * part,
            y: (i: number) => off(i) ** 2 * drop - near(i) * rise,
            rotation: (i: number) => off(i) * tilt,
            scale: (i: number) => 1 + 0.07 * near(i),
            // A sheet changes ends at 3.5 places out, so it must be gone by then.
            opacity: (i: number) => gsap.utils.clamp(0, 1, 3 - Math.abs(off(i))),
            zIndex: (i: number) => 20 - Math.round(Math.abs(off(i))),
          };
          const turn = () => {
            gsap.killTweensOf(cards);
            gsap.set(cards, pose);
            const next = gsap.utils.wrap(0, ROLES.length, Math.round(hand.pos));
            if (next === active.current) return;
            active.current = next;
            setFront(next);
          };
          const turnTo = (pos: number, vars: gsap.TweenVars = {}) =>
            gsap.to(hand, { pos, duration: still ? 0 : 0.5, ease: "power3.out", overwrite: true, onUpdate: turn, ...vars });

          setFront(active.current);
          gsap.set(cards, { zIndex: pose.zIndex });
          gsap.to(cards, { ...pose, ...deal });
          // Turning two places on its own shows that the hand moves.
          if (!still) turnTo(hand.pos + 2, { delay: 1.4, duration: 1.8, ease: "power2.inOut" });
          lift.current = (i) => turnTo(Math.round(hand.pos + (off(i) || 1))); // the front sheet gives way to the next

          let grab: { id: number; x: number; pos: number } | null = null;
          const down = (e: PointerEvent) => {
            if (!e.isPrimary || e.button !== 0) return;
            dragged.current = false;
            grab = { id: e.pointerId, x: e.clientX, pos: hand.pos };
          };
          const move = (e: PointerEvent) => {
            if (e.pointerId !== grab?.id) return;
            const dx = e.clientX - grab.x;
            if (!dragged.current && Math.abs(dx) < 8) return;
            dragged.current = true;
            gsap.killTweensOf(hand);
            hand.pos = grab.pos - dx / step;
            turn();
          };
          const up = (e: PointerEvent) => {
            if (e.pointerId !== grab?.id) return;
            const { pos } = grab;
            grab = null;
            if (!dragged.current) return;
            // A short flick still turns one place.
            const from = Math.round(pos);
            const to = Math.round(hand.pos);
            turnTo(to === from ? from + Math.sign(hand.pos - pos) : to);
          };
          el.addEventListener("pointerdown", down);
          window.addEventListener("pointermove", move);
          window.addEventListener("pointerup", up);
          window.addEventListener("pointercancel", up);
          return () => {
            lift.current = null;
            gsap.killTweensOf([hand, ...cards, ...labels]);
            el.removeEventListener("pointerdown", down);
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", up);
            window.removeEventListener("pointercancel", up);
          };
        }

        const pose = {
          x: (i: number) => (i - MID) * step + Math.sign(i - active.current) * part,
          y: (i: number) => (i - MID) ** 2 * drop - (i === active.current ? rise : 0),
          rotation: (i: number) => (i - MID) * tilt * (i === active.current ? 0.35 : 1),
          scale: (i: number) => (i === active.current ? 1.07 : 1),
          opacity: 1,
        };
        const stack = () => gsap.set(cards, { zIndex: (i: number) => 20 - Math.abs(i - active.current) });
        stack();
        settle(still ? 0 : 0.5);
        gsap.to(cards, { ...pose, ...deal });

        lift.current = (i) => {
          if (i === active.current) return;
          active.current = i;
          stack();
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
    }, { threshold: 0.4 });
    observer.observe(el);

    return () => {
      unmounted = true;
      observer.disconnect();
      revert();
    };
  }, []);

  return (
    <div ref={root} className="relative h-[262px] md:h-[370px] mt-28 md:mt-32 [touch-action:pan-y_pinch-zoom]">
      <button
        type="button"
        className="min-[1120px]:hidden absolute z-30 left-1/2 -translate-x-1/2 -top-[92px] md:-top-[112px] min-h-[44px] inline-flex items-center whitespace-nowrap rounded-lg bg-ink px-4 font-display text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text focus-visible:ring-offset-2"
        onClick={() => navigate(`/examples/${ROLES[front][0]}`)}
      >
        View {ROLES[front][1]} resume
        <ArrowRightIcon className="w-4 h-4 ml-2" aria-hidden="true" />
      </button>
      {ROLES.map(([slug, label], i) => (
        <button
          key={slug}
          type="button"
          data-card
          aria-label={`${label} resume example`}
          className="absolute top-0 left-1/2 w-[180px] -ml-[90px] md:w-[270px] md:-ml-[135px] rounded-xl bg-white border border-black/[0.06] shadow-[0_2px_6px_rgba(0,0,0,0.05),0_14px_40px_rgba(0,0,0,0.12)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text focus-visible:ring-offset-2"
          style={{ zIndex: 20 - Math.abs(i - MID), transform: `rotate(${(i - MID) * 0.8}deg)` }}
          onPointerEnter={(e) => e.pointerType === "mouse" && hovers.current && lift.current?.(i)}
          onFocus={(e) => e.currentTarget.matches(":focus-visible") && lift.current?.(i)}
          onClick={(e) => {
            // Below the hover layout a tap only browses. Keyboard clicks report
            // detail 0 and always open the sheet, as does a click before GSAP.
            if (e.detail > 0 && dragged.current) return;
            if (lift.current && e.detail > 0 && (!hovers.current || active.current !== i)) lift.current(i);
            else navigate(`/examples/${slug}`);
          }}
        >
          <img
            // Never lazy: a sheet that arrives once the hand is turning paints
            // larger than the rest and becomes a late LCP.
            src={`/hero/fan/${slug}-400.webp`}
            srcSet={`/hero/fan/${slug}-300.webp 300w, /hero/fan/${slug}-400.webp 400w, /hero/fan/${slug}-540.webp 540w`}
            // Sheets are 180px wide on phones; 170px keeps a 1.75x screen on the
            // 300w file, half the bytes of 400w.
            sizes="(min-width: 768px) 270px, 170px"
            alt=""
            draggable={false}
            width={400}
            height={566}
            decoding="async"
            className="w-full h-auto rounded-xl"
            // The most tilted sheet covers the most area, so the first one is the
            // LCP; the front one is what visitors look at. The rest can wait.
            // React 18.3 drops the camelCase prop, so the hint must be lowercase.
            {...({ fetchpriority: i === 0 || i === MID ? "high" : "low" } as unknown as React.ImgHTMLAttributes<HTMLImageElement>)}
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
