// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

contract Casino {
   enum BetState {
      None, // 0 - bet does not exist
      Pending,
      Accepted,
      Cancelled,
      Rejected,
      Won,
      Lost,
      Forfeited
   }

   // The first five fields share one storage slot (20 + 1 + 1 + 1 + 8 = 31 bytes),
   // so acceptBet sets the deadline in the slot it already writes for the state.
   struct Bet {
      address player;
      uint8 guess;
      uint8 roll;
      BetState state;
      uint64 revealDeadline;
      uint256 stake;
      bytes32 commitment;
      bytes32 houseSeed;
   }

   uint256 public constant PAYOUT_MULTIPLIER = 5;
   uint8 public constant DICE_SIDES = 6;

   address public immutable owner;
   uint256 public immutable minBet;
   uint256 public immutable maxBet;
   uint256 public immutable revealTimeout;

   /// Money that can back new bets or be withdrawn by the owner.
   uint256 public freeBankroll;
   /// Money reserved for payouts of accepted bets.
   uint256 public lockedBankroll;
   uint256 public betCount;

   mapping(uint256 => Bet) private bets;
   /// Winnings and refunds credited to an address, taken out with withdraw().
   mapping(address => uint256) public balances;
   /// Commitments that were already used. A revealed secret is public, so a reused
   /// commitment would let the owner pick a house seed that makes the player lose.
   mapping(bytes32 => bool) public usedCommitments;

   event BankrollFunded(uint256 amount, uint256 freeBankroll);
   event BankrollWithdrawn(uint256 amount, uint256 freeBankroll);
   event BetPlaced(
      uint256 indexed betId,
      address indexed player,
      uint8 guess,
      uint256 stake
   );
   event BetCancelled(uint256 indexed betId, address indexed player);
   event BetRejected(uint256 indexed betId, address indexed player);
   event BetAccepted(
      uint256 indexed betId,
      address indexed player,
      bytes32 houseSeed,
      uint256 revealDeadline
   );
   event BetSettled(
      uint256 indexed betId,
      address indexed player,
      uint8 roll,
      bool won,
      uint256 payout
   );
   event BetForfeited(uint256 indexed betId, address indexed player);
   event Withdrawal(address indexed account, uint256 amount);

   error InvalidConfig();
   error NotOwner();
   error NotBetPlayer();
   error OwnerCannotBet();
   error InvalidGuess();
   error StakeOutOfRange();
   error EmptyValue();
   error CommitmentUsed();
   error InvalidState(BetState current);
   error InvalidAmount();
   error TransferFailed();
   error InsufficientBankroll(uint256 required, uint256 available);
   error RevealDeadlinePassed();
   error RevealDeadlineNotReached();
   error WrongSecret();
   error NothingToWithdraw();

   constructor(uint256 _minBet, uint256 _maxBet, uint256 _revealTimeout) {
      // The timeout limit keeps block.timestamp + revealTimeout far inside uint64
      if (
         _minBet == 0 ||
         _minBet > _maxBet ||
         _revealTimeout == 0 ||
         _revealTimeout > type(uint32).max
      ) revert InvalidConfig();
      owner = msg.sender;
      minBet = _minBet;
      maxBet = _maxBet;
      revealTimeout = _revealTimeout;
   }

   // Is the user the owner of the casino?
   modifier onlyOwner() {
      if (msg.sender != owner) revert NotOwner();
      _;
   }

   // Is the bet currently in it's expected state?
   modifier inState(uint256 betId, BetState expected) {
      BetState current = bets[betId].state;
      if (current != expected) revert InvalidState(current);
      _;
   }

   // <>=== Owner: bankroll ===<>

   function fundBankroll() external payable onlyOwner {
      if (msg.value == 0) revert InvalidAmount();
      freeBankroll += msg.value;
      emit BankrollFunded(msg.value, freeBankroll);
   }

   function withdrawBankroll(uint256 amount) external onlyOwner {
      if (amount == 0 || amount > freeBankroll) revert InvalidAmount();
      freeBankroll -= amount;
      emit BankrollWithdrawn(amount, freeBankroll);
      _send(owner, amount);
   }

   // <>=== Player: betting ===<>

   function placeBet(
      uint8 guess,
      bytes32 commitment // keccak256(abi.encodePacked(secret, playerAddress)), computed off-chain.
   ) external payable returns (uint256 betId) {
      if (msg.sender == owner) revert OwnerCannotBet();
      if (guess == 0 || guess > DICE_SIDES) revert InvalidGuess();
      if (msg.value < minBet || msg.value > maxBet) revert StakeOutOfRange();
      if (commitment == bytes32(0)) revert EmptyValue();
      if (usedCommitments[commitment]) revert CommitmentUsed();
      usedCommitments[commitment] = true;

      betId = betCount++;
      Bet storage bet = bets[betId];
      bet.player = msg.sender;
      bet.guess = guess;
      bet.stake = msg.value;
      bet.commitment = commitment;
      bet.state = BetState.Pending;

      emit BetPlaced(betId, msg.sender, guess, msg.value);
   }

   function cancelBet(uint256 betId) external inState(betId, BetState.Pending) {
      Bet storage bet = bets[betId];
      if (msg.sender != bet.player) revert NotBetPlayer();

      bet.state = BetState.Cancelled;
      balances[bet.player] += bet.stake;
      emit BetCancelled(betId, bet.player);
   }

   // <>=== Owner: reacting to bets ===<>

   function rejectBet(
      uint256 betId
   ) external onlyOwner inState(betId, BetState.Pending) {
      Bet storage bet = bets[betId];
      bet.state = BetState.Rejected;
      balances[bet.player] += bet.stake;
      emit BetRejected(betId, bet.player);
   }

   function acceptBet(
      uint256 betId,
      bytes32 houseSeed
   ) external onlyOwner inState(betId, BetState.Pending) {
      if (houseSeed == bytes32(0)) revert EmptyValue();
      Bet storage bet = bets[betId];

      uint256 toLock = _houseShareOfPayout(bet.stake);
      if (toLock > freeBankroll)
         revert InsufficientBankroll(toLock, freeBankroll);
      freeBankroll -= toLock;
      lockedBankroll += toLock;

      bet.houseSeed = houseSeed;
      bet.revealDeadline = uint64(block.timestamp + revealTimeout);
      bet.state = BetState.Accepted;
      emit BetAccepted(betId, bet.player, houseSeed, bet.revealDeadline);
   }

   // <>=== Settlement ===<>

   function revealBet(
      uint256 betId,
      bytes32 secret
   ) external inState(betId, BetState.Accepted) {
      Bet storage bet = bets[betId];
      if (msg.sender != bet.player) revert NotBetPlayer();
      if (block.timestamp > bet.revealDeadline) revert RevealDeadlinePassed();
      if (keccak256(abi.encodePacked(secret, msg.sender)) != bet.commitment)
         revert WrongSecret();

      uint8 roll = rollDice(secret, bet.houseSeed, betId);
      bet.roll = roll;
      uint256 houseShare = _houseShareOfPayout(bet.stake);
      lockedBankroll -= houseShare;

      uint256 payout = 0;
      if (roll == bet.guess) {
         bet.state = BetState.Won;
         payout = bet.stake + houseShare;
         balances[bet.player] += payout;
      } else {
         bet.state = BetState.Lost;
         freeBankroll += houseShare + bet.stake;
      }
      emit BetSettled(betId, bet.player, roll, payout > 0, payout);
   }

   function claimTimeout(
      uint256 betId
   ) external onlyOwner inState(betId, BetState.Accepted) {
      Bet storage bet = bets[betId];
      if (block.timestamp <= bet.revealDeadline)
         revert RevealDeadlineNotReached();

      bet.state = BetState.Forfeited;
      uint256 houseShare = _houseShareOfPayout(bet.stake);
      lockedBankroll -= houseShare;
      freeBankroll += houseShare + bet.stake;
      emit BetForfeited(betId, bet.player);
   }

   // <>=== Withdrawals ===<>

   function withdraw() external {
      uint256 amount = balances[msg.sender];
      if (amount == 0) revert NothingToWithdraw();
      balances[msg.sender] = 0; // cleared before sending, so it cannot be withdrawn twice
      emit Withdrawal(msg.sender, amount);
      _send(msg.sender, amount);
   }

   // <>=== Views ===<>

   function getBet(uint256 betId) external view returns (Bet memory) {
      return bets[betId];
   }

   // Up to `count` bets starting at id `from`, cut off at betCount.
   // Lets the DApp load many bets in one call instead of one call per bet.
   function getBets(
      uint256 from,
      uint256 count
   ) external view returns (Bet[] memory page) {
      uint256 total = betCount;
      if (from >= total) return new Bet[](0);
      if (count > total - from) count = total - from;
      page = new Bet[](count);
      for (uint256 i = 0; i < count; i++) page[i] = bets[from + i];
   }

   // The dice roll for the given inputs, 1-6. Public so anyone can verify a settled bet.
   function rollDice(
      bytes32 secret,
      bytes32 houseSeed,
      uint256 betId
   ) public pure returns (uint8) {
      return
         uint8(
            uint256(keccak256(abi.encodePacked(secret, houseSeed, betId))) %
               DICE_SIDES
         ) + 1;
   }

   // <>=== Internal ===<>

   function _houseShareOfPayout(uint256 stake) private pure returns (uint256) {
      return stake * (PAYOUT_MULTIPLIER - 1);
   }

   function _send(address to, uint256 amount) private {
      (bool ok, ) = to.call{value: amount}("");
      if (!ok) revert TransferFailed();
   }
}
