import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { requestStart } from '../../services/tailor';
import TemplateStartModal from '../TemplateStartModal';

vi.mock('../../services/tailor', () => ({ requestStart: vi.fn() }));
vi.mock('../../contexts/AuthContext', () => {
  const session = { access_token: 'token' };
  return { useAuth: () => ({ session }) };
});
vi.mock('../../lib/api-client', () => ({ apiClient: { get: vi.fn() } }));

const ask = vi.mocked(requestStart);
const onDone = vi.fn();
const modal = (isOpen = true) => (
  <MemoryRouter>
    <TemplateStartModal
      isOpen={isOpen}
      onClose={vi.fn()}
      onSelectEmpty={vi.fn()}
      onSelectExample={vi.fn()}
      onSelectImport={vi.fn()}
      onSelectQuestions={onDone}
      templateName="Modern"
    />
  </MemoryRouter>
);

async function answer() {
  const user = userEvent.setup();
  const view = render(modal());
  await user.click(screen.getByRole('button', { name: /No resume yet/ }));
  await user.type(screen.getByLabelText('Job title'), 'Barista');
  await user.click(screen.getByRole('button', { name: 'Next' }));
  await user.type(screen.getByLabelText('Course or subjects'), 'A levels in Art');
  await user.type(screen.getByLabelText('School or college'), 'Riverside College');
  await user.click(screen.getByRole('button', { name: 'Next' }));
  await user.click(screen.getByRole('button', { name: 'Babysitting' }));
  await user.type(screen.getByLabelText('What did you do?'), 'made dinner for 2 kids');
  await user.type(screen.getByLabelText('Where (optional)'), 'The Lakes family');
  return { user, view };
}
const write = () => screen.getByRole('button', { name: /Write my resume/ });

describe('three questions for a first resume', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    onDone.mockResolvedValue(true);
  });
  afterEach(cleanup);

  it('sends the notes but not the school or place, and builds the resume from both', async () => {
    ask.mockResolvedValue([
      { id: 'summary', lines: ['Art student.'] },
      { id: 'skills', lines: ['Cooking'] },
      { id: 'd1', lines: ['Made dinner for 2 children'] },
    ]);
    const { user } = await answer();
    await user.click(write());
    await waitFor(() => expect(onDone).toHaveBeenCalled());

    const { onChallenge, ...sent } = ask.mock.calls[0][0];
    expect(onChallenge).toBeTypeOf('function');
    expect(sent).toEqual({
      goal: 'Barista',
      study: 'A levels in Art',
      items: [{ id: 'd1', text: 'made dinner for 2 kids', context: 'Babysitter' }],
      accessToken: 'token',
    });
    const [title, sections] = onDone.mock.calls[0];
    expect(title).toBe('Barista');
    expect(sections).toMatchObject([
      { content: 'Art student.' },
      { type: 'education', content: [{ degree: 'A levels in Art', school: 'Riverside College' }] },
      { type: 'experience', content: [{ title: 'Babysitter', company: 'The Lakes family', description: ['Made dinner for 2 children'] }] },
      { type: 'inline-list', content: ['Cooking'] },
    ]);
  });

  it('lets them carry on with their own words when AI fails', async () => {
    ask.mockRejectedValue(new Error('Suggestions are not available.'));
    const { user } = await answer();
    await user.click(write());
    expect(await screen.findByRole('alert')).toHaveTextContent('Suggestions are not available.');
    await user.click(screen.getByRole('button', { name: 'Carry on with my own words' }));
    expect(onDone.mock.calls[0][1][2].content[0].description).toEqual(['made dinner for 2 kids']);
  });

  it('keeps the answers when the window closes, and opens nothing once closed', async () => {
    let reply!: (blocks: []) => void;
    ask.mockReturnValue(new Promise((resolve) => (reply = resolve)));
    const { user, view } = await answer();
    await user.click(write());
    view.rerender(modal(false));
    reply([]);
    await Promise.resolve();
    expect(onDone).not.toHaveBeenCalled();
    view.rerender(modal());
    await user.click(screen.getByRole('button', { name: /No resume yet/ }));
    expect(screen.getByLabelText('Job title')).toHaveValue('Barista');
  });

  it('comes back with the answers when the resume cannot be created', async () => {
    ask.mockResolvedValue([]);
    onDone.mockResolvedValue(false);
    const { user } = await answer();
    await user.click(write());
    expect(await screen.findByLabelText('What did you do?')).toHaveValue('made dinner for 2 kids');
  });
});
