import { useCallback, useEffect, useState } from "react";
import { describeError, isUserRejection } from "../lib/errors";
import type { Execute } from "./useActions";

/**
 * wallet:    waiting for the user to confirm in MetaMask
 * pending:   sent, waiting to be included in a block
 * confirmed: included in a block and successful
 * failed:    rejected by the contract or the network
 * cancelled: rejected by the user in MetaMask, nothing was sent
 */
export type TxPhase = "wallet" | "pending" | "confirmed" | "failed" | "cancelled";

export interface TxStatus {
   id: number;
   label: string;
   phase: TxPhase;
   hash?: string;
   message?: string;
}

const CONFIRMED_VISIBLE_MS = 5000;

/** Runs transactions one at a time and tracks each one from the wallet prompt to the receipt. */
export function useTransaction(refresh: () => Promise<void>) {
   const [status, setStatus] = useState<TxStatus | null>(null);

   const execute: Execute = useCallback(
      async (label, send) => {
         const id = Date.now();
         setStatus({ id, label, phase: "wallet" });
         try {
            const tx = await send();
            setStatus({ id, label, phase: "pending", hash: tx.hash });
            const receipt = await tx.wait();
            await refresh();
            setStatus({ id, label, phase: "confirmed", hash: tx.hash });
            return receipt;
         } catch (err) {
            const phase = isUserRejection(err) ? "cancelled" : "failed";
            setStatus({ id, label, phase, message: describeError(err) });
            // A rejected action often means the page was out of date, so show the current state
            await refresh().catch(() => {});
            return null;
         }
      },
      [refresh],
   );

   // Confirmed results disappear by themselves; errors stay until dismissed
   useEffect(() => {
      if (status?.phase !== "confirmed") return;
      const timer = setTimeout(() => setStatus((current) => (current?.id === status.id ? null : current)), CONFIRMED_VISIBLE_MS);
      return () => clearTimeout(timer);
   }, [status]);

   const dismiss = useCallback(() => setStatus(null), []);
   const busy = status?.phase === "wallet" || status?.phase === "pending";

   return { status, busy, execute, dismiss };
}
