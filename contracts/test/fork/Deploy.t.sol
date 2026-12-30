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

    function test_RevertWhen_NotSepolia() public {
        vm.chainId(1);
        Deploy script = new Deploy();
        vm.expectRevert(abi.encodeWithSelector(Deploy.UnsupportedNetwork.selector, 1));
        script.run();
    }
}
