import { useEffect, useId, useRef, useState } from 'react';
import { ArrowDown, Check } from 'lucide-react';
import { useResumeCoach, type ResumeCoach } from '../../hooks/useResumeCoach';
import type { Section } from '../../types';
import { changedWords, listRoles } from '../../utils/resumeReview';
import { toastUndo } from '../../utils/undoToast';
import { AnswerForm } from './CoachLine';

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function Fixes({ coach }: { coach: ResumeCoach }) {
  const swaps = [...coach.fixes].flatMap(([before, after]) => changedWords(before, after));
  return (
    <div className="border-t border-gray-200 pt-edit-group">
      <div className="flex flex-wrap items-center justify-between gap-edit-field">
        <h3 className="text-base font-bold text-ink">{count(swaps.length, 'small slip')}</h3>
        <button
          type="button"
          onClick={() => toastUndo(`Fixed ${count(swaps.length, 'slip')}`, coach.fixAll())}
          className="btn-primary px-5"
        >
          Fix {swaps.length === 1 ? 'it' : `all ${swaps.length}`}
        </button>
      </div>
      <ul className="ph-no-capture mt-edit-field flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {swaps.map(({ from, to }, i) => (
          <li key={i} className="min-w-0 break-words">
            <del className="text-ink/60">{from || 'missing word'}</del>{' '}
            <ins className="font-semibold text-accent-text no-underline">{to || 'removed'}</ins>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One thing the job asks for that the resume does not prove yet. */
function Gap({ term, question, sections, coach }: { term: string; question: string; sections: Section[]; coach: ResumeCoach }) {
  const roles = listRoles(sections);
  const id = useId();
  const [picked, setRole] = useState('');
  // Jobs can come and go after the review
  const role = roles.some((r) => r.id === picked) ? picked : (roles[0]?.id ?? '');
  const [line, setLine] = useState<string | null>(null);
  const [added, setAdded] = useState(false);

  if (added) return <p className="text-sm text-accent-text">Added to your resume.</p>;
  if (!roles.length) return <p className="text-sm text-ink/60">Add a job first, then answer this.</p>;
  if (line === null) {
    return (
      <AnswerForm
        question={question}
        submitLabel="Write a line"
        onSubmit={async (said) => {
          const title = roles.find((r) => r.id === role)?.title.slice(0, 120);
          setLine(await coach.write({ text: '', context: title, answer: said, term }));
        }}
      />
    );
  }
  return (
    <div className="space-y-edit-field">
      <p className="max-w-[70ch] text-base text-ink">{line}</p>
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={id} className="text-sm text-ink/60">
          Add to
        </label>
        <select
          id={id}
          value={role}
          onChange={(event) => setRole(event.target.value)}
          className="min-h-11 min-w-0 max-w-full flex-[1_1_12rem] rounded-lg border border-gray-300 bg-white px-3 text-base text-ink focus:outline-none focus:ring-2 focus:ring-accent-text sm:text-sm"
        >
          {roles.map(({ id: value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => {
            coach.add(role, line);
            setAdded(true);
          }}
          className="btn-primary px-4 text-sm"
        >
          Add line
        </button>
        <button type="button" onClick={() => setLine(null)} className="btn-ghost text-sm">
          Try again
        </button>
      </div>
    </div>
  );
}

const STATUS = { shown: 'Shown', partly: 'Partly shown', missing: 'Not found' } as const;

function JobMatch({ coach, sections }: { coach: ResumeCoach; sections: Section[] }) {
  const wanted = coach.requirements ?? [];
  const gaps = wanted.filter((r) => r.must && r.status === 'missing').length;
  return (
    <div className="border-t border-gray-200 pt-edit-group">
      <h3 className="text-base font-bold text-ink">
        {!wanted.length
          ? 'No clear requirements in that job post'
          : gaps
            ? `${count(gaps, 'must-have')} not found on your resume`
            : 'Every must-have shows up on your resume'}
      </h3>
      <ul className="ph-no-capture mt-edit-field divide-y divide-gray-200">
        {wanted.map(({ term, must, status, lineText, question }) => (
          <li key={term}>
            {status === 'shown' ? (
              <div className="flex min-h-11 flex-wrap items-center gap-x-3 py-1 text-sm">
                <Check className="h-4 w-4 shrink-0 text-accent-text" aria-hidden="true" />
                <span className="font-semibold text-ink">{term}</span>
                <span className="text-ink/60">{STATUS[status]}</span>
                {lineText && (
                  <button type="button" onClick={() => coach.goTo(lineText)} className="btn-ghost ml-auto text-sm">
                    See line
                  </button>
                )}
              </div>
            ) : (
              <details className="group">
                <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-3 rounded-lg py-1 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text [&::-webkit-details-marker]:hidden">
                  <span className="h-2 w-2 shrink-0 rounded-full border border-ink/60 mx-1" aria-hidden="true" />
                  <span className="font-semibold text-ink">{term}</span>
                  <span className="text-ink/60">
                    {STATUS[status]}
                    {must ? '' : ', nice to have'}
                  </span>
                  <span className="ml-auto px-3 font-medium text-accent-text group-open:hidden">I have this</span>
                </summary>
                <div className="pb-edit-group pl-7 pt-1">
                  <Gap term={term} question={question ?? `Where have you used ${term}?`} sections={sections} coach={coach} />
                </div>
              </details>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

interface ReviewBarProps {
  sections: Section[];
  jobOpen: boolean;
  onJobOpenChange: (open: boolean) => void;
}

/** Starts a review and sums it up. The suggestions themselves sit on the resume. */
export default function ReviewBar({ sections, jobOpen, onJobOpenChange }: ReviewBarProps) {
  const coach = useResumeCoach()!;
  const id = useId();
  const jobRef = useRef<HTMLTextAreaElement>(null);
  const cursor = useRef(-1);
  const reading = coach.phase === 'reading';
  const ready = coach.phase === 'ready';
  const left = coach.open.length;
  const job = coach.job.trim();

  useEffect(() => {
    if (jobOpen) jobRef.current?.focus();
  }, [jobOpen]);

  const next = () => {
    // Page order, which is the order the lines are collected in
    cursor.current = (cursor.current + 1) % left;
    coach.goTo(coach.open[cursor.current]);
  };

  const title = reading
    ? 'Reading every line...'
    : !ready
      ? 'Make this resume stronger'
      : left
        ? `${count(coach.strong, 'strong line')}, ${left} worth a look`
        : coach.fixes.size
          ? 'Only small slips left'
          : 'Every line looks strong';

  return (
    <>
      <section aria-labelledby={`${id}-title`} className="section-card mb-edit-section space-y-edit-group">
        <div className="flex flex-wrap items-center justify-between gap-edit-group">
          <div className="min-w-0 flex-[1_1_18rem]">
            <h2 id={`${id}-title`} aria-live="polite" className="text-xl font-bold text-ink">
              {title}
            </h2>
            {!ready && (
              <p className="mt-1 max-w-[60ch] text-sm text-ink/60">
                Strong lines stay as they are. Weak ones get a sharper version, or a question only you can answer.
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {!jobOpen && (
              <button type="button" onClick={() => onJobOpenChange(true)} className="btn-ghost">
                {coach.requirements ? 'Change job post' : 'Add a job post'}
              </button>
            )}
            <button
              type="button"
              onClick={() => void coach.review()}
              aria-disabled={reading}
              aria-describedby={`${id}-sent`}
              className={`${ready ? 'btn-secondary' : 'btn-primary'} px-5 aria-disabled:opacity-60`}
            >
              {reading ? 'Reading...' : ready ? 'Review again' : 'Review my resume'}
            </button>
          </div>
        </div>

        {jobOpen && (
          <div>
            <label htmlFor={`${id}-job`} className="mb-edit-field block text-sm font-semibold text-ink">
              Job post you are applying for
            </label>
            <textarea
              id={`${id}-job`}
              ref={jobRef}
              value={coach.job}
              onChange={(event) => coach.setJob(event.target.value)}
              placeholder="Paste the full job post"
              className="ph-no-capture h-32 w-full resize-y rounded-lg border border-gray-300 bg-white p-3 text-base text-ink placeholder:text-ink/60 focus:outline-none focus:ring-2 focus:ring-accent-text sm:text-sm"
            />
            <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-ink/60">
                {job && job.length < 50
                  ? 'Paste a little more, at least 50 characters.'
                  : job.length > 8000
                    ? 'Only the first 8,000 characters are read.'
                    : 'Your review will also check your resume against this job.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  coach.setJob('');
                  onJobOpenChange(false);
                }}
                className="btn-ghost text-sm"
              >
                Remove job
              </button>
            </div>
          </div>
        )}

        <p role="status" className="text-sm text-ink empty:hidden">
          {coach.message}
        </p>

        {ready && coach.fixes.size > 0 && <Fixes key={coach.run} coach={coach} />}
        {ready && coach.requirements && <JobMatch key={`job-${coach.run}`} coach={coach} sections={sections} />}

        <p id={`${id}-sent`} className="max-w-[75ch] text-xs text-ink/60">
          Review sends your summary, bullet points, answers, job titles, section names and any job post to OpenAI. Names
          you typed inside those lines go too. Contact, employer and school fields are not sent, and lines with an email,
          link or phone number are skipped.
        </p>
      </section>

      {ready && left > 0 && (
        <div className="pointer-events-none sticky top-[calc(var(--header-height-mobile)+0.5rem)] z-20 mb-edit-group flex justify-end lg:top-[calc(var(--header-height-desktop)+0.5rem)]">
          <button
            type="button"
            onClick={next}
            className="pointer-events-auto inline-flex min-h-11 items-center gap-2 rounded-lg bg-ink px-4 text-sm font-semibold text-white shadow-xl transition-transform duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text focus-visible:ring-offset-2"
          >
            Next line
            <span className="tabular-nums text-white/60">{left} left</span>
            <ArrowDown className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </>
  );
}
