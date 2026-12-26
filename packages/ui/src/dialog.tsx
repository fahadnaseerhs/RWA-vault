import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "./components.js";

/**
 * Shows what is about to be sent or signed, before it is. Escape and "Go back" send nothing.
 * The browser's own <dialog> keeps the keyboard inside it and returns the focus afterwards.
 * Render it only while it is open.
 */
export function PreviewDialog({
  title,
  confirm,
  onConfirm,
  onCancel,
  children,
}: {
  title: string;
  confirm: string;
  onConfirm: () => void;
  onCancel: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    back.current?.focus(); // a stray Enter must send nothing
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="q-dialog"
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
    >
      <h2 id={id}>{title}</h2>
      {children}
      <div className="q-actions">
        <Button kind="main" onClick={onConfirm}>
          {confirm}
        </Button>
        <Button ref={back} onClick={onCancel}>
          Go back
        </Button>
      </div>
    </dialog>
  );
}
