// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @notice A HyperCore price as seen from inside Elysium.
/// Quick Draw only talks to this interface, so the contract does not depend on the exact
/// shape of the EL1Read precompile. A stand-in implements it for tests, and a thin adapter
/// implements it on top of the precompile once its interface is published.
interface IHyperCorePrices {
    /// @param asset the HyperCore perp index (0 is BTC on Hyperliquid mainnet)
    /// @return price the mark price in HyperCore's raw integer units for that asset.
    ///         Quick Draw only compares two reads of the same asset, so the scale cancels.
    /// @return coreBlock the HyperCore block height the price was taken from
    /// @return coreTimeMs the HyperCore timestamp of that block in unix milliseconds,
    ///         or 0 when the source cannot report one
    /// @dev Must revert when the price is unavailable. It must never return a stale or
    ///      zero price in place of a missing one.
    function markPrice(uint32 asset) external view returns (uint64 price, uint64 coreBlock, uint64 coreTimeMs);
}
