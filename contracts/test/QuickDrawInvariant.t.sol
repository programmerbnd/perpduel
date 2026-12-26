// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {QuickDraw} from "../src/quickdraw/QuickDraw.sol";
import {StandInPrices} from "../src/quickdraw/StandInPrices.sol";

/// Drives Quick Draw with random players, clocks and price moves, including a feed that
/// goes down, goes stale or stops advancing.
contract QuickDrawHandler is Test {
    QuickDraw public qd;
    StandInPrices public feed;
    address[3] public actors;

    uint32 constant BTC = 0;
    uint256 constant MAX_DUELS = 40;
    uint64 coreBlock = 1_000;

    mapping(uint256 => QuickDraw.Status) lastStatus;
    /// set if a duel ever makes a move the state machine does not allow
    bool public illegalTransition;
    uint256 public settles;
    uint256 public voids;
    uint256 public cancels;
    uint256 public accepts;

    constructor(QuickDraw qd_, StandInPrices feed_) {
        qd = qd_;
        feed = feed_;
        actors = [makeAddr("p1"), makeAddr("p2"), makeAddr("p3")];
    }

    modifier tracked() {
        _;
        uint256 n = qd.duelCount();
        for (uint256 id = 1; id <= n; id++) {
            QuickDraw.Status nowS = qd.getDuel(id).status;
            QuickDraw.Status was = lastStatus[id];
            if (nowS != was) {
                bool ok = (was == QuickDraw.Status.None && nowS == QuickDraw.Status.Pending)
                    || (was == QuickDraw.Status.Pending
                        && (nowS == QuickDraw.Status.Live || nowS == QuickDraw.Status.Cancelled))
                    || (was == QuickDraw.Status.Live
                        && (nowS == QuickDraw.Status.Settled || nowS == QuickDraw.Status.Voided));
                if (!ok) illegalTransition = true;
                lastStatus[id] = nowS;
            }
        }
    }

    function _pick(uint256 seed) internal view returns (uint256) {
        uint256 n = qd.duelCount();
        return n == 0 ? 0 : bound(seed, 1, n);
    }

    function challenge(uint256 a, uint256 b, bool long, uint32 duration, uint32 window) external tracked {
        if (qd.duelCount() >= MAX_DUELS) return;
        address from = actors[a % 3];
        address to = actors[b % 3];
        duration = uint32(bound(duration, 30, 300));
        window = uint32(bound(window, 1, 2 hours));
        vm.prank(from);
        try qd.challenge(to, BTC, long, duration, uint64(block.timestamp + window)) {} catch {}
    }

    function accept(uint256 seed, bool asOpponent, uint256 who) external tracked {
        uint256 id = _pick(seed);
        address from = asOpponent ? qd.getDuel(id).opponent : actors[who % 3];
        vm.prank(from);
        try qd.accept(id) {
            accepts++;
        } catch {}
    }

    /// The first duel at or after a random point that has the wanted status, else a random one.
    function _pickWith(uint256 seed, QuickDraw.Status want) internal view returns (uint256) {
        uint256 n = qd.duelCount();
        if (n == 0) return 0;
        uint256 start = bound(seed, 1, n);
        for (uint256 i = 0; i < n; i++) {
            uint256 id = (start - 1 + i) % n + 1;
            if (qd.getDuel(id).status == want) return id;
        }
        return start;
    }

    /// The happy path, so runs reach live and settled duels often: the named opponent
    /// accepts a pending challenge on a fresh quote.
    function acceptFresh(uint256 seed, uint64 price) external tracked {
        uint256 id = _pickWith(seed, QuickDraw.Status.Pending);
        _freshQuote(price);
        vm.prank(qd.getDuel(id).opponent);
        try qd.accept(id) {
            accepts++;
        } catch {}
    }

    /// Wait for the bell of a live duel if it has not rung, then settle on a fresh quote
    /// from a later HyperCore block. Still fails when the grace period has passed.
    function settleFresh(uint256 seed, uint64 price) external tracked {
        uint256 id = _pickWith(seed, QuickDraw.Status.Live);
        uint64 end = qd.getDuel(id).endTime;
        if (qd.getDuel(id).status == QuickDraw.Status.Live && block.timestamp < end) vm.warp(end);
        _freshQuote(price);
        try qd.settle(id) {
            settles++;
        } catch {}
    }

    /// Void a live duel, whether or not its grace period is over.
    function voidLive(uint256 seed) external tracked {
        try qd.void(_pickWith(seed, QuickDraw.Status.Live)) {
            voids++;
        } catch {}
    }

    function _freshQuote(uint64 price) internal {
        feed.setDown(false);
        coreBlock += 1;
        feed.set(BTC, uint64(bound(price, 1, 4)), coreBlock, uint64(block.timestamp * 1000));
    }

    function cancel(uint256 seed, bool asChallenger, uint256 who) external tracked {
        uint256 id = _pick(seed);
        address from = asChallenger ? qd.getDuel(id).challenger : actors[who % 3];
        vm.prank(from);
        try qd.cancel(id) {
            cancels++;
        } catch {}
    }

    function settle(uint256 seed) external tracked {
        try qd.settle(_pick(seed)) {
            settles++;
        } catch {}
    }

    function void(uint256 seed) external tracked {
        try qd.void(_pick(seed)) {
            voids++;
        } catch {}
    }

    function warp(uint256 dt) external tracked {
        vm.warp(block.timestamp + bound(dt, 0, 90));
    }

    /// A new quote. The HyperCore block may stay put, and the stamp may be old.
    function quote(uint64 price, uint8 blockStep, uint16 ageMs) external tracked {
        price = uint64(bound(price, 1, 4)); // few values, so draws happen
        coreBlock += blockStep % 3;
        feed.set(BTC, price, coreBlock, uint64(block.timestamp * 1000 - bound(ageMs, 0, 8_000)));
    }

    function setDown(bool down) external tracked {
        feed.setDown(down);
    }

    function actor(uint256 i) external view returns (address) {
        return actors[i];
    }
}

