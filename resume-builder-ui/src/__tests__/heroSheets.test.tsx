import { statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import HeroFan from "../components/HeroFan";
import HeroSheets from "../components/shared/HeroSheets";
import { getJobExampleBySlug } from "../data/jobExamples";

const publicDir = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "public");
const Path = () => <output>{useLocation().pathname}</output>;
const files = (root: HTMLElement) =>
  Array.from(root.querySelectorAll("img")).flatMap((img) => [
    img.getAttribute("src")!,
    ...(img.getAttribute("srcset") ?? "").split(",").map((c) => c.trim().split(" ")[0]).filter(Boolean),
  ]);

afterEach(cleanup);

// A missing sheet renders as blank white paper, which looks deliberate, so
// nothing else would catch a renamed or deleted file.
describe("hero sheets", () => {
  it.each([["landing fan", HeroFan], ["SEO page deal", HeroSheets]])("%s has every image on disk, under 60 KB", (_, Hero) => {
    const { container } = render(<MemoryRouter><Hero /></MemoryRouter>);
    const srcs = files(container);
    expect(srcs.length).toBeGreaterThan(1);
    for (const src of srcs) expect(statSync(join(publicDir, src)).size, src).toBeLessThan(60 * 1024);
  });

  it("loads no fan sheet lazily, so none becomes a late LCP", () => {
    const { container } = render(<MemoryRouter><HeroFan /></MemoryRouter>);
    expect(container.querySelectorAll("img")).toHaveLength(7);
    expect(container.querySelector('img[loading="lazy"]')).toBeNull();
    const first = Array.from(container.querySelectorAll('img[fetchpriority="high"]'), (img) => img.getAttribute("src"));
    expect(first).toEqual(["/hero/fan/teacher-400.webp", "/hero/fan/software-engineer-400.webp"]);
  });

  it("opens a real example page from every sheet, with no crawlable link", () => {
    const { container } = render(<MemoryRouter><HeroFan /><Path /></MemoryRouter>);
    expect(container.querySelector("a")).toBeNull();
    const sheets = screen.getAllByRole("button", { name: /resume example$/ });
    expect(sheets).toHaveLength(7);
    for (const sheet of sheets) {
      fireEvent.click(sheet);
      const slug = screen.getByRole("status").textContent!.replace("/examples/", "");
      expect(getJobExampleBySlug(slug), slug).toBeDefined();
    }
  });

  it("names the front sheet on the small-screen button and opens it", () => {
    render(<MemoryRouter><HeroFan /><Path /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "View Software Engineer resume" }));
    expect(screen.getByRole("status").textContent).toBe("/examples/software-engineer");
  });
});
