import { Interface, isError } from "ethers";
import { CASINO_ABI } from "../config";
import { BET_STATES } from "./casino";
import { formatEth } from "./format";

const casinoInterface = new Interface(CASINO_ABI);

interface ContractError {
   name: string;
   args: readonly unknown[];
}

/** A readable explanation for each custom error of the Casino contract. */
const CONTRACT_ERRORS: Record<string, (args: readonly unknown[]) => string> = {
   NotOwner: () => "Only the house (the contract owner) can do this.",
   NotBetPlayer: () => "Only the player who placed this bet can do this.",
   OwnerCannotBet: () => "The house cannot bet against itself. Switch to a player account.",
   InvalidGuess: () => "Pick a number from 1 to 6.",
   StakeOutOfRange: () => "The stake is outside the casino's bet limits.",
   EmptyValue: () => "A required random value was empty. Please try again.",
   CommitmentUsed: () => "This secret was already used for another bet. Please place the bet again.",
   InvalidState: ([state]) => {
      const name = BET_STATES[Number(state)] ?? "None";
      return name === "None"
         ? "This bet does not exist."
         : `This bet is already ${name.toLowerCase()}, so this action is no longer possible.`;
   },
   InsufficientBankroll: ([required, available]) =>
      `The free bankroll (${formatEth(available as bigint)} ETH) cannot cover this bet (${formatEth(required as bigint)} ETH needed). Fund the bankroll or reject the bet.`,
   RevealDeadlinePassed: () => "The reveal deadline has passed. The house can now claim this bet.",
   RevealDeadlineNotReached: () => "The player still has time to reveal this bet.",
   WrongSecret: () => "The secret stored in this browser does not match this bet.",
   InvalidAmount: () => "Invalid amount. Only the free bankroll can be withdrawn.",
   NothingToWithdraw: () => "There is nothing to withdraw.",
   TransferFailed: () => "The ETH transfer failed.",
   InvalidConfig: () => "Invalid casino configuration.",
};

function errorCode(err: unknown): unknown {
   const e = err as { code?: unknown; info?: { error?: { code?: unknown } }; error?: { code?: unknown } };
   return e?.info?.error?.code ?? e?.error?.code ?? e?.code;
}

/** Looks through the error and its nested causes for ABI-encoded revert data ("0x" + 4-byte selector + ...). */
function findRevertData(value: unknown, depth = 0): string | null {
   if (depth > 6 || value === null || typeof value !== "object") return null;
   const data = (value as { data?: unknown }).data;
   if (typeof data === "string" && /^0x[0-9a-fA-F]{8}/.test(data)) return data;
   for (const nested of Object.values(value)) {
      const found = findRevertData(nested, depth + 1);
      if (found) return found;
   }
   return null;
}

function decodeContractError(err: unknown): ContractError | null {
   // ethers decodes it itself when the call went through a Contract with the ABI...
   const revert = (err as { revert?: ContractError | null }).revert;
   if (revert?.name) return revert;
   // ...but not always for gas estimation through MetaMask, so decode the raw data with the Casino ABI
   const data = findRevertData(err);
   if (!data) return null;
   try {
      const parsed = casinoInterface.parseError(data);
      return parsed ? { name: parsed.name, args: parsed.args } : null;
   } catch {
      return null;
   }
}

/**
 * Every message in the error and its nested causes, outermost first. MetaMask reports most
 * failures as "Internal JSON-RPC error" and puts the real reason in a nested error.
 */
function allMessages(value: unknown, depth = 0, found: string[] = []): string[] {
   if (depth > 6 || value === null || typeof value !== "object") return found;
   const { message, shortMessage } = value as { message?: unknown; shortMessage?: unknown };
   for (const text of [shortMessage, message]) if (typeof text === "string" && !found.includes(text)) found.push(text);
   for (const nested of Object.values(value)) allMessages(nested, depth + 1, found);
   return found;
}

// Wrappers that ethers and MetaMask put around the real reason
const GENERIC_MESSAGES = ["internal json-rpc error", "could not coalesce error", "unknown error", "missing revert data"];

/** True when the user closed or rejected the MetaMask prompt. */
export function isUserRejection(err: unknown): boolean {
   return isError(err, "ACTION_REJECTED") || errorCode(err) === 4001;
}

/** Turns any wallet, network or contract error into one sentence a user can act on. */
export function describeError(err: unknown): string {
   if (isUserRejection(err)) return "You rejected the request in MetaMask.";

   const contractError = decodeContractError(err);
   if (contractError) {
      const explain = CONTRACT_ERRORS[contractError.name];
      return explain ? explain(contractError.args) : `The contract rejected the transaction (${contractError.name}).`;
   }

   const messages = allMessages(err);
   const mentions = (text: string) => messages.some((message) => message.toLowerCase().includes(text));

   if (isError(err, "INSUFFICIENT_FUNDS") || mentions("insufficient funds")) {
      return "Your account does not have enough ETH for this amount plus the gas fee.";
   }
   if (mentions("nonce") || mentions("invalid block tag")) {
      return "MetaMask still remembers the chain from before the node restart. In MetaMask open Settings > Advanced > Clear activity tab data, then try again.";
   }
   if (errorCode(err) === -32002) return "MetaMask already has a request waiting. Open MetaMask to continue.";
   if (isError(err, "NETWORK_ERROR") || mentions("failed to fetch") || mentions("econnrefused")) {
      return "Cannot reach the blockchain node. Check that `npx hardhat node` is running.";
   }

   // Otherwise show the most specific reason the wallet or node gave. ethers labels every failed
   // gas estimate as CALL_EXCEPTION, so that label alone does not mean the contract rejected it.
   const specific = messages.filter((message) => !GENERIC_MESSAGES.some((generic) => message.toLowerCase().startsWith(generic)));
   if (specific.length) return specific.at(-1)!;
   if (isError(err, "CALL_EXCEPTION")) return "The contract rejected the transaction.";
   return messages[0] ?? "Something went wrong.";
}
