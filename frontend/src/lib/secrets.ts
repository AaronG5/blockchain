import { hexlify, randomBytes } from "ethers";

// The player's secret is kept only in this browser's localStorage. It is looked up by the bet's
// commitment, which the contract stores, so it can be saved before the bet ID is known.

export interface SecretScope {
   chainId: number;
   contract: string;
   player: string;
}

function storageKey(scope: SecretScope, commitment: string): string {
   return ["dRoll", "secret", scope.chainId, scope.contract, scope.player, commitment].join(":").toLowerCase();
}

/** 32 random bytes from the browser's cryptographic random generator. */
export function newSecret(): string {
   return hexlify(randomBytes(32));
}

export function saveSecret(scope: SecretScope, commitment: string, secret: string): void {
   localStorage.setItem(storageKey(scope, commitment), secret);
}

export function loadSecret(scope: SecretScope, commitment: string): string | null {
   try {
      return localStorage.getItem(storageKey(scope, commitment));
   } catch {
      return null;
   }
}
