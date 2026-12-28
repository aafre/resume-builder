import { useEffect, useRef, type MutableRefObject, type ReactNode } from 'react';
import type { EducationItem, ExperienceItem, Section } from '../../types';
import { lineKey } from '../../utils/resumeWizard';

interface Props {
  sections: Section[];
  name?: string;
  /** Where the last tap was, so that its line can travel from there. */
  tapped: MutableRefObject<DOMRect | null>;
  /** Set once the resume is written: tapping a line crosses it out. */
  cut?: string[];
  onCut?: (key: string) => void;
}

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The resume as it stands. Empty sections show grey bars, so the page looks like one from the start. */
export default function WizardPage({ sections, name, tapped, cut = [], onCut }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const shown = useRef<Set<string> | null>(null);

  // Runs after every render: a line whose text was not there before is new
  useEffect(() => {
    const page = root.current!;
    const lines = [...page.querySelectorAll<HTMLElement>('[data-line]')];
    const before = shown.current;
    shown.current = new Set(lines.map((line) => line.dataset.line!));
    const from = tapped.current;
    tapped.current = null;
    const fresh = before ? lines.filter((line) => !before.has(line.dataset.line!)) : [];
    // One new line with no tap behind it is somebody typing
    if (!fresh.length || (fresh.length === 1 && !from) || calm() || !page.offsetParent) return;

    let gone = false;
    import('gsap').then(({ gsap }) => {
      if (gone) return;
      if (fresh.length > 1 || !from) {
        gsap.from(fresh, { opacity: 0, y: 8, duration: 0.4, stagger: 0.05, ease: 'power2.out', clearProps: 'all' });
        return;
      }
      const [line] = fresh;
      const box = page.getBoundingClientRect();
      page.scrollTop += Math.max(0, line.getBoundingClientRect().bottom - box.bottom + 48);
      const to = line.getBoundingClientRect();
      const ghost = document.createElement('div');
      ghost.className = 'wiz-ghost';
      ghost.setAttribute('aria-hidden', 'true');
      ghost.textContent = line.dataset.line!;
      page.closest('[role="dialog"]')!.append(ghost);
      gsap
        .timeline({ onComplete: () => ghost.remove() })
        .fromTo(ghost, { x: from.left, y: from.top }, { x: to.left, y: to.top, duration: 0.5, ease: 'power3.inOut' })
        .to(ghost, { opacity: 0, duration: 0.15 })
        .fromTo(line, { opacity: 0 }, { opacity: 1, duration: 0.25, clearProps: 'opacity' }, 0.4);
    }, () => {});
    return () => { gone = true; };
  }, [sections, tapped]);

  const line = (key: string, text: string, children: ReactNode = text) => {
    const out = cut.includes(key);
    if (!onCut) return <span data-line={text}>{children}</span>;
    return (
      <button
        type="button"
        data-line={text}
        aria-pressed={out}
        aria-label={`${out ? 'Put back' : 'Cross out'}: ${text}`}
        onClick={() => onCut(key)}
        className={`-mx-1.5 min-h-11 rounded align-top px-1.5 py-1 text-left hover:bg-accent/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-text sm:min-h-0 ${out ? 'text-ink/60 line-through' : ''}`}
      >
        {children}
      </button>
    );
  };
  const bars = (n: number) => (
    <span aria-hidden="true" className="block space-y-2 py-1">
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className="block h-2 rounded-full bg-ink/[0.07]" style={{ width: `${94 - ((i * 23) % 40)}%` }} />
      ))}
    </span>
  );

  const body = ({ type, name: title, content }: Section): ReactNode => {
    if (typeof content === 'string') return content ? <p>{line(lineKey(title, 0, 0), content)}</p> : bars(2);
    if (!content?.length) return bars(type === 'experience' ? 5 : 2);
    if (type === 'education') {
      return (content as EducationItem[]).map((e, i) => (
        <p key={i} className="flex justify-between gap-4">
          <span><b className="font-semibold">{e.degree}</b>{e.degree && e.school && ', '}{e.school}</span>
          <span className="shrink-0 text-ink/60">{e.year}</span>
        </p>
      ));
    }
    if (type === 'experience') {
      return (content as ExperienceItem[]).map((job, i) => (
        <div key={i} className="mb-3 last:mb-0">
          <p className="flex justify-between gap-4">
            <span><b className="font-semibold">{job.title}</b>{job.company && `, ${job.company}`}</span>
            <span className="shrink-0 text-ink/60">{job.dates}</span>
          </p>
          {job.description.length ? (
            <ul className="mt-0.5 list-disc pl-4 marker:text-ink/40">
              {job.description.map((text, k) => <li key={k}>{line(lineKey(title, i, k), text)}</li>)}
            </ul>
          ) : bars(2)}
        </div>
      ));
    }
    return (
      <p className={onCut ? 'flex flex-wrap gap-x-4' : ''}>
        {(content as string[]).map((skill, i) => (
          <span key={skill}>{line(lineKey(title, 0, i), skill)}{!onCut && i < content.length - 1 && ' · '}</span>
        ))}
      </p>
    );
  };

  return (
    <div
      ref={root}
      data-testid="wizard-page"
      className="rounded-lg border border-black/[0.06] bg-white p-5 text-[0.8125rem] leading-relaxed text-ink shadow-xl sm:p-8 lg:h-full lg:overflow-y-auto"
    >
      <p className={`mb-4 text-center text-xl font-extrabold tracking-tight ${name ? '' : 'text-ink/60'}`}>{name || 'Your name'}</p>
      {sections.map((section) => (
        <section key={section.name} className="mb-4">
          <h4 className="mb-1.5 border-b border-ink/15 pb-0.5 text-xs font-extrabold uppercase tracking-wide">{section.name}</h4>
          {body(section)}
        </section>
      ))}
    </div>
  );
}
