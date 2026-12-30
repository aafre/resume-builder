/**
 * Free CV Builder Page (UK Market)
 * URL: /free-cv-builder-no-sign-up
 * Target keyword: "free cv builder", "cv maker no sign up"
 */

import SEOPageLayout from '../shared/SEOPageLayout';
import PageHero from '../shared/PageHero';
import StepByStep from '../shared/StepByStep';
import FeatureGrid from '../shared/FeatureGrid';
import FAQSection from '../shared/FAQSection';
import DownloadCTA from '../shared/DownloadCTA';
import RevealSection from '../shared/RevealSection';
import { usePageSchema } from '../../hooks/usePageSchema';
import { SEO_PAGES } from '../../config/seoPages';

export default function FreeCVBuilder() {
  const config = SEO_PAGES.cvBuilder;
  const schemas = usePageSchema({
    type: 'software',
    faqs: config.faqs,
  });

  return (
    <SEOPageLayout seoConfig={config.seo} schemas={schemas}>
      <PageHero config={config.hero} showcase />

      {config.steps && <StepByStep steps={config.steps} />}

      {/* UK-specific content */}
      <RevealSection variant="fade-up">
        <div className="mb-16 cv-auto cv-h-400">
          <h2 className="font-display text-3xl md:text-4xl font-extrabold tracking-tight text-ink mb-8 text-center">
            CV vs Resume: which one do I need?
          </h2>
          <div className="max-w-4xl mx-auto bg-accent/[0.06] border border-accent/20 rounded-xl p-8">
            <div className="grid md:grid-cols-2 gap-8">
              <div>
                <h3 className="text-xl font-bold text-ink mb-4">Use a CV if you're in:</h3>
                <ul className="space-y-2 text-ink/80 list-disc pl-5">
                  <li>United Kingdom</li>
                  <li>Europe (most countries)</li>
                  <li>Australia & New Zealand</li>
                  <li>South Africa</li>
                  <li>Academic/research positions (worldwide)</li>
                </ul>
              </div>
              <div>
                <h3 className="font-display text-xl font-bold text-ink/60 mb-4">Use a Resume if you're in:</h3>
                <ul className="space-y-2 text-ink/60 list-disc pl-5">
                  <li>United States</li>
                  <li>Canada</li>
                  <li>Corporate roles (US companies)</li>
                </ul>
                <p className="mt-4 text-sm text-ink/60">
                  Our templates work for both—the format is the same; only the terminology differs.
                </p>
              </div>
            </div>
          </div>
        </div>
      </RevealSection>

      <RevealSection variant="fade-up">
        <div className="mb-16 cv-auto cv-h-300">
          <h2 className="font-display text-3xl md:text-4xl font-extrabold tracking-tight text-ink mb-8 text-center">
            Build your CV instantly—no sign-up required
          </h2>
          <p className="text-lg md:text-xl font-extralight text-ink/60 max-w-4xl mx-auto text-center leading-relaxed mb-8">
            Start building immediately. The editor opens in seconds with no barriers. No email
            verification, no password creation, no waiting. Just click and start creating your
            professional CV right now.
          </p>
        </div>
      </RevealSection>

      {config.features && <FeatureGrid features={config.features} />}

      {/* UK employer considerations */}
      <RevealSection variant="fade-up">
        <div className="mb-16 cv-auto cv-h-500">
          <h2 className="font-display text-3xl md:text-4xl font-extrabold tracking-tight text-ink mb-8 text-center">
            What UK employers expect in a CV
          </h2>
          <div className="max-w-4xl mx-auto space-y-6">
            <div className="bg-white rounded-2xl p-6 shadow-premium border-l-4 border-accent">
              <h3 className="font-display text-xl font-bold text-ink mb-2">
                2 pages maximum
              </h3>
              <p className="text-ink/60">
                Unlike academic CVs, a job application CV in the UK should be concise. Stick to 2 pages
                unless you have 15+ years of experience or are in academia.
              </p>
            </div>

            <div className="bg-white rounded-2xl p-6 shadow-premium border-l-4 border-accent">
              <h3 className="font-display text-xl font-bold text-ink mb-2">
                Personal profile/summary at the top
              </h3>
              <p className="text-ink/60">
                UK CVs typically start with a brief personal statement (3-4 lines) summarizing your
                experience and career goals. This is expected by most UK employers.
              </p>
            </div>

            <div className="bg-white rounded-2xl p-6 shadow-premium border-l-4 border-accent">
              <h3 className="font-display text-xl font-bold text-ink mb-2">
                No photo (unless requested)
              </h3>
              <p className="text-ink/60">
                Unlike some European countries, UK CVs typically don't include a photo. Only add one
                if specifically requested in the job posting.
              </p>
            </div>

            <div className="bg-white rounded-2xl p-6 shadow-premium border-l-4 border-accent">
              <h3 className="font-display text-xl font-bold text-ink mb-2">
                Reverse chronological order
              </h3>
              <p className="text-ink/60">
                List your most recent experience first. UK recruiters scan CVs quickly and want to
                see your current/recent role at the top.
              </p>
            </div>
          </div>
        </div>
      </RevealSection>

      <RevealSection variant="fade-up">
        <div className="mb-16 cv-auto cv-h-400">
          <h2 className="font-display text-3xl md:text-4xl font-extrabold tracking-tight text-ink mb-8 text-center">
            Privacy-first: what we store (and don't)
          </h2>
          <div className="max-w-4xl mx-auto bg-white rounded-2xl p-8 shadow-premium border border-black/[0.06]">
            <div className="grid md:grid-cols-2 gap-8">
              <div>
                <h3 className="font-display text-xl font-bold text-accent-text mb-4">We don't ask for or do:</h3>
                <ul className="space-y-2 text-ink/60 list-disc pl-5">
                  <li>No email address or password</li>
                  <li>No marketing emails</li>
                  <li>No sale of your CV data</li>
                  <li>No CV content sent to our analytics</li>
                </ul>
              </div>
              <div>
                <h3 className="text-xl font-bold text-ink/80 mb-4">We do collect:</h3>
                <ul className="space-y-2 text-ink/60 list-disc pl-5">
                  <li>Your CV, saved under an anonymous ID so you can return to it</li>
                  <li>Page views and feature use, tied to a random device ID</li>
                  <li>Cookie and device data, collected by our ad partners</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </RevealSection>

      <FAQSection faqs={config.faqs} />

      <DownloadCTA
        title="Build Your CV Without Signing Up"
        description="No account required. Start creating your professional CV immediately."
        primaryHref="/templates"
      />
    </SEOPageLayout>
  );
}
