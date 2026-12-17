import { useState, type FormEvent } from "react";
import type { Bet, CasinoSnapshot } from "../lib/casino";
import { formatDuration, formatEth, parseEthInput } from "../lib/format";
import { AmountField } from "./AmountField";
import { BetList, type BetListContext } from "./BetList";
import { Dice, type RollRequest } from "./Dice";
import { DieFace } from "./DieFace";

interface PlayViewProps {
   data: CasinoSnapshot | null;
   account: string | null;
   isOwner: boolean;
   busy: boolean;
   roll: RollRequest | null;
   openBets: Bet[];
   betContext: BetListContext;
   onPlaceBet(guess: number, stake: bigint): Promise<boolean>;
   onWithdraw(): void;
}

export function PlayView({ data, account, isOwner, busy, roll, openBets, betContext, onPlaceBet, onWithdraw }: PlayViewProps) {
   const [settledId, setSettledId] = useState<number | null>(null);
   const rolling = roll !== null && settledId !== roll.id;

   let caption: string;
   if (!roll) caption = "Pick a number, place your bet and roll once the house accepts.";
   else if (rolling) caption = "Rolling...";
   else if (roll.won) caption = `Rolled ${roll.value} on bet #${roll.betId}. Won ${formatEth(roll.payout)} ETH!`;
   else caption = `Rolled ${roll.value} on bet #${roll.betId}. The guess was ${roll.guess}.`;

   return (
      <div className="play-grid">
         <section className="card table-card" aria-label="Dice table">
            <Dice request={roll} onSettled={(request) => setSettledId(request.id)} />
            <p className={`caption${!rolling && roll?.won ? " caption--win" : ""}`} aria-live="polite">
               {caption}
            </p>
         </section>

         <section className="card">
            <h2>Place a bet</h2>
            <BetForm data={data} account={account} isOwner={isOwner} busy={busy} onPlaceBet={onPlaceBet} />
         </section>

         <section className="card">
            <div className="card-head">
               <h2>Your open bets</h2>
               <span className="muted small">Reveal within {data ? formatDuration(data.revealTimeout) : "-"} of acceptance</span>
            </div>
            <BetList bets={openBets} context={betContext} empty="No open bets. Place one above." />
         </section>

         <section className="card">
            <h2>Your balance</h2>
            <p className="big-number">
               {data ? formatEth(data.myBalance) : "-"} <span className="unit">ETH</span>
            </p>
            <p className="muted small">Winnings and refunds are credited here by the contract. Withdraw sends them to your wallet.</p>
            <button
               type="button"
               className="btn btn--primary btn--block"
               disabled={busy || !account || !data || data.myBalance === 0n}
               onClick={onWithdraw}
            >
               Withdraw
            </button>
         </section>
      </div>
   );
}

interface BetFormProps {
   data: CasinoSnapshot | null;
   account: string | null;
   isOwner: boolean;
   busy: boolean;
   onPlaceBet(guess: number, stake: bigint): Promise<boolean>;
}

function BetForm({ data, account, isOwner, busy, onPlaceBet }: BetFormProps) {
   const [guess, setGuess] = useState<number | null>(null);
   const [stakeText, setStakeText] = useState("");
   const [placed, setPlaced] = useState(false);

   const stake = parseEthInput(stakeText);
   let stakeError: string | null = null;
   if (stakeText.trim() && stake === null) stakeError = "Enter a valid ETH amount.";
   else if (stake !== null && data && (stake < data.minBet || stake > data.maxBet)) {
      stakeError = `Stake must be between ${formatEth(data.minBet)} and ${formatEth(data.maxBet)} ETH.`;
   }

   const payout = stake !== null && data ? stake * data.payoutMultiplier : null;
   const houseCanCover = payout === null || stake === null || !data || data.freeBankroll >= payout - stake;

   let blocker: string | null = null;
   if (!account) blocker = "Connect your wallet to bet.";
   else if (isOwner) blocker = "The house cannot bet against itself. Switch to a player account.";
   else if (!data) blocker = "Loading the casino...";
   else if (guess === null) blocker = "Pick a number.";
   else if (stake === null || stakeError) blocker = "Enter your stake.";

   const presets = data
      ? [data.minBet, 50_000_000_000_000_000n, 100_000_000_000_000_000n, data.maxBet]
           .filter((value, index, all) => value >= data.minBet && value <= data.maxBet && all.indexOf(value) === index)
           .map((value) => ({ label: `${formatEth(value)}`, value: formatEth(value, 18) }))
      : [];

   const submit = async (event: FormEvent) => {
      event.preventDefault();
      if (blocker || guess === null || stake === null) return;
      setPlaced(await onPlaceBet(guess, stake));
   };

   return (
      <form className="bet-form" onSubmit={submit}>
         <fieldset className="field">
            <legend>Your number</legend>
            <div className="guess-picker" role="radiogroup" aria-label="Your number">
               {[1, 2, 3, 4, 5, 6].map((value) => (
                  <button
                     key={value}
                     type="button"
                     role="radio"
                     aria-checked={guess === value}
                     className="guess"
                     onClick={() => {
                        setGuess(value);
                        setPlaced(false);
                     }}
                  >
                     <DieFace value={value} />
                  </button>
               ))}
            </div>
         </fieldset>

         <AmountField
            label="Stake"
            value={stakeText}
            onChange={(value) => {
               setStakeText(value);
               setPlaced(false);
            }}
            presets={presets}
            error={stakeError}
            hint={data ? `Between ${formatEth(data.minBet)} and ${formatEth(data.maxBet)} ETH.` : undefined}
         />

         <div className="payout">
            <span className="muted">Win pays</span>
            <strong>{payout !== null && !stakeError ? `${formatEth(payout)} ETH` : "-"}</strong>
            <span className="muted small">{data ? `${data.payoutMultiplier}x stake, chance 1 in 6` : ""}</span>
         </div>
         {!houseCanCover && <p className="field-error">The house bankroll cannot cover this payout right now, so it will likely be rejected.</p>}

         <button type="submit" className="btn btn--primary btn--block" disabled={busy || !!blocker}>
            Place bet
         </button>
         <p className={placed ? "field-success" : "field-hint"}>
            {placed ? "Bet placed. Once the house accepts it, press Reveal and roll below." : (blocker ?? "Ready when you are.")}
         </p>
      </form>
   );
}
