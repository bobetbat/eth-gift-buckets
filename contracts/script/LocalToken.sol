// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// Free test token for the local network only.
contract LocalToken is ERC20 {
    constructor(string memory symbol_) ERC20(symbol_, symbol_) {
        _mint(msg.sender, 1_000_000e6);
    }

    /// Like the real USDT: an old approval must be cleared before a new one is accepted.
    function approve(address spender, uint256 value) public override returns (bool) {
        require(
            value == 0 || allowance(msg.sender, spender) == 0 || keccak256(bytes(symbol())) != keccak256("USDT"),
            "clear the old approval first"
        );
        return super.approve(spender, value);
    }

    function decimals() public pure override returns (uint8) {
        return 6;
    }
}
