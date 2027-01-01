import { Dialog } from './Dialog.tsx';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  confirmStyle: 'blue' | 'red';
  onConfirm: () => void;
  onClose: () => void;
}

function ConfirmDialogInner({
  title,
  message,
  confirmLabel,
  confirmStyle,
  onConfirm,
  onClose,
}: Omit<ConfirmDialogProps, 'open'>) {
  const confirmClasses =
    confirmStyle === 'red'
      ? 'bg-red-600 hover:bg-red-500'
      : 'bg-blue-600 hover:bg-blue-500';

  return (
    <Dialog
      titleId="confirm-dialog-title"
      onClose={onClose}
      className="rounded-xl p-6 w-full max-w-sm mx-4"
    >
      <h2 id="confirm-dialog-title" className="text-lg font-medium text-primary mb-2">{title}</h2>
      <p className="text-sm text-tertiary mb-5">{message}</p>

      <div className="flex justify-end gap-2">
        <button
          className="text-sm text-tertiary hover:text-secondary px-3 py-1.5"
          onClick={onClose}
        >
          Cancel
        </button>
        <button
          className={`text-sm text-white rounded px-4 py-1.5 ${confirmClasses}`}
          onClick={onConfirm}
        >
          {confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}

export function ConfirmDialog({ open, ...rest }: ConfirmDialogProps) {
  if (!open) return null;
  return <ConfirmDialogInner {...rest} />;
}
