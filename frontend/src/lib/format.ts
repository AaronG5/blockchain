import { formatEther, parseEther } from "ethers";

/** Wei as ETH with at most `maxDecimals` decimals, without trailing zeros. */
export function formatEth(wei: bigint, maxDecimals = 4): string {
   const [whole, fraction = ""] = formatEther(wei).split(".");
   const trimmed = fraction.slice(0, maxDecimals).replace(/0+$/, "");
   return trimmed ? `${whole}.${trimmed}` : whole;
}

/** Parses user input like "0.05" to wei, or null when it is not a valid positive amount. */
export function parseEthInput(text: string): bigint | null {
   const value = text.trim().replace(",", ".");
   if (!/^\d*\.?\d+$|^\d+\.$/.test(value)) return null;
   try {
      const wei = parseEther(value);
      return wei > 0n ? wei : null;
   } catch {
      return null;
   }
}

export function shortAddress(address: string): string {
   return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export function sameAddress(a?: string | null, b?: string | null): boolean {
   return !!a && !!b && a.toLowerCase() === b.toLowerCase();
}

/** 75 -> "1:15", 3600 -> "60:00" */
export function formatCountdown(seconds: number): string {
   const safe = Math.max(0, Math.floor(seconds));
   return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}

/** 600 -> "10 min", 45 -> "45 s" */
export function formatDuration(seconds: number): string {
   if (seconds % 3600 === 0) return `${seconds / 3600} h`;
   if (seconds % 60 === 0) return `${seconds / 60} min`;
   return `${seconds} s`;
}
