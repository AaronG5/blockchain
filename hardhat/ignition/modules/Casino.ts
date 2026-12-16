import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";
import { parseEther } from "ethers";

// Deploys the casino from the first account (the owner) and funds its bankroll
// Every value can be overridden with --parameters, e.g. for Sepolia.
export default buildModule("CasinoModule", (m) => {
   const minBet = m.getParameter("minBet", parseEther("0.01"));
   const maxBet = m.getParameter("maxBet", parseEther("1"));
   const revealTimeout = m.getParameter("revealTimeout", 60n); // seconds
   const initialBankroll = m.getParameter("initialBankroll", parseEther("20"));

   const casino = m.contract("Casino", [minBet, maxBet, revealTimeout]);
   m.call(casino, "fundBankroll", [], { value: initialBankroll });

   return { casino };
});
