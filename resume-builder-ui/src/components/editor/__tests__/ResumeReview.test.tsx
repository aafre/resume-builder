import { useState } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

const SUMMARY = 'Calm planer.\n\nLikes tidy depots.';
const START = ['Plan the the routes', 'Responsible for training of staff', 'Improved stock checks', 'Cut delays by 30%'];

const JOB = [{ company: 'Acme', title: 'Planner', dates: 'Present', description: START }];

function Harness({ jobs = JOB }: { jobs?: typeof JOB }) {
  const [sections, setSections] = useState([
    { name: 'Experience', type: 'experience', content: jobs },
    { name: 'Summary', type: 'text', content: SUMMARY },
  ] as unknown as Section[]);
  const [jobOpen, setJobOpen] = useState(false);
  const lines = (sections[0].content as { description: string[] }[])[0]?.description ?? [];
  const addJob = () => setSections(([first, ...rest]) => [{ ...first, content: [{ ...JOB[0], description: [] }] } as unknown as Section, ...rest]);
  return (
    <MemoryRouter>
    <ResumeCoachProvider sections={sections} setSections={setSections}>
      <ReviewBar sections={sections} jobOpen={jobOpen} onJobOpenChange={setJobOpen} />
      <button onClick={addJob}>Add job</button>
      <pre data-testid="summary">{sections[1].content as string}</pre>
      <ol aria-label="lines">
        {lines.map((line, i) => (
          <li key={i}>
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

async function review() {
  render(<Harness />);
  press('Review my resume');
  await screen.findByRole('button', { name: 'Review again' });
}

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
