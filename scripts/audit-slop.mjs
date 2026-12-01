import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const roots = ["web"];
const cliches = [
  "welcome to",
  "unlock your",
  "seamless",
  "next-gen",
  "next gen",
  "elevate",
  "empower",
  "revolution",
  "cutting-edge",
  "cutting edge",
  "game-changer",
  "game changer",
  "supercharge",
  "delighted",
  "world-class",
  "best-in-class",
  "one-stop",
  "streamline your",
  "robust solution",
  "selamat datang",
  "solusi terbaik",
];
const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const gradient = /gradient|bg-gradient/;

function files(dir) {
  const found = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) found.push(...files(full));
    else if (/\.(tsx|ts|css|html)$/.test(entry)) found.push(full);
  }
  return found;
}

const hits = [];
for (const root of roots) {
  for (const file of files(root)) {
    const text = readFileSync(file, "utf8");
    if (emoji.test(text)) hits.push(`${file}: emoji`);
    if (gradient.test(text)) hits.push(`${file}: gradient`);
    const lower = text.toLowerCase();
    for (const phrase of cliches) {
      if (lower.includes(phrase)) hits.push(`${file}: cliche "${phrase}"`);
    }
  }
}

if (hits.length > 0) {
  console.error(hits.join("\n"));
  process.exit(1);
}
console.log("audit:slop ok");
