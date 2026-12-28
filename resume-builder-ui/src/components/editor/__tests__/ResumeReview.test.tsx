import { useState } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ResumeCoachProvider } from '../../../hooks/useResumeCoach';
import { requestJobMatch, requestRefine, requestReview, TailorError } from '../../../services/tailor';
import type { Section } from '../../../types';
import CoachLine from '../CoachLine';
import ReviewBar from '../ReviewBar';

vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ session: { access_token: 'token' } }) }));
vi.mock('../../../services/tailor', async (actual) => ({
  ...(await actual<object>()),
  requestReview: vi.fn(),
  requestRefine: vi.fn(),
  requestJobMatch: vi.fn(),
}));
const undoToast = vi.hoisted(() => vi.fn());
vi.mock('../../../utils/undoToast', () => ({ toastUndo: undoToast }));
const toast = vi.hoisted(() => vi.fn());
vi.mock('react-hot-toast', () => ({ toast }));

const SUMMARY = 'Calm planer.\n\nLikes tidy depots.';
const START = ['Plan the the routes', 'Responsible for training of staff', 'Improved stock checks', 'Cut delays by 30%'];

const JOB = [{ company: 'Acme', title: 'Planner', dates: 'Present', description: START }];

const SKILLS = ['Microsoft Excel', 'MS Excel', 'SQL'];

function Harness({ jobs = JOB, resumeId }: { jobs?: typeof JOB; resumeId?: string }) {
  const [sections, setSections] = useState([
    { name: 'Experience', type: 'experience', content: jobs },
    { name: 'Summary', type: 'text', content: SUMMARY },
    { name: 'Skills', type: 'inline-list', content: SKILLS },
  ] as unknown as Section[]);
  const [jobOpen, setJobOpen] = useState(false);
  const lines = (sections[0].content as { description: string[] }[])[0]?.description ?? [];
  const edit = (at: number, value: string) =>
    setSections(([first, ...rest]) => {
      const [job] = first.content as typeof JOB;
      const description = job.description.map((line, i) => (i === at ? value : line));
      return [{ ...first, content: [{ ...job, description }] } as unknown as Section, ...rest];
    });
  const addJob = () => setSections(([first, ...rest]) => [{ ...first, content: [{ ...JOB[0], description: [] }] } as unknown as Section, ...rest]);
  return (
    <MemoryRouter>
    <ResumeCoachProvider sections={sections} setSections={setSections} resumeId={resumeId}>
      <ReviewBar sections={sections} jobOpen={jobOpen} onJobOpenChange={setJobOpen} />
      <button onClick={addJob}>Add job</button>
      <pre data-testid="summary">{sections[1].content as string}</pre>
      <p data-testid="skills">{(sections[2].content as string[]).join(', ')}</p>
      <ol aria-label="lines">
        {lines.map((line, i) => (
          <li key={i}>
            <input aria-label={`Type line ${i + 1}`} value={line} onChange={(event) => edit(i, event.target.value)} />
            <CoachLine text={line}>
              <div className="ProseMirror" data-testid="line">{line}</div>
            </CoachLine>
          </li>
        ))}
      </ol>
    </ResumeCoachProvider>
    </MemoryRouter>
  );
}

const texts = () => screen.getAllByTestId('line').map((line) => line.textContent);
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
/** Starts a review without a job post. */
const start = () => {
  press('Review my resume');
  press('Skip, just review');
};

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  localStorage.clear();
  // jsdom has no layout
  Element.prototype.scrollIntoView = vi.fn();
  Range.prototype.getBoundingClientRect = () => new DOMRect();
  vi.mocked(requestReview).mockResolvedValue({
    items: [
      { id: '0.0.1', verdict: 'rewrite', why: 'Hides the action', question: null, text: 'Trained staff' },
      { id: '0.0.2', verdict: 'ask', why: 'No result', question: 'What got better?', text: null },
    ],
    fixes: [{ id: '0.0.0', kind: 'typo', text: 'Plan the routes' }],
    leads: [{ line: '0.0.3', why: 'Shows a real result' }],
    skills: [],
  });
});

async function review(props: Parameters<typeof Harness>[0] = {}) {
  const view = render(<Harness {...props} />);
  start();
  await screen.findByRole('button', { name: 'Review again' });
  return view;
}

