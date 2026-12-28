import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRightIcon, PlayIcon } from '@heroicons/react/24/solid';
import { TUTORIAL_VIDEO } from '../../config/videoContent';

const RESOURCES = [
  ['/free-resume-builder-no-payment', 'Actual Free Resume Builder', 'How we compare to builders that charge for downloads'],
  ['/free-resume-builder-no-sign-up', 'No Sign Up Required', 'Start without an account'],
  ['/ats-resume-templates', 'ATS-Friendly Templates', 'Layouts the software can read'],
  ['/resume-keywords', 'Resume Keywords Guide', 'Keywords by industry'],
  ['/resume-keyword-scanner', 'Free ATS Resume Checker', 'Compare your resume with a job description'],
];

function Video() {
  const [on, setOn] = useState(false);
  return (
    <div className="relative aspect-video rounded-2xl overflow-clip bg-ink-light">
      {on ? (
        <iframe className="absolute inset-0 w-full h-full" src={`${TUTORIAL_VIDEO.embedUrl}?autoplay=1`} title={TUTORIAL_VIDEO.iframeTitle} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen />
      ) : (
        <button type="button" onClick={() => setOn(true)} className="absolute inset-0 grid place-content-center justify-items-center gap-4 p-6 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent">
          <span className="grid h-16 w-16 place-items-center rounded-full bg-accent text-ink"><PlayIcon className="h-7 w-7" /></span>
          <span className="font-display text-lg font-extrabold">Watch the tutorial</span>
        </button>
      )}
    </div>
  );
}

export default function Guides() {
  return (
    <section className="band-bleed bg-chalk py-20 md:py-28 cv-auto cv-h-800">
      <div className="max-w-6xl mx-auto">
        <h2 className="font-display text-3xl md:text-5xl font-extrabold text-ink mb-12 tracking-tight">Everything You Need to Succeed</h2>
        <div className="grid lg:grid-cols-[1.35fr_1fr] gap-12 lg:gap-16 items-center">
          <Video />
          <ul>
            {RESOURCES.map(([href, title, desc]) => (
              <li key={href} className="border-b border-ink/10 last:border-b-0">
                <Link to={href} className="group flex items-center justify-between gap-4 py-4 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text">
                  <span><b className="block font-display font-extrabold text-ink group-hover:text-accent-text">{title}</b><span className="text-sm font-display font-extralight text-ink/60">{desc}</span></span>
                  <ArrowRightIcon className="w-4 h-4 shrink-0 text-ink/60 transition-transform group-hover:translate-x-1" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
