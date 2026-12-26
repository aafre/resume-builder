import { Link } from "react-router-dom";
import { trackCtaClicked } from "../../lib/analytics";

/** Route from an AI-prompt post into the builder, placed where the reader has output to paste. */
export default function PromptBuilderCta({ model, page, position }: { model: string; page: string; position: string }) {
  return (
    <div className="bg-chalk-dark rounded-2xl p-6 my-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
      <p className="text-ink font-bold">
        Put {model}&rsquo;s output into a free template
        <span className="block font-extralight text-ink/60">No account needed. Download it as a PDF.</span>
      </p>
      <Link
        to="/templates"
        onClick={() => trackCtaClicked({ cta_id: `prompts_${position}`, page })}
        className="btn-primary py-3 px-6 text-center whitespace-nowrap"
      >
        Choose a template
      </Link>
    </div>
  );
}
