// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {Deploy} from "../../script/Deploy.s.sol";
import {GiftBuckets} from "../../src/GiftBuckets.sol";

contract DeployTest is Test {
    /// Skipped unless SEPOLIA_RPC_URL is set.
    function test_DeploysOnSepoliaWithEthAndUsdc() public {
        string memory rpc = vm.envOr("SEPOLIA_RPC_URL", string(""));
        if (bytes(rpc).length == 0) vm.skip(true);
        vm.createSelectFork(rpc);

        GiftBuckets gifts = new Deploy().run();
        assertTrue(gifts.isSupportedToken(address(0)));
        assertTrue(gifts.isSupportedToken(0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238));
        assertEq(gifts.bucketCount(), 0);
    }

    /// Skipped unless MAINNET_RPC_URL is set.
    function test_DeploysOnMainnetWithEthUsdcAndUsdt() public {
        string memory rpc = vm.envOr("MAINNET_RPC_URL", string(""));
        if (bytes(rpc).length == 0) vm.skip(true);
        vm.createSelectFork(rpc);

        GiftBuckets gifts = new Deploy().deploy(true);
        assertTrue(gifts.isSupportedToken(address(0)));
        assertTrue(gifts.isSupportedToken(0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48));
        assertTrue(gifts.isSupportedToken(0xdAC17F958D2ee523a2206206994597C13D831ec7));
        assertEq(gifts.bucketCount(), 0);
    }

    function test_RevertWhen_MainnetNotConfirmed() public {
        vm.chainId(1);
        Deploy script = new Deploy();
        vm.expectRevert(Deploy.MainnetNotConfirmed.selector);
        script.run();
    }

    function test_RevertWhen_UnknownNetwork() public {
        vm.chainId(10);
        Deploy script = new Deploy();
        vm.expectRevert(abi.encodeWithSelector(Deploy.UnsupportedNetwork.selector, 10));
        script.run();
    }
}
