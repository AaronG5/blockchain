import { expect } from "chai";
import { network } from "hardhat";
import { id, parseEther, solidityPackedKeccak256 } from "ethers";

const { ethers, networkHelpers } = await network.create();

const MIN_BET = parseEther("0.01");
const MAX_BET = parseEther("1");
const REVEAL_TIMEOUT = 60n;
const BANKROLL = parseEther("10");
const STAKE = parseEther("0.1");
const HOUSE_SHARE = STAKE * 4n; // locked from the bankroll when a bet is accepted
const PAYOUT = STAKE * 5n;

const SECRET = id("player secret");
const HOUSE_SEED = id("house seed");

// Same numbering as the Casino.BetState enum
const State = { None: 0n, Pending: 1n, Accepted: 2n, Cancelled: 3n, Rejected: 4n, Won: 5n, Lost: 6n, Forfeited: 7n };

// Mirrors keccak256(abi.encodePacked(secret, player)) in the contract
function commitmentOf(secret: string, player: string): string {
   return solidityPackedKeccak256(["bytes32", "address"], [secret, player]);
}

// Mirrors Casino.rollDice, so tests can pick a winning or losing guess in advance
function rollOf(secret: string, houseSeed: string, betId: bigint): number {
   const hash = solidityPackedKeccak256(["bytes32", "bytes32", "uint256"], [secret, houseSeed, betId]);
   return Number(BigInt(hash) % 6n) + 1;
}

const WINNING_GUESS = rollOf(SECRET, HOUSE_SEED, 0n);
const LOSING_GUESS = (WINNING_GUESS % 6) + 1;

async function deployCasino() {
   const [owner, player, other] = await ethers.getSigners();
   const casino = await ethers.deployContract("Casino", [MIN_BET, MAX_BET, REVEAL_TIMEOUT]);
   await casino.fundBankroll({ value: BANKROLL });
   return { casino, owner, player, other };
}

// Deploys and has the player place bet 0 with the given guess
async function deployWithPendingBet(guess: number) {
   const fixture = await deployCasino();
   const { casino, player } = fixture;
   await casino.connect(player).placeBet(guess, commitmentOf(SECRET, player.address), { value: STAKE });
   return fixture;
}

async function pendingWinningBet() {
   return deployWithPendingBet(WINNING_GUESS);
}

async function pendingLosingBet() {
   return deployWithPendingBet(LOSING_GUESS);
}

async function acceptedWinningBet() {
   const fixture = await pendingWinningBet();
   await fixture.casino.acceptBet(0n, HOUSE_SEED);
   return fixture;
}

async function acceptedLosingBet() {
   const fixture = await pendingLosingBet();
   await fixture.casino.acceptBet(0n, HOUSE_SEED);
   return fixture;
}

type CasinoContract = Awaited<ReturnType<typeof deployCasino>>["casino"];

// Every wei the contract holds must be accounted for: free bankroll + locked bankroll
// + stakes of bets that are still open + amounts credited to accounts.
// The locked bankroll must also be exactly the house share of the accepted bets.
async function expectAccountingHolds(casino: CasinoContract) {
   const signers = await ethers.getSigners();
   const [held, free, locked, bets, credited] = await Promise.all([
      ethers.provider.getBalance(await casino.getAddress()),
      casino.freeBankroll(),
      casino.lockedBankroll(),
      casino.betCount().then((count) => casino.getBets(0n, count)),
      Promise.all(signers.map((signer) => casino.balances(signer.address))),
   ]);
   const openStakes = bets
      .filter((bet) => bet.state === State.Pending || bet.state === State.Accepted)
      .reduce((sum, bet) => sum + bet.stake, 0n);
   const acceptedStakes = bets.filter((bet) => bet.state === State.Accepted).reduce((sum, bet) => sum + bet.stake, 0n);
   const totalCredited = credited.reduce((sum, amount) => sum + amount, 0n);

   expect(held).to.equal(free + locked + openStakes + totalCredited, "contract ETH does not match its accounting");
   expect(locked).to.equal(acceptedStakes * 4n, "locked bankroll does not match the accepted bets");
}

