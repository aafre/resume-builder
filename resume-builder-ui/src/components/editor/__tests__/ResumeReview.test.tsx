import { useState } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ResumeCoachProvider } from '../../../hooks/useResumeCoach';
import { requestJobMatch, requestReview, TailorError } from '../../../services/tailor';
import type { Section } from '../../../types';
import CoachLine from '../CoachLine';
import ReviewBar from '../ReviewBar';

vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ session: { access_token: 'token' } }) }));
vi.mock('../../../services/tailor', async (actual) => ({
  ...(await actual<object>()),
  requestReview: vi.fn(),
  requestJobMatch: vi.fn(),
}));
const undoToast = vi.hoisted(() => vi.fn());
vi.mock('../../../utils/undoToast', () => ({ toastUndo: undoToast }));
const toast = vi.hoisted(() => vi.fn());
vi.mock('react-hot-toast', () => ({ toast }));

const SUMMARY = 'Calm planer.\n\nLikes tidy depots.';
const START = ['Plan the the routes', 'Responsible for training of staff', 'Improved stock checks', 'Cut delays by 30%'];

const JOB = [{ company: 'Acme', title: 'Planner', dates: 'Present', description: START }];

function Harness({ jobs = JOB, resumeId }: { jobs?: typeof JOB; resumeId?: string }) {
  const [sections, setSections] = useState([
    { name: 'Experience', type: 'experience', content: jobs },
    { name: 'Summary', type: 'text', content: SUMMARY },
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

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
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
  });
});

async function review(props: Parameters<typeof Harness>[0] = {}) {
  const view = render(<Harness {...props} />);
  press('Review my resume');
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
  vi.mocked(requestReview).mockResolvedValue({ items: [], fixes: [], leads: [] });
  const view = render(<Harness {...props} />);
  press('Add a job post');
  fireEvent.change(screen.getByLabelText('Job post you are applying for'), { target: { value: 'Rota planning is essential. '.repeat(3) } });
  press('Review my resume');
  await screen.findByText('1 must-have not found on your resume');
  vi.mocked(requestReview).mockResolvedValue({
    items: [{ id: '0', verdict: 'rewrite', why: '', question: null, text: 'Planned rotas for 12 staff' }], fixes: [], leads: [],
  });
  fireEvent.change(screen.getByLabelText('Have you planned rotas?'), { target: { value: '12 staff' } });
  fireEvent.click(screen.getByText('Write a line'));
  fireEvent.click(await screen.findByText('Add line'));
  return view;
}

const TWO_SLIPS = () =>
  vi.mocked(requestReview).mockResolvedValue({
    items: [], leads: [],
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
      items: [], leads: [],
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
    vi.mocked(requestReview).mockResolvedValue({ items: [], fixes: [], leads: [] });
    const lines = ['Ran the depot.', 'Cut delays', 'Led the shift.', 'Trained staff.'];
    render(<Harness jobs={[{ ...JOB[0], description: lines }]} />);
    press('Review my resume');
    expect(await screen.findByText('Full stop, like most of your lines')).toBeInTheDocument();
    press(/^Fix /);
    expect(texts()[1]).toBe('Cut delays.');
  });

  it('offers the tighter line that came with a question', async () => {
    vi.mocked(requestReview).mockResolvedValue({
      items: [{ id: '0.0.2', verdict: 'ask', why: 'No result', question: 'What got better?', text: 'Improved stock check process' }],
      fixes: [], leads: [],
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
      items: [], fixes: [{ id: '1', kind: 'typo', text: 'Calm planner.\n\nLikes tidy depots.' }], leads: [],
    });
    await review();
    press(/^Fix /);
    expect(screen.getByTestId('summary').textContent).toBe('Calm planner.\n\nLikes tidy depots.');
    undoToast.mock.calls[0][1]();
    await waitFor(() => expect(screen.getByTestId('summary').textContent).toBe(SUMMARY));
  });

  it('adds a line to a job created after the review', async () => {
    vi.mocked(requestJobMatch).mockResolvedValue([
      { term: 'Rotas', must: true, status: 'missing', line: null, question: 'Have you planned rotas?' },
    ]);
    vi.mocked(requestReview).mockResolvedValue({
      items: [], fixes: [], leads: [],
    });
    render(<Harness jobs={[]} />);
    press('Add a job post');
    fireEvent.change(screen.getByLabelText('Job post you are applying for'), { target: { value: 'Rotas are essential. '.repeat(4) } });
    press('Review my resume');
    await screen.findByText('Add a job first, then answer this.');
    press('Add job');
    vi.mocked(requestReview).mockResolvedValue({
      items: [{ id: '0', verdict: 'rewrite', why: '', question: null, text: 'Planned rotas' }], fixes: [], leads: [],
    });
    fireEvent.change(screen.getByLabelText('Have you planned rotas?'), { target: { value: 'yes' } });
    fireEvent.click(screen.getByText('Write a line'));
    fireEvent.click(await screen.findByText('Add line'));
    expect(texts()).toEqual(['Planned rotas']);
  });

  it('turns an answer into a line to accept', async () => {
    await review();
    press('Add a detail');
    expect(screen.getByLabelText('What got better?')).toHaveFocus();
    vi.mocked(requestReview).mockResolvedValue({
      items: [{ id: '0', verdict: 'rewrite', why: '', question: null, text: 'Halved stock errors' }], fixes: [], leads: [],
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
    press('Add a job post');
    fireEvent.change(screen.getByLabelText('Job post you are applying for'), { target: { value: 'Rota planning is essential. '.repeat(3) } });
    press('Review my resume');
    await screen.findByText('1 must-have not found on your resume');
    vi.mocked(requestReview).mockResolvedValue({
      items: [{ id: '0', verdict: 'rewrite', why: '', question: null, text: 'Planned rotas for 12 staff' }], fixes: [], leads: [],
    });
    const gap = screen.getByText('Rota planning').closest('li')!;
    fireEvent.change(within(gap).getByLabelText('Have you planned rotas?'), { target: { value: '12 staff' } });
    fireEvent.click(within(gap).getByText('Write a line'));
    fireEvent.click(await within(gap).findByText('Add line'));
    expect(texts().at(-1)).toBe('Planned rotas for 12 staff');
    expect(JSON.stringify(vi.mocked(requestReview).mock.calls)).not.toContain('Acme');
  });

  it('says why a review failed and lets the person try again', async () => {
    vi.mocked(requestReview).mockRejectedValue(new TailorError('busy', 'Try again later.'));
    render(<Harness />);
    press('Review my resume');
    await screen.findByText('Try again later.');
    expect(screen.getByRole('button', { name: 'Review my resume' })).toBeEnabled();
    expect(texts()).toEqual(START);
  });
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
      fixes: [], leads: [],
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
      fixes: [], leads: [],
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
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ top: 5000 } as DOMRect);
    press('Undo: rewrote a line');
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'instant' });
    vi.restoreAllMocks();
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
