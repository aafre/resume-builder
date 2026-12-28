import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { ArrowUpToLine, Check, Plus, SkipForward, Undo2, X } from 'lucide-react';
import { useResumeCoach, type ResumeCoach } from '../../hooks/useResumeCoach';
import { lineKey } from '../../utils/resumeReview';
import { markdownToHtml } from '../../utils/tiptapConfig';
import { toastUndo } from '../../utils/undoToast';
import { morphWords } from '../../utils/wordMorph';
import AiMark from '../icons/AiMark';
import Tip from '../shared/Tip';

export const plain = (markdown: string) =>
  new DOMParser().parseFromString(markdownToHtml(markdown), 'text/html').body.textContent ?? '';

/** Everything the app says sits on black under this label, so it cannot pass for resume text. */
export function AiLabel({ children, tip, working }: { children: string; tip: string; working?: boolean }) {
  return (
    <Tip info text={tip}>
      <button
        type="button"
        aria-label={`${children}. ${tip}`}
        className="-my-2 inline-flex min-h-11 cursor-help items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 py-1 pl-2 pr-3 text-[13px] font-bold text-white">
          <AiMark onInk working={working} className="h-4 w-4" />
          {children}
        </span>
      </button>
    </Tip>
  );
}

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
            <mark key={i} className="bg-transparent font-semibold text-accent">
              {word}
            </mark>
          ) : (
            word
          )
        )}
    </>
  );
}

/** A question whose answer becomes the line. Sits on black. */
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
      <label htmlFor={id} className="block text-sm font-semibold text-white">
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
          className="min-h-11 min-w-0 flex-[1_1_14rem] rounded-lg border border-gray-300 bg-white px-3 text-base text-ink placeholder:text-ink/60 focus:outline-none focus:ring-2 focus:ring-accent-text lg:text-sm"
        />
        <button type="submit" aria-disabled={busy || !value.trim()} className="btn-primary gap-2 px-4 text-sm aria-disabled:opacity-60">
          <AiMark working={busy} className="h-4 w-4" />
          {busy ? 'Writing...' : submitLabel}
        </button>
        {onSkip && (
          <button type="button" onClick={onSkip} className="btn-on-ink">
            <SkipForward className="h-4 w-4" aria-hidden="true" />
            Skip
          </button>
        )}
      </div>
      <p role="alert" className="text-sm text-red-300 empty:hidden">
        {problem}
      </p>
    </form>
  );
}

const TIPS = {
  rewrite: 'AI wrote this. Green words are new. Your line stays as it is until you press Use this.',
  ask: 'One more detail would make this line stronger. Only you know it, so AI asks.',
  lead: 'Recruiters often read only the first line under a job.',
  kept: 'You accepted AI wording here. Undo brings your own line back.',
} as const;

