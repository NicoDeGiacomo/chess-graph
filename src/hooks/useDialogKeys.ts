import { useEffectEvent, useLayoutEffect, useRef } from 'react';

/**
 * Keeps every key pressed while a dialog is open away from the page behind it, and passes it to
 * `onKeyDown` instead. Nothing else on the page gets the key, not even React handlers inside the
 * dialog. Typing in the dialog and pressing its buttons still work, because the browser does that.
 *
 * Put the returned ref on the dialog, with `tabIndex={-1}` so it can take the focus. The focus
 * starts in the dialog and stays there: Tab and Shift+Tab go round its controls.
 */
export function useDialogKeys(onKeyDown: (e: KeyboardEvent) => void) {
  const handleDialogKey = useEffectEvent(onKeyDown);
  const dialogRef = useRef<HTMLDivElement>(null);

  // The editor listens for arrow keys and undo anywhere in the page. Catch every key before it
  // does, and not only inside the dialog, which can lose focus while it is open.
  // A layout effect, because a normal one can start a moment after the dialog shows.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    // A field in the dialog may have taken the focus already. If not, the dialog itself takes it,
    // and not a button, so that a key held down as the dialog opens doesn't press the button.
    if (dialog && !dialog.contains(document.activeElement)) dialog.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      e.stopPropagation();
      // The browser's own undo changes the text field used last, even when the focus is somewhere else
      if (isUndoOrRedo(e) && !isTextField(e.target)) e.preventDefault();
      if (e.key === 'Tab' && dialog) keepTabInside(e, dialog);
      handleDialogKey(e);
    };
    // A phone keyboard's arrows, a find-in-page match or code on the page can move the focus behind
    // the dialog, where Enter would press a button
    const handleFocusIn = (e: FocusEvent) => {
      if (dialog && e.target instanceof Node && !dialog.contains(e.target)) dialog.focus();
    };
    // In an empty text field of the dialog, the browser's own undo goes on to the text field used
    // before, behind the dialog, and moves the focus there
    const handleBeforeInput = (e: InputEvent) => {
      const changesPageBehind = e.target instanceof Node && !dialog?.contains(e.target);
      if (changesPageBehind && e.inputType.startsWith('history')) e.preventDefault();
    };
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('focusin', handleFocusIn, true);
    window.addEventListener('beforeinput', handleBeforeInput, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('focusin', handleFocusIn, true);
      window.removeEventListener('beforeinput', handleBeforeInput, true);
    };
  }, []);

  return dialogRef;
}

function isUndoOrRedo(e: KeyboardEvent): boolean {
  return (e.ctrlKey || e.metaKey) && ['z', 'y'].includes(e.key.toLowerCase());
}

function isTextField(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
}

const FOCUSABLE = 'button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])';

/** Moves the focus round to the other end of the dialog where Tab would take it out. */
function keepTabInside(e: KeyboardEvent, dialog: HTMLElement) {
  const controls = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    // A hidden or disabled control can't take the focus
    (el) => !el.matches(':disabled') && el.getClientRects().length > 0,
  );
  const first = controls.at(0);
  const last = controls.at(-1);
  const focused = document.activeElement;
  const wouldLeave = e.shiftKey
    ? focused === first || focused === dialog
    : focused === last;
  if (!first || !last) {
    e.preventDefault();
    dialog.focus();
  } else if (wouldLeave || !dialog.contains(focused)) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
  }
}
