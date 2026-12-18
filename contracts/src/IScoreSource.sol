// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @notice Where a match gets each trader's result from.
/// Today this is a keeper that reads Hyperliquid's API (AttestedScoreSource).
/// When Elysium's HyperCore read precompile ships, a snapshot source that reads
/// account equity on chain can replace it without touching Arena.
interface IScoreSource {
    /// @param account the trader's Hyperliquid account (same address as on Elysium)
    /// @param startTs window start, unix seconds
    /// @param endTs window end, unix seconds
    /// @return pnlBps profit or loss over the window in basis points of starting equity,
    ///         with deposits and withdrawals netted out
    /// @return isFinal true once the value can no longer change
    function scoreOf(address account, uint64 startTs, uint64 endTs)
        external
        view
        returns (int256 pnlBps, bool isFinal);
}
