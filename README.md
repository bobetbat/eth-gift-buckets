# ETH Gift Buckets

Fund a bucket of equal gifts in ETH, USDC or USDT. Recipients claim one gift per wallet with a shared password. The site is in English and Russian.

Live at [gift.bobetbat.dev](https://gift.bobetbat.dev). The same contract runs on two networks, and the menu in the corner switches between them:

| Network | Pages | Contract | Tokens |
|---|---|---|---|
| Ethereum mainnet | `/` | [`0x1683d24D6b8062A7696226b6B735750B44020d90`](https://etherscan.io/address/0x1683d24D6b8062A7696226b6B735750B44020d90) | ETH, USDC, USDT |
| Sepolia testnet | `/testnet` | [`0x556b7091E8F74544BDeBEd02BF3f153854934BA8`](https://sepolia.etherscan.io/address/0x556b7091E8F74544BDeBEd02BF3f153854934BA8) | ETH, test USDC |

AI reviewers who did not write the code have checked the contract and app. There has been no professional audit, so keep amounts small. See [PLAN.md](PLAN.md).

## Run it locally

Needs [Foundry](https://getfoundry.sh), Node.js and Yarn.

```bash
git submodule update --init --recursive
cd web
yarn install
yarn local
```

This starts a throwaway network with test tokens and opens the app on http://localhost:3000. To use it, add the network to MetaMask (RPC `http://127.0.0.1:8545`, chain ID 31337) and import one of Foundry's public test accounts. Never send real funds to those accounts.

## Test

```bash
cd contracts && forge test     # MAINNET_RPC_URL and SEPOLIA_RPC_URL add the tests against live networks
cd web && yarn test && yarn e2e # e2e needs Google Chrome
```

After changing the contract, run `forge build` in `contracts` and `yarn abi` in `web`.

## Deploying the contract

The contract cannot be changed after deployment. A new version means a new contract, and old buckets stay on the old one. You sign with MetaMask in your browser, so no private key leaves the wallet.

```bash
cd contracts
forge script script/Deploy.s.sol --rpc-url https://ethereum-sepolia-rpc.publicnode.com --browser --broadcast --gas-estimate-multiplier 800
```

Sepolia charges far more gas for new contracts and storage than Foundry estimates, so without the multiplier the deployment runs out of gas. Unused gas is not charged.

For mainnet, use a mainnet RPC address, leave out the multiplier and set `MAINNET_DEPLOY=yes`. The script refuses every other network. Then put the printed address in `web/src/lib/config.ts`.

## Deploying the web app

Vercel deploys `main`. The networks, contracts and tokens are set in `web/src/lib/config.ts`, so `NEXT_PUBLIC_SITE_URL` is the only setting it needs. There is no server key or fee wallet: each bucket carries the ETH that pays for its own claims.

The same file lists the free public Ethereum servers the app reads from: seven for mainnet, five for Sepolia. If one is blocked, over its limit or silent for five seconds, the app asks the next and stays with the one that answers.
