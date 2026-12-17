// Copies the Casino ABI, its TypeChain types and the deployed addresses from ../hardhat
// into src/contracts/generated, so the frontend always matches the latest build and deployment.
// Run after `npx hardhat build` and after every deployment: npm run sync
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const frontendDir = join(import.meta.dirname, "..");
const hardhatDir = join(frontendDir, "..", "hardhat");
const outDir = join(frontendDir, "src", "contracts", "generated");
const deploymentKey = "CasinoModule#Casino";

function readJson(path: string): unknown {
   return JSON.parse(readFileSync(path, "utf8"));
}

function writeJson(path: string, value: unknown): void {
   writeFileSync(path, JSON.stringify(value, null, 3) + "\n");
}

const artifactPath = join(hardhatDir, "artifacts", "contracts", "Casino.sol", "Casino.json");
const typesDir = join(hardhatDir, "types", "ethers-contracts");
if (!existsSync(artifactPath) || !existsSync(join(typesDir, "Casino.ts"))) {
   console.error("Casino build output not found. Run `npx hardhat build` in ../hardhat first.");
   process.exit(1);
}

mkdirSync(outDir, { recursive: true });

// ABI and TypeChain types
const artifact = readJson(artifactPath) as { abi: unknown };
writeJson(join(outDir, "Casino.abi.json"), artifact.abi);
copyFileSync(join(typesDir, "Casino.ts"), join(outDir, "Casino.ts"));
copyFileSync(join(typesDir, "common.ts"), join(outDir, "common.ts"));

// Addresses: keep known ones (e.g. Sepolia) and overwrite them with every deployment found
const addressesPath = join(outDir, "addresses.json");
const addresses = (existsSync(addressesPath) ? readJson(addressesPath) : {}) as Record<string, string>;
const deploymentsDir = join(hardhatDir, "ignition", "deployments");
if (existsSync(deploymentsDir)) {
   for (const entry of readdirSync(deploymentsDir)) {
      const match = /^chain-(\d+)$/.exec(entry);
      const file = join(deploymentsDir, entry, "deployed_addresses.json");
      if (!match || !existsSync(file)) continue;
      const deployed = readJson(file) as Record<string, string>;
      if (deployed[deploymentKey]) addresses[match[1]] = deployed[deploymentKey];
   }
}
writeJson(addressesPath, addresses);

console.log("Synced Casino ABI and types. Addresses:", addresses);
