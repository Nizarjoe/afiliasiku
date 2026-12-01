import { z } from "zod";

export const varSchema = z.object({
  OWNER_EMAIL: z.email(),
  POLICY_AUD: z.string().min(1),
  TEAM_DOMAIN: z.url(),
  ACCESS_JWKS_URL: z.url(),
  ALLOWED_ORIGIN: z.url(),
  R2_ACCESS_KEY_ID: z.string().min(1),
  R2_SECRET_ACCESS_KEY: z.string().min(1),
  R2_ACCOUNT_ID: z.string().min(1),
  R2_BUCKET_NAME: z.string().min(1),
  MEDIA_ENC_KEY_B64: z.string().min(1),
  MEDIA_ENC_KEY_ID: z.string().min(1),
  MEDIA_ENC_KEY_B64_NEXT: z.string().min(1),
  MEDIA_ENC_KEY_ID_NEXT: z.string().min(1),
  SETUP_TOKEN: z.string().min(8),
  TELEGRAM_BOT_TOKEN: z.string().min(1),
  TELEGRAM_WEBHOOK_SECRET: z.string().min(8),
  TELEGRAM_ALERT_CHAT_ID: z.string().min(1),
  CF_API_TOKEN: z.string().min(1),
  CF_ACCOUNT_ID: z.string().min(1),
  D1_DATABASE_ID: z.string().min(1),
});

export type Vars = z.infer<typeof varSchema>;

let cached: Vars | undefined;

export function readVars(env: Env): Vars {
  if (!cached) {
    const parsed = varSchema.safeParse(env);
    if (!parsed.success) {
      throw new Error("env_invalid");
    }
    cached = parsed.data;
  }
  return cached;
}

export function resetVarCache(): void {
  cached = undefined;
}
