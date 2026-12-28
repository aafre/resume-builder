import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import HowItWorks from '../components/landing/HowItWorks';
import LandingPage from '../components/LandingPage';
import NameCta from '../components/landing/NameCta';
import TailorDemo from '../components/landing/TailorDemo';

vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: false, isAnonymous: true }) }));
vi.mock('../hooks/useResumeCount', () => ({ useResumeCount: () => ({ data: 0 }) }));
vi.mock('../components/SEOHead', () => ({ default: ({ structuredData }: { structuredData: unknown }) => <script type="application/ld+json">{JSON.stringify(structuredData)}</script> }));
vi.mock('../components/ads', () => ({ InContentAd: () => null, AD_CONFIG: { slots: {} } }));

const Here = () => { const { pathname, state } = useLocation(); return <output>{pathname} {JSON.stringify(state)}</output>; };
const show = (ui: React.ReactNode) => render(<MemoryRouter>{ui}<Here /></MemoryRouter>);

afterEach(cleanup);

describe('landing page sections', () => {
  it('keeps every FAQ answer from the schema in the page, whichever topic is open', () => {
    const { container } = show(<LandingPage />);
    const graph = JSON.parse(container.querySelector('script')!.textContent!)['@graph'];
    const faqs = graph.find((n: { '@type': string }) => n['@type'] === 'FAQPage').mainEntity;
    expect(faqs).toHaveLength(15);
    fireEvent.click(screen.getByRole('button', { name: 'Saving your work' }));
    for (const faq of faqs) {
      expect(screen.getByText(faq.name), faq.name).toBeTruthy();
      expect(screen.getByText(faq.acceptedAnswer.text), faq.name).toBeTruthy();
    }
    expect(screen.getByRole('heading', { name: 'How do I save my resume to edit it later?' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Is this resume builder really free?' })).toBeNull();
  });

  it('offers three ways to start and shows the chosen one', () => {
    const { container } = show(<HowItWorks />);
    const ways = within(screen.getByRole('group', { name: 'Ways to start' }));
    expect(ways.getAllByRole('button')).toHaveLength(3);
    fireEvent.click(ways.getByRole('button', { name: /Build it step by step/ }));
    expect(ways.getByRole('button', { pressed: true }).textContent).toContain('Build it step by step');
    expect(container.querySelector('.lp-big [data-way="questions"]')).not.toBeNull();
  });

  it('tailors the sample resume to the chosen job, without GSAP', () => {
    show(<TailorDemo />);
    fireEvent.click(screen.getByRole('button', { name: 'BI analyst' }));
    expect(screen.getByText('Have you used Snowflake?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show original' }));
    expect(screen.queryByText('Have you used Snowflake?')).toBeNull();
  });

  it('carries the typed name to the templates page', () => {
    show(<NameCta hasResumes={false} />);
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: ' Sam Lee ' } });
    fireEvent.click(screen.getByRole('button', { name: /Start Building/ }));
    expect(screen.getByRole('status').textContent).toBe('/templates {"name":"Sam Lee"}');
  });

  it('sends people who have resumes back to them', () => {
    show(<NameCta hasResumes />);
    expect(screen.queryByLabelText('Your name')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Go to My Resumes/ }));
    expect(screen.getByRole('status').textContent).toContain('/my-resumes');
  });
});
