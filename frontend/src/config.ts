import abi from "./contracts/generated/Casino.abi.json";
import addresses from "./contracts/generated/addresses.json";

export const CASINO_ABI = abi;

/** Casino address per chain ID, written by `npm run sync`. */
const CASINO_ADDRESSES: Record<string, string> = addresses;

export interface ChainInfo {
   name: string;
   rpcUrl: string;
   explorer?: string;
}

export const CHAINS: Record<number, ChainInfo> = {
   31337: { name: "Hardhat local", rpcUrl: "http://127.0.0.1:8545" },
   11155111: {
      name: "Sepolia",
      rpcUrl: "https://ethereum-sepolia-rpc.publicnode.com",
      explorer: "https://sepolia.etherscan.io",
   },
};

export const SUPPORTED_CHAIN_IDS = Object.keys(CASINO_ADDRESSES).map(Number);
export const DEFAULT_CHAIN_ID = SUPPORTED_CHAIN_IDS.includes(31337) ? 31337 : (SUPPORTED_CHAIN_IDS[0] ?? 31337);

export function casinoAddress(chainId: number | null): string | null {
   return chainId === null ? null : (CASINO_ADDRESSES[String(chainId)] ?? null);
}

export function chainName(chainId: number): string {
   return CHAINS[chainId]?.name ?? `Chain ${chainId}`;
}
