import React, { Suspense, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import SEOHead from "./SEOHead";
import { generateSoftwareApplicationSchema, generateWebSiteSchema, generateFAQPageSchema, generateVideoObjectSchema, wrapInGraph } from "../utils/schemaGenerators";
import CompanyMarquee from "./CompanyMarquee";
import HeroFan from "./HeroFan";
import RevealSection from "./shared/RevealSection";
import Faq, { type TopicFaq } from "./landing/Faq";
import Guides from "./landing/Guides";
import HowItWorks from "./landing/HowItWorks";
import NameCta from "./landing/NameCta";
import TailorDemo from "./landing/TailorDemo";
import WhyFree from "./landing/WhyFree";
import { useAuth } from "../contexts/AuthContext";
import { useResumeCount } from "../hooks/useResumeCount";
import { useScrollReveal } from "../hooks/useScrollReveal";
import { InContentAd, AD_CONFIG } from "./ads";
import { ArrowRightIcon } from "@heroicons/react/24/solid";
import { TUTORIAL_VIDEO } from "../config/videoContent";
import { Odometer } from "./Odometer";

// Figure-eight in a 100x50 box; one continuous stroke crossing at the centre
const INFINITY_PATH = "M50 25C62 8 90 6 90 25C90 44 62 42 50 25C38 8 10 6 10 25C10 44 38 42 50 25";
// Comet of light inside the ink: stacked dashes share one head, so the tail
// fades as the layers thin out (tail → head: dash length, opacity).
const COMET: [number, number][] = [[34, 0.06], [26, 0.1], [19, 0.16], [13, 0.26], [8, 0.42], [4, 1]];
const InfinityComet = ({ className }: { className: string }) => (
  <g className={`odo-inf-comet ${className}`}>
    {COMET.map(([len, opacity], i) => (
      <path
        key={len}
        d={INFINITY_PATH}
        pathLength={100}
        opacity={opacity}
        strokeDasharray={`${len} ${100 - len}`}
        strokeLinecap={i === COMET.length - 1 ? "round" : "butt"}
        style={{ "--l": len } as React.CSSProperties}
      />
    ))}
  </g>
);

const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { isAuthenticated, isAnonymous } = useAuth();
  const { data: resumeCount = 0 } = useResumeCount();

  // Check if user has resumes
  const hasResumes = isAuthenticated && !isAnonymous && resumeCount > 0;

  // Handle legacy URL redirects only
  useEffect(() => {
    // Handle legacy URL redirects (old bookmark format)
    const resumeIdFromUrl = searchParams.get("resumeId");
    const templateId = searchParams.get("template");

    if (resumeIdFromUrl) {
      // Old bookmark: /?resumeId=123 → redirect to /editor/123
      navigate(`/editor/${resumeIdFromUrl}`, { replace: true });
      return;
    }

    if (templateId) {
      // Old bookmark: /?template=modern → redirect to templates page
      navigate(`/templates`, { replace: true });
      return;
    }

    // No auto-redirect for authenticated users - let them see landing page
  }, [searchParams, navigate]);

  // Triggers the stats odometer roll (.odo-band.revealed in styles.css)
  // once:false so .offscreen can pause the ∞ tracer loop (styles.css)
  const statsRef = useScrollReveal<HTMLDivElement>({ threshold: 0.5, once: false });

  // FAQs
  const faqs: TopicFaq[] = [
    {
      topic: "Cost and accounts",
      question: "Is this resume builder really free?",
      answer:
        "Yes, 100% free. There are no paywalls for downloading PDFs and no hidden subscriptions. Even our premium features like Cloud Auto-Save and the Multi-Resume Dashboard are completely free for registered users.",
    },
    {
      topic: "Templates and downloads",
      question: "Are the templates ATS-friendly?",
      answer:
        "All our templates are designed to pass Applicant Tracking Systems used by most companies. Your resume will be properly formatted and easily readable by both ATS and human recruiters.",
    },
    {
      topic: "Cost and accounts",
      question: "Do I need to sign up or create an account?",
      answer:
        "No! You can build and download your resume instantly as a guest without signing up. However, creating a free account unlocks Cloud Storage, allowing you to save your work securely, access it from any device, and manage multiple resume versions.",
    },
    {
      topic: "Importing and AI",
      question: "Can I import my existing resume (PDF or DOCX)?",
      answer:
        "Yes! If you have an existing resume in PDF or Word format, you can upload it and our AI will automatically extract your information and populate the editor. This saves you time re-typing everything. After import, you can review and edit any details before downloading.",
    },
    {
      topic: "Importing and AI",
      question: "How accurate is the AI resume import feature?",
      answer:
        "It depends on the layout of your file. After the import, you see a confidence score and a warning for anything that may be wrong. Check your contact details, dates and job descriptions before you download.",
    },
    {
      topic: "Importing and AI",
      question: "What file formats can I import?",
      answer:
        "You can upload PDF (.pdf) or Microsoft Word (.docx) files up to 10MB in size. The file must be a resume or CV - other document types will be rejected. For best results, use clearly formatted resumes with standard sections like work experience, education, and skills.",
    },
    {
      topic: "Importing and AI",
      question: "Is my uploaded resume data secure and private?",
      answer:
        "We read the text from your file and send that text to OpenAI to sort it into sections. We do not send OpenAI the file itself. We store the extracted text and the result under your account or guest session. The privacy policy explains what we keep and how to delete it.",
    },
    {
      topic: "Templates and downloads",
      question: "What format will my resume be downloaded in?",
      answer:
        "Your resume is generated as a high-quality PDF that's perfect for email applications and printing. The PDF maintains professional formatting across all devices.",
    },
    {
      topic: "Saving your work",
      question: "How do I save my resume to edit it later?",
      answer:
        "The editor saves as you type. As a guest, your resume is saved on our servers under an anonymous ID linked to your browser. Create a free account to open it on another phone or laptop.",
    },
    {
      topic: "Saving your work",
      question: "Can I create specific resumes for different jobs?",
      answer:
        "Yes! With a free account, you can create and manage up to 5 different resume versions in your Dashboard. This is perfect for tailoring your CV to specific job applications (e.g., one for Customer Service, one for Admin).",
    },
    {
      topic: "Saving your work",
      question: "I started a resume but didn't sign in. Did I lose my work?",
      answer:
        "Likely not! Our smart recovery system attempts to find your previous session when you return to the site. If we find unsaved work, we will prompt you to restore it. We recommend signing in to ensure you never lose your progress.",
    },
    {
      topic: "Cost and accounts",
      question: "How is EasyFreeResume different from other free resume builders?",
      answer:
        "Most 'free' resume builders lock PDF downloads behind a paywall or require a subscription. EasyFreeResume lets you build, edit, and download unlimited PDF resumes without ever paying or signing up. No watermarks, no trial limits, no credit card required.",
    },
    {
      topic: "Importing and AI",
      question: "Can I use AI to help write my resume?",
      answer:
        "Yes. The editor can review your resume, suggest sharper wording and check it against a job ad. You approve every change. It is free, with a daily limit. You can also use our free prompts for ChatGPT, Claude or Gemini and paste the result in.",
    },
    {
      topic: "Templates and downloads",
      question: "What are resume keywords and why do they matter?",
      answer:
        "Resume keywords are specific terms and phrases that Applicant Tracking Systems (ATS) scan for when filtering candidates. Including the right keywords from the job description significantly increases your chances of passing the automated screening. Our Resume Keywords tool helps you find the best keywords for your industry, and our free ATS Keyword Scanner lets you check your resume against any job description instantly.",
    },
    {
      topic: "Cost and accounts",
      question: "How does EasyFreeResume make money if it's free?",
      answer:
        "We're supported by non-intrusive advertising, which allows us to keep every feature — including PDF downloads, all templates, cloud storage, and resume import — completely free for all users. We will never introduce paywalls or premium tiers.",
    },
  ];

  return (
    <>
      <SEOHead
        title="EasyFreeResume — 100% Free Resume Builder (No Paywall, No Sign-Up)"
        description="Build your resume for free online with ATS-friendly templates. Download PDF instantly — no sign up, no payment, no watermarks."
        structuredData={wrapInGraph([
          generateSoftwareApplicationSchema(),
          generateWebSiteSchema(),
          generateFAQPageSchema(faqs),
          generateVideoObjectSchema(
            TUTORIAL_VIDEO.name,
            TUTORIAL_VIDEO.description,
            TUTORIAL_VIDEO.thumbnailUrl,
            TUTORIAL_VIDEO.uploadDate,
            TUTORIAL_VIDEO.embedUrl
          ),
        ])}
      />

      {/* ═══════════ HERO: centered, deck of example resumes ═══════════ */}
      <section className="bg-chalk pt-10 md:pt-12 -mx-4 sm:-mx-6 md:-mx-8 2xl:mx-0 px-4 overflow-clip">
        <div className="max-w-4xl mx-auto text-center">
          <span className="font-mono text-xs tracking-[0.15em] text-accent-text uppercase mb-6 block">
            FREE FOREVER. NO SIGN-UP.
          </span>
          {/* The H1 never animates: it is the page's LCP candidate. */}
          <h1 className="font-display tracking-tight text-ink">
            <span className="block text-[clamp(1.125rem,4.6vw,1.75rem)] font-extralight leading-tight mb-2 lg:mb-3">
              Free Resume Builder
            </span>{' '}
            <span className="block text-[clamp(2rem,8.2vw,4.5rem)] font-extrabold leading-[1.08] [text-wrap:balance]">
              Build Resumes That{' '}
              <span className="relative inline-block">
                <span className="relative z-10">Get You Hired</span>
                <span className="hero-underline absolute left-0 bottom-1 lg:bottom-2 w-full h-3 lg:h-4 bg-accent/30 rounded-sm" aria-hidden="true" />
              </span>
            </span>
          </h1>
          <p className="font-display text-lg md:text-xl font-extralight text-ink/60 max-w-lg mx-auto leading-relaxed mt-5 mb-7">
            Build your resume for free online with ATS-friendly templates. Download as PDF instantly — no sign up, no payment, no watermarks.
          </p>
          <div className="flex flex-wrap justify-center gap-4 mb-5">
            <button
              type="button"
              className="btn-primary group px-7 text-base font-display"
              onClick={() => navigate(hasResumes ? "/my-resumes" : "/templates")}
            >
              {hasResumes ? "My Resumes" : "Build My Free Resume"}
              <ArrowRightIcon className="w-4 h-4 ml-2 group-hover:translate-x-1 transition-transform duration-200" />
            </button>
            <button
              type="button"
              className="btn-secondary group px-7 text-base font-display"
              onClick={() => navigate("/templates")}
            >
              View Templates
            </button>
          </div>
          <p className="font-mono text-xs tracking-wide text-ink/60">
            100% free · No sign-up · No paywall
          </p>
        </div>
        <HeroFan />
      </section>

      <div className="block md:hidden container mx-auto max-w-4xl px-4">
        <InContentAd
          adSlot={AD_CONFIG.slots.mobileTop}
          size="large" // "large" (400px) reserves enough for the ~375px mobile fill — prevents CLS
          marginY={20}
        />
      </div>

      {/* ═══════════ STATS ═══════════ */}
      <section className="bg-chalk-dark py-16 md:py-20">
        <div ref={statsRef} className="odo-band max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-center gap-12 sm:gap-0 sm:divide-x sm:divide-ink/10">
          <div className="text-center sm:px-16">
            <p className="inline-block font-mono text-5xl md:text-7xl font-normal text-ink tracking-tight">
              {/* Ink loop draws on reveal behind a green comet, which then pulses through it (.odo-inf in styles.css) */}
              <svg className="odo-inf" viewBox="0 0 100 50" role="img" aria-label="Unlimited" fill="none" strokeWidth={3.6} strokeLinecap="round">
                <path className="odo-inf-base" d={INFINITY_PATH} pathLength={100} stroke="currentColor" />
                <g className="stroke-accent" strokeWidth={1.6}>
                  <InfinityComet className="odo-inf-lead" />
                  <InfinityComet className="odo-inf-pulse" />
                </g>
              </svg>
              <span aria-hidden="true" className="odo-rule block h-0.5 mt-3 bg-accent-text" />
            </p>
            <p className="mt-2 font-mono text-xs tracking-[0.15em] uppercase text-ink/60">Free Downloads</p>
          </div>
          <div className="text-center sm:px-16">
            <p className="inline-block font-mono text-5xl md:text-7xl font-normal text-ink tracking-tight">
              <Odometer value="100%" />
              <span aria-hidden="true" className="odo-rule block h-0.5 mt-3 bg-accent-text" />
            </p>
            <p className="mt-2 font-mono text-xs tracking-[0.15em] uppercase text-ink/60">ATS Compatible</p>
          </div>
        </div>
      </section>

      {/* ═══════════ COMPANY MARQUEE — light ═══════════ */}
      <section className="bg-chalk py-20 px-4 cv-auto cv-h-300">
        <div className="max-w-6xl mx-auto">
          <RevealSection className="text-center mb-12">
            <span className="font-mono text-xs tracking-[0.15em] text-ink/60 uppercase mb-4 block">
              TRUSTED BY PROFESSIONALS FROM
            </span>
          </RevealSection>

          <CompanyMarquee speed={12} pauseOnHover={true} />

          <div className="text-center mt-8">
            <p className="text-xs text-ink/60 max-w-3xl mx-auto font-display font-extralight">
              * We respect user privacy and don't track employment details. The
              companies shown represent professionals who have chosen our
              platform for building their resumes.
            </p>
          </div>
        </div>
      </section>

      {/* Nothing here suspends: a boundary lets React hydrate the hero first and each section later */}
      <Suspense><HowItWorks /></Suspense>
      <Suspense><TailorDemo /></Suspense>
      <Suspense><WhyFree /></Suspense>
      <Suspense><Guides /></Suspense>
      <Suspense><Faq faqs={faqs} /></Suspense>
      <Suspense><NameCta hasResumes={hasResumes} /></Suspense>
    </>
  );
};

export default LandingPage;
