const FRAME_MAGIC = [0x41, 0x4b, 0x42, 0x4b];
export const FRAME_CHUNK = 32 * 1024;

export type AesKey = {
  keyId: string;
  raw: Uint8Array;
};

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function timingSafeEqual(a: string, b: string): boolean {
  const left = new TextEncoder().encode(a);
  const right = new TextEncoder().encode(b);
  if (left.byteLength !== right.byteLength) return false;
  return crypto.subtle.timingSafeEqual(left, right);
}

async function importAes(raw: Uint8Array): Promise<CryptoKey> {
  if (raw.byteLength !== 32) throw new Error("aes_key_length");
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export async function encryptBytes(key: AesKey, plain: Uint8Array): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cryptoKey = await importAes(key.raw);
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, cryptoKey, plain),
  );
  return frameFromParts(key.keyId, [{ iv, cipher }]);
}

export async function decryptBytes(keys: AesKey[], payload: Uint8Array): Promise<Uint8Array> {
  const parsed = parseFrame(payload);
  const key = keys.find((item) => item.keyId === parsed.keyId);
  if (!key) throw new Error("unknown_key");
  const cryptoKey = await importAes(key.raw);
  const parts: Uint8Array[] = [];
  for (const part of parsed.parts) {
    const plain = new Uint8Array(
      await crypto.subtle.decrypt({ name: "AES-GCM", iv: part.iv }, cryptoKey, part.cipher),
    );
    parts.push(plain);
  }
  const size = parts.reduce((sum, part) => sum + part.byteLength, 0);
  const out = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}

export async function encryptStream(
  key: AesKey,
  plain: ReadableStream<Uint8Array>,
  chunkSize = FRAME_CHUNK,
): Promise<Uint8Array> {
  const cryptoKey = await importAes(key.raw);
  const reader = plain.getReader();
  const pending: Uint8Array[] = [];
  let pendingBytes = 0;
  const parts: Array<{ iv: Uint8Array; cipher: Uint8Array }> = [];
  const take = async (size: number): Promise<Uint8Array | null> => {
    while (pendingBytes < size) {
      const next = await reader.read();
      if (next.done) break;
      pending.push(next.value);
      pendingBytes += next.value.byteLength;
    }
    if (pendingBytes === 0) return null;
    const takeBytes = Math.min(size, pendingBytes);
    const out = new Uint8Array(takeBytes);
    let filled = 0;
    while (filled < takeBytes) {
      const head = pending[0];
      if (!head) break;
      const need = takeBytes - filled;
      if (head.byteLength <= need) {
        out.set(head, filled);
        filled += head.byteLength;
        pending.shift();
      } else {
        out.set(head.subarray(0, need), filled);
        pending[0] = head.subarray(need);
        filled += need;
      }
    }
    pendingBytes -= filled;
    return out;
  };
  while (true) {
    const block = await take(chunkSize);
    if (!block) break;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipher = new Uint8Array(
      await crypto.subtle.encrypt({ name: "AES-GCM", iv }, cryptoKey, block),
    );
    parts.push({ iv, cipher });
  }
  return frameFromParts(key.keyId, parts);
}

function frameFromParts(
  keyId: string,
  parts: Array<{ iv: Uint8Array; cipher: Uint8Array }>,
): Uint8Array {
  const keyBytes = new TextEncoder().encode(keyId);
  if (keyBytes.byteLength > 255) throw new Error("key_id_length");
  let size = 4 + 1 + 1 + keyBytes.byteLength;
  for (const part of parts) size += 4 + 12 + part.cipher.byteLength;
  size += 4;
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  out.set(FRAME_MAGIC, 0);
  out[4] = 1;
  out[5] = keyBytes.byteLength;
  out.set(keyBytes, 6);
  let offset = 6 + keyBytes.byteLength;
  for (const part of parts) {
    if (part.iv.byteLength !== 12) throw new Error("iv_length");
    view.setUint32(offset, part.cipher.byteLength);
    offset += 4;
    out.set(part.iv, offset);
    offset += 12;
    out.set(part.cipher, offset);
    offset += part.cipher.byteLength;
  }
  view.setUint32(offset, 0);
  return out;
}

function parseFrame(payload: Uint8Array): {
  keyId: string;
  parts: Array<{ iv: Uint8Array; cipher: Uint8Array }>;
} {
  if (payload.byteLength < 6) throw new Error("frame_short");
  if (payload[0] !== 0x41 || payload[1] !== 0x4b || payload[2] !== 0x42 || payload[3] !== 0x4b) {
    throw new Error("frame_magic");
  }
  if (payload[4] !== 1) throw new Error("frame_version");
  const keyLen = payload[5] ?? 0;
  const keyStart = 6;
  const keyEnd = keyStart + keyLen;
  if (payload.byteLength < keyEnd + 4) throw new Error("frame_short");
  const keyId = new TextDecoder().decode(payload.subarray(keyStart, keyEnd));
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  const parts: Array<{ iv: Uint8Array; cipher: Uint8Array }> = [];
  let offset = keyEnd;
  while (offset + 4 <= payload.byteLength) {
    const length = view.getUint32(offset);
    offset += 4;
    if (length === 0) {
      return { keyId, parts };
    }
    if (offset + 12 + length > payload.byteLength) throw new Error("frame_truncated");
    const iv = payload.subarray(offset, offset + 12);
    offset += 12;
    const cipher = payload.subarray(offset, offset + length);
    offset += length;
    parts.push({ iv, cipher });
  }
  throw new Error("frame_end");
}

export function keysFromEnv(env: Env): AesKey[] {
  return [
    { keyId: env.MEDIA_ENC_KEY_ID, raw: base64ToBytes(env.MEDIA_ENC_KEY_B64) },
    { keyId: env.MEDIA_ENC_KEY_ID_NEXT, raw: base64ToBytes(env.MEDIA_ENC_KEY_B64_NEXT) },
  ];
}

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(input: string): Uint8Array {
  const clean = input.replace(/=+$/g, "").toUpperCase();
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of clean) {
    const idx = BASE32.indexOf(char);
    if (idx < 0) throw new Error("base32");
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Uint8Array.from(out);
}

export async function totpCode(secret: Uint8Array, step: number, digits = 6): Promise<string> {
  const counter = new ArrayBuffer(8);
  const view = new DataView(counter);
  const high = Math.floor(step / 2 ** 32);
  const low = step >>> 0;
  view.setUint32(0, high);
  view.setUint32(4, low);
  const hmacKey = await crypto.subtle.importKey(
    "raw",
    secret,
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", hmacKey, counter));
  const offset = (mac[mac.length - 1] ?? 0) & 0x0f;
  const bin =
    (((mac[offset] ?? 0) & 0x7f) << 24) |
    ((mac[offset + 1] ?? 0) << 16) |
    ((mac[offset + 2] ?? 0) << 8) |
    (mac[offset + 3] ?? 0);
  const mod = 10 ** digits;
  return String(bin % mod).padStart(digits, "0");
}

export function totpStep(nowMs: number, period = 30): number {
  return Math.floor(nowMs / 1000 / period);
}

export function normalizeCaption(caption: string): string {
  return caption.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
}

export async function textHash(caption: string): Promise<string> {
  const normalized = normalizeCaption(caption);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalized));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
