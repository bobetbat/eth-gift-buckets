// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {GiftBuckets} from "../src/GiftBuckets.sol";
import {MockToken, NoReturnToken, FeeToken} from "./Mocks.sol";

abstract contract Base is Test {
    GiftBuckets gifts;
    MockToken token;
    NoReturnToken usdtLike;
    FeeToken feeToken;

    address constant ETH = address(0);
    bytes32 constant SALT = keccak256("salt");
    address creator = makeAddr("creator");
    address relayer = makeAddr("relayer");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address claimKey;
    uint256 claimPk;

    function setUp() public virtual {
        (claimKey, claimPk) = makeAddrAndKey("six random words");
        token = new MockToken();
        usdtLike = new NoReturnToken();
        feeToken = new FeeToken();
        gifts = deploy();
        vm.deal(creator, 1_000 ether);
    }

    function deploy() internal returns (GiftBuckets) {
        address[] memory tokens = new address[](3);
        tokens[0] = address(token);
        tokens[1] = address(usdtLike);
        tokens[2] = address(feeToken);
        return new GiftBuckets(tokens);
    }

    function sign(GiftBuckets g, uint256 pk, uint256 id, address to) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, g.claimDigest(id, to));
        return abi.encodePacked(r, s, v);
    }

    function sign(uint256 id, address to) internal view returns (bytes memory) {
        return sign(gifts, claimPk, id, to);
    }

    function createEth(uint96 amount, uint32 count) internal returns (uint256) {
        vm.prank(creator);
        return gifts.createBucket{value: uint256(amount) * count}(ETH, amount, count, claimKey, SALT, 0);
    }

    function createToken(uint96 amount, uint32 count) internal returns (uint256 id) {
        uint256 total = uint256(amount) * count;
        token.mint(creator, total);
        vm.startPrank(creator);
        token.approve(address(gifts), total);
        id = gifts.createBucket(address(token), amount, count, claimKey, SALT, 0);
        vm.stopPrank();
    }

    /// Submits as the relayer. The signature is built first so expectRevert applies to the claim.
    function claim(uint256 id, address to) internal {
        bytes memory sig = sign(id, to);
        vm.prank(relayer);
        gifts.claim(id, to, sig);
    }

    function claimReverts(uint256 id, address to, bytes memory sig, bytes4 err) internal {
        vm.expectRevert(err);
        vm.prank(relayer);
        gifts.claim(id, to, sig);
    }
}
