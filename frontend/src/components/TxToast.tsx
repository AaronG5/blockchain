import type { TxPhase, TxStatus } from "../hooks/useTransaction";

const PHASE_TEXT: Record<TxPhase, string> = {
   wallet: "Confirm the transaction in MetaMask...",
   pending: "Sent. Waiting for it to be included in a block...",
   confirmed: "Confirmed on the blockchain.",
   failed: "Failed.",
   cancelled: "Cancelled. Nothing was sent to the blockchain.",
};

interface TxToastProps {
   status: TxStatus | null;
   explorer?: string;
   onDismiss(): void;
}

/** Shows the progress of the current transaction and, if it failed, why. */
export function TxToast({ status, explorer, onDismiss }: TxToastProps) {
   if (!status) return null;
   const done = status.phase === "confirmed" || status.phase === "failed" || status.phase === "cancelled";
   const shortHash = status.hash ? `${status.hash.slice(0, 10)}...${status.hash.slice(-6)}` : null;

   return (
      <div className={`toast toast--${status.phase}`} role={status.phase === "failed" ? "alert" : "status"} aria-live="polite">
         <span className="toast-icon" aria-hidden="true">
            {status.phase === "confirmed" ? "✓" : status.phase === "failed" ? "!" : status.phase === "cancelled" ? "×" : ""}
         </span>
         <div className="toast-body">
            <strong>{status.label}</strong>
            <span>{PHASE_TEXT[status.phase]}</span>
            {status.message && status.phase !== "cancelled" && <span className="toast-message">{status.message}</span>}
            {shortHash &&
               (explorer ? (
                  <a className="small" href={`${explorer}/tx/${status.hash}`} target="_blank" rel="noreferrer">
                     Transaction {shortHash}
                  </a>
               ) : (
                  <span className="small muted">Transaction {shortHash}</span>
               ))}
         </div>
         {done && (
            <button type="button" className="toast-close" onClick={onDismiss} aria-label="Dismiss">
               {"×"}
            </button>
         )}
      </div>
   );
}
