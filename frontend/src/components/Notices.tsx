import { chainName, DEFAULT_CHAIN_ID } from "../config";
import type { CasinoState } from "../hooks/useCasino";
import type { Wallet } from "../hooks/useWallet";

interface NoticesProps {
   wallet: Wallet;
   casino: CasinoState;
}

/** Explains why the casino cannot be shown or used right now, with the fix where there is one. */
export function Notices({ wallet, casino }: NoticesProps) {
   const notices = [];

   if (!wallet.hasWallet) {
      notices.push(
         <div key="no-wallet" className="notice notice--warn">
            <strong>MetaMask not found.</strong> Install the MetaMask browser extension and reload this page to play.
         </div>,
      );
   } else if (casino.status === "unsupported" && wallet.chainId !== null) {
      notices.push(
         <div key="network" className="notice notice--bad">
            <span>
               <strong>Wrong network.</strong> MetaMask is on {chainName(wallet.chainId)} (chain ID {wallet.chainId}). dRoll runs on{" "}
               {chainName(DEFAULT_CHAIN_ID)} (chain ID {DEFAULT_CHAIN_ID}).
            </span>
            <button type="button" className="btn btn--primary" onClick={() => void wallet.switchChain(DEFAULT_CHAIN_ID)}>
               Switch network
            </button>
         </div>,
      );
   } else if (casino.status === "missing") {
      notices.push(
         <div key="missing" className="notice notice--bad">
            <strong>No casino contract at {casino.address}.</strong> Start the local node and deploy the contract (see README), then
            run <code>npm run sync</code>.
         </div>,
      );
   } else if (casino.error) {
      notices.push(
         <div key="read-error" className="notice notice--bad">
            <strong>Could not read the contract.</strong> {casino.error}
         </div>,
      );
   }

   if (wallet.hasWallet && !wallet.account) {
      notices.push(
         <div key="connect" className="notice">
            <span>Connect MetaMask to place bets. You can look around without connecting.</span>
            <button type="button" className="btn btn--primary" onClick={() => void wallet.connect()} disabled={wallet.connecting}>
               Connect wallet
            </button>
         </div>,
      );
   }

   if (wallet.error) {
      notices.push(
         <div key="wallet-error" className="notice notice--bad">
            <span>{wallet.error}</span>
            <button type="button" className="btn btn--ghost" onClick={wallet.clearError}>
               Dismiss
            </button>
         </div>,
      );
   }

   return notices.length ? <div className="notices">{notices}</div> : null;
}
