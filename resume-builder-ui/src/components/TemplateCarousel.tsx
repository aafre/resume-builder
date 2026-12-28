import React, { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { withViewTransition } from "../lib/viewTransition";
import { fetchTemplates, STATIC_TEMPLATES, type Template } from "../services/templates";
import { apiClient } from "../lib/api-client";
import { ArrowRightIcon, MagnifyingGlassPlusIcon } from "@heroicons/react/24/solid";
import { useAuth } from "../contexts/AuthContext";
import toast from "react-hot-toast";
import yaml from "js-yaml";
import TemplateStartModal from "./TemplateStartModal";
import TemplateLightbox from "./TemplateLightbox";
import ResumeRecoveryModal from "./ResumeRecoveryModal";
import AuthModal from "./AuthModal";
import { InFeedAd, AD_CONFIG } from "./ads";
import { useResumeCreate } from "../hooks/useResumeCreate";
import { trackTemplateSelected } from "../lib/analytics";
import type { Section } from "../types";
import { resumeHasContent } from "../utils/resumeDataExtractor";

interface TemplateCarouselProps {
  /** Hide the header section when embedded in another page (e.g., TemplatesPage) */
  showHeader?: boolean;
}

const TemplateCarousel: React.FC<TemplateCarouselProps> = ({ showHeader = true }) => {
  /** Index of the template open in the full-screen reader, or null. */
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  /**
   * Index of the card image currently carrying `view-transition-name:
   * template-sheet`. Exactly one element in the document may hold that name, so
   * it moves in lockstep with the reader opening and closing.
   */
  const [morphIndex, setMorphIndex] = useState<number | null>(null);
  // Seeded from the static list so the page always has content to render on
  // first paint — /api/templates is a background refresh below, never a
  // rendering dependency. See STATIC_TEMPLATES for why.
  const [templates, setTemplates] = useState<Template[]>(STATIC_TEMPLATES);
  const [showStartModal, setShowStartModal] = useState(false);
  const [selectedTemplateForModal, setSelectedTemplateForModal] = useState<string | null>(null);
  const [checkingExistingResume, setCheckingExistingResume] = useState(false);
  const [showRecoveryModal, setShowRecoveryModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [existingResumeId, setExistingResumeId] = useState<string | null>(null);
  const [existingResumeTitle, setExistingResumeTitle] = useState<string>('');
  const [processingRecoveryRedirect, setProcessingRecoveryRedirect] = useState(false);
  const navigate = useNavigate();
  // Typed into the landing page's closing form
  const name: string | undefined = useLocation().state?.name;
  const { session, isAnonymous, isAuthenticated, anonMigrationInProgress } = useAuth();
  const { createResume, creating } = useResumeCreate();

  // Background refresh of the static list — never a rendering dependency.
  // On failure (e.g. Googlebot's renderer can't reach /api/*, or the API is
  // briefly down), the page keeps showing STATIC_TEMPLATES, with no notice:
  // the static list is complete, and Google indexed the notice as page copy.
  useEffect(() => {
    let cancelled = false;

    const refreshTemplates = async () => {
      try {
        const data = await fetchTemplates();
        if (!cancelled && Array.isArray(data) && data.length > 0) {
          setTemplates(data);
        }
      } catch (err) {
        console.error("Error refreshing templates (showing static list):", err);
      }
    };

    refreshTemplates();
    return () => {
      cancelled = true;
    };
  }, []);

  // Open the full-screen reader, morphing the card image into the sheet.
  // The name has to be on the card *before* the transition starts, because
  // that is the state the browser snapshots as "old".
  const openPreview = (index: number) => {
    flushSync(() => setMorphIndex(index));
    withViewTransition(() => {
      setMorphIndex(null);
      setPreviewIndex(index);
    });
  };

  // Morph back to whichever card is on show, then release the name.
  const closePreview = () => {
    const returningTo = previewIndex;
    withViewTransition(() => {
      setPreviewIndex(null);
      setMorphIndex(returningTo);
    }).then(() => setMorphIndex(null));
  };

  // Show modal when user clicks "Use Template"
  const handleUseTemplate = async (templateId: string) => {
    // One lookup/create at a time: a second card's response could otherwise
    // overwrite the selected template or open both modals.
    if (creating || checkingExistingResume) return;
    trackTemplateSelected({ template_id: templateId });
    // Set early so the card that was clicked can show its own busy state
    // while we look up existing resumes.
    setSelectedTemplateForModal(templateId);
    if (!session) {
      toast.error("Please sign in to create a resume");
      return;
    }

    try {
      setCheckingExistingResume(true);

      // Fetch user's resumes to check if they already have one for this template
      const data = await apiClient.get('/api/resumes?limit=50', { session });
      const resumes = data.resumes || [];

      // Filter by template_id to find matching resumes
      const matchingResumes = resumes.filter(
        (resume: any) => resume.template_id === templateId
      );

      if (matchingResumes.length > 0) {
        // Get most recent resume (sort by updated_at DESC)
        const mostRecent = matchingResumes.sort(
          (a: any, b: any) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
        )[0];

        // A blank resume isn't work worth asking about — go straight to the start modal.
        const { resume } = await apiClient.get(`/api/resumes/${mostRecent.id}`, { session });
        if (!resumeHasContent(resume)) {
          setShowStartModal(true);
          return;
        }

        setExistingResumeId(mostRecent.id);
        setExistingResumeTitle(mostRecent.title);
        setSelectedTemplateForModal(templateId);
        setShowRecoveryModal(true);
      } else {
        // No existing resume - show template start modal
        setSelectedTemplateForModal(templateId);
        setShowStartModal(true);
      }
    } catch (error) {
      console.error('Error checking existing resumes:', error);
      // Fallback to template start modal on error
      setSelectedTemplateForModal(templateId);
      setShowStartModal(true);
    } finally {
      setCheckingExistingResume(false);
    }
  };

  // Handle "Empty Structure" selection
  const handleModalSelectEmpty = async () => {
    if (!selectedTemplateForModal) return;

    setShowStartModal(false);
    await createResume({
      templateId: selectedTemplateForModal,
      loadExample: false,
      name,
    });
  };

  // Handle "Example Data" selection
  const handleModalSelectExample = async () => {
    if (!selectedTemplateForModal) return;

    setShowStartModal(false);
    await createResume({
      templateId: selectedTemplateForModal,
      loadExample: true,
      name,
    });
  };

  // Handle "Continue as Guest" / "Continue Editing" from recovery modal
  const handleContinueAsGuest = () => {
    setShowRecoveryModal(false);
    if (existingResumeId) {
      navigate(`/editor/${existingResumeId}`);
    }
  };

  // Handle "Sign In to Secure & Continue" from recovery modal
  const handleSignInToContinue = () => {
    // Store resume_id in localStorage for post-auth navigation
    if (existingResumeId) {
      localStorage.setItem('resume-recovery-intent', JSON.stringify({
        resumeId: existingResumeId,
        action: 'continue',
        timestamp: Date.now()
      }));
    }

    setShowRecoveryModal(false);
    setShowAuthModal(true);
  };

  // Handle successful authentication from AuthModal
  const handleAuthSuccess = () => {
    setShowAuthModal(false);
    // Post-auth navigation is handled by useEffect below
  };

  // Handle "Create New Resume" from recovery modal (authenticated users only)
  const handleCreateNewFromRecovery = () => {
    setShowRecoveryModal(false);
    // Show TemplateStartModal to let them choose empty/example
    setShowStartModal(true);
  };

  // Handle a resume built in the wizard
  const handleModalSelectQuestions = async (title: string, sections: Section[]) => {
    const created = await createResume({
      templateId: selectedTemplateForModal || 'modern',
      title,
      contactInfo: { name: name ?? '', location: '', email: '', phone: '', social_links: [] },
      sections,
      fromQuestions: true,
    });
    return created !== null;
  };

  // Handle AI resume import from TemplateStartModal
  const handleModalSelectImport = async (yamlString: string, confidence: number, warnings: string[]) => {
    setShowStartModal(false);

    // Parse YAML to extract contact_info and sections
    const parsedYaml = yaml.load(yamlString) as {
      contact_info: any;
      sections: any[];
      __icons__?: Record<string, string>;
    };

    // Prepare icons array for upload (if present in YAML)
    const iconsArray: { filename: string; data: string }[] = [];
    if (parsedYaml.__icons__) {
      for (const [filename, data] of Object.entries(parsedYaml.__icons__)) {
        iconsArray.push({ filename, data });
      }
    }

    // Generate smart title (same logic as useCloudSave)
    const generateTitle = (): string => {
      // Priority 1: First job title from Experience section
      const experienceSection = parsedYaml.sections.find(
        s => s.type === 'experience'
      );
      if (experienceSection && Array.isArray(experienceSection.content) &&
          experienceSection.content.length > 0) {
        const firstJob = experienceSection.content[0];
        if (typeof firstJob === 'object' && firstJob !== null && 'title' in firstJob && firstJob.title) {
          return firstJob.title; // e.g., "Senior Product Manager"
        }
      }

      // Priority 2: Name + Template
      if (parsedYaml.contact_info?.name) {
        const templateName = (selectedTemplateForModal || 'modern')
          .split('-')
          .map(w => w.charAt(0).toUpperCase() + w.slice(1))
          .join(' ');
        return `${parsedYaml.contact_info.name} - ${templateName}`;
      }

      // Priority 3: Fallback
      return 'Imported Resume';
    };

    await createResume({
      templateId: selectedTemplateForModal || 'modern',
      title: generateTitle(),
      contactInfo: parsedYaml.contact_info,
      sections: parsedYaml.sections,
      icons: iconsArray,
      aiImportConfidence: confidence,
      aiImportWarnings: warnings,
    });
  };

  // Check for recovery intent early on mount to prevent template page flash
  useEffect(() => {
    const recoveryIntent = localStorage.getItem('resume-recovery-intent');
    if (recoveryIntent) {
      try {
        const { timestamp } = JSON.parse(recoveryIntent);
        const isRecent = Date.now() - timestamp < 10 * 60 * 1000;

        // If recovery intent is fresh and user is authenticated/migrating, show loader
        if (isRecent && (isAuthenticated || anonMigrationInProgress)) {
          setProcessingRecoveryRedirect(true);
        }
      } catch (error) {
        console.error('Failed to parse recovery intent:', error);
      }
    }
  }, [isAuthenticated, anonMigrationInProgress]);

  // Handle post-auth navigation to resume from recovery intent
  useEffect(() => {
    // Only proceed if authenticated AND migration is complete
    if (isAuthenticated && !isAnonymous && !anonMigrationInProgress) {
      const recoveryIntent = localStorage.getItem('resume-recovery-intent');
      if (recoveryIntent) {
        try {
          const { resumeId, action, timestamp } = JSON.parse(recoveryIntent);

          // Check if intent is fresh (within 10 minutes)
          const isRecent = Date.now() - timestamp < 10 * 60 * 1000;

          if (action === 'continue' && resumeId && isRecent) {
            localStorage.removeItem('resume-recovery-intent');
            setProcessingRecoveryRedirect(true); // Keep loader visible during navigation

            // SAFE: resume_id stays the same during migration
            // Backend only updates user_id field (app.py:2479-2483)
            navigate(`/editor/${resumeId}`);
          } else {
            // Intent is stale or invalid, clear loader flag
            setProcessingRecoveryRedirect(false);
          }
        } catch (error) {
          console.error('Failed to parse recovery intent:', error);
          setProcessingRecoveryRedirect(false); // Clear loader on error
        }
      } else {
        // No recovery intent found, clear loader flag
        setProcessingRecoveryRedirect(false);
      }
    }
  }, [isAuthenticated, isAnonymous, anonMigrationInProgress, navigate]);

  // Show loader if processing recovery redirect (prevents template page flash after sign-in)
  if (processingRecoveryRedirect || (anonMigrationInProgress && localStorage.getItem('resume-recovery-intent'))) {
    return (
      <div className="min-h-screen bg-chalk flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-accent mx-auto mb-4"></div>
          <p className="text-xl text-ink/60">
            Redirecting to your resume...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={showHeader ? "min-h-screen bg-chalk" : ""}>
      {/* Header Section - only shown when used standalone */}
      {showHeader && (
        <div className="text-center py-16 px-4">
          <h1 className="text-4xl md:text-5xl font-bold text-ink mb-6">
            Free Resume Templates
          </h1>
          <p className="text-xl font-extralight text-ink/60 max-w-2xl mx-auto">
            Professional, ATS-friendly designs that get you interviews. Choose a template and start building in minutes.
          </p>
        </div>
      )}

      {/* Templates Grid */}
      <div className="container mx-auto max-w-6xl px-4 pb-20">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 lg:gap-12">
          {templates.map((template, index) => {
            const locked = creating || checkingExistingResume;
            const busy = locked && selectedTemplateForModal === template.id;
            return (
              <React.Fragment key={template.id}>
                <div className="group flex flex-col bg-white rounded-3xl border border-ink/10 shadow-[0_1px_2px_rgba(12,12,12,0.04),0_16px_40px_-20px_rgba(12,12,12,0.25)] hover:shadow-[0_1px_2px_rgba(12,12,12,0.04),0_28px_60px_-24px_rgba(12,12,12,0.32)] transition-shadow duration-300 overflow-clip">
                  {/* The preview opens the full-screen reader */}
                  <button
                    type="button"
                    onClick={() => openPreview(index)}
                    aria-label={`Read the ${template.name} template at full size`}
                    className="relative block w-full bg-chalk-dark cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text focus-visible:ring-inset"
                  >
                    <img
                      src={template.image_url}
                      alt={template.name}
                      className="w-full h-96 sm:h-[500px] object-contain p-4 group-hover:scale-[1.02] transition-transform duration-500"
                      width="400"
                      height="500"
                      /* Optimization: Eager load first 2 templates (LCP), lazy load the rest */
                      loading={index < 2 ? "eager" : "lazy"}
                      decoding="async"
                      style={{
                        viewTransitionName:
                          morphIndex === index ? "template-sheet" : undefined,
                      }}
                    />
                    <span className="absolute bottom-5 left-1/2 -translate-x-1/2 inline-flex items-center gap-2 rounded-full bg-ink/90 text-white px-4 py-2 font-mono text-xs tracking-[0.15em] uppercase whitespace-nowrap opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:translate-y-0 transition-all duration-300">
                      <MagnifyingGlassPlusIcon className="w-4 h-4" />
                      Read full size
                    </span>
                  </button>

                  {/* Template Info - Compact but informative */}
                  <div className="flex flex-col flex-1 p-6 lg:p-8">
                    <h3 className="font-display text-2xl font-extrabold tracking-tight text-ink mb-2">
                      {template.name}
                    </h3>
                    <p className="font-extralight text-ink/60 leading-relaxed flex-1">
                      {template.description}
                    </p>

                    <button
                      className="mt-6 w-full inline-flex items-center justify-center bg-accent text-ink py-4 px-6 rounded-xl font-semibold transition-transform duration-300 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed disabled:translate-y-0"
                      onClick={() => handleUseTemplate(template.id)}
                      disabled={locked}
                    >
                      {busy ? (
                        <>
                          <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-ink mr-2"></div>
                          {checkingExistingResume ? "Checking..." : "Creating..."}
                        </>
                      ) : (
                        <>
                          Start with this template
                          <ArrowRightIcon className="w-5 h-5 ml-2" />
                        </>
                      )}
                    </button>
                  </div>
                </div>
                {/* Insert in-feed ad after every 6 templates, starting after position 5 (0-indexed) */}
                {/* Policy: Never show ad before first 4 cards */}
                {(index + 1) % 6 === 0 && index >= 5 && (
                  <div className="col-span-full">
                    <InFeedAd
                      adSlot={AD_CONFIG.slots.carouselInfeed}
                      layout="row"
                      className="rounded-3xl"
                    />
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>

        {/* Show ad after all templates if there are 4+ templates but less than 6 */}
        {templates.length >= 4 && templates.length < 6 && (
          <div className="mt-8 lg:mt-12">
            <InFeedAd
              adSlot={AD_CONFIG.slots.carouselInfeed}
              layout="row"
              className="rounded-3xl"
            />
          </div>
        )}
      </div>

      {/* Full-screen template reader */}
      <TemplateLightbox
        templates={templates}
        activeIndex={previewIndex}
        onIndexChange={setPreviewIndex}
        onClose={closePreview}
        onStart={(templateId) => {
          // Hand off to the start flow's own modal — two overlays cannot both
          // hold the focus trap and the scroll lock.
          setPreviewIndex(null);
          setMorphIndex(null);
          handleUseTemplate(templateId);
        }}
        busy={creating || checkingExistingResume}
      />

      {/* Template Start Modal */}
      <TemplateStartModal
        isOpen={showStartModal}
        onClose={() => setShowStartModal(false)}
        onSelectEmpty={handleModalSelectEmpty}
        onSelectExample={handleModalSelectExample}
        onSelectImport={handleModalSelectImport}
        onSelectQuestions={handleModalSelectQuestions}
        name={name}
        templateName={
          selectedTemplateForModal
            ? templates.find(t => t.id === selectedTemplateForModal)?.name || ''
            : ''
        }
        templateImageUrl={templates.find(t => t.id === selectedTemplateForModal)?.image_url}
      />

      {/* Resume Recovery Modal */}
      <ResumeRecoveryModal
        isOpen={showRecoveryModal}
        onClose={() => setShowRecoveryModal(false)}
        resumeId={existingResumeId || ''}
        resumeTitle={existingResumeTitle}
        templateName={
          selectedTemplateForModal
            ? templates.find(t => t.id === selectedTemplateForModal)?.name || ''
            : ''
        }
        isAnonymous={isAnonymous}
        onContinueAsGuest={handleContinueAsGuest}
        onSignInToContinue={handleSignInToContinue}
        onCreateNew={handleCreateNewFromRecovery}
      />

      {/* Auth Modal (triggered from recovery modal) */}
      <AuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        onSuccess={handleAuthSuccess}
      />
    </div>
  );
};

export default TemplateCarousel;
