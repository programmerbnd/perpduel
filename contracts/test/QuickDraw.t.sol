// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {QuickDraw} from "../src/quickdraw/QuickDraw.sol";
import {IHyperCorePrices} from "../src/quickdraw/IHyperCorePrices.sol";
import {StandInPrices} from "../src/quickdraw/StandInPrices.sol";
import {EL1ReadPrices} from "../src/quickdraw/EL1ReadPrices.sol";

contract QuickDrawTest is Test {
    StandInPrices feed;
    QuickDraw qd;

    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address carol = makeAddr("carol");

    uint32 constant BTC = 0;
    uint32 constant GRACE = 120;
    uint64 constant MAX_STALE_MS = 5_000;
    uint64 coreBlock = 819_000_000;

    function setUp() public {
        vm.warp(1_800_000_000);
        feed = new StandInPrices();
        qd = new QuickDraw(feed, GRACE, MAX_STALE_MS);
        _quote(100_000);
    }

    /// A fresh quote: a later HyperCore block, stamped with the current time.
    function _quote(uint64 price) internal {
        coreBlock += 10;
        feed.set(BTC, price, coreBlock, uint64(block.timestamp) * 1000);
    }

    function _challenge(bool aliceLong) internal returns (uint256 id) {
        vm.prank(alice);
        id = qd.challenge(bob, BTC, aliceLong, 60, uint64(block.timestamp + 1 hours));
    }

    function _open(bool aliceLong) internal returns (uint256 id) {
        id = _challenge(aliceLong);
        vm.prank(bob);
        qd.accept(id);
    }

    function _record(address who) internal view returns (uint32 w, uint32 l, uint32 d) {
        (w, l, d) = qd.records(who);
    }

    // ---------------------------------------------------------------- the three results

    function testLongWinsWhenPriceRises() public {
        uint256 id = _open(true);
        vm.warp(block.timestamp + 60);
        _quote(100_500);
        vm.prank(carol); // anyone can settle
        qd.settle(id);

        QuickDraw.Duel memory d = qd.getDuel(id);
        assertEq(uint8(d.status), uint8(QuickDraw.Status.Settled));
        assertEq(uint8(d.outcome), uint8(QuickDraw.Outcome.LongWon));
        assertEq(d.openPrice, 100_000);
        assertEq(d.closePrice, 100_500);
        assertGt(d.closeCoreBlock, d.openCoreBlock);
        (uint32 aw, uint32 al,) = _record(alice);
        (uint32 bw, uint32 bl,) = _record(bob);
        assertEq(aw, 1);
        assertEq(al, 0);
        assertEq(bw, 0);
        assertEq(bl, 1);
    }

    function testShortWinsWhenPriceFalls() public {
        uint256 id = _open(true); // alice long, bob short
        vm.warp(block.timestamp + 60);
        _quote(99_999);
        qd.settle(id);
        assertEq(uint8(qd.getDuel(id).outcome), uint8(QuickDraw.Outcome.ShortWon));
        (uint32 bw,,) = _record(bob);
        (, uint32 al,) = _record(alice);
        assertEq(bw, 1);
        assertEq(al, 1);
    }

    function testChallengerCanTakeShort() public {
        uint256 id = _open(false); // alice short, bob long
        assertFalse(qd.isLong(id, alice));
        assertTrue(qd.isLong(id, bob));
        vm.warp(block.timestamp + 60);
        _quote(99_000);
        qd.settle(id);
        (uint32 aw,,) = _record(alice);
        assertEq(aw, 1);
    }

    function testUnchangedPriceIsADraw() public {
        uint256 id = _open(true);
        vm.warp(block.timestamp + 60);
        _quote(100_000);
        qd.settle(id);
        assertEq(uint8(qd.getDuel(id).outcome), uint8(QuickDraw.Outcome.Draw));
        (uint32 aw, uint32 al, uint32 ad) = _record(alice);
        (,, uint32 bd) = _record(bob);
        assertEq(aw + al, 0);
        assertEq(ad, 1);
        assertEq(bd, 1);
    }

    function testSettledEventNamesWinnerAndLoser() public {
        uint256 id = _open(true);
        vm.warp(block.timestamp + 60);
        _quote(101_000);
        vm.expectEmit(true, true, true, true);
        emit QuickDraw.Settled(id, QuickDraw.Outcome.LongWon, alice, bob, 101_000, coreBlock);
        qd.settle(id);
    }

    // ---------------------------------------------------------------- challenge rules

    function testOnlyNamedOpponentCanAccept() public {
        uint256 id = _challenge(true);
        vm.prank(carol);
        vm.expectRevert(QuickDraw.NotOpponent.selector);
        qd.accept(id);
    }

    function testCannotChallengeSelfOrNobody() public {
        vm.startPrank(alice);
        vm.expectRevert(QuickDraw.BadOpponent.selector);
        qd.challenge(alice, BTC, true, 60, uint64(block.timestamp + 1 hours));
        vm.expectRevert(QuickDraw.BadOpponent.selector);
        qd.challenge(address(0), BTC, true, 60, uint64(block.timestamp + 1 hours));
        vm.stopPrank();
    }

    function testDurationAndAcceptWindowBounds() public {
        vm.startPrank(alice);
        vm.expectRevert(QuickDraw.BadDuration.selector);
        qd.challenge(bob, BTC, true, 29, uint64(block.timestamp + 1 hours));
        vm.expectRevert(QuickDraw.BadDuration.selector);
        qd.challenge(bob, BTC, true, 1 days + 1, uint64(block.timestamp + 1 hours));
        vm.expectRevert(QuickDraw.BadAcceptBy.selector);
        qd.challenge(bob, BTC, true, 60, uint64(block.timestamp));
        vm.expectRevert(QuickDraw.BadAcceptBy.selector);
        qd.challenge(bob, BTC, true, 60, uint64(block.timestamp + 7 days + 1));
        vm.stopPrank();
    }

    function testLapsedChallengeCannotBeAccepted() public {
        uint256 id = _challenge(true);
        vm.warp(block.timestamp + 1 hours + 1);
        _quote(100_000);
        vm.prank(bob);
        vm.expectRevert(QuickDraw.ChallengeLapsed.selector);
        qd.accept(id);
    }

    function testChallengerCancelsBeforeAcceptance() public {
        uint256 id = _challenge(true);
        vm.prank(bob);
        vm.expectRevert(QuickDraw.NotChallenger.selector);
        qd.cancel(id);
        vm.prank(alice);
        qd.cancel(id);
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(QuickDraw.WrongStatus.selector, QuickDraw.Status.Cancelled));
        qd.accept(id);
    }

    function testCannotCancelALiveDuel() public {
        uint256 id = _open(true);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(QuickDraw.WrongStatus.selector, QuickDraw.Status.Live));
        qd.cancel(id);
    }

    // ---------------------------------------------------------------- timing

    function testCannotSettleBeforeTheBell() public {
        uint256 id = _open(true);
        uint64 end = qd.getDuel(id).endTime;
        vm.warp(end - 1);
        _quote(105_000);
        vm.expectRevert(abi.encodeWithSelector(QuickDraw.TooEarly.selector, end));
        qd.settle(id);
    }

    function testCannotSettleTwice() public {
        uint256 id = _open(true);
        vm.warp(block.timestamp + 60);
        _quote(100_500);
        qd.settle(id);
        _quote(90_000);
        vm.expectRevert(abi.encodeWithSelector(QuickDraw.WrongStatus.selector, QuickDraw.Status.Settled));
        qd.settle(id);
        (uint32 aw,,) = _record(alice);
        assertEq(aw, 1);
    }

    function testCannotSettleAfterGraceOnlyVoid() public {
        uint256 id = _open(true);
        uint64 end = qd.getDuel(id).endTime;

        vm.warp(end + GRACE);
        vm.expectRevert(abi.encodeWithSelector(QuickDraw.NotYetVoidable.selector, end + GRACE));
        qd.void(id);

        vm.warp(end + GRACE + 1);
        _quote(200_000);
        vm.expectRevert(abi.encodeWithSelector(QuickDraw.TooLate.selector, end + GRACE));
        qd.settle(id);

        qd.void(id);
        QuickDraw.Duel memory d = qd.getDuel(id);
        assertEq(uint8(d.status), uint8(QuickDraw.Status.Voided));
        assertEq(uint8(d.outcome), uint8(QuickDraw.Outcome.None));
        (uint32 aw, uint32 al, uint32 ad) = _record(alice);
        assertEq(aw + al + ad, 0);
    }

    // ---------------------------------------------------------------- price source failures

    function testCannotOpenWhenPriceSourceIsDown() public {
        uint256 id = _challenge(true);
        feed.setDown(true);
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(StandInPrices.PriceUnavailable.selector, BTC));
        qd.accept(id);
        assertEq(uint8(qd.getDuel(id).status), uint8(QuickDraw.Status.Pending));

        // the same challenge opens once the source is back
        feed.setDown(false);
        vm.prank(bob);
        qd.accept(id);
        assertEq(uint8(qd.getDuel(id).status), uint8(QuickDraw.Status.Live));
    }

    function testSourceDownAtTheBellCanRetryThenVoid() public {
        uint256 id = _open(true);
        vm.warp(block.timestamp + 60);
        feed.setDown(true);
        vm.expectRevert(abi.encodeWithSelector(StandInPrices.PriceUnavailable.selector, BTC));
        qd.settle(id);
        assertEq(uint8(qd.getDuel(id).status), uint8(QuickDraw.Status.Live));

        // back within the grace period: settles normally
        feed.setDown(false);
        vm.warp(block.timestamp + 30);
        _quote(100_100);
        qd.settle(id);
        assertEq(uint8(qd.getDuel(id).outcome), uint8(QuickDraw.Outcome.LongWon));
    }

    function testClosingReadMustComeFromALaterCoreBlock() public {
        uint256 id = _open(true);
        uint64 openBlock = qd.getDuel(id).openCoreBlock;
        vm.warp(block.timestamp + 60);
        // same HyperCore block as the opening read, only the timestamp moved
        feed.set(BTC, 150_000, openBlock, uint64(block.timestamp) * 1000);
        vm.expectRevert(abi.encodeWithSelector(QuickDraw.SourceDidNotAdvance.selector, openBlock, openBlock));
        qd.settle(id);
    }

    function testStalePriceIsRejected() public {
        uint256 id = _challenge(true);
        vm.warp(block.timestamp + 6); // the quote from setUp is now 6 s old, the limit is 5 s
        vm.prank(bob);
        vm.expectRevert();
        qd.accept(id);

        // exactly at the limit is accepted
        feed.set(BTC, 100_000, coreBlock + 1, uint64(block.timestamp) * 1000 - MAX_STALE_MS);
        vm.prank(bob);
        qd.accept(id);
    }

    function testFutureStampedPriceIsRejected() public {
        uint256 id = _challenge(true);
        feed.set(BTC, 100_000, coreBlock + 1, uint64(block.timestamp) * 1000 + MAX_STALE_MS + 1);
        vm.prank(bob);
        vm.expectRevert();
        qd.accept(id);
    }

    function testPriceWithoutATimestampIsRejectedWhenStalenessIsEnforced() public {
        uint256 id = _challenge(true);
        feed.set(BTC, 100_000, coreBlock + 1, 0);
        vm.prank(bob);
        vm.expectRevert(QuickDraw.MissingPriceTime.selector);
        qd.accept(id);
    }

    function testUnknownAssetCannotOpen() public {
        vm.prank(alice);
        uint256 id = qd.challenge(bob, 777, true, 60, uint64(block.timestamp + 1 hours));
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(StandInPrices.PriceUnavailable.selector, uint32(777)));
        qd.accept(id);
    }

    // ---------------------------------------------------------------- fuzz

    /// The result depends only on the direction of the move and who held which side.
    function testFuzzOutcomeFollowsPriceDirection(uint64 openPx, uint64 closePx, bool aliceLong) public {
        openPx = uint64(bound(openPx, 1, type(uint64).max));
        closePx = uint64(bound(closePx, 1, type(uint64).max));
        _quote(openPx);
        uint256 id = _open(aliceLong);
        vm.warp(block.timestamp + 60);
        _quote(closePx);
        qd.settle(id);

        (uint32 aw, uint32 al, uint32 ad) = _record(alice);
        (uint32 bw, uint32 bl, uint32 bd) = _record(bob);
        // exactly one result each, and the two records mirror each other
        assertEq(aw + al + ad, 1);
        assertEq(bw + bl + bd, 1);
        assertEq(aw, bl);
        assertEq(al, bw);
        assertEq(ad, bd);
        if (closePx == openPx) {
            assertEq(ad, 1);
        } else {
            bool aliceShouldWin = (closePx > openPx) == aliceLong;
            assertEq(aw, aliceShouldWin ? 1 : 0);
        }
    }
}

