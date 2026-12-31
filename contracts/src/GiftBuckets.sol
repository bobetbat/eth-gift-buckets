// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Address} from "@openzeppelin/contracts/utils/Address.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";

/// @title GiftBuckets
/// @notice Holds buckets of equal gifts in ETH or a supported token. Recipients claim with a shared password.
/// @dev The password never reaches the chain. It derives a signing key offchain; the bucket stores that key's
///      address, and the key signs each (bucketId, recipient) pair. The contract has no owner, upgrade path,
///      pause or fee. The supported tokens are fixed at deployment.
///      "One gift per wallet" is enforced here. "One gift per person" cannot be: anyone who knows the password
///      can claim with several wallets.
contract GiftBuckets is EIP712, ReentrancyGuard {
    using SafeERC20 for IERC20;

    struct Bucket {
        address creator;
        uint96 amountPerGift;
        address token;
        uint32 giftCount;
        uint32 claimedCount;
        bool closed;
        address claimKey;
        bytes32 salt;
    }

    /// @notice Stands for native ETH in `token` fields.
    address public constant ETH = address(0);
    bytes32 public constant CLAIM_TYPEHASH = keccak256("Claim(uint256 bucketId,address recipient)");

    /// @notice Number of buckets created. Bucket IDs run from 1 to this value.
    uint256 public bucketCount;
    /// @notice Whether a bucket may be created with this token. Fixed at deployment.
    mapping(address token => bool) public isSupportedToken;
    /// @notice Whether a wallet has already claimed from a bucket.
    mapping(uint256 bucketId => mapping(address wallet => bool)) public hasClaimed;
    mapping(uint256 bucketId => Bucket) private _buckets;
    mapping(address creator => uint256[]) private _bucketIds;
    mapping(uint256 bucketId => address[]) private _recipients;

    event TokenSupported(address indexed token);
    event BucketCreated(
        uint256 indexed bucketId,
        address indexed creator,
        address indexed token,
        uint256 amountPerGift,
        uint256 giftCount,
        address claimKey,
        bytes32 salt
    );
    event GiftClaimed(uint256 indexed bucketId, address indexed recipient, uint256 amount);
    event BucketWithdrawn(uint256 indexed bucketId, address indexed creator, uint256 amount);

    error UnsupportedToken(address token);
    error InvalidToken(address token);
    error ZeroAmount();
    error ZeroGifts();
    error ZeroClaimKey();
    error WrongEthAmount(uint256 expected, uint256 received);
    error WrongTokenAmount(uint256 expected, uint256 received);
    error UnknownBucket();
    error BucketClosed();
    error BucketEmpty();
    error AlreadyClaimed();
    error InvalidRecipient();
    error WrongPassword();
    error NotCreator();

    /// @param tokens ERC-20 tokens to support besides ETH. Must be standard tokens that do not rebase.
    constructor(address[] memory tokens) EIP712("GiftBuckets", "1") {
        isSupportedToken[ETH] = true;
        emit TokenSupported(ETH);
        for (uint256 i; i < tokens.length; ++i) {
            address token = tokens[i];
            if (token.code.length == 0 || isSupportedToken[token]) revert InvalidToken(token);
            isSupportedToken[token] = true;
            emit TokenSupported(token);
        }
    }

    /// @notice Create and fund a bucket. For tokens, first approve this contract for the exact total.
    /// @param token `ETH` or a supported token.
    /// @param amountPerGift Amount each recipient gets, in the token's smallest unit.
    /// @param giftCount Number of gifts.
    /// @param claimKey Address of the key derived from the password and `salt`.
    /// @param salt Random value mixed into the password derivation.
    /// @param claimFees ETH forwarded to `claimKey`, which pays the network fee for each claim. Anyone who knows the
    ///        password controls it, so keep it small. It is not part of the bucket and `withdraw` does not return it.
    function createBucket(
        address token,
        uint96 amountPerGift,
        uint32 giftCount,
        address claimKey,
        bytes32 salt,
        uint96 claimFees
    ) external payable nonReentrant returns (uint256 bucketId) {
        if (!isSupportedToken[token]) revert UnsupportedToken(token);
        if (amountPerGift == 0) revert ZeroAmount();
        if (giftCount == 0) revert ZeroGifts();
        if (claimKey == address(0)) revert ZeroClaimKey();

        uint256 total = uint256(amountPerGift) * giftCount;
        uint256 expectedEth = (token == ETH ? total : 0) + claimFees;
        if (msg.value != expectedEth) revert WrongEthAmount(expectedEth, msg.value);

        bucketId = ++bucketCount;
        _buckets[bucketId] = Bucket({
            creator: msg.sender,
            amountPerGift: amountPerGift,
            token: token,
            giftCount: giftCount,
            claimedCount: 0,
            closed: false,
            claimKey: claimKey,
            salt: salt
        });
        _bucketIds[msg.sender].push(bucketId);
        emit BucketCreated(bucketId, msg.sender, token, amountPerGift, giftCount, claimKey, salt);

        if (token != ETH) {
            // A token that takes a transfer fee would leave the bucket short, so require the full amount.
            uint256 balanceBefore = IERC20(token).balanceOf(address(this));
            IERC20(token).safeTransferFrom(msg.sender, address(this), total);
            uint256 received = IERC20(token).balanceOf(address(this)) - balanceBefore;
            if (received != total) revert WrongTokenAmount(total, received);
        }
        if (claimFees != 0) Address.sendValue(payable(claimKey), claimFees);
    }

    /// @notice Send one gift to `recipient`. Anyone may submit it, so the claim key can pay the network fee.
    /// @param signature Signature by the bucket's claim key over `claimDigest(bucketId, recipient)`.
    function claim(uint256 bucketId, address recipient, bytes calldata signature) external nonReentrant {
        Bucket storage bucket = _existing(bucketId);
        if (bucket.closed) revert BucketClosed();
        if (bucket.claimedCount == bucket.giftCount) revert BucketEmpty();
        if (recipient == address(0) || recipient == address(this)) revert InvalidRecipient();
        if (hasClaimed[bucketId][recipient]) revert AlreadyClaimed();

        (address signer, ECDSA.RecoverError err,) = ECDSA.tryRecover(claimDigest(bucketId, recipient), signature);
        if (err != ECDSA.RecoverError.NoError || signer != bucket.claimKey) revert WrongPassword();

        hasClaimed[bucketId][recipient] = true;
        ++bucket.claimedCount;
        _recipients[bucketId].push(recipient);
        uint256 amount = bucket.amountPerGift;
        emit GiftClaimed(bucketId, recipient, amount);

        _send(bucket.token, recipient, amount);
    }

    /// @notice Close a bucket and return every unclaimed gift to its creator.
    function withdraw(uint256 bucketId) external nonReentrant {
        Bucket storage bucket = _existing(bucketId);
        if (msg.sender != bucket.creator) revert NotCreator();
        if (bucket.closed) revert BucketClosed();
        uint256 amount = _remaining(bucket);
        if (amount == 0) revert BucketEmpty();

        bucket.closed = true;
        emit BucketWithdrawn(bucketId, msg.sender, amount);

        _send(bucket.token, msg.sender, amount);
    }

    function getBucket(uint256 bucketId) external view returns (Bucket memory) {
        return _existing(bucketId);
    }

    /// @notice IDs of every bucket `creator` has made, oldest first.
    function bucketIdsOf(address creator) external view returns (uint256[] memory) {
        return _bucketIds[creator];
    }

    /// @notice Every wallet that claimed from a bucket, in order.
    function recipientsOf(uint256 bucketId) external view returns (address[] memory) {
        return _recipients[bucketId];
    }

    /// @notice Unclaimed amount still held for a bucket.
    function remainingAmount(uint256 bucketId) external view returns (uint256) {
        return _remaining(_existing(bucketId));
    }

    /// @notice EIP-712 digest that the bucket's claim key signs for `recipient`.
    function claimDigest(uint256 bucketId, address recipient) public view returns (bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(CLAIM_TYPEHASH, bucketId, recipient)));
    }

    function _existing(uint256 bucketId) private view returns (Bucket storage bucket) {
        bucket = _buckets[bucketId];
        if (bucket.creator == address(0)) revert UnknownBucket();
    }

    function _remaining(Bucket storage bucket) private view returns (uint256) {
        if (bucket.closed) return 0;
        return uint256(bucket.amountPerGift) * (bucket.giftCount - bucket.claimedCount);
    }

    function _send(address token, address to, uint256 amount) private {
        if (token == ETH) Address.sendValue(payable(to), amount);
        else IERC20(token).safeTransfer(to, amount);
    }
}
