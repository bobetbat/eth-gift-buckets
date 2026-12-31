# ETH Gift Buckets: plan

Status, 2026-12-31: the contract is live on Ethereum mainnet and Sepolia. AI reviewers who did not write the code have checked the contract and web app. No professional audit has been done.

## Goal

A creator funds a bucket with ETH, USDC or USDT. People who have never used crypto install MetaMask, enter a password and receive a fixed gift in their own wallet.

## Rules

1. A creator can open any number of buckets, each with its own settings. Example: 5 gifts of 20 USDC, then 4 gifts of 0.03 ETH.
2. The creator picks a token from a dropdown, with ETH as the default, then sets the number of gifts and the amount per gift in that token. These cannot change after funding.
3. The app shows an approximate US dollar value for information only. It never converts or changes the amount.
4. Recipients never see or send an amount. The contract decides it.
5. Everyone in a bucket uses the same password. Each wallet can claim once per bucket.
6. Only the bucket's creator can withdraw what is left, at any time, and only to the creator's wallet.
7. The contract checks the password. Bypassing the web page gains nothing.

## Accepted risk: one shared password

A contract can recognize a wallet but not a person. Anyone who knows the password can claim with several wallets, or pass the password on. The creator chose a shared password for simplicity and accepts this. The dashboard shows claims as they arrive, and the creator can withdraw the rest at any time.

## How it works

### Creator

1. Connect a wallet.
2. Choose a token (ETH by default), the number of gifts and the amount per gift. The app shows the total and its approximate dollar value.
3. The app generates one password in the browser. The creator saves it before funding.
4. Press **Create bucket**. The wallet asks to transfer the exact total plus the claim fees. ETH takes one confirmation. USDC and USDT normally take two: approve the exact total, then create the bucket.
5. Share the link and password. A dashboard shows claimed and unclaimed gifts and a Withdraw button.

### Recipient

1. Open the link and tap **Connect wallet**. On a phone this opens the MetaMask app to approve, then the person returns to the same page. If MetaMask does not open within a few seconds, the same button becomes **Get MetaMask** and leads to the phone's app store. Back from there, it is **Connect wallet** again.
2. See the connected address.
3. Enter the password and press **Claim gift**.

There is no amount field and no network fee to pay. The first MetaMask connection needs its own approval. The page states that it will never ask for a recovery phrase.

### Pages

| Address | Who it is for | What it shows |
|---|---|---|
| `/` | Creators | Only the connected wallet's buckets |
| `/new` | Creators | Token, gifts and amount, then the password and payment |
| `/buckets/[id]` | That bucket's creator | Progress, sharing, claims and withdrawal |
| `/gift/[id]` | Recipients | The gift and one password field, with no links to creator pages |

These pages use Ethereum mainnet. The same pages under `/testnet` use Sepolia and say so at the top. A menu in the corner of the creator pages switches between them.

Every page comes in English and Russian. A first visit follows the browser's language, with English for everyone else. The switch is in the creators' menu and at the top of the gift page, and the choice is remembered. Links are the same in both languages. The texts are in `web/src/lib/i18n`.

## How the password is enforced

The password never goes onchain. Bots could copy a plain password from a pending transaction and claim every gift.

1. The password is six random words, about 77 bits. The app generates it, so creators cannot choose a weak one.
2. The browser derives a signing key from the password and a random bucket salt, using a slow key-derivation function.
3. The bucket stores only the key's public address and the salt.
4. At claim time the key signs an EIP-712 message containing the bucket ID and the recipient's address. The network and contract address are part of the signature domain.
5. The contract verifies the signature, marks the wallet as used, then sends the gift.

A copied signature can only pay the address already named in it.

The password must be strong because the key's address is public, so anyone can test guesses offline.

## Contract

One Solidity contract, [GiftBuckets.sol](contracts/src/GiftBuckets.sol), holds every bucket. It has no owner, upgrade path, pause switch or fee, so nobody, including its deployer, can move another creator's money.

| Function | Who calls it | What it does |
|---|---|---|
| `createBucket(token, amountPerGift, giftCount, claimKey, salt, claimFees)` | Any creator | Takes exactly `amountPerGift × giftCount` of the token, plus `claimFees` in ETH, which it forwards to the claim key. Rejects unsupported tokens, zero values and tokens that arrive short. |
| `claim(bucketId, recipient, signature)` | The bucket's claim key, or anyone | Verifies the password signature, enforces one gift per wallet, and pays the fixed gift to `recipient`. |
| `withdraw(bucketId)` | That bucket's creator | Closes the bucket and returns the remaining funds to the creator. |

The contract also lists each creator's bucket IDs, so the app can show "My buckets" without a separate index.

