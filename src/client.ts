import * as core from "@actions/core";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly reason?: string,
  ) {
    super(message);
  }
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Minimal fetch wrapper: base url, bearer key, JSON, retries on 429/5xx and network errors (3x: 2, 4, 8 s). */
export class Client {
  private readonly base: string;
  constructor(
    apiUrl: string,
    private readonly key: string,
  ) {
    this.base = apiUrl.replace(/\/+$/, "");
    core.setSecret(key);
  }

  async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      let res: Response | undefined;
      try {
        res = await fetch(`${this.base}${path}`, {
          method,
          headers: {
            authorization: `Bearer ${this.key}`,
            accept: "application/json",
            ...(body !== undefined ? { "content-type": "application/json" } : {}),
          },
          ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        });
      } catch (err) {
        if (attempt >= 3) throw new ApiError(0, `Cannot reach ${this.base}: ${String(err)}`);
      }
      if (res && (res.status === 429 || res.status >= 500) && attempt < 3) {
        await sleep(2000 * 2 ** attempt);
        continue;
      }
      if (!res) {
        await sleep(2000 * 2 ** attempt);
        continue;
      }
      const text = await res.text();
      let json: unknown;
      try {
        json = text ? JSON.parse(text) : undefined;
      } catch {
        json = undefined;
      }
      if (!res.ok) {
        const e = (json as { error?: { message?: string; details?: { reason?: string } } } | undefined)
          ?.error;
        throw new ApiError(
          res.status,
          e?.message ?? `HTTP ${res.status} from ${method} ${path}`,
          e?.details?.reason,
        );
      }
      return json as T;
    }
  }

  get = <T>(path: string) => this.request<T>("GET", path);
  post = <T>(path: string, body?: unknown) => this.request<T>("POST", path, body ?? {});
}
