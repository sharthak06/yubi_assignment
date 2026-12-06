import type { ErrorBody } from "../../backend/modules/pricing/pricing.interface.ts";

/** Field path as the API names it ("termSheet.faceValue") → its first message. */
export type FieldErrors = Readonly<Record<string, string>>;

/** Every failed call becomes one of these. status 0 means the server was never reached. */
export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly fieldErrors: FieldErrors;

  constructor(code: string, message: string, status: number, fieldErrors: FieldErrors = {}) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

export function toFieldErrors(details: ReadonlyArray<{ path: string; message: string }>): FieldErrors {
  const out: Record<string, string> = {};
  for (const d of details) out[d.path] ??= d.message;
  return out;
}

/** Maps a non-2xx response onto ApiError, trusting the body only if it has the {error:{code,message}} shape. */
export function errorFrom(status: number, body: unknown): ApiError {
  const e = (body as { error?: Partial<ErrorBody> } | null)?.error;
  if (e && typeof e.code === "string" && typeof e.message === "string") {
    return new ApiError(e.code, e.message, status, toFieldErrors(Array.isArray(e.details) ? e.details : []));
  }
  return new ApiError(`HTTP_${status}`, `The server answered with status ${status}.`, status);
}

export const CONNECTION_MESSAGE = "Cannot reach the pricing server. Check that it is running, then try again.";

/** JSON in, JSON out. Rethrows aborts untouched so callers can ignore superseded requests. */
export async function apiFetch<T>(path: string, init: { body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const post = init.body !== undefined;
  let res: Response;
  try {
    res = await fetch(path, {
      method: post ? "POST" : "GET",
      headers: post ? { "content-type": "application/json" } : undefined,
      body: post ? JSON.stringify(init.body) : undefined,
      signal: init.signal,
    });
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    throw new ApiError("CONNECTION", CONNECTION_MESSAGE, 0);
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) throw errorFrom(res.status, body);
  if (body === null) throw new ApiError("BAD_RESPONSE", "The server sent a response that is not JSON.", res.status);
  return body as T;
}

export const isAbort = (error: unknown): boolean => (error as Error | null)?.name === "AbortError";
