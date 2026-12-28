// One picture, four states, drawn in styles.css (.lp-*) as a function of --p (0 to 3).
// On a laptop the section holds still and scroll drives --p. Everywhere else it is four cards.
import { useEffect, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRightIcon } from '@heroicons/react/24/solid';
import { useGsap } from './useGsap';

const PINNED = '(min-width: 1024px) and (min-height: 640px)';
const STACKED = '(max-width: 1023.98px), (max-height: 639.98px)';

const vars = (v: Record<string, string | number>) => v as CSSProperties;

const STEPS = [
  { title: 'Start Your Way', desc: 'Pick whichever is quickest for you.' },
  { title: 'Pick a Template', desc: 'Your details drop into place. Edit any section in a plain form, and switch templates for free.' },
  { title: 'Tailor It to the Job', desc: 'Paste a job ad. AI matches your resume to it, sharpens weak lines and shows what is missing. You approve every change.' },
  { title: 'Download Your Resume', desc: 'Get a polished PDF. No sign-up, no payment, no watermarks.' },
];

// The sample resume cut at its real section edges: top%, bottom%, then where that section
// sat on the old resume (offset in % of page width).
const LAYERS: [string, number, number, number, number][] = [
  ['Name', 0, 12.7, -14, 2],
  ['Summary', 12.7, 21.7, 14, 88],
  ['Skills', 21.7, 29.6, -30, 8],
  ['Experience', 29.6, 60.4, 14, 0],
  ['Education', 60.4, 70, -30, -18],
  ['Certifications', 70, 100, -30, 2],
];

type Way = 'upload' | 'questions' | 'example';
const WAYS: [Way, string, string, string][] = [
  ['upload', 'Upload your resume', 'PDF or Word', 'old-resume.docx'],
  ['questions', 'Answer 3 questions', 'No resume yet? Start here', '3 short questions'],
  ['example', 'Use example content', 'Swap in your own words', 'Example content'],
];
// The three questions StartQuestions asks
const ASKS = [['What job do you want?', 'Data analyst'], ['What do you study?', 'Data science, University of Texas'], ['What have you done?', 'Built dashboards in Tableau, ran A/B tests']];

// Words on the sample resume that the job ad asks for: left, top, width, height in px of the 640 x 828 image
const HITS = [[55, 213, 36, 14], [118, 213, 22, 14], [70, 320, 457, 14], [70, 408, 381, 14]];

/** Decorative: every word it shows is also in the step text. */
function Stage({ p, way }: { p?: number; way: Way }) {
  return (
    <div className="lp-stage" data-way={way} aria-hidden="true" {...(p === undefined ? {} : { 'data-p': p, style: vars({ '--p': p }) })}>
      <div className="lp-paper">
        {/* Later cards never show the start */}
        {(p ?? 0) < 2 && (
          <>
            <div className="lp-old">
              <div className="lp-old-name" style={vars({ '--i': 0 })}><b>ALEX RIVERA</b><i>~ Curriculum Vitae ~</i></div>
              <div className="lp-old-side">
                <p style={vars({ '--i': 2 })}><b>SKILLS:</b>Python, R, SQL, JavaScript, Pandas, NumPy, Scikit-learn, TensorFlow, Keras</p>
                <p style={vars({ '--i': 4 })}><b>EDUCATION:</b>MSc Data Science, University of Texas at Austin 2020<br />BSc Mathematics, Texas A&amp;M 2018</p>
                <p style={vars({ '--i': 5 })}><b>CERTIFICATES:</b>Google Analytics IQ, Tableau Desktop, AWS Cloud Practitioner, Power BI</p>
              </div>
              <div className="lp-old-main">
                <p style={vars({ '--i': 3 })}><b>WORK HISTORY:</b><u>Senior Data Analyst, DataDriven Solutions (Feb 2022 to now)</u>Analyze customer behavior data for 500K+ users. Build automated reporting dashboards using Tableau and Python. Develop predictive models for customer churn.<u>Data Analyst, TechMetrics Inc (2021-22)</u>Created KPI tracking systems for executive leadership. Performed statistical analysis on A/B testing results.<u>Junior Data Analyst, Analytics Startup</u>Cleaned and processed large datasets using Python and SQL. Developed automated data pipelines.</p>
                <p style={vars({ '--i': 1 })}><b>ABOUT ME:</b>Data-driven Analytics Specialist with 3+ years of experience transforming complex datasets into actionable business insights.</p>
              </div>
            </div>
            <div className="lp-asks">{ASKS.map(([q, a]) => <p key={q}><b>{q}</b><span>{a}</span></p>)}</div>
            <img src="/hero/jane_doe.webp" alt="" loading="lazy" decoding="async" className="lp-example" />
          </>
        )}
        {LAYERS.map(([name, top, bottom, dx, dy], i) => (
          <img key={name} src="/hero/alex_rivera.webp" alt="" width={640} height={828} loading="lazy" decoding="async" className="lp-layer"
            style={vars({ '--i': i, '--dx': dx, '--dy': dy, clipPath: `inset(${top}% 0 ${100 - bottom}% 0)`, transformOrigin: `50% ${(top + bottom) / 2}%` })} />
        ))}
        {HITS.map(([x, y, w, h]) => (
          <span key={`${x} ${y}`} className="lp-hit" style={vars({ '--t': (y / 828) * 100, left: `${x / 6.4}%`, top: `${y / 8.28}%`, width: `${w / 6.4}%`, height: `${h / 8.28}%` })} />
        ))}
        <span className="lp-scan" />
      </div>
      <span className="lp-chip lp-chip-old">{WAYS.find(([w]) => w === way)![3]}</span>
      <span className="lp-chip lp-chip-field"><small>Job title</small>Senior Data Analyst</span>
      <span className="lp-chip lp-chip-job"><small>The job ad asks for</small>Tableau, SQL, Python,<br />A/B testing, Snowflake</span>
      <span className="lp-chip lp-chip-check"><small>Your resume shows</small>4 of 5<br /><small>Missing: Snowflake. Used it?</small></span>
      <span className="lp-chip lp-chip-pdf"><small>Free, no watermark</small>Alex_Rivera_Resume.pdf</span>
    </div>
  );
}

