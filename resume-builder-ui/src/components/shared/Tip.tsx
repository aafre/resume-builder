import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Explains the control inside it on hover and keyboard focus.
 * The control carries the same words in its own `aria-label`, so the bubble is
 * hidden from screen readers rather than read out twice.
 */
export default function Tip({ text, info = false, align = 'left', below = false, className = '', children }: {
  text: string;
  /** The control only explains, so a tap opens the bubble. On a button that acts, a tap closes it. */
  info?: boolean;
  align?: 'left' | 'right';
  /** For the review dock: under the page header on a computer, at the bottom left of a phone. */
  below?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    // iOS does not focus a tapped button, so there is no blur to close on
    const onPress = (event: PointerEvent) => !ref.current?.contains(event.target as Node) && setOpen(false);
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPress);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPress);
    };
  }, [open]);

  return (
    <span
      ref={ref}
      className={`relative inline-flex ${className}`}
      onPointerEnter={(event) => event.pointerType === 'mouse' && setOpen(true)}
      onPointerLeave={(event) => event.pointerType === 'mouse' && setOpen(false)}
      onFocus={(event) => event.target.matches(':focus-visible') && setOpen(true)}
      onBlur={() => setOpen(false)}
      onClick={() => setOpen(info)}
    >
      {children}
      {open && (
        <span
          aria-hidden="true"
          className={`absolute z-30 w-max max-w-[15rem] ${below ? 'max-lg:bottom-full max-lg:left-0 max-lg:pb-1.5 lg:right-0 lg:top-full lg:pt-1.5' : `bottom-full pb-1.5 ${align === 'right' ? 'right-0' : 'left-0'}`}`}
        >
          <span className="block rounded-lg bg-ink-light px-2.5 py-1.5 text-left text-xs font-medium leading-snug text-white shadow-xl ring-1 ring-white/25">
            {text}
          </span>
        </span>
      )}
    </span>
  );
}
