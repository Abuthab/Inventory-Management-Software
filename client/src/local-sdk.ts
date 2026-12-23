// Local laptop replacement for @hatch/space-sdk/client.
// Talks to the local Express server at POST /actions with { action, args }.

export type ApiRequest<T, K extends keyof T> = T[K] extends { request: { _input: infer I } } ? I : never;
export type ApiResponse<T, K extends keyof T> = T[K] extends { response: { _output: infer O } } ? O : never;

export function createActionClient<T extends Record<string, { request: unknown; response: unknown }>>() {
  return new Proxy(
    {},
    {
      get(_target, prop) {
        if (typeof prop !== "string") return undefined;
        return async (args: Record<string, unknown> = {}) => {
          const res = await fetch("/actions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: prop, args }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
          }
          return data;
        };
      },
    },
  ) as {
    [K in keyof T]: (args: ApiRequest<T, K>) => Promise<ApiResponse<T, K>>;
  };
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

// Form-field helper: FIELDS.createBill.customerName -> { name: "customerName" }
export function actionFields<T>(): Record<string, Record<string, { name: string }>> {
  return new Proxy(
    {},
    {
      get(_t, action) {
        return new Proxy(
          {},
          {
            get(_t2, field) {
              return { name: String(field) };
            },
          },
        );
      },
    },
  ) as Record<string, Record<string, { name: string }>>;
}
