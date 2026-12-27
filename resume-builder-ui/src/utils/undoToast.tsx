import { toast } from 'react-hot-toast';

/**
 * Deletes have no history stack and no Ctrl+Z (only AI review changes do, see
 * `useResumeCoach`). This 8-second "<thing> removed · Undo" toast is the whole of
 * undo for them, so it is called from the two places deletes actually happen —
 * `useSectionManagement` (sections and entries) and `ExperienceItem.handleDescRemove` (bullets) — never from the
 * individual delete buttons. A new sibling caller that routes through either of
 * those gets undo for free.
 *
 * Accessibility: react-hot-toast's default renderer spreads `ariaProps`
 * (`role="status"`, `aria-live="polite"`) onto the message container, so the
 * copy is announced. The Undo control is a real `<button>` in the document, so
 * it is tab-reachable; it is deliberately NOT auto-focused, because stealing
 * focus out of a text field mid-sentence is worse than the mis-tap it fixes.
 *
 * ponytail: each caller passes the restore closure it already holds — no
 * snapshotting, no command objects. Multi-step undo is the upgrade path if
 * anyone ever asks for it.
 */
// 8s: long enough to notice a mis-tap and reach the button. The window also
// freezes while the toast has focus (WCAG 2.2.1), not only on hover, which is
// all react-hot-toast pauses for on its own.
export const UNDO_TOAST_MS = 8000;

function UndoToastBody({ id, message, onUndo }: { id: string; message: string; onUndo: () => void }) {
  return (
    <span className="flex items-center gap-3">
      <span>{message}</span>
      <button
        type="button"
        onClick={(e) => {
          onUndo();
          e.currentTarget.blur(); // or the focus pause outlives the toast
          toast.dismiss(id);
        }}
        aria-label={`Undo: ${message}`}
        className="-my-2 inline-flex min-h-11 flex-shrink-0 items-center rounded-lg border border-white/30 px-3 font-semibold text-white transition-colors duration-150 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        Undo
      </button>
      {/* Time left in the undo window. Pauses with the toast (styles.css). */}
      <span
        aria-hidden="true"
        className="toast-countdown absolute inset-x-0 bottom-0 h-0.5 origin-left bg-accent"
        style={{ animationDuration: `${UNDO_TOAST_MS}ms` }}
      />
    </span>
  );
}

export function toastUndo(message: string, onUndo: () => void): string {
  return toast((t) => <UndoToastBody id={t.id} message={message} onUndo={onUndo} />, {
    duration: UNDO_TOAST_MS,
    icon: null,
  });
}
