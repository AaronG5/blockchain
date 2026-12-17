import { chainName, SUPPORTED_CHAIN_IDS } from "../config";
import { shortAddress } from "../lib/format";
import type { Wallet } from "../hooks/useWallet";
import { DieFace } from "./DieFace";

export type View = "play" | "bets" | "house";

interface HeaderProps {
   wallet: Wallet;
   isOwner: boolean;
   view: View;
   onViewChange(view: View): void;
   badges: Partial<Record<View, number>>;
}

const TABS: { view: View; label: string }[] = [
   { view: "play", label: "Play" },
   { view: "bets", label: "Bets" },
   { view: "house", label: "House" },
];

export function Header({ wallet, isOwner, view, onViewChange, badges }: HeaderProps) {
   const onSupportedChain = wallet.chainId !== null && SUPPORTED_CHAIN_IDS.includes(wallet.chainId);

   return (
      <header className="app-header">
         <div className="brand">
            <DieFace value={5} size="sm" title="dRoll" />
            <span>dRoll</span>
         </div>

         <nav className="tabs" aria-label="Sections">
            {TABS.map((tab) => (
               <button
                  key={tab.view}
                  type="button"
                  className="tab"
                  aria-current={view === tab.view ? "page" : undefined}
                  onClick={() => onViewChange(tab.view)}
               >
                  {tab.label}
                  {!!badges[tab.view] && <span className="tab-badge">{badges[tab.view]}</span>}
               </button>
            ))}
         </nav>

         <div className="wallet">
            {wallet.chainId !== null && (
               <span className={`chip ${onSupportedChain ? "chip--ok" : "chip--bad"}`} title={`Chain ID ${wallet.chainId}`}>
                  <span className="dot" />
                  {chainName(wallet.chainId)}
               </span>
            )}
            {!wallet.hasWallet ? (
               <a className="btn btn--primary" href="https://metamask.io/download/" target="_blank" rel="noreferrer">
                  Install MetaMask
               </a>
            ) : wallet.account ? (
               <span className="chip chip--account" title={wallet.account}>
                  <span className={`role ${isOwner ? "role--house" : ""}`}>{isOwner ? "House" : "Player"}</span>
                  {shortAddress(wallet.account)}
               </span>
            ) : (
               <button type="button" className="btn btn--primary" onClick={() => void wallet.connect()} disabled={wallet.connecting}>
                  {wallet.connecting ? "Connecting..." : "Connect wallet"}
               </button>
            )}
         </div>
      </header>
   );
}
