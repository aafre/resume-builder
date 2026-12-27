import { useState } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

const START = ['Plan the the routes', 'Responsible for training of staff', 'Improved stock checks', 'Cut delays by 30%'];

function Harness() {
  const [sections, setSections] = useState([
    { name: 'Experience', type: 'experience', content: [{ company: 'Acme', title: 'Planner', dates: 'Present', description: START }] },
  ] as unknown as Section[]);
  const [jobOpen, setJobOpen] = useState(false);
  const lines = (sections[0].content as { description: string[] }[])[0].description;
  return (
    <ResumeCoachProvider sections={sections} setSections={setSections}>
      <ReviewBar sections={sections} jobOpen={jobOpen} onJobOpenChange={setJobOpen} />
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
    press('Fix it');
    expect(texts()[0]).toBe('Plan the routes');
    undoToast.mock.calls[0][1]();
    await waitFor(() => expect(texts()).toEqual(START));
  });

  it('turns an answer into a line to accept', async () => {
    await review();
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
