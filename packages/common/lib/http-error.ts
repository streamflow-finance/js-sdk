/**
 * Error for a failed HTTP response: the given message, status and body in `cause`.
 * Call only on `!res.ok`. Keep the message a literal per call site so error grouping stays stable.
 */
export const httpError = async (message: string, res: Response): Promise<Error> => {
  const body = await res.text().catch(() => "");
  return new Error(message, { cause: new Error(`${res.status} ${res.statusText} - ${body}`) });
};
