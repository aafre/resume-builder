import { useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { ChevronUpDownIcon } from '@heroicons/react/24/solid';
import { useGsap } from './useGsap';

const LINK = 'underline underline-offset-4';
const H3 = 'font-display text-3xl md:text-5xl font-extrabold tracking-tight mb-5 text-balance';
const BODY = 'font-display text-lg leading-relaxed max-w-[34rem]';

const LINES = ['PDF download', 'Second PDF, after edits', 'Every template', 'AI review and tailoring', 'Watermark removal', 'Account (not needed)', 'Card on file (none)'];
function Receipt() {
  const ref = useGsap((gsap, el) => {
    gsap.from(el.querySelector('.lw-paper'), {
      yPercent: -92, ease: 'none',
      scrollTrigger: { trigger: el, start: 'top 75%', end: 'top 32%', scrub: 0.4 },
    });
  });
  return (
    <div ref={ref} className="lw-printer">
      <div className="lw-slot" />
      <div className="lw-feed">
        <div className="lw-paper">
          <p className="text-center font-bold text-base mb-1">EasyFreeResume</p>
          <p className="text-center mb-5">What one resume costs</p>
          <dl>
            {LINES.map((l) => <div key={l}><dt>{l}</dt><dd>$0.00</dd></div>)}
            <div className="lw-total"><dt>Total</dt><dd>$0.00</dd></div>
          </dl>
        </div>
      </div>
    </div>
  );
}

/** One resume, two templates. A native range input is the handle. */
function Compare() {
  const [at, setAt] = useState(50);
  const ref = useGsap((gsap, el) => {
    const sweep = { v: 96 };
    const tl = gsap.timeline({ scrollTrigger: { trigger: el, start: 'top 55%', once: true } })
      .to(sweep, { v: 14, duration: 1.3, ease: 'power2.inOut', onUpdate: () => setAt(sweep.v) })
      .to(sweep, { v: 50, duration: 0.9, ease: 'power2.inOut', onUpdate: () => setAt(sweep.v) });
    setAt(96);
    for (const e of ['pointerdown', 'keydown']) el.addEventListener(e, () => tl.kill(), { once: true });
  });
  return (
    <div ref={ref} className="lw-compare" style={{ '--at': `${at}%` } as CSSProperties}>
      <img src="/hero/alex_modern_a4.webp" alt="Alex Rivera's resume in the Minimalist template" width={960} height={1358} loading="lazy" decoding="async" />
      <img src="/hero/alex_classic_a4.webp" alt="The same resume in the Professional template" width={960} height={1358} loading="lazy" decoding="async" className="lw-over" />
      <span className="lw-tag left-3">Professional</span>
      <span className="lw-tag right-3">Minimalist</span>
      <input id="lw-compare" type="range" min={0} max={100} value={Math.round(at)} onChange={(e) => setAt(Number(e.target.value))} aria-label="Compare the Professional and Minimalist templates" />
      <span className="lw-handle" aria-hidden="true"><ChevronUpDownIcon className="h-6 w-6 rotate-90" /></span>
    </div>
  );
}

export default function WhyFree() {
  return (
    <>
      <section className="band-bleed bg-accent text-ink cv-auto cv-h-800">
        <div className="max-w-6xl mx-auto grid lg:grid-cols-2 gap-x-20 items-start">
          <div className="pt-20 md:pt-28 lg:pb-28">
            <h2 className="font-display text-xl font-extrabold mb-8">Why Choose EasyFreeResume?</h2>
            <h3 className={H3}>Truly Free Downloads</h3>
            <p className={BODY}>Other resume builders advertise "free" but charge $2–$25 when you download. Here every template and every PDF is free. <Link to="/free-resume-builder-no-sign-up" className={LINK}>Download your resume for free</Link> as often as you need.</p>
          </div>
          <Receipt />
        </div>
      </section>
      <section className="band-bleed bg-chalk text-ink py-20 md:py-28 cv-auto cv-h-800">
        <div className="max-w-6xl mx-auto grid lg:grid-cols-[1.1fr_1fr] gap-x-20 gap-y-12 items-center">
          <div className="max-lg:order-2 w-full max-w-[30rem] mx-auto"><Compare /></div>
          <div>
            <h3 className={H3}>ATS-Friendly Templates</h3>
            <p className={`${BODY} font-extralight text-ink/60`}>Our templates are made for <Link to="/templates/ats-friendly" className={LINK}>Applicant Tracking Systems</Link>. Each one uses a clear layout, standard headings and real text. Switch at any time and your words stay the same.</p>
          </div>
        </div>
      </section>
    </>
  );
}
