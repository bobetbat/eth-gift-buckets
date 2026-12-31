import { BaseError, ContractFunctionRevertedError, InsufficientFundsError, UserRejectedRequestError } from "viem";
import { ConnectorAccountNotFoundError } from "wagmi";
import type { ErrorKey, Messages } from "./i18n";

export function contractErrorName(error: unknown): string | undefined {
  if (!(error instanceof BaseError)) return undefined;
  const reverted = error.walk((e) => e instanceof ContractFunctionRevertedError);
  return reverted instanceof ContractFunctionRevertedError ? reverted.data?.errorName : undefined;
}

export function readableError(error: unknown, { errors }: Messages): string {
  if (error instanceof AppError) return errors[error.key];
  if (error instanceof ConnectorAccountNotFoundError) return errors.walletChanged;
  if (error instanceof BaseError) {
    if (error.walk((e) => e instanceof UserRejectedRequestError)) return errors.declined;
    if (error.walk((e) => e instanceof InsufficientFundsError)) return errors.notEnoughEth;
  }
  const name = contractErrorName(error);
  return name && Object.hasOwn(errors, name) ? errors[name as ErrorKey] : errors.unknown;
}

/** An error with its own sentence for the person using the app, in every language. */
export class AppError extends Error {
  constructor(readonly key: ErrorKey) {
    super(key);
  }
}
