import { hexlify, randomBytes } from "ethers";
import type { ContractTransactionReceipt, ContractTransactionResponse } from "ethers";
import { useMemo } from "react";
import { casinoAt, commitmentOf, parseSettled, type Bet, type SettledBet } from "../lib/casino";
import { formatEth } from "../lib/format";
import { loadSecret, newSecret, saveSecret, type SecretScope } from "../lib/secrets";
import type { Wallet } from "./useWallet";

/** Sends one transaction and waits for it. Resolves to the receipt, or null when it failed. */
export type Execute = (
   label: string,
   send: () => Promise<ContractTransactionResponse>,
) => Promise<ContractTransactionReceipt | null>;

export interface CasinoActions {
   secretScope: SecretScope | null;
   placeBet(guess: number, stake: bigint): Promise<boolean>;
   cancelBet(bet: Bet): Promise<boolean>;
   revealBet(bet: Bet): Promise<SettledBet | null>;
   withdraw(): Promise<boolean>;
   acceptBet(bet: Bet): Promise<boolean>;
   rejectBet(bet: Bet): Promise<boolean>;
   claimTimeout(bet: Bet): Promise<boolean>;
   fundBankroll(amount: bigint): Promise<boolean>;
   withdrawBankroll(amount: bigint): Promise<boolean>;
}

/** One function per contract action. Each signs with the active MetaMask account. */
export function useActions(wallet: Wallet, address: string | null, execute: Execute): CasinoActions {
   const { provider, account, chainId } = wallet;

   return useMemo(() => {
      const secretScope = account && address && chainId !== null ? { chainId, contract: address, player: account } : null;

      const signed = async () => {
         if (!provider || !address || !account) throw new Error("Connect your wallet first.");
         return casinoAt(address, await provider.getSigner(account));
      };

      const run = async (label: string, send: () => Promise<ContractTransactionResponse>) =>
         (await execute(label, send)) !== null;

      return {
         secretScope,

         async placeBet(guess, stake) {
            if (!secretScope || !account) return false;
            const secret = newSecret();
            const commitment = commitmentOf(secret, account);
            // Saved before sending, so the secret survives even if the tab closes while the transaction is pending
            saveSecret(secretScope, commitment, secret);
            return run(`Bet ${formatEth(stake)} ETH on ${guess}`, async () =>
               (await signed()).placeBet(guess, commitment, { value: stake }),
            );
         },

         cancelBet: (bet) => run(`Cancel bet #${bet.id}`, async () => (await signed()).cancelBet(bet.id)),

         async revealBet(bet) {
            const secret = secretScope ? loadSecret(secretScope, bet.commitment) : null;
            if (!secret) return null;
            const receipt = await execute(`Reveal bet #${bet.id}`, async () => (await signed()).revealBet(bet.id, secret));
            return receipt ? parseSettled(receipt) : null;
         },

         withdraw: () => run("Withdraw winnings", async () => (await signed()).withdraw()),

         acceptBet: (bet) =>
            run(`Accept bet #${bet.id}`, async () => (await signed()).acceptBet(bet.id, hexlify(randomBytes(32)))),

         rejectBet: (bet) => run(`Reject bet #${bet.id}`, async () => (await signed()).rejectBet(bet.id)),

         claimTimeout: (bet) => run(`Claim bet #${bet.id}`, async () => (await signed()).claimTimeout(bet.id)),

         fundBankroll: (amount) =>
            run(`Fund bankroll with ${formatEth(amount)} ETH`, async () => (await signed()).fundBankroll({ value: amount })),

         withdrawBankroll: (amount) =>
            run(`Withdraw ${formatEth(amount)} ETH from bankroll`, async () => (await signed()).withdrawBankroll(amount)),
      };
   }, [provider, account, chainId, address, execute]);
}
