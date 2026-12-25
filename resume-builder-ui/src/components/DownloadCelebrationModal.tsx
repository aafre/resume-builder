import { useEffect, useRef, useState, useCallback, useId } from "react";
import ModalShell from "./shared/ModalShell";
import FeedbackQuestion from "./FeedbackQuestion";
import { ChevronDown, ClipboardCheck, ExternalLink, ShieldAlert } from "lucide-react";
import { affiliateConfig } from "../config/affiliate";
import { useJobsAvailable } from "../hooks/useJobsAvailable";
import { ContactInfo, Section } from "../types";
import { extractJobSearchParams, JobSearchParams } from "../utils/resumeDataExtractor";
import { searchJobs, AdzunaJob } from "../services/jobs";
import JobCard, { StaleLabel, reportJobStatus, useJobImpression } from "./jobs/JobCard";
import { getSalaryFloor } from "../utils/salaryFloor";
import { ensureTrustpilotLoaded } from "../utils/trustpilot";

interface DownloadCelebrationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSignUp: () => void;
  isAnonymous: boolean;
  contactInfo: ContactInfo | null;
  sections: Section[];
}

// Cards shown before "Show more" — keeps the modal short so nothing below the
// job list falls out of view.
const JOBS_PREVIEW = 3;

const DownloadCelebrationModal: React.FC<DownloadCelebrationModalProps> = ({
  isOpen,
  onClose,
  onSignUp,
  isAnonymous,
  contactInfo,
  sections,
}) => {
  const titleId = useId();
  const descriptionId = useId();
  const jobListId = useId();
  const primaryButtonRef = useRef<HTMLButtonElement>(null);

  const [jobs, setJobs] = useState<AdzunaJob[]>([]);
  const [staleSince, setStaleSince] = useState<string | undefined>();
  const [jobsLoading, setJobsLoading] = useState(false);
  const [jobSearchParams, setJobSearchParams] = useState<JobSearchParams | null>(null);
  const [showAllJobs, setShowAllJobs] = useState(false);
  // Only the first few cards count as seen; the rest sit behind "Show more"
  useJobImpression(jobs, "post_download", JOBS_PREVIEW);
  // Master flag + visitor's country served by a job feed; null until known
  const jobsAvailable = useJobsAvailable();


  // Fetch jobs when modal opens
  useEffect(() => {
    if (!isOpen || jobsAvailable !== true) return;

    const params = extractJobSearchParams(contactInfo, sections);
    if (!params) return;

    setJobSearchParams(params);
    setShowAllJobs(false);
    setJobsLoading(true);
    searchJobs({
      query: params.query,
      location: params.location,
      country: params.country,
      category: params.category,
      skills: params.skills,
      titleOnly: true,
      maxDaysOld: 30,
      salaryMin: getSalaryFloor(params.country, params.seniorityLevel),
    })
      .then((result) => {
        reportJobStatus(result, "post_download");
        // refreshing has no jobs, so the section stays hidden
        setJobs(result.jobs);
        setStaleSince(result.status === "stale" ? result.fetchedAt : undefined);
      })
      .catch(() => {
        // Silently fail — hide section on error
      })
      .finally(() => setJobsLoading(false));
  }, [isOpen, jobsAvailable]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ref callback to initialize the TrustBox widget when mounted.
  // The Trustpilot bootstrap script is loaded on-demand here (not globally in
  // index.html) so it never burdens the landing page or other routes.
  const trustboxRef = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    ensureTrustpilotLoaded().then(() => {
      if (window.Trustpilot) window.Trustpilot.loadFromElement(node);
    });
  }, []);

  if (!isOpen) return null;

  const hasResumeReview = affiliateConfig.resumeReview.enabled && !!affiliateConfig.resumeReview.url;
  const showJobSection = jobsAvailable === true && (jobsLoading || jobs.length > 0);
  // Only when something will sit under the "What's Next?" divider
  const showAffiliate = hasResumeReview || showJobSection;

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      labelledBy={titleId}
      describedBy={descriptionId}
      initialFocusRef={primaryButtonRef}
      overlayClassName="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-dcm-fade-in"
      panelClassName="bg-white rounded-2xl shadow-premium max-w-lg w-full p-6 sm:p-8 max-h-[90vh] overflow-y-auto animate-dcm-modal-enter"
    >
          {/* Celebration Icon */}
          <div className="w-20 h-20 mx-auto mb-6 relative">
            {/* Main checkmark circle */}
            <div className="absolute inset-0 bg-accent rounded-full flex items-center justify-center animate-dcm-scale-in shadow-lg">
              {/* Checkmark SVG */}
              <svg
                className="w-12 h-12 text-ink animate-dcm-checkmark-draw"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline
                  points="20 6 9 17 4 12"
                  style={{
                    strokeDasharray: "24",
                    strokeDashoffset: "0",
                  }}
                />
              </svg>
            </div>

            {/* Pulsing ring effect - runs once */}
            <div className="absolute inset-0 bg-accent rounded-full animate-dcm-ping-once opacity-20" />

            {/* Celebration particles */}
            <div className="dcm-particle dcm-particle-1" />
            <div className="dcm-particle dcm-particle-2" />
            <div className="dcm-particle dcm-particle-3" />
            <div className="dcm-particle dcm-particle-4" />
          </div>

          {/* Title + Subtitle */}
          <div className="animate-dcm-content-fade-up" style={{ animationDelay: '75ms' }}>
            <h2
              id={titleId}
              className="text-2xl sm:text-3xl font-extrabold text-center mb-4 text-ink"
            >
              Resume Downloaded Successfully!
            </h2>
            <p
              id={descriptionId}
              className="text-lg text-ink/60 text-center mb-6"
            >
              Your PDF has been saved to your device.
            </p>
          </div>

          {/* Trustpilot Review Prompt — directly under the headline, at the
              "we didn't paywall you" moment, so it never scrolls out of view */}
          <div className="animate-dcm-content-fade-up" style={{ animationDelay: '150ms' }}>
            <div className="animate-dcm-review-ring bg-accent/[0.04] border border-accent/10 rounded-xl p-4 mb-6 text-center">
              <p className="text-sm font-semibold text-ink mb-1">
                Did we save you from a paywall?
              </p>
              <p className="text-xs text-ink/60 mb-3">
                Most &ldquo;free&rdquo; resume builders charge you at the last step. We didn&apos;t.
                Help other job seekers find us — leave a quick review on Trustpilot.
              </p>
              {/* TrustBox Review Collector widget */}
              <div
                ref={trustboxRef}
                className="trustpilot-widget"
                data-locale="en-US"
                data-template-id="56278e9abfbbba0bdcd568bc"
                data-businessunit-id="6991965ec479215d80d8e4b7"
                data-style-height="52px"
                data-style-width="100%"
                data-token="71af434a-ffb1-44a9-b616-8f3320d34897"
              >
                <a
                  href="https://www.trustpilot.com/review/easyfreeresume.com"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Trustpilot
                </a>
              </div>
            </div>
          </div>

          {/* Anonymous-only: Warning + Sign-up CTA */}
          {isAnonymous && (
            <div className="animate-dcm-content-fade-up" style={{ animationDelay: '225ms' }}>
              {/* Warning Box */}
              <div className="bg-amber-50/80 border border-amber-200/60 rounded-xl p-4 mb-4">
                <p className="text-sm text-amber-800 flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
                  <span>
                    Your resume is saved automatically under an anonymous ID linked
                    to this browser. Clearing this browser&apos;s data loses access
                    to it.
                  </span>
                </p>
              </div>

              {/* Value Proposition */}
              <p className="text-ink/60 text-center mb-6">
                Create a free account to open it on any device.
              </p>

              {/* Action Buttons */}
              <div className="flex flex-col-reverse sm:flex-row gap-3 justify-center">
                <button
                  onClick={onClose}
                  className="btn-secondary px-8 py-3.5"
                >
                  No thanks
                </button>
                <button
                  ref={primaryButtonRef}
                  onClick={onSignUp}
                  className="btn-primary px-8 py-3.5"
                >
                  Create free account
                </button>
              </div>
            </div>
          )}

          {/* Authenticated users: Close button */}
          {!isAnonymous && !showAffiliate && (
            <div className="animate-dcm-content-fade-up flex justify-center" style={{ animationDelay: '150ms' }}>
              <button
                ref={primaryButtonRef}
                onClick={onClose}
                className="btn-secondary px-8 py-3.5"
              >
                Close
              </button>
            </div>
          )}

          {/* Below the primary buttons, so it never moves them or takes initial focus */}
          <div className="mt-6">
            <FeedbackQuestion question="post_download" />
          </div>

          {/* Affiliate "What's Next?" Section */}
          {showAffiliate && (
            <div className="mt-6 animate-dcm-content-fade-up" style={{ animationDelay: '300ms' }}>
              {/* Divider */}
              <div className="flex items-center gap-3 mb-4">
                <div className="flex-1 h-px bg-black/[0.06]" />
                <span className="text-xs font-semibold text-ink/60 uppercase tracking-wider">
                  What&apos;s Next?
                </span>
                <div className="flex-1 h-px bg-black/[0.06]" />
              </div>

              {/* Resume Review Card */}
              {affiliateConfig.resumeReview.enabled &&
                affiliateConfig.resumeReview.url && (
                  <a
                    href={affiliateConfig.resumeReview.url}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="flex items-center gap-4 bg-chalk-dark border border-black/[0.06] rounded-xl p-4 cursor-pointer hover:bg-white hover:shadow-lg hover:border-accent/20 hover:-translate-y-0.5 transition-all duration-200"
                  >
                    <ClipboardCheck className="w-5 h-5 text-accent-text flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-ink">
                        {affiliateConfig.resumeReview.label}
                      </p>
                      <p className="text-sm text-ink/60">
                        {affiliateConfig.resumeReview.description}
                      </p>
                    </div>
                    <ExternalLink className="w-4 h-4 text-ink/60 flex-shrink-0" />
                  </a>
                )}

              {/* Job Listings Section */}
              {showJobSection && (
                <div className="mt-4">
                  {/* Section header */}
                  {jobSearchParams && (
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 mb-2">
                      <p className="text-xs font-medium text-ink/60">
                        Jobs matching &ldquo;{jobSearchParams.displayTitle}&rdquo;
                        {jobSearchParams.location && ` near ${jobSearchParams.location}`}
                      </p>
                      {!jobsLoading && <StaleLabel fetchedAt={staleSince} />}
                    </div>
                  )}

                  {/* Loading skeleton */}
                  {jobsLoading && (
                    <div className="space-y-2" aria-busy="true" aria-label="Loading matching jobs">
                      {[0, 1, 2].map((i) => (
                        <div
                          key={i}
                          className="bg-white border border-black/[0.08] rounded-xl p-4 flex flex-col gap-1 animate-pulse"
                        >
                          {/* mirrors the compact JobCard: title, meta, meta, source row */}
                          <div className="h-6 flex items-center"><div className="h-4 bg-ink/[0.08] rounded w-3/4" /></div>
                          <div className="h-5 flex items-center"><div className="h-3 bg-ink/[0.06] rounded w-1/2" /></div>
                          <div className="h-5 flex items-center"><div className="h-3 bg-ink/[0.06] rounded w-1/3" /></div>
                          <div className="h-5 pt-1 flex items-center"><div className="h-2.5 bg-ink/[0.06] rounded w-1/4" /></div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Job cards */}
                  {!jobsLoading && jobs.length > 0 && (
                    <ul id={jobListId} className="space-y-2">
                      {(showAllJobs ? jobs : jobs.slice(0, JOBS_PREVIEW)).map((job, i) => (
                        <li key={job.url || i}>
                          <JobCard
                            job={job}
                            position={i + 1}
                            context="post_download"
                            country={jobSearchParams?.country}
                            compact
                          />
                        </li>
                      ))}
                    </ul>
                  )}

                  {!jobsLoading && !showAllJobs && jobs.length > JOBS_PREVIEW && (
                    <button
                      type="button"
                      onClick={() => setShowAllJobs(true)}
                      aria-expanded={false}
                      aria-controls={jobListId}
                      // Filled + chevron, not bordered: a bordered white box read as a 4th job card
                      // clipped by the footer. scroll-mb clears the sticky Close footer on focus.
                      className="mt-3 w-full scroll-mb-28 inline-flex items-center justify-center gap-1.5 rounded-xl bg-chalk-dark py-2.5 text-sm font-semibold text-accent-text hover:bg-accent/[0.08] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-text transition-colors"
                    >
                      Show {jobs.length - JOBS_PREVIEW} more {jobs.length - JOBS_PREVIEW === 1 ? "job" : "jobs"}
                      <ChevronDown className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}

              {/* Close button for authenticated users when affiliate is shown */}
              {!isAnonymous && (
                <div className="sticky -bottom-6 sm:-bottom-8 -mx-6 sm:-mx-8 -mb-6 sm:-mb-8 mt-6 px-6 sm:px-8 py-4 bg-white border-t border-black/[0.06] shadow-[0_-8px_16px_-8px_rgba(12,12,12,0.12)] flex justify-center">
                  <button
                    ref={!isAnonymous ? primaryButtonRef : undefined}
                    onClick={onClose}
                    className="btn-secondary px-8 py-3.5"
                  >
                    Close
                  </button>
                </div>
              )}
            </div>
          )}

    </ModalShell>
  );
};

export default DownloadCelebrationModal;