const type = (line: number, value: string) =>
  fireEvent.change(screen.getByLabelText(`Type line ${line}`), { target: { value } });
/** False when the editor took the shortcut. */
const keys = (target: Element, key: string, extra: KeyboardEventInit = { ctrlKey: true }) =>
  fireEvent.keyDown(target, { key, ...extra });
const announced = () => document.querySelector('p.sr-only[role="status"]')!.textContent;

/** A job post with one missing must-have, and a line written for it and added. */
async function addGapLine(props: Parameters<typeof Harness>[0] = {}) {
  vi.mocked(requestJobMatch).mockResolvedValue([
    { term: 'Rota planning', must: true, status: 'missing', line: null, question: 'Have you planned rotas?' },
  ]);
  vi.mocked(requestReview).mockResolvedValue({ items: [], fixes: [], leads: [], skills: [] });
  const view = render(<Harness {...props} />);
  press('Tailor to a job');
  fireEvent.change(screen.getByLabelText('Job post you are applying for'), { target: { value: 'Rota planning is essential. '.repeat(3) } });
  press('Review for this job');
  await screen.findByText('1 must-have not found on your resume');
  vi.mocked(requestReview).mockResolvedValue({
    items: [{ id: '0', verdict: 'rewrite', why: '', question: null, text: 'Planned rotas for 12 staff' }], fixes: [], leads: [], skills: [],
  });
  fireEvent.change(screen.getByLabelText('Have you planned rotas?'), { target: { value: '12 staff' } });
  fireEvent.click(screen.getByText('Write it'));
  fireEvent.click(await screen.findByText('Add line'));
  return view;
}

const TWO_SLIPS = () =>
  vi.mocked(requestReview).mockResolvedValue({
    items: [], leads: [], skills: [],
    fixes: [{ id: '0.0.0', kind: 'typo', text: 'Plan the routes' }, { id: '0.0.3', kind: 'tense', text: 'Cuts delays by 30%' }],
  });
const FIXED = ['Plan the routes', START[1], START[2], 'Cuts delays by 30%'];

