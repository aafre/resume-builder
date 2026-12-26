import { useId, useRef, useState } from 'react';
import { toast } from 'react-hot-toast';
import { useAuth } from '../contexts/AuthContext';
import type { UseIconRegistryReturn } from '../hooks/useIconRegistry';
import { useResumeCreate } from '../hooks/useResumeCreate';
import { trackTailorApplied } from '../lib/analytics';
import { requestTailoring, TailorError } from '../services/tailor';
import type { ContactInfo, Section } from '../types';
import { applyEdits, collectItems, newKeywords } from '../utils/tailorResume';
import { markdownToHtml } from '../utils/tiptapConfig';

const MIN_JOB = 50;
const MAX_JOB = 8000;

interface Suggestion {
  id: string;
  context?: string;
  /** The text that was sent. */
  original: string;
  text: string;
  /** Job keywords this adds that the resume did not have. */
  added: string[];
  accepted: boolean;
}

type State =
  | { step: 'idle' }
  | { step: 'loading'; challenge: boolean }
  | { step: 'error'; message: string }
  | { step: 'review'; job: string; suggestions: Suggestion[] };

const plain = (markdown: string) =>
  new DOMParser().parseFromString(markdownToHtml(markdown), 'text/html').body.textContent ?? '';

interface TailorSuggestionsProps {
  jobText: string;
  /** What keyword matching reads. */
  resumeText: string;
  /** Missing keywords the person tapped as theirs. */
  confirmed: string[];
  contactInfo: ContactInfo | null;
  sections: Section[];
  templateId: string;
  iconRegistry: UseIconRegistryReturn;
  setSections: (sections: Section[]) => void;
  onAsk: () => void;
  onClose: () => void;
}

