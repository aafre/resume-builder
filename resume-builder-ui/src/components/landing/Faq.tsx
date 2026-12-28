import { useState } from 'react';
import { ChevronDownIcon } from '@heroicons/react/24/solid';
import type { FAQConfig } from '../../types/seo';

const TOPICS = ['Cost and accounts', 'Importing and AI', 'Templates and downloads', 'Saving your work'] as const;
export type TopicFaq = FAQConfig & { topic: (typeof TOPICS)[number] };

export default function Faq({ faqs }: { faqs: TopicFaq[] }) {
  const [on, setOn] = useState(0);
  return (
    <section className="band-bleed bg-chalk-dark py-20 md:py-28 cv-auto cv-h-800">
      <div className="max-w-6xl mx-auto grid lg:grid-cols-[1fr_1.6fr] gap-x-20 gap-y-10 items-start">
        <div className="lg:sticky lg:top-28">
          <h2 className="font-display text-3xl md:text-5xl font-extrabold text-ink mb-8 tracking-tight text-balance">Frequently Asked Questions</h2>
          <div className="flex flex-wrap lg:flex-col items-start gap-2" role="group" aria-label="Question topics">
            {TOPICS.map((name, i) => (
              <button key={name} type="button" aria-pressed={on === i} onClick={() => setOn(i)}
                className={`min-h-11 rounded-xl px-4 font-display text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text focus-visible:ring-offset-2 ${on === i ? 'bg-ink font-extrabold text-white' : 'text-ink/60 hover:text-ink hover:bg-white'}`}>{name}</button>
            ))}
          </div>
        </div>
        {/* All answers stay in the page; the other topics are only hidden */}
        <div className="lg:min-h-[26rem]">
          {TOPICS.map((name, i) => (
            <div key={name} hidden={on !== i} className="lw-faq">
              {faqs.filter((f) => f.topic === name).map((f, n) => (
                <details key={f.question} name={`faq-${i}`} open={n === 0} className="border-b border-ink/10 last:border-b-0 group">
                  <summary className="flex items-center justify-between py-5 cursor-pointer list-none [&::-webkit-details-marker]:hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-text rounded-lg">
                    <h3 className="font-display text-lg font-extrabold text-ink pr-4">{f.question}</h3>
                    <ChevronDownIcon className="w-5 h-5 text-ink/60 transition-transform duration-300 shrink-0 group-open:rotate-180" />
                  </summary>
                  <div className="faq-content"><div><p className="font-display font-extralight text-ink/60 pb-6 leading-relaxed max-w-[65ch]">{f.answer}</p></div></div>
                </details>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
