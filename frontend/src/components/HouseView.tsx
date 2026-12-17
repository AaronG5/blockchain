import { useState, type FormEvent, type ReactNode } from "react";
import { CHAINS } from "../config";
import type { Bet, CasinoSnapshot } from "../lib/casino";
import { formatDuration, formatEth, parseEthInput, shortAddress } from "../lib/format";
import { AmountField } from "./AmountField";
import { BetList, type BetListContext } from "./BetList";

interface HouseViewProps {
   data: CasinoSnapshot | null;
   address: string | null;
   chainId: number | null;
   isOwner: boolean;
   busy: boolean;
   needsAction: Bet[];
   betContext: BetListContext;
   onFund(amount: bigint): Promise<boolean>;
   onWithdraw(amount: bigint): Promise<boolean>;
}

/** Casino figures for everyone, plus bankroll controls and the bet queue for the owner. */
export function HouseView({ data, address, chainId, isOwner, busy, needsAction, betContext, onFund, onWithdraw }: HouseViewProps) {
   const explorer = chainId !== null ? CHAINS[chainId]?.explorer : undefined;

   return (
      <div className="house-grid">
         {isOwner && data && (
            <>
               <section className="card">
                  <div className="card-head">
                     <h2>Needs your action</h2>
                     <span className="muted small">Pending bets and expired reveals</span>
                  </div>
                  <BetList bets={needsAction} context={betContext} empty="Nothing to do right now." />
               </section>

               <section className="card">
                  <h2>Bankroll</h2>
                  <BankrollForm
                     label="Fund bankroll"
                     button="Fund"
                     busy={busy}
                     validate={() => null}
                     onSubmit={onFund}
                  />
                  <BankrollForm
                     label="Withdraw from free bankroll"
                     button="Withdraw"
                     busy={busy}
                     max={data.freeBankroll}
                     validate={(amount) =>
                        amount > data.freeBankroll ? `Only ${formatEth(data.freeBankroll)} ETH is free. Locked funds cannot be withdrawn.` : null
                     }
                     onSubmit={onWithdraw}
                  />
               </section>
            </>
         )}
         <section className="card house-stats">
            <h2>Casino</h2>
            <dl className="stats">
               <Stat label="Free bankroll" value={data && `${formatEth(data.freeBankroll)} ETH`} note="Backs new bets" />
               <Stat label="Locked bankroll" value={data && `${formatEth(data.lockedBankroll)} ETH`} note="Reserved for accepted bets" />
               <Stat label="Contract balance" value={data && `${formatEth(data.contractBalance)} ETH`} note="Bankroll, stakes and credits" />
               <Stat label="Bets placed" value={data && String(data.bets.length)} />
               <Stat label="Bet limits" value={data && `${formatEth(data.minBet)} - ${formatEth(data.maxBet)} ETH`} />
               <Stat label="Payout" value={data && `${data.payoutMultiplier}x stake`} note="House edge 1/6" />
               <Stat label="Reveal timeout" value={data && formatDuration(data.revealTimeout)} />
               <Stat label="Owner" value={data && shortAddress(data.owner)} title={data?.owner} />
               <Stat
                  label="Contract"
                  value={
                     address &&
                     (explorer ? (
                        <a href={`${explorer}/address/${address}`} target="_blank" rel="noreferrer">
                           {shortAddress(address)}
                        </a>
                     ) : (
                        shortAddress(address)
                     ))
                  }
                  title={address ?? undefined}
               />
            </dl>
         </section>
      </div>
   );
}

function Stat({ label, value, note, title }: { label: string; value: ReactNode; note?: string; title?: string }) {
   return (
      <div className="stat" title={title}>
         <dt>{label}</dt>
         <dd>{value ?? "-"}</dd>
         {note && <dd className="muted small">{note}</dd>}
      </div>
   );
}

interface BankrollFormProps {
   label: string;
   button: string;
   busy: boolean;
   max?: bigint;
   validate(amount: bigint): string | null;
   onSubmit(amount: bigint): Promise<boolean>;
}

function BankrollForm({ label, button, busy, max, validate, onSubmit }: BankrollFormProps) {
   const [text, setText] = useState("");
   const amount = parseEthInput(text);
   const error = text.trim() && amount === null ? "Enter a valid ETH amount." : amount !== null ? validate(amount) : null;

   const submit = async (event: FormEvent) => {
      event.preventDefault();
      if (amount === null || error) return;
      if (await onSubmit(amount)) setText("");
   };

   return (
      <form className="inline-form" onSubmit={submit}>
         <AmountField
            label={label}
            value={text}
            onChange={setText}
            error={error}
            presets={max !== undefined && max > 0n ? [{ label: "Max", value: formatEth(max, 18) }] : undefined}
         />
         <button type="submit" className="btn btn--primary" disabled={busy || amount === null || !!error}>
            {button}
         </button>
      </form>
   );
}
