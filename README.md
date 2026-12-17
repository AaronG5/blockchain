# Decentralised Smart-Contract-Based Casino App

![Player view](docs/player_screen_1.png)  

![Owner view](docs/owner_screen_1.png)  

![Owner view](docs/owner_screen_2.png)

## Description

This project is an implementation of Ethereum smart contracts. The main motivation for the specific domain comes from the lack of transparancy or trust of non-reputable casinos. All of the betting game logic is built within smart contracts, making the algorithm behind the game and the winning odds more transparent. The app only covers a simple game - dice roll, as a proof-of-concept of the model.

The smart contracts are written in Solidity using Hardhat, and the frontend is built with React, TypeScript, and Vite.

## Business model

Dice guessing game: the player guesses 1-6 and stakes ETH. A correct guess pays **5 x stake**, otherwise the house keeps the stake. The roll is fair through **commit-reveal**: the player commits `hash(secret)`, the house adds a random seed, then the player reveals the secret and the contract computes `keccak256(secret, houseSeed, betId) mod 6 + 1`.

### Participants and rights

| Participant | Rights |
|---|---|
| **Owner (house)** | Deploys the contract and sets the bet limits and the reveal timeout. Funds the bankroll. Accepts or rejects pending bets. Claims bets that were not revealed in time. |
| **Player** | Places a bet with a guess, a commitment and a stake. Cancels own bet while it is still pending. Reveals own secret before the deadline. Withdraws own winnings and refunds. |

### Bet states

A bet can have one of 7 states:

1. `Pending`
2. `Accepted`
3. `Cancelled`
4. `Rejected`
5. `Won`
6. `Lost`
7. `Forfeited`

`Cancelled`, `Rejected`, `Won`, `Lost` and `Forfeited` are final: no function accepts a bet in a final state, so a bet can be settled or refunded only once.

### Sequence diagram

![Casino sequence diagram](docs/dcasino.png)

### Step explanation

1. **Setup** - the owner deploys the contract and funds the bankroll (`fundBankroll`).
2. **Bet** - the player calls `placeBet(guess, commitment)` with the stake. The bet is `Pending`.
3. **Cancel / reject** - while `Pending`, the player (`cancelBet`) or the owner (`rejectBet`) can end the bet. The stake is refunded.
4. **Accept** - the owner calls `acceptBet(betId, houseSeed)`. The payout is locked from the bankroll and the reveal deadline starts.
5. **Reveal** - the player calls `revealBet(betId, secret)` before the deadline. `Won` credits 5 x stake, `Lost` adds the stake to the bankroll.
6. **Timeout** - no reveal in time: the owner calls `claimTimeout` and the bet is `Forfeited`.
7. **Withdraw** - players take credited funds with `withdraw`. The owner takes profit with `withdrawBankroll`, limited to the free bankroll.

## Smart contract

[`Casino.sol`](hardhat/contracts/Casino.sol) implements the steps above. Each function checks the caller, the bet state and the input, emits an event on success and reverts with a named error otherwise.

- **Guarantees:** a bet pays out only once, an accepted bet's payout is locked, and the owner can only withdraw the free bankroll.
- **Limitations:** the owner must accept bets manually (the player can cancel otherwise), a lost secret forfeits the bet, and all bet data is public.

## Running locally

Node.js 26.12, Hardhat 3.25, Solidity 0.8.39, ethers 6.17.

```bash
cd hardhat
npm install
npx hardhat test    # 32 tests, all passing
npx hardhat node    # terminal 1: RPC http://127.0.0.1:8545, chain ID 31337
npx hardhat ignition deploy ignition/modules/Casino.ts --network localhost --reset   # terminal 2
```

Initial data: owner is account #0, players are #1 and #2, bets 0.01-1 ETH, 60 s reveal timeout, 20 ETH bankroll.

### DApp

React 19.3, Vite 8.4, ethers 6.17.

```bash
cd frontend
npm install
npm run sync    # copies the ABI, types and deployed address from ../hardhat
npm run dev     # http://localhost:5173
```

`npm run sync` ([`frontend/scripts/sync-contract.ts`](frontend/scripts/sync-contract.ts)) copies the ABI and TypeChain types from the Hardhat build, and the address from `hardhat/ignition/deployments/chain-<id>/deployed_addresses.json`, into `frontend/src/contracts/generated/`. A fresh node always gives the contract the same address, so redeploying after a restart needs no new sync.

MetaMask: add the network (RPC `http://127.0.0.1:8545`, chain ID `31337`, currency ETH) or press *Switch network* in the DApp, then import accounts #0, #1 and #2 with the private keys printed by `npx hardhat node`. After restarting the node, clear MetaMask's activity data (Settings > Advanced) so it forgets the old nonces.

The player's secret is generated in the browser and stored in `localStorage`; only its hash is sent with `placeBet`. The house seed is generated in the owner's browser when accepting.

| GUI action | Who | Contract function |
| --- | --- | --- |
| Place bet | Player | `placeBet(guess, commitment)` + stake |
| Cancel | Player | `cancelBet(betId)` |
| Reveal and roll | Player | `revealBet(betId, secret)` |
| Withdraw (Your balance) | Player | `withdraw()` |
| Accept / Reject | Owner | `acceptBet(betId, houseSeed)` / `rejectBet(betId)` |
| Claim timeout | Owner | `claimTimeout(betId)` |
| Fund / Withdraw (Bankroll) | Owner | `fundBankroll()` / `withdrawBankroll(amount)` |
| Everything displayed | Anyone | read calls (`getBet`, `betCount`, `balances`, `freeBankroll`, ...), no transaction |

## AI Improvement

### Main directions for improvement

- Contract logic
- Test coverage

### Prompt

```
YOUR TASK.
Improve the given primitive blockchain simulation project according to 2 main improvement directions:
- Mining speed
- Test coverage

WORK FLOW.
1. Read the task requirements given @"4 darbas - Ismaniosios sutartys ir DApps - LT (2026).pdf". The current project is past the v0.2 mark, you are helping develop v0.3.
2. Examine the codebase, find places where improvements can be made in terms of contract logic and test coverage.
3. Suggest changes to the codebase based on your findings. For each direction (contract logic and test coverage) provide a list, ordered by improvement effectiveness, of improvement suggestions. Each suggestion should explain what part of the code would get improved, what would be the effect of the improvement and what makes the suggested change an improvement.
4. On my approval, follow through with the suggested changes which I decide on. Each accepted change will be separated by a commit.
```

### Suggested improvements



AI model: Claude Opus 5.5 (high effort)

## Sources

Etherium for Sepolia testnet was obtained from [PoWFaucet](https://sepolia-faucet.pk910.de/)

## AI usage

Claude Opus 5.5 model on High effort was used for test generation, frontend development, code quality control, bug fixes.
