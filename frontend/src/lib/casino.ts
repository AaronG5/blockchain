import { Contract, Interface, solidityPackedKeccak256 } from "ethers";
import type { ContractRunner, Provider, TransactionReceipt } from "ethers";
import { CASINO_ABI } from "../config";
import type { Casino } from "../contracts/generated/Casino";

/** Same order as the Casino.BetState enum in the contract. */
export const BET_STATES = ["None", "Pending", "Accepted", "Cancelled", "Rejected", "Won", "Lost", "Forfeited"] as const;
export type BetState = (typeof BET_STATES)[number];

export interface Bet {
   id: number;
   player: string;
   guess: number;
   roll: number;
   state: BetState;
   stake: bigint;
   commitment: string;
   houseSeed: string;
   revealDeadline: number;
}

export interface CasinoSnapshot {
   owner: string;
   minBet: bigint;
   maxBet: bigint;
   revealTimeout: number;
   payoutMultiplier: bigint;
   freeBankroll: bigint;
   lockedBankroll: bigint;
   contractBalance: bigint;
   myBalance: bigint;
   bets: Bet[];
   /** Seconds the chain clock is ahead of this computer (after time was skipped on a local node). */
   chainTimeOffset: number;
}

export interface SettledBet {
   betId: number;
   roll: number;
   won: boolean;
   payout: bigint;
}

const casinoInterface = new Interface(CASINO_ABI);

/** Bets read per getBets call, so one eth_call stays well inside the node's gas limit. */
const BETS_PER_CALL = 100;

export function casinoAt(address: string, runner: ContractRunner): Casino {
   return new Contract(address, CASINO_ABI, runner) as unknown as Casino;
}

/** Mirrors keccak256(abi.encodePacked(secret, player)) in the contract. Computed locally so the secret never leaves the browser. */
export function commitmentOf(secret: string, player: string): string {
   return solidityPackedKeccak256(["bytes32", "address"], [secret, player]);
}

/** Reads everything the UI shows in one go. Returns null when no contract exists at the address. */
export async function loadCasino(provider: Provider, address: string, account: string | null): Promise<CasinoSnapshot | null> {
   if ((await provider.getCode(address)) === "0x") return null;

   const casino = casinoAt(address, provider);
   const [owner, minBet, maxBet, revealTimeout, payoutMultiplier, freeBankroll, lockedBankroll, betCount, contractBalance, myBalance, block] =
      await Promise.all([
         casino.owner(),
         casino.minBet(),
         casino.maxBet(),
         casino.revealTimeout(),
         casino.PAYOUT_MULTIPLIER(),
         casino.freeBankroll(),
         casino.lockedBankroll(),
         casino.betCount(),
         provider.getBalance(address),
         account ? casino.balances(account) : Promise.resolve(0n),
         provider.getBlock("latest"),
      ]);

   const calls = Math.ceil(Number(betCount) / BETS_PER_CALL);
   const pages = await Promise.all(Array.from({ length: calls }, (_, i) => casino.getBets(i * BETS_PER_CALL, BETS_PER_CALL)));
   const bets = pages.flat().map((bet, id): Bet => ({
      id,
      player: bet.player,
      guess: Number(bet.guess),
      roll: Number(bet.roll),
      state: BET_STATES[Number(bet.state)] ?? "None",
      stake: bet.stake,
      commitment: bet.commitment,
      houseSeed: bet.houseSeed,
      revealDeadline: Number(bet.revealDeadline),
   }));

   const chainTimeOffset = block ? Math.max(0, block.timestamp - Math.floor(Date.now() / 1000)) : 0;

   return {
      owner,
      minBet,
      maxBet,
      revealTimeout: Number(revealTimeout),
      payoutMultiplier,
      freeBankroll,
      lockedBankroll,
      contractBalance,
      myBalance,
      bets,
      chainTimeOffset,
   };
}

/** Finds the BetSettled event in a reveal transaction's receipt. */
export function parseSettled(receipt: TransactionReceipt): SettledBet | null {
   for (const log of receipt.logs) {
      const parsed = casinoInterface.parseLog({ topics: [...log.topics], data: log.data });
      if (parsed?.name === "BetSettled") {
         return {
            betId: Number(parsed.args.betId),
            roll: Number(parsed.args.roll),
            won: parsed.args.won as boolean,
            payout: parsed.args.payout as bigint,
         };
      }
   }
   return null;
}