function Suggestion({ text, coach }: { text: string; coach: ResumeCoach }) {
  const key = lineKey(text);
  const note = coach.notes.get(key);
  const lead = coach.leads.get(key);
  const kept = coach.kept.get(key);
  const [asking, setAsking] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  // The press that opened the question is gone, so focus moves to the answer
  useEffect(() => {
    if (asking) root.current?.querySelector('input')?.focus();
  }, [asking]);

  const leave = (label: string, Icon = X) => (
    <button type="button" onClick={() => coach.dismiss(text)} className="btn-on-ink">
      <Icon className="h-4 w-4" aria-hidden="true" />
      {label}
    </button>
  );

  // The words themselves are the news here, so this stays a slim tag under them
  if (!note && kept) {
    return (
      <div className="inline-flex items-center rounded-lg bg-ink pl-2 text-white">
        <AiLabel tip={TIPS.kept}>Changed by AI</AiLabel>
        <Tip text="Undo" className="ml-1">
          <button type="button" aria-label="Undo" onClick={() => coach.undoLine(text)} className="btn-on-ink w-11 px-0">
            <Undo2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </Tip>
      </div>
    );
  }

  let label = '';
  let tip = '';
  let why = '';
  let body: ReactNode = null;
  if (note?.kind === 'ask' && asking) {
    label = 'Could say more';
    tip = TIPS.ask;
    body = (
      <AnswerForm
        question={note.question}
        submitLabel="Write it"
        onSubmit={async (said) => {
          await coach.answer(text, said);
          setAsking(false);
        }}
        onSkip={() => coach.dismiss(text)}
      />
    );
  } else if (note) {
    label = note.text ? 'AI suggestion' : 'Could say more';
    tip = note.text ? TIPS.rewrite : TIPS.ask;
    why = note.why;
    body = (
      <>
        {note.text && (
          <p className="max-w-[70ch] break-words text-base text-white">
            <NewWords before={text} after={note.text} />
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {note.text && (
            <button type="button" data-coach-first onClick={() => coach.keep([key])} className="btn-primary gap-2 px-4 text-sm">
              <Check className="h-4 w-4" aria-hidden="true" />
              Use this
            </button>
          )}
          {note.kind === 'ask' && (
            <button
              type="button"
              data-coach-first={note.text ? undefined : true}
              onClick={() => setAsking(true)}
              className={note.text ? 'btn-on-ink' : 'btn-primary gap-2 px-4 text-sm'}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add a detail
            </button>
          )}
          {note.text ? leave('Keep mine') : leave('Skip', SkipForward)}
        </div>
      </>
    );
  } else if (lead) {
    label = 'Strongest line';
    tip = TIPS.lead;
    why = lead;
    body = (
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          data-coach-first
          onClick={() => {
            const moved = coach.lead(text);
            if (moved) toastUndo('Moved to the top', () => coach.undo(moved));
          }}
          className="btn-primary gap-2 px-4 text-sm"
        >
          <ArrowUpToLine className="h-4 w-4" aria-hidden="true" />
          Move to top
        </button>
        {leave('Leave it')}
      </div>
    );
  }

  return (
    <div ref={root} className="flex flex-col gap-3 rounded-xl bg-ink p-4 text-white">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <AiLabel tip={tip}>{label}</AiLabel>
        {why && <p className="min-w-0 text-sm text-white/70">{why}</p>}
      </div>
      {body}
    </div>
  );
}

/** Wraps one resume line's field and shows what the review found, right under it. */
export default function CoachLine({ text, children }: { text: string; children: ReactNode }) {
  const coach = useResumeCoach();
  const ref = useRef<HTMLDivElement>(null);
  const noteRef = useRef<HTMLDivElement>(null);
  const waiting = useRef(false);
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

  // The button goes once its suggestion is here, so focus follows, unless the person has moved on
  const note = coach?.notes.get(key);
  useEffect(() => {
    if (!note || !waiting.current) return;
    waiting.current = false;
    if (document.activeElement === document.body) {
      noteRef.current?.querySelector<HTMLElement>('[data-coach-first]')?.focus({ preventScroll: true });
    }
  }, [note]);

  if (!coach || !key) return <>{children}</>;

  const has = coach.notes.has(key) || coach.kept.has(key) || coach.leads.has(key);
  const strong = coach.phase === 'ready' && !has && coach.read.has(key) && !coach.fixes.has(key);
  const busy = coach.refining.has(key);
  const reading = coach.phase === 'reading';
  const canRefine = !note && coach.canRefine(text);
  const label = busy ? 'AI is rewriting this line' : 'Rewrite this line with AI';
  return (
    // ph-no-capture: resume text and answers stay out of analytics
    <div className="ph-no-capture scroll-mb-[calc(var(--mobile-action-bar-height)+var(--review-dock-height,0rem)+1.5rem)]">
      <div
        ref={ref}
        style={reading ? ({ '--line': coach.outline.findIndex((line) => line.key === key) % 8 } as CSSProperties) : undefined}
        className={`relative ${reading || busy ? 'coach-reading' : ''} ${canRefine || strong ? 'coach-room' : ''} focus:outline-none`}
      >
        {children}
        {strong && (
          <Tip info text="Strong line. Nothing to change." align="right" className="!absolute right-0 top-1/2 -translate-y-1/2">
            <span className="inline-flex h-11 w-11 items-center justify-center text-accent-text">
              <Check className="h-4 w-4" strokeWidth={3} aria-hidden="true" />
              <span className="sr-only">Strong line</span>
            </span>
          </Tip>
        )}
        {canRefine && (
          <Tip text={label} align="right" className="!absolute right-0 top-1/2 -translate-y-1/2">
            <button
              type="button"
              aria-label={label}
              aria-disabled={busy || reading}
              onClick={async () => {
                waiting.current = true;
                if (!(await coach.refine(text))) waiting.current = false;
              }}
              className="relative inline-flex h-11 w-11 items-center justify-center rounded-lg text-ink transition-colors duration-150 hover:bg-chalk-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text aria-disabled:opacity-50"
            >
              <AiMark working={busy} />
            </button>
          </Tip>
        )}
      </div>
      {has && (
        <div ref={noteRef} className="coach-note pt-2">
          <Suggestion key={key} text={text} coach={coach} />
        </div>
      )}
    </div>
  );
}
