/**
 * The one mark for "AI did this": an A with a pencil in its leg.
 * `working` slides the pencil while AI writes. `onInk` is for black surfaces, where bright green on the white A would be too pale.
 */
export default function AiMark({ onInk = false, working = false, className = 'h-5 w-5' }: { onInk?: boolean; working?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className={`shrink-0 ${className}`}>
      <path
        fill="currentColor"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinejoin="round"
        fillRule="evenodd"
        d="M9.1 2.8h5.8l7.4 18h-5.8L14.6 16H9.4l-1.9 4.8H1.7ZM10.7 4.9 7.2 13.9h6.9Z"
      />
      <g transform="rotate(-22.3 18.9 20.3)">
        <path
          className={`${onInk ? 'fill-accent-text' : 'fill-accent'} ${working ? 'ai-writing' : ''}`}
          d="M16.8 8.1a1.1 1.1 0 0 1 1.1-1.1h2a1.1 1.1 0 0 1 1.1 1.1v6.2h-4.2ZM16.85 15.7h4.1l-1.75 4.7q-.3.7-.6 0Z"
        />
      </g>
    </svg>
  );
}