describe('reviewing a resume in the editor', () => {
  it('changes nothing until asked', async () => {
    await review();
    expect(texts()).toEqual(START);
  });

  it('uses a rewrite and takes it back', async () => {
    await review();
    press('Use this');
    expect(texts()[1]).toBe('Trained staff');
    press('Undo');
    expect(texts()).toEqual(START);
  });

  it('fixes every slip at once and hands back an undo', async () => {
    await review();
    press(/^Fix /);
    expect(texts()[0]).toBe('Plan the routes');
    undoToast.mock.calls[0][1]();
    await waitFor(() => expect(texts()).toEqual(START));
  });

  it('fixes or leaves one slip at a time, and says why', async () => {
    vi.mocked(requestReview).mockResolvedValue({
      items: [], leads: [], skills: [],
      fixes: [{ id: '0.0.0', kind: 'typo', text: 'Plan the routes' }, { id: '0.0.3', kind: 'tense', text: 'Cuts delays by 30%' }],
    });
    await review();
    expect(screen.getByText('Typo')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Fix all 2' })).toBeInTheDocument();
    press('Leave Cut');
    expect(screen.queryByText('Tense that fits this job')).not.toBeInTheDocument();
    press(/^Fix /);
    expect(texts()).toEqual(['Plan the routes', ...START.slice(1)]);
    expect(screen.queryByText(/small slip/)).not.toBeInTheDocument();
  });

  it('names a full stop that was evened out', async () => {
    vi.mocked(requestReview).mockResolvedValue({ items: [], fixes: [], leads: [], skills: [] });
    const lines = ['Ran the depot.', 'Cut delays', 'Led the shift.', 'Trained staff.'];
    render(<Harness jobs={[{ ...JOB[0], description: lines }]} />);
    start();
    expect(await screen.findByText('Full stop, like most of your lines')).toBeInTheDocument();
    press(/^Fix /);
    expect(texts()[1]).toBe('Cut delays.');
  });

  it('offers the tighter line that came with a question', async () => {
    vi.mocked(requestReview).mockResolvedValue({
      items: [{ id: '0.0.2', verdict: 'ask', why: 'No result', question: 'What got better?', text: 'Improved stock check process' }],
      fixes: [], leads: [], skills: [],
    });
    await review();
    expect(screen.queryByLabelText('What got better?')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add a detail' })).toBeInTheDocument();
    press('Use this');
    expect(texts()[2]).toBe('Improved stock check process');
    press('Undo');
    expect(texts()).toEqual(START);
  });

  it('puts a summary back with its line breaks after an undo', async () => {
    vi.mocked(requestReview).mockResolvedValue({
      items: [], fixes: [{ id: '1', kind: 'typo', text: 'Calm planner.\n\nLikes tidy depots.' }], leads: [], skills: [],
    });
    await review();
    press(/^Fix /);
    expect(screen.getByTestId('summary').textContent).toBe('Calm planner.\n\nLikes tidy depots.');
    undoToast.mock.calls[0][1]();
    await waitFor(() => expect(screen.getByTestId('summary').textContent).toBe(SUMMARY));
  });

  /** Reviews against a post that wants one thing, and answers its question. */
  async function answerGap(wanted: object, reply: object, props: Parameters<typeof Harness>[0] = {}) {
    vi.mocked(requestJobMatch).mockResolvedValue([
      { term: 'several languages', must: true, status: 'missing', line: null, question: 'Which ones?', ...wanted } as never,
    ]);
    vi.mocked(requestReview).mockResolvedValue({ items: [], fixes: [], leads: [], skills: [] });
    render(<Harness {...props} />);
    press('Tailor to a job');
    fireEvent.change(screen.getByLabelText('Job post you are applying for'), { target: { value: 'Knows several languages. '.repeat(4) } });
    press('Review for this job');
    const field = await screen.findByLabelText('Which ones?');
    vi.mocked(requestReview).mockResolvedValue({
      items: [{ id: '0', verdict: 'rewrite', why: '', question: null, text: 'Used Python and Go' }], fixes: [], leads: [], skills: [], ...reply,
    });
    fireEvent.change(field, { target: { value: 'Python and Go' } });
    fireEvent.click(screen.getByText('Write it'));
    return (await screen.findByLabelText('Add to')) as HTMLSelectElement;
  }
  const picked = (select: HTMLSelectElement) => select.selectedOptions[0].textContent;

  it('suggests the skill list for skills, adds them in one press and undoes them in one', async () => {
    const add = (name: string) => ({ action: 'add', list: '2', name, line: '0', same: null, why: '' }) as never;
    const select = await answerGap({ place: 'skills' }, { skills: [add('Python'), add('Go')] });
    expect(picked(select)).toBe('Skills (suggested)');
    press('Add 2 skills');
    expect(screen.getByTestId('skills')).toHaveTextContent('Microsoft Excel, MS Excel, SQL, Python, Go');
    expect(screen.getByText('Added to your resume.')).toBeInTheDocument();
    press('Undo: added 2 skills');
    expect(screen.getByTestId('skills')).toHaveTextContent(/SQL$/);
  });

  it('lets someone with no jobs answer, and lists a job added later', async () => {
    const select = await answerGap({ place: 'job' }, {}, { jobs: [] });
    expect(picked(select)).toBe('Summary (suggested)');
    press('Add job');
    fireEvent.change(select, { target: { value: '0.0' } });
    fireEvent.click(screen.getByText('Add line'));
    expect(texts()).toEqual(['Used Python and Go']);
  });

  it('names the section when a list proves a requirement, not a line', async () => {
    vi.mocked(requestJobMatch).mockResolvedValue([
      { term: 'SQL', must: true, status: 'shown', line: 'fact.2.0', question: null, place: 'skills' },
      { term: 'Stock', must: true, status: 'shown', line: '0.0.2', question: null, place: 'job' },
    ]);
    render(<Harness />);
    press('Tailor to a job');
    fireEvent.change(screen.getByLabelText('Job post you are applying for'), { target: { value: 'SQL is essential. '.repeat(4) } });
    press('Review for this job');
    expect(await screen.findByRole('button', { name: 'See Skills', hidden: true })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'See line', hidden: true })).toBeInTheDocument();
    const items = vi.mocked(requestJobMatch).mock.lastCall![0].items.map(({ text }) => text);
    expect(items).toContain(SKILLS.join(', '));
    expect(JSON.stringify(items)).not.toContain('Acme');
  });

  it('turns an answer into a line to accept', async () => {
    await review();
    press('Add a detail');
    expect(screen.getByLabelText('What got better?')).toHaveFocus();
    vi.mocked(requestReview).mockResolvedValue({
      items: [{ id: '0', verdict: 'rewrite', why: '', question: null, text: 'Halved stock errors' }], fixes: [], leads: [], skills: [],
    });
    fireEvent.change(screen.getByLabelText('What got better?'), { target: { value: 'errors halved' } });
    press('Write it');
    await screen.findByText('Written from your answer');
    expect(vi.mocked(requestReview).mock.lastCall![0].items[0]).toMatchObject({ text: START[2], answer: 'errors halved' });
    expect(texts()[2]).toBe(START[2]);
  });

  it('moves the best line to the top', async () => {
    await review();
    press('Move to top');
    expect(texts()).toEqual([START[3], START[0], START[1], START[2]]);
  });

  it('writes a line for a gap in the job post and adds it on request', async () => {
    vi.mocked(requestJobMatch).mockResolvedValue([
      { term: 'Rota planning', must: true, status: 'missing', line: null, question: 'Have you planned rotas?' },
    ]);
    render(<Harness />);
    press('Tailor to a job');
    fireEvent.change(screen.getByLabelText('Job post you are applying for'), { target: { value: 'Rota planning is essential. '.repeat(3) } });
    press('Review for this job');
    await screen.findByText('1 must-have not found on your resume');
    vi.mocked(requestReview).mockResolvedValue({
      items: [{ id: '0', verdict: 'rewrite', why: '', question: null, text: 'Planned rotas for 12 staff' }], fixes: [], leads: [], skills: [],
    });
    const gap = screen.getByText('Rota planning').closest('li')!;
    fireEvent.change(within(gap).getByLabelText('Have you planned rotas?'), { target: { value: '12 staff' } });
    fireEvent.click(within(gap).getByText('Write it'));
    fireEvent.click(await within(gap).findByText('Add line'));
    expect(texts().at(-1)).toBe('Planned rotas for 12 staff');
    expect(JSON.stringify(vi.mocked(requestReview).mock.calls)).not.toContain('Acme');
  });

  it('says why a review failed and lets the person try again', async () => {
    vi.mocked(requestReview).mockRejectedValue(new TailorError('busy', 'Try again later.'));
    render(<Harness />);
    start();
    await screen.findByText('Try again later.');
    expect(screen.getByRole('button', { name: 'Review my resume' })).toBeEnabled();
    expect(texts()).toEqual(START);
  });
});

