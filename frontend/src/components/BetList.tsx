import type { Bet } from "../lib/casino";
import { sameAddress } from "../lib/format";
import { BetCard, type BetHandlers } from "./BetCard";

/** What every bet card needs to know about the viewer, shared by all lists. */
export interface BetListContext extends BetHandlers {
   account: string | null;
   isOwner: boolean;
   payoutMultiplier: bigint;
   chainNow: number;
   busy: boolean;
   hasSecret(bet: Bet): boolean;
}

interface BetListProps {
   bets: Bet[];
   context: BetListContext;
   empty: string;
}

export function BetList({ bets, context, empty }: BetListProps) {
   if (bets.length === 0) return <p className="empty">{empty}</p>;
   return (
      <div className="bet-list">
         {bets.map((bet) => (
            <BetCard
               key={bet.id}
               bet={bet}
               mine={sameAddress(bet.player, context.account)}
               isOwner={context.isOwner}
               hasSecret={context.hasSecret(bet)}
               payoutMultiplier={context.payoutMultiplier}
               chainNow={context.chainNow}
               busy={context.busy}
               onCancel={context.onCancel}
               onReveal={context.onReveal}
               onAccept={context.onAccept}
               onReject={context.onReject}
               onClaim={context.onClaim}
               onReplay={context.onReplay}
            />
         ))}
      </div>
   );
}
