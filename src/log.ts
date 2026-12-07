const REDACT = new Set([
  "caption",
  "token",
  "authorization",
  "email",
  "secret",
  "password",
  "jwt",
  "cookie",
  "code",
  "refresh_token",
  "access_token",
]);

export type LogFields = Record<string, string | number | boolean | null>;

export function log(level: "info" | "error", event: string, fields: LogFields = {}): void {
  const safe: LogFields = {};
  for (const [key, value] of Object.entries(fields)) {
    if (REDACT.has(key.toLowerCase())) continue;
    safe[key] = value;
  }
  console.log(JSON.stringify({ level, event, ...safe }));
}