const AI_BUTTON = 'Rewrite this line with AI';
const refineLine = (line: number) =>
  fireEvent.click(within(screen.getAllByRole('listitem').find((li) => within(li).queryByLabelText(`Type line ${line}`))!).getByRole('button', { name: AI_BUTTON }));

describe('rewriting one line', () => {
  it('works before any review, and survives a refresh', async () => {
    vi.mocked(requestRefine).mockResolvedValue({ id: '0.0.1', verdict: 'rewrite', why: 'Hides the action', question: null, text: 'Trained staff' });
    const view = render(<Harness resumeId="r1" />);
    refineLine(2);
    expect(screen.getByRole('button', { name: 'AI is rewriting this line' })).toHaveAttribute('aria-disabled', 'true');
    expect(await screen.findByRole('button', { name: 'Use this' })).toHaveFocus();
    expect(texts()).toEqual(START);
    expect(vi.mocked(requestRefine).mock.lastCall![0].item).toMatchObject({ text: START[1], context: 'Planner' });
    press('Use this');
    expect(texts()[1]).toBe('Trained staff');
    const after = texts() as string[];
    view.unmount();

    render(<Harness resumeId="r1" jobs={[{ ...JOB[0], description: after }]} />);
    expect(screen.getByRole('button', { name: 'Review my resume' })).toBeInTheDocument();
    press('Undo: rewrote a line');
    expect(texts()).toEqual(START);
  });

  it('says so when there is nothing better, or when it fails', async () => {
    vi.mocked(requestRefine).mockResolvedValue(null);
    render(<Harness />);
    refineLine(4);
    await waitFor(() => expect(toast).toHaveBeenCalledWith('This line already reads well.', expect.anything()));
    vi.mocked(requestRefine).mockRejectedValue(new TailorError('limit_user', 'Try again tomorrow.'));
    // A line AI cannot beat counts as strong and gets no second button
    expect(screen.getAllByRole('button', { name: AI_BUTTON })).toHaveLength(3);
    refineLine(3);
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Try again tomorrow.', expect.anything()));
    expect(texts()).toEqual(START);
  });

  it('offers nothing on a line that is never sent, or one with a suggestion waiting', async () => {
    render(<Harness jobs={[{ ...JOB[0], description: ['Reach me at sam@example.com', ...START.slice(1)] }]} />);
    expect(screen.getAllByRole('button', { name: AI_BUTTON })).toHaveLength(3);
    vi.mocked(requestReview).mockResolvedValue({
      items: [{ id: '0.0.1', verdict: 'rewrite', why: '', question: null, text: 'Trained staff' }], fixes: [], leads: [], skills: [],
    });
    start();
    await screen.findByRole('button', { name: 'Use this' });
    // The rest came back strong
    expect(screen.queryAllByRole('button', { name: AI_BUTTON })).toHaveLength(0);
    expect(screen.getAllByText('Strong line')).toHaveLength(2);
  });
});

