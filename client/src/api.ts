// Typed RPC client with session + idempotency injection.
// The session token lives in localStorage; every action call carries it.
//
// Audit Fix Batch 1 (client request safety):
// - In-flight guard: an identical action+args call while one is already
//   running returns the same promise, so double-taps cannot double-spend
//   or double-claim.
// - Stable idempotency key per user intent: the same intent keeps one
//   requestId across network retries (server processed_requests dedupes),
//   and the key is retired only after a response arrives, so the next
//   deliberate repeat of the action is a fresh intent.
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

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "undefined";
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
}

function newRequestId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
}

// Read-only / high-frequency calls are exempt from the in-flight guard:
// heartbeat sync and movement must never be coalesced into a stale call.
const EXEMPT = new Set(["getState", "sync", "move", "disconnect"]);
const inFlight = new Map<string, Promise<unknown>>();
const intentKeys = new Map<string, string>();

type RawClient = typeof raw;
export const api = new Proxy(raw, {
  get(target, prop, receiver) {
    const value = Reflect.get(target, prop, receiver) as unknown;
    if (typeof value !== "function") return value;
    return (args: Record<string, unknown> = {}) => {
      const action = String(prop);
      const signature = `${action}:${stableStringify(args)}`;
      if (!EXEMPT.has(action)) {
        const existing = inFlight.get(signature);
        if (existing) return existing;
      }
      let requestId = intentKeys.get(signature);
      if (!requestId) {
        requestId = newRequestId();
        intentKeys.set(signature, requestId);
      }
      const token = getSessionToken();
      let promise!: Promise<unknown>;
      promise = (async () => {
        try {
          const result = await (value as (a: Record<string, unknown>) => unknown).call(target, {
            ...args,
            ...(token ? { sessionToken: token } : {}),
            requestId,
          });
          // Response received: this intent is complete. A later identical
          // tap is a new intent and gets a fresh idempotency key.
          intentKeys.delete(signature);
          return result;
        } catch (error) {
          // Network/transport failure: keep the key so a retry of the same
          // intent reuses it and the server can dedupe a processed request.
          throw error;
        } finally {
          if (inFlight.get(signature) === promise) inFlight.delete(signature);
        }
      })();
      if (!EXEMPT.has(action)) inFlight.set(signature, promise);
      return promise;
    };
  },
}) as RawClient;

export type { ApiRequest, ApiResponse } from "@hatch/space-sdk/client";
