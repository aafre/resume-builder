import { render, screen, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import TemplateCarousel from '../components/TemplateCarousel';
import { fetchTemplates } from '../services/templates';
import { apiClient } from '../lib/api-client';

// Mutable so a test can sign in; hoisted because vi.mock factories are.
const auth = vi.hoisted(() => ({ session: null as unknown }));

// Mock dependencies
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => vi.fn(),
  };
});

vi.mock('../services/templates', async () => {
  const actual = await vi.importActual<typeof import('../services/templates')>(
    '../services/templates'
  );
  return {
    ...actual,
    fetchTemplates: vi.fn(),
    // Real STATIC_TEMPLATES: the "blocked API" describe block below asserts
    // against it directly, and the other tests just see it get replaced by
    // mockTemplates once the mocked fetchTemplates resolves.
  };
});

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    session: auth.session,
    isAnonymous: true,
    isAuthenticated: false,
    anonMigrationInProgress: false,
  }),
}));

vi.mock('../hooks/useResumeCreate', () => ({
  useResumeCreate: () => ({
    createResume: vi.fn(),
    creating: false,
  }),
}));

vi.mock('../lib/api-client', () => ({
  apiClient: {
    get: vi.fn(),
  },
}));

vi.mock('react-hot-toast', () => ({
  default: {
    error: vi.fn(),
  },
}));

// Mock ad components to avoid complexity
vi.mock('../components/ads', () => ({
  InFeedAd: () => <div data-testid="in-feed-ad" />,
  AD_CONFIG: { slots: { carouselInfeed: 'test-slot' } },
}));

const mockTemplates = [
  { id: '1', name: 'Template 1', description: 'Desc 1', image_url: '/img1.png' },
  { id: '2', name: 'Template 2', description: 'Desc 2', image_url: '/img2.png' },
  { id: '3', name: 'Template 3', description: 'Desc 3', image_url: '/img3.png' },
  { id: '4', name: 'Template 4', description: 'Desc 4', image_url: '/img4.png' },
];

describe('TemplateCarousel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (fetchTemplates as ReturnType<typeof vi.fn>).mockResolvedValue(mockTemplates);
  });

  afterEach(() => {
    cleanup();
    auth.session = null;
  });

  it('locks every start CTA while one existing-resume lookup is pending', async () => {
    auth.session = { access_token: 'token' };
    // Never resolves: the lookup stays in flight for the whole test.
    (apiClient.get as ReturnType<typeof vi.fn>).mockReturnValue(new Promise(() => {}));
    render(
      <MemoryRouter>
        <TemplateCarousel />
      </MemoryRouter>
    );
    await waitFor(() => expect(screen.getByAltText('Template 1')).toBeInTheDocument());

    const ctas = screen.getAllByRole('button', { name: /start with this template/i });
    await userEvent.click(ctas[0]);

    const all = screen.getAllByRole('button', { name: /start with this template|checking/i });
    expect(all).toHaveLength(mockTemplates.length);
    all.forEach((b) => expect(b).toBeDisabled());
    await userEvent.click(all[1]);
    expect(apiClient.get).toHaveBeenCalledTimes(1);
  });

  it('renders images with correct loading attributes', async () => {
    render(
      <MemoryRouter>
        <TemplateCarousel />
      </MemoryRouter>
    );

    // Wait for templates to load
    await waitFor(() => {
      expect(screen.getByAltText('Template 1')).toBeInTheDocument();
    });

    const img1 = screen.getByAltText('Template 1');
    const img2 = screen.getByAltText('Template 2');
    const img3 = screen.getByAltText('Template 3');
    const img4 = screen.getByAltText('Template 4');

    // First 2 should be eager
    expect(img1).toHaveAttribute('loading', 'eager');
    expect(img2).toHaveAttribute('loading', 'eager');

    // Rest should be lazy
    expect(img3).toHaveAttribute('loading', 'lazy');
    expect(img4).toHaveAttribute('loading', 'lazy');

    // All should have decoding="async"
    expect(img1).toHaveAttribute('decoding', 'async');
    expect(img3).toHaveAttribute('decoding', 'async');
  });

  it('offers a start CTA on every card, not just a selected one', async () => {
    render(
      <MemoryRouter>
        <TemplateCarousel />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByAltText('Template 1')).toBeInTheDocument();
    });

    // The old design put the real CTA only on the "selected" card and gave the
    // others a button that did nothing but select. Every card starts now.
    expect(
      screen.getAllByRole('button', { name: /start with this template/i })
    ).toHaveLength(mockTemplates.length);
  });

  it('opens the reader from a card and steps through templates with the arrow keys', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <TemplateCarousel />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByAltText('Template 1')).toBeInTheDocument();
    });

    await user.click(
      screen.getByRole('button', { name: /read the template 2 template at full size/i })
    );

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Template 2');
    expect(screen.getByAltText('Template 2 resume template preview')).toBeInTheDocument();

    // jsdom has no startViewTransition, so this exercises the plain-update
    // fallback path — which is also what Firefox gets.
    await user.keyboard('{ArrowRight}');
    expect(
      await screen.findByAltText('Template 3 resume template preview')
    ).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });
});

describe('TemplateCarousel with /api/templates blocked', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (fetchTemplates as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('net::ERR_FAILED')
    );
  });

  afterEach(() => {
    cleanup();
  });

  it('still renders the static template grid with working CTAs, not an error page', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <MemoryRouter>
        <TemplateCarousel />
      </MemoryRouter>
    );

    // The static seed is on-screen from the very first render — no spinner,
    // no ErrorPage, no NotFound gate to wait past.
    expect(screen.getByAltText('Professional')).toBeInTheDocument();
    expect(screen.getByAltText('Elegant')).toBeInTheDocument();
    expect(screen.getByAltText('Minimalist')).toBeInTheDocument();
    expect(screen.getByAltText('Modern')).toBeInTheDocument();

    expect(
      screen.getAllByRole('button', { name: /start with this template/i })
    ).toHaveLength(4);

    // The background refresh fails silently: crawlers can't reach /api, and
    // would index an error notice as page copy.
    await waitFor(() => expect(logged).toHaveBeenCalled());
    expect(screen.queryByText(/couldn't refresh/i)).not.toBeInTheDocument();
    logged.mockRestore();

    // Content is still there after the failed refresh settles.
    expect(screen.getByAltText('Professional')).toBeInTheDocument();
  });
});
