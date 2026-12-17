import type { Bet } from "../lib/casino";
import { formatCountdown, formatEth, shortAddress } from "../lib/format";
import { DieFace } from "./DieFace";

export interface BetHandlers {
   onCancel(bet: Bet): void;
   onReveal(bet: Bet): void;
   onAccept(bet: Bet): void;
   onReject(bet: Bet): void;
   onClaim(bet: Bet): void;
   onReplay(bet: Bet): void;
}

interface BetCardProps extends BetHandlers {
   bet: Bet;
   mine: boolean;
   isOwner: boolean;
   hasSecret: boolean;
   payoutMultiplier: bigint;
   chainNow: number;
   busy: boolean;
}

/** One bet: what was bet, where it stands and the buttons the connected account may use on it. */
export function BetCard(props: BetCardProps) {
   const { bet, mine, isOwner, hasSecret, payoutMultiplier, chainNow, busy } = props;
   const secondsLeft = bet.revealDeadline - chainNow;
   const expired = bet.state === "Accepted" && secondsLeft < 0;

   let detail: string;
   switch (bet.state) {
      case "Pending":
         detail = isOwner ? "Waiting for you to accept or reject" : "Waiting for the house to accept";
         break;
      case "Accepted":
         detail = expired ? "Reveal window closed" : `Reveal within ${formatCountdown(secondsLeft)}`;
         break;
      case "Won":
         detail = `Won ${formatEth(bet.stake * payoutMultiplier)} ETH`;
         break;
      case "Lost":
         detail = "Guess did not match";
         break;
      case "Cancelled":
         detail = "Cancelled, stake refunded";
         break;
      case "Rejected":
         detail = "Rejected by the house, stake refunded";
         break;
      case "Forfeited":
         detail = "Not revealed in time";
         break;
      default:
         detail = "";
   }

   const actions = [];
   if (mine && bet.state === "Pending") {
      actions.push(
         <button key="cancel" type="button" className="btn btn--ghost" disabled={busy} onClick={() => props.onCancel(bet)}>
            Cancel
         </button>,
      );
   }
   if (mine && bet.state === "Accepted" && !expired) {
      actions.push(
         hasSecret ? (
            <button key="reveal" type="button" className="btn btn--primary" disabled={busy} onClick={() => props.onReveal(bet)}>
               Reveal and roll
            </button>
         ) : (
            <span key="no-secret" className="muted small">
               Secret not stored in this browser
            </span>
         ),
      );
   }
   if (isOwner && bet.state === "Pending") {
      actions.push(
         <button key="reject" type="button" className="btn btn--ghost" disabled={busy} onClick={() => props.onReject(bet)}>
            Reject
         </button>,
         <button key="accept" type="button" className="btn btn--primary" disabled={busy} onClick={() => props.onAccept(bet)}>
            Accept
         </button>,
      );
   }
   if (isOwner && expired) {
      actions.push(
         <button key="claim" type="button" className="btn btn--primary" disabled={busy} onClick={() => props.onClaim(bet)}>
            Claim timeout
         </button>,
      );
   }
   if ((bet.state === "Won" || bet.state === "Lost") && bet.roll > 0) {
      actions.push(
         <button key="replay" type="button" className="btn btn--ghost" onClick={() => props.onReplay(bet)}>
            Replay roll
         </button>,
      );
   }

   return (
      <article className={`bet-card bet-card--${bet.state.toLowerCase()}`}>
         <div className="bet-main">
            <DieFace value={bet.guess} size="sm" title={`Guess ${bet.guess}`} />
            <div>
               <div className="bet-title">
                  Bet #{bet.id} <span className="muted">on {bet.guess}</span> - {formatEth(bet.stake)} ETH
               </div>
               <div className="muted small">{mine ? "You" : shortAddress(bet.player)}</div>
            </div>
         </div>

         <div className="bet-status">
            <span className={`badge badge--${bet.state.toLowerCase()}`}>{bet.state}</span>
            {bet.roll > 0 && (
               <span className="rolled">
                  rolled <DieFace value={bet.roll} size="sm" />
               </span>
            )}
            <span className="muted small">{detail}</span>
         </div>

         {actions.length > 0 && <div className="bet-actions">{actions}</div>}
      </article>
   );
}
