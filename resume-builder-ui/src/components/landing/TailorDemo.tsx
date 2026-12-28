import { useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, X } from 'lucide-react';
import AiMark from '../icons/AiMark';
import { useGsap, type Gsap } from './useGsap';

// Sample replies, limited to what the editor's AI review returns: shown or not found, a sharper
// line, the best line first, and a question about what is missing.
const LINES = {
  reports: ['Was responsible for building Tableau dashboards, manual reporting time went down by 60%', 'Built Tableau dashboards that cut manual reporting time by 60%'],
  tests: ['Did A/B testing and analysis, conversion rates improved by 15% because of it', 'Ran A/B tests that improved conversion rates by 15%'],
  churn: ['Made some models in Python to predict customer churn, 85% accuracy', 'Built Python models that predict customer churn with 85% accuracy'],
} as const;
type Line = keyof typeof LINES;
const ORIGINAL: Line[] = ['reports', 'tests', 'churn'];

const JOBS: { title: string; ad: string; wants: [string, boolean][]; lead: Line }[] = [
  { title: 'Growth analyst', ad: 'Join our growth team. You will plan A/B testing, raise conversion and query data in SQL. We use Amplitude.', wants: [['A/B testing', true], ['conversion', true], ['SQL', true], ['Amplitude', false]], lead: 'tests' },
  { title: 'Data scientist', ad: 'You will build machine learning models in Python that help us keep customers. You know how to put models into production with MLflow.', wants: [['machine learning', true], ['Python', true], ['MLflow', false]], lead: 'churn' },
  { title: 'BI analyst', ad: 'Own the reporting for our stores. You build Tableau dashboards, write SQL and load data from Snowflake.', wants: [['Tableau', true], ['SQL', true], ['Snowflake', false]], lead: 'reports' },
];

const bare = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}%/]/gu, '');

