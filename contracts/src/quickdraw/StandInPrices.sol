// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IHyperCorePrices} from "./IHyperCorePrices.sol";

/// @notice A stand-in for the HyperCore price precompile, for local chains and tests only.
/// Anyone can set a price. It proves nothing about a real market and must never back a
/// match that is presented as real.
contract StandInPrices is IHyperCorePrices {
    error PriceUnavailable(uint32 asset);

    struct Quote {
        uint64 price;
        uint64 coreBlock;
        uint64 coreTimeMs;
    }

    mapping(uint32 => Quote) public quotes;
    /// @notice When true every read reverts, like a precompile whose data path is down.
    bool public down;

    function set(uint32 asset, uint64 price, uint64 coreBlock, uint64 coreTimeMs) external {
        quotes[asset] = Quote(price, coreBlock, coreTimeMs);
    }

    function setDown(bool isDown) external {
        down = isDown;
    }

    function markPrice(uint32 asset) external view returns (uint64, uint64, uint64) {
        Quote memory q = quotes[asset];
        if (down || q.price == 0) revert PriceUnavailable(asset);
        return (q.price, q.coreBlock, q.coreTimeMs);
    }
}
