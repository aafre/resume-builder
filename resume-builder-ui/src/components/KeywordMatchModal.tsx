import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react';
import { MdCheck, MdClose } from 'react-icons/md';
import ModalShell from './shared/ModalShell';
import TailorSuggestions from './TailorSuggestions';
import type { UseIconRegistryReturn } from '../hooks/useIconRegistry';
import { trackKeywordMatch } from '../lib/analytics';
import type { ContactInfo, Section } from '../types';
import { scanResume, type KeywordResult } from '../utils/keywordMatcher';
import { markdownToHtml } from '../utils/tiptapConfig';

/** Every word a reader sees, without markdown, link addresses, ids or icon names. */
export function resumeToText(contactInfo: ContactInfo | null, sections: Section[]): string {
  const parts: string[] = [contactInfo?.location ?? ''];
  const collect = (value: unknown) => {
    if (typeof value === 'string') parts.push(value);
    else if (Array.isArray(value)) value.forEach(collect);
    else if (value && typeof value === 'object') {
      for (const [key, field] of Object.entries(value)) if (key !== 'icon' && key !== 'id') collect(field);
    }
  };
  for (const section of sections) {
    parts.push(section.name);
    collect(section.content);
  }
  const html = markdownToHtml(parts.join('\n')).replace(/<br>/g, '\n');
  return new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '';
}

/** The server takes no more than this. */
const MAX_CONFIRMED = 20;

/** With `onToggle`, each keyword is a button the person taps if they have it. */
function Keywords({
  title,
  items,
  className,
  selected,
  onToggle,
}: {
  title: string;
  items: KeywordResult[];
  className: string;
  selected?: string[];
  onToggle?: (keyword: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <section>
      <h3 className="mb-2 text-sm font-bold text-ink">
        {title} ({items.length})
      </h3>
      {/* ph-no-capture: autocapture would record which keywords someone says they have */}
      <ul className="ph-no-capture flex flex-wrap gap-2">
        {items.map(({ keyword }) => {
          if (!onToggle) {
            return (
              <li key={keyword} className={`rounded-full border px-3 py-1 text-sm ${className}`}>
                {keyword}
              </li>
            );
          }
          const on = !!selected?.includes(keyword);
          return (
            <li key={keyword}>
              <button
                type="button"
                aria-pressed={on}
                disabled={!on && (selected?.length ?? 0) >= MAX_CONFIRMED}
                onClick={() => onToggle(keyword)}
                className={`inline-flex min-h-11 items-center gap-1 rounded-full border px-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text disabled:opacity-50 ${
                  on ? 'border-accent-text bg-accent/10 font-bold text-accent-text' : className
                }`}
              >
                {on && <MdCheck aria-hidden="true" />}
                {keyword}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

interface KeywordMatchModalProps {
  onClose: () => void;
  contactInfo: ContactInfo | null;
  sections: Section[];
  /** Kept by the editor, so closing to edit and reopening keeps the job text. */
  jobText: string;
  onJobTextChange: (text: string) => void;
  templateId: string;
  iconRegistry: UseIconRegistryReturn;
  setSections: (sections: Section[]) => void;
}

/**
 * Compares the open resume with a pasted job description. Matching runs in the
 * browser; only "Suggest edits" sends anything.
 */
export default function KeywordMatchModal({
  onClose,
  contactInfo,
  sections,
  jobText,
  onJobTextChange,
  templateId,
  iconRegistry,
  setSections,
}: KeywordMatchModalProps) {
  const titleId = useId();
  const inputId = useId();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const job = useDeferredValue(jobText);
  const resumeText = useMemo(() => resumeToText(contactInfo, sections), [contactInfo, sections]);
  const result = useMemo(() => (job.trim() ? scanResume(resumeText, job) : null), [resumeText, job]);

  const [tapped, setTapped] = useState<string[]>([]);
  // A keyword tapped for an earlier job text is not sent
  const confirmed = tapped.filter((k) => result?.missing.some((m) => m.keyword === k));
  const toggle = (keyword: string) =>
    setTapped(confirmed.includes(keyword) ? confirmed.filter((k) => k !== keyword) : [...confirmed, keyword]);
  // Once asked, a stray backdrop click must not throw the suggestions away
  const [asked, setAsked] = useState(false);

  // One event per opening, once there is something to show
  const tracked = useRef(false);
  useEffect(() => {
    if (tracked.current || !result?.totalKeywords) return;
    tracked.current = true;
    trackKeywordMatch({ keywords: result.totalKeywords, matched: result.matchedCount });
  }, [result]);

  return (
    <ModalShell
      isOpen
      onClose={onClose}
      closeOnBackdrop={!asked}
      labelledBy={titleId}
      initialFocusRef={inputRef}
      panelClassName="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl bg-white shadow-premium"
    >
      <div className="flex items-start justify-between gap-4 p-5 pb-3 sm:p-6 sm:pb-3">
        <div>
          <h2 id={titleId} className="font-display text-xl font-extrabold text-ink">
            Match to a job
          </h2>
          <p className="mt-1 text-sm text-ink/60">
            See which words from a job description are missing, and get rewordings of your own lines.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-ink/60 hover:bg-black/5 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text"
        >
          <MdClose className="text-2xl" aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-5 overflow-y-auto px-5 pb-6 pt-1 sm:px-6">
        <div>
          <label htmlFor={inputId} className="mb-2 block text-sm font-bold text-ink">
            Job description
          </label>
          <textarea
            ref={inputRef}
            id={inputId}
            value={jobText}
            maxLength={20000}
            onChange={(e) => onJobTextChange(e.target.value)}
            placeholder="Paste the full job posting here"
            className="h-36 w-full resize-none rounded-lg border border-gray-200 bg-white p-4 text-base text-ink placeholder:text-ink/60 focus:outline-none focus:ring-2 focus:ring-accent-text sm:text-sm"
          />
          <p className="mt-1 text-xs text-ink/60">Matching is done on your device. The job text is only sent if you press Suggest edits.</p>
        </div>

        <div aria-live="polite" className="space-y-5">
          {result && result.totalKeywords === 0 && (
            <p className="text-sm text-ink/60">
              No clear keywords in that text. Paste the whole posting, including its requirements.
            </p>
          )}
          {result && result.totalKeywords > 0 && (
            <>
              <p className="text-base font-bold text-ink">
                {result.matchedCount} of {result.totalKeywords} keywords are in your resume
              </p>
              <Keywords
                title="Missing"
                items={result.missing}
                className="border-amber-200 bg-amber-50 text-amber-800"
                selected={confirmed}
                onToggle={toggle}
              />
              {result.missing.length > 0 && (
                <p className="text-sm text-ink/60">
                  Tap any you really have, so suggestions can use them. Add only the ones that are true for you, in
                  the job's own wording. Skip the rest.
                </p>
              )}
              <Keywords title="Found" items={result.matched} className="border-accent/20 bg-accent/10 text-accent-text" />
            </>
          )}
        </div>

        {job.trim() && (
          <TailorSuggestions
            jobText={jobText}
            resumeText={resumeText}
            confirmed={confirmed}
            contactInfo={contactInfo}
            sections={sections}
            templateId={templateId}
            iconRegistry={iconRegistry}
            setSections={setSections}
            onAsk={() => setAsked(true)}
            onClose={onClose}
          />
        )}
      </div>
    </ModalShell>
  );
}
