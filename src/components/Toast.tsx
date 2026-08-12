import { ArrowCounterClockwise, Check, Warning, X } from "./Icons";

export interface ToastState {
  message: string;
  detail?: string;
  kind?: "success" | "error" | "info";
  actionLabel?: string;
  onAction?: () => void;
}

interface ToastProps extends ToastState {
  onClose: () => void;
}

export function Toast({ message, detail, kind = "info", actionLabel, onAction, onClose }: ToastProps) {
  return (
    <div className={`toast toast-${kind}`} role={kind === "error" ? "alert" : "status"}>
      <span className="toast-icon">
        {kind === "success" ? <Check size={18} weight="bold" /> : kind === "error" ? <Warning size={18} weight="fill" /> : <ArrowCounterClockwise size={18} />}
      </span>
      <div className="toast-copy">
        <strong>{message}</strong>
        {detail ? <span>{detail}</span> : null}
      </div>
      {actionLabel && onAction ? (
        <button type="button" className="toast-action" onClick={onAction}>{actionLabel}</button>
      ) : null}
      <button type="button" className="toast-close" onClick={onClose} aria-label="关闭通知">
        <X size={15} weight="bold" />
      </button>
    </div>
  );
}
