import { useEffect, useId, useRef, useState } from 'react';
import { toast, useToaster } from 'react-hot-toast';
import { X } from 'lucide-react';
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

/** One-tap question. `dark` is for ink grounds (toasts). */
export default function FeedbackQuestion({ question, dark = false }: { question: QuestionId; dark?: boolean }) {
  const [answered, setAnswered] = useState(false);
  const promptId = useId();
  const thanksRef = useRef<HTMLParagraphElement>(null);
  const { prompt, answers } = QUESTIONS[question];
  const button = dark
    ? 'border-white/30 text-white hover:bg-white/10 focus-visible:ring-accent'
    : 'border-black/[0.08] bg-white text-ink hover:bg-chalk-dark focus-visible:ring-accent-text';

  // The tapped button unmounts; keep focus here instead of dropping to <body>
  useEffect(() => {
    if (answered) thanksRef.current?.focus();
  }, [answered]);

  return (
    <div>
      {!answered && (
        <div role="group" aria-labelledby={promptId}>
          <p id={promptId} className="mb-2 text-sm font-semibold">
            {prompt}
          </p>
          <div className="flex flex-wrap gap-2">
            {answers.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  trackFeedbackAnswered({ question, answer: id } as Feedback);
                  setAnswered(true);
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
      <p ref={thanksRef} tabIndex={-1} aria-live="polite" className="text-sm focus:outline-none">
        {answered ? 'Thanks, that helps.' : ''}
      </p>
    </div>
  );
}

/** The exit question as a toast body. */
export function ExitQuestionBody({ id }: { id: string }) {
  // Pause the timer while focused, as undoToast does
  const { handlers } = useToaster();
  return (
    <div className="flex items-start gap-2" onFocus={handlers.startPause} onBlur={handlers.endPause}>
      <FeedbackQuestion question="exit_without_download" dark />
      <button
        type="button"
        onClick={() => toast.dismiss(id)}
        aria-label="Dismiss"
        className="-mr-1 -mt-1 inline-flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-lg text-white/60 hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
