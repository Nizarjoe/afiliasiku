type Env = Cloudflare.Env;

declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    DEV_DB: D1Database;
    MEDIA: R2Bucket;
    BIO: KVNamespace;
    ANALYTICS: AnalyticsEngineDataset;
    PUBLISH_WORKFLOW: Workflow<PublishParams>;
    BACKUP_WORKFLOW: Workflow<BackupParams>;
    FEED_WORKFLOW: Workflow<FeedParams>;
    ASSETS: Fetcher;
    AI: {
      run(model: string, input: Record<string, unknown>): Promise<unknown>;
    };
    OWNER_EMAIL: string;
    POLICY_AUD: string;
    TEAM_DOMAIN: string;
    ACCESS_JWKS_URL: string;
    ALLOWED_ORIGIN: string;
    R2_ACCESS_KEY_ID: string;
    R2_SECRET_ACCESS_KEY: string;
    R2_ACCOUNT_ID: string;
    R2_BUCKET_NAME: string;
    MEDIA_ENC_KEY_B64: string;
    MEDIA_ENC_KEY_ID: string;
    MEDIA_ENC_KEY_B64_NEXT: string;
    MEDIA_ENC_KEY_ID_NEXT: string;
    SETUP_TOKEN: string;
    TELEGRAM_BOT_TOKEN: string;
    TELEGRAM_WEBHOOK_SECRET: string;
    TELEGRAM_ALERT_CHAT_ID: string;
    CF_API_TOKEN: string;
    CF_ACCOUNT_ID: string;
    D1_DATABASE_ID: string;
    SHOPEE_AFFILIATE_ID: string;
    TELEGRAM_ALLOW_CHAT_IDS: string;
    META_APP_ID: string;
    META_APP_SECRET: string;
    GOOGLE_CLIENT_ID: string;
    GOOGLE_CLIENT_SECRET: string;
    PINTEREST_CLIENT_ID: string;
    PINTEREST_CLIENT_SECRET: string;
    TIKTOK_CLIENT_KEY: string;
    TIKTOK_CLIENT_SECRET: string;
    PINTEREST_ENABLED: string;
    AI_MODEL: string;
  }
  interface GlobalProps {
    mainModule: typeof import("./src/worker");
  }
}

interface PublishParams {
  scheduleId: string;
  revision: number;
  platform: string;
  runAt: number;
}

interface BackupParams {
  reason: string;
}

interface FeedParams {
  importId: string;
}
