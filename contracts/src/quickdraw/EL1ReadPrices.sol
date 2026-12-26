// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IHyperCorePrices} from "./IHyperCorePrices.sol";

/// @notice Reads the HyperCore mark price through Elysium's EL1Read precompile.
///
/// UNCONFIRMED INTERFACE. Elysium had not published the EL1Read addresses or ABI when this
/// was written. This adapter assumes the HyperEVM L1Read convention, because Elysium
/// testnet answers at those addresses (probe of 19 December 2026):
///   0x...0806  mark price    input abi.encode(uint32 perp)  output abi.encode(uint64)
///   0x...0809  block number  input empty                    output abi.encode(uint64)
/// On that date only the block number read worked. Every data read reverted with
/// EL1ReadUnavailable(2), which this adapter passes straight through.
///
/// Check the addresses, encodings and units against the official quickstart before any
/// deployment. The docs say each response carries its own HyperCore height and timestamp;
/// this convention has neither on the price read, so the height comes from a second call
/// and the timestamp is reported as 0. Quick Draw refuses a source without a timestamp
/// when it is configured with a staleness limit.
contract EL1ReadPrices is IHyperCorePrices {
    address internal constant MARK_PX = 0x0000000000000000000000000000000000000806;
    address internal constant CORE_BLOCK = 0x0000000000000000000000000000000000000809;

    error MalformedRead(address precompile, uint256 length);
    /// @notice The precompile answered with a word that does not fit a uint64.
    error ReadOutOfRange(address precompile, uint256 value);
    /// @notice The precompile answered 0. A missing price or height must not pass as a value.
    error ZeroRead(address precompile);

    function markPrice(uint32 asset) external view returns (uint64 price, uint64 coreBlock, uint64 coreTimeMs) {
        price = _read(MARK_PX, abi.encode(asset));
        coreBlock = _read(CORE_BLOCK, "");
        coreTimeMs = 0;
    }

    function _read(address precompile, bytes memory input) private view returns (uint64) {
        (bool ok, bytes memory out) = precompile.staticcall(input);
        if (!ok) {
            // surface the precompile's own error, for example EL1ReadUnavailable(2)
            assembly {
                revert(add(out, 0x20), mload(out))
            }
        }
        // An address with no precompile returns success with no data. That is not a price.
        if (out.length != 32) revert MalformedRead(precompile, out.length);
        uint256 word = abi.decode(out, (uint256));
        // Name the failure instead of letting the decoder revert with no data, and never truncate.
        if (word > type(uint64).max) revert ReadOutOfRange(precompile, word);
        if (word == 0) revert ZeroRead(precompile);
        return uint64(word);
    }
}
