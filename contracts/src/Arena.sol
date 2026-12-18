// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IScoreSource} from "./IScoreSource.sol";
import {Clans} from "./Clans.sol";

interface IERC20 {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// @notice Staked trading matches scored on each player's real Hyperliquid account.
///
/// One primitive covers every format:
///  - duel:        FFA, 2 players, winner takes the pot
///  - room:        FFA, up to 32 players, winner takes the pot or a top-N split
///  - tournament:  FFA with a longer window and a payout table such as 60/30/10
///  - clan war:    TEAM, two clans, the side with the better average PnL splits the pot
///
/// Every player stakes the same amount. Results come from an IScoreSource.
/// Payouts are pull-based: settle() credits balances, claim() pays them.
contract Arena {
    enum Mode {
        FFA,
        TEAM
    }

    enum State {
        Open, // created; joinable until startTs, then live until endTs
        Settled,
        Voided
    }

    struct Match {
        address creator;
        Mode mode;
        State state;
        uint8 maxPlayers; // FFA: total; TEAM: per side
        uint64 startTs;
        uint64 endTs;
        uint96 stake; // per player, in stake token units
        uint16 feeBps; // fixed at creation
        IScoreSource source; // fixed at creation
        uint256 clanA; // TEAM only, side 0
        uint256 clanB; // TEAM only, side 1
        uint16[] payoutBps; // FFA only: share of the prize for rank 1, 2, ...; sums to 10_000
    }

    uint256 public constant MAX_PLAYERS = 32;
    uint256 public constant MAX_FEE_BPS = 500;
    uint64 public constant MIN_DURATION = 60;
    uint64 public constant MAX_DURATION = 30 days;
    uint64 public constant VOID_GRACE = 1 days; // after endTs, anyone can void an unscored match

    IERC20 public immutable token;
    Clans public immutable clans;

    address public owner;
    address public treasury;
    IScoreSource public scoreSource;
    uint16 public feeBps;

    uint256 public matchCount;
    mapping(uint256 => Match) private _matches;
    mapping(uint256 => address[]) private _players;
    mapping(uint256 => mapping(address => uint8)) public sideOf; // 0 = not in, 1 = side A, 2 = side B (FFA uses 1)
    mapping(uint256 => uint256[2]) private _sideCount;
    mapping(address => uint256) public claimable;

    uint256 public constant MAX_SPONSORS = 8;
    address public prizeVault; // receives prizeShareBps of every fee
    uint16 public prizeShareBps;
    mapping(uint256 => uint256) public bonusOf; // sponsor money added to a match's prize
    mapping(uint256 => mapping(address => uint256)) public sponsored;
    mapping(uint256 => address[]) private _sponsors;

    event MatchCreated(
        uint256 indexed matchId,
        address indexed creator,
        Mode mode,
        uint96 stake,
        uint64 startTs,
        uint64 endTs,
        uint8 maxPlayers,
        uint256 clanA,
        uint256 clanB,
        uint16[] payoutBps
    );
    event Joined(uint256 indexed matchId, address indexed player, uint8 side);
    event Left(uint256 indexed matchId, address indexed player);
    event Settled(uint256 indexed matchId, address[] ranked, int256[] pnlBps, uint256 prize, uint256 fee);
    event TeamSettled(uint256 indexed matchId, uint8 winningSide, int256 avgA, int256 avgB, uint256 prize, uint256 fee);
    event Voided(uint256 indexed matchId, string reason);
    event Credited(uint256 indexed matchId, address indexed player, uint256 amount);
    event Claimed(address indexed player, uint256 amount);
    event Sponsored(uint256 indexed matchId, address indexed sponsor, uint256 amount);
    event PrizeVaultSet(address indexed vault, uint16 shareBps);
    event FeeSet(uint16 feeBps);
    event TreasurySet(address indexed treasury);
    event ScoreSourceSet(address indexed source);
    event OwnerSet(address indexed owner);

    error NotOwner();
    error BadParams();
    error NoSuchMatch();
    error NotOpen();
    error AlreadyStarted();
    error NotOver();
    error AlreadyJoined();
    error NotJoined();
    error Full();
    error WrongClan();
    error ScoresNotFinal();
    error TooEarlyToVoid();
    error NothingToClaim();
    error TransferFailed();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    constructor(IERC20 token_, Clans clans_, IScoreSource source_, address treasury_, uint16 feeBps_) {
        if (feeBps_ > MAX_FEE_BPS || treasury_ == address(0)) revert BadParams();
        token = token_;
        clans = clans_;
        scoreSource = source_;
        treasury = treasury_;
        feeBps = feeBps_;
        owner = msg.sender;
    }

    // ---------------------------------------------------------------- create

    /// @notice Create a free-for-all match (duel, room or tournament).
    /// @param payoutBps prize share per rank, best first; must sum to 10_000. Use [10000] for winner takes all.
    function createFFA(uint96 stake, uint64 startTs, uint64 duration, uint8 maxPlayers, uint16[] calldata payoutBps)
        external
        returns (uint256 matchId)
    {
        if (maxPlayers < 2 || maxPlayers > MAX_PLAYERS) revert BadParams();
        if (payoutBps.length == 0 || payoutBps.length > maxPlayers) revert BadParams();
        uint256 sum;
        for (uint256 i = 0; i < payoutBps.length; i++) {
            sum += payoutBps[i];
        }
        if (sum != 10_000) revert BadParams();
        matchId = _create(Mode.FFA, stake, startTs, duration, maxPlayers, 0, 0);
        _matches[matchId].payoutBps = payoutBps;
        emit MatchCreated(matchId, msg.sender, Mode.FFA, stake, startTs, startTs + duration, maxPlayers, 0, 0, payoutBps);
    }

    /// @notice Create a clan war. Only members of each clan can take that clan's side.
    /// @param perSide max players per side
    function createClanWar(uint96 stake, uint64 startTs, uint64 duration, uint8 perSide, uint256 clanA, uint256 clanB)
        external
        returns (uint256 matchId)
    {
        if (perSide < 1 || uint256(perSide) * 2 > MAX_PLAYERS) revert BadParams();
        if (clanA == 0 || clanB == 0 || clanA == clanB) revert BadParams();
        if (clanA > clans.clanCount() || clanB > clans.clanCount()) revert BadParams();
        matchId = _create(Mode.TEAM, stake, startTs, duration, perSide, clanA, clanB);
        emit MatchCreated(
            matchId, msg.sender, Mode.TEAM, stake, startTs, startTs + duration, perSide, clanA, clanB, new uint16[](0)
        );
    }

    function _create(Mode mode, uint96 stake, uint64 startTs, uint64 duration, uint8 maxPlayers, uint256 a, uint256 b)
        private
        returns (uint256 matchId)
    {
        if (stake == 0) revert BadParams();
        if (startTs <= block.timestamp) revert BadParams();
        if (duration < MIN_DURATION || duration > MAX_DURATION) revert BadParams();
        matchId = ++matchCount;
        Match storage m = _matches[matchId];
        m.creator = msg.sender;
        m.mode = mode;
        m.maxPlayers = maxPlayers;
        m.startTs = startTs;
        m.endTs = startTs + duration;
        m.stake = stake;
        m.feeBps = feeBps;
        m.source = scoreSource;
        m.clanA = a;
        m.clanB = b;
    }

    // ------------------------------------------------------------ join/leave

    /// @notice Stake and enter. For a clan war your side is picked from your clan.
    function join(uint256 matchId) external {
        Match storage m = _get(matchId);
        if (m.state != State.Open) revert NotOpen();
        if (block.timestamp >= m.startTs) revert AlreadyStarted();
        if (sideOf[matchId][msg.sender] != 0) revert AlreadyJoined();

        uint8 side = 1;
        if (m.mode == Mode.TEAM) {
            uint256 c = clans.clanOf(msg.sender);
            if (c == m.clanA) side = 1;
            else if (c == m.clanB) side = 2;
            else revert WrongClan();
            if (_sideCount[matchId][side - 1] >= m.maxPlayers) revert Full();
        } else {
            if (_players[matchId].length >= m.maxPlayers) revert Full();
        }

        sideOf[matchId][msg.sender] = side;
        _sideCount[matchId][side - 1] += 1;
        _players[matchId].push(msg.sender);
        if (!token.transferFrom(msg.sender, address(this), m.stake)) revert TransferFailed();
        emit Joined(matchId, msg.sender, side);
    }

    /// @notice Back out before the match starts and get the stake back.
    function leave(uint256 matchId) external {
        Match storage m = _get(matchId);
        if (m.state != State.Open) revert NotOpen();
        if (block.timestamp >= m.startTs) revert AlreadyStarted();
        uint8 side = sideOf[matchId][msg.sender];
        if (side == 0) revert NotJoined();

        sideOf[matchId][msg.sender] = 0;
        _sideCount[matchId][side - 1] -= 1;
        address[] storage ps = _players[matchId];
        for (uint256 i = 0; i < ps.length; i++) {
            if (ps[i] == msg.sender) {
                ps[i] = ps[ps.length - 1];
                ps.pop();
                break;
            }
        }
        if (!token.transfer(msg.sender, m.stake)) revert TransferFailed();
        emit Left(matchId, msg.sender);
    }

    // --------------------------------------------------------------- sponsor

    /// @notice Add prize money to a match. No fee is taken on it. Refunded if the match is voided or drawn.
    function sponsor(uint256 matchId, uint256 amount) external {
        Match storage m = _get(matchId);
        if (m.state != State.Open) revert NotOpen();
        if (block.timestamp >= m.endTs || amount == 0) revert BadParams();
        if (sponsored[matchId][msg.sender] == 0) {
            if (_sponsors[matchId].length >= MAX_SPONSORS) revert Full();
            _sponsors[matchId].push(msg.sender);
        }
        sponsored[matchId][msg.sender] += amount;
        bonusOf[matchId] += amount;
        if (!token.transferFrom(msg.sender, address(this), amount)) revert TransferFailed();
        emit Sponsored(matchId, msg.sender, amount);
    }

    // ---------------------------------------------------------------- settle

    /// @notice Anyone can settle once the window is over and every score is final.
    /// A match that never filled (one player, or an empty side) is voided and refunded.
    function settle(uint256 matchId) external {
        Match storage m = _get(matchId);
        if (m.state != State.Open) revert NotOpen();
        if (block.timestamp < m.endTs) revert NotOver();

        address[] memory ps = _players[matchId];
        uint256 n = ps.length;
        bool underfilled = m.mode == Mode.FFA
            ? n < 2
            : (_sideCount[matchId][0] == 0 || _sideCount[matchId][1] == 0);
        if (underfilled) {
            _void(matchId, m, "not enough players");
            return;
        }

        int256[] memory scores = new int256[](n);
        for (uint256 i = 0; i < n; i++) {
            (int256 s, bool isFinal) = m.source.scoreOf(ps[i], m.startTs, m.endTs);
            if (!isFinal) revert ScoresNotFinal();
            scores[i] = s;
        }

        uint256 pot = uint256(m.stake) * n;
        uint256 fee = (pot * m.feeBps) / 10_000;
        uint256 prize = pot - fee + bonusOf[matchId];

        if (m.mode == Mode.FFA) {
            _settleFFA(matchId, m, ps, scores, prize, fee);
        } else {
            _settleTeam(matchId, m, ps, scores, prize, fee);
        }
    }

    function _settleFFA(
        uint256 matchId,
        Match storage m,
        address[] memory ps,
        int256[] memory scores,
        uint256 prize,
        uint256 fee
    ) private {
        uint256 n = ps.length;
        // Insertion sort, best first. Stable, so on equal PnL the earlier joiner ranks higher.
        for (uint256 i = 1; i < n; i++) {
            address p = ps[i];
            int256 s = scores[i];
            uint256 j = i;
            while (j > 0 && scores[j - 1] < s) {
                ps[j] = ps[j - 1];
                scores[j] = scores[j - 1];
                j--;
            }
            ps[j] = p;
            scores[j] = s;
        }

        m.state = State.Settled;
        uint256 slots = m.payoutBps.length < n ? m.payoutBps.length : n;
        uint256 paid;
        // Ranks 2.. first; rank 1 takes the remainder, including shares of ranks nobody filled.
        for (uint256 i = 1; i < slots; i++) {
            uint256 amt = (prize * m.payoutBps[i]) / 10_000;
            paid += amt;
            _credit(matchId, ps[i], amt);
        }
        _credit(matchId, ps[0], prize - paid);
        _creditFee(matchId, fee);
        emit Settled(matchId, ps, scores, prize, fee);
    }

    function _settleTeam(
        uint256 matchId,
        Match storage m,
        address[] memory ps,
        int256[] memory scores,
        uint256 prize,
        uint256 fee
    ) private {
        int256 sumA;
        int256 sumB;
        for (uint256 i = 0; i < ps.length; i++) {
            if (sideOf[matchId][ps[i]] == 1) sumA += scores[i];
            else sumB += scores[i];
        }
        int256 nA = int256(_sideCount[matchId][0]);
        int256 nB = int256(_sideCount[matchId][1]);
        // Compare averages without dividing: sumA/nA vs sumB/nB.
        int256 diff = sumA * nB - sumB * nA;

        if (diff == 0) {
            // Draw: stakes and sponsor money go back, no fee.
            _void(matchId, m, "draw");
            m.state = State.Settled;
            clans.recordResult(m.clanA, 2);
            clans.recordResult(m.clanB, 2);
            emit TeamSettled(matchId, 0, sumA / nA, sumB / nB, 0, 0);
            return;
        }

        uint8 winner = diff > 0 ? 1 : 2;
        uint256 each = prize / uint256(winner == 1 ? nA : nB);
        uint256 paid;
        m.state = State.Settled;
        for (uint256 i = 0; i < ps.length; i++) {
            if (sideOf[matchId][ps[i]] == winner) {
                _credit(matchId, ps[i], each);
                paid += each;
            }
        }
        // Rounding dust goes with the fee.
        _creditFee(matchId, fee + (prize - paid));
        clans.recordResult(m.clanA, winner == 1 ? 1 : 0);
        clans.recordResult(m.clanB, winner == 2 ? 1 : 0);
        emit TeamSettled(matchId, winner, sumA / nA, sumB / nB, prize, fee);
    }

    /// @notice If scores never turn final, anyone can void the match a day after it ends. Full refunds.
    function voidStale(uint256 matchId) external {
        Match storage m = _get(matchId);
        if (m.state != State.Open) revert NotOpen();
        if (block.timestamp < m.endTs + VOID_GRACE) revert TooEarlyToVoid();
        _void(matchId, m, "scores never finalized");
    }

    function _void(uint256 matchId, Match storage m, string memory reason) private {
        m.state = State.Voided;
        address[] storage ps = _players[matchId];
        for (uint256 i = 0; i < ps.length; i++) {
            _credit(matchId, ps[i], m.stake);
        }
        address[] storage sp = _sponsors[matchId];
        for (uint256 i = 0; i < sp.length; i++) {
            _credit(matchId, sp[i], sponsored[matchId][sp[i]]);
        }
        emit Voided(matchId, reason);
    }

    /// @dev Splits a fee between the prize vault (funds future tournaments) and the treasury.
    function _creditFee(uint256 matchId, uint256 fee) private {
        uint256 toVault = prizeVault == address(0) ? 0 : (fee * prizeShareBps) / 10_000;
        _credit(matchId, prizeVault, toVault);
        _credit(matchId, treasury, fee - toVault);
    }

    function _credit(uint256 matchId, address to, uint256 amount) private {
        if (amount == 0) return;
        claimable[to] += amount;
        emit Credited(matchId, to, amount);
    }

    function claim() external {
        uint256 amount = claimable[msg.sender];
        if (amount == 0) revert NothingToClaim();
        claimable[msg.sender] = 0;
        if (!token.transfer(msg.sender, amount)) revert TransferFailed();
        emit Claimed(msg.sender, amount);
    }

    // ----------------------------------------------------------------- views

    function getMatch(uint256 matchId) external view returns (Match memory) {
        return _get(matchId);
    }

    function playersOf(uint256 matchId) external view returns (address[] memory) {
        return _players[matchId];
    }

    function sideCounts(uint256 matchId) external view returns (uint256 a, uint256 b) {
        return (_sideCount[matchId][0], _sideCount[matchId][1]);
    }

    function _get(uint256 matchId) private view returns (Match storage m) {
        m = _matches[matchId];
        if (m.creator == address(0)) revert NoSuchMatch();
    }

    // ----------------------------------------------------------------- admin

    function setFee(uint16 feeBps_) external onlyOwner {
        if (feeBps_ > MAX_FEE_BPS) revert BadParams();
        feeBps = feeBps_;
        emit FeeSet(feeBps_);
    }

    function setPrizeVault(address vault, uint16 shareBps) external onlyOwner {
        if (shareBps > 10_000) revert BadParams();
        prizeVault = vault;
        prizeShareBps = shareBps;
        emit PrizeVaultSet(vault, shareBps);
    }

    function setTreasury(address treasury_) external onlyOwner {
        if (treasury_ == address(0)) revert BadParams();
        treasury = treasury_;
        emit TreasurySet(treasury_);
    }

    /// @dev Used to move from the keeper-scored source to the precompile-scored one. Only affects new matches.
    function setScoreSource(IScoreSource source_) external onlyOwner {
        scoreSource = source_;
        emit ScoreSourceSet(address(source_));
    }

    function setOwner(address owner_) external onlyOwner {
        owner = owner_;
        emit OwnerSet(owner_);
    }
}
