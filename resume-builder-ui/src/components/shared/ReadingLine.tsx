import { useEffect, useState } from 'react';

/** Their own lines, one after another, while AI reads. It shows what is being read, not how far it is. */
export default function ReadingLine({ texts }: { texts: string[] }) {
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => setAt((n) => n + 1), 1500);
    return () => clearInterval(timer);
  }, []);
  const text = (texts[at % texts.length] ?? '').replace(/\s+/g, ' ').trim();
  const words = (text.length > 90 ? `${text.slice(0, 90).replace(/\s\S*$/, '')}...` : text).split(' ');
  return (
    <p aria-hidden="true" className="ph-no-capture flex min-h-[6.5rem] max-w-[34ch] items-center text-xl font-semibold leading-snug sm:min-h-[5rem] sm:max-w-[60ch] sm:text-2xl">
      <span key={at}>
        {words.map((word, i) => (
          <span key={i} className="coach-word" style={{ animationDelay: `${i * 45}ms` }}>
            {word}{' '}
          </span>
        ))}
      </span>
    </p>
  );
}
