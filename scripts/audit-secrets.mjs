import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const roots = ["src", "web", "test", "migrations", "scripts", ".github", "dist", "demo/src", "wrangler.jsonc"];
const patterns = [
  { name: "private-key", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: "aws-access-key", re: /AKIA[0-9A-Z]{16}/ },
  { name: "github-token", re: /ghp_[A-Za-z0-9]{20,}/ },
  { name: "slack-token", re: /xox[baprs]-[A-Za-z0-9-]{10,}/ },
  { name: "stripe-live", re: /sk_live_[A-Za-z0-9]+/ },
  { name: "service-role", re: /service_role/ },
  { name: "jwt", re: /eyJhbGciOi/ },
  { name: "telegram-bot", re: /\d{8,}:[A-Za-z0-9_-]{30,}/ },
  { name: "paid-cpu", re: /limits\.cpu_ms/ },
  { name: "paid-subrequests", re: /limits\.subrequests/ },
  { name: "run-worker-first-bool", re: /"run_worker_first"\s*:\s*true/ },
  { name: "other-project-worker", re: /affiliate-fullstack/ },
  { name: "other-project-db", re: /affiliate-db/ },
  { name: "forbidden-resource", re: /affiliate-hub|our-forever|songkok-sales-recap|affiliate-fullstack-fixed|affiliate-hub-ai|fetch-test-nz|songkok-db|affiliate-fullstack|pegboard/ },
];

function files(dir, found = []) {
  if (!existsSync(dir)) return found;
  if (statSync(dir).isFile()) {
    found.push(dir);
    return found;
  }
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry === ".wrangler") continue;
    const full = path.join(dir, entry);
    const info = statSync(full);
    if (info.isDirectory()) files(full, found);
    else if (info.size < 2_000_000) found.push(full);
  }
  return found;
}

const hits = [];
if (existsSync("supabase")) hits.push("supabase/ must not exist");
const pkg = readFileSync("package.json", "utf8");
if (pkg.includes("supabase")) hits.push("package.json mentions supabase");
const wrangler = readFileSync("wrangler.jsonc", "utf8");
if (wrangler.includes("supabase")) hits.push("wrangler.jsonc mentions supabase");

for (const root of roots) {
  for (const file of files(root)) {
    if (file.endsWith("audit-secrets.mjs")) continue;
    const text = readFileSync(file, "utf8");
    for (const pattern of patterns) {
      if (pattern.re.test(text)) hits.push(`${file}: ${pattern.name}`);
    }
  }
}

if (hits.length > 0) {
  console.error(hits.join("\n"));
  process.exit(1);
}
console.log("audit:secrets ok");