export default function HowItWorks() {
  const navigate = useNavigate();
  const [way, setWay] = useState<Way>('upload');
  const [touched, setTouched] = useState(false);

  const root = useGsap<HTMLElement>((gsap, el) => {
    const mm = gsap.matchMedia();
    mm.add(PINNED, () => {
      gsap.set(el, { '--p': 0 });
      const tl = gsap.timeline({
        scrollTrigger: { trigger: el.querySelector('.lp-track'), start: 'top top', end: 'bottom bottom', scrub: 0.5 },
        onUpdate: () => { el.dataset.at = String(Math.round(Number(gsap.getProperty(el, '--p')))); },
      });
      // Each step moves, then rests, so there is time to read it
      tl.to({}, { duration: 0.35 });
      [1, 2, 3].forEach((p) => tl.to(el, { '--p': p, duration: 1, ease: 'power1.inOut' }).to({}, { duration: 0.5 }));
      return () => { delete el.dataset.at; };
    });
    // Stacked cards: hold each picture one step back, then play it once when it is in view
    mm.add(STACKED, () => {
      const stages = [...el.querySelectorAll<HTMLElement>('.lp-stage[data-p]')];
      const show = (stage: HTMLElement, p: number) => stage.style.setProperty('--p', String(p));
      stages.forEach((stage) => show(stage, Math.max(0, Number(stage.dataset.p) - 1)));
      const play = new IntersectionObserver((entries) => entries.forEach((e) => {
        if (!e.isIntersecting) return;
        play.unobserve(e.target);
        show(e.target as HTMLElement, Number((e.target as HTMLElement).dataset.p));
      }), { threshold: 0.5 });
      stages.forEach((stage) => play.observe(stage));
      return () => {
        play.disconnect();
        stages.forEach((stage) => show(stage, Number(stage.dataset.p)));
      };
    });
  }, () => root.current?.classList.remove('lp-pinned')); // without GSAP nothing would move the pinned picture

  // Shows each way in turn until the visitor picks one
  useEffect(() => {
    if (touched || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const next = setInterval(() => {
      const box = root.current!.querySelector('.lp-ways')!.getBoundingClientRect();
      if (box.top > 0 && box.bottom < innerHeight && (root.current!.dataset.at ?? '0') === '0') setWay((w) => WAYS[(WAYS.findIndex(([k]) => k === w) + 1) % 3][0]);
    }, 2600);
    return () => clearInterval(next);
  }, [touched, root]);

  return (
    <section ref={root} className="lp lp-pinned band-bleed bg-ink">
      <div className="lp-track">
        <div className="lp-pin max-w-6xl mx-auto">
          <div className="lp-head">
            <span className="font-mono text-xs tracking-[0.15em] uppercase mb-4 block text-accent">How it works</span>
            <h2 className="font-display text-3xl md:text-5xl font-extrabold tracking-tight text-white">How to Build Your Free Resume</h2>
          </div>
          <ol className="lp-steps">
            {STEPS.map((s, i) => (
              <li key={s.title} style={vars({ '--n': i })}>
                <div className="lp-copy">
                  <span className="font-mono text-3xl block mb-3 text-accent">{String(i + 1).padStart(2, '0')}</span>
                  <h3 className="font-display text-xl lg:text-3xl font-extrabold mb-2 text-white">{s.title}</h3>
                  <p className="font-display lg:text-lg font-extralight leading-relaxed text-white/60">{s.desc}</p>
                  {i === 0 && (
                    <div className="lp-ways" role="group" aria-label="Ways to start">
                      {WAYS.map(([key, name, note]) => (
                        <button key={key} type="button" aria-pressed={way === key} onClick={() => { setTouched(true); setWay(key); }}><b>{name}</b><span>{note}</span></button>
                      ))}
                    </div>
                  )}
                </div>
                <Stage p={i} way={way} />
              </li>
            ))}
          </ol>
          <div className="lp-bars" aria-hidden="true">{STEPS.map((s, i) => <i key={s.title} style={vars({ '--n': i })} />)}</div>
          <div className="lp-big"><Stage way={way} /></div>
        </div>
      </div>
      <div className="text-center pb-16 md:pb-24 pt-12">
        <button type="button" className="inline-flex min-h-11 items-center rounded-xl bg-accent px-8 py-3.5 font-display font-bold text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-ink" onClick={() => navigate('/templates')}>
          Build My Free Resume <ArrowRightIcon className="w-4 h-4 ml-2 inline" />
        </button>
      </div>
    </section>
  );
}
