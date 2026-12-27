import { useEffect, useId, useRef, useState } from 'react';
import { ArrowDown, ArrowRight, Check, ChevronDown, CircleDashed, ClipboardList, Plus, Redo2, RotateCcw, SkipForward, SpellCheck, Undo2, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useResumeCoach, type Draft, type LineFix, type ResumeCoach } from '../../hooks/useResumeCoach';
import type { Section } from '../../types';
import { changedWords, describeChange, listPlaces, type Change } from '../../utils/resumeReview';
import { toastUndo } from '../../utils/undoToast';
import AiMark from '../icons/AiMark';
import Tip from '../shared/Tip';
import { AiLabel, AnswerForm, plain } from './CoachLine';

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const REASONS: Record<Exclude<LineFix['kinds'][number], 'stop'>, string> = {
  typo: 'Typo',
  tense: 'Tense that fits this job',
  person: 'No "I" or "we", like your other lines',
  spelling: 'Spelling, like most of your resume',
  name: 'The usual way to write this name',
};

const reasonFor = ({ text, kinds }: LineFix, spelling?: string) =>
  kinds
    .map((kind) => {
      if (kind === 'stop') return `${text.endsWith('.') ? 'Full stop' : 'No full stop'}, like most of your lines`;
      return kind === 'spelling' && spelling ? `${spelling} spelling, as you chose` : REASONS[kind];
    })
    .join('. ');

