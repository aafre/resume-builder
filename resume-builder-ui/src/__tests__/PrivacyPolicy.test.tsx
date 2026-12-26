/// <reference types="vitest" />
import { render, screen } from "@testing-library/react";
import PrivacyPolicy from "../components/PrivacyPolicy";
import { MemoryRouter } from "react-router-dom";
import { describe, it, expect } from "vitest";

describe("PrivacyPolicy Component", () => {
  it("renders the privacy policy header and last updated text", () => {
    render(
      <MemoryRouter>
        <PrivacyPolicy />
      </MemoryRouter>
    );

    expect(screen.getByText("Privacy Policy")).toBeInTheDocument();
    expect(
      screen.getByText(/Last updated 26 December 2026/i)
    ).toBeInTheDocument();
  });

  it("says guest resumes are stored on the server and how to delete them", () => {
    const { container } = render(
      <MemoryRouter>
        <PrivacyPolicy />
      </MemoryRouter>
    );
    const text = container.textContent ?? "";
    expect(text).toMatch(/save your resume to our database \(Supabase\) under that\s+ID/);
    expect(text).toMatch(/guest or account data\s+deleted, email/);
    expect(text).not.toMatch(/Zero server-side storage|entirely\s+on your device|removes all traces|from your account settings/);
  });

  it("discloses AdSense cookies and how to opt out", () => {
    const { container } = render(
      <MemoryRouter>
        <PrivacyPolicy />
      </MemoryRouter>
    );
    expect(container.textContent).toMatch(/Google AdSense/);
    expect(container.textContent).toMatch(/based on your visits to this site and other sites/);
    expect(screen.getByRole("link", { name: "Google Ads Settings" })).toHaveAttribute(
      "href",
      "https://adssettings.google.com"
    );
    expect(screen.getByRole("link", { name: "aboutads.info" })).toBeInTheDocument();
  });

  it("names the job feed and what is sent to it", () => {
    render(
      <MemoryRouter>
        <PrivacyPolicy />
      </MemoryRouter>
    );
    const para = screen.getByText(/Job listings come from our job feed, Adzuna/);
    expect(para).toHaveTextContent(/job title, location and country/);
    expect(para).toHaveTextContent(/resume text, name and\s+contact details are never sent to Adzuna/);
    expect(para).toHaveTextContent(/AI job-title suggestion function/);
  });

  it("discloses OpenAI processing and parsed-resume retention", () => {
    render(
      <MemoryRouter>
        <PrivacyPolicy />
      </MemoryRouter>
    );
    expect(screen.getByText(/use OpenAI.s gpt-6-luna model/)).toBeInTheDocument();
    expect(screen.getByText(/your full resume text/)).toBeInTheDocument();
    const items = screen.getAllByRole("listitem").map((li) => li.textContent ?? "");
    expect(items.some((t) => /Job-title suggestions:\s*the job title alone/.test(t))).toBe(true);
    expect(
      items.some((t) => /Related-role suggestions:\s*your job title, skills and previous job titles/.test(t))
    ).toBe(true);
    expect(screen.getByText(/no\s+automatic deletion after those 30 days/)).toBeInTheDocument();
    expect(
      items.some((t) => /Job tailoring.*job text you paste.*summary and bullet points.*name, employer or school/s.test(t))
    ).toBe(true);
    expect(screen.getByText(/your IP address and the time of each request/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /OpenAI.s API data policy/ })).toHaveAttribute(
      "href",
      "https://developers.openai.com/api/docs/guides/your-data"
    );
  });

  it("renders the policy content and a link to GitHub issues", () => {
    render(
      <MemoryRouter>
        <PrivacyPolicy />
      </MemoryRouter>
    );
    expect(screen.getByText(/EasyFreeResume\.com/)).toBeInTheDocument();
    const githubLink = screen.getByRole("link", { name: /here/i });
    expect(githubLink).toBeInTheDocument();
    expect(githubLink).toHaveAttribute(
      "href",
      "https://github.com/aafre/resume-builder/issues"
    );
  });

  it("renders the Google User Data section with all required disclosures", () => {
    render(
      <MemoryRouter>
        <PrivacyPolicy />
      </MemoryRouter>
    );

    // Section heading
    expect(screen.getByRole("heading", { name: /Google User Data/ })).toBeInTheDocument();

    // Data usage disclosures
    expect(screen.getByText(/Data Accessed from Google:/)).toBeInTheDocument();
    expect(screen.getByText(/Email Address:/)).toBeInTheDocument();
    expect(screen.getByText(/Full Name:/)).toBeInTheDocument();
    expect(screen.getByText(/Profile Picture:/)).toBeInTheDocument();
    expect(screen.getByText(/How We Use Google Data:/)).toBeInTheDocument();
    expect(screen.getByText(/What We Do NOT Do:/)).toBeInTheDocument();
    expect(
      screen.getByText(/do not use your Google data for advertisements/i)
    ).toBeInTheDocument();

    // Compliance statement and link
    expect(
      screen.getByText(/including the Limited Use requirements/i)
    ).toBeInTheDocument();
    const googlePolicyLink = screen.getByRole("link", {
      name: /Google API Services User Data Policy/i,
    });
    expect(googlePolicyLink).toBeInTheDocument();
    expect(googlePolicyLink).toHaveAttribute(
      "href",
      "https://developers.google.com/terms/api-services-user-data-policy"
    );
    expect(googlePolicyLink).toHaveAttribute("target", "_blank");
    expect(googlePolicyLink).toHaveAttribute("rel", "noopener noreferrer");
  });
});
