// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IHyperCorePrices} from "./IHyperCorePrices.sol";

/// @title Quick Draw
/// @notice A two-player Long versus Short duel on one HyperCore market, refereed by the chain.
///
/// One player challenges a named opponent and picks a side. When the opponent accepts, the
/// contract reads the mark price from HyperCore and starts the clock. After the clock runs
/// out anyone can settle: the contract reads the price again and the side the market moved
/// toward wins. An unchanged price is a draw.
///
/// There is no money in this contract. It holds no tokens, takes no fee and pays nothing.
/// It has no owner and no upgrade path. A duel is a public record of who called a market
/// right, and nothing else.
///
/// What it does not prove. The price source is attested by Elysium's sequencer, not proven
/// by HyperCore. The closing price is the price when settle is called, which can be up to
/// `settleGrace` seconds after the bell, so the caller has some choice of moment. Records
/// are per address, and an address is not a person: two addresses run by one player can
/// trade wins. Treat the tallies as casual, not as a ranking.
contract QuickDraw {
    enum Status {
        None,
        Pending, // challenged, waiting for the opponent
        Live, // accepted, opening price recorded, clock running
        Settled, // closing price recorded, result final
        Cancelled, // withdrawn by the challenger before it was accepted
        Voided // went live but no closing price could be read in time
    }

    enum Outcome {
        None,
        LongWon,
        ShortWon,
        Draw
    }

    struct Duel {
        address challenger;
        address opponent;
        uint32 asset;
        bool challengerLong;
        Status status;
        Outcome outcome;
        uint32 duration; // seconds from acceptance to the bell
        uint64 acceptBy; // unix seconds, the challenge lapses after this
        uint64 startTime; // unix seconds, set on acceptance
        uint64 endTime; // unix seconds, the bell
        uint64 openPrice;
        uint64 openCoreBlock;
        uint64 closePrice;
        uint64 closeCoreBlock;
    }

    struct Record {
        uint32 wins;
        uint32 losses;
        uint32 draws;
    }

    uint32 public constant MIN_DURATION = 30;
    uint32 public constant MAX_DURATION = 1 days;
    uint32 public constant MAX_ACCEPT_WINDOW = 7 days;

    IHyperCorePrices public immutable prices;
    /// @notice How long after the bell a duel can still be settled, in seconds.
    uint32 public immutable settleGrace;
    /// @notice The oldest a price may be when it is read, in milliseconds. 0 turns the check
    ///         off, which is only acceptable for a source that cannot report a timestamp.
    uint64 public immutable maxStalenessMs;

    uint256 public duelCount;
    mapping(uint256 => Duel) private _duels;
    mapping(address => Record) public records;

    event Challenged(
        uint256 indexed id,
        address indexed challenger,
        address indexed opponent,
        uint32 asset,
        bool challengerLong,
        uint32 duration,
        uint64 acceptBy
    );
    event Opened(uint256 indexed id, uint64 openPrice, uint64 openCoreBlock, uint64 startTime, uint64 endTime);
    event Settled(
        uint256 indexed id, Outcome outcome, address indexed winner, address indexed loser, uint64 closePrice, uint64 closeCoreBlock
    );
    event Cancelled(uint256 indexed id);
    event Voided(uint256 indexed id);

    error BadOpponent();
    error BadDuration();
    error BadAcceptBy();
    error WrongStatus(Status actual);
    error NotOpponent();
    error NotChallenger();
    error ChallengeLapsed();
    error TooEarly(uint64 endTime);
    error TooLate(uint64 settleDeadline);
    error NotYetVoidable(uint64 settleDeadline);
    error StalePrice(uint64 coreTimeMs, uint256 nowMs);
    error MissingPriceTime();
    error ZeroPrice();
    error SourceDidNotAdvance(uint64 openCoreBlock, uint64 closeCoreBlock);

    constructor(IHyperCorePrices prices_, uint32 settleGrace_, uint64 maxStalenessMs_) {
        require(address(prices_) != address(0), "prices required");
        require(settleGrace_ > 0, "grace required");
        prices = prices_;
        settleGrace = settleGrace_;
        maxStalenessMs = maxStalenessMs_;
    }

    /// @notice Challenge a named opponent. Reads no price: the clock starts when they accept.
    /// @param opponent the only address that may accept
    /// @param asset the HyperCore perp index
    /// @param challengerLong true if the challenger takes Long, so the opponent gets Short
    /// @param duration seconds from acceptance to the bell
    /// @param acceptBy unix seconds after which the challenge can no longer be accepted
    function challenge(address opponent, uint32 asset, bool challengerLong, uint32 duration, uint64 acceptBy)
        external
        returns (uint256 id)
    {
        if (opponent == address(0) || opponent == msg.sender) revert BadOpponent();
        if (duration < MIN_DURATION || duration > MAX_DURATION) revert BadDuration();
        if (acceptBy <= block.timestamp || acceptBy > block.timestamp + MAX_ACCEPT_WINDOW) revert BadAcceptBy();

        id = ++duelCount;
        Duel storage d = _duels[id];
        d.challenger = msg.sender;
        d.opponent = opponent;
        d.asset = asset;
        d.challengerLong = challengerLong;
        d.status = Status.Pending;
        d.duration = duration;
        d.acceptBy = acceptBy;

        emit Challenged(id, msg.sender, opponent, asset, challengerLong, duration, acceptBy);
    }

    /// @notice Accept a challenge. Reads the opening price and starts the clock.
    /// @dev Reverts with the price source's own error if the price is unavailable, so a duel
    ///      can never open on a missing or stale price. The challenge stays open to retry.
    function accept(uint256 id) external {
        Duel storage d = _duels[id];
        if (d.status != Status.Pending) revert WrongStatus(d.status);
        if (msg.sender != d.opponent) revert NotOpponent();
        if (block.timestamp > d.acceptBy) revert ChallengeLapsed();

        (uint64 price, uint64 coreBlock) = _freshPrice(d.asset);

        d.status = Status.Live;
        d.openPrice = price;
        d.openCoreBlock = coreBlock;
        d.startTime = uint64(block.timestamp);
        d.endTime = uint64(block.timestamp) + d.duration;

        emit Opened(id, price, coreBlock, d.startTime, d.endTime);
    }

    /// @notice Withdraw a challenge that has not been accepted.
    function cancel(uint256 id) external {
        Duel storage d = _duels[id];
        if (d.status != Status.Pending) revert WrongStatus(d.status);
        if (msg.sender != d.challenger) revert NotChallenger();
        d.status = Status.Cancelled;
        emit Cancelled(id);
    }

    /// @notice Settle a duel after the bell. Anyone may call it.
    /// @dev The closing read must come from a later HyperCore block than the opening read.
    ///      If the price source is down the call reverts and can be retried until the grace
    ///      period ends. After that the duel can only be voided.
    function settle(uint256 id) external {
        Duel storage d = _duels[id];
        if (d.status != Status.Live) revert WrongStatus(d.status);
        if (block.timestamp < d.endTime) revert TooEarly(d.endTime);
        uint64 deadline = d.endTime + settleGrace;
        if (block.timestamp > deadline) revert TooLate(deadline);

        (uint64 price, uint64 coreBlock) = _freshPrice(d.asset);
        if (coreBlock <= d.openCoreBlock) revert SourceDidNotAdvance(d.openCoreBlock, coreBlock);

        d.status = Status.Settled;
        d.closePrice = price;
        d.closeCoreBlock = coreBlock;

        address winner;
        address loser;
        if (price == d.openPrice) {
            d.outcome = Outcome.Draw;
            records[d.challenger].draws++;
            records[d.opponent].draws++;
        } else {
            bool longWon = price > d.openPrice;
            d.outcome = longWon ? Outcome.LongWon : Outcome.ShortWon;
            (winner, loser) = longWon == d.challengerLong ? (d.challenger, d.opponent) : (d.opponent, d.challenger);
            records[winner].wins++;
            records[loser].losses++;
        }

        emit Settled(id, d.outcome, winner, loser, price, coreBlock);
    }

    /// @notice Void a live duel that was not settled within the grace period. Anyone may call
    ///         it. A voided duel has no result and changes no record.
    function void(uint256 id) external {
        Duel storage d = _duels[id];
        if (d.status != Status.Live) revert WrongStatus(d.status);
        uint64 deadline = d.endTime + settleGrace;
        if (block.timestamp <= deadline) revert NotYetVoidable(deadline);
        d.status = Status.Voided;
        emit Voided(id);
    }

    function getDuel(uint256 id) external view returns (Duel memory) {
        return _duels[id];
    }

    /// @notice The side an address holds in a duel. Reverts for an address that is not in it
    ///         and for a duel that does not exist.
    function isLong(uint256 id, address player) external view returns (bool) {
        Duel storage d = _duels[id];
        // a duel that does not exist has address(0) on both sides, which must not match
        if (d.status == Status.None) revert WrongStatus(Status.None);
        if (player == d.challenger) return d.challengerLong;
        if (player == d.opponent) return !d.challengerLong;
        revert NotOpponent();
    }

    function _freshPrice(uint32 asset) private view returns (uint64 price, uint64 coreBlock) {
        uint64 coreTimeMs;
        (price, coreBlock, coreTimeMs) = prices.markPrice(asset);
        if (price == 0) revert ZeroPrice();
        if (maxStalenessMs != 0) {
            if (coreTimeMs == 0) revert MissingPriceTime();
            uint256 nowMs = block.timestamp * 1000;
            // too old, or stamped further in the future than the same tolerance allows
            if (nowMs > uint256(coreTimeMs) + maxStalenessMs || uint256(coreTimeMs) > nowMs + maxStalenessMs) {
                revert StalePrice(coreTimeMs, nowMs);
            }
        }
    }
}
