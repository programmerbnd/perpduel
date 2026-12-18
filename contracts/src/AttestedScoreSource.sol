// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IScoreSource} from "./IScoreSource.sol";

/// @notice Keeper-posted scores with a short veto window.
/// Trust: the scorer computes PnL from Hyperliquid's public API, and a guardian can
/// strike a wrong score before it turns final. This is reproducible, not trustless.
/// It exists because Elysium's HyperCore read precompile is not live yet.
contract AttestedScoreSource is IScoreSource {
    struct Score {
        int256 pnlBps;
        uint64 postedAt;
    }

    int256 public constant MIN_BPS = -10_000; // cannot lose more than 100% of starting equity
    int256 public constant MAX_BPS = 10_000_000; // sanity cap: +100,000%

    address public owner;
    address public guardian;
    uint64 public liveness; // seconds a score can be vetoed before it is final
    mapping(address => bool) public isScorer;
    mapping(bytes32 => Score) private _scores;

    event ScorePosted(address indexed account, uint64 startTs, uint64 endTs, int256 pnlBps, address scorer);
    event ScoreVetoed(address indexed account, uint64 startTs, uint64 endTs);
    event ScorerSet(address indexed scorer, bool allowed);
    event GuardianSet(address indexed guardian);
    event LivenessSet(uint64 liveness);
    event OwnerSet(address indexed owner);

    error NotOwner();
    error NotScorer();
    error NotGuardian();
    error WindowNotOver();
    error AlreadyPosted();
    error OutOfRange();
    error NothingToVeto();
    error AlreadyFinal();
    error BadLiveness();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    constructor(address guardian_, uint64 liveness_) {
        if (liveness_ > 1 days) revert BadLiveness();
        owner = msg.sender;
        guardian = guardian_;
        liveness = liveness_;
        emit OwnerSet(msg.sender);
        emit GuardianSet(guardian_);
        emit LivenessSet(liveness_);
    }

    function key(address account, uint64 startTs, uint64 endTs) public pure returns (bytes32) {
        return keccak256(abi.encode(account, startTs, endTs));
    }

    function post(address account, uint64 startTs, uint64 endTs, int256 pnlBps) public {
        if (!isScorer[msg.sender]) revert NotScorer();
        if (block.timestamp < endTs) revert WindowNotOver();
        if (pnlBps < MIN_BPS || pnlBps > MAX_BPS) revert OutOfRange();
        bytes32 k = key(account, startTs, endTs);
        if (_scores[k].postedAt != 0) revert AlreadyPosted();
        _scores[k] = Score(pnlBps, uint64(block.timestamp));
        emit ScorePosted(account, startTs, endTs, pnlBps, msg.sender);
    }

    function postBatch(address[] calldata accounts, uint64 startTs, uint64 endTs, int256[] calldata pnlBps)
        external
    {
        require(accounts.length == pnlBps.length, "length");
        for (uint256 i = 0; i < accounts.length; i++) {
            post(accounts[i], startTs, endTs, pnlBps[i]);
        }
    }

    /// @notice Strike a score that has not turned final yet. The scorer can then post again.
    function veto(address account, uint64 startTs, uint64 endTs) external {
        if (msg.sender != guardian) revert NotGuardian();
        bytes32 k = key(account, startTs, endTs);
        Score memory s = _scores[k];
        if (s.postedAt == 0) revert NothingToVeto();
        if (block.timestamp >= s.postedAt + liveness) revert AlreadyFinal();
        delete _scores[k];
        emit ScoreVetoed(account, startTs, endTs);
    }

    function scoreOf(address account, uint64 startTs, uint64 endTs)
        external
        view
        returns (int256 pnlBps, bool isFinal)
    {
        Score memory s = _scores[key(account, startTs, endTs)];
        if (s.postedAt == 0) return (0, false);
        return (s.pnlBps, block.timestamp >= s.postedAt + liveness);
    }

    function setScorer(address scorer, bool allowed) external onlyOwner {
        isScorer[scorer] = allowed;
        emit ScorerSet(scorer, allowed);
    }

    function setGuardian(address guardian_) external onlyOwner {
        guardian = guardian_;
        emit GuardianSet(guardian_);
    }

    function setLiveness(uint64 liveness_) external onlyOwner {
        if (liveness_ > 1 days) revert BadLiveness();
        liveness = liveness_;
        emit LivenessSet(liveness_);
    }

    function setOwner(address owner_) external onlyOwner {
        owner = owner_;
        emit OwnerSet(owner_);
    }
}