function Fixes({ coach }: { coach: ResumeCoach }) {
  const fixes = [...coach.fixes];
  const apply = (keys?: string[]) => {
    const fixed = coach.fix(keys);
    if (fixed) toastUndo(`Fixed ${count(keys?.length ?? fixes.length, 'slip')}`, () => coach.undo(fixed));
  };
  return (
    <div className="coach-note border-t border-white/15 pt-edit-group">
      <div className="flex flex-wrap items-center justify-between gap-edit-field">
        <h3 className="text-base font-bold">{count(fixes.length, 'small slip')}</h3>
        {fixes.length > 1 && (
          <button type="button" onClick={() => apply()} className="btn-on-ink border border-white/25">
            <SpellCheck className="h-4 w-4" aria-hidden="true" />
            Fix all {fixes.length}
          </button>
        )}
      </div>
      <ul className="ph-no-capture mt-edit-field divide-y divide-white/15">
        {fixes.map(([line, fix]) => {
          const swaps = changedWords(line, fix.text);
          const name = swaps.map(({ from, to }) => from || to).join(', ');
          return (
            <li key={line} className="flex items-center gap-1 py-1">
              <div className="min-w-0 flex-1 break-words py-1 text-sm">
                {swaps.map(({ from, to }, i) => (
                  <span key={i} className="mr-3 inline-block">
                    <del className="text-white/60">{from || 'missing word'}</del>{' '}
                    <ins className="font-semibold text-accent no-underline">{to || 'removed'}</ins>
                  </span>
                ))}
                <p className="text-[13px] text-white/70">{reasonFor(fix, coach.spelling)}</p>
              </div>
              <Tip text="Fix this" align="right">
                <button type="button" aria-label={`Fix ${name}`} onClick={() => apply([line])} className="btn-on-ink w-11 px-0">
                  <Check className="h-4 w-4" aria-hidden="true" />
                </button>
              </Tip>
              <Tip text="Leave as it is" align="right">
                <button type="button" aria-label={`Leave ${name}`} onClick={() => coach.dismissFix(line)} className="btn-on-ink w-11 px-0">
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </Tip>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Skills({ coach }: { coach: ResumeCoach }) {
  return (
    <div className="coach-note border-t border-white/15 pt-edit-group">
      <h3 className="text-base font-bold">{count(coach.skills.length, 'skill change')} to consider</h3>
      <ul className="ph-no-capture mt-edit-field divide-y divide-white/15">
        {coach.skills.map((tip) => {
          const adds = tip.action === 'add';
          const act = () => {
            const made = coach.changeSkill(tip);
            if (made) toastUndo(adds ? 'Skill added' : 'Skill removed', () => coach.undo(made));
          };
          return (
            <li key={`${tip.action} ${tip.section} ${tip.name}`} className="flex items-center gap-1 py-1">
              <div className="min-w-0 flex-1 break-words py-1 text-sm">
                <p>
                  {adds ? 'Add ' : 'Remove '}
                  {adds ? (
                    <ins className="font-semibold text-accent no-underline">{tip.name}</ins>
                  ) : (
                    <del className="text-white/60">{tip.name}</del>
                  )}
                  <span className="text-white/70">{` ${adds ? 'to' : 'from'} ${tip.list}`}</span>
                </p>
                <p className="text-[13px] text-white/70">
                  {adds
                    ? `Your line shows it: "${plain(tip.proof ?? '')}"`
                    : tip.same
                      ? tip.same === tip.name
                        ? 'Listed twice'
                        : `Same as ${tip.same}`
                      : tip.why}
                </p>
              </div>
              <Tip text={adds ? 'Add this skill' : 'Remove this skill'} align="right">
                <button type="button" aria-label={`${adds ? 'Add' : 'Remove'} ${tip.name}`} onClick={act} className="btn-on-ink w-11 px-0">
                  <Check className="h-4 w-4" aria-hidden="true" />
                </button>
              </Tip>
              <Tip text="Leave as it is" align="right">
                <button type="button" aria-label={`Leave ${tip.name}`} onClick={() => coach.dismissSkill(tip)} className="btn-on-ink w-11 px-0">
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </Tip>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** One thing the job asks for that the resume does not prove yet. */
function Gap({ wanted, sections, coach }: { wanted: Requirement; sections: Section[]; coach: ResumeCoach }) {
  const { term, question, place = 'job', lineText } = wanted;
  const places = listPlaces(sections);
  const id = useId();
  const [picked, setPicked] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  // From the history, so an undo brings the line back to be added again
  const added = coach.history.done.some((change) => (change.kind === 'add' || change.kind === 'skill') && change.term === term);

  // Best home first: the summary for years, the job that came close, then any job or list such as projects
  const near = lineText ? coach.roleOf(lineText) : undefined;
  const best =
    (place === 'summary' && places.find(({ kind }) => kind === 'text')) || places.find((p) => p.id === near) || places[0];

  if (added) return <p className="text-sm text-accent">Added to your resume.</p>;
  if (!places.length && !coach.hasSkillList) {
    return <p className="text-sm text-white/70">Add a job, a project list or a skills section first, then answer this.</p>;
  }
  if (!draft) {
    return (
      <AnswerForm
        question={question ?? `Where have you used ${term}?`}
        submitLabel="Write it"
        onSubmit={async (said) => {
          setDraft(await coach.draft({ context: best?.title.slice(0, 120), answer: said, term }));
          setPicked('');
        }}
      />
    );
  }

  const { line, skills, list } = draft;
  const options = [
    ...(list && skills.length ? [{ id: SKILLS, label: list.list || 'Skills' }] : []),
    // Sections can come and go after the review
    ...(line ? places : []),
  ];
  const suggested = (place === 'skills' && list) || !line ? SKILLS : best?.id;
  const chosen = [picked, suggested, options[0]?.id].find((value) => options.some((option) => option.id === value));
  const asSkills = chosen === SKILLS;
  return (
    <div className="space-y-edit-field">
      <p className="max-w-[70ch] text-base">{asSkills ? skills.join(', ') : line}</p>
      <div className="flex flex-wrap items-center gap-2">
        {chosen !== undefined && (
          <>
            <label htmlFor={id} className="text-sm text-white/70">
              Add to
            </label>
            <select
              id={id}
              value={chosen}
              onChange={(event) => setPicked(event.target.value)}
              className="min-h-11 min-w-0 max-w-full flex-[1_1_12rem] rounded-lg border border-gray-300 bg-white px-3 text-base text-ink focus:outline-none focus:ring-2 focus:ring-accent-text lg:text-sm"
            >
              {options.map(({ id: value, label }) => (
                <option key={value} value={value}>
                  {value === suggested ? `${label} (suggested)` : label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => (asSkills ? coach.addSkills(list!, skills, term) : coach.add(chosen, line!, term))}
              className="btn-primary gap-2 px-4 text-sm"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {asSkills ? `Add ${skills.length === 1 ? 'skill' : `${skills.length} skills`}` : 'Add line'}
            </button>
          </>
        )}
        <button type="button" onClick={() => setDraft(null)} className="btn-on-ink">
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          Try again
        </button>
      </div>
    </div>
  );
}

/** The option for a skill list, next to the ids of jobs and sections. */
const SKILLS = 'skills';
type Requirement = NonNullable<ResumeCoach['requirements']>[number];

const STATUS = { shown: 'Shown', partly: 'Partly shown', missing: 'Not found' } as const;
const MEANING = {
  shown: 'Your resume proves this.',
  partly: 'Your resume comes close but does not prove it.',
  missing: 'Nothing on your resume shows this yet.',
} as const;

function JobMatch({ coach, sections }: { coach: ResumeCoach; sections: Section[] }) {
  const wanted = coach.requirements ?? [];
  const gaps = wanted.filter((r) => r.must && r.status === 'missing').length;
  return (
    <div className="coach-note border-t border-white/15 pt-edit-group">
      <h3 className="text-base font-bold">
        {!wanted.length
          ? 'No clear requirements in that job post'
          : gaps
            ? `${count(gaps, 'must-have')} not found on your resume`
            : 'Every must-have shows up on your resume'}
      </h3>
      <ul className="ph-no-capture mt-edit-field divide-y divide-white/15">
        {wanted.map((requirement) => {
          const { term, must, status, lineText, section } = requirement;
          const see = section && (
            <button type="button" onClick={() => coach.goToProof(requirement)} className="btn-on-ink ml-auto">
              {lineText ? 'See line' : `See ${section.name || 'section'}`}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          );
          return (
          <li key={term}>
            {status === 'shown' ? (
              <div className="flex min-h-11 flex-wrap items-center gap-x-3 py-1 text-sm">
                <Tip info text={MEANING.shown}>
                  <button
                    type="button"
                    aria-label={`${term}: ${STATUS.shown}. ${MEANING.shown}`}
                    className="inline-flex min-h-11 cursor-help items-center gap-x-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <Check className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                    <span className="font-semibold">{term}</span>
                    <span className="text-white/70">{STATUS[status]}</span>
                  </button>
                </Tip>
                {see}
              </div>
            ) : (
              <details className="group">
                <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-3 rounded-lg py-1 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent [&::-webkit-details-marker]:hidden">
                  {status === 'partly' ? (
                    <CircleDashed className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                  ) : (
                    <X className="h-4 w-4 shrink-0 text-white/70" aria-hidden="true" />
                  )}
                  <span className="font-semibold">{term}</span>
                  <span className="text-white/70">
                    {STATUS[status]}
                    {must ? '' : ', nice to have'}
                  </span>
                  <span className="ml-auto inline-flex items-center gap-2 px-3 font-medium text-accent group-open:hidden">
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    I have this
                  </span>
                </summary>
                <div className="space-y-edit-field pb-edit-group pl-7 pt-1">
                  <div className="flex flex-wrap items-center gap-x-3 text-sm text-white/70">
                    <p>{MEANING[status]}</p>
                    {see}
                  </div>
                  <Gap wanted={requirement} sections={sections} coach={coach} />
                </div>
              </details>
            )}
          </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Their own lines, one after another, while AI reads. It shows what is being read, not how far it is. */
function ReadingLine({ texts }: { texts: string[] }) {
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => setAt((n) => n + 1), 1500);
    return () => clearInterval(timer);
  }, []);
  const text = plain(texts[at % texts.length] ?? '').replace(/\s+/g, ' ').trim();
  const words = (text.length > 90 ? `${text.slice(0, 90).replace(/\s\S*$/, '')}...` : text).split(' ');
  return (
    <p aria-hidden="true" className="ph-no-capture flex min-h-[6.5rem] max-w-[34ch] items-center text-xl font-semibold leading-snug sm:min-h-[5rem] sm:max-w-[60ch] sm:text-2xl">
      <span key={at}>
        {words.map((word, i) => (
          <span key={i} className="coach-word" style={{ animationDelay: `${i * 45}ms` }}>
            {word}{' '}
          </span>
        ))}
      </span>
    </p>
  );
}

/** The whole resume at a glance, one cell per line. The heading says the same in words. */
function Outline({ coach }: { coach: ResumeCoach }) {
  const reading = coach.phase === 'reading';
  const { outline } = coach;
  const step = Math.min(reading ? 130 : 45, (reading ? 2400 : 700) / outline.length);
  return (
    <div
      key={reading ? 'reading' : coach.run}
      aria-hidden="true"
      data-testid="outline"
      className={`flex max-w-3xl ${outline.length > 40 ? 'gap-px' : 'gap-1'} ${coach.run && !reading ? 'coach-settle' : ''}`}
    >
      {outline.map(({ key, state }, i) => (
        <span
          key={key}
          data-state={reading ? 'reading' : coach.phase === 'ready' ? state : 'unread'}
          className="coach-cell min-w-0 max-w-10 flex-1"
          style={{ animationDelay: `${Math.round(i * step)}ms` }}
        />
      ))}
    </div>
  );
}

/** Undo or redo. With nothing to do it stays focusable and says so. */
function StepButton({ verb, change, Icon, onClick }: { verb: 'Undo' | 'Redo'; change?: Change; Icon: typeof Undo2; onClick: () => void }) {
  const label = change ? `${verb}: ${describeChange(change)}` : `Nothing to ${verb.toLowerCase()}`;
  return (
    <Tip text={label} align="right" below>
      <button
        type="button"
        aria-label={label}
        aria-disabled={!change}
        onClick={onClick}
        className="btn-on-ink w-11 px-0 aria-disabled:cursor-default aria-disabled:opacity-40 aria-disabled:hover:bg-transparent"
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
      </button>
    </Tip>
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
  const reviewRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(jobOpen);
  const cursor = useRef(-1);
  const reading = coach.phase === 'reading';
  const ready = coach.phase === 'ready';
  const left = coach.open.length;
  const { done, undone } = coach.history;
  const job = coach.job.trim();

  useEffect(() => {
    if (jobOpen) jobRef.current?.focus();
    // The button that closed the step went with it
    else if (wasOpen.current) reviewRef.current?.focus({ preventScroll: true });
    wasOpen.current = jobOpen;
  }, [jobOpen]);

  const askForJob = jobOpen && !reading;
  const start = () => {
    if (reading) return;
    if (!job && !coach.jobAsked) return onJobOpenChange(true);
    void coach.review();
  };
  /** Leaves the job post step, with the post or without. */
  const leaveStep = (post: string, andReview: boolean) => {
    coach.markJobAsked();
    coach.setJob(post);
    onJobOpenChange(false);
    if (andReview) void coach.review(post);
  };
  const improveAll = () => {
    const total = coach.improvable.length;
    const made = coach.keep(coach.improvable);
    if (made) toastUndo(`Improved ${count(total, 'line')}`, () => coach.undo(made));
  };

  const next = () => {
    // Page order, which is the order the lines are collected in
    cursor.current = (cursor.current + 1) % left;
    coach.goTo(coach.open[cursor.current]);
  };

  const weak = coach.open.filter((key) => coach.notes.has(key)).length;
  const title = reading
    ? 'Reading your resume'
    : askForJob
      ? 'Applying for a job?'
      : !ready
        ? 'Optimize your resume'
        : weak
          ? `${count(coach.strong, 'strong line')}. ${weak} can be sharper.`
          : left
            ? `${count(left, 'line')} should move up`
            : coach.fixes.size
              ? 'Only small slips left'
              : 'Every line looks strong';
  const about = reading
    ? 'This takes about ten seconds. You can keep scrolling.'
    : askForJob
      ? 'Align your skills with the role and give yourself the best chance.'
      : !ready
        ? 'Weak lines, rewritten in seconds. You approve every change.'
        : '';

  return (
    <>
      <section
        aria-labelledby={`${id}-title`}
        className="mb-edit-section space-y-edit-group rounded-xl bg-ink p-4 text-white sm:p-6 lg:p-8"
      >
        <div className="flex flex-wrap items-center justify-between gap-edit-group">
          <div className="min-w-0 flex-[1_1_18rem]">
            <AiLabel tip="AI reads your lines and suggests changes. Nothing changes until you say so." working={reading}>AI review</AiLabel>
            <h2 id={`${id}-title`} aria-live="polite" className="mt-2 text-balance text-2xl font-extrabold tracking-tight">
              {title}
            </h2>
            {about && <p className="mt-1 max-w-[60ch] text-sm text-white/70">{about}</p>}
          </div>
          {!askForJob && (
            <div className="flex flex-wrap items-center gap-2">
              {ready && coach.improvable.length > 1 && (
                <button type="button" onClick={improveAll} className="btn-primary gap-2 px-5">
                  <AiMark />
                  Improve all {coach.improvable.length}
                </button>
              )}
              <button
                ref={reviewRef}
                type="button"
                onClick={start}
                aria-disabled={reading}
                className={`${ready ? 'btn-on-ink border border-white/25' : 'btn-primary gap-2 px-5'} aria-disabled:opacity-60`}
              >
                {ready ? <RotateCcw className="h-4 w-4" aria-hidden="true" /> : <AiMark working={reading} />}
                {reading ? 'Reading...' : ready ? 'Review again' : 'Review my resume'}
              </button>
              {!reading && (
                <button type="button" onClick={() => onJobOpenChange(true)} className="btn-on-ink">
                  <ClipboardList className="h-4 w-4" aria-hidden="true" />
                  {job ? 'Change job post' : 'Add a job post'}
                </button>
              )}
            </div>
          )}
        </div>

        {reading && <ReadingLine texts={coach.outline.map(({ text }) => text)} />}
        {!askForJob && coach.outline.length > 1 && <Outline coach={coach} />}

        {askForJob && (
          <div>
            <label htmlFor={`${id}-job`} className="mb-edit-field block text-sm font-semibold">
              Job post you are applying for
            </label>
            <textarea
              id={`${id}-job`}
              ref={jobRef}
              value={coach.job}
              onChange={(event) => coach.setJob(event.target.value)}
              placeholder="Paste the full job post"
              className="ph-no-capture h-32 w-full resize-y rounded-lg border border-gray-300 bg-white p-3 text-base text-ink placeholder:text-ink/60 focus:outline-none focus:ring-2 focus:ring-accent-text lg:text-sm"
            />
            <p role="status" className="mt-1 text-sm text-white/70 empty:hidden">
              {job && job.length < 50
                ? 'Paste a little more, at least 50 characters.'
                : job.length > 8000
                  ? 'Only the first 8,000 characters are read.'
                  : ''}
            </p>
            <div className="mt-edit-field flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-disabled={job.length < 50}
                onClick={() => job.length >= 50 && leaveStep(coach.job, true)}
                className="btn-primary gap-2 px-5 aria-disabled:opacity-60"
              >
                <AiMark />
                Review for this job
              </button>
              {ready ? (
                <button type="button" onClick={() => leaveStep('', false)} className="btn-on-ink border border-white/25">
                  <X className="h-4 w-4" aria-hidden="true" />
                  {job ? 'Remove job' : 'Cancel'}
                </button>
              ) : (
                <button type="button" onClick={() => leaveStep('', true)} className="btn-on-ink border border-white/25">
                  <SkipForward className="h-4 w-4" aria-hidden="true" />
                  Skip, just review
                </button>
              )}
            </div>
          </div>
        )}

        <p role="status" className="text-sm empty:hidden">
          {coach.message}
        </p>

        {ready && coach.fixes.size > 0 && <Fixes key={coach.run} coach={coach} />}
        {ready && coach.skills.length > 0 && <Skills key={`skills-${coach.run}`} coach={coach} />}
        {ready && coach.requirements && <JobMatch key={`job-${coach.run}`} coach={coach} sections={sections} />}

        <div className="-mb-2 flex flex-wrap items-center justify-between gap-x-edit-group">
          <div className="flex items-center gap-2">
            <label htmlFor={`${id}-spelling`} className="text-sm text-white/70">
              Spelling
            </label>
            {/* Safari paints its own white menu unless told not to */}
            <span className="relative">
              <select
                id={`${id}-spelling`}
                value={coach.spelling ?? ''}
                disabled={reading}
                onChange={({ target: { value } }) => coach.chooseSpelling(value === 'UK' || value === 'US' ? value : undefined)}
                className="min-h-11 appearance-none rounded-lg border border-white/25 bg-ink pl-3 pr-9 text-base text-white focus:outline-none focus:ring-2 focus:ring-accent disabled:opacity-60 lg:text-sm"
              >
                <option value="">As I write it</option>
                <option value="UK">UK</option>
                <option value="US">US</option>
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/70" aria-hidden="true" />
            </span>
          </div>
          <Link to="/privacy-policy#third-party" target="_blank" className="btn-on-ink -mr-3 text-white/70">
            Privacy
          </Link>
        </div>
      </section>

      <p role="status" className="sr-only">
        <span key={coach.saidCount}>{coach.said}</span>
      </p>

      {!reading && (left > 0 || done.length > 0 || undone.length > 0) && (
        // On a phone it docks over the action bar, in thumb reach and clear of the fields
        <div className="review-dock pointer-events-none z-20 max-lg:fixed max-lg:inset-x-4 max-lg:bottom-[calc(var(--mobile-action-bar-height)+0.5rem)] lg:sticky lg:top-[calc(var(--header-height-desktop)+0.5rem)] lg:mb-edit-group lg:flex lg:justify-end">
          <div className="pointer-events-auto flex items-center rounded-lg bg-ink text-white shadow-xl ring-1 ring-white/25">
            <StepButton verb="Undo" change={done[done.length - 1]} Icon={Undo2} onClick={() => coach.undo()} />
            <StepButton verb="Redo" change={undone[undone.length - 1]} Icon={Redo2} onClick={coach.redo} />
            {left > 0 && (
              <button
                type="button"
                onClick={next}
                className="ml-auto inline-flex min-h-11 items-center gap-2 rounded-lg px-4 text-sm font-semibold transition-transform duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                Next line
                <span className="tabular-nums text-white/60">{left} left</span>
                <ArrowDown className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
