import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Explains the control inside it on hover, keyboard focus and tap.
 * The control carries the same words in its own `aria-label`, so the bubble is
 * hidden from screen readers rather than read out twice.
 */
export default function Tip({ text, align = 'left', className = '', children }: {
  text: string;
  align?: 'left' | 'right';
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
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      onClick={() => setOpen(true)}
    >
      {children}
      {open && (
        <span
          aria-hidden="true"
          className={`absolute bottom-full z-30 w-max max-w-[15rem] pb-1.5 ${align === 'right' ? 'right-0' : 'left-0'}`}
        >
          <span className="block rounded-lg bg-ink-light px-2.5 py-1.5 text-left text-xs font-medium leading-snug text-white shadow-xl ring-1 ring-white/25">
            {text}
          </span>
        </span>
      )}
    </span>
  );
}
