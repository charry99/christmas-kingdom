// Typed RPC client with session + idempotency injection.
// The session token lives in localStorage; every action call carries it and
// a fresh requestId so retries/double-taps cannot duplicate rewards.
import type { Actions } from "../../server/src/actions";
import { createActionClient } from "@hatch/space-sdk/client";

const raw = createActionClient<typeof Actions>();
const TOKEN_KEY = "christmas-kingdom-session";

export function getSessionToken(): string | null {
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
}
export function setSessionToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch { /* storage unavailable; session lasts for this view only */ }
}

type RawClient = typeof raw;
export const api = new Proxy(raw, {
  get(target, prop, receiver) {
    const value = Reflect.get(target, prop, receiver) as unknown;
    if (typeof value !== "function") return value;
    return (args: Record<string, unknown> = {}) => {
      const token = getSessionToken();
      const requestId = typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
      return (value as (a: Record<string, unknown>) => unknown).call(target, {
        ...args,
        ...(token ? { sessionToken: token } : {}),
        requestId,
      });
    };
  },
}) as RawClient;

export type { ApiRequest, ApiResponse } from "@hatch/space-sdk/client";
