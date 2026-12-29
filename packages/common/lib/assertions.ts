const prefix = "Assertion failed";
/**
 * Throws when `condition` is falsy. A function message may return an `Error`, which is thrown as is;
 * string messages are prefixed and must be constant per call site, with variable details in `Error.cause`.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const invariant: (condition: any, message?: string | (() => string | Error)) => asserts condition = (
  condition,
  message,
) => {
  if (condition) {
    return;
  }
  const provided: string | Error | undefined = typeof message === "function" ? message() : message;
  if (provided instanceof Error) {
    throw provided;
  }
  const value: string = provided ? `${prefix}: ${provided}` : prefix;
  throw new Error(value);
};
