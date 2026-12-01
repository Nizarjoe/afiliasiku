import { exports } from "cloudflare:workers";

export async function api(
  path: string,
  opts: {
    method?: string;
    token?: string;
    origin?: boolean;
    body?: unknown;
    headers?: Record<string, string>;
  } = {},
): Promise<Response> {
  const headers = new Headers(opts.headers);
  if (opts.token) headers.set("cf-access-jwt-assertion", opts.token);
  if (opts.origin) headers.set("origin", "https://afiliasiku.test");
  if (opts.body !== undefined) headers.set("content-type", "application/json");
  return exports.default.fetch(
    new Request(`https://afiliasiku.test${path}`, {
      method: opts.method ?? "GET",
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    }),
  );
}

export function samplePath(path: string): string {
  return path.replaceAll(":id", "00000000-0000-4000-8000-000000000001");
}
