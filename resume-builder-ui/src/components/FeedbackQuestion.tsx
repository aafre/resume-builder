import { useEffect, useId, useRef, useState } from 'react';
import { toast } from 'react-hot-toast';
import { Check, X } from 'lucide-react';
import { trackFeedbackAnswered } from '../lib/analytics';

// Fixed answers only, never free text: the privacy policy promises no resume
// content or contact details reach analytics.
const QUESTIONS = {
  post_download: {
    prompt: 'What nearly stopped you?',
    answers: [
      { id: 'nothing', label: 'Nothing, it was easy' },
      { id: 'import', label: 'Importing my resume' },
      { id: 'designs', label: 'Too few designs' },
      { id: 'word', label: 'I needed a Word file' },
      { id: 'editor', label: 'The editor was confusing' },
      { id: 'trust', label: "I wasn't sure it was free" },
      { id: 'other', label: 'Something else' },
    ],
  },
  exit_without_download: {
    prompt: 'What stopped you downloading?',
    answers: [
      // Short labels: this one is a toast, and must not fill a phone screen
      { id: 'later', label: 'Not finished' },
      { id: 'import', label: 'Import failed' },
      { id: 'designs', label: 'Few designs' },
      { id: 'word', label: 'Need Word' },
      { id: 'editor', label: 'Hard to use' },
      { id: 'pdf', label: 'PDF looked off' },
      { id: 'other', label: 'Other' },
    ],
  },
} as const;

type QuestionId = keyof typeof QUESTIONS;

export type Feedback = {
  [Q in QuestionId]: { question: Q; answer: (typeof QUESTIONS)[Q]['answers'][number]['id'] };
}[QuestionId];

const THANKS = 'Thanks, that helps.';

/** One-tap question. In a toast, `onAnswered` replaces the inline thanks. */
export default function FeedbackQuestion({ question, onAnswered }: { question: QuestionId; onAnswered?: () => void }) {
  const [answered, setAnswered] = useState(false);
  const promptId = useId();
  const thanksRef = useRef<HTMLParagraphElement>(null);
  const { prompt, answers } = QUESTIONS[question];
  const inToast = !!onAnswered;
  const button = inToast
    ? 'border-white/30 text-white hover:bg-white/10 focus-visible:ring-accent'
    : 'border-black/[0.08] bg-white text-ink hover:bg-chalk-dark focus-visible:ring-accent-text';

  // The tapped button unmounts; keep focus here instead of dropping to <body>
  useEffect(() => {
    if (answered) thanksRef.current?.focus();
  }, [answered]);

  return (
    <div className={inToast ? '' : 'text-center'}>
      {!answered && (
        <div role="group" aria-labelledby={promptId}>
          <p id={promptId} className="mb-2 text-sm font-semibold">
            {prompt}
          </p>
          <div className={`flex flex-wrap gap-2 ${inToast ? '' : 'justify-center'}`}>
            {answers.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur(); // or the focus pause outlives the toast
                  trackFeedbackAnswered({ question, answer: id } as Feedback);
                  if (onAnswered) onAnswered();
                  else setAnswered(true);
                }}
                className={`min-h-11 rounded-lg border px-3 text-sm focus:outline-none focus-visible:ring-2 transition-colors ${button}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
      {/* Always mounted so the live region exists before its text changes */}
      <p ref={thanksRef} tabIndex={-1} aria-live="polite" className="text-sm font-normal text-ink focus:outline-none">
        {answered && (
          <>
            <Check className="mr-1.5 inline h-4 w-4 text-accent-text" strokeWidth={3} aria-hidden="true" />
            {THANKS}
          </>
        )}
      </p>
    </div>
  );
}

/** The exit question as a toast body. */
export function ExitQuestionBody({ id }: { id: string }) {
  return (
    <div>
      <FeedbackQuestion
        question="exit_without_download"
        onAnswered={() => {
          toast.remove(id);
          toast.success(THANKS);
        }}
      />
      <button
        type="button"
        onClick={(e) => {
          e.currentTarget.blur(); // or the focus pause outlives the toast
          toast.dismiss(id);
        }}
        aria-label="Dismiss"
        className="absolute right-1 top-0.5 inline-flex h-11 w-11 items-center justify-center rounded-lg text-white/60 hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
