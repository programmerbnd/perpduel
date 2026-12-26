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

    // ---------------------------------------------------------------- state machine edges

    function _expectWrongStatus(QuickDraw.Status actual) internal {
        vm.expectRevert(abi.encodeWithSelector(QuickDraw.WrongStatus.selector, actual));
    }

    function testADuelThatDoesNotExistRejectsEveryAction() public {
        uint256 ghost = qd.duelCount() + 1;
        _expectWrongStatus(QuickDraw.Status.None);
        qd.accept(ghost);
        _expectWrongStatus(QuickDraw.Status.None);
        qd.cancel(ghost);
        _expectWrongStatus(QuickDraw.Status.None);
        qd.settle(ghost);
        _expectWrongStatus(QuickDraw.Status.None);
        qd.void(ghost);
        _expectWrongStatus(QuickDraw.Status.None);
        qd.accept(0);
    }

    /// Before the fix this returned false for address(0), because an empty duel has
    /// address(0) as its challenger.
    function testIsLongRevertsForADuelThatDoesNotExist() public {
        _expectWrongStatus(QuickDraw.Status.None);
        qd.isLong(999, address(0));
        _expectWrongStatus(QuickDraw.Status.None);
        qd.isLong(999, alice);
    }

    function testIsLongRevertsForAnOutsider() public {
        uint256 id = _challenge(true);
        assertTrue(qd.isLong(id, alice));
        assertFalse(qd.isLong(id, bob));
        vm.expectRevert(QuickDraw.NotOpponent.selector);
        qd.isLong(id, carol);
        vm.expectRevert(QuickDraw.NotOpponent.selector);
        qd.isLong(id, address(0));
    }

    function testCannotAcceptTwice() public {
        uint256 id = _open(true);
        QuickDraw.Duel memory before = qd.getDuel(id);
        vm.warp(block.timestamp + 10);
        _quote(123_456);
        vm.prank(bob);
        _expectWrongStatus(QuickDraw.Status.Live);
        qd.accept(id);
        QuickDraw.Duel memory later = qd.getDuel(id);
        assertEq(later.openPrice, before.openPrice);
        assertEq(later.endTime, before.endTime);
    }

    function testCannotCancelTwiceOrAfterAResult() public {
        uint256 id = _challenge(true);
        vm.startPrank(alice);
        qd.cancel(id);
        _expectWrongStatus(QuickDraw.Status.Cancelled);
        qd.cancel(id);
        vm.stopPrank();

        uint256 id2 = _open(true);
        vm.warp(block.timestamp + 60);
        _quote(100_001);
        qd.settle(id2);
        vm.prank(alice);
        _expectWrongStatus(QuickDraw.Status.Settled);
        qd.cancel(id2);
    }

    function testVoidOnlyAppliesToALiveDuel() public {
        uint256 pending = _challenge(true);
        vm.warp(block.timestamp + 30 days);
        _expectWrongStatus(QuickDraw.Status.Pending);
        qd.void(pending);

        _quote(100_000);
        vm.prank(alice);
        uint256 id = qd.challenge(bob, BTC, true, 60, uint64(block.timestamp + 1 hours));
        vm.prank(bob);
        qd.accept(id);
        vm.warp(block.timestamp + 60);
        _quote(100_001);
        qd.settle(id);
        vm.warp(block.timestamp + 30 days);
        _expectWrongStatus(QuickDraw.Status.Settled);
        qd.void(id);

        // and a voided duel cannot be voided or settled again
        uint256 id3 = _challenge(true);
        _quote(100_000);
        vm.prank(bob);
        qd.accept(id3);
        vm.warp(block.timestamp + 60 + GRACE + 1);
        qd.void(id3);
        _expectWrongStatus(QuickDraw.Status.Voided);
        qd.void(id3);
        _quote(100_001);
        _expectWrongStatus(QuickDraw.Status.Voided);
        qd.settle(id3);
    }

    /// A lapsed challenge is never stuck: the challenger can still withdraw it.
    function testLapsedChallengeCanStillBeCancelled() public {
        uint256 id = _challenge(true);
        vm.warp(block.timestamp + 365 days);
        vm.prank(alice);
        qd.cancel(id);
        assertEq(uint8(qd.getDuel(id).status), uint8(QuickDraw.Status.Cancelled));
    }

    function testAcceptAtTheLastSecondOfTheWindow() public {
        uint256 id = _challenge(true);
        uint64 acceptBy = qd.getDuel(id).acceptBy;
        vm.warp(acceptBy);
        _quote(100_000);
        vm.prank(bob);
        qd.accept(id);
        QuickDraw.Duel memory d = qd.getDuel(id);
        assertEq(d.startTime, acceptBy);
        assertEq(d.endTime, acceptBy + 60);
    }

    function testDurationAndAcceptWindowLimitsAreInclusive() public {
        vm.startPrank(alice);
        qd.challenge(bob, BTC, true, 30, uint64(block.timestamp + 1));
        qd.challenge(bob, BTC, true, 1 days, uint64(block.timestamp + 7 days));
        vm.stopPrank();
        assertEq(qd.duelCount(), 2);
    }

    function testSettleExactlyAtTheBellAndAtTheDeadline() public {
        uint256 atBell = _open(true);
        uint256 atDeadline = _open(true);
        uint64 end = qd.getDuel(atBell).endTime;

        vm.warp(end);
        _quote(100_001);
        qd.settle(atBell);

        vm.warp(end + GRACE);
        _quote(100_002);
        qd.settle(atDeadline);
        assertEq(uint8(qd.getDuel(atBell).status), uint8(QuickDraw.Status.Settled));
        assertEq(uint8(qd.getDuel(atDeadline).status), uint8(QuickDraw.Status.Settled));
    }

    /// A source that never moves to a later HyperCore block cannot trap a duel: it stays
    /// unsettled through the grace period and is then voided with no record change.
    function testSourceThatNeverAdvancesEndsInAVoid() public {
        uint256 id = _open(true);
        QuickDraw.Duel memory d = qd.getDuel(id);
        for (uint64 t = d.endTime; t <= d.endTime + GRACE; t += 40) {
            vm.warp(t);
            feed.set(BTC, 150_000, d.openCoreBlock, uint64(block.timestamp) * 1000);
            vm.expectRevert(
                abi.encodeWithSelector(QuickDraw.SourceDidNotAdvance.selector, d.openCoreBlock, d.openCoreBlock)
            );
            qd.settle(id);
        }
        vm.warp(d.endTime + GRACE + 1);
        vm.prank(carol);
        qd.void(id);
        assertEq(uint8(qd.getDuel(id).status), uint8(QuickDraw.Status.Voided));
        (uint32 aw, uint32 al, uint32 ad) = _record(alice);
        (uint32 bw, uint32 bl, uint32 bd) = _record(bob);
        assertEq(aw + al + ad + bw + bl + bd, 0);
    }

    function testClosingReadFromAnEarlierCoreBlockIsRejected() public {
        uint256 id = _open(true);
        uint64 openBlock = qd.getDuel(id).openCoreBlock;
        vm.warp(block.timestamp + 60);
        feed.set(BTC, 150_000, openBlock - 1, uint64(block.timestamp) * 1000);
        vm.expectRevert(abi.encodeWithSelector(QuickDraw.SourceDidNotAdvance.selector, openBlock, openBlock - 1));
        qd.settle(id);

        // one block later is enough
        feed.set(BTC, 150_000, openBlock + 1, uint64(block.timestamp) * 1000);
        qd.settle(id);
        assertEq(qd.getDuel(id).closeCoreBlock, openBlock + 1);
    }

    // ---------------------------------------------------------------- staleness boundaries

    function testStalenessBoundaryIsExactOnBothSides() public {
        uint256 id = _challenge(true);
        uint64 nowMs = uint64(block.timestamp) * 1000;

        // one millisecond past the limit, old
        feed.set(BTC, 100_000, coreBlock + 1, nowMs - MAX_STALE_MS - 1);
        vm.prank(bob);
        vm.expectRevert(
            abi.encodeWithSelector(QuickDraw.StalePrice.selector, nowMs - MAX_STALE_MS - 1, uint256(nowMs))
        );
        qd.accept(id);

        // one millisecond past the limit, in the future
        feed.set(BTC, 100_000, coreBlock + 1, nowMs + MAX_STALE_MS + 1);
        vm.prank(bob);
        vm.expectRevert(
            abi.encodeWithSelector(QuickDraw.StalePrice.selector, nowMs + MAX_STALE_MS + 1, uint256(nowMs))
        );
        qd.accept(id);

        // exactly at the limit in the future is accepted
        feed.set(BTC, 100_000, coreBlock + 1, nowMs + MAX_STALE_MS);
        vm.prank(bob);
        qd.accept(id);
        assertEq(uint8(qd.getDuel(id).status), uint8(QuickDraw.Status.Live));
    }

    function testStaleClosingPriceIsRejectedAndTheDuelStaysLive() public {
        uint256 id = _open(true);
        vm.warp(block.timestamp + 60);
        uint64 nowMs = uint64(block.timestamp) * 1000;
        feed.set(BTC, 150_000, coreBlock + 1, nowMs - MAX_STALE_MS - 1);
        vm.expectRevert(
            abi.encodeWithSelector(QuickDraw.StalePrice.selector, nowMs - MAX_STALE_MS - 1, uint256(nowMs))
        );
        qd.settle(id);
        assertEq(uint8(qd.getDuel(id).status), uint8(QuickDraw.Status.Live));

        feed.set(BTC, 150_000, coreBlock + 1, 0);
        vm.expectRevert(QuickDraw.MissingPriceTime.selector);
        qd.settle(id);
    }

    function testFuzzStalenessWindow(int256 offsetMs) public {
        offsetMs = bound(offsetMs, -60_000, 60_000);
        uint256 id = _challenge(true);
        uint64 nowMs = uint64(block.timestamp) * 1000;
        uint64 stamp = uint64(uint256(int256(uint256(nowMs)) + offsetMs));
        feed.set(BTC, 100_000, coreBlock + 1, stamp);
        bool fresh = offsetMs >= -int256(uint256(MAX_STALE_MS)) && offsetMs <= int256(uint256(MAX_STALE_MS));
        vm.prank(bob);
        if (!fresh) vm.expectRevert(abi.encodeWithSelector(QuickDraw.StalePrice.selector, stamp, uint256(nowMs)));
        qd.accept(id);
        assertEq(uint8(qd.getDuel(id).status), uint8(fresh ? QuickDraw.Status.Live : QuickDraw.Status.Pending));
    }

    /// The largest timestamp a source can report does not overflow the comparison.
    function testHugeTimestampIsStaleNotAnOverflow() public {
        uint256 id = _challenge(true);
        feed.set(BTC, 100_000, coreBlock + 1, type(uint64).max);
        vm.prank(bob);
        vm.expectRevert(
            abi.encodeWithSelector(QuickDraw.StalePrice.selector, type(uint64).max, block.timestamp * 1000)
        );
        qd.accept(id);
    }

    // ---------------------------------------------------------------- hostile price sources

    function testZeroPriceIsRejectedAtOpenAndAtClose() public {
        ScriptedPrices src = new ScriptedPrices();
        QuickDraw q = new QuickDraw(src, GRACE, MAX_STALE_MS);
        vm.prank(alice);
        uint256 id = q.challenge(bob, BTC, true, 60, uint64(block.timestamp + 1 hours));

        src.set(0, 10, uint64(block.timestamp) * 1000);
        vm.prank(bob);
        vm.expectRevert(QuickDraw.ZeroPrice.selector);
        q.accept(id);

        src.set(100, 10, uint64(block.timestamp) * 1000);
        vm.prank(bob);
        q.accept(id);

        vm.warp(block.timestamp + 60);
        src.set(0, 11, uint64(block.timestamp) * 1000);
        vm.expectRevert(QuickDraw.ZeroPrice.selector);
        q.settle(id);
        assertEq(uint8(q.getDuel(id).status), uint8(QuickDraw.Status.Live));
    }

    /// The price read is a static call, so a source cannot call back in or change state.
    function testPriceSourceCannotReenterOrWrite() public {
        ReentrantPrices src = new ReentrantPrices();
        QuickDraw q = new QuickDraw(IHyperCorePrices(address(src)), GRACE, 0);
        src.aim(q);
        vm.prank(alice);
        uint256 id = q.challenge(address(src), BTC, true, 60, uint64(block.timestamp + 1 hours));
        // the source is the named opponent, so only the static call stops it accepting from inside
        vm.prank(address(src));
        vm.expectRevert();
        q.accept(id);
        assertEq(uint8(q.getDuel(id).status), uint8(QuickDraw.Status.Pending));
        assertEq(src.entered(), 0);
    }

    function testConstructorRejectsNoSourceAndNoGrace() public {
        vm.expectRevert(bytes("prices required"));
        new QuickDraw(IHyperCorePrices(address(0)), GRACE, MAX_STALE_MS);
        vm.expectRevert(bytes("grace required"));
        new QuickDraw(feed, 0, MAX_STALE_MS);
    }

    // ---------------------------------------------------------------- events

    function testLifecycleEvents() public {
        uint64 acceptBy = uint64(block.timestamp + 1 hours);
        vm.expectEmit(true, true, true, true);
        emit QuickDraw.Challenged(1, alice, bob, BTC, false, 60, acceptBy);
        uint256 id = _challenge(false);

        vm.expectEmit(true, true, true, true);
        emit QuickDraw.Opened(id, 100_000, coreBlock, uint64(block.timestamp), uint64(block.timestamp) + 60);
        vm.prank(bob);
        qd.accept(id);

        vm.warp(block.timestamp + 60 + GRACE + 1);
        vm.expectEmit(true, true, true, true);
        emit QuickDraw.Voided(id);
        qd.void(id);

        uint256 id2 = _challenge(true);
        vm.expectEmit(true, true, true, true);
        emit QuickDraw.Cancelled(id2);
        vm.prank(alice);
        qd.cancel(id2);
    }

    function testDrawEventNamesNobody() public {
        uint256 id = _open(true);
        vm.warp(block.timestamp + 60);
        _quote(100_000);
        vm.expectEmit(true, true, true, true);
        emit QuickDraw.Settled(id, QuickDraw.Outcome.Draw, address(0), address(0), 100_000, coreBlock);
        qd.settle(id);
    }

    // ---------------------------------------------------------------- more fuzz

    /// Settle works from the bell to the end of the grace period and at no other time.
    /// Void works only after that.
    function testFuzzSettleAndVoidWindows(uint32 duration, uint32 elapsed) public {
        duration = uint32(bound(duration, qd.MIN_DURATION(), qd.MAX_DURATION()));
        elapsed = uint32(bound(elapsed, 0, uint256(duration) + GRACE + 1 days));
        vm.prank(alice);
        uint256 id = qd.challenge(bob, BTC, true, duration, uint64(block.timestamp + 1 hours));
        vm.prank(bob);
        qd.accept(id);
        uint64 end = qd.getDuel(id).endTime;

        vm.warp(block.timestamp + elapsed);
        _quote(100_001);
        if (elapsed < duration) {
            vm.expectRevert(abi.encodeWithSelector(QuickDraw.TooEarly.selector, end));
            qd.settle(id);
            vm.expectRevert(abi.encodeWithSelector(QuickDraw.NotYetVoidable.selector, end + GRACE));
            qd.void(id);
        } else if (elapsed <= uint256(duration) + GRACE) {
            vm.expectRevert(abi.encodeWithSelector(QuickDraw.NotYetVoidable.selector, end + GRACE));
            qd.void(id);
            qd.settle(id);
            assertEq(uint8(qd.getDuel(id).status), uint8(QuickDraw.Status.Settled));
        } else {
            vm.expectRevert(abi.encodeWithSelector(QuickDraw.TooLate.selector, end + GRACE));
            qd.settle(id);
            qd.void(id);
            assertEq(uint8(qd.getDuel(id).status), uint8(QuickDraw.Status.Voided));
        }
    }

    /// The closing read is taken only from a strictly later HyperCore block.
    function testFuzzClosingCoreBlockMustBeLater(uint64 openBlock, uint64 closeBlock) public {
        feed.set(BTC, 100_000, openBlock, uint64(block.timestamp) * 1000);
        uint256 id = _challenge(true);
        vm.prank(bob);
        qd.accept(id);
        vm.warp(block.timestamp + 60);
        feed.set(BTC, 100_500, closeBlock, uint64(block.timestamp) * 1000);
        if (closeBlock <= openBlock) {
            vm.expectRevert(abi.encodeWithSelector(QuickDraw.SourceDidNotAdvance.selector, openBlock, closeBlock));
            qd.settle(id);
        } else {
            qd.settle(id);
            assertEq(qd.getDuel(id).closeCoreBlock, closeBlock);
        }
    }
}

