import { useDeferredValue, useEffect, useId, useMemo, useRef } from 'react';
import { MdClose } from 'react-icons/md';
import ModalShell from './shared/ModalShell';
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

function Keywords({ title, items, className }: { title: string; items: KeywordResult[]; className: string }) {
  if (items.length === 0) return null;
  return (
    <section>
      <h3 className="mb-2 text-sm font-bold text-ink">
        {title} ({items.length})
      </h3>
      <ul className="flex flex-wrap gap-2">
        {items.map(({ keyword }) => (
          <li key={keyword} className={`rounded-full border px-3 py-1 text-sm ${className}`}>
            {keyword}
          </li>
        ))}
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
}

/** Compares the open resume with a pasted job description. Runs in the browser; nothing is sent. */
export default function KeywordMatchModal({
  onClose,
  contactInfo,
  sections,
  jobText,
  onJobTextChange,
}: KeywordMatchModalProps) {
  const titleId = useId();
  const inputId = useId();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const job = useDeferredValue(jobText);
  const resumeText = useMemo(() => resumeToText(contactInfo, sections), [contactInfo, sections]);
  const result = useMemo(() => (job.trim() ? scanResume(resumeText, job) : null), [resumeText, job]);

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
            See which words from a job description are missing from your resume.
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
          <p className="mt-1 text-xs text-ink/60">Checked on your device. The job text is not sent or saved.</p>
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
              <Keywords title="Missing" items={result.missing} className="border-amber-200 bg-amber-50 text-amber-800" />
              {result.missing.length > 0 && (
                <p className="text-sm text-ink/60">
                  Add only the ones that are true for you, in the job's own wording. Skip the rest.
                </p>
              )}
              <Keywords title="Found" items={result.matched} className="border-accent/20 bg-accent/10 text-accent-text" />
            </>
          )}
        </div>
      </div>
    </ModalShell>
  );
}