/** AI rewordings of the person's own lines, each one theirs to take or leave. */
export default function TailorSuggestions({
  jobText,
  resumeText,
  confirmed,
  contactInfo,
  sections,
  templateId,
  iconRegistry,
  setSections,
  onAsk,
  onClose,
}: TailorSuggestionsProps) {
  const { session } = useAuth();
  const { createResume, creating } = useResumeCreate();
  const [state, setState] = useState<State>({ step: 'idle' });
  const [notice, setNotice] = useState('');
  const challengeRef = useRef<HTMLDivElement>(null);
  const hintId = useId();

  const job = jobText.trim();
  const loading = state.step === 'loading';
  const tooShort = job.length < MIN_JOB;

  const suggest = async () => {
    if (loading || tooShort) return;
    setNotice('');
    const items = collectItems(sections);
    if (!session) return setState({ step: 'error', message: 'Still getting ready. Try again in a moment.' });
    if (items.length === 0) {
      return setState({ step: 'error', message: 'Add a summary or some experience bullets first.' });
    }

    onAsk();
    setState({ step: 'loading', challenge: false });
    // There is no abort. A result landing after the modal closed goes to unmounted state.
    try {
      const edits = await requestTailoring({
        job,
        items,
        confirmed,
        accessToken: session.access_token,
        challengeParent: challengeRef.current ?? undefined,
        onChallenge: () => setState({ step: 'loading', challenge: true }),
      });
      const theirs = [resumeText, ...confirmed].join('\n');
      const sent = new Map(items.map((item) => [item.id, item]));
      setState({
        step: 'review',
        job,
        suggestions: edits.map((edit) => {
          const { text: original, context } = sent.get(edit.id)!;
          const added = newKeywords(edit, original, theirs, job);
          return { ...edit, original, context, added, accepted: added.length === 0 };
        }),
      });
    } catch (error) {
      const message = error instanceof TailorError ? error.message : 'Could not get suggestions. Please try again.';
      setState({ step: 'error', message });
    }
  };

  // Suggestions belong to the posting they were written for
  const stale = state.step === 'review' && state.job !== job;
  const suggestions = state.step === 'review' && !stale ? state.suggestions : [];
  const acceptedCount = suggestions.filter((s) => s.accepted).length;

  const toggle = (id: string) => {
    setNotice('');
    setState({
      step: 'review',
      job,
      suggestions: suggestions.map((s) => (s.id === id ? { ...s, accepted: !s.accepted } : s)),
    });
  };

  /** Accepted rewordings whose line still reads as it did when it was sent. */
  const stillCurrent = () => {
    const current = new Map(collectItems(sections).map((item) => [item.id, item.text]));
    const edits = suggestions.filter((s) => s.accepted && current.get(s.id) === s.original);
    const skipped = acceptedCount - edits.length;
    if (edits.length === 0) {
      setNotice('Nothing was applied, because that text changed since you asked. Press Suggest edits again.');
    }
    return { edits, note: skipped ? ` Skipped ${skipped} because that text had changed.` : '' };
  };

  const applied = (accepted: number, target: 'copy' | 'current', message: string) => {
    trackTailorApplied({ accepted, offered: suggestions.length, target });
    toast.success(message);
  };

  const applyHere = () => {
    const { edits, note } = stillCurrent();
    if (edits.length === 0) return;
    setSections(applyEdits(sections, edits));
    applied(edits.length, 'current', `Suggestions applied to this resume.${note}`);
    onClose();
  };

  const saveCopy = async () => {
    const { edits, note } = stillCurrent();
    if (edits.length === 0) return;
    setNotice('');
    const icons = await iconRegistry.exportIconsForYAML();
    const id = await createResume({
      templateId,
      contactInfo: contactInfo ?? {},
      sections: applyEdits(sections, edits),
      icons: Object.entries(icons).map(([filename, { data }]) => ({ filename, data })),
      method: 'tailored_copy',
      onLimit: () =>
        setNotice('You already have 5 resumes, so no copy was saved. Use "Apply to this resume" instead.'),
    });
    if (id) applied(edits.length, 'copy', `Saved as a new copy. You are now editing the copy.${note}`);
  };

  let status = '';
  if (state.step === 'error') status = state.message;
  else if (state.step === 'loading') {
    status = state.challenge
      ? 'Quick check: if a box is showing below, tick it.'
      : 'Getting suggestions. This can take a few seconds.';
  } else if (stale) {
    status = 'The job text changed. Press Suggest edits again.';
  } else if (state.step === 'review') {
    status = suggestions.length
      ? `Suggestions: ${suggestions.length}. Nothing changes until you save or apply.`
      : 'No changes suggested. Nothing here could be reworded for this job without adding something you have not said.';
  }

  return (
    <section className="space-y-3 border-t border-gray-200 pt-5">
      <h3 className="text-sm font-bold text-ink">Reword your resume for this job</h3>
      <p id={hintId} className="text-xs text-ink/60">
        Suggest edits sends the job text, the keywords you tapped, and your summary and bullet points with their job
        titles and section names to OpenAI. Names you typed inside those lines go too. Your contact, employer and school
        fields are not sent, and lines with an email, link or phone number are left out.
      </p>
      {tooShort && (
        <p className="text-sm text-ink/60">Paste at least {MIN_JOB} characters of the job posting first.</p>
      )}
      {job.length > MAX_JOB && (
        <p className="text-sm text-ink/60">
          Suggestions use the first 8,000 characters of this job text. Keyword matching uses all of it.
        </p>
      )}

      <p role="status" className={`text-sm ${state.step === 'error' ? 'text-red-700' : 'text-ink/60'}`}>
        {status}
      </p>
      {/* Above the button, so Tab reaches the check before the last control */}
      <div ref={challengeRef} />
      {/* aria-disabled, not disabled: the button keeps focus while loading */}
      <button
        type="button"
        onClick={suggest}
        aria-disabled={loading || tooShort}
        aria-describedby={hintId}
        className="btn-secondary w-full px-5 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 sm:w-auto"
      >
        {loading ? 'Getting suggestions...' : 'Suggest edits'}
      </button>

      {suggestions.length > 0 && (
        <>
          {/* ph-no-capture: resume text stays out of analytics */}
          <ul className="ph-no-capture space-y-3">
            {suggestions.map((s) => (
              <li key={s.id} className="space-y-2 rounded-xl border border-gray-200 p-4">
                {s.context && <p className="text-xs font-bold text-ink/60">{s.context}</p>}
                <p className="whitespace-pre-line break-words text-sm text-ink/60">
                  <span className="font-bold">Now: </span>
                  {plain(s.original)}
                </p>
                <p id={`${hintId}-${s.id}`} className="whitespace-pre-line break-words text-sm text-ink">
                  <span className="font-bold">Suggested: </span>
                  {plain(s.text)}
                </p>
                {s.added.length > 0 && (
                  <p id={`${hintId}-${s.id}-why`} className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                    This adds {s.added.join(', ')}, which your resume did not mention. Tick it only if it is true.
                  </p>
                )}
                <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-bold text-ink">
                  <input
                    type="checkbox"
                    checked={s.accepted}
                    onChange={() => toggle(s.id)}
                    aria-describedby={`${hintId}-${s.id} ${hintId}-${s.id}-why`}
                    className="h-5 w-5 accent-accent-text focus-visible:ring-2 focus-visible:ring-accent-text"
                  />
                  Use this wording
                </label>
              </li>
            ))}
          </ul>
          <p role="alert" className="text-sm text-amber-800">
            {notice}
          </p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={saveCopy}
              disabled={acceptedCount === 0 || creating}
              className="btn-primary px-5 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {creating ? 'Saving...' : 'Save as a new copy'}
            </button>
            <button
              type="button"
              onClick={applyHere}
              disabled={acceptedCount === 0 || creating}
              className="btn-secondary px-5 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Apply to this resume
            </button>
          </div>
        </>
      )}
    </section>
  );
}