/// forge-config: default.invariant.runs = 40
/// forge-config: default.invariant.depth = 250
/// forge-config: default.invariant.fail-on-revert = true
contract QuickDrawInvariantTest is Test {
    QuickDraw qd;
    StandInPrices feed;
    QuickDrawHandler handler;

    uint32 constant GRACE = 120;

    function setUp() public {
        vm.warp(1_800_000_000);
        feed = new StandInPrices();
        qd = new QuickDraw(feed, GRACE, 5_000);
        feed.set(0, 2, 1_000, uint64(block.timestamp) * 1000);
        handler = new QuickDrawHandler(qd, feed);
        targetContract(address(handler));
    }

    /// Every settled duel adds exactly one result to each of its two players, wins equal
    /// losses, draws come in pairs, and nothing else touches a record.
    function invariant_recordsMatchSettledDuels() public view {
        uint256 settled;
        uint256 drawn;
        uint256 n = qd.duelCount();
        for (uint256 id = 1; id <= n; id++) {
            QuickDraw.Duel memory d = qd.getDuel(id);
            if (d.status == QuickDraw.Status.Settled) {
                settled++;
                if (d.outcome == QuickDraw.Outcome.Draw) drawn++;
            }
        }
        uint256 wins;
        uint256 losses;
        uint256 draws;
        for (uint256 i = 0; i < 3; i++) {
            (uint32 w, uint32 l, uint32 dr) = qd.records(handler.actor(i));
            wins += w;
            losses += l;
            draws += dr;
        }
        assertEq(wins, losses);
        assertEq(wins, settled - drawn);
        assertEq(draws, 2 * drawn);
        assertEq(settled, handler.settles());
    }

    /// What each status implies about the rest of the duel.
    function invariant_duelFieldsAgreeWithStatus() public view {
        uint256 n = qd.duelCount();
        for (uint256 id = 1; id <= n; id++) {
            QuickDraw.Duel memory d = qd.getDuel(id);
            assertTrue(d.status != QuickDraw.Status.None);
            assertTrue(d.challenger != address(0) && d.opponent != address(0) && d.challenger != d.opponent);

            bool opened = d.status == QuickDraw.Status.Live || d.status == QuickDraw.Status.Settled
                || d.status == QuickDraw.Status.Voided;
            if (opened) {
                assertGt(d.openPrice, 0);
                assertLe(d.startTime, d.acceptBy);
                assertEq(d.endTime, d.startTime + d.duration);
            } else {
                assertEq(d.openPrice, 0);
                assertEq(d.startTime, 0);
                assertEq(d.endTime, 0);
            }

            if (d.status == QuickDraw.Status.Settled) {
                assertGt(d.closePrice, 0);
                assertGt(d.closeCoreBlock, d.openCoreBlock);
                QuickDraw.Outcome expected = d.closePrice == d.openPrice
                    ? QuickDraw.Outcome.Draw
                    : (d.closePrice > d.openPrice ? QuickDraw.Outcome.LongWon : QuickDraw.Outcome.ShortWon);
                assertEq(uint8(d.outcome), uint8(expected));
            } else {
                assertEq(uint8(d.outcome), uint8(QuickDraw.Outcome.None));
                assertEq(d.closePrice, 0);
                assertEq(d.closeCoreBlock, 0);
            }

            // a live duel is never stuck: past the grace period it can always be voided
            if (d.status == QuickDraw.Status.Live && block.timestamp > uint256(d.endTime) + GRACE) {
                assertTrue(_canVoid(id));
            }
        }
    }

    function invariant_statusOnlyMovesForward() public view {
        assertFalse(handler.illegalTransition());
    }

    function _canVoid(uint256 id) internal view returns (bool ok) {
        // A static call to void fails on the state write, with no return data, only when every
        // check before it passed. That failure burns all the gas it was given, so cap it.
        bytes memory ret;
        (ok, ret) = address(qd).staticcall{gas: 50_000}(abi.encodeCall(QuickDraw.void, (id)));
        ok = !ok && ret.length == 0;
    }
}
