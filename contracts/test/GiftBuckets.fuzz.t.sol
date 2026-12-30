// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Base} from "./Base.t.sol";
import {GiftBuckets} from "../src/GiftBuckets.sol";

contract GiftBucketsFuzzTest is Base {
    /// Every unit put in comes out: claimed gifts plus the withdrawal equal the deposit.
    function testFuzz_DepositEqualsClaimsPlusWithdrawal(uint96 amount, uint32 count, uint8 claims, bool useToken)
        public
    {
        amount = uint96(bound(amount, 1, type(uint96).max));
        count = uint32(bound(count, 1, type(uint32).max));
        uint256 n = bound(claims, 0, count < 8 ? count : 8);
        uint256 total = uint256(amount) * count;
        vm.deal(creator, total);
        uint256 id = useToken ? createToken(amount, count) : createEth(amount, count);
        uint256 creatorBefore = bal(useToken, creator);

        for (uint256 i; i < n; ++i) {
            address to = vm.addr(1000 + i);
            claim(id, to);
            assertEq(bal(useToken, to), amount);
        }
        uint256 left = total - n * amount;
        assertEq(gifts.remainingAmount(id), left);
        if (left > 0) {
            vm.prank(creator);
            gifts.withdraw(id);
        }
        assertEq(bal(useToken, creator) - creatorBefore, left);
        assertEq(bal(useToken, address(gifts)), 0);
    }

    function testFuzz_OnlyTheBucketKeyCanAuthorize(uint256 pk, address to) public {
        pk = boundPrivateKey(pk);
        vm.assume(pk != claimPk && to != address(0) && to != address(gifts));
        uint256 id = createToken(1, 1);
        claimReverts(id, to, sign(gifts, pk, id, to), GiftBuckets.WrongPassword.selector);
    }

    function testFuzz_ArbitrarySignatureBytesFail(bytes calldata sig) public {
        uint256 id = createEth(1, 1);
        claimReverts(id, alice, sig, GiftBuckets.WrongPassword.selector);
    }

    function testFuzz_OnlyCreatorWithdraws(address caller) public {
        vm.assume(caller != creator);
        uint256 id = createEth(1, 1);
        vm.prank(caller);
        vm.expectRevert(GiftBuckets.NotCreator.selector);
        gifts.withdraw(id);
    }

    function bal(bool useToken, address who) private view returns (uint256) {
        return useToken ? token.balanceOf(who) : who.balance;
    }
}
