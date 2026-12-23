// Typed RPC client. Types come straight from `server/src/actions.ts`.
// POSTs { action, args } to the local server's /actions endpoint.
import type { Actions } from "../../server/src/actions";
import { createActionClient } from "./local-sdk";

const rawApi = createActionClient<Actions>();

// Inject the server-issued staff session token (from PIN login) into every
// action call. The server verifies it and enforces owner/cashier access.
export const api = new Proxy(rawApi, {
  get(target, prop, receiver) {
    const value = Reflect.get(target, prop, receiver) as unknown;
    if (typeof value !== "function") return value;
    return (args: Record<string, unknown> = {}) => {
      let authToken = "";
      let storeId = 1;
      try {
        authToken = sessionStorage.getItem("shop-auth") ?? "";
        storeId = Number(localStorage.getItem("shop-store-id")) || 1;
      } catch { /* defaults */ }
      return (value as (a: Record<string, unknown>) => unknown).call(target, { ...args, authToken, storeId });
    };
  },
}) as typeof rawApi;

export type { ApiRequest, ApiResponse } from "./local-sdk";
