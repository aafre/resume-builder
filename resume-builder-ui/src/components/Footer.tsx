import { Link } from "react-router-dom";
import { useLocation, useNavigate } from 'react-router-dom';
import { FaShieldAlt, FaLock, FaStar } from "react-icons/fa";
import { useJobsAvailable } from "../hooks/useJobsAvailable";

// Footer link definitions for maintainability
const footerLinks = {
  resumeBuilder: [
    { path: '/free-resume-builder-no-sign-up', label: 'Free Resume Builder' },
    { path: '/free-resume-builder-no-payment', label: '100% Free Builder' },
    { path: '/best-free-resume-builder-reddit', label: 'Best Free Builder' },
    { path: '/free-resume-builder-for-students', label: 'Resume Builder for Students' },
    { path: '/ats-resume-templates', label: 'ATS Resume Templates' },
  ],
  resumeTemplates: [
    { path: '/templates', label: 'All Templates' },
    { path: '/templates/modern-resume-templates', label: 'Modern Templates' },
    { path: '/templates/minimalist-resume-templates', label: 'Minimalist Templates' },
    { path: '/templates/resume-templates-for-students', label: 'Student Templates' },
    { path: '/cv-templates', label: 'CV Templates (UK)' },
  ],
  resumeExamples: [
    { path: '/examples', label: 'All Examples' },
    { path: '/examples/software-engineer', label: 'Software Engineer' },
    { path: '/examples/project-manager', label: 'Project Manager' },
    { path: '/examples/customer-service-representative', label: 'Customer Service' },
    { path: '/examples/registered-nurse', label: 'Registered Nurse' },
  ],
  resources: [
    { path: '/resume-keywords', label: 'Resume Keywords' },
    { path: '/resume-keyword-scanner', label: 'Free ATS Resume Checker' },
    { path: '/jobs', label: 'Job Search' },
    { path: '/blog', label: 'Career Blog' },
    { path: '/blog/ai-resume-prompts-hub', label: 'AI Resume Prompts' },
    { path: '/blog/ats-resume-optimization', label: 'ATS Optimization Guide' },
    { path: '/blog/how-to-write-a-resume-guide', label: 'How to Write a Resume' },
  ],
  company: [
    { path: '/about', label: 'About Us' },
    { path: '/blog/how-why-easyfreeresume-completely-free', label: 'Why It\'s Free' },
    { path: '/contact', label: 'Contact' },
    { path: '/privacy-policy', label: 'Privacy Policy' },
    { path: '/terms-of-service', label: 'Terms of Service' },
    { path: 'https://www.linkedin.com/company/easyfreeresume/', label: 'LinkedIn', external: true },
    { path: 'https://www.crunchbase.com/organization/easyfreeresume', label: 'Crunchbase', external: true },
    { path: 'https://www.youtube.com/@EasyFreeResume', label: 'YouTube', external: true },
    { path: 'https://github.com/aafre/resume-builder', label: 'GitHub', external: true },
    { path: 'https://www.trustpilot.com/review/easyfreeresume.com', label: 'Trustpilot Reviews', external: true },
  ],
};

// Reusable footer column component
function FooterColumn({
  title,
  links,
  scrollToTop
}: {
  title: string;
  links: { path: string; label: string; external?: boolean }[];
  scrollToTop: (path: string) => () => void;
}) {
  const linkClass = "inline-flex min-h-11 items-center rounded-md text-ink/60 hover:text-accent-text font-medium transition-colors duration-200 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text focus-visible:ring-offset-2";
  return (
    <nav aria-label={title}>
      <h3 className="font-bold text-ink mb-4 text-sm md:text-base">{title}</h3>
      <ul className="flex flex-col gap-2">
        {links.map(({ path, label, external }) => (
          <li key={path}>
            {external ? (
              <a
                href={path}
                target="_blank"
                rel="noopener noreferrer"
                className={linkClass}
              >
                {label}
              </a>
            ) : (
              <Link
                to={path}
                onClick={scrollToTop(path)}
                className={linkClass}
              >
                {label}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}

export default function Footer() {
  // Optimistic, like the header link: only a definite "unsupported" hides it
  const jobsAvailable = useJobsAvailable() !== false;
  const location = useLocation();
  const navigate = useNavigate();

  const scrollToTop = (path: string) => () => {
    if (location.pathname === path) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      navigate(path);
    }
  };

  return (
    <div>
      <div className="container mx-auto px-4 py-10 md:py-12">
        {/* Main Footer Content - Responsive Grid Layout */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-6 md:gap-8 mb-8">
          <FooterColumn title="Resume Builder" links={footerLinks.resumeBuilder} scrollToTop={scrollToTop} />
          <FooterColumn title="Resume Templates" links={footerLinks.resumeTemplates} scrollToTop={scrollToTop} />
          <FooterColumn title="Resume Examples" links={footerLinks.resumeExamples} scrollToTop={scrollToTop} />
          <FooterColumn
            title="Resources"
            links={jobsAvailable ? footerLinks.resources : footerLinks.resources.filter((l) => l.path !== '/jobs')}
            scrollToTop={scrollToTop}
          />
          <FooterColumn title="Company" links={footerLinks.company} scrollToTop={scrollToTop} />
        </div>

        {/* Bottom Section - Copyright & Trust Badges */}
        <div className="pt-8 border-t border-gray-200/60">
          <div className="flex flex-col items-center gap-4">
            {/* Copyright */}
            <div className="text-center">
              {/* A page prerendered last year must still hydrate this year. */}
              <p className="text-sm text-ink/60" suppressHydrationWarning>
                © {new Date().getFullYear()}{" "}
                <span className="font-semibold">EasyFreeResume.com</span>
              </p>
              <p className="text-xs text-ink/60 mt-1">
                Build professional resumes effortlessly
              </p>
            </div>

            {/* Trust Badges */}
            <div className="flex flex-wrap justify-center gap-4 text-xs">
              <div className="flex items-center gap-2 bg-accent/[0.06] px-3 py-2 rounded-lg">
                <FaShieldAlt className="text-accent-text" />
                <span className="text-ink/80 font-medium">GDPR</span>
              </div>
              <div className="flex items-center gap-2 bg-accent/[0.06] px-3 py-2 rounded-lg">
                <FaLock className="text-accent-text" />
                <span className="text-ink/80 font-medium">SSL</span>
              </div>
              <a
                href="https://www.trustpilot.com/review/easyfreeresume.com"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 bg-accent/[0.06] px-3 py-2 rounded-lg hover:bg-accent/[0.12] transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text focus-visible:ring-offset-2"
              >
                <FaStar className="text-accent-text" />
                <span className="text-ink/80 font-medium">Trustpilot</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
