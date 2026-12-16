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

   struct Bet {
      address player;
      uint8 guess;
      uint8 roll;
      BetState state;
      uint256 stake;
      bytes32 commitment;
      bytes32 houseSeed;
      uint256 revealDeadline;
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
   mapping(address => uint256) public balances;
}
