import { Popover, Transition } from '@headlessui/react';
import { Fragment } from 'react';
import { Check } from 'lucide-react';

interface AnonymousStorageBadgeProps {
  onSignInClick: () => void;
}

/**
 * AnonymousStorageBadge - where an anonymous user's work currently lives
 *
 * The work IS saved — to the server, under the anonymous ID linked to this
 * browser — so this states that rather than claiming the opposite. It is a neutral status affordance, not a warning: no amber, no
 * alert iconography, no error semantics. The cloud account is offered in the
 * popover as an upgrade the user can take or leave.
 *
 * Features:
 * - Neutral chrome colours, matching the header's resting palette
 * - Responsive label: "Saved" below sm, "Saved automatically" from sm up
 * - Headless UI Popover for accessibility (Escape key, focus management)
 */
export default function AnonymousStorageBadge({ onSignInClick }: AnonymousStorageBadgeProps) {
  return (
    <Popover className="relative">
      <Popover.Button
        className="
          flex min-h-11 items-center gap-2 px-3 py-1.5 rounded-full
          bg-white border border-black/[0.08]
          text-ink/60 font-medium text-xs
          hover:bg-black/5 hover:text-ink
          transition-all duration-200
          focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text focus-visible:ring-offset-2
        "
        aria-label="Storage details — this resume is saved automatically"
      >
        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-accent text-ink" aria-hidden="true">
          <Check className="h-2.5 w-2.5" strokeWidth={3.5} />
        </span>
        <span className="sm:hidden">Saved</span>
        <span className="hidden sm:inline">Saved automatically</span>
      </Popover.Button>

      {/* Popover Panel */}
      <Transition
        as={Fragment}
        enter="transition ease-out duration-200"
        enterFrom="opacity-0 translate-y-1"
        enterTo="opacity-100 translate-y-0"
        leave="transition ease-in duration-150"
        leaveFrom="opacity-100 translate-y-0"
        leaveTo="opacity-0 translate-y-1"
      >
        <Popover.Panel
          className="
            absolute top-full right-0 mt-2 w-72
            bg-white/95 backdrop-blur-xl
            rounded-xl
            shadow-xl
            border border-gray-200
            p-4
            z-[60]
          "
        >
          <h3 className="text-sm font-semibold text-ink mb-2">
            Open it on any device
          </h3>

          <p className="text-xs text-ink/60 mb-3 leading-relaxed">
            Your resume is saved automatically under an anonymous ID linked to this browser.
            Create a free account to open it on any device.
          </p>

          <button
            onClick={onSignInClick}
            className="
              w-full min-h-11
              bg-accent
              text-ink text-sm font-semibold
              py-2.5 px-4 rounded-lg
              hover:shadow-md
              transition-all duration-200
              focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text focus-visible:ring-offset-2
            "
          >
            Create Free Account
          </button>
        </Popover.Panel>
      </Transition>
    </Popover>
  );
}
