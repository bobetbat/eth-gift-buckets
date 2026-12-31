// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {Base} from "./Base.t.sol";
import {GiftBuckets} from "../src/GiftBuckets.sol";
import {MockToken} from "./Mocks.sol";

/// Drives random creates, claims and withdrawals from several creators in ETH and a token.
contract Handler is Test {
    GiftBuckets immutable gifts;
    MockToken immutable token;
    uint256 constant PK = 0xA11CE;

    mapping(uint256 id => uint256) public paidOut;
    mapping(uint256 id => mapping(address => uint256)) public paidTo;
    uint256 public claims;
    uint256 public repeatsPaid;

    constructor(GiftBuckets gifts_, MockToken token_) {
        gifts = gifts_;
        token = token_;
    }

    function create(uint256 who, uint96 amount, uint32 count, bool useToken) external {
        address creator = vm.addr(1 + who % 3);
        amount = uint96(bound(amount, 1, 1e24));
        count = uint32(bound(count, 1, 6));
        uint256 total = uint256(amount) * count;
        vm.startPrank(creator);
        if (useToken) {
            token.mint(creator, total);
            token.approve(address(gifts), total);
            gifts.createBucket(address(token), amount, count, vm.addr(PK), 0, 0);
        } else {
            vm.deal(creator, creator.balance + total + 7);
            gifts.createBucket{value: total + 7}(address(0), amount, count, vm.addr(PK), 0, 7);
        }
        vm.stopPrank();
    }

    function claim(uint256 idSeed, uint256 whoSeed) external {
        if (gifts.bucketCount() == 0) return;
        uint256 id = 1 + idSeed % gifts.bucketCount();
        address to = vm.addr(100 + whoSeed % 8);
        GiftBuckets.Bucket memory b = gifts.getBucket(id);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(PK, gifts.claimDigest(id, to));
        uint256 before = bal(b.token, to);
        bool repeat = paidTo[id][to] > 0;
        try gifts.claim(id, to, abi.encodePacked(r, s, v)) {
            uint256 got = bal(b.token, to) - before;
            assertEq(got, b.amountPerGift);
            if (repeat) ++repeatsPaid;
            paidTo[id][to] += got;
            paidOut[id] += got;
            ++claims;
        } catch {
            assertTrue(repeat || b.closed || b.claimedCount == b.giftCount, "valid claim refused");
        }
    }

    function withdraw(uint256 idSeed, uint256 whoSeed) external {
        if (gifts.bucketCount() == 0) return;
        uint256 id = 1 + idSeed % gifts.bucketCount();
        address caller = vm.addr(1 + whoSeed % 3);
        GiftBuckets.Bucket memory b = gifts.getBucket(id);
        uint256 before = bal(b.token, caller);
        vm.prank(caller);
        try gifts.withdraw(id) {
            assertEq(caller, b.creator, "non-creator withdrew");
            paidOut[id] += bal(b.token, caller) - before;
        } catch {
            assertTrue(caller != b.creator || b.closed || b.claimedCount == b.giftCount, "valid withdraw refused");
        }
    }

    function bal(address t, address who) private view returns (uint256) {
        return t == address(0) ? who.balance : token.balanceOf(who);
    }
}

contract GiftBucketsInvariantTest is Base {
    Handler handler;

    function setUp() public override {
        super.setUp();
        handler = new Handler(gifts, token);
        targetContract(address(handler));
    }

    /// The contract holds exactly what it owes, separately for ETH and the token.
    function invariant_HoldsExactlyWhatItOwes() public view {
        uint256 ethOwed;
        uint256 tokenOwed;
        for (uint256 id = 1; id <= gifts.bucketCount(); ++id) {
            if (gifts.getBucket(id).token == ETH) ethOwed += gifts.remainingAmount(id);
            else tokenOwed += gifts.remainingAmount(id);
        }
        assertEq(address(gifts).balance, ethOwed);
        assertEq(token.balanceOf(address(gifts)), tokenOwed);
    }

    /// Payouts plus what remains always equal the bucket's own deposit.
    function invariant_BucketNeverPaysMoreThanItsDeposit() public view {
        for (uint256 id = 1; id <= gifts.bucketCount(); ++id) {
            GiftBuckets.Bucket memory b = gifts.getBucket(id);
            assertEq(handler.paidOut(id) + gifts.remainingAmount(id), uint256(b.amountPerGift) * b.giftCount);
        }
    }

    function invariant_RecipientListMatchesClaimCount() public view {
        for (uint256 id = 1; id <= gifts.bucketCount(); ++id) {
            assertEq(gifts.recipientsOf(id).length, gifts.getBucket(id).claimedCount);
        }
    }

    function invariant_NoWalletIsPaidTwice() public view {
        assertEq(handler.repeatsPaid(), 0);
    }
}