// The casino of the fixture the running test loaded
let current: CasinoContract | undefined;

async function load<T extends { casino: CasinoContract }>(fixture: () => Promise<T>): Promise<T> {
   const loaded = await networkHelpers.loadFixture(fixture);
   current = loaded.casino;
   return loaded;
}

// Like it(), but after the test body also checks the accounting of the casino the test loaded.
// A failure is reported for that test only, while a failing afterEach hook would skip all later tests.
function test(title: string, body: () => Promise<void>) {
   it(title, async function () {
      current = undefined;
      await body();
      if (current) await expectAccountingHolds(current);
   });
}

describe("Casino", function () {
   describe("Deployment", function () {
      test("stores the owner, the limits and the funded bankroll", async function () {
         const { casino, owner } = await load(deployCasino);
         expect(await casino.owner()).to.equal(owner.address);
         expect(await casino.minBet()).to.equal(MIN_BET);
         expect(await casino.maxBet()).to.equal(MAX_BET);
         expect(await casino.revealTimeout()).to.equal(REVEAL_TIMEOUT);
         expect(await casino.freeBankroll()).to.equal(BANKROLL);
         expect(await casino.lockedBankroll()).to.equal(0n);
      });

      test("rejects an invalid configuration", async function () {
         const factory = await ethers.getContractFactory("Casino");
         await expect(factory.deploy(0n, MAX_BET, REVEAL_TIMEOUT)).to.be.revertedWithCustomError(factory, "InvalidConfig");
         await expect(factory.deploy(MAX_BET, MIN_BET, REVEAL_TIMEOUT)).to.be.revertedWithCustomError(factory, "InvalidConfig");
         await expect(factory.deploy(MIN_BET, MAX_BET, 0n)).to.be.revertedWithCustomError(factory, "InvalidConfig");
         await expect(factory.deploy(MIN_BET, MAX_BET, 2n ** 32n)).to.be.revertedWithCustomError(factory, "InvalidConfig");
      });

      test("only lets the owner fund the bankroll", async function () {
         const { casino, other } = await load(deployCasino);
         await expect(casino.connect(other).fundBankroll({ value: STAKE })).to.be.revertedWithCustomError(casino, "NotOwner");
      });
   });

   describe("Main flow", function () {
      test("player wins: place, accept, reveal, withdraw 5 x stake", async function () {
         const { casino, player } = await load(deployCasino);
         const commitment = commitmentOf(SECRET, player.address);

         await expect(casino.connect(player).placeBet(WINNING_GUESS, commitment, { value: STAKE }))
            .to.emit(casino, "BetPlaced")
            .withArgs(0n, player.address, WINNING_GUESS, STAKE);
         expect((await casino.getBet(0n)).state).to.equal(State.Pending);
         await expectAccountingHolds(casino);

         await expect(casino.acceptBet(0n, HOUSE_SEED)).to.emit(casino, "BetAccepted");
         const accepted = await casino.getBet(0n);
         expect(accepted.state).to.equal(State.Accepted);
         expect(accepted.revealDeadline).to.equal(BigInt(await networkHelpers.time.latest()) + REVEAL_TIMEOUT);
         expect(await casino.lockedBankroll()).to.equal(HOUSE_SHARE);
         expect(await casino.freeBankroll()).to.equal(BANKROLL - HOUSE_SHARE);
         await expectAccountingHolds(casino);

         await expect(casino.connect(player).revealBet(0n, SECRET))
            .to.emit(casino, "BetSettled")
            .withArgs(0n, player.address, WINNING_GUESS, true, PAYOUT);
         await expectAccountingHolds(casino);

         const bet = await casino.getBet(0n);
         expect(bet.state).to.equal(State.Won);
         expect(bet.roll).to.equal(WINNING_GUESS);
         expect(await casino.lockedBankroll()).to.equal(0n);
         expect(await casino.balances(player.address)).to.equal(PAYOUT);

         await expect(casino.connect(player).withdraw()).to.changeEtherBalances(ethers, [player, casino], [PAYOUT, -PAYOUT]);
         expect(await casino.balances(player.address)).to.equal(0n);
      });

      test("player loses: the stake goes to the bankroll and nothing is credited", async function () {
         const { casino, player } = await load(acceptedLosingBet);

         await expect(casino.connect(player).revealBet(0n, SECRET))
            .to.emit(casino, "BetSettled")
            .withArgs(0n, player.address, WINNING_GUESS, false, 0n);

         expect((await casino.getBet(0n)).state).to.equal(State.Lost);
         expect(await casino.balances(player.address)).to.equal(0n);
         expect(await casino.lockedBankroll()).to.equal(0n);
         expect(await casino.freeBankroll()).to.equal(BANKROLL + STAKE);
      });

      test("the contract roll matches the off-chain calculation", async function () {
         const { casino } = await load(deployCasino);
         expect(await casino.rollDice(SECRET, HOUSE_SEED, 0n)).to.equal(WINNING_GUESS);
      });
   });

   describe("Placing bets", function () {
      test("rejects guesses outside 1-6", async function () {
         const { casino, player } = await load(deployCasino);
         const commitment = commitmentOf(SECRET, player.address);
         await expect(casino.connect(player).placeBet(0, commitment, { value: STAKE })).to.be.revertedWithCustomError(casino, "InvalidGuess");
         await expect(casino.connect(player).placeBet(7, commitment, { value: STAKE })).to.be.revertedWithCustomError(casino, "InvalidGuess");
      });

      test("rejects stakes outside the limits", async function () {
         const { casino, player } = await load(deployCasino);
         const commitment = commitmentOf(SECRET, player.address);
         await expect(casino.connect(player).placeBet(1, commitment, { value: MIN_BET - 1n })).to.be.revertedWithCustomError(casino, "StakeOutOfRange");
         await expect(casino.connect(player).placeBet(1, commitment, { value: MAX_BET + 1n })).to.be.revertedWithCustomError(casino, "StakeOutOfRange");
      });

      test("rejects an empty commitment", async function () {
         const { casino, player } = await load(deployCasino);
         await expect(casino.connect(player).placeBet(1, ethers.ZeroHash, { value: STAKE })).to.be.revertedWithCustomError(casino, "EmptyValue");
      });

      test("does not let the owner bet against the house", async function () {
         const { casino, owner } = await load(deployCasino);
         await expect(casino.placeBet(1, commitmentOf(SECRET, owner.address), { value: STAKE })).to.be.revertedWithCustomError(casino, "OwnerCannotBet");
      });

      test("rejects a commitment that was already used", async function () {
         const { casino, player } = await load(acceptedWinningBet);
         await casino.connect(player).revealBet(0n, SECRET); // the secret is now public on the chain
         await expect(casino.connect(player).placeBet(WINNING_GUESS, commitmentOf(SECRET, player.address), { value: STAKE }))
            .to.be.revertedWithCustomError(casino, "CommitmentUsed");
         expect(await casino.betCount()).to.equal(1n);
      });

      test("a reused secret would let the owner pick a losing house seed", async function () {
         const { casino } = await load(deployCasino);
         // Knowing SECRET, the owner tries seeds until bet 1 does not roll the player's guess
         let tries = 0;
         let seed = "";
         do {
            tries++;
            seed = id(`seed ${tries}`);
         } while (rollOf(SECRET, seed, 1n) === WINNING_GUESS);
         expect(tries).to.be.lessThan(10);
         expect(await casino.rollDice(SECRET, seed, 1n)).to.not.equal(WINNING_GUESS);
      });

      test("a rejected bet leaves no trace", async function () {
         const { casino, player } = await load(deployCasino);
         await expect(casino.connect(player).placeBet(9, commitmentOf(SECRET, player.address), { value: STAKE })).to.revert(ethers);
         expect(await casino.betCount()).to.equal(0n);
         expect((await casino.getBet(0n)).state).to.equal(State.None);
         expect(await ethers.provider.getBalance(await casino.getAddress())).to.equal(BANKROLL);
      });
   });

   describe("Cancelling and rejecting", function () {
      test("player cancels a pending bet and gets the stake back", async function () {
         const { casino, player } = await load(pendingWinningBet);
         await expect(casino.connect(player).cancelBet(0n)).to.emit(casino, "BetCancelled").withArgs(0n, player.address);
         expect((await casino.getBet(0n)).state).to.equal(State.Cancelled);
         await expect(casino.connect(player).withdraw()).to.changeEtherBalance(ethers, player, STAKE);
      });

      test("another account cannot cancel the player's bet", async function () {
         const { casino, other } = await load(pendingWinningBet);
         await expect(casino.connect(other).cancelBet(0n)).to.be.revertedWithCustomError(casino, "NotBetPlayer");
      });

      test("a bet cannot be cancelled after the house accepted it", async function () {
         const { casino, player } = await load(acceptedWinningBet);
         await expect(casino.connect(player).cancelBet(0n))
            .to.be.revertedWithCustomError(casino, "InvalidState")
            .withArgs(State.Accepted);
         expect(await casino.balances(player.address)).to.equal(0n);
      });

      test("owner rejects a pending bet and the player gets the stake back", async function () {
         const { casino, player } = await load(pendingWinningBet);
         await expect(casino.rejectBet(0n)).to.emit(casino, "BetRejected").withArgs(0n, player.address);
         expect((await casino.getBet(0n)).state).to.equal(State.Rejected);
         expect(await casino.balances(player.address)).to.equal(STAKE);
      });

      test("only the owner can accept or reject", async function () {
         const { casino, player } = await load(pendingWinningBet);
         await expect(casino.connect(player).acceptBet(0n, HOUSE_SEED)).to.be.revertedWithCustomError(casino, "NotOwner");
         await expect(casino.connect(player).rejectBet(0n)).to.be.revertedWithCustomError(casino, "NotOwner");
      });

      test("a cancelled bet cannot be cancelled again or accepted", async function () {
         const { casino, player } = await load(pendingWinningBet);
         await casino.connect(player).cancelBet(0n);
         await expect(casino.connect(player).cancelBet(0n)).to.be.revertedWithCustomError(casino, "InvalidState").withArgs(State.Cancelled);
         await expect(casino.acceptBet(0n, HOUSE_SEED)).to.be.revertedWithCustomError(casino, "InvalidState").withArgs(State.Cancelled);
         expect(await casino.balances(player.address)).to.equal(STAKE);
      });

      test("a bet that does not exist cannot be accepted", async function () {
         const { casino } = await load(deployCasino);
         await expect(casino.acceptBet(5n, HOUSE_SEED)).to.be.revertedWithCustomError(casino, "InvalidState").withArgs(State.None);
      });
   });

   describe("Accepting", function () {
      test("rejects an empty house seed", async function () {
         const { casino } = await load(pendingWinningBet);
         await expect(casino.acceptBet(0n, ethers.ZeroHash)).to.be.revertedWithCustomError(casino, "EmptyValue");
      });

      test("cannot accept a bet the free bankroll cannot cover", async function () {
         const { casino } = await load(pendingWinningBet);
         const leftover = HOUSE_SHARE - 1n;
         await casino.withdrawBankroll(BANKROLL - leftover);
         await expect(casino.acceptBet(0n, HOUSE_SEED))
            .to.be.revertedWithCustomError(casino, "InsufficientBankroll")
            .withArgs(HOUSE_SHARE, leftover);
         expect((await casino.getBet(0n)).state).to.equal(State.Pending);
      });
   });

   describe("Revealing and timeout", function () {
      test("rejects a wrong secret", async function () {
         const { casino, player } = await load(acceptedWinningBet);
         await expect(casino.connect(player).revealBet(0n, id("wrong"))).to.be.revertedWithCustomError(casino, "WrongSecret");
         expect((await casino.getBet(0n)).state).to.equal(State.Accepted);
      });

      test("another account cannot reveal, even with the right secret", async function () {
         const { casino, other } = await load(acceptedWinningBet);
         await expect(casino.connect(other).revealBet(0n, SECRET)).to.be.revertedWithCustomError(casino, "NotBetPlayer");
      });

      test("cannot reveal before the house accepted", async function () {
         const { casino, player } = await load(pendingWinningBet);
         await expect(casino.connect(player).revealBet(0n, SECRET)).to.be.revertedWithCustomError(casino, "InvalidState").withArgs(State.Pending);
      });

      test("cannot reveal twice, so the payout is credited once", async function () {
         const { casino, player } = await load(acceptedWinningBet);
         await casino.connect(player).revealBet(0n, SECRET);
         await expect(casino.connect(player).revealBet(0n, SECRET)).to.be.revertedWithCustomError(casino, "InvalidState").withArgs(State.Won);
         expect(await casino.balances(player.address)).to.equal(PAYOUT);
      });

      test("cannot reveal after the deadline", async function () {
         const { casino, player } = await load(acceptedWinningBet);
         await networkHelpers.time.increase(REVEAL_TIMEOUT + 1n);
         await expect(casino.connect(player).revealBet(0n, SECRET)).to.be.revertedWithCustomError(casino, "RevealDeadlinePassed");
      });

      test("owner cannot claim a timeout before the deadline", async function () {
         const { casino } = await load(acceptedWinningBet);
         await expect(casino.claimTimeout(0n)).to.be.revertedWithCustomError(casino, "RevealDeadlineNotReached");
      });

      test("owner claims an unrevealed bet after the deadline", async function () {
         const { casino, player } = await load(acceptedWinningBet);
         await networkHelpers.time.increase(REVEAL_TIMEOUT + 1n);
         await expect(casino.claimTimeout(0n)).to.emit(casino, "BetForfeited").withArgs(0n, player.address);
         expect((await casino.getBet(0n)).state).to.equal(State.Forfeited);
         expect(await casino.lockedBankroll()).to.equal(0n);
         expect(await casino.freeBankroll()).to.equal(BANKROLL + STAKE);
         expect(await casino.balances(player.address)).to.equal(0n);
      });

      test("only the owner can claim a timeout", async function () {
         const { casino, player } = await load(acceptedWinningBet);
         await networkHelpers.time.increase(REVEAL_TIMEOUT + 1n);
         await expect(casino.connect(player).claimTimeout(0n)).to.be.revertedWithCustomError(casino, "NotOwner");
      });
   });

   describe("Several players", function () {
      test("bets of two players in different states do not affect each other", async function () {
         const { casino, player, other } = await load(deployCasino);
         const secretA = id("player A secret");
         const secretB = id("player B secret");
         const stakes = [STAKE, STAKE * 2n, MIN_BET, MAX_BET]; // different stakes, so wrong sums show up
         const share = (betId: number) => stakes[betId] * 4n;
         const state = async (betId: number) => (await casino.getBet(betId)).state;

         // Bet 0: player A, will win. Bet 1: player B, will lose. Bet 2: player A, cancelled. Bet 3: player B, times out.
         const win0 = rollOf(secretA, HOUSE_SEED, 0n);
         const lose1 = (rollOf(secretB, HOUSE_SEED, 1n) % 6) + 1;
         await casino.connect(player).placeBet(win0, commitmentOf(secretA, player.address), { value: stakes[0] });
         await casino.connect(other).placeBet(lose1, commitmentOf(secretB, other.address), { value: stakes[1] });
         await casino.connect(player).placeBet(1, commitmentOf(id("player A second"), player.address), { value: stakes[2] });
         await casino.connect(other).placeBet(1, commitmentOf(id("player B second"), other.address), { value: stakes[3] });
         await expectAccountingHolds(casino);

         // Player B cannot copy player A's commitment
         await expect(casino.connect(other).placeBet(win0, commitmentOf(secretA, player.address), { value: STAKE }))
            .to.be.revertedWithCustomError(casino, "CommitmentUsed");

         for (const betId of [0n, 1n, 3n]) await casino.acceptBet(betId, HOUSE_SEED);
         expect(await casino.lockedBankroll()).to.equal(share(0) + share(1) + share(3));
         expect(await casino.freeBankroll()).to.equal(BANKROLL - share(0) - share(1) - share(3));
         await expectAccountingHolds(casino);

         // Each bet can only be cancelled or revealed by its own player, with that player's secret
         await expect(casino.connect(other).cancelBet(2n)).to.be.revertedWithCustomError(casino, "NotBetPlayer");
         await expect(casino.connect(other).revealBet(0n, secretA)).to.be.revertedWithCustomError(casino, "NotBetPlayer");
         await expect(casino.connect(other).revealBet(1n, secretA)).to.be.revertedWithCustomError(casino, "WrongSecret");
         await expect(casino.connect(player).revealBet(1n, secretB)).to.be.revertedWithCustomError(casino, "NotBetPlayer");

         await casino.connect(player).cancelBet(2n);
         await casino.connect(player).revealBet(0n, secretA);
         expect(await state(0)).to.equal(State.Won);
         expect(await state(1)).to.equal(State.Accepted);
         expect(await state(3)).to.equal(State.Accepted);
         expect(await casino.lockedBankroll()).to.equal(share(1) + share(3));
         await expectAccountingHolds(casino);

         await casino.connect(other).revealBet(1n, secretB);
         expect(await state(1)).to.equal(State.Lost);
         await networkHelpers.time.increase(REVEAL_TIMEOUT + 1n);
         await casino.claimTimeout(3n);
         await expect(casino.claimTimeout(0n)).to.be.revertedWithCustomError(casino, "InvalidState").withArgs(State.Won);

         expect(await state(2)).to.equal(State.Cancelled);
         expect(await state(3)).to.equal(State.Forfeited);
         expect(await casino.lockedBankroll()).to.equal(0n);
         expect(await casino.freeBankroll()).to.equal(BANKROLL - share(0) + stakes[1] + stakes[3]);
         expect(await casino.balances(player.address)).to.equal(stakes[0] * 5n + stakes[2]);
         expect(await casino.balances(other.address)).to.equal(0n);

         await expect(casino.connect(player).withdraw()).to.changeEtherBalance(ethers, player, stakes[0] * 5n + stakes[2]);
         await expect(casino.connect(other).withdraw()).to.be.revertedWithCustomError(casino, "NothingToWithdraw");
      });
   });

   describe("Accounting", function () {
      async function snapshot(casino: CasinoContract) {
         const signers = await ethers.getSigners();
         return {
            held: await ethers.provider.getBalance(await casino.getAddress()),
            free: await casino.freeBankroll(),
            locked: await casino.lockedBankroll(),
            bets: await casino.getBets(0n, await casino.betCount()),
            balances: await Promise.all(signers.map((signer) => casino.balances(signer.address))),
         };
      }

      test("rejected actions do not change the bets or the accounting", async function () {
         const { casino, player, other } = await load(acceptedWinningBet);
         await casino.connect(other).placeBet(2, commitmentOf(id("other"), other.address), { value: STAKE }); // bet 1 stays pending
         const before = await snapshot(casino);

         await expect(casino.connect(player).revealBet(0n, id("wrong"))).to.revert(ethers);
         await expect(casino.connect(other).revealBet(0n, SECRET)).to.revert(ethers);
         await expect(casino.connect(player).cancelBet(0n)).to.revert(ethers);
         await expect(casino.connect(player).cancelBet(1n)).to.revert(ethers);
         await expect(casino.claimTimeout(0n)).to.revert(ethers);
         await expect(casino.connect(other).acceptBet(1n, HOUSE_SEED)).to.revert(ethers);
         await expect(casino.withdrawBankroll(BANKROLL)).to.revert(ethers);
         await expect(casino.connect(player).withdraw()).to.revert(ethers);
         await expect(casino.connect(player).placeBet(1, commitmentOf(SECRET, player.address), { value: STAKE })).to.revert(ethers);

         expect(await snapshot(casino)).to.deep.equal(before);
      });
   });

   describe("Withdrawals", function () {
      test("player cannot withdraw twice", async function () {
         const { casino, player } = await load(acceptedWinningBet);
         await casino.connect(player).revealBet(0n, SECRET);
         await casino.connect(player).withdraw();
         await expect(casino.connect(player).withdraw()).to.be.revertedWithCustomError(casino, "NothingToWithdraw");
      });

      test("owner cannot withdraw the bankroll locked for an accepted bet", async function () {
         const { casino, owner } = await load(acceptedWinningBet);
         await expect(casino.withdrawBankroll(BANKROLL)).to.be.revertedWithCustomError(casino, "InvalidAmount");
         await expect(casino.withdrawBankroll(BANKROLL - HOUSE_SHARE)).to.changeEtherBalance(ethers, owner, BANKROLL - HOUSE_SHARE);
         expect(await casino.freeBankroll()).to.equal(0n);
         expect(await casino.lockedBankroll()).to.equal(HOUSE_SHARE);
      });

      test("only the owner can withdraw the bankroll", async function () {
         const { casino, other } = await load(deployCasino);
         await expect(casino.connect(other).withdrawBankroll(1n)).to.be.revertedWithCustomError(casino, "NotOwner");
      });

      test("rejects plain ETH transfers that bypass the bankroll accounting", async function () {
         const { casino, other } = await load(deployCasino);
         await expect(other.sendTransaction({ to: await casino.getAddress(), value: STAKE })).to.revert(ethers);
      });
   });

   describe("Reading bets", function () {
      async function threeBets() {
         const fixture = await deployCasino();
         const { casino, player, other } = fixture;
         await casino.connect(player).placeBet(1, commitmentOf(id("a"), player.address), { value: STAKE });
         await casino.connect(other).placeBet(2, commitmentOf(id("b"), other.address), { value: MIN_BET });
         await casino.connect(player).placeBet(3, commitmentOf(id("c"), player.address), { value: MAX_BET });
         return fixture;
      }

      test("getBets returns the same bets as getBet, in order", async function () {
         const { casino } = await load(threeBets);
         const page = await casino.getBets(0n, 10n);
         expect(page.length).to.equal(3);
         for (let betId = 0; betId < 3; betId++) {
            expect(page[betId]).to.deep.equal(await casino.getBet(betId));
         }
      });

      test("getBets returns a part of the list and stops at betCount", async function () {
         const { casino, other } = await load(threeBets);
         const middle = await casino.getBets(1n, 1n);
         expect(middle.length).to.equal(1);
         expect(middle[0].player).to.equal(other.address);
         expect(middle[0].guess).to.equal(2n);
         expect((await casino.getBets(1n, ethers.MaxUint256)).length).to.equal(2);
         expect((await casino.getBets(3n, 5n)).length).to.equal(0);
         expect((await casino.getBets(0n, 0n)).length).to.equal(0);
      });
   });
});
