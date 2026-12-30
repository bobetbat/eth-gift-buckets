#!/usr/bin/env bash
# Starts a throwaway local network, deploys the contract and two test tokens, then runs the app.
# The keys below are Foundry's public test keys. Never use them on a real network.
set -euo pipefail
cd "$(dirname "$0")/.."
port="${PORT:-3000}"
rpc_port="${RPC_PORT:-8545}"
rpc="http://127.0.0.1:$rpc_port"
deployer=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80

anvil --port "$rpc_port" --silent &
anvil_pid=$!
trap 'kill $anvil_pid 2>/dev/null || true' EXIT INT TERM
until cast chain-id --rpc-url "$rpc" >/dev/null 2>&1; do sleep 0.2; done

deploy() { (cd ../contracts && forge create --rpc-url "$rpc" --private-key "$deployer" --broadcast --json "$@") | sed -n 's/.*"deployedTo": *"\([^"]*\)".*/\1/p'; }
usdc=$(deploy script/LocalToken.sol:LocalToken --constructor-args USDC)
usdt=$(deploy script/LocalToken.sol:LocalToken --constructor-args USDT)
gifts=$(deploy src/GiftBuckets.sol:GiftBuckets --constructor-args "[$usdc,$usdt]")
[ -n "$gifts" ] || { echo "Deployment failed" >&2; exit 1; }
echo "GiftBuckets $gifts on $rpc"

export NEXT_PUBLIC_CHAIN_ID=31337 NEXT_PUBLIC_RPC_URL="$rpc" NEXT_PUBLIC_SITE_URL="http://localhost:$port"
export NEXT_PUBLIC_CONTRACT_ADDRESS="$gifts" NEXT_PUBLIC_USDC_ADDRESS="$usdc" NEXT_PUBLIC_USDT_ADDRESS="$usdt"
export RELAYER_PRIVATE_KEY=0x2a871d0798f97d79848a013d4936a73bf4cc922c825d33c1cf7073dff6d409c6 RELAYER_CREATORS="*"
if [ "${1:-}" = "--production" ]; then
  yarn next build
  yarn next start --port "$port"
else
  yarn next dev --port "$port"
fi
