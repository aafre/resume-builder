import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { useResumeCoach, type ResumeCoach } from '../../hooks/useResumeCoach';
import { lineKey } from '../../utils/resumeReview';
import { markdownToHtml } from '../../utils/tiptapConfig';
import { toastUndo } from '../../utils/undoToast';
import { morphWords } from '../../utils/wordMorph';

const plain = (markdown: string) =>
  new DOMParser().parseFromString(markdownToHtml(markdown), 'text/html').body.textContent ?? '';

/** The suggested line, with the words the old one did not have picked out. */
export function NewWords({ before, after }: { before: string; after: string }) {
  const key = (word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const old = new Set(plain(before).split(/\s+/).map(key));
  return (
    <>
      {plain(after)
        .split(/(\s+)/)
        .map((word, i) =>
          key(word) && !old.has(key(word)) ? (
            <mark key={i} className="rounded-sm bg-accent/20 text-ink">
              {word}
            </mark>
          ) : (
            word
          )
        )}
    </>
  );
}

/** A question whose answer becomes the line. */
export function AnswerForm({ question, submitLabel, onSubmit, onSkip }: {
  question: string;
  submitLabel: string;
  onSubmit: (answer: string) => Promise<void>;
  onSkip?: () => void;
}) {
  const id = useId();
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !value.trim()) return;
    setBusy(true);
    setProblem('');
    try {
      await onSubmit(value.trim());
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-edit-field">
      <label htmlFor={id} className="block text-sm font-semibold text-ink">
        {question}
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id={id}
          data-coach-first
          type="text"
          value={value}
          maxLength={300}
          readOnly={busy}
          onChange={(event) => setValue(event.target.value)}
          placeholder="A few words is enough"
          className="min-h-11 min-w-0 flex-[1_1_14rem] rounded-lg border border-gray-300 bg-white px-3 text-base text-ink placeholder:text-ink/60 focus:outline-none focus:ring-2 focus:ring-accent-text sm:text-sm"
        />
        <button type="submit" aria-disabled={busy || !value.trim()} className="btn-secondary px-4 text-sm aria-disabled:opacity-60">
          {busy ? 'Writing...' : submitLabel}
        </button>
        {onSkip && (
          <button type="button" onClick={onSkip} className="btn-ghost text-sm">
            Skip
          </button>
        )}
      </div>
      <p role="alert" className="text-sm text-red-700 empty:hidden">
        {problem}
      </p>
    </form>
  );
}

function Suggestion({ text, coach }: { text: string; coach: ResumeCoach }) {
  const key = lineKey(text);
  const note = coach.notes.get(key);
  const lead = coach.leads.get(key);

  if (note?.kind === 'kept') {
    return (
      <p className="flex items-center gap-1 text-sm text-ink/60">
        <Check className="h-4 w-4 text-accent-text" aria-hidden="true" /> Improved
        <button type="button" onClick={() => coach.undo(text)} className="btn-ghost text-sm">
          Undo
        </button>
      </p>
    );
  }
  return (
    <>
      {note?.kind === 'rewrite' && (
        <div className="space-y-edit-field">
          <p className="text-sm text-ink/60">{note.why}</p>
          <p className="max-w-[70ch] text-base text-ink">
            <NewWords before={text} after={note.text} />
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" data-coach-first onClick={() => coach.keep(text)} className="btn-primary px-4 text-sm">
              Use this
            </button>
            <button type="button" onClick={() => coach.dismiss(text)} className="btn-ghost text-sm">
              Keep mine
            </button>
          </div>
        </div>
      )}
      {note?.kind === 'ask' && (
        <AnswerForm
          question={note.question}
          submitLabel="Write it"
          onSubmit={(said) => coach.answer(text, said)}
          onSkip={() => coach.dismiss(text)}
        />
      )}
      {lead && !note && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-ink">
          <p className="min-w-0 flex-[1_1_14rem]">
            <span className="font-semibold">Your best line for this job title.</span> {lead}
          </p>
          <button
            type="button"
            data-coach-first
            onClick={() => toastUndo('Moved to the top', coach.lead(text))}
            className="btn-secondary px-4 text-sm"
          >
            Move to top
          </button>
          <button type="button" onClick={() => coach.dismiss(text)} className="btn-ghost text-sm">
            Leave it
          </button>
        </div>
      )}
    </>
  );
}

/** Wraps one resume line's field and shows what the review found, right under it. */
export default function CoachLine({ text, children }: { text: string; children: ReactNode }) {
  const coach = useResumeCoach();
  const ref = useRef<HTMLDivElement>(null);
  const key = lineKey(typeof text === 'string' ? text : '');
  const register = coach?.register;
  const takeSnapshot = coach?.takeSnapshot;

  useEffect(() => {
    if (!key || !register) return;
    register(key, ref.current);
    return () => register(key, null);
  }, [key, register]);

  // Runs after the field below has taken the new text
  useEffect(() => {
    const snapshot = takeSnapshot?.(key);
    if (snapshot && ref.current) morphWords(ref.current, snapshot.words, snapshot.delay);
  }, [key, takeSnapshot]);

  if (!coach || !key) return <>{children}</>;

  const has = coach.notes.has(key) || coach.leads.has(key);
  const strong = coach.phase === 'ready' && !has && coach.read.has(key) && !coach.fixes.has(key);
  return (
    // ph-no-capture: resume text and answers stay out of analytics
    <div className="ph-no-capture">
      <div ref={ref} className={`relative ${coach.phase === 'reading' ? 'coach-reading' : ''} ${strong ? 'coach-strong' : ''}`}>
        {children}
        {strong && (
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-accent-text">
            <Check className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">Strong line</span>
          </span>
        )}
      </div>
      {has && (
        <div className="coach-note px-1 pb-2 pt-3">
          <Suggestion text={text} coach={coach} />
        </div>
      )}
    </div>
  );
}
