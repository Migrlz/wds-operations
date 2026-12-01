import { useEffect, useRef, useState } from "react";
export interface Confirmation {
  title: string;
  description: string;
  confirmLabel: string;
  askReason?: boolean;
  onConfirm: (reason: string) => void;
}
export function ConfirmDialog({
  confirmation,
  onClose,
}: {
  confirmation: Confirmation;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const [reason, setReason] = useState("");
  useEffect(() => {
    const previous = document.activeElement;
    const node = dialog.current;
    node?.showModal();
    cancel.current?.focus();
    return () => {
      node?.close();
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby="confirmation-title"
      onCancel={onClose}
    >
      <h2 id="confirmation-title">{confirmation.title}</h2>
      <p className="confirmation-copy">{confirmation.description}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          confirmation.onConfirm(reason);
          onClose();
        }}
      >
        {confirmation.askReason && (
          <label className="reason-label">
            Cancellation reason (optional)
            <textarea
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
        )}
        <div className="dialog-actions">
          <button type="button" ref={cancel} onClick={onClose}>
            Keep unchanged
          </button>
          <button className="gold-button" type="submit">
            {confirmation.confirmLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}
