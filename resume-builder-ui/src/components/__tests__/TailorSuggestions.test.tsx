import { useState } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { toast } from 'react-hot-toast';
import KeywordMatchModal from '../KeywordMatchModal';
import type { UseIconRegistryReturn } from '../../hooks/useIconRegistry';
import { apiClient, ApiError } from '../../lib/api-client';
import * as analytics from '../../lib/analytics';
import { requestTailoring, TailorError, type TailorErrorCode } from '../../services/tailor';
import { renderWithProviders } from '../../test-utils';
import type { ContactInfo, Section } from '../../types';

vi.mock('react-hot-toast');
vi.mock('../../lib/analytics');
vi.mock('../../services/tailor', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/tailor')>()),
  requestTailoring: vi.fn(),
}));

const JOB = 'We need an engineer with Docker, Terraform and Kubernetes experience to run our platform.';
const contact = { name: 'Sam Lee', location: 'Leeds', email: 's@x.com', phone: '1' } as ContactInfo;

const resume = (second = 'Wrote deploy scripts'): Section[] => [
  { name: 'Summary', type: 'text', content: 'I keep servers running.' },
  {
    name: 'Experience',
    type: 'experience',
    content: [{ company: 'Acme', title: 'Engineer', dates: '2020', description: ['Looked after servers', second], icon: 'logo.png' }],
  },
];

const EDITS = [
  { id: '1.0.0', text: 'Maintained servers' },
  { id: '1.0.1', text: 'Wrote Terraform deploy scripts' },
];

const registry = {
  exportIconsForYAML: async () => ({
    'logo.png': { data: 'data:image/png;base64,AAAA', type: 'image/png', size: 3, uploadedAt: '' },
  }),
} as unknown as UseIconRegistryReturn;

const setSections = vi.fn();
const onClose = vi.fn();

function Harness({ job: initialJob = JOB }: { job?: string }) {
  const [job, setJob] = useState(initialJob);
  const [sections, setResume] = useState(resume);
  const [open, setOpen] = useState(true);
  return (
    <>
      <button onClick={() => setResume(resume('Rewrote the deploy scripts'))}>change second line</button>
      <button onClick={() => setOpen(true)}>reopen</button>
      {open && (
        <KeywordMatchModal
          onClose={() => {
            onClose();
            setOpen(false);
          }}
          contactInfo={contact}
          sections={sections}
          jobText={job}
          onJobTextChange={setJob}
          templateId="modern-with-icons"
          iconRegistry={registry}
          setSections={setSections}
        />
      )}
    </>
  );
}

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const boxes = () => screen.getAllByRole<HTMLInputElement>('checkbox', { name: 'Use this wording' });
const descriptions = (sections: Section[]) => (sections[1].content as { description: string[] }[])[0].description;

async function suggest() {
  press('Suggest edits');
  await screen.findByText(/Nothing changes until you save or apply/);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.mocked(requestTailoring).mockResolvedValue(EDITS);
});

