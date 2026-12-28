import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { MdAdd, MdArrowBack, MdArrowForward, MdCheck, MdClose, MdRefresh } from 'react-icons/md';
import type { Section } from '../../types';
import { allSkills, buildResume, includes, MAX_PLACES, newPlace, toggle, withoutCut, type Place, MAX_STRENGTHS, isFilled } from '../../utils/resumeWizard';
import AiMark from '../icons/AiMark';
import ModalShell from '../shared/ModalShell';
import ReadingLine from '../shared/ReadingLine';
import { useWizard, type Step } from './useWizard';
import WizardPage from './WizardPage';

const FIELD =
  'w-full min-h-12 px-4 py-2.5 bg-white border border-gray-300 rounded-lg text-base text-ink placeholder:text-ink/60 focus:outline-none focus:ring-2 focus:ring-accent-text';
const LABEL = 'block text-sm font-medium text-ink mb-1.5';
const STEPS = ['Job', 'Education', 'Experience', 'What you did', 'Skills'];
const NUDGE = 'Add one thing you have done, even a class project. It makes a much stronger resume.';
const JOBS = ['Retail assistant', 'Barista', 'Office administrator', 'Customer service', 'Warehouse worker', 'Care assistant', 'Teaching assistant', 'Software engineer', 'Electrician apprentice'];
const LEVELS = ['High school', 'College or sixth form', 'Trade or apprenticeship', "Bachelor's degree", "Master's degree", 'PhD'];

