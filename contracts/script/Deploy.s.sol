// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script} from "forge-std/Script.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {GiftBuckets} from "../src/GiftBuckets.sol";

/// Deploys GiftBuckets to Sepolia with ETH and Circle's test USDC.
/// Other networks are refused on purpose. Mainnet waits for the security review.
contract Deploy is Script {
    uint256 internal constant SEPOLIA = 11155111;
    /// Source: https://developers.circle.com/stablecoins/usdc-contract-addresses
    address internal constant SEPOLIA_USDC = 0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238;

    error UnsupportedNetwork(uint256 chainId);
    error UnexpectedToken(address token);

    function run() external returns (GiftBuckets gifts) {
        if (block.chainid != SEPOLIA) revert UnsupportedNetwork(block.chainid);
        IERC20Metadata usdc = IERC20Metadata(SEPOLIA_USDC);
        if (usdc.decimals() != 6 || keccak256(bytes(usdc.symbol())) != keccak256("USDC")) {
            revert UnexpectedToken(SEPOLIA_USDC);
        }
        address[] memory tokens = new address[](1);
        tokens[0] = SEPOLIA_USDC;
        vm.broadcast();
        gifts = new GiftBuckets(tokens);
    }
}