describe('tailor suggestions', () => {
  it('ticks a plain rewording and leaves one that adds a new word unticked, with why', async () => {
    renderWithProviders(<Harness />);
    await suggest();

    expect(boxes().map((box) => box.checked)).toEqual([true, false]);
    // Read out with the box itself, not only shown near it
    expect(boxes()[1]).toHaveAccessibleDescription(/This adds terraform, which your resume did not mention/);
    expect(screen.getByText('Looked after servers')).toBeInTheDocument();
    expect(screen.getByText('Maintained servers')).toBeInTheDocument();
  });

  it('sends tapped keywords and treats them as the person’s own', async () => {
    renderWithProviders(<Harness />);
    press('terraform');
    await suggest();

    expect(vi.mocked(requestTailoring).mock.calls[0][0]).toMatchObject({ job: JOB, confirmed: ['terraform'] });
    expect(boxes().map((box) => box.checked)).toEqual([true, true]);
    expect(screen.queryByText(/This adds/)).not.toBeInTheDocument();
  });

  it('applies only what stays ticked, without mutating the open resume', async () => {
    renderWithProviders(<Harness />);
    await suggest();
    fireEvent.click(boxes()[0]);
    expect(screen.getByRole('button', { name: 'Apply to this resume' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Save as a new copy' })).toBeDisabled();
    fireEvent.click(boxes()[1]);
    press('Apply to this resume');

    expect(descriptions(setSections.mock.calls[0][0])).toEqual(['Looked after servers', 'Wrote Terraform deploy scripts']);
    expect(onClose).toHaveBeenCalled();
    expect(analytics.trackTailorApplied).toHaveBeenCalledWith({ accepted: 1, offered: 2, target: 'current' });
  });

  it('puts suggestions away when the job text is replaced, and brings them back if it returns', async () => {
    renderWithProviders(<Harness />);
    await suggest();
    const box = screen.getByLabelText('Job description');

    fireEvent.change(box, { target: { value: 'A pastry chef to bake bread and croissants every single morning.' } });
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Apply to this resume' })).not.toBeInTheDocument();
    expect(screen.getByText(/The job text changed/)).toBeInTheDocument();

    fireEvent.change(box, { target: { value: `${JOB}\n` } });
    expect(boxes()).toHaveLength(2);
  });

  it('does not overwrite a line that changed since it was sent, and says so', async () => {
    renderWithProviders(<Harness />);
    await suggest();
    fireEvent.click(boxes()[1]);
    press('change second line');
    press('Apply to this resume');

    expect(descriptions(setSections.mock.calls[0][0])).toEqual(['Maintained servers', 'Rewrote the deploy scripts']);
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining('Skipped 1 because that text had changed'));
  });

  it('applies nothing when every ticked line changed', async () => {
    vi.mocked(requestTailoring).mockResolvedValue([EDITS[1]]);
    renderWithProviders(<Harness />);
    await suggest();
    fireEvent.click(boxes()[0]);
    press('change second line');
    press('Apply to this resume');

    expect(setSections).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/Nothing was applied/);
  });

  it('saves a copy with its icons and leaves the open resume alone', async () => {
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ resume_id: 'copy-id' });
    renderWithProviders(<Harness />);
    await suggest();
    press('Save as a new copy');

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(expect.stringContaining('Saved as a new copy')));
    const [url, body] = post.mock.calls[0];
    expect(url).toBe('/api/resumes');
    expect(body).toMatchObject({
      id: null,
      template_id: 'modern-with-icons',
      contact_info: contact,
      icons: [{ filename: 'logo.png', data: 'data:image/png;base64,AAAA' }],
    });
    expect(descriptions(body.sections)).toEqual(['Maintained servers', 'Wrote deploy scripts']);
    expect(setSections).not.toHaveBeenCalled();
    expect(analytics.trackResumeCreated).toHaveBeenCalledWith({ template_id: 'modern-with-icons', method: 'tailored_copy' });
    expect(analytics.trackTailorApplied).toHaveBeenCalledWith({ accepted: 1, offered: 2, target: 'copy' });
  });

  it('keeps the suggestions on screen at the 5-resume limit', async () => {
    vi.spyOn(apiClient, 'post').mockRejectedValue(
      new ApiError('limit', 403, { error_code: 'RESUME_LIMIT_REACHED' })
    );
    renderWithProviders(<Harness />);
    await suggest();
    press('Save as a new copy');

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/You already have 5 resumes/));
    expect(boxes()).toHaveLength(2);
    expect(toast.error).not.toHaveBeenCalled();
    expect(analytics.trackTailorApplied).not.toHaveBeenCalled();
  });

  it('says when nothing needs changing', async () => {
    vi.mocked(requestTailoring).mockResolvedValue([]);
    renderWithProviders(<Harness />);
    press('Suggest edits');

    expect(await screen.findByText(/without adding something you have not said/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save as a new copy' })).not.toBeInTheDocument();
  });

  it.each<[TailorErrorCode, string]>([
    ['invalid', 'That request could not be read.'],
    ['auth', 'Your session has ended. Refresh the page and try again.'],
    ['bot_check', "Couldn't verify your browser, please refresh and try again."],
    ['limit_user', "You've reached today's limit for suggestions. Try again tomorrow."],
    ['limit_ip', 'Your network has reached today\'s limit for suggestions. Try again tomorrow.'],
    ['busy', "Suggestions aren't available right now. Please try again later."],
    ['failed', "Suggestions couldn't be written just now. Please try again."],
  ])('shows the message for a %s failure and keeps keyword matching', async (code, message) => {
    vi.mocked(requestTailoring).mockRejectedValue(new TailorError(code, message));
    renderWithProviders(<Harness />);
    press('Suggest edits');

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByText(/keywords are in your resume/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Suggest edits' })).toHaveAttribute('aria-disabled', 'false');
  });

  it('asks once at a time and ignores a result that lands after closing', async () => {
    let land!: (edits: typeof EDITS) => void;
    vi.mocked(requestTailoring).mockReturnValue(new Promise((resolve) => (land = resolve)));
    renderWithProviders(<Harness />);
    press('Suggest edits');
    press(/Getting suggestions/);
    expect(requestTailoring).toHaveBeenCalledTimes(1);

    press('Close');
    await act(async () => land(EDITS));
    press('reopen');

    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(setSections).not.toHaveBeenCalled();
  });

  it('does not send a job text under 50 characters', () => {
    renderWithProviders(<Harness job="Docker engineer wanted" />);
    press('Suggest edits');

    expect(screen.getByText(/at least 50 characters/)).toBeInTheDocument();
    expect(requestTailoring).not.toHaveBeenCalled();
  });

  it('says only the first 8,000 characters of a long job text are sent', () => {
    renderWithProviders(<Harness job={`${JOB} ${'more '.repeat(2000)}`} />);

    expect(screen.getByText(/first 8,000 characters/)).toBeInTheDocument();
  });
});
