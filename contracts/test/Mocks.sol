// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {GiftBuckets} from "../src/GiftBuckets.sol";

contract MockToken is ERC20 {
    constructor() ERC20("Mock", "MOCK") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

/// Takes 1% of every transfer.
contract FeeToken is MockToken {
    function _update(address from, address to, uint256 value) internal override {
        if (from == address(0) || to == address(0)) return super._update(from, to, value);
        uint256 fee = value / 100;
        super._update(from, to, value - fee);
        super._update(from, address(0), fee);
    }
}

/// Like USDT: transfer functions return nothing.
contract NoReturnToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function approve(address spender, uint256 amount) external {
        allowance[msg.sender][spender] = amount;
    }

    function transfer(address to, uint256 amount) external {
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
    }

    function transferFrom(address from, address to, uint256 amount) external {
        allowance[from][msg.sender] -= amount;
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
    }
}

contract RejectsEth {}

/// Re-enters with a prepared call when it receives ETH, and records whether that call got through.
contract Reenterer {
    GiftBuckets private immutable gifts;
    bytes private payload;
    bool public attempted;
    bool public succeeded;
    bytes4 public failure;

    constructor(GiftBuckets gifts_) {
        gifts = gifts_;
    }

    function setPayload(bytes calldata payload_) external {
        payload = payload_;
    }

    function create(uint96 amount, uint32 count, address key) external payable returns (uint256) {
        return gifts.createBucket{value: msg.value}(address(0), amount, count, key, bytes32(0), 0);
    }

    function withdraw(uint256 id) external {
        gifts.withdraw(id);
    }

    receive() external payable {
        attempted = true;
        (bool ok, bytes memory result) = address(gifts).call(payload);
        if (ok) succeeded = true;
        else failure = bytes4(result);
    }
}
