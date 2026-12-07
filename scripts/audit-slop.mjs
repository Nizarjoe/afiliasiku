import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const visualRoots = ["demo/src", "web"];
const codeRoots = ["src", "demo/src", "web"];
const exts = new Set([".ts", ".tsx", ".css", ".html"]);
const cliches = [
  "welcome to",
  "unlock your",
  "seamless",
  "next-gen",
  "next gen",
  "elevate your",
  "empower",
  "revolution",
  "cutting-edge",
  "game-changer",
  "supercharge",
  "world-class",
  "best-in-class",
  "one-stop",
  "selamat datang",
  "solusi terbaik",
  "solusi all-in-one",
  "all-in-one",
];
const emoji = /\p{Extended_Pictographic}/u;
const purpleGradient = /(?:linear|radial|conic)-gradient\([^)]*(?:purple|violet|magenta|indigo|#7c3aed|#8b5cf6)/i;
const anyType = /(?::\s*any\b|as\s+any\b|<any>|\bany\[\])/ ;
const todoStub = /\b(?:TODO|FIXME)\b[^\n]{0,80}\b(?:done|implemented|selesai|sudah)\b/i;

function walk(dir, found = []) {
  let entries = [];
  try {
    entries = readdirSync(dir);
  } catch {
    return found;
  }
  for (const entry of entries) {
    if (entry === "node_modules" || entry === "dist") continue;
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, found);
    else if (exts.has(path.extname(entry))) found.push(full);
  }
  return found;
}

const hits = [];

function consider(file, text) {
  if (emoji.test(text)) hits.push(`${file}: emoji`);
  const lower = text.toLowerCase();
  for (const phrase of cliches) {
    if (lower.includes(phrase)) hits.push(`${file}: cliche "${phrase}"`);
  }
  if (purpleGradient.test(text) || /bg-gradient|backdrop-filter\s*:/.test(text)) {
    hits.push(`${file}: generic gradient or blur`);
  }
}

for (const root of visualRoots) {
  for (const file of walk(root)) consider(file, readFileSync(file, "utf8"));
}

for (const root of codeRoots) {
  for (const file of walk(root)) {
    if (file.endsWith(".test.ts") || file.endsWith(".test.tsx") || file.endsWith(`${path.sep}log.ts`)) continue;
    const text = readFileSync(file, "utf8");
    if (anyType.test(text)) hits.push(`${file}: any`);
    if (/\bconsole\.log\(/.test(text)) hits.push(`${file}: console.log`);
    if (file.startsWith(`src${path.sep}`) && todoStub.test(text)) hits.push(`${file}: todo stub`);
  }
}

const hole = "background-image: radial-gradient(circle at center, var(--hole) 4px, transparent 4.4px);";
if (purpleGradient.test(hole)) {
  console.error("audit:slop self-check failed: peg hole was flagged");
  process.exit(1);
}
if (!purpleGradient.test("background: linear-gradient(90deg, purple, #7c3aed);")) {
  console.error("audit:slop self-check failed: purple gradient was missed");
  process.exit(1);
}

if (hits.length > 0) {
  console.error(hits.join("\n"));
  process.exit(1);
}
console.log("audit:slop ok");