/// A price source that returns exactly what it is told, including a zero price.
contract ScriptedPrices is IHyperCorePrices {
    uint64 price;
    uint64 coreBlock;
    uint64 coreTimeMs;

    function set(uint64 price_, uint64 coreBlock_, uint64 coreTimeMs_) external {
        (price, coreBlock, coreTimeMs) = (price_, coreBlock_, coreTimeMs_);
    }

    function markPrice(uint32) external view returns (uint64, uint64, uint64) {
        return (price, coreBlock, coreTimeMs);
    }
}

/// A price source that tries to change state and call back into Quick Draw during the read.
contract ReentrantPrices {
    QuickDraw target;
    uint256 public entered;

    function aim(QuickDraw target_) external {
        target = target_;
    }

    function markPrice(uint32) external returns (uint64, uint64, uint64) {
        entered++;
        target.accept(1);
        return (1, 1, 0);
    }
}

/// Stands in for a precompile: answers any call with the raw bytes it was primed with.
contract RawPrecompile {
    bytes out;
    bool fail;

    function prime(bytes calldata out_, bool fail_) external {
        out = out_;
        fail = fail_;
    }

    fallback() external {
        bytes memory o = out;
        bool f = fail;
        assembly {
            if f { revert(add(o, 0x20), mload(o)) }
            return(add(o, 0x20), mload(o))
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

    // ------------------------------------------------ malformed returndata, code at the address

    function _etch(address at) internal returns (RawPrecompile p) {
        vm.etch(at, address(new RawPrecompile()).code);
        p = RawPrecompile(at);
    }

    function _etchBoth(bytes memory priceOut, bytes memory blockOut) internal {
        _etch(MARK_PX).prime(priceOut, false);
        _etch(CORE_BLOCK).prime(blockOut, false);
    }

    function testEtchedPrecompileRoundTrip() public {
        _etchBoth(abi.encode(uint64(1_043_215)), abi.encode(uint64(819_495_077)));
        vm.expectCall(MARK_PX, abi.encode(uint32(7)));
        vm.expectCall(CORE_BLOCK, bytes(""));
        (uint64 price, uint64 coreBlock, uint64 coreTimeMs) = adapter.markPrice(7);
        assertEq(price, 1_043_215);
        assertEq(coreBlock, 819_495_077);
        assertEq(coreTimeMs, 0);
    }

    function testShortPriceReturnIsRejected() public {
        // a packed uint64, as a precompile with a different encoding might answer
        _etchBoth(abi.encodePacked(uint64(1_043_215)), abi.encode(uint64(100)));
        vm.expectRevert(abi.encodeWithSelector(EL1ReadPrices.MalformedRead.selector, MARK_PX, uint256(8)));
        adapter.markPrice(0);

        _etchBoth(new bytes(31), abi.encode(uint64(100)));
        vm.expectRevert(abi.encodeWithSelector(EL1ReadPrices.MalformedRead.selector, MARK_PX, uint256(31)));
        adapter.markPrice(0);
    }

    /// A longer answer, for example price plus height plus timestamp, is refused instead of
    /// being read as if the first word were the price.
    function testLongPriceReturnIsRejected() public {
        _etchBoth(abi.encode(uint64(1_043_215), uint64(100), uint64(1_800_000_000_000)), abi.encode(uint64(100)));
        vm.expectRevert(abi.encodeWithSelector(EL1ReadPrices.MalformedRead.selector, MARK_PX, uint256(96)));
        adapter.markPrice(0);
    }

    function testMalformedBlockHeightIsRejected() public {
        _etchBoth(abi.encode(uint64(1_043_215)), bytes(""));
        vm.expectRevert(abi.encodeWithSelector(EL1ReadPrices.MalformedRead.selector, CORE_BLOCK, uint256(0)));
        adapter.markPrice(0);

        _etchBoth(abi.encode(uint64(1_043_215)), new bytes(33));
        vm.expectRevert(abi.encodeWithSelector(EL1ReadPrices.MalformedRead.selector, CORE_BLOCK, uint256(33)));
        adapter.markPrice(0);
    }

    /// A word wider than uint64 is named, not truncated and not an empty revert.
    function testWordWiderThanUint64IsRejected() public {
        uint256 wide = uint256(type(uint64).max) + 1;
        _etchBoth(abi.encode(wide), abi.encode(uint64(100)));
        vm.expectRevert(abi.encodeWithSelector(EL1ReadPrices.ReadOutOfRange.selector, MARK_PX, wide));
        adapter.markPrice(0);

        _etchBoth(abi.encode(uint64(5)), abi.encode(type(uint256).max));
        vm.expectRevert(abi.encodeWithSelector(EL1ReadPrices.ReadOutOfRange.selector, CORE_BLOCK, type(uint256).max));
        adapter.markPrice(0);
    }

    function testZeroPriceOrHeightIsRejectedByTheAdapter() public {
        _etchBoth(abi.encode(uint64(0)), abi.encode(uint64(100)));
        vm.expectRevert(abi.encodeWithSelector(EL1ReadPrices.ZeroRead.selector, MARK_PX));
        adapter.markPrice(0);

        _etchBoth(abi.encode(uint64(5)), abi.encode(uint64(0)));
        vm.expectRevert(abi.encodeWithSelector(EL1ReadPrices.ZeroRead.selector, CORE_BLOCK));
        adapter.markPrice(0);
    }

    function testBlockHeightRevertIsPassedThrough() public {
        bytes memory err = abi.encodeWithSelector(EL1_UNAVAILABLE, uint256(2));
        _etch(MARK_PX).prime(abi.encode(uint64(5)), false);
        _etch(CORE_BLOCK).prime(err, true);
        vm.expectRevert(err);
        adapter.markPrice(0);
    }

    function testEmptyRevertIsStillARevert() public {
        _etch(MARK_PX).prime(bytes(""), true);
        _etch(CORE_BLOCK).prime(abi.encode(uint64(100)), false);
        vm.expectRevert(bytes(""));
        adapter.markPrice(0);
    }

    function testFuzzAnyLengthButOneWordIsRejected(bytes calldata raw) public {
        vm.assume(raw.length != 32);
        _etchBoth(raw, abi.encode(uint64(100)));
        vm.expectRevert(abi.encodeWithSelector(EL1ReadPrices.MalformedRead.selector, MARK_PX, raw.length));
        adapter.markPrice(0);
    }

    /// One word in, the same value out, or a named revert. Never a different number.
    function testFuzzOneWordIsReadExactlyOrRejected(uint256 priceWord, uint256 blockWord) public {
        _etchBoth(abi.encode(priceWord), abi.encode(blockWord));
        if (priceWord > type(uint64).max) {
            vm.expectRevert(abi.encodeWithSelector(EL1ReadPrices.ReadOutOfRange.selector, MARK_PX, priceWord));
            adapter.markPrice(0);
        } else if (priceWord == 0) {
            vm.expectRevert(abi.encodeWithSelector(EL1ReadPrices.ZeroRead.selector, MARK_PX));
            adapter.markPrice(0);
        } else if (blockWord > type(uint64).max) {
            vm.expectRevert(abi.encodeWithSelector(EL1ReadPrices.ReadOutOfRange.selector, CORE_BLOCK, blockWord));
            adapter.markPrice(0);
        } else if (blockWord == 0) {
            vm.expectRevert(abi.encodeWithSelector(EL1ReadPrices.ZeroRead.selector, CORE_BLOCK));
            adapter.markPrice(0);
        } else {
            (uint64 price, uint64 coreBlock,) = adapter.markPrice(0);
            assertEq(price, priceWord);
            assertEq(coreBlock, blockWord);
        }
    }

    /// Through the adapter the height is the only freshness signal, so a close in the same
    /// HyperCore block is refused and the duel can still be voided.
    function testSameCoreBlockCloseThroughTheAdapter() public {
        QuickDraw qd = new QuickDraw(adapter, 120, 0);
        address alice = makeAddr("alice");
        address bob = makeAddr("bob");
        _etchBoth(abi.encode(uint64(1_000_000)), abi.encode(uint64(100)));
        vm.prank(alice);
        uint256 id = qd.challenge(bob, 0, true, 60, uint64(block.timestamp + 1 hours));
        vm.prank(bob);
        qd.accept(id);

        vm.warp(block.timestamp + 60);
        RawPrecompile(MARK_PX).prime(abi.encode(uint64(1_200_000)), false);
        vm.expectRevert(abi.encodeWithSelector(QuickDraw.SourceDidNotAdvance.selector, uint64(100), uint64(100)));
        qd.settle(id);

        // a malformed closing read also leaves the duel live
        RawPrecompile(CORE_BLOCK).prime(abi.encode(uint64(101)), false);
        RawPrecompile(MARK_PX).prime(abi.encodePacked(uint64(1_200_000)), false);
        vm.expectRevert(abi.encodeWithSelector(EL1ReadPrices.MalformedRead.selector, MARK_PX, uint256(8)));
        qd.settle(id);
        assertEq(uint8(qd.getDuel(id).status), uint8(QuickDraw.Status.Live));

        vm.warp(block.timestamp + 121);
        qd.void(id);
        assertEq(uint8(qd.getDuel(id).status), uint8(QuickDraw.Status.Voided));
    }
}
