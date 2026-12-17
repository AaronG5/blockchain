import type { BrowserProvider } from "ethers";
import { useCallback, useEffect, useRef, useState } from "react";
import { casinoAddress } from "../config";
import { loadCasino, type CasinoSnapshot } from "../lib/casino";

export type CasinoStatus = "no-network" | "unsupported" | "loading" | "missing" | "error" | "ready";

export interface CasinoState {
   status: CasinoStatus;
   address: string | null;
   data: CasinoSnapshot | null;
   error: string | null;
   reload(): Promise<void>;
}

interface Loaded {
   /** Chain, contract and account the data belongs to. */
   key: string;
   data: CasinoSnapshot | null;
   missing: boolean;
   error: string | null;
}

/** On a failed read, keep showing the last good data for the same chain and account. */
function merge(previous: Loaded | null, next: Loaded): Loaded {
   if (next.error && previous?.key === next.key) return { ...next, data: previous.data };
   return next;
}

/** Reads the casino on the wallet's chain and reloads it on every new block. */
export function useCasino(provider: BrowserProvider | null, chainId: number | null, account: string | null): CasinoState {
   const address = casinoAddress(chainId);
   const key = `${chainId}:${address}:${account}`;
   const [loaded, setLoaded] = useState<Loaded | null>(null);
   const latestRequest = useRef(0);

   /** Reads once. Resolves to null when a newer read has started in the meantime. */
   const read = useCallback(async (): Promise<Loaded | null> => {
      if (!provider || !address) return null;
      const request = ++latestRequest.current;
      let result: Loaded;
      try {
         const data = await loadCasino(provider, address, account);
         result = { key, data, missing: data === null, error: null };
      } catch (err) {
         const error = (err as { shortMessage?: string }).shortMessage ?? String(err);
         result = { key, data: null, missing: false, error };
      }
      return request === latestRequest.current ? result : null;
   }, [provider, address, account, key]);

   const reload = useCallback(async () => {
      const result = await read();
      if (result) setLoaded((previous) => merge(previous, result));
   }, [read]);

   useEffect(() => {
      if (!provider || !address) return;
      let active = true;
      const refresh = () => {
         read().then((result) => {
            if (active && result) setLoaded((previous) => merge(previous, result));
         });
      };
      refresh();
      void provider.on("block", refresh);
      return () => {
         active = false;
         void provider.off("block", refresh);
      };
   }, [provider, address, read]);

   const current = loaded?.key === key ? loaded : null;
   let status: CasinoStatus;
   if (!provider || chainId === null) status = "no-network";
   else if (!address) status = "unsupported";
   else if (!current) status = "loading";
   else if (current.missing) status = "missing";
   else if (!current.data) status = "error";
   else status = "ready";

   return { status, address, data: current?.data ?? null, error: current?.error ?? null, reload };
}
