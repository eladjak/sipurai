import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/components/i18n/i18nProvider";
import { X } from "lucide-react";

// The button that opened a deletion disappears with the item, so keyboard focus is lost.
// Move it to the undo button, but never take it from something the person is already using.
function focusIfLost(button) {
  if (!button || button.dataset.focusChecked) return;
  button.dataset.focusChecked = "true";
  setTimeout(() => {
    const active = document.activeElement;
    if (button.isConnected && (!active || active === document.body)) button.focus({ preventScroll: true });
  }, 400);
}

export function useDsToast() {
  const { toast, dismiss, dismissAll } = useToast();
  const { t } = useI18n();
  return {
    dismiss,
    dismissAll,
    /** @param {{ undo?: any, description?: any, className?: string, [key: string]: any }} options */
    toast: ({ undo, description, className = "", ...props }) => {
      let id;
      id = toast({
        ...props,
        className: `sp-shell border-sp-line bg-sp-card text-sp-ink-900 shadow-sp-2 [&>button]:hidden ${className}`.trim(),
        description: (
          <div className="flex flex-wrap items-center justify-between gap-2">
            {description && <span className="min-w-0 break-words">{description}</span>}
            <button
              type="button"
              aria-label={t("common.close")}
              className="absolute end-1 top-1 flex min-h-11 min-w-11 items-center justify-center rounded-sp-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-sp-violet-600 motion-reduce:transition-none"
              onClick={() => dismiss(id)}
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
            {undo && (
              <button
                type="button"
                ref={undo.focusWhenLost ? focusIfLost : undefined}
                aria-label={undo.ariaLabel}
                className="min-h-11 min-w-11 rounded-sp-sm px-3 font-semibold text-sp-violet-700 underline hover:text-sp-violet-600 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sp-violet-600 motion-reduce:transition-none motion-reduce:active:scale-100"
                onClick={() => {
                  dismiss(id);
                  undo.onClick();
                }}
              >
                {undo.label}
              </button>
            )}
          </div>
        ),
      });
      return id;
    },
  };
}
