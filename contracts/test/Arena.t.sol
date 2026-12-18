// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {Arena, IERC20} from "../src/Arena.sol";
import {Clans} from "../src/Clans.sol";
import {AttestedScoreSource} from "../src/AttestedScoreSource.sol";
import {MockUSDC} from "../src/MockUSDC.sol";
import {PrizeVault, IERC20V, IArenaLike} from "../src/PrizeVault.sol";

contract ArenaTest is Test {
    MockUSDC usdc;
    Clans clans;
    AttestedScoreSource src;
    Arena arena;

    address treasury = address(0x7EA);
    address scorer = address(0x5C0);
    address guardian = address(0x6A2);
    address a = address(0xA1);
    address b = address(0xB2);
    address c = address(0xC3);
    address d = address(0xD4);

    uint96 constant STAKE = 10e6;
    uint64 start;
    uint64 constant DUR = 600;

    function setUp() public {
        vm.warp(1_800_000_000);
        usdc = new MockUSDC();
        clans = new Clans();
        src = new AttestedScoreSource(guardian, 120);
        src.setScorer(scorer, true);
        arena = new Arena(IERC20(address(usdc)), clans, src, treasury, 250);
        clans.setArena(address(arena));
        address[4] memory us = [a, b, c, d];
        for (uint256 i = 0; i < 4; i++) {
            usdc.mint(us[i], 1000e6);
            vm.prank(us[i]);
            usdc.approve(address(arena), type(uint256).max);
        }
        start = uint64(block.timestamp + 60);
    }

    function _wta() internal pure returns (uint16[] memory p) {
        p = new uint16[](1);
        p[0] = 10_000;
    }

    function _post(address who, int256 bps) internal {
        vm.prank(scorer);
        src.post(who, start, start + DUR, bps);
    }

    function _join(uint256 id, address who) internal {
        vm.prank(who);
        arena.join(id);
    }

    function testDuelWinnerTakesPotMinusFee() public {
        uint256 id = arena.createFFA(STAKE, start, DUR, 2, _wta());
        _join(id, a);
        _join(id, b);
        vm.warp(start + DUR);
        _post(a, 150);
        _post(b, 420);
        vm.expectRevert(Arena.ScoresNotFinal.selector);
        arena.settle(id);
        vm.warp(start + DUR + 120);
        arena.settle(id);
        assertEq(arena.claimable(b), 19.5e6);
        assertEq(arena.claimable(a), 0);
        assertEq(arena.claimable(treasury), 0.5e6);
        vm.prank(b);
        arena.claim();
        assertEq(usdc.balanceOf(b), 1000e6 - 10e6 + 19.5e6);
        vm.expectRevert(Arena.NotOpen.selector);
        arena.settle(id);
    }

    function testTournamentSplitAndNegativeScores() public {
        uint16[] memory p = new uint16[](3);
        p[0] = 6000;
        p[1] = 3000;
        p[2] = 1000;
        uint256 id = arena.createFFA(STAKE, start, DUR, 8, p);
        _join(id, a);
        _join(id, b);
        _join(id, c);
        _join(id, d);
        vm.warp(start + DUR);
        _post(a, -500);
        _post(b, 900);
        _post(c, -20);
        _post(d, 300);
        vm.warp(start + DUR + 120);
        arena.settle(id);
        // pot 40, fee 1, prize 39: b 60%, d 30%, c 10%
        assertEq(arena.claimable(b), 23.4e6);
        assertEq(arena.claimable(d), 11.7e6);
        assertEq(arena.claimable(c), 3.9e6);
        assertEq(arena.claimable(a), 0);
        assertEq(arena.claimable(treasury), 1e6);
        assertEq(usdc.balanceOf(address(arena)), 40e6);
    }

    function testFewerPlayersThanSlotsGoesToWinner() public {
        uint16[] memory p = new uint16[](3);
        p[0] = 6000;
        p[1] = 3000;
        p[2] = 1000;
        uint256 id = arena.createFFA(STAKE, start, DUR, 8, p);
        _join(id, a);
        _join(id, b);
        vm.warp(start + DUR);
        _post(a, 10);
        _post(b, 5);
        vm.warp(start + DUR + 120);
        arena.settle(id);
        // prize 19.5: b gets 30%, a gets the rest (60% + unfilled 10%)
        assertEq(arena.claimable(b), 5.85e6);
        assertEq(arena.claimable(a), 13.65e6);
    }

    function testTieGoesToEarlierJoiner() public {
        uint256 id = arena.createFFA(STAKE, start, DUR, 2, _wta());
        _join(id, b);
        _join(id, a);
        vm.warp(start + DUR);
        _post(a, 100);
        _post(b, 100);
        vm.warp(start + DUR + 120);
        arena.settle(id);
        assertEq(arena.claimable(b), 19.5e6);
    }

    function testUnderfilledVoidsAndRefunds() public {
        uint256 id = arena.createFFA(STAKE, start, DUR, 2, _wta());
        _join(id, a);
        vm.warp(start + DUR);
        arena.settle(id);
        assertEq(arena.claimable(a), STAKE);
        assertEq(uint8(arena.getMatch(id).state), uint8(Arena.State.Voided));
    }

    function testLeaveBeforeStartOnly() public {
        uint256 id = arena.createFFA(STAKE, start, DUR, 4, _wta());
        _join(id, a);
        _join(id, b);
        vm.prank(a);
        arena.leave(id);
        assertEq(usdc.balanceOf(a), 1000e6);
        assertEq(arena.playersOf(id).length, 1);
        vm.warp(start);
        vm.prank(b);
        vm.expectRevert(Arena.AlreadyStarted.selector);
        arena.leave(id);
        vm.prank(c);
        vm.expectRevert(Arena.AlreadyStarted.selector);
        arena.join(id);
    }

    function testVoidStaleAfterGrace() public {
        uint256 id = arena.createFFA(STAKE, start, DUR, 2, _wta());
        _join(id, a);
        _join(id, b);
        vm.warp(start + DUR + 1 days - 1);
        vm.expectRevert(Arena.TooEarlyToVoid.selector);
        arena.voidStale(id);
        vm.warp(start + DUR + 1 days);
        arena.voidStale(id);
        assertEq(arena.claimable(a), STAKE);
        assertEq(arena.claimable(b), STAKE);
    }

    function testVetoBlocksThenRepost() public {
        uint256 id = arena.createFFA(STAKE, start, DUR, 2, _wta());
        _join(id, a);
        _join(id, b);
        vm.warp(start + DUR);
        _post(a, 9000);
        _post(b, 10);
        vm.prank(guardian);
        src.veto(a, start, start + DUR);
        vm.warp(start + DUR + 120);
        vm.expectRevert(Arena.ScoresNotFinal.selector);
        arena.settle(id);
        _post(a, -9000);
        vm.warp(start + DUR + 240);
        arena.settle(id);
        assertEq(arena.claimable(b), 19.5e6);
    }

    function testFeeFixedAtCreation() public {
        uint256 id = arena.createFFA(STAKE, start, DUR, 2, _wta());
        arena.setFee(500);
        _join(id, a);
        _join(id, b);
        vm.warp(start + DUR);
        _post(a, 1);
        _post(b, 0);
        vm.warp(start + DUR + 120);
        arena.settle(id);
        assertEq(arena.claimable(treasury), 0.5e6);
    }

    function testClanWar() public {
        vm.prank(a);
        uint256 red = clans.create("red_team", true);
        vm.prank(b);
        clans.join(red);
        vm.prank(c);
        uint256 blue = clans.create("blue_team", false);
        vm.prank(d);
        vm.expectRevert(Clans.NotInvited.selector);
        clans.join(blue);

        uint256 id = arena.createClanWar(STAKE, start, DUR, 5, red, blue);
        vm.prank(d);
        vm.expectRevert(Arena.WrongClan.selector);
        arena.join(id);
        _join(id, a);
        _join(id, b);
        _join(id, c);
        vm.warp(start + DUR);
        _post(a, 400);
        _post(b, -100); // red avg 150
        _post(c, 100); // blue avg 100
        vm.warp(start + DUR + 120);
        arena.settle(id);
        // pot 30, fee 0.75, prize 29.25 split between a and b
        assertEq(arena.claimable(a), 14.625e6);
        assertEq(arena.claimable(b), 14.625e6);
        assertEq(arena.claimable(c), 0);
        assertEq(arena.claimable(treasury), 0.75e6);
        (,,,, uint32 wins,,) = clans.clans(red);
        (,,,,, uint32 losses,) = clans.clans(blue);
        assertEq(wins, 1);
        assertEq(losses, 1);
    }

    function testClanWarDrawRefundsNoFee() public {
        vm.prank(a);
        uint256 red = clans.create("red", true);
        vm.prank(c);
        uint256 blue = clans.create("blue", true);
        uint256 id = arena.createClanWar(STAKE, start, DUR, 5, red, blue);
        _join(id, a);
        _join(id, c);
        vm.warp(start + DUR);
        _post(a, 77);
        _post(c, 77);
        vm.warp(start + DUR + 120);
        arena.settle(id);
        assertEq(arena.claimable(a), STAKE);
        assertEq(arena.claimable(c), STAKE);
        assertEq(arena.claimable(treasury), 0);
    }

    function testClanRules() public {
        vm.prank(a);
        vm.expectRevert(Clans.BadName.selector);
        clans.create("Bad Name", true);
        vm.prank(a);
        uint256 id = clans.create("apes", true);
        vm.prank(b);
        vm.expectRevert(Clans.NameTaken.selector);
        clans.create("apes", true);
        vm.prank(b);
        clans.join(id);
        vm.prank(a);
        vm.expectRevert(Clans.LeaderMustHandOver.selector);
        clans.leave();
        vm.prank(a);
        clans.kick(b);
        assertEq(clans.clanOf(b), 0);
        vm.prank(a);
        clans.leave();
        vm.prank(b);
        clans.create("apes", true); // name freed
    }

    function testFuzzPotConserved(int256[4] memory raw, uint8 n) public {
        n = uint8(bound(n, 2, 4));
        uint16[] memory p = new uint16[](2);
        p[0] = 7000;
        p[1] = 3000;
        uint256 id = arena.createFFA(STAKE, start, DUR, 4, p);
        address[4] memory us = [a, b, c, d];
        for (uint256 i = 0; i < n; i++) {
            _join(id, us[i]);
        }
        vm.warp(start + DUR);
        for (uint256 i = 0; i < n; i++) {
            _post(us[i], bound(raw[i], -10_000, 10_000_000));
        }
        vm.warp(start + DUR + 120);
        arena.settle(id);
        uint256 total = arena.claimable(treasury);
        for (uint256 i = 0; i < n; i++) {
            total += arena.claimable(us[i]);
        }
        assertEq(total, uint256(STAKE) * n);
    }

    function testFlywheelFeesFundNextTournament() public {
        PrizeVault vault = new PrizeVault(IERC20V(address(usdc)), IArenaLike(address(arena)));
        arena.setPrizeVault(address(vault), 6000);

        uint256 id = arena.createFFA(STAKE, start, DUR, 2, _wta());
        _join(id, a);
        _join(id, b);
        vm.warp(start + DUR);
        _post(a, 1);
        _post(b, 0);
        vm.warp(start + DUR + 120);
        arena.settle(id);
        // fee 0.5: 60% to the vault, 40% to treasury
        assertEq(arena.claimable(address(vault)), 0.3e6);
        assertEq(arena.claimable(treasury), 0.2e6);

        // bot revenue lands in the same vault
        usdc.mint(address(this), 5e6);
        usdc.approve(address(vault), 5e6);
        vault.deposit(5e6, "bot");
        assertEq(vault.balance(), 5.3e6);

        // the vault funds the next tournament; sponsor money carries no fee
        start = uint64(block.timestamp + 60);
        uint256 id2 = arena.createFFA(STAKE, start, DUR, 2, _wta());
        vault.fund(id2, 5.3e6);
        _join(id2, c);
        _join(id2, d);
        vm.warp(start + DUR);
        _post(c, 50);
        _post(d, 10);
        vm.warp(start + DUR + 120);
        arena.settle(id2);
        assertEq(arena.claimable(c), 19.5e6 + 5.3e6);
        assertEq(vault.totalFunded(), 5.3e6);

        vm.prank(a);
        vm.expectRevert(PrizeVault.NotOperator.selector);
        vault.fund(id2, 1);
    }

    function testSponsorRefundedOnVoid() public {
        uint256 id = arena.createFFA(STAKE, start, DUR, 2, _wta());
        _join(id, a);
        vm.prank(d);
        arena.sponsor(id, 50e6);
        vm.warp(start + DUR);
        arena.settle(id);
        assertEq(arena.claimable(d), 50e6);
        assertEq(arena.claimable(a), STAKE);
    }
}
