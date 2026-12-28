import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRightIcon } from '@heroicons/react/24/solid';
import { useGsap } from './useGsap';

const SECTIONS: [string, number][] = [['Professional Summary', 3], ['Experience', 13], ['Education', 4]];

function BlankResume({ name }: { name: string }) {
  return (
    <div className="lw-blank">
      <b className={name ? '' : 'opacity-30'}>{name || 'Your Name'}</b>
      <i className="lw-mid" />
      {SECTIONS.map(([title, lines]) => (
        <div key={title}>
          <u>{title}</u>
          {Array.from({ length: lines }, (_, i) => <i key={i} style={{ width: `${96 - ((i * 17) % 38)}%` }} />)}
        </div>
      ))}
    </div>
  );
}

/** The name goes with the visitor: /templates puts it on the resume they create. */
export default function NameCta({ hasResumes }: { hasResumes: boolean }) {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const ref = useGsap((gsap, el) => {
    gsap.from(el.querySelector('.lw-blank'), {
      yPercent: 45, rotation: 7, ease: 'none', scrollTrigger: { trigger: el, start: 'top 90%', end: 'top 15%', scrub: 0.4 },
    });
    gsap.from(el.querySelectorAll('.lw-blank i'), {
      scaleX: 0, transformOrigin: '0 50%', stagger: 0.04, duration: 0.5, ease: 'power2.out', scrollTrigger: { trigger: el, start: 'top 35%', once: true },
    });
  });
  const file = `${name.trim().replace(/[^\p{L}\p{N}]+/gu, '_') || 'Your_Name'}_Resume.pdf`;
  return (
    <section className="band-bleed bg-ink overflow-clip cv-auto cv-h-800">
      <div ref={ref} className="max-w-6xl mx-auto grid lg:grid-cols-2 gap-x-20 gap-y-14 items-center">
        <form className="pt-20 lg:py-32" onSubmit={(e) => { e.preventDefault(); navigate(hasResumes ? '/my-resumes' : '/templates', { state: { name: name.trim() } }); }}>
          <h2 className="font-display text-3xl md:text-[3.5rem] font-extrabold text-white mb-6 tracking-tight leading-[1.08] text-balance">Ready to Land Your Dream Job?</h2>
          <p className="font-display text-lg font-extralight text-white/60 mb-10 max-w-md leading-relaxed">{hasResumes ? 'Pick up where you left off, or start a version for the next job.' : 'Start with the easy part. Then pick a template, fill in your details and download the PDF. It is free.'}</p>
          {!hasResumes && (
            <>
              <label htmlFor="lw-name" className="block font-display text-white mb-2">Your name</label>
              <input id="lw-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="off" placeholder="Alex Rivera"
                className="block w-full max-w-md min-h-14 rounded-xl border border-white/30 bg-ink-light px-5 text-lg text-white placeholder:text-white/60 focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent mb-4" />
            </>
          )}
          <button type="submit" className="inline-flex min-h-14 w-full max-w-md items-center justify-center rounded-xl bg-accent px-8 font-display text-lg font-bold text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-ink">
            {hasResumes ? 'Go to My Resumes' : 'Start Building Your Resume'} <ArrowRightIcon className="w-5 h-5 ml-2" />
          </button>
        </form>
        <div className="lw-desk" aria-hidden="true">
          <BlankResume name={name} />
          <span className="lw-file">{file}</span>
        </div>
      </div>
    </section>
  );
}