function Pill({ on, children, onClick, disabled }: { on: boolean; children: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-left text-sm font-medium transition duration-150 active:scale-95 motion-reduce:transform-none focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-text focus-visible:ring-offset-2 disabled:opacity-50 ${
        on ? 'border-ink bg-ink text-white' : 'border-gray-300 bg-white text-ink hover:border-ink/40'
      }`}
    >
      {on ? <MdCheck aria-hidden="true" className="shrink-0 text-lg text-accent" /> : <MdAdd aria-hidden="true" className="shrink-0 text-lg text-ink/60" />}
      {children}
    </button>
  );
}

const Pills = ({ label, children }: { label: string; children: ReactNode }) => (
  <div role="group" aria-label={label} className="flex flex-wrap gap-2">{children}</div>
);

/** Stands in for the pills while AI thinks of them. */
const Waiting = ({ label }: { label: string }) => (
  <div role="status">
    <p className="mb-2 flex items-center gap-2 text-sm text-ink/60"><AiMark working className="h-4 w-4" />{label}</p>
    <div aria-hidden="true" className="flex flex-wrap gap-2">
      {[36, 44, 28, 40, 32, 48].map((w) => <span key={w} className="h-11 animate-pulse rounded-lg bg-ink/[0.06] motion-reduce:animate-none" style={{ width: `${w * 4}px` }} />)}
    </div>
  </div>
);

function AddOwn({ label, placeholder, max = 80, onAdd }: { label: string; placeholder: string; max?: number; onAdd: (text: string) => void }) {
  const id = useId();
  const [text, setText] = useState('');
  const add = () => {
    if (!text.trim()) return;
    onAdd(text.trim());
    setText('');
  };
  return (
    <div className="mt-4">
      <label htmlFor={id} className={LABEL}>{label}</label>
      <div className="flex gap-2">
        <input
          id={id}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // Enter with nothing typed goes on to the next step
            if (e.key !== 'Enter' || !text.trim() || e.nativeEvent.isComposing) return;
            e.preventDefault();
            add();
          }}
          maxLength={max}
          placeholder={placeholder}
          autoComplete="off"
          enterKeyHint="done"
          className={FIELD}
        />
        <button type="button" onClick={add} className="btn-secondary shrink-0 px-4">Add</button>
      </div>
    </div>
  );
}

interface Props {
  name?: string;
  onClose: () => void;
  onBack: () => void;
  /** Resolves false when the resume could not be created. */
  onDone: (title: string, sections: Section[]) => Promise<boolean>;
}

/** Five steps, mostly taps, for someone with nothing to import. The page fills in beside them. */
export default function ResumeWizard({ name, onClose, onBack, onDone }: Props) {
  const wizard = useWizard();
  const { step, at, answers, ideas, details, talents, strengths, written, cut, busy, errors, patch, setAnswers, setPlace } = wizard;
  const id = useId();
  const [opening, setOpening] = useState(false);
  const [back, setBack] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const tapped = useRef<DOMRect | null>(null);
  const writing = !!busy.write;
  const place: Place | undefined = answers.places[at];
  const where = `${step}-${step === 4 ? at : ''}-${writing}`;

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [where]);
  // A reload in the middle of a request comes back to a step with nothing loading
  useEffect(() => {
    if (step === 3) wizard.loadIdeas();
    if (step === 4) wizard.loadDetails();
    if (step === 5) wizard.loadTalents();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per step
  }, [step]);

  const go = (next: Step, index = 0) => {
    setBack(next < step || (next === step && index < at));
    patch({ step: next, at: index });
  };
  const previous = () => {
    if (step === 1) onBack();
    else if (step === 4 && at > 0) go(4, at - 1);
    else if (step === 5) go(answers.places.length ? 4 : 3, Math.max(0, answers.places.length - 1));
    else {
      // The page goes back to what they tapped, so that changes show on it
      if (step === 6) patch({ written: undefined, cut: [] });
      go((step - 1) as Step);
    }
  };
  const all = buildResume(answers, written);
  const sections = step === 6 ? all.filter((s) => s.content?.length) : all;
  const open = async () => {
    setOpening(true);
    if (await onDone(answers.goal.trim(), withoutCut(sections, cut))) wizard.finish();
    else setOpening(false);
  };
  const studied = !!(answers.level || answers.course.trim());
  const stuck = step === 3 && !answers.places.length && !studied;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (stuck || writing || opening) return;
    if (step === 6) open();
    else if (step === 5) wizard.write();
    else if (step === 4 && at < answers.places.length - 1) go(4, at + 1);
    else if (step === 3 && !answers.places.length) go(5);
    else go((step + 1) as Step);
  };

  const field = (key: string, label: string, value: string, set: (value: string) => void, placeholder: string, max: number, required = false) => (
    <div>
      <label htmlFor={`${id}-${key}`} className={LABEL}>{label}</label>
      <input
        id={`${id}-${key}`}
        value={value}
        onChange={(e) => set(e.target.value)}
        maxLength={max}
        required={required}
        // Spaces alone would pass `required`
        pattern={required ? '.*\\S.*' : undefined}
        placeholder={placeholder}
        autoComplete="off"
        enterKeyHint="next"
        className={FIELD}
      />
    </div>
  );
  const answer = (key: 'goal' | 'course' | 'school' | 'finish', label: string, placeholder: string, max: number) =>
    field(key, label, answers[key], (value) => setAnswers(() => ({ [key]: value })), placeholder, max, key === 'goal');
  const problem = (message: string | undefined, retry: () => void) =>
    message && (
      <div role="alert" className="mt-4 flex flex-wrap items-center gap-x-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
        <p className="py-1">{message}</p>
        <button type="button" onClick={retry} className="inline-flex min-h-11 items-center gap-1 font-semibold underline"><MdRefresh aria-hidden="true" />Try again</button>
      </div>
    );

  const addPlace = (title: string, kind: Place['kind']) =>
    setAnswers((old) => (old.places.length < MAX_PLACES ? { places: [...old.places, newPlace(old, title, kind)], made: old.made + 1 } : {}));
  const removePlace = (gone: Place) => setAnswers((old) => ({ places: old.places.filter((p) => p.id !== gone.id) }));
  const toggleSkill = (skill: string) =>
    setAnswers((old) =>
      includes(allSkills(old), skill)
        ? { skills: old.skills.filter((s) => !includes([s], skill)), places: old.places.map((p) => ({ ...p, tools: p.tools.filter((t) => !includes([t], skill)) })) }
        : { skills: [...old.skills, skill] }
    );

  const steps: Record<Step, { title: string; hint: string; body: () => ReactNode }> = {
    1: {
      title: 'What job do you want?',
      hint: 'Your best guess is fine. You can change it later.',
      body: () => (
        <>
          {answer('goal', 'Job title', 'e.g. Barista', 80)}
          <p className="mb-2 mt-5 text-sm text-ink/60">Or tap one</p>
          <Pills label="Common jobs">
            {JOBS.map((job) => <Pill key={job} on={includes([answers.goal], job)} onClick={() => setAnswers(() => ({ goal: job }))}>{job}</Pill>)}
          </Pills>
          <p className="mt-6 text-xs text-ink/60">
            AI suggests ideas and writes your resume. By clicking Next, you accept our{' '}
            <a href="/privacy-policy" target="_blank" rel="noopener" className="underline">Privacy Policy</a>.
          </p>
        </>
      ),
    },
    2: {
      title: 'What did you study?',
      hint: 'The highest or latest one. Still studying counts. Leave it blank to skip.',
      body: () => (
        <>
          <Pills label="Level">
            {LEVELS.map((level) => <Pill key={level} on={answers.level === level} onClick={() => setAnswers((old) => ({ level: old.level === level ? '' : level }))}>{level}</Pill>)}
          </Pills>
          <div className="mt-6 space-y-4">
            {answer('course', 'Course or subjects', 'e.g. MSc Computer Science', 120)}
            <div className="grid gap-4 sm:grid-cols-2">
              {answer('school', 'School', 'e.g. Riverside College', 120)}
              {answer('finish', 'Finish date', 'e.g. June 2027', 40)}
            </div>
          </div>
        </>
      ),
    },
    3: {
      title: 'Where have you picked up experience?',
      hint: `It does not have to be paid work. Pick up to ${MAX_PLACES}.`,
      body: () => {
        const full = answers.places.length >= MAX_PLACES;
        // Two jobs can share a title, so an idea stands for the first place that has its title
        const placeOf = (title: string) => answers.places.find((p) => includes([p.title], title));
        const typed = answers.places.filter((p) => !ideas.some((i) => placeOf(i.title) === p));
        return (
          <>
            {typed.length > 0 && (
              <div className="mb-3">
                <Pills label="Added by you">{typed.map((p) => <Pill key={p.id} on onClick={() => removePlace(p)}>{p.title}</Pill>)}</Pills>
              </div>
            )}
            {ideas.length > 0 && (
              <Pills label="Ideas">
                {ideas.map((idea) => {
                  const picked = placeOf(idea.title);
                  return <Pill key={idea.label} on={!!picked} disabled={full && !picked} onClick={() => (picked ? removePlace(picked) : addPlace(idea.title, idea.kind))}>{idea.label}</Pill>;
                })}
              </Pills>
            )}
            {busy.places ? <div className={ideas.length ? 'mt-4' : ''}><Waiting label="Finding places that fit you" /></div> : ideas.length > 0 && ideas.length < 30 && (
              <button type="button" onClick={() => wizard.loadIdeas(true)} className="btn-ghost mt-2 gap-1 px-2 text-sm"><MdRefresh aria-hidden="true" />More ideas</button>
            )}
            {problem(errors.places, () => wizard.loadIdeas(ideas.length > 0))}
            {!full && (
              <AddOwn
                label="Had a job already? Add each one"
                placeholder="e.g. Shop manager"
                onAdd={(title) => addPlace(title, 'job')}
              />
            )}
            {!stuck && !answers.places.length && <p className="mt-4 text-sm text-ink/60">{NUDGE}</p>}
            {stuck && <p className="mt-4 text-sm text-ink/60">Pick at least one, or go back and add what you studied.</p>}
          </>
        );
      },
    },
    4: {
      title: place?.title ?? '',
      hint: `${answers.places.length > 1 ? `${at + 1} of ${answers.places.length}. ` : ''}Tap everything you really did.`,
      body: () => {
        if (!place) return null;
        const found = details[place.id];
        const set = (change: (old: Place) => Partial<Place>) => setPlace(place.id, change);
        const tasks = [...(found?.tasks ?? []), ...place.tasks.filter((t) => !includes(found?.tasks ?? [], t))];
        const picked = place.tasks.length;
        return (
          <>
            <div className="mb-6 grid gap-4 sm:grid-cols-2">
              {field('where', 'Where (optional)', place.where, (value) => set(() => ({ where: value })), place.kind === 'job' ? 'e.g. Corner Cafe' : 'e.g. Riverside College', 120)}
              {field('when', 'When (optional)', place.when, (value) => set(() => ({ when: value })), 'e.g. 2024 to now', 40)}
            </div>
            {tasks.length > 0 && (
              <Pills label="What you did">
                {tasks.map((task) => <Pill key={task} on={includes(place.tasks, task)} disabled={picked >= 20 && !includes(place.tasks, task)} onClick={() => set((old) => ({ tasks: toggle(old.tasks, task) }))}>{task}</Pill>)}
              </Pills>
            )}
            {!found && busy.details && <Waiting label="Thinking of what people do there" />}
            {!found && !busy.details && (errors.details ? problem(errors.details, wizard.loadDetails) : problem('No ideas for this one yet. You can add your own.', wizard.loadDetails))}
            <p role="status" className="mt-3 text-sm text-ink/60">
              {picked ? `${picked} picked. ` : ''}{picked < 3 ? 'Three or more makes a stronger resume.' : 'Good, that is enough to write from.'}
            </p>
            {picked < 20 && <AddOwn label="Something else you did" placeholder="e.g. Trained two new starters" max={160} onAdd={(task) => set((old) => (includes(old.tasks, task) ? {} : { tasks: [...old.tasks, task] }))} />}
            {found && (
              <div className="mt-6 space-y-6">
                {found.asks.map(({ question, options }) => (
                  <div key={question}>
                    <p className={LABEL}>{question}</p>
                    <Pills label={question}>
                      {options.map((option) => (
                        <Pill key={option} on={place.facts[question] === option} onClick={() => set(({ facts }) => {
                          const { [question]: old, ...rest } = facts;
                          return { facts: old === option ? rest : { ...rest, [question]: option } };
                        })}>{option}</Pill>
                      ))}
                    </Pills>
                  </div>
                ))}
                {found.tools.length > 0 && (
                  <div>
                    <p className={LABEL}>What did you use?</p>
                    <Pills label="Tools">
                      {found.tools.map((tool) => <Pill key={tool} on={includes(place.tools, tool)} onClick={() => set((old) => ({ tools: toggle(old.tools, tool) }))}>{tool}</Pill>)}
                    </Pills>
                  </div>
                )}
                {found.prompt && field('about', found.prompt, place.about, (value) => set(() => ({ about: value })), 'A few words is enough', 300)}
                {found.win && field('win', found.win, place.win, (value) => set(() => ({ win: value })), 'Optional', 300)}
              </div>
            )}
          </>
        );
      },
    },
    5: {
      title: 'What are you good at?',
      hint: 'Tap only what you could show someone. Six to twelve is plenty.',
      body: () => {
        const mine = allSkills(answers);
        return (
          <>
            <Pills label="Skills">
              {[...mine.filter((s) => !includes(talents, s)), ...talents].map((skill) => <Pill key={skill} on={includes(mine, skill)} onClick={() => toggleSkill(skill)}>{skill}</Pill>)}
            </Pills>
            {busy.talents && <div className={mine.length ? 'mt-4' : ''}><Waiting label="Finding skills that match what you did" /></div>}
            {problem(errors.talents, wizard.loadTalents)}
            <AddOwn label="Languages, certificates or anything else" placeholder="e.g. Spanish, first aid certificate" max={60} onAdd={(skill) => !includes(mine, skill) && toggleSkill(skill)} />
            {(strengths.length > 0 || answers.strengths.length > 0) && (
              <div className="mt-8">
                <p className={LABEL}>What do people count on you for?</p>
                <p className="mb-3 text-sm text-ink/60">Pick up to {MAX_STRENGTHS}. They go into your summary.</p>
                <Pills label="What people count on you for">
                  {[...answers.strengths.filter((s) => !includes(strengths, s)), ...strengths].map((strength) => {
                    const on = includes(answers.strengths, strength);
                    return (
                      <Pill key={strength} on={on} disabled={!on && answers.strengths.length >= MAX_STRENGTHS} onClick={() => setAnswers((old) => ({ strengths: toggle(old.strengths, strength) }))}>
                        {strength[0].toUpperCase() + strength.slice(1)}
                      </Pill>
                    );
                  })}
                </Pills>
              </div>
            )}
            {!answers.places.some(isFilled) && (
              <div className="mt-8 rounded-lg border border-ink/10 bg-white px-4 py-3 text-sm text-ink/80">
                <p>{NUDGE}</p>
                <button type="button" onClick={() => go(answers.places.length ? 4 : 3)} className="min-h-11 font-semibold text-accent-text underline">Add something I did</button>
              </div>
            )}
            {errors.write && (
              <div role="alert" className="mt-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                <p>{errors.write}</p>
                <button type="button" onClick={() => go(6)} className="min-h-11 font-semibold underline">Carry on with my own words</button>
              </div>
            )}
          </>
        );
      },
    },
    6: {
      title: 'Is this all true?',
      hint: 'Tap a line on the page to cross it out. Keep only what you could talk about in an interview.',
      body: () => (
        <>
          <div className="lg:hidden"><WizardPage sections={sections} name={name} tapped={tapped} cut={cut} onCut={(key) => patch({ cut: toggle(cut, key) })} /></div>
          <p className="mt-4 text-sm text-ink/60">Your name, phone and email come next. You can edit every word in the editor.</p>
        </>
      ),
    },
  };
  const { title, hint, body } = steps[step];
  const lines = answers.places.reduce((n, p) => n + p.tasks.length, 0);

  return (
    <ModalShell
      isOpen
      onClose={onClose}
      labelledBy={`${id}-title`}
      closeOnBackdrop={false}
      initialFocusRef={heading}
      panelTestId="resume-wizard"
      overlayClassName="fixed inset-0 z-[9999] bg-chalk"
      panelClassName="ph-no-capture flex h-[100dvh] flex-col overflow-clip bg-chalk focus:outline-none"
    >
      <header className="flex items-center gap-4 border-b border-black/[0.06] bg-white px-4 py-2 sm:px-8">
        <div className="min-w-0 flex-1">
          <p className="mb-1.5 font-mono text-xs uppercase tracking-[0.15em] text-ink/60">
            {step === 6 ? 'Your resume' : `Step ${step} of 5`}
            {step < 6 && <span className="hidden sm:inline"> · {STEPS[step - 1]}</span>}
          </p>
          <div aria-hidden="true" className="flex max-w-xl gap-1.5">
            {STEPS.map((label, i) => {
              const part = step > i + 1 ? 1 : step === i + 1 ? (step === 4 ? (at + 1) / answers.places.length : 1) : 0;
              return (
                <span key={label} className="h-1.5 flex-1 overflow-clip rounded-full bg-ink/10">
                  <span className="block h-full origin-left rounded-full bg-accent transition-transform duration-500 motion-reduce:transition-none" style={{ transform: `scaleX(${part})` }} />
                </span>
              );
            })}
          </div>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-ink/60 hover:bg-black/5 hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-text">
          <MdClose aria-hidden="true" className="text-2xl" />
        </button>
      </header>

      <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,34rem)]">
        <form
          onSubmit={submit}
          onClickCapture={(e) => { tapped.current = (e.target as HTMLElement).closest('button')?.getBoundingClientRect() ?? null; }}
          className="flex min-h-0 flex-col">
          <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto overflow-x-clip overscroll-contain px-4 py-6 sm:px-8 lg:py-10">
            <div key={where} className="wiz-step mx-auto max-w-2xl" style={{ ['--from' as string]: back ? '-24px' : '24px' }}>
              {writing ? (
                <div className="space-y-4 rounded-xl bg-ink p-4 text-white sm:p-6" data-testid="wizard-writing">
                  <div>
                    <h2 id={`${id}-title`} ref={heading} tabIndex={-1} className="flex items-center gap-2 text-2xl font-extrabold tracking-tight focus:outline-none">
                      <AiMark onInk working className="h-6 w-6" />
                      Writing your resume
                    </h2>
                    <p role="status" className="mt-1 text-sm text-white/70">This takes about ten seconds.</p>
                  </div>
                  <ReadingLine texts={[answers.goal, ...answers.places.flatMap((p) => [p.about, ...p.tasks]), ...answers.skills].filter((t) => t.trim())} />
                  <div aria-hidden="true" className="flex gap-1">
                    {Array.from({ length: 12 }, (_, i) => <span key={i} data-state="reading" className="coach-cell min-w-0 max-w-10 flex-1" style={{ animationDelay: `${i * 130}ms` }} />)}
                  </div>
                </div>
              ) : (
                <>
                  <h2 id={`${id}-title`} ref={heading} tabIndex={-1} className="text-balance text-2xl font-extrabold tracking-tight text-ink focus:outline-none sm:text-3xl">{title}</h2>
                  <p className="mb-6 mt-1.5 text-base text-ink/60">{hint}</p>
                  {body()}
                </>
              )}
            </div>
          </div>

          <footer className="border-t border-black/[0.06] bg-white px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-8">
            {wizard.challenge && <p role="status" className="mx-auto mb-2 max-w-2xl text-sm font-semibold text-ink">Quick check: tick the box at the bottom of the screen.</p>}
            <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
              <button type="button" onClick={previous} disabled={writing || opening} className="btn-ghost gap-1 disabled:opacity-50"><MdArrowBack aria-hidden="true" /> Back</button>
              {step === 4 && lines > 0 && <p className="text-sm text-ink/60 lg:hidden">{lines} {lines === 1 ? 'line' : 'lines'} so far</p>}
              <button type="submit" disabled={stuck || writing || opening} className="btn-primary gap-2 whitespace-nowrap px-6 disabled:opacity-50">
                {step === 6 ? <>{opening ? 'Opening' : 'Open in the editor'} <MdArrowForward aria-hidden="true" /></>
                  : step === 5 ? <><AiMark /> {errors.write ? 'Try again' : 'Write my resume'}</>
                  : <>{step === 2 && !studied ? 'Skip' : 'Next'} <MdArrowForward aria-hidden="true" /></>}
              </button>
            </div>
          </footer>
        </form>

        <aside
          aria-label="Your resume so far"
          className="hidden min-h-0 border-l border-black/[0.06] bg-chalk-dark p-6 lg:block"
        >
          <WizardPage sections={sections} name={name} tapped={tapped} cut={cut} onCut={step === 6 ? (key) => patch({ cut: toggle(cut, key) }) : undefined} />
        </aside>
      </div>
    </ModalShell>
  );
}
