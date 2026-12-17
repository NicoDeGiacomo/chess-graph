import { useEffectEvent, useLayoutEffect } from 'react';

/**
 * Keeps every key pressed while a dialog is open away from the page behind it, and passes it to
 * `onKeyDown` instead. Nothing else on the page gets the key, not even React handlers inside the
 * dialog. Typing in the dialog and pressing its buttons still work, because the browser does that.
 */
export function useDialogKeys(onKeyDown: (e: KeyboardEvent) => void) {
  const handleDialogKey = useEffectEvent(onKeyDown);

  // The editor listens for arrow keys and undo anywhere in the page. Catch every key before it
  // does, and not only inside the dialog, which can lose focus while it is open.
  // A layout effect, because a normal one can start a moment after the dialog shows.
  useLayoutEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      e.stopPropagation();
      // The browser's own undo changes the text field used last, even when the focus is somewhere else
      if (isUndoOrRedo(e) && !isTextField(e.target)) e.preventDefault();
      handleDialogKey(e);
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, []);
}

function isUndoOrRedo(e: KeyboardEvent): boolean {
  return (e.ctrlKey || e.metaKey) && ['z', 'y'].includes(e.key.toLowerCase());
}

function isTextField(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
}
