import { useCallback, useMemo, useState } from "react";
import { BetsView } from "./components/BetsView";
import type { BetListContext } from "./components/BetList";
import type { RollRequest } from "./components/Dice";
import { Header, type View } from "./components/Header";
import { HouseView } from "./components/HouseView";
import { Notices } from "./components/Notices";
import { PlayView } from "./components/PlayView";
import { useActions, type Execute } from "./hooks/useActions";
import { useCasino } from "./hooks/useCasino";
import { useNow } from "./hooks/useNow";
import { useWallet } from "./hooks/useWallet";
import type { Bet } from "./lib/casino";
import { sameAddress } from "./lib/format";
import { loadSecret } from "./lib/secrets";

export default function App() {
   const wallet = useWallet();
   const casino = useCasino(wallet.provider, wallet.chainId, wallet.account);
   const { data, reload } = casino;
   const now = useNow();

   const [busy, setBusy] = useState(false);
   const [txError, setTxError] = useState<string | null>(null);
   const execute: Execute = useCallback(
      async (label, send) => {
         setBusy(true);
         setTxError(null);
         try {
            const receipt = await (await send()).wait();
            await reload();
            return receipt;
         } catch (err) {
            setTxError(`${label} failed: ${(err as Error).message}`);
            return null;
         } finally {
            setBusy(false);
         }
      },
      [reload],
   );
   const actions = useActions(wallet, casino.address, execute);

   const isOwner = sameAddress(wallet.account, data?.owner);
   const [chosenView, setChosenView] = useState<View | null>(null);
   const view = chosenView ?? (isOwner ? "house" : "play");
   const [roll, setRoll] = useState<RollRequest | null>(null);

   const bets = useMemo(() => [...(data?.bets ?? [])].reverse(), [data]);
   const chainNow = now + (data?.chainTimeOffset ?? 0);
   const openBets = bets.filter(
      (bet) => sameAddress(bet.player, wallet.account) && (bet.state === "Pending" || bet.state === "Accepted"),
   );
   const needsAction = isOwner
      ? bets.filter((bet) => bet.state === "Pending" || (bet.state === "Accepted" && bet.revealDeadline < chainNow))
      : [];

   const showRoll = (bet: Bet, value: number, won: boolean, payout: bigint) => {
      setChosenView("play");
      setRoll({ id: Date.now(), betId: bet.id, value, guess: bet.guess, won, payout });
   };

   const { secretScope } = actions;
   const betContext: BetListContext = {
      account: wallet.account,
      isOwner,
      payoutMultiplier: data?.payoutMultiplier ?? 0n,
      chainNow,
      busy,
      hasSecret: (bet) => !!secretScope && loadSecret(secretScope, bet.commitment) !== null,
      onCancel: (bet) => void actions.cancelBet(bet),
      onAccept: (bet) => void actions.acceptBet(bet),
      onReject: (bet) => void actions.rejectBet(bet),
      onClaim: (bet) => void actions.claimTimeout(bet),
      onReveal: async (bet) => {
         const settled = await actions.revealBet(bet);
         if (settled) showRoll(bet, settled.roll, settled.won, settled.payout);
      },
      onReplay: (bet) => showRoll(bet, bet.roll, bet.state === "Won", bet.stake * (data?.payoutMultiplier ?? 0n)),
   };

   return (
      <div className="app">
         <Header
            wallet={wallet}
            isOwner={isOwner}
            view={view}
            onViewChange={setChosenView}
            badges={{ play: openBets.length, house: needsAction.length }}
         />

         <main className="content">
            <Notices wallet={wallet} casino={casino} />
            {txError && (
               <div className="notice notice--bad">
                  <span>{txError}</span>
                  <button type="button" className="btn btn--ghost" onClick={() => setTxError(null)}>
                     Dismiss
                  </button>
               </div>
            )}

            <div hidden={view !== "play"}>
               <PlayView
                  data={data}
                  account={wallet.account}
                  isOwner={isOwner}
                  busy={busy}
                  roll={roll}
                  openBets={openBets}
                  betContext={betContext}
                  onPlaceBet={actions.placeBet}
                  onWithdraw={() => void actions.withdraw()}
               />
            </div>
            <div hidden={view !== "bets"}>
               <BetsView bets={bets} context={betContext} />
            </div>
            <div hidden={view !== "house"}>
               <HouseView
                  data={data}
                  address={casino.address}
                  chainId={wallet.chainId}
                  isOwner={isOwner}
                  busy={busy}
                  needsAction={needsAction}
                  betContext={betContext}
                  onFund={actions.fundBankroll}
                  onWithdraw={actions.withdrawBankroll}
               />
            </div>
         </main>

         <footer className="footer muted small">
            Every rule is enforced by the smart contract. This page only reads it and sends your transactions through MetaMask.
         </footer>
      </div>
   );
}
