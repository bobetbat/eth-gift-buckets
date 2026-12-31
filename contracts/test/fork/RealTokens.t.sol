// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {GiftBuckets} from "../../src/GiftBuckets.sol";

/// Uses the real mainnet USDC and USDT contracts. Skipped unless MAINNET_RPC_URL is set.
contract RealTokensForkTest is Test {
    using SafeERC20 for IERC20;

    address constant USDC = 0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48;
    address constant USDT = 0xdAC17F958D2ee523a2206206994597C13D831ec7;

    function test_UsdcFullCycle() public {
        _cycle(USDC);
    }

    function test_UsdtFullCycle() public {
        _cycle(USDT);
    }

    function _cycle(address token) private {
        string memory rpc = vm.envOr("MAINNET_RPC_URL", string(""));
        if (bytes(rpc).length == 0) vm.skip(true);
        vm.createSelectFork(rpc);

        address[] memory tokens = new address[](2);
        tokens[0] = USDC;
        tokens[1] = USDT;
        GiftBuckets gifts = new GiftBuckets(tokens);
        address creator = makeAddr("gift creator");
        address recipient = makeAddr("gift recipient");
        (address key, uint256 pk) = makeAddrAndKey("password");

        deal(token, creator, 100e6);
        vm.startPrank(creator);
        IERC20(token).forceApprove(address(gifts), 100e6);
        uint256 id = gifts.createBucket(token, 20e6, 5, key, 0, 0);
        vm.stopPrank();
        assertEq(IERC20(token).balanceOf(creator), 0);

        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, gifts.claimDigest(id, recipient));
        gifts.claim(id, recipient, abi.encodePacked(r, s, v));
        assertEq(IERC20(token).balanceOf(recipient), 20e6);

        vm.prank(creator);
        gifts.withdraw(id);
        assertEq(IERC20(token).balanceOf(creator), 80e6);
        assertEq(IERC20(token).balanceOf(address(gifts)), 0);
    }
}