export default function TailorDemo() {
  const [at, setAt] = useState(0);
  // Finished by default, so the page reads right before any script and with reduced motion
  const [phase, setPhase] = useState<'before' | 'reading' | 'after'>('after');
  const lib = useRef<Gsap | null>(null);
  const timer = useRef(0);
  const tops = useRef(new Map<string, number>());
  const job = JOBS[at];
  const done = phase === 'after';

  const play = () => {
    clearTimeout(timer.current);
    if (!lib.current) return setPhase('after');
    setPhase('reading');
    timer.current = window.setTimeout(() => setPhase('after'), 1500);
  };
  const ref = useGsap((gsap, el) => {
    lib.current = gsap;
    setPhase('before');
    gsap.timeline({ scrollTrigger: { trigger: el.querySelector('.lt-side'), start: () => (innerWidth < 1024 ? 'top 70%' : 'top 55%'), once: true, onEnter: play } });
    return () => { clearTimeout(timer.current); lib.current = null; setPhase('after'); };
  });

  // Slide each line from where it was to where it is now
  useLayoutEffect(() => {
    const rows = [...ref.current!.querySelectorAll<HTMLElement>('[data-line]')];
    const now = new Map(rows.map((r) => [r.dataset.line!, r.offsetTop]));
    const gsap = lib.current;
    if (gsap) {
      rows.forEach((r) => {
        const y = (tops.current.get(r.dataset.line!) ?? r.offsetTop) - r.offsetTop;
        if (y) gsap.fromTo(r, { y }, { y: 0, duration: 0.7, ease: 'power3.inOut', overwrite: true, clearProps: 'transform' });
      });
      if (done) {
        gsap.from(ref.current!.querySelectorAll('.lt-new'), { '--on': 0, duration: 0.4, stagger: 0.05, delay: 0.35, ease: 'power2.out' });
        gsap.from(ref.current!.querySelectorAll('.lt-want'), { autoAlpha: 0, x: -10, duration: 0.35, stagger: 0.1, ease: 'power2.out' });
        gsap.from(ref.current!.querySelector('.lt-ask'), { autoAlpha: 0, y: 14, duration: 0.45, delay: 0.9, ease: 'power2.out' });
      }
    }
    tops.current = now;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, at]);

  const order = done ? [job.lead, ...ORIGINAL.filter((l) => l !== job.lead)] : ORIGINAL;
  const missing = job.wants.find(([, shown]) => !shown)![0];
  const names = job.wants.map(([w]) => w);
  const parts = job.ad.split(new RegExp(`(${names.join('|')})`, 'g'));

  return (
    <section className="band-bleed bg-chalk text-ink py-20 md:py-28 cv-auto cv-h-1200">
      <div className="max-w-6xl mx-auto">
        <div className="grid lg:grid-cols-[1.25fr_1fr] gap-x-20 gap-y-5 items-end mb-12">
          <h2 className="font-display text-4xl md:text-6xl font-extrabold tracking-tight text-balance">Tailor Your Resume to Any Job, Free</h2>
          <p className="font-display text-lg font-extralight leading-relaxed text-ink/60">Paste a job ad. AI checks your resume against it, sharpens weak lines and tells you what is missing. You approve every change.</p>
        </div>
        <div ref={ref} className="lt" data-phase={phase}>
          <div className="lt-job">
            <div role="group" aria-label="Sample job ads" className="lt-tabs">
              {JOBS.map((j, i) => (
                <button key={j.title} type="button" aria-pressed={i === at} onClick={() => { setAt(i); play(); }}>{j.title}</button>
              ))}
            </div>
            <p className="lt-ad">{parts.map((w, i) => (i % 2 ? <mark key={i} className="lt-key">{w}</mark> : w))}</p>
            <h3 className="font-display font-extrabold mb-1">What the job asks for</h3>
            <ul aria-live="polite">
              {job.wants.map(([want, shown]) => (
                <li key={`${at}${want}`} className="lt-want" data-shown={shown}>
                  {done ? (shown ? <Check aria-hidden="true" /> : <X aria-hidden="true" />) : <i aria-hidden="true" />}
                  <b>{want}</b><span>{done ? (shown ? 'Shown' : 'Not found') : ''}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="lt-side">
            <div className="lt-sheet">
              <p className="lt-name">Alex Rivera</p>
              <p className="lt-role"><b>Senior Data Analyst</b>, DataDriven Solutions</p>
              <ul>
                {order.map((l) => {
                  const old = new Set(LINES[l][0].split(' ').map(bare));
                  return (
                    <li key={l} data-line={l}>
                      {LINES[l][done ? 1 : 0].split(' ').map((w, i) => <span key={i} className={done && !old.has(bare(w)) ? 'lt-new' : undefined}>{w}{' '}</span>)}
                      {done && l === job.lead && <em>Best match, moved to the top</em>}
                    </li>
                  );
                })}
              </ul>
              <p className="mt-4"><b>Skills</b>: Python, SQL, Tableau, A/B testing, machine learning</p>
            </div>
            <div className="lt-bar">
              {done ? (
                <div className="lt-ask"><b>Have you used {missing}?</b><p>Say where, and AI writes the line. If you have not, it stays off your resume.</p></div>
              ) : (
                <div className="lt-reading"><AiMark working={phase === 'reading'} /><b>{phase === 'reading' ? 'Reading the job ad' : 'Your resume before the review'}</b></div>
              )}
              {phase !== 'reading' && <button type="button" onClick={() => (done ? setPhase('before') : play())}>{done ? 'Show original' : 'Tailor it'}</button>}
            </div>
          </div>
        </div>
        <p className="mt-8 text-sm text-ink/60">Sample resume and job ads. Prefer another AI? Copy our free prompts for <Link className="underline underline-offset-4" to="/blog/claude-resume-prompts">Claude</Link> or <Link className="underline underline-offset-4" to="/blog/gemini-resume-prompts">Gemini</Link>, or run the <Link className="underline underline-offset-4" to="/resume-keyword-scanner">free keyword checker</Link>.</p>
      </div>
    </section>
  );
}
