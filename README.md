# Decentralised Smart-Contract-Based Casino App

## Description

This project is an implementation of Ethereum smart contracts. The main motivation for the specific domain comes from the lack of transparancy or trust of non-reputable casinos. All of the betting game logic is built within smart contracts, making the algorithm behind the game and the winning odds more transparent. The app only covers a simple game - dice roll, as a proof-of-concept of the model.

The smart contracts are written in Solidity using Hardhat, and the frontend is built with React, TypeScript, and Vite.

## Business model

A dice guessing game. The player guesses a number from 1 to 6 and stakes ETH. If the roll matches the guess, the player receives **5 x stake** (the stake included). The house keeps the stake otherwise. A fair payout would be 6 x stake, so the house edge is 1/6 (about 16.7 %).

Neither side can be trusted to produce the roll alone, so the roll is computed by the contract from two random values using a **commit-reveal** scheme:

- the player commits to a secret by sending only its hash when placing the bet;
- the house adds its own random seed when accepting the bet, already knowing the player is bound to the hash;
- the player reveals the secret, and the contract computes `roll = keccak256(secret, houseSeed, betId) mod 6 + 1`.

The house cannot pick a losing seed because it does not know the player's secret. The player cannot change the secret after seeing the house seed because it must match the committed hash. The only option left to a losing player is not to reveal, which forfeits the bet after a deadline.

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

1. **Setup.** The owner deploys the contract and sends ETH to the bankroll with `fundBankroll`. Bets can only be accepted while the free bankroll can cover their payout.
2. **Placing a bet.** The player's DApp generates a random 32 byte secret and stores it in the browser. The player calls `placeBet` with the guess, the hash of the secret together with the player's address, and the stake as the transaction value. The contract checks the stake is within the limits and the guess is 1-6, stores the bet as `Pending` and emits `BetPlaced`.
3. **Before the house reacts** the bet can end in two ways, both refunding the stake in full:
   - the player calls `cancelBet` (for example because the house is not responding), the state becomes `Cancelled`;
   - the owner calls `rejectBet` (for example because the bankroll is too small), the state becomes `Rejected`.
4. **Accepting.** The owner calls `acceptBet` with a random house seed. The contract checks the free bankroll covers the winning payout, moves that amount from free to locked, sets the reveal deadline (now + reveal timeout) and marks the bet `Accepted`. From here on the bet can no longer be cancelled.
5. **Revealing.** The player calls `revealBet` with the secret. The contract checks the caller is the bettor, the deadline has not passed and the secret matches the commitment. It computes the roll and settles the bet:
   - roll equals guess: `Won`, 5 x stake is credited to the player;
   - roll differs: `Lost`, the stake is added to the bankroll.

   In both cases the lock is released and `BetSettled` is emitted.
6. **Timeout.** If the player does not reveal before the deadline (for example after seeing the roll would lose, or after losing the secret), the owner calls `claimTimeout`. The bet becomes `Forfeited` and the stake joins the bankroll.
7. **Withdrawals.** Winnings and refunds are not sent automatically; they are credited to the player's balance inside the contract, and the player takes them out with `withdraw`. The balance is set to 0 before the transfer, so the same funds cannot be withdrawn twice. The owner withdraws profit with `withdrawBankroll`, limited to the free bankroll, so the ETH backing accepted bets and the players' credited balances can never be taken.

## Sources

Etherium for Sepolia testnet was obtained from [PoWFaucet](https://sepolia-faucet.pk910.de/)