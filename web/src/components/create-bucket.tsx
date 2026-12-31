"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { BaseError, type Hash, InsufficientFundsError, UserRejectedRequestError, erc20Abi } from "viem";
import { ConnectorAccountNotFoundError, useBalance, useConfig, useReadContract } from "wagmi";
import { getConnection, readContract, switchChain, writeContract } from "wagmi/actions";
import { ETH, chain, contractAddress, pathTo, tokens } from "@/lib/config";
import { readableError } from "@/lib/errors";
import { claimFeeReserve } from "@/lib/fees";
import { formatAmount, formatBalance, formatUsd, parseAmount } from "@/lib/format";
import { contract, usePrices, useWallet } from "@/lib/hooks";
import { deriveClaimAccount, generatePassword, randomSalt } from "@/lib/password";
import { type Payment, forgetPayment, recallPayment, rememberPassword, rememberPayment } from "@/lib/session";
import { Unconfirmed, bucketFrom, confirmed } from "@/lib/tx";
import { Button, CopyButton, GiftSlots, Notice } from "./ui";

const MAX_GIFTS = 1_000;
const MAX_AMOUNT = BigInt(2) ** BigInt(96) - BigInt(1);
const ZERO = BigInt(0);

export function CreateBucket() {
  const router = useRouter();
  const config = useConfig();
  const prices = usePrices();
  const { address } = useWallet();
  const id = useId();

  const [symbol, setSymbol] = useState(ETH.symbol);
  const [countText, setCountText] = useState("5");
  const [amountText, setAmountText] = useState("");
  const [password, setPassword] = useState("");
  const [saved, setSaved] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [payment, setPayment] = useState<Payment | undefined>(() => recallPayment(address));

  const token = tokens.find((t) => t.symbol === symbol) ?? ETH;
  const isEth = token === ETH;
  const ethBalance = useBalance({ address, chainId: chain.id, query: { enabled: Boolean(address) } });
  const tokenBalance = useReadContract({
    address: token.address,
    abi: erc20Abi,
    chainId: chain.id,
    functionName: "balanceOf",
    args: address && [address],
    query: { enabled: !isEth && Boolean(address) },
  });
  const balance = isEth ? ethBalance.data?.value : tokenBalance.data;

  const count = /^\d{1,4}$/.test(countText) ? Number(countText) : 0;
  const amount = parseAmount(amountText, token.decimals) ?? ZERO;
  const total = amount * BigInt(count);
  const price = prices?.[token.symbol];
  const feePerGift = useQuery({
    queryKey: ["claim-fee-reserve"],
    queryFn: () => claimFeeReserve(config),
    // What the person agreed to must not change while their wallet is asking them to confirm it.
    enabled: !progress,
    refetchInterval: 30_000,
  }).data;
  const claimFees = feePerGift === undefined ? undefined : feePerGift * BigInt(count);

  const countError = countText && (count < 1 || count > MAX_GIFTS) ? `Enter a number from 1 to ${MAX_GIFTS}.` : "";
  const amountError =
    amountText.trim() && (amount === ZERO || amount > MAX_AMOUNT)
      ? `Enter an amount above zero with up to ${token.decimals} decimals, like 1.5 or 1000.`
      : "";
  const tooMuch = balance !== undefined && total > balance;
  const ethNeeded = (isEth ? total : ZERO) + (claimFees ?? ZERO);
  const noFeeEth = !tooMuch && total > ZERO && ethBalance.data !== undefined && ethNeeded > ethBalance.data.value;
  const valid = count >= 1 && count <= MAX_GIFTS && amount > ZERO && amount <= MAX_AMOUNT && !tooMuch && !noFeeEth;

  function keepPayment(next: Payment) {
    rememberPayment(next);
    setPayment(next);
  }

  function dropPayment(old: Payment) {
    forgetPayment(old);
    setPayment(undefined);
  }

  /** Another tab may have paid since this page opened. Shows that payment instead of making a second one. */
  function alreadyPaying() {
    const unfinished = recallPayment(address);
    if (!unfinished) return false;
    setPayment(unfinished);
    setPassword("");
    setSaved(false);
    setProgress("");
    return true;
  }

  /** Opens the bucket once the payment is confirmed. While that is unknown, the page never offers to pay again. */
  async function finish(paid: Payment) {
    setError("");
    setProgress("Filling your bucket");
    try {
      const bucketId = await bucketFrom(config, paid);
      if (paid.password) rememberPassword(bucketId, paid.password);
      forgetPayment(paid);
      router.push(pathTo(`/buckets/${bucketId}`));
    } catch (e) {
      if (!(e instanceof Unconfirmed)) {
        dropPayment(paid);
        setPassword(paid.password ?? "");
        setError(readableError(e));
      }
      setProgress("");
    }
  }

  async function submit() {
    if (!address || claimFees === undefined) return;
    setError("");
    if (alreadyPaying()) return;
    try {
      if (getConnection(config).chainId !== chain.id) {
        setProgress(`Switch to ${chain.name} in your wallet`);
        await switchChain(config, { chainId: chain.id });
      }

      setProgress("Preparing the password");
      const salt = randomSalt();
      const claimKey = (await deriveClaimAccount(password, salt)).address;

      if (!isEth) {
        const erc20 = { address: token.address, abi: erc20Abi, chainId: chain.id, account: address } as const;
        const allowance = await readContract(config, {
          ...erc20,
          functionName: "allowance",
          args: [address, contractAddress],
        });
        if (allowance < total) {
          if (allowance > ZERO) {
            // USDT only accepts a new approval after the old one is cleared.
            setProgress(`Clear the old ${token.symbol} approval in your wallet`);
            await confirmed(
              config,
              await writeContract(config, { ...erc20, functionName: "approve", args: [contractAddress, ZERO] }),
            );
          }
          setProgress(`Step 1 of 2: approve ${formatAmount(total, token)} in your wallet`);
          const approval = await writeContract(config, {
            ...erc20,
            functionName: "approve",
            args: [contractAddress, total],
          });
          setProgress("Waiting for the approval to go through");
          await confirmed(config, approval);
        }
      }

      if (alreadyPaying()) return;
      setProgress(`${isEth ? "" : "Step 2 of 2: "}Confirm ${formatAmount(total, token)} plus ${formatBalance(claimFees, ETH)} for claim fees in your wallet`);
      const paid: Payment = { creator: address, claimKey, password };
      rememberPayment(paid); // before asking, in case this tab closes while the wallet is open
      let hash: Hash;
      try {
        hash = await writeContract(config, {
          ...contract,
          account: address, // the wallet that started, even if another one is picked meanwhile
          functionName: "createBucket",
          args: [token.address, amount, count, claimKey, salt, claimFees],
          value: ethNeeded,
        });
      } catch (e) {
        const refused =
          e instanceof ConnectorAccountNotFoundError || // stopped before the wallet was asked
          (e instanceof BaseError &&
            e.walk((cause) => cause instanceof UserRejectedRequestError || cause instanceof InsufficientFundsError));
        if (refused) dropPayment(paid);
        else keepPayment(paid); // any other error leaves it unclear whether the wallet sent it
        throw e;
      }
      keepPayment({ ...paid, hash });
      await finish({ ...paid, hash });
    } catch (e) {
      setError(readableError(e));
      setProgress("");
    }
  }

  const field =
    "min-h-12 w-full rounded-xl border border-field-line bg-surface px-4 text-lg aria-invalid:border-danger";

  const summary = (
    <aside className="h-fit rounded-2xl bg-sunken p-5 lg:sticky lg:top-6" aria-label="Bucket summary">
      <p className="text-sm text-muted">Gifts total</p>
      <p className="text-2xl font-bold break-words" data-testid="total">
        {formatAmount(total, token)}
      </p>
      <p className="min-h-6 text-muted">{total > ZERO && formatUsd(total, token, price)}</p>
      {count > 0 && count <= MAX_GIFTS && (
        <div className="mt-4 grid gap-2">
          <GiftSlots total={count} claimed={0} />
          <p className="text-sm text-muted">
            {count} {count === 1 ? "gift" : "gifts"}
            {amount > ZERO && ` of ${formatAmount(amount, token)}`}, one per wallet
          </p>
        </div>
      )}
      {total > ZERO && claimFees !== undefined && (
        <div className="mt-4 border-t border-line pt-4">
          <p className="font-semibold" data-testid="claim-fees">
            + {formatBalance(claimFees, ETH)} for claim fees
          </p>
          <p className="text-sm text-muted">
            {prices?.ETH ? `${formatUsd(claimFees, ETH, prices.ETH)}. `.replace(/^a/, "A") : ""}This lets people claim without owning any ETH. You can take back what
            is not used.
          </p>
        </div>
      )}
      <p className="mt-4 text-sm text-muted">Your wallet also shows its own network fee before you confirm.</p>
    </aside>
  );

  if (payment && !progress) {
    return (
      <section className="max-w-xl">
        <h1 className="text-2xl font-bold">We are still checking your payment</h1>
        <p className="mt-2 text-muted">
          {payment.hash
            ? "Your wallet sent it, but we could not confirm it yet."
            : "We could not tell whether your wallet sent it."}{" "}
          {payment.password
            ? "Keep the password below, because it opens the bucket once the payment goes through."
            : "Keep the password you saved, because it opens the bucket once the payment goes through."}
        </p>
        {payment.password && (
          <p className="mt-5 rounded-2xl border border-line bg-surface p-5 text-xl font-semibold break-words select-all">
            {payment.password}
          </p>
        )}
        <div className="mt-4 grid gap-3 sm:flex">
          <Button onClick={() => finish(payment)}>Check again</Button>
          {payment.password && <CopyButton value={payment.password} label="Copy password" />}
        </div>
        <div className="mt-8 border-t border-line pt-6">
          <p className="text-muted">
            Only start again if your wallet shows that this payment failed or was cancelled. Otherwise you could pay
            twice.
          </p>
          <Button
            variant="secondary"
            className="mt-3"
            onClick={() => {
              dropPayment(payment);
              setPassword("");
              setSaved(false);
              setError("");
            }}
          >
            It failed, start again
          </Button>
        </div>
      </section>
    );
  }

  if (payment && !password) {
    // Checking again after a reload: there is nothing to fill in, so only show the progress.
    return (
      <section className="max-w-xl" aria-live="polite">
        <h1 className="text-2xl font-bold">We are still checking your payment</h1>
        <div className="mt-4">
          <Notice>{progress}</Notice>
        </div>
      </section>
    );
  }

  if (password) {
    return (
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem] lg:gap-10">
        <section>
          <h1 className="text-2xl font-bold">Save the gift password</h1>
          <p className="mt-2 max-w-prose text-muted">
            Everyone uses this password to claim. It cannot be recovered or changed, so keep a copy before you pay.
          </p>
          <p
            data-testid="password"
            className="mt-5 rounded-2xl border border-line bg-surface p-5 text-xl font-semibold break-words select-all"
          >
            {password}
          </p>
          <div className="mt-3 grid gap-3 sm:flex">
            <CopyButton value={password} label="Copy password" />
            <Button
              variant="secondary"
              disabled={Boolean(progress)}
              onClick={async () => {
                setPassword(await generatePassword());
                setSaved(false);
              }}
            >
              Make a different one
            </Button>
          </div>
          <p className="mt-4 max-w-prose text-sm text-muted">
            Anyone with the password can claim, and one person could use several wallets. Only share it with people you
            trust.
          </p>
          <label className="mt-5 flex min-h-12 items-center gap-3 font-semibold">
            <input
              type="checkbox"
              checked={saved}
              disabled={Boolean(progress)}
              onChange={(e) => setSaved(e.target.checked)}
              className="size-6 shrink-0 accent-brand"
            />
            I have saved the password
          </label>
          <div className="mt-4 grid gap-3 sm:flex sm:flex-row-reverse sm:justify-end">
            <Button disabled={!saved || !valid || claimFees === undefined} busy={Boolean(progress)} onClick={submit}>
              Create bucket
            </Button>
            <Button variant="secondary" disabled={Boolean(progress)} onClick={() => setPassword("")}>
              Change gifts
            </Button>
          </div>
          <div aria-live="polite" className="mt-3">
            {progress && <Notice>{progress}</Notice>}
          </div>
          {error && <Notice tone="error">{error}</Notice>}
        </section>
        {summary}
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem] lg:gap-10">
      <form
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          if (valid) setPassword(await generatePassword());
        }}
      >
        <h1 className="text-2xl font-bold">New bucket</h1>
        {error && (
          <div className="mt-4">
            <Notice tone="error">{error}</Notice>
          </div>
        )}
        <div className="mt-6 grid gap-5">
          <div>
            <label htmlFor={`${id}token`} className="font-semibold">
              Token
            </label>
            <div className="relative mt-1.5">
              <select
                id={`${id}token`}
                value={symbol}
                onChange={(e) => setSymbol(e.target.value)}
                className={`${field} appearance-none pr-12`}
              >
                {tokens.map((t) => (
                  <option key={t.symbol} value={t.symbol}>
                    {t.symbol} ({t.name})
                  </option>
                ))}
              </select>
              <svg
                viewBox="0 0 16 16"
                aria-hidden
                className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 fill-none stroke-current stroke-2"
              >
                <path d="m3 6 5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <p className="mt-1.5 text-sm text-muted">
              {balance !== undefined && `You have ${formatBalance(balance, token)}. `}
              {!isEth &&
                `People will need a little ETH later to send ${token.symbol} on. ETH is easier for a first gift.`}
            </p>
          </div>
          <div>
            <label htmlFor={`${id}count`} className="font-semibold">
              Number of gifts
            </label>
            <input
              id={`${id}count`}
              inputMode="numeric"
              autoComplete="off"
              value={countText}
              onChange={(e) => setCountText(e.target.value.trim())}
              aria-invalid={Boolean(countError)}
              aria-describedby={`${id}count-error`}
              className={`${field} mt-1.5`}
            />
            <p id={`${id}count-error`} className="mt-1.5 text-sm text-danger empty:hidden">
              {countError}
            </p>
          </div>
          <div>
            <label htmlFor={`${id}amount`} className="font-semibold">
              Amount in each gift
            </label>
            <div className="relative mt-1.5">
              <input
                id={`${id}amount`}
                inputMode="decimal"
                autoComplete="off"
                placeholder={isEth ? "0.01" : "20"}
                value={amountText}
                onChange={(e) => setAmountText(e.target.value)}
                aria-invalid={Boolean(amountError)}
                aria-describedby={`${id}amount-help`}
                className={`${field} pr-20 placeholder:text-muted`}
              />
              <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center font-semibold text-muted">
                {token.symbol}
              </span>
            </div>
            <p
              id={`${id}amount-help`}
              className={`mt-1.5 min-h-5 text-sm ${amountError ? "text-danger" : "text-muted"}`}
            >
              {amountError || (amount > ZERO && formatUsd(amount, token, price))}
            </p>
          </div>
        </div>
        <div className="mt-4 lg:hidden">{summary}</div>
        {tooMuch && (
          <div className="mt-4">
            <Notice tone="error">That is more than the {formatBalance(balance ?? ZERO, token)} in your wallet.</Notice>
          </div>
        )}
        {noFeeEth && (
          <div className="mt-4">
            <Notice tone="error">You need a little more ETH in your wallet to cover the claim fees.</Notice>
          </div>
        )}
        <Button type="submit" disabled={!valid} className="mt-5 w-full sm:w-auto">
          Continue
        </Button>
      </form>
      <div className="hidden lg:block">{summary}</div>
    </div>
  );
}
