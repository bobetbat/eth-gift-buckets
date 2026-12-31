// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script} from "forge-std/Script.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {GiftBuckets} from "../src/GiftBuckets.sol";

/// Deploys GiftBuckets with ETH and a fixed token list for each network. Other networks are refused.
/// The list can never change after deployment. Mainnet also needs MAINNET_DEPLOY=yes, so it cannot happen by accident.
contract Deploy is Script {
    uint256 internal constant MAINNET = 1;
    uint256 internal constant SEPOLIA = 11155111;
    /// Source for USDC: https://developers.circle.com/stablecoins/usdc-contract-addresses
    address internal constant SEPOLIA_USDC = 0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238;
    address internal constant MAINNET_USDC = 0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48;
    /// Source: https://tether.to/en/supported-protocols
    address internal constant MAINNET_USDT = 0xdAC17F958D2ee523a2206206994597C13D831ec7;

    error UnsupportedNetwork(uint256 chainId);
    error UnexpectedToken(address token);
    error MainnetNotConfirmed();

    function run() external returns (GiftBuckets) {
        bool confirmed = keccak256(bytes(vm.envOr("MAINNET_DEPLOY", string("")))) == keccak256("yes");
        return deploy(confirmed);
    }

    function deploy(bool mainnetConfirmed) public returns (GiftBuckets gifts) {
        address[] memory tokens;
        if (block.chainid == SEPOLIA) {
            tokens = new address[](1);
            tokens[0] = _checked(SEPOLIA_USDC, "USDC");
        } else if (block.chainid == MAINNET) {
            if (!mainnetConfirmed) revert MainnetNotConfirmed();
            tokens = new address[](2);
            tokens[0] = _checked(MAINNET_USDC, "USDC");
            tokens[1] = _checked(MAINNET_USDT, "USDT");
        } else {
            revert UnsupportedNetwork(block.chainid);
        }
        vm.broadcast();
        gifts = new GiftBuckets(tokens);
    }

    function _checked(address token, string memory symbol) private view returns (address) {
        IERC20Metadata t = IERC20Metadata(token);
        if (t.decimals() != 6 || keccak256(bytes(t.symbol())) != keccak256(bytes(symbol))) revert UnexpectedToken(token);
        return token;
    }
}
