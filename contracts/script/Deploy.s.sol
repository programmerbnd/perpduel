// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {Arena, IERC20} from "../src/Arena.sol";
import {Clans} from "../src/Clans.sol";
import {AttestedScoreSource} from "../src/AttestedScoreSource.sol";
import {MockUSDC} from "../src/MockUSDC.sol";
import {PrizeVault, IERC20V, IArenaLike} from "../src/PrizeVault.sol";

/// Env: SCORER (address that posts scores and funds matches from the vault), GUARDIAN, TREASURY,
/// FEE_BPS, PRIZE_SHARE_BPS, LIVENESS,
/// Local Anvil fixtures only. Never accept an external payment token.
contract Deploy is Script {
    function run() external {
        require(block.chainid == 31337, "retired Arena: local fixtures only");
        address scorer = vm.envAddress("SCORER");
        address guardian = vm.envOr("GUARDIAN", msg.sender);
        address treasury = vm.envOr("TREASURY", msg.sender);
        uint16 feeBps = uint16(vm.envOr("FEE_BPS", uint256(250)));
        uint64 liveness = uint64(vm.envOr("LIVENESS", uint256(120)));
        require(vm.envOr("USDC", address(0)) == address(0), "mock only");

        vm.startBroadcast();
        address usdc = address(new MockUSDC());
        Clans clans = new Clans();
        AttestedScoreSource source = new AttestedScoreSource(guardian, liveness);
        source.setScorer(scorer, true);
        Arena arena = new Arena(IERC20(usdc), clans, source, treasury, feeBps);
        clans.setArena(address(arena));
        PrizeVault vault = new PrizeVault(IERC20V(usdc), IArenaLike(address(arena)));
        arena.setPrizeVault(address(vault), uint16(vm.envOr("PRIZE_SHARE_BPS", uint256(6000))));
        vault.setOperator(scorer, true);
        vm.stopBroadcast();

        string memory o = "d";
        vm.serializeUint(o, "chainId", block.chainid);
        vm.serializeAddress(o, "usdc", usdc);
        vm.serializeBool(o, "mockUsdc", true);
        vm.serializeAddress(o, "clans", address(clans));
        vm.serializeAddress(o, "scoreSource", address(source));
        vm.serializeUint(o, "deployBlock", block.number);
        vm.serializeAddress(o, "prizeVault", address(vault));
        string memory json = vm.serializeAddress(o, "arena", address(arena));
        vm.writeJson(json, string.concat("../deployments/", vm.toString(block.chainid), ".json"));
        console2.log("arena", address(arena));
    }
}
