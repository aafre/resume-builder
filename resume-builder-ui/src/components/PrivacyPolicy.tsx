import LegalDocument, { type LegalSection } from './shared/LegalDocument';

const SECTIONS: LegalSection[] = [
  {
    id: 'usage-modes',
    title: 'Two Usage Modes',
    body: (
      <>
        <p>
          <strong>Guest Mode (No Account):</strong> When you use our service without creating an account,
          we give your browser an anonymous ID and save your resume to our database (Supabase) under that
          ID as you type, so you can come back to it in the same browser. We do not ask for your name or email.
          We do not delete guest resumes automatically. Email us if you want yours deleted (see Your Rights).
        </p>
        <p>
          <strong>Cloud Account (Optional):</strong> If you choose to create a free account, we store
          your resume data securely in our database (Supabase) so you can access your resumes from any device.
          We collect only: email address (for authentication), resume content you choose to save, and account
          metadata (creation date, last login).
        </p>
      </>
    ),
  },
  {
    id: 'google-user-data',
    title: 'Google User Data',
    body: (
      <>
        <p>
          When you choose to create an account using Google Sign-In, we access and store specific information
          from your Google account to provide authentication and personalization services.
        </p>
        <p>
          <strong>Data Accessed from Google:</strong> We access the following information from your Google account:
        </p>
        <ul>
          <li><strong>Email Address:</strong> Used for account identification and authentication</li>
          <li><strong>Full Name:</strong> Used for personalizing your account experience</li>
          <li><strong>Profile Picture:</strong> Optionally displayed in your account dashboard</li>
        </ul>
        <p>
          <strong>How We Use Google Data:</strong> This information is used strictly for:
        </p>
        <ul>
          <li>Authentication (logging you into your account)</li>
          <li>Account creation (setting up your user profile)</li>
          <li>Personalization (displaying your name and avatar in the dashboard)</li>
        </ul>
        <p>
          <strong>What We Do NOT Do:</strong> We do not use your Google data for advertisements, marketing
          campaigns, or selling to third parties. Your Google information is used solely for the purposes
          stated above.
        </p>
        <p>
          <strong>Google API Services Compliance:</strong> EasyFreeResume's use and transfer to any other app
          of information received from Google APIs will adhere to the{' '}
          <a
            href="https://developers.google.com/terms/api-services-user-data-policy"
            target="_blank"
            rel="noopener noreferrer"
          >
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements.
        </p>
      </>
    ),
  },
  {
    id: 'pdf-generation',
    title: 'PDF Generation Processing',
    body: (
      <p>
        When you preview or download a PDF, our server builds it in a temporary folder and deletes the folder
        once the PDF is sent to you. We do not keep the PDF. For a saved resume, we also store a small image of
        its first page, used as the thumbnail in your resume list.
      </p>
    ),
  },
  {
    id: 'storage-security',
    title: 'Data Storage and Security',
    body: (
      <>
        <p>
          <strong>Guest Users:</strong> Your resume, any icons you upload and its thumbnail are stored in our database under your
          anonymous ID. Clearing your browser data removes the ID from your browser. It does not delete the resume
          from our database.
        </p>
        <p>
          <strong>Account Users:</strong> Your data is encrypted at rest and in transit. We use Supabase's
          secure infrastructure with industry-standard security practices. Deleting a resume from My Resumes hides it from your account. To delete your account and all its data,
          email us (see Your Rights).
        </p>
      </>
    ),
  },
  {
    id: 'third-party',
    title: 'Third-Party Services',
    body: (
      <>
        <p>
          We use Supabase for authentication and database services, for guests and account users. We use PostHog for
          product analytics to understand how the site is used — page views, which features are used, and
          click and scroll patterns. If you are signed in, this activity is linked to your account identifier,
          so it is pseudonymous rather than anonymous; if you are not signed in, it is tied only to a random
          device identifier. We do <strong>not</strong> record your screen or session, and we never send your
          resume content, file names, or contact details to any analytics provider. Analytics are loaded after
          the page has rendered so they stay off the critical path.
        </p>
        <p>
          Job listings come from our job feed, Adzuna. When you search for jobs, or we suggest jobs after you
          download your resume, we send Adzuna the job title, location and country, plus search filters such
          as a minimum salary (which we may estimate from your seniority), contract type or how recent the
          posting is. When the search starts
          from your resume, the title and location are read from it on our side; your resume text, name and
          contact details are never sent to Adzuna. If a search finds too few jobs, we send the job title
          alone to an AI job-title suggestion function (run on Supabase, using OpenAI) to find the standard
          names for that role. On the job search page, related-role suggestions come from a similar AI function,
          which receives your job title, skills and previous job titles. Opening a job takes you to the listing on Adzuna&apos;s site, where
          Adzuna&apos;s own privacy policy applies.
        </p>
        <p>
          <strong>AI Features (OpenAI):</strong> Five features use OpenAI&apos;s gpt-6-luna model, called from
          our Supabase functions. We send OpenAI only what each feature needs, and use the result only to
          perform that feature:
        </p>
        <ul>
          <li>
            <strong>Resume import</strong> (importing a PDF or Word resume, including uploading one on the job
            search page): the text extracted from your file, which is your full resume text including your name
            and contact details. The file itself is not sent.
          </li>
          <li>
            <strong>Job-title suggestions:</strong> the job title alone.
          </li>
          <li>
            <strong>Related-role suggestions:</strong> your job title, skills and previous job titles.
          </li>
          <li>
            <strong>Resume review</strong> (Review my resume, in the editor): your summary, bullet points and skill lists with
            their job titles and section names, whether each job is current, the answers you type, and the job post if you
            paste one. With a job post, we also send your degrees, the names of your certificates and about how many years
            you have worked. Your text is sent as you typed it, including any name, employer or school you wrote inside
            it. The contact, employer and school fields are not sent, and an entry with an email address, link
            or phone number is left out.
          </li>
          <li>
            <strong>Resume wizard</strong> (Build my resume step by step, when you start without a resume): the job you want,
            your level, course and finish date, and for each thing you have done its title and dates, what you tapped and
            what you typed about it, your skills, what people count on you for, and about how many years you have worked. It is sent as you go through
            the steps. The school and &quot;Where&quot; boxes are not sent, and an entry with an email address, link or
            phone number is left out.
          </li>
        </ul>
        <p>
          To import the same file again without a second AI call, we store the import result in our database,
          linked to your account or guest session: a fingerprint (hash) of the file, its name and size, the
          extracted text and the parsed resume. A stored result is reused for 30 days. There is currently no
          automatic deletion after those 30 days; the record stays until your account or guest data is deleted (see Your Rights). Job-title and related-role suggestions are not stored
          in our database. For resume review, we do not save the job post, your answers or the suggestions you turn
          down. To enforce daily limits we record your account or guest session ID, your IP address and the time of
          each request. Records older than 7 days are deleted when a later request comes in. Per{' '}
          <a
            href="https://developers.openai.com/api/docs/guides/your-data"
            target="_blank"
            rel="noopener noreferrer"
          >
            OpenAI&apos;s API data policy
          </a>
          , data sent to the OpenAI API is not used to train its models by default, and OpenAI keeps abuse-monitoring logs
          for up to 30 days unless longer retention is legally required.
        </p>
      </>
    ),
  },
  {
    id: 'advertising',
    title: 'Advertising and Cookies',
    body: (
      <>
        <p>
          Ads pay for this site. We use Google AdSense to show them. Google and other ad companies it works with
          use cookies and similar identifiers to choose, limit and measure ads. Google&apos;s advertising cookies
          let Google and its partners show you ads based on your visits to this site and other sites. They may
          also receive your IP address, details about your browser and device, and the address of the page you are on.
        </p>
        <p>
          We do not send your resume content, name or email address to Google AdSense or its partners.
        </p>
        <p>
          <strong>Your choices:</strong> You can turn off personalized ads from Google in{' '}
          <a href="https://adssettings.google.com" target="_blank" rel="noopener noreferrer">
            Google Ads Settings
          </a>
          , and opt out of some other companies&apos; personalized ads at{' '}
          <a href="https://www.aboutads.info/choices/" target="_blank" rel="noopener noreferrer">
            aboutads.info
          </a>
          . You will still see ads, but they will be less tailored to you. In some places, such as the UK and the
          European Economic Area, Google shows a message asking for your ad choices. You can also block or delete
          cookies in your browser settings. Google explains{' '}
          <a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noopener noreferrer">
            how it uses information from sites that use its services
          </a>
          .
        </p>
      </>
    ),
  },
  {
    id: 'sharing-sale',
    title: 'Data Sharing and Sale',
    body: (
      <p>
        We do not sell or rent your resume content, name or email address, and we do not share them for
        advertising. The ad companies described under Advertising and Cookies collect cookie and device data
        when you visit. The services listed under Third-Party Services receive only what is described there.
      </p>
    ),
  },
  {
    id: 'your-rights',
    title: 'Your Rights',
    body: (
      <p>
        You have the right to: access your data, request data deletion, export your data (YAML format),
        opt out of analytics cookies, and close your account at any time. To have your guest or account data
        deleted, email{' '}
        <a href="mailto:support@easyfreeresume.com">support@easyfreeresume.com</a>.
      </p>
    ),
  },
  {
    id: 'changes',
    title: 'Changes to This Policy',
    body: (
      <p>
        We may update this policy to reflect new features or legal requirements. Significant changes will be
        announced on our homepage. Continued use after changes constitutes acceptance.
      </p>
    ),
  },
  {
    id: 'contact',
    title: 'Contact Us',
    body: (
      <p>
        If you have questions about this policy, please email us at{' '}
        <a href="mailto:support@easyfreeresume.com">support@easyfreeresume.com</a> or reach out via Github
        by creating an issue{' '}
        <a href="https://github.com/aafre/resume-builder/issues" target="_blank" rel="noopener noreferrer">
          here
        </a>
        .
      </p>
    ),
  },
];

const PrivacyPolicy = () => (
  <LegalDocument
    title="Privacy Policy"
    lastUpdated="27 December 2026"
    intro={
      <p>
        At <strong>EasyFreeResume.com</strong>, your privacy is important to us. This Privacy Policy
        explains how we handle and protect your data.
      </p>
    }
    sections={SECTIONS}
  />
);

export default PrivacyPolicy;