describe('the outline in the card', () => {
  const cells = () => [...screen.getByTestId('outline').children].map((cell) => cell.getAttribute('data-state'));

  it('shows their own lines while reading, then which ones can be sharper', async () => {
    let reply!: (review: Awaited<ReturnType<typeof requestReview>>) => void;
    vi.mocked(requestReview).mockReturnValue(new Promise((resolve) => (reply = resolve)));
    const { container } = render(<Harness />);
    expect(cells()).toEqual(Array(5).fill('unread'));
    start();
    expect(cells()).toEqual(Array(5).fill('reading'));
    expect(container.querySelector('p.ph-no-capture')).toHaveTextContent(START[0]);
    await act(async () =>
      reply({ items: [{ id: '0.0.1', verdict: 'rewrite', why: '', question: null, text: 'Trained staff' }], fixes: [], leads: [], skills: [] })
    );
    expect(cells()).toEqual(['strong', 'weak', 'strong', 'strong', 'strong']);
    press('Use this');
    expect(cells()).toEqual(Array(5).fill('strong'));
  });
});

describe('improving every flagged line', () => {
  const flag = () =>
    vi.mocked(requestReview).mockResolvedValue({
      items: [
        { id: '0.0.1', verdict: 'rewrite', why: '', question: null, text: 'Trained staff' },
        { id: '0.0.2', verdict: 'ask', why: '', question: 'What got better?', text: 'Tightened stock checks' },
        { id: '0.0.3', verdict: 'ask', why: '', question: 'How?', text: null },
      ],
      fixes: [], leads: [], skills: [],
    });
  const IMPROVED = [START[0], 'Trained staff', 'Tightened stock checks', START[3]];

  it('changes them in one press and one undo, and leaves the rest', async () => {
    flag();
    await review();
    press('Improve all 2');
    expect(texts()).toEqual(IMPROVED);
    press('Undo: rewrote 2 lines');
    expect(texts()).toEqual(START);
    expect(screen.getByRole('button', { name: 'Improve all 2' })).toBeInTheDocument();
  });

  it('takes back one of them from its own line', async () => {
    flag();
    await review();
    press('Improve all 2');
    fireEvent.click(screen.getAllByRole('button', { name: 'Undo' })[0]);
    expect(texts()).toEqual([START[0], START[1], 'Tightened stock checks', START[3]]);
    // The message that came with "Improve all" still takes back the rest
    act(() => undoToast.mock.calls[0][1]());
    expect(texts()).toEqual(START);
    press('Redo: rewrote a line');
    press('Undo: rewrote a line');
    expect(texts()).toEqual(START);
    press('Redo: rewrote a line');
    press('Redo: rewrote a line');
    expect(texts()).toEqual(IMPROVED);
  });
});