/// The adapter over the precompile, tested against the behaviour seen on Elysium testnet.
contract EL1ReadPricesTest is Test {
    address constant MARK_PX = 0x0000000000000000000000000000000000000806;
    address constant CORE_BLOCK = 0x0000000000000000000000000000000000000809;
    bytes4 constant EL1_UNAVAILABLE = 0xf879cf5f; // EL1ReadUnavailable(uint256), as returned by testnet

    EL1ReadPrices adapter;

    function setUp() public {
        adapter = new EL1ReadPrices();
    }

    function testReadsPriceAndHeight() public {
        vm.mockCall(MARK_PX, abi.encode(uint32(0)), abi.encode(uint64(1_043_215)));
        vm.mockCall(CORE_BLOCK, bytes(""), abi.encode(uint64(819_495_077)));
        (uint64 price, uint64 coreBlock, uint64 coreTimeMs) = adapter.markPrice(0);
        assertEq(price, 1_043_215);
        assertEq(coreBlock, 819_495_077);
        assertEq(coreTimeMs, 0);
    }

    /// What testnet did on 19 December 2026: the data read reverts with EL1ReadUnavailable(2).
    function testPassesThroughUnavailableError() public {
        bytes memory err = abi.encodeWithSelector(EL1_UNAVAILABLE, uint256(2));
        vm.mockCallRevert(MARK_PX, abi.encode(uint32(0)), err);
        vm.expectRevert(err);
        adapter.markPrice(0);
    }

    /// What mainnet did on the same day: nothing at the address, so the call succeeds empty.
    function testEmptyReturnIsNotAPrice() public {
        vm.expectRevert(abi.encodeWithSelector(EL1ReadPrices.MalformedRead.selector, MARK_PX, uint256(0)));
        adapter.markPrice(0);
    }

    /// A duel cannot open while the precompile is unavailable, and opens once it answers.
    function testQuickDrawBlocksThenOpensThroughTheAdapter() public {
        QuickDraw qd = new QuickDraw(adapter, 120, 0); // this source has no timestamp
        address alice = makeAddr("alice");
        address bob = makeAddr("bob");
        vm.prank(alice);
        uint256 id = qd.challenge(bob, 0, true, 60, uint64(block.timestamp + 1 hours));

        bytes memory err = abi.encodeWithSelector(EL1_UNAVAILABLE, uint256(2));
        vm.mockCallRevert(MARK_PX, abi.encode(uint32(0)), err);
        vm.prank(bob);
        vm.expectRevert(err);
        qd.accept(id);

        vm.clearMockedCalls();
        vm.mockCall(MARK_PX, abi.encode(uint32(0)), abi.encode(uint64(1_000_000)));
        vm.mockCall(CORE_BLOCK, bytes(""), abi.encode(uint64(100)));
        vm.prank(bob);
        qd.accept(id);

        vm.warp(block.timestamp + 60);
        vm.mockCall(MARK_PX, abi.encode(uint32(0)), abi.encode(uint64(999_000)));
        vm.mockCall(CORE_BLOCK, bytes(""), abi.encode(uint64(950)));
        qd.settle(id);
        assertEq(uint8(qd.getDuel(id).outcome), uint8(QuickDraw.Outcome.ShortWon));
        (uint32 bobWins,,) = qd.records(bob);
        assertEq(bobWins, 1);
    }
}
