import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { MdAdd, MdArrowBack, MdArrowForward, MdClose } from 'react-icons/md';
import { useAuth } from '../contexts/AuthContext';
import { requestStart } from '../services/tailor';
import type { Section } from '../types';
import { buildFirstResume, KINDS, MAX_DONE, startRequest, type Answers, type Block, type Done } from '../utils/firstResume';
import AiMark from './icons/AiMark';
import ReadingLine from './shared/ReadingLine';

const FIELD =
  'ph-no-capture w-full min-h-11 px-4 py-2.5 bg-white border border-gray-300 rounded-lg text-base text-ink placeholder:text-ink/60 focus:outline-none focus:ring-2 focus:ring-accent-text';
const LABEL = 'block text-sm font-medium text-ink mb-1.5';

interface Props {
  answers: Answers;
  onChange: (update: (old: Answers) => Answers) => void;
  onBack: () => void;
  /** Resolves false when the resume could not be created. */
  onDone: (title: string, sections: Section[]) => Promise<boolean>;
}

/** Three questions for someone with no resume. Lives inside TemplateStartModal, which keeps the answers. */
export default function StartQuestions({ answers, onChange, onBack, onDone }: Props) {
  const { session } = useAuth();
  const id = useId();
  const [step, setStep] = useState(1);
  const [writing, setWriting] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const [added, setAdded] = useState('');
  // Closing the window must not open an editor later
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  useEffect(() => heading.current?.focus(), [step, writing]);
  useEffect(() => {
    if (added) document.getElementById(`${id}-${added}-notes`)?.focus();
  }, [added, id]);

  const set = (field: 'goal' | 'course' | 'school' | 'finish') => (event: { target: { value: string } }) => {
    const { value } = event.target;
    onChange((old) => ({ ...old, [field]: value }));
  };
  const setDone = (which: string, change: Partial<Done>) =>
    onChange((old) => ({ ...old, done: old.done.map((d) => (d.id === which ? { ...d, ...change } : d)) }));
  const add = ({ kind, title }: (typeof KINDS)[number]) => {
    const next = `d${Math.max(0, ...answers.done.map((d) => Number(d.id.slice(1)))) + 1}`;
    onChange((old) => ({ ...old, done: [...old.done, { id: next, kind, title, where: '', when: '', notes: '' }] }));
    setAdded(next);
  };

  const finish = async (blocks: Block[]) => {
    setWriting(true);
    // On success this unmounts with the page
    if (!(await onDone(answers.goal.trim(), buildFirstResume(answers, blocks))) && open.current) setWriting(false);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (step < 3) return setStep(step + 1);
    const request = startRequest(answers);
    if (!request.items.length) return finish([]);
    if (!session) return setError('Still getting ready. Try again in a moment.');
    setError('');
    setStatus('');
    setWriting(true);
    try {
      const blocks = await requestStart({
        ...request,
        accessToken: session.access_token,
        onChallenge: () => setStatus('Quick check: tick the box at the bottom of the screen.'),
      });
      if (open.current) await finish(blocks);
    } catch (e) {
      if (!open.current) return;
      setError((e as Error).message);
      setWriting(false);
    }
  };

  if (writing) {
    const texts = [answers.goal, answers.course, ...answers.done.map((d) => d.notes)].filter((t) => t.trim());
    return (
      <div className="space-y-4 rounded-xl bg-ink p-4 text-white sm:p-6" data-testid="start-writing">
        <div>
          <h3 ref={heading} tabIndex={-1} className="flex items-center gap-2 text-2xl font-extrabold tracking-tight focus:outline-none">
            <AiMark onInk working className="h-6 w-6" />
            Writing your resume
          </h3>
          <p role="status" className="mt-1 text-sm text-white/70">{status || 'This takes about ten seconds.'}</p>
        </div>
        <ReadingLine texts={texts} />
        <div aria-hidden="true" className="flex gap-1">
          {Array.from({ length: 12 }, (_, i) => (
            <span key={i} data-state="reading" className="coach-cell min-w-0 max-w-10 flex-1" style={{ animationDelay: `${i * 130}ms` }} />
          ))}
        </div>
      </div>
    );
  }

  const field = (name: 'goal' | 'course' | 'school' | 'finish', label: ReactNode, placeholder: string, max: number) => (
    <div>
      <label htmlFor={`${id}-${name}`} className={LABEL}>{label}</label>
      <input
        id={`${id}-${name}`}
        value={answers[name]}
        onChange={set(name)}
        maxLength={max}
        required={name === 'goal'}
        // Spaces alone would pass `required`
        pattern={name === 'goal' ? '.*\\S.*' : undefined}
        placeholder={placeholder}
        className={FIELD}
      />
    </div>
  );
  const title = ['What job do you want?', 'What do you study?', 'What have you done?'][step - 1];
  const hint = [
    'Your first one is fine. You can change it later.',
    'Or the last thing you studied. Leave it blank to skip.',
    'It does not have to be a paid job. Tap all that fit, then say what you did in your own words.',
  ][step - 1];

  return (
    <form onSubmit={submit}>
      <p className="font-mono text-xs uppercase tracking-[0.15em] text-ink/60">Question {step} of 3</p>
      <h3 ref={heading} tabIndex={-1} className="mt-1 text-xl font-extrabold text-ink focus:outline-none">{title}</h3>
      <p className="mt-1 mb-5 text-sm text-ink/60">{hint}</p>

      {step === 1 && field('goal', 'Job title', 'e.g. Barista', 80)}

      {step === 2 && (
        <div className="space-y-4">
          {field('course', 'Course or subjects', 'e.g. A levels in Business and Art', 120)}
          <div className="grid gap-4 sm:grid-cols-2">
            {field('school', 'School or college', 'e.g. Riverside College', 120)}
            {field('finish', 'Finish date', 'e.g. June 2027', 40)}
          </div>
        </div>
      )}

      {step === 3 && (
        <>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Things you have done">
            {KINDS.map((k) => (
              <button
                key={k.kind}
                type="button"
                onClick={() => add(k)}
                disabled={answers.done.length >= MAX_DONE}
                className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium text-ink hover:border-ink/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-text disabled:opacity-50"
              >
                <MdAdd aria-hidden="true" className="text-lg" />
                {k.label}
              </button>
            ))}
          </div>
          <ul className="mt-4 space-y-4">
            {answers.done.map((d) => {
              const kind = KINDS.find((k) => k.kind === d.kind)!;
              const input = (name: 'title' | 'where' | 'when', label: string, placeholder: string, max: number) => (
                <div>
                  <label htmlFor={`${id}-${d.id}-${name}`} className={LABEL}>{label}</label>
                  <input
                    id={`${id}-${d.id}-${name}`}
                    value={d[name]}
                    onChange={(event) => setDone(d.id, { [name]: event.target.value })}
                    maxLength={max}
                    placeholder={placeholder}
                    className={FIELD}
                  />
                </div>
              );
              return (
                <li key={d.id} className="rounded-xl bg-chalk-dark p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <h4 className="font-semibold text-ink">{kind.label}</h4>
                    <button
                      type="button"
                      aria-label={`Remove ${kind.label}`}
                      onClick={() => {
                        onChange((old) => ({ ...old, done: old.done.filter((o) => o.id !== d.id) }));
                        heading.current?.focus();
                      }}
                      className="-mr-2 inline-flex h-11 w-11 items-center justify-center rounded-lg text-ink/60 hover:bg-black/5 hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-text"
                    >
                      <MdClose aria-hidden="true" className="text-xl" />
                    </button>
                  </div>
                  <label htmlFor={`${id}-${d.id}-notes`} className={LABEL}>What did you do?</label>
                  <textarea
                    id={`${id}-${d.id}-notes`}
                    value={d.notes}
                    onChange={(event) => setDone(d.id, { notes: event.target.value })}
                    maxLength={600}
                    rows={2}
                    required
                    placeholder={kind.hint}
                    className={`${FIELD} resize-y`}
                  />
                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    {input('title', 'Role', 'e.g. Cashier', 80)}
                    {input('where', 'Where (optional)', 'e.g. Corner Cafe', 120)}
                    {input('when', 'When (optional)', 'e.g. 2025 to now', 40)}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {error && (
        <div role="alert" className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p>{error}</p>
          <button type="button" onClick={() => finish([])} className="mt-1 min-h-11 font-semibold underline">
            Carry on with my own words
          </button>
        </div>
      )}

      <div className="mt-6 flex items-center justify-between gap-3">
        <button type="button" onClick={() => (step === 1 ? onBack() : setStep(step - 1))} className="btn-ghost gap-1">
          <MdArrowBack aria-hidden="true" /> Back
        </button>
        <button type="submit" disabled={step === 3 && !answers.done.length} className="btn-primary gap-2 px-6 disabled:opacity-50">
          {step < 3 ? <>Next <MdArrowForward aria-hidden="true" /></> : <><AiMark /> {error ? 'Try again' : 'Write my resume'}</>}
        </button>
      </div>
      {step === 3 && (
        <p className="mt-3 text-right text-xs text-ink/60">
          By clicking Write my resume, you accept our{' '}
          <a href="/privacy-policy" target="_blank" rel="noopener" className="underline">Privacy Policy</a>.
        </p>
      )}
    </form>
  );
}
