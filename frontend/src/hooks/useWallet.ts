import { BrowserProvider, getAddress, toQuantity } from "ethers";
import type { Eip1193Provider } from "ethers";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CHAINS } from "../config";

type Listener = (...args: unknown[]) => void;

interface InjectedProvider extends Eip1193Provider {
   on?(event: string, listener: Listener): void;
   removeListener?(event: string, listener: Listener): void;
}

declare global {
   interface Window {
      ethereum?: InjectedProvider;
   }
}

export interface Wallet {
   hasWallet: boolean;
   account: string | null;
   chainId: number | null;
   provider: BrowserProvider | null;
   connecting: boolean;
   error: string | null;
   connect(): Promise<void>;
   switchChain(chainId: number): Promise<void>;
   clearError(): void;
}

function errorCode(err: unknown): number | undefined {
   const e = err as { code?: number; data?: { originalError?: { code?: number } } };
   return e?.data?.originalError?.code ?? e?.code;
}

function errorText(err: unknown): string {
   return (err as { message?: string })?.message ?? String(err);
}

function firstAccount(list: unknown): string | null {
   return Array.isArray(list) && typeof list[0] === "string" ? getAddress(list[0]) : null;
}

/** MetaMask connection: active account, active chain and a provider for that chain. */
export function useWallet(): Wallet {
   const ethereum = window.ethereum;
   const [account, setAccount] = useState<string | null>(null);
   const [chainId, setChainId] = useState<number | null>(null);
   const [connecting, setConnecting] = useState(false);
   const [error, setError] = useState<string | null>(null);

   useEffect(() => {
      if (!ethereum) return;
      let active = true;
      const onAccounts: Listener = (list) => setAccount(firstAccount(list));
      const onChain: Listener = (id) => setChainId(Number(id));

      // eth_accounts does not prompt: it only restores an existing connection
      ethereum.request({ method: "eth_accounts" }).then((list) => active && setAccount(firstAccount(list)), () => {});
      ethereum.request({ method: "eth_chainId" }).then((id) => active && setChainId(Number(id)), () => {});
      ethereum.on?.("accountsChanged", onAccounts);
      ethereum.on?.("chainChanged", onChain);
      return () => {
         active = false;
         ethereum.removeListener?.("accountsChanged", onAccounts);
         ethereum.removeListener?.("chainChanged", onChain);
      };
   }, [ethereum]);

   // A new provider per chain, so requests never mix networks
   const provider = useMemo(
      () => (ethereum && chainId !== null ? new BrowserProvider(ethereum, chainId) : null),
      [ethereum, chainId],
   );

   const connect = useCallback(async () => {
      if (!ethereum) return;
      setConnecting(true);
      setError(null);
      try {
         setAccount(firstAccount(await ethereum.request({ method: "eth_requestAccounts" })));
      } catch (err) {
         setError(errorText(err));
      } finally {
         setConnecting(false);
      }
   }, [ethereum]);

   const switchChain = useCallback(
      async (target: number) => {
         if (!ethereum) return;
         setError(null);
         const hexId = toQuantity(target);
         try {
            await ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hexId }] });
         } catch (err) {
            const chain = CHAINS[target];
            if (errorCode(err) !== 4902 || !chain) {
               setError(errorText(err));
               return;
            }
            // 4902: MetaMask does not know this network yet, so offer to add it
            try {
               await ethereum.request({
                  method: "wallet_addEthereumChain",
                  params: [
                     {
                        chainId: hexId,
                        chainName: chain.name,
                        rpcUrls: [chain.rpcUrl],
                        nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
                        blockExplorerUrls: chain.explorer ? [chain.explorer] : undefined,
                     },
                  ],
               });
            } catch (addErr) {
               setError(errorText(addErr));
            }
         }
      },
      [ethereum],
   );

   const clearError = useCallback(() => setError(null), []);

   return { hasWallet: !!ethereum, account, chainId, provider, connecting, error, connect, switchChain, clearError };
}