Each action emits an event. If a creator loses their wallet, nobody can recover the unclaimed funds. Withdrawals go only to the creating wallet, so a smart contract wallet that cannot receive ETH must not create an ETH bucket. Adding an administrator would fix that but would let the administrator take funds, so this plan does not.

### Tokens

The supported list is fixed when the contract is deployed: ETH, plus USDC and USDT on mainnet. Without an administrator, adding a token means deploying a new contract. Old buckets keep working.

- USDC: `0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48`
- USDT: `0xdAC17F958D2ee523a2206206994597C13D831ec7`

The issuers of USDC and USDT can freeze addresses. If they froze this contract, its buckets in that token would be stuck.

A recipient of USDC or USDT also needs a little ETH to send it onward. For a first gift, ETH is simpler.

### Safety properties covered by tests

- The contract holds exactly what it owes, for ETH and tokens separately.
- A bucket never pays out more than was put into it, or touches another bucket's funds.
- A wallet cannot claim twice from one bucket.
- Nobody except the creator can withdraw, and a closed bucket cannot pay.
- A signature fails for another recipient, bucket, contract or network.
- Reentrancy attempts and recipients that reject ETH cannot corrupt the accounting.
- Real USDC and USDT contracts complete a full create, claim and withdraw cycle on a mainnet fork.

The contract updates state before sending ETH, uses a reentrancy guard, and relies on OpenZeppelin for signature and guard code.

## Network fees

New wallets have no ETH, so the creator pays for claims when creating the bucket. There is no server or separate fee wallet.

- The creator approves one payment: the gifts plus a small fee reserve in ETH. The contract forwards the reserve to the bucket's claim key.
- When someone claims, their browser derives that key from the password and uses it to pay the network fee.
- Everyone claiming shares that key and its transaction order. If a claim gets stuck because fees rose, the next person's browser replaces it with a higher fee, and the replaced claim is sent again.
- The reserve is three times the current price of the gas each claim may need. The creator can top it up, and can take back what is left with the gift password.
- If the reserve runs out, anyone with ETH can submit the signed claim and pay the fee.

Accepted risk: anyone who knows the password controls the reserve and could take it. It is small, and the gifts themselves stay protected by the contract.

Claims measured on Sepolia use up to 571,000 gas, against about 144,000 under mainnet's current rules. The app reserves 800,000 per gift on every network, so open buckets keep working if mainnet adopts Sepolia's prices.

## What stays public

Wallet addresses, gift amounts and claim times are visible onchain to anyone. The app keeps recipients' names out of the contract.

## Technology

- Contract: Solidity, Foundry, OpenZeppelin.
- Web app: Next.js, TypeScript, viem and wagmi.
- Network: Sepolia for testing, then Ethereum mainnet.

## Build steps

1. **Contract (done).** Contract, unit, fuzz, invariant and fork tests, and static analysis.
2. **Web app (done).** Creator and recipient screens, tested at phone and desktop sizes. Still to test on a phone inside the real MetaMask app.
3. **Claim fees (done).** Paid by the creator from a reserve on the bucket's claim key.
4. **Test network (done).** Deployed to Sepolia, and a 5-gift bucket was claimed through the live site. Still to do with people who have not used MetaMask.
5. **Security review (done by AI reviewers).** They did not write the code. Their findings were fixed and rechecked.
6. **Mainnet (contract deployed).** Publish the source on Etherscan. Start with one small bucket before a $100 one. The owner reviews and signs every mainnet transaction.

Automated tests and an AI review do not equal a professional audit. Get one before opening the app to other creators or holding large sums.

## Not in the first version

Tokens other than ETH, USDC and USDT, random gift sizes, other networks, scheduled expiry, public sign-up for creators.

## Existing options checked

| Option | Why it does not fit |
|---|---|
| Mask Network RedPacket | Closest match. Its contract is on Ethereum mainnet and supports equal ETH shares, a password-derived key and one claim per wallet. But refunds wait for expiry, a single wallet can upgrade the mainnet contract, and only one fixed address can pay fees for recipients. We have not confirmed that a current app can create such a packet. |
| Bitget Wallet gifts | Equal gifts and prepaid fees, but recipients must use Bitget Wallet. No password is described. |
| CLAIMA | Password-protected links, but on Robinhood Chain. |
| Linkdrop | Claim links to any address, but its documented networks exclude Ethereum mainnet. |

Sources: [Mask contract](https://github.com/DimensionDev/RedPacket), [Bitget](https://web3.bitget.com/en/academy/bitget-wallet-crypto-red-packet-how-to-send-and-claim-digital-gifts), [CLAIMA](https://claima.vercel.app), [Linkdrop](https://github.com/LinkdropHQ/linkdrop-sdk).
