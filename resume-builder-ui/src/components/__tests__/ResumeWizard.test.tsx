import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { requestDetails, requestPlaces, requestResume, requestTalents } from '../../services/tailor';
import TemplateStartModal from '../TemplateStartModal';

vi.mock('../../services/tailor', () => ({ requestPlaces: vi.fn(), requestDetails: vi.fn(), requestTalents: vi.fn(), requestResume: vi.fn() }));
vi.mock('../../contexts/AuthContext', () => {
  const session = { access_token: 'token' };
  return { useAuth: () => ({ session }) };
});
vi.mock('../../lib/api-client', () => ({ apiClient: { get: vi.fn() } }));

const onDone = vi.fn();
const modal = (isOpen = true) => (
  <MemoryRouter>
    <TemplateStartModal isOpen={isOpen} onClose={vi.fn()} onSelectEmpty={vi.fn()} onSelectExample={vi.fn()} onSelectImport={vi.fn()} onSelectQuestions={onDone} templateName="Modern" />
  </MemoryRouter>
);
const click = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const start = async () => {
  const view = render(modal());
  await click(/Build my resume step by step/);
  await screen.findByRole('heading', { name: 'What job do you want?' });
  return view;
};
/** To step 4, with "Shop job" picked. */
const toPlace = async () => {
  const view = await start();
  await click('Barista');
  await click('Next');
  await click('High school');
  await click('Next');
  await userEvent.click(await screen.findByRole('button', { name: 'Shop job' }));
  await click('Next');
  return view;
};
const toSkills = async () => {
  const view = await toPlace();
  await userEvent.click(await screen.findByRole('button', { name: 'Ran the till' }));
  await click('Next');
  await userEvent.click(await screen.findByRole('button', { name: 'Card payments' }));
  return view;
};

describe('the resume wizard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as never;
    onDone.mockResolvedValue(true);
    vi.mocked(requestPlaces).mockResolvedValue([{ label: 'Shop job', title: 'Shop Assistant', kind: 'job' }]);
    vi.mocked(requestDetails).mockResolvedValue([{ id: 'p1', prompt: 'What sort of shop?', tasks: ['Ran the till', 'Served customers'], tools: ['Till'], asks: [{ question: 'How often?', options: ['every week', 'every day'] }], win: null }]);
    vi.mocked(requestTalents).mockResolvedValue(['Card payments', 'Stock control']);
    vi.mocked(requestResume).mockResolvedValue({ summary: 'Shop worker.', places: [{ id: 'p1', lines: ['Ran the till every week', 'Second line'] }], skills: ['Card payments'] });
  });
  afterEach(cleanup);

  it('builds a resume from taps, and leaves out what they cross out', async () => {
    await toSkills();
    await click('Write my resume');
    await screen.findByRole('heading', { name: 'Is this all true?' });
    const page = within(screen.getAllByTestId('wizard-page')[0]);
    await userEvent.click(page.getByRole('button', { name: 'Cross out: Second line' }));
    await click('Open in the editor');
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    const [title, sections] = onDone.mock.calls[0];
    expect(title).toBe('Barista');
    expect(sections).toMatchObject([
      { content: 'Shop worker.' },
      { content: [{ degree: 'High school' }] },
      { content: [{ title: 'Shop Assistant', description: ['Ran the till every week'] }] },
      { content: ['Card payments'] },
    ]);
    expect(sessionStorage.getItem('resume-wizard')).toBeNull();
  });

  it('starts with nothing picked, and shows each tap on the page', async () => {
    await toPlace();
    const task = await screen.findByRole('button', { name: 'Ran the till' });
    expect(task).toHaveAttribute('aria-pressed', 'false');
    const page = within(screen.getByTestId('wizard-page'));
    expect(page.queryByText('Ran the till')).toBeNull();
    await userEvent.click(task);
    expect(page.getByText('Ran the till')).toBeInTheDocument();
    await userEvent.click(task);
    expect(page.queryByText('Ran the till')).toBeNull();
  });

  it('still works on their own words when AI is down', async () => {
    const down = new Error('Suggestions are not available.');
    for (const ask of [requestPlaces, requestDetails, requestTalents, requestResume]) vi.mocked(ask).mockRejectedValue(down);
    await start();
    await userEvent.type(screen.getByLabelText('Job title'), 'Chef');
    await click('Next');
    await click('Skip');
    expect(await screen.findByRole('alert')).toHaveTextContent('Suggestions are not available.');
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/Had a job already/), 'Waiter{Enter}');
    await click('Next');
    await userEvent.type(await screen.findByLabelText('Something else you did'), 'Served 40 tables{Enter}');
    await click('Next');
    await click('Write my resume');
    await userEvent.click(await screen.findByRole('button', { name: 'Carry on with my own words' }));
    await click('Open in the editor');
    expect(onDone.mock.calls[0][1][2].content).toMatchObject([{ title: 'Waiter', description: ['Served 40 tables'] }]);
  });

  it('is where they left it after closing', async () => {
    const { rerender } = await toSkills();
    rerender(modal(false));
    rerender(modal());
    await click(/Build my resume step by step/);
    await screen.findByRole('heading', { name: 'What are you good at?' });
    expect(screen.getByRole('button', { name: 'Card payments' })).toHaveAttribute('aria-pressed', 'true');
    expect(requestTalents).toHaveBeenCalledTimes(1);
  });

  it('asks for new ideas only when the answers behind them change', async () => {
    await toPlace();
    await click('Back');
    await click('Back');
    await click('Next');
    await screen.findByRole('button', { name: 'Shop job' });
    expect(requestPlaces).toHaveBeenCalledTimes(1);
    await click('Back');
    await userEvent.type(screen.getByLabelText('Course or subjects'), 'Art');
    await click('Next');
    await waitFor(() => expect(requestPlaces).toHaveBeenCalledTimes(2));
  });

  it('stays on the page when the resume cannot be created', async () => {
    onDone.mockResolvedValue(false);
    await toSkills();
    await click('Write my resume');
    await screen.findByRole('heading', { name: 'Is this all true?' });
    await click('Open in the editor');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Open in the editor' })).toBeEnabled());
    expect(sessionStorage.getItem('resume-wizard')).not.toBeNull();
  });
});