describe('skills', () => {
  const skills = () => screen.getByTestId('skills').textContent;
  beforeEach(() => {
    vi.mocked(requestReview).mockResolvedValue({
      items: [], fixes: [], leads: [],
      skills: [
        { action: 'add', list: '2', name: 'Route planning', line: '0.0.0', same: null, why: '' },
        { action: 'remove', list: '2', name: 'MS Excel', line: null, same: 'Microsoft Excel', why: 'Same tool' },
      ],
    });
  });
  const reviewed = async (resumeId?: string) => {
    const view = render(<Harness resumeId={resumeId} />);
    start();
    await screen.findByRole('heading', { name: '2 skill changes to consider' });
    return view;
  };

  it('sends the lists, and changes them only on a press', async () => {
    await reviewed();
    expect(vi.mocked(requestReview).mock.calls[0][0].skills).toEqual([{ id: '2', name: 'Skills', skills: SKILLS }]);
    expect(skills()).toBe('Microsoft Excel, MS Excel, SQL');
    expect(screen.getByText('Your line shows it: "Plan the the routes"')).toBeInTheDocument();
    press('Add Route planning');
    press('Remove MS Excel');
    expect(skills()).toBe('Microsoft Excel, SQL, Route planning');
    expect(screen.queryByRole('heading', { name: /to consider/ })).toBeNull();
  });

  it('undoes both after a refresh, and puts a removed skill back in its place', async () => {
    const { unmount } = await reviewed('r1');
    press('Remove MS Excel');
    press('Undo: removed a skill');
    expect(skills()).toBe('Microsoft Excel, MS Excel, SQL');
    press('Redo: removed a skill');
    expect(skills()).toBe('Microsoft Excel, SQL');
    unmount();
    render(<Harness resumeId="r1" />);
    expect(screen.getByRole('button', { name: 'Undo: removed a skill' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add Route planning' })).toBeInTheDocument();
  });

  it('leaves the list alone when a suggestion is turned down', async () => {
    await reviewed();
    press('Leave MS Excel');
    expect(screen.getByRole('heading', { name: '1 skill change to consider' })).toBeInTheDocument();
    expect(skills()).toBe('Microsoft Excel, MS Excel, SQL');
  });
});

it('goes to the next suggestion without opening a text field', async () => {
  await review();
  press(/^Next line/);
  expect(screen.getByRole('button', { name: 'Use this' })).toHaveFocus();
  press(/^Next line/);
  expect(screen.getByRole('button', { name: 'Add a detail' })).toHaveFocus();
});

describe('the job post step', () => {
  it('asks once, and not again after a skip', async () => {
    const view = render(<Harness />);
    press('Review my resume');
    expect(screen.getByLabelText('Job post you are applying for')).toHaveFocus();
    expect(requestReview).not.toHaveBeenCalled();
    press('Skip, just review');
    await screen.findByRole('button', { name: 'Review again' });
    expect(requestJobMatch).not.toHaveBeenCalled();
    press('Review again');
    await waitFor(() => expect(requestReview).toHaveBeenCalledTimes(2));
    view.unmount();
    render(<Harness />);
    press('Review my resume');
    await waitFor(() => expect(requestReview).toHaveBeenCalledTimes(3));
  });

  it('waits for enough of a post', () => {
    render(<Harness />);
    press('Review my resume');
    fireEvent.change(screen.getByLabelText('Job post you are applying for'), { target: { value: 'Planner' } });
    press('Review for this job');
    expect(screen.getByText('Paste a little more, at least 50 characters.')).toBeInTheDocument();
    expect(requestReview).not.toHaveBeenCalled();
  });
});

it('sends the chosen spelling, remembers it, and names it as the reason', async () => {
  vi.mocked(requestReview).mockResolvedValue({ items: [], fixes: [{ id: '0.0.0', kind: 'spelling', text: 'Plan the routes' }], leads: [], skills: [] });
  const view = render(<Harness />);
  fireEvent.change(screen.getByLabelText('Spelling'), { target: { value: 'UK' } });
  start();
  await screen.findByText('UK spelling, as you chose');
  expect(vi.mocked(requestReview).mock.lastCall![0].spelling).toBe('UK');
  fireEvent.change(screen.getByLabelText('Spelling'), { target: { value: 'US' } });
  expect(screen.queryByText(/spelling, as you chose/)).not.toBeInTheDocument();
  view.unmount();
  render(<Harness />);
  expect(screen.getByLabelText('Spelling')).toHaveValue('US');
});

describe('undo and redo of review changes', () => {
  it('has nothing to undo until something changes', async () => {
    await review();
    expect(screen.getByRole('button', { name: 'Nothing to undo' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('button', { name: 'Nothing to redo' })).toHaveAttribute('aria-disabled', 'true');
    press('Nothing to undo');
    expect(texts()).toEqual(START);
  });

  it('undoes and redoes a rewrite, and offers the suggestion again in between', async () => {
    await review();
    press('Use this');
    press('Undo: rewrote a line');
    expect(texts()).toEqual(START);
    expect(announced()).toBe('Undone: rewrote a line');
    expect(screen.getByRole('button', { name: 'Use this' })).toBeInTheDocument();
    press('Redo: rewrote a line');
    expect(texts()[1]).toBe('Trained staff');
    expect(announced()).toBe('Redone: rewrote a line');
    expect(screen.queryByRole('button', { name: 'Use this' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Changed by AI/ })).toBeInTheDocument();
  });

  it('undoes and redoes fixing every slip', async () => {
    TWO_SLIPS();
    await review();
    press('Fix all 2');
    press('Undo: fixed 2 lines');
    expect(texts()).toEqual(START);
    expect(screen.getByRole('button', { name: 'Fix all 2' })).toBeInTheDocument();
    press('Redo: fixed 2 lines');
    expect(texts()).toEqual(FIXED);
    expect(screen.queryByText(/small slip/)).not.toBeInTheDocument();
  });

  it('undoes and redoes a move', async () => {
    await review();
    press('Move to top');
    expect(screen.queryByRole('button', { name: 'Move to top' })).not.toBeInTheDocument();
    press('Undo: moved a line up');
    expect(texts()).toEqual(START);
    expect(screen.getByRole('button', { name: 'Move to top' })).toBeInTheDocument();
    press('Redo: moved a line up');
    expect(texts()[0]).toBe(START[3]);
  });

  it('undoes and redoes an added line, and the gap follows', async () => {
    await addGapLine();
    expect(screen.getByText('Added to your resume.')).toBeInTheDocument();
    press('Undo: added a line');
    expect(texts()).toEqual(START);
    expect(screen.queryByText('Added to your resume.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add line' })).toBeInTheDocument();
    press('Redo: added a line');
    expect(texts()).toEqual([...START, 'Planned rotas for 12 staff']);
    expect(screen.getByText('Added to your resume.')).toBeInTheDocument();
  });

  it('keeps a later hand edit while the other lines of the same change go back', async () => {
    TWO_SLIPS();
    await review();
    press('Fix all 2');
    type(1, 'Planned every route');
    press('Undo: fixed 2 lines');
    expect(texts()).toEqual(['Planned every route', ...START.slice(1)]);
    press('Redo: fixed a line');
    expect(texts()).toEqual(['Planned every route', ...FIXED.slice(1)]);
  });

  it('says so and moves on when the changed line was rewritten by hand', async () => {
    await review();
    press('Move to top');
    press('Use this');
    type(3, 'My own words');
    press('Undo: rewrote a line');
    expect(texts()[2]).toBe('My own words');
    expect(toast).toHaveBeenCalledWith('That line has changed since, so it stays as it is.', expect.anything());
    // Dropped, so the change under it can still be undone
    press('Undo: moved a line up');
    expect(texts()).toEqual([START[0], 'My own words', START[2], START[3]]);
  });

  it('leaves alone a line the person wrote that matches the AI wording', async () => {
    vi.mocked(requestReview).mockResolvedValue({
      items: [{ id: '0.0.1', verdict: 'rewrite', why: 'Hides the action', question: null, text: 'Trained staff' }],
      fixes: [], leads: [], skills: [],
    });
    await review();
    press('Use this');
    type(1, 'Trained staff');
    press('Undo: rewrote a line');
    expect(texts()).toEqual(['Trained staff', ...START.slice(1)]);
  });

  it('undoes an earlier change out of order, from its own line or its toast', async () => {
    await review();
    press(/^Fix /);
    press('Use this');
    press('Move to top');
    press('Undo');
    expect(texts()).toEqual([START[3], 'Plan the routes', START[1], START[2]]);
    act(() => undoToast.mock.calls[0][1]());
    expect(texts()).toEqual([START[3], ...START.slice(0, 3)]);
    // Already undone, so the toast has nothing left to do
    act(() => undoToast.mock.calls[0][1]());
    expect(screen.getByRole('button', { name: 'Redo: fixed a line' })).toBeInTheDocument();
    expect(toast).not.toHaveBeenCalled();
  });

  it('offers nothing more on a line once it reads as the AI wrote it', async () => {
    vi.mocked(requestReview).mockResolvedValue({
      items: [{ id: '0.0.1', verdict: 'rewrite', why: 'Extra full stop', question: null, text: START[1] }],
      fixes: [], leads: [], skills: [],
    });
    await review();
    press('Use this');
    expect(screen.queryByRole('button', { name: 'Use this' })).not.toBeInTheDocument();
  });

  it('forgets what could be redone once something new changes', async () => {
    await review();
    press('Use this');
    press('Undo: rewrote a line');
    press('Move to top');
    expect(screen.getByRole('button', { name: 'Nothing to redo' })).toBeInTheDocument();
  });

  it('scrolls to an off screen line before putting it back', async () => {
    await review();
    press('Use this');
    const box = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ top: 5000 } as DOMRect);
    press('Undo: rewrote a line');
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'instant' });
    box.mockRestore();
  });

  it('works from the keyboard outside fields and leaves fields their own undo', async () => {
    await review();
    expect(keys(document.body, 'z')).toBe(true);
    press('Use this');

    expect(keys(screen.getByLabelText('Type line 1'), 'z')).toBe(true);
    const dialog = document.body.appendChild(document.createElement('div'));
    dialog.setAttribute('role', 'dialog');
    expect(keys(document.body, 'z')).toBe(true);
    dialog.remove();
    expect(texts()[1]).toBe('Trained staff');

    expect(keys(document.body, 'z')).toBe(false);
    expect(texts()).toEqual(START);
    keys(document.body, 'Z', { metaKey: true, shiftKey: true });
    expect(texts()[1]).toBe('Trained staff');
    keys(document.body, 'z', { metaKey: true });
    keys(document.body, 'y');
    expect(texts()[1]).toBe('Trained staff');
  });

  it('brings the review and its history back after a refresh', async () => {
    const view = await review({ resumeId: 'r1' });
    press('Use this');
    const after = texts() as string[];
    view.unmount();

    render(<Harness resumeId="r1" jobs={[{ ...JOB[0], description: after }]} />);
    expect(screen.getByRole('button', { name: 'Review again' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Move to top' })).toBeInTheDocument();
    press('Undo: rewrote a line');
    expect(texts()).toEqual(START);
    expect(screen.getByRole('button', { name: 'Use this' })).toBeInTheDocument();
  });

  it('remembers an added line after a refresh', async () => {
    const view = await addGapLine({ resumeId: 'r1' });
    const after = texts() as string[];
    view.unmount();

    render(<Harness resumeId="r1" jobs={[{ ...JOB[0], description: after }]} />);
    expect(screen.getByText('Added to your resume.')).toBeInTheDocument();
    press('Undo: added a line');
    expect(texts()).toEqual(START);
  });

  it('keeps each resume to itself and stores nothing before a review', async () => {
    const view = render(<Harness resumeId="r1" />);
    expect(sessionStorage.length).toBe(0);
    view.unmount();
    (await review({ resumeId: 'r1' })).unmount();
    render(<Harness resumeId="r2" />);
    expect(screen.getByRole('button', { name: 'Review my resume' })).toBeInTheDocument();
  });

  it.each([
    'not json',
    'null',
    '{"v":0}',
    '{"v":1,"notes":[],"leads":[],"fixes":[],"read":[],"job":"","requirements":null,"history":{"done":[{"kind":"fix"}],"undone":[]}}',
    '{"v":1,"notes":[["x",{"kind":"kept","before":"y"}]],"leads":[],"fixes":[],"read":[],"job":"","requirements":null,"history":{"done":[],"undone":[]}}',
  ])('starts clean from stored junk: %s', (junk) => {
    sessionStorage.setItem('efr-review-r1', junk);
    render(<Harness resumeId="r1" />);
    expect(screen.getByRole('button', { name: 'Review my resume' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nothing to undo' })).not.toBeInTheDocument();
  });
});
