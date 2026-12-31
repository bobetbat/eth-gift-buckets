// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Errors} from "@openzeppelin/contracts/utils/Errors.sol";
import {Base} from "./Base.t.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {GiftBuckets} from "../src/GiftBuckets.sol";
import {RejectsEth, Reenterer} from "./Mocks.sol";

contract GiftBucketsTest is Base {
    // --- creating ---

    function test_CreateStoresConfigAndTakesExactEth() public {
        uint256 id = createEth(0.01 ether, 5);
        GiftBuckets.Bucket memory b = gifts.getBucket(id);
        assertEq(b.creator, creator);
        assertEq(b.token, ETH);
        assertEq(b.amountPerGift, 0.01 ether);
        assertEq(b.giftCount, 5);
        assertEq(b.claimKey, claimKey);
        assertEq(b.salt, SALT);
        assertEq(address(gifts).balance, 0.05 ether);
    }

    function test_CreateEmitsEvent() public {
        vm.expectEmit(address(gifts));
        emit GiftBuckets.BucketCreated(1, creator, ETH, 1 ether, 2, claimKey, SALT);
        createEth(1 ether, 2);
    }

    function test_CreatorCanRunSeveralDifferentBuckets() public {
        uint256 a = createEth(1 ether, 5);
        uint256 b = createToken(50e6, 4);
        claim(a, alice);
        claim(b, alice);
        assertEq(alice.balance, 1 ether);
        assertEq(token.balanceOf(alice), 50e6);
        assertEq(gifts.remainingAmount(a), 4 ether);
        assertEq(gifts.remainingAmount(b), 150e6);
    }

    function test_BucketIdsAreListedPerCreator() public {
        createEth(1, 1);
        vm.deal(alice, 1);
        vm.prank(alice);
        gifts.createBucket{value: 1}(ETH, 1, 1, claimKey, SALT, 0);
        uint256 closed = createEth(1, 1);
        vm.prank(creator);
        gifts.withdraw(closed);
        uint256[] memory ids = gifts.bucketIdsOf(creator);
        assertEq(ids.length, 2);
        assertEq(ids[0], 1);
        assertEq(ids[1], 3);
        assertEq(gifts.bucketIdsOf(alice)[0], 2);
        assertEq(gifts.bucketIdsOf(bob).length, 0);
    }

    function test_ClaimFeesGoToTheClaimKeyNotTheBucket() public {
        vm.startPrank(creator);
        vm.expectRevert(abi.encodeWithSelector(GiftBuckets.WrongEthAmount.selector, 2.1 ether, 2 ether));
        gifts.createBucket{value: 2 ether}(ETH, 1 ether, 2, claimKey, SALT, 0.1 ether);
        uint256 id = gifts.createBucket{value: 2.1 ether}(ETH, 1 ether, 2, claimKey, SALT, 0.1 ether);
        vm.stopPrank();
        assertEq(claimKey.balance, 0.1 ether);
        assertEq(address(gifts).balance, 2 ether);
        assertEq(gifts.remainingAmount(id), 2 ether);
    }

    function test_TokenBucketTakesClaimFeesInEth() public {
        token.mint(creator, 40e6);
        vm.startPrank(creator);
        token.approve(address(gifts), 40e6);
        gifts.createBucket{value: 0.1 ether}(address(token), 20e6, 2, claimKey, SALT, 0.1 ether);
        vm.stopPrank();
        assertEq(claimKey.balance, 0.1 ether);
        assertEq(address(gifts).balance, 0);
        assertEq(token.balanceOf(address(gifts)), 40e6);
    }

    function test_RevertWhen_ClaimKeyRefusesFees() public {
        vm.prank(creator);
        vm.expectRevert();
        gifts.createBucket{value: 2 ether}(ETH, 1 ether, 1, address(token), SALT, 1 ether);
    }

    function test_RecipientsAreListedPerBucket() public {
        uint256 first = createEth(1 ether, 3);
        uint256 second = createEth(1 ether, 1);
        assertEq(gifts.recipientsOf(first).length, 0);

        claim(first, alice);
        claim(second, bob);
        claim(first, bob);
        claimReverts(first, alice, sign(first, alice), GiftBuckets.AlreadyClaimed.selector);

        address[] memory list = gifts.recipientsOf(first);
        assertEq(list.length, 2);
        assertEq(list[0], alice);
        assertEq(list[1], bob);
        assertEq(gifts.recipientsOf(second).length, 1);
    }

    function test_RevertWhen_EthPaymentIsNotExact() public {
        vm.startPrank(creator);
        vm.expectRevert(abi.encodeWithSelector(GiftBuckets.WrongEthAmount.selector, 2 ether, 1 ether));
        gifts.createBucket{value: 1 ether}(ETH, 1 ether, 2, claimKey, SALT, 0);
        vm.expectRevert(abi.encodeWithSelector(GiftBuckets.WrongEthAmount.selector, 2 ether, 3 ether));
        gifts.createBucket{value: 3 ether}(ETH, 1 ether, 2, claimKey, SALT, 0);
    }

    function test_RevertWhen_EthSentWithTokenBucket() public {
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(GiftBuckets.WrongEthAmount.selector, 0, 1));
        gifts.createBucket{value: 1}(address(token), 1, 1, claimKey, SALT, 0);
    }

    function test_RevertWhen_ConfigInvalid() public {
        vm.startPrank(creator);
        vm.expectRevert(GiftBuckets.ZeroAmount.selector);
        gifts.createBucket(ETH, 0, 1, claimKey, SALT, 0);
        vm.expectRevert(GiftBuckets.ZeroGifts.selector);
        gifts.createBucket(ETH, 1, 0, claimKey, SALT, 0);
        vm.expectRevert(GiftBuckets.ZeroClaimKey.selector);
        gifts.createBucket{value: 1}(ETH, 1, 1, address(0), SALT, 0);
        vm.expectRevert(abi.encodeWithSelector(GiftBuckets.UnsupportedToken.selector, alice));
        gifts.createBucket(alice, 1, 1, claimKey, SALT, 0);
    }

    function test_RevertWhen_TokenNotApproved() public {
        token.mint(creator, 100);
        vm.prank(creator);
        vm.expectRevert();
        gifts.createBucket(address(token), 100, 1, claimKey, SALT, 0);
    }

    function test_RevertWhen_TokenTakesTransferFee() public {
        feeToken.mint(creator, 1000);
        vm.startPrank(creator);
        feeToken.approve(address(gifts), 1000);
        vm.expectRevert(abi.encodeWithSelector(GiftBuckets.WrongTokenAmount.selector, 1000, 990));
        gifts.createBucket(address(feeToken), 1000, 1, claimKey, SALT, 0);
    }

    function test_RevertWhen_DeployedWithBadTokenList() public {
        address[] memory list = new address[](2);
        list[0] = address(token);
        list[1] = address(token);
        vm.expectRevert(abi.encodeWithSelector(GiftBuckets.InvalidToken.selector, address(token)));
        new GiftBuckets(list);
        list[1] = alice; // no code
        vm.expectRevert(abi.encodeWithSelector(GiftBuckets.InvalidToken.selector, alice));
        new GiftBuckets(list);
        list[1] = ETH;
        vm.expectRevert(abi.encodeWithSelector(GiftBuckets.InvalidToken.selector, ETH));
        new GiftBuckets(list);
    }

    // --- claiming ---

    function test_ClaimPaysFixedGiftWithoutRecipientGas() public {
        uint256 id = createEth(1 ether, 2);
        vm.expectEmit(address(gifts));
        emit GiftBuckets.GiftClaimed(id, alice, 1 ether);
        claim(id, alice);
        assertEq(alice.balance, 1 ether);
        assertTrue(gifts.hasClaimed(id, alice));
    }

    function test_ClaimWorksWithTokenThatReturnsNothing() public {
        usdtLike.mint(creator, 40e6);
        vm.startPrank(creator);
        usdtLike.approve(address(gifts), 40e6);
        uint256 id = gifts.createBucket(address(usdtLike), 20e6, 2, claimKey, SALT, 0);
        vm.stopPrank();
        claim(id, alice);
        assertEq(usdtLike.balanceOf(alice), 20e6);
        vm.prank(creator);
        gifts.withdraw(id);
        assertEq(usdtLike.balanceOf(creator), 20e6);
    }

    function test_RevertWhen_WalletClaimsTwice() public {
        uint256 id = createEth(1 ether, 5);
        claim(id, alice);
        claimReverts(id, alice, sign(id, alice), GiftBuckets.AlreadyClaimed.selector);
        assertEq(alice.balance, 1 ether);
    }

    function test_RevertWhen_AllGiftsClaimed() public {
        uint256 id = createEth(1 ether, 1);
        createEth(1 ether, 1); // other bucket's ETH must stay out of reach
        claim(id, alice);
        claimReverts(id, bob, sign(id, bob), GiftBuckets.BucketEmpty.selector);
    }

    function test_RevertWhen_PasswordWrong() public {
        uint256 id = createEth(1 ether, 1);
        claimReverts(id, alice, sign(gifts, 0xBAD, id, alice), GiftBuckets.WrongPassword.selector);
        claimReverts(id, alice, "", GiftBuckets.WrongPassword.selector);
        claimReverts(id, alice, new bytes(65), GiftBuckets.WrongPassword.selector);
    }

    function test_RevertWhen_SignatureReusedElsewhere() public {
        uint256 id = createEth(1 ether, 2);
        uint256 other = createEth(1 ether, 2); // same password
        bytes memory sig = sign(id, alice);
        claimReverts(id, bob, sig, GiftBuckets.WrongPassword.selector);
        claimReverts(other, alice, sig, GiftBuckets.WrongPassword.selector);
        claimReverts(id, alice, sign(deploy(), claimPk, id, alice), GiftBuckets.WrongPassword.selector);
        vm.chainId(999);
        claimReverts(id, alice, sig, GiftBuckets.WrongPassword.selector);
    }

    function test_RevertWhen_RecipientInvalid() public {
        uint256 id = createEth(1 ether, 1);
        uint256 t = createToken(1, 1);
        claimReverts(id, address(0), sign(id, address(0)), GiftBuckets.InvalidRecipient.selector);
        claimReverts(t, address(gifts), sign(t, address(gifts)), GiftBuckets.InvalidRecipient.selector);
    }

    function test_RevertWhen_BucketUnknown() public {
        claimReverts(1, alice, sign(1, alice), GiftBuckets.UnknownBucket.selector);
        vm.expectRevert(GiftBuckets.UnknownBucket.selector);
        gifts.withdraw(1);
        vm.expectRevert(GiftBuckets.UnknownBucket.selector);
        gifts.getBucket(1);
    }

    function test_FailedEthDeliveryDoesNotUseUpAGift() public {
        uint256 id = createEth(1 ether, 1);
        address bad = address(new RejectsEth());
        claimReverts(id, bad, sign(id, bad), Errors.FailedCall.selector);
        assertFalse(gifts.hasClaimed(id, bad));
        claim(id, alice);
        assertEq(alice.balance, 1 ether);
    }

    // --- withdrawing ---

    function test_WithdrawReturnsOnlyWhatIsLeftToCreator() public {
        uint256 id = createEth(1 ether, 3);
        uint256 other = createEth(1 ether, 3);
        claim(id, alice);
        uint256 before = creator.balance;
        vm.expectEmit(address(gifts));
        emit GiftBuckets.BucketWithdrawn(id, creator, 2 ether);
        vm.prank(creator);
        gifts.withdraw(id);
        assertEq(creator.balance - before, 2 ether);
        assertEq(gifts.remainingAmount(id), 0);
        assertEq(gifts.remainingAmount(other), 3 ether);
        claimReverts(id, bob, sign(id, bob), GiftBuckets.BucketClosed.selector);
        vm.prank(creator);
        vm.expectRevert(GiftBuckets.BucketClosed.selector);
        gifts.withdraw(id);
    }

    function test_RevertWhen_NonCreatorWithdraws() public {
        uint256 id = createEth(1 ether, 1);
        vm.expectRevert(GiftBuckets.NotCreator.selector);
        gifts.withdraw(id); // the deployer has no special power
        vm.prank(alice);
        vm.expectRevert(GiftBuckets.NotCreator.selector);
        gifts.withdraw(id);
    }

    function test_RevertWhen_NothingLeftToWithdraw() public {
        uint256 id = createEth(1 ether, 1);
        claim(id, alice);
        vm.prank(creator);
        vm.expectRevert(GiftBuckets.BucketEmpty.selector);
        gifts.withdraw(id);
    }

    // --- reentrancy ---

    function test_ReentrantClaimIsBlocked() public {
        uint256 id = createEth(1 ether, 5);
        Reenterer r = new Reenterer(gifts);
        r.setPayload(abi.encodeCall(gifts.claim, (id, alice, sign(id, alice))));
        claim(id, address(r));
        assertTrue(r.attempted());
        assertFalse(r.succeeded());
        assertEq(address(r).balance, 1 ether);
        assertEq(alice.balance, 0);
        assertEq(gifts.remainingAmount(id), 4 ether);
    }

    function test_ReentrantWithdrawIsBlocked() public {
        createEth(1 ether, 5);
        Reenterer r = new Reenterer(gifts);
        uint256 id = r.create{value: 2 ether}(1 ether, 2, claimKey);
        r.setPayload(abi.encodeCall(gifts.withdraw, (id)));
        r.withdraw(id);
        assertTrue(r.attempted());
        assertFalse(r.succeeded());
        assertEq(address(r).balance, 2 ether);
        assertEq(address(gifts).balance, 5 ether);
    }

    /// Each function that sends ETH must hold the guard itself, not just fail for another reason.
    function test_GuardBlocksReentryFromEverySend() public {
        bytes4 guard = ReentrancyGuard.ReentrancyGuardReentrantCall.selector;
        uint256 other = createEth(1 ether, 5);
        bytes[3] memory calls = [
            abi.encodeCall(gifts.createBucket, (ETH, 1, 1, claimKey, SALT, 0)),
            abi.encodeCall(gifts.claim, (other, alice, sign(other, alice))),
            abi.encodeCall(gifts.withdraw, (other))
        ];
        for (uint256 i; i < calls.length; ++i) {
            Reenterer r = new Reenterer(gifts);
            r.setPayload(calls[i]);

            vm.prank(creator);
            gifts.createBucket{value: 1 ether + 1}(ETH, 1 ether, 1, address(r), SALT, 1);
            assertEq(r.failure(), guard, "createBucket");

            r = new Reenterer(gifts);
            r.setPayload(calls[i]);
            claim(other, address(r));
            assertEq(r.failure(), guard, "claim");

            r = new Reenterer(gifts);
            r.setPayload(calls[i]);
            uint256 id = r.create{value: 1 ether}(1 ether, 1, claimKey);
            r.withdraw(id);
            assertEq(r.failure(), guard, "withdraw");
        }
    }

    function test_LargestBucketDoesNotOverflow() public {
        uint96 amount = type(uint96).max;
        uint32 count = type(uint32).max;
        uint256 total = uint256(amount) * count;
        vm.deal(creator, total + amount);
        vm.prank(creator);
        uint256 id = gifts.createBucket{value: total + amount}(ETH, amount, count, claimKey, SALT, amount);
        assertEq(claimKey.balance, amount);
        claim(id, alice);
        assertEq(alice.balance, amount);
        assertEq(gifts.remainingAmount(id), total - amount);
    }
}
