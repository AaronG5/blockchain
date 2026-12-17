# Decentralised Smart-Contract-Based Casino App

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

Initial data: owner is account #0, players are #1 and #2, bets 0.01-1 ETH, 600 s reveal timeout, 20 ETH bankroll.

## Sources

Etherium for Sepolia testnet was obtained from [PoWFaucet](https://sepolia-faucet.pk910.de/)
