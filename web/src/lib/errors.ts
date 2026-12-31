import { BaseError, ContractFunctionRevertedError, InsufficientFundsError, UserRejectedRequestError } from "viem";
import { ConnectorAccountNotFoundError } from "wagmi";

const messages: Record<string, string> = {
  AlreadyClaimed: "This wallet has already claimed a gift from this bucket.",
  BucketEmpty: "Every gift in this bucket has been claimed.",
  BucketClosed: "The creator has closed this bucket.",
  UnknownBucket: "This gift does not exist. Check the link you were sent.",
  WrongPassword: "That password does not match this gift. Check it and try again.",
  InvalidRecipient: "This wallet address cannot receive the gift.",
  NotCreator: "Only the wallet that created this bucket can withdraw from it.",
  UnsupportedToken: "This token is not supported.",
};

export function contractErrorName(error: unknown): string | undefined {
  if (!(error instanceof BaseError)) return undefined;
  const reverted = error.walk((e) => e instanceof ContractFunctionRevertedError);
  return reverted instanceof ContractFunctionRevertedError ? reverted.data?.errorName : undefined;
}

export const messageFor = (name: string | undefined) => (name ? messages[name] : undefined);

export function readableError(error: unknown): string {
  if (error instanceof BaseError) {
    if (error.walk((e) => e instanceof UserRejectedRequestError)) return "You declined the request in your wallet.";
    if (error.walk((e) => e instanceof InsufficientFundsError))
      return "Your wallet does not have enough ETH for this and the network fee.";
  }
  if (error instanceof ConnectorAccountNotFoundError)
    return "Your wallet changed to a different account, so the bucket was not created. Check which one is connected, then try again.";
  const known = messageFor(contractErrorName(error));
  if (known) return known;
  if (error instanceof AppError) return error.message;
  return "Something went wrong. Check your connection, then try again.";
}

/** An error whose message is already written for the person using the app. */
export class AppError extends Error {}
