# ETH Gift Buckets

Fund a bucket of equal gifts in ETH, USDC or USDT. Recipients claim one gift per wallet with a shared password.

The contract and web app work on a local network. The contract is on the Sepolia test network at [`0x862e65B7F87571D41b53773FA72cd315fcb37b9e`](https://sepolia.etherscan.io/address/0x862e65B7F87571D41b53773FA72cd315fcb37b9e). It is not on mainnet and has not been independently reviewed. See [PLAN.md](PLAN.md).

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

## Deploying the contract to Sepolia

This signs with MetaMask in your browser, so no private key leaves the wallet. The wallet needs a little Sepolia ETH.

```bash
cd contracts
forge script script/Deploy.s.sol --rpc-url https://ethereum-sepolia-rpc.publicnode.com --browser --broadcast --gas-estimate-multiplier 800
```

Sepolia charges far more gas for new contracts and storage than Foundry estimates, so without the multiplier the deployment runs out of gas. Unused gas is not charged.

The script refuses every other network. Set the printed address as `NEXT_PUBLIC_CONTRACT_ADDRESS`.

## Deploying the web app

Copy `web/.env.example` for the settings. The free-claim server needs its own wallet with only a small fee balance. It must run behind a proxy that sets `x-forwarded-for` itself; otherwise callers can fake it and avoid the claim limit.
