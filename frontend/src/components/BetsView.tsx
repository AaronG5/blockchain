import { useState } from "react";
import type { Bet } from "../lib/casino";
import { sameAddress } from "../lib/format";
import { BetList, type BetListContext } from "./BetList";

type Filter = "all" | "mine" | "open" | "settled";

const FILTERS: { filter: Filter; label: string }[] = [
   { filter: "all", label: "All" },
   { filter: "mine", label: "Mine" },
   { filter: "open", label: "Open" },
   { filter: "settled", label: "Finished" },
];

function matches(bet: Bet, filter: Filter, account: string | null): boolean {
   switch (filter) {
      case "mine":
         return sameAddress(bet.player, account);
      case "open":
         return bet.state === "Pending" || bet.state === "Accepted";
      case "settled":
         return bet.state !== "Pending" && bet.state !== "Accepted";
      default:
         return true;
   }
}

interface BetsViewProps {
   bets: Bet[];
   context: BetListContext;
}

/** Every bet ever placed, newest first. All of it is public on the blockchain. */
export function BetsView({ bets, context }: BetsViewProps) {
   const [filter, setFilter] = useState<Filter>("all");
   const shown = bets.filter((bet) => matches(bet, filter, context.account));

   return (
      <section className="card">
         <div className="card-head">
            <h2>All bets</h2>
            <div className="segmented" role="group" aria-label="Filter bets">
               {FILTERS.map((option) => (
                  <button
                     key={option.filter}
                     type="button"
                     aria-pressed={filter === option.filter}
                     onClick={() => setFilter(option.filter)}
                  >
                     {option.label} <span className="muted">{bets.filter((bet) => matches(bet, option.filter, context.account)).length}</span>
                  </button>
               ))}
            </div>
         </div>
         <BetList bets={shown} context={context} empty="No bets here yet." />
      </section>
   );
}
