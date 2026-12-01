import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../src');
const exts = new Set(['.ts', '.tsx', '.css', '.js', '.jsx', '.mjs']);

const cliches = [
  /tingkatkan penghasilan/i,
  /tingkatkan penjualan/i,
  /solusi all-in-one/i,
  /all[- ]in[- ]one/i,
  /unlock your potential/i,
  /\bseamless\b/i,
  /revolutioni[sz]e/i,
  /revolusionerkan/i,
  /next[- ]gen/i,
  /game[- ]changer/i,
  /\bempower\b/i,
  /wujudkan impian/i,
  /maksimalkan potensi/i,
  /solusi lengkap/i,
  /satu aplikasi untuk semua/i,
  /raih kesuksesan/i,
  /\bsupercharge\b/i,
  /cutting-edge/i,
  /best-in-class/i,
  /world-class/i,
  /pengalaman terbaik/i,
  /platform terdepan/i,
  /jangan lewatkan/i,
  /mudahkan hidupmu/i,
];

const purpleWord =
  /purple|violet|magenta|indigo|blueviolet|rebeccapurple|lavender|fuchsia|from-purple|to-purple|via-purple|from-violet|to-violet|bg-gradient/i;

const gradientCall = /(?:linear|radial|conic)-gradient\([^)]*\)/gi;
const hexCall = /#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})\b/gi;
const emoji = /\p{Extended_Pictographic}/u;

/**
 * Ungu bila merah dan biru sama-sama tinggi dan hijau jelas lebih rendah.
 * Dipakai hanya di dalam pemanggilan gradient.
 */
function isPurpleHex(hex) {
  const raw = hex.slice(1);
  const body = raw.length <= 4 ? raw.slice(0, 3) : raw.slice(0, 6);
  const full =
    body.length === 3
      ? body
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : body;
  const r = Number.parseInt(full.slice(0, 2), 16);
  const g = Number.parseInt(full.slice(2, 4), 16);
  const b = Number.parseInt(full.slice(4, 6), 16);
  return r > 90 && b > 140 && b > g + 40 && r > g + 15;
}

function lineOf(text, index) {
  return text.slice(0, index).split('\n').length;
}

export function scanText(text) {
  const found = [];

  for (const rule of cliches) {
    const match = rule.exec(text);
    if (match) {
      found.push({
        kind: 'cliche',
        index: match.index,
        detail: match[0],
      });
    }
  }

  if (emoji.test(text)) {
    emoji.lastIndex = 0;
    const match = emoji.exec(text);
    if (match) {
      found.push({ kind: 'emoji', index: match.index, detail: match[0] });
    }
  }

  if (/backdrop-filter\s*:/i.test(text)) {
    const index = text.search(/backdrop-filter\s*:/i);
    found.push({ kind: 'blur', index, detail: 'backdrop-filter' });
  }
  const blur = /\bblur\s*\(/i.exec(text);
  if (blur) {
    found.push({ kind: 'blur', index: blur.index, detail: blur[0] });
  }

  gradientCall.lastIndex = 0;
  let grad = gradientCall.exec(text);
  while (grad) {
    const body = grad[0];
    hexCall.lastIndex = 0;
    const purpleHex = [...body.matchAll(hexCall)].some((item) => isPurpleHex(item[0]));
    if (purpleWord.test(body) || purpleHex) {
      found.push({ kind: 'gradient', index: grad.index, detail: body });
    }
    grad = gradientCall.exec(text);
  }

  if (/\bfrom-purple\b|\bto-violet\b|\bbg-gradient-to-/i.test(text)) {
    const index = text.search(/\bfrom-purple\b|\bto-violet\b|\bbg-gradient-to-/i);
    found.push({ kind: 'gradient', index, detail: 'kelas gradient' });
  }

  return found;
}

function walk(dir, out) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const stat = statSync(path);
    if (stat.isDirectory()) {
      walk(path, out);
      continue;
    }
    if (exts.has(extname(name))) out.push(path);
  }
}

function selfCheck() {
  const sample =
    'background: linear-gradient(90deg, purple, #7c3aed); backdrop-filter: blur(8px); solusi all-in-one 🚀';
  const kinds = new Set(scanText(sample).map((item) => item.kind));
  for (const kind of ['gradient', 'blur', 'cliche', 'emoji']) {
    if (!kinds.has(kind)) {
      console.error(`audit:slop gagal uji diri: tidak mendeteksi ${kind}`);
      process.exit(1);
    }
  }
  const hole = 'background-image: radial-gradient(circle at center, var(--hole) 4px, transparent 4.4px);';
  if (scanText(hole).some((item) => item.kind === 'gradient')) {
    console.error('audit:slop gagal uji diri: lubang papan ikut tertandai');
    process.exit(1);
  }
}

function main() {
  selfCheck();
  const files = [];
  walk(root, files);
  const problems = [];
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    for (const hit of scanText(text)) {
      problems.push(`${file}:${lineOf(text, hit.index)}  ${hit.kind}  ${hit.detail}`);
    }
  }
  if (problems.length > 0) {
    console.error('audit:slop menemukan jejak yang dilarang:\n');
    for (const line of problems) console.error(line);
    process.exit(1);
  }
  console.log(`audit:slop ok (${files.length} berkas)`);
}

main();
