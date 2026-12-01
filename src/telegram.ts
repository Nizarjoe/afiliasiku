import { z } from "zod";

export const TELEGRAM_URL_MAX = 20 * 1024 * 1024;
export const TELEGRAM_MULTIPART_MAX = 50 * 1024 * 1024;

export function classifyTelegram(size: number): "url" | "multipart" | "manual" {
  if (size > TELEGRAM_MULTIPART_MAX) return "manual";
  if (size > TELEGRAM_URL_MAX) return "multipart";
  return "url";
}

export function telegramMethod(mime: string): "sendPhoto" | "sendVideo" {
  return mime.startsWith("image/") ? "sendPhoto" : "sendVideo";
}

const tgSchema = z.object({
  ok: z.literal(true),
  result: z.object({ message_id: z.number().int() }),
});

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export async function sendTelegramUrl(opts: {
  token: string;
  chatId: string;
  mime: string;
  fileUrl: string;
  fetchImpl: FetchLike;
}): Promise<string> {
  const method = telegramMethod(opts.mime);
  const field = method === "sendPhoto" ? "photo" : "video";
  const response = await opts.fetchImpl(`https://api.telegram.org/bot${opts.token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: opts.chatId, [field]: opts.fileUrl }),
  });
  const body = tgSchema.parse(await response.json());
  return String(body.result.message_id);
}

export function multipartPlan(opts: {
  boundary: string;
  chatId: string;
  field: "photo" | "video";
  filename: string;
  mime: string;
  size: number;
}): { preamble: Uint8Array; closing: Uint8Array; contentLength: number; contentType: string } {
  const preambleText =
    `--${opts.boundary}\r\n` +
    `Content-Disposition: form-data; name="chat_id"\r\n\r\n` +
    `${opts.chatId}\r\n` +
    `--${opts.boundary}\r\n` +
    `Content-Disposition: form-data; name="${opts.field}"; filename="${opts.filename}"\r\n` +
    `Content-Type: ${opts.mime}\r\n\r\n`;
  const closingText = `\r\n--${opts.boundary}--\r\n`;
  const preamble = new TextEncoder().encode(preambleText);
  const closing = new TextEncoder().encode(closingText);
  return {
    preamble,
    closing,
    contentLength: preamble.byteLength + opts.size + closing.byteLength,
    contentType: `multipart/form-data; boundary=${opts.boundary}`,
  };
}

export async function sendTelegramMultipart(opts: {
  token: string;
  chatId: string;
  mime: string;
  filename: string;
  size: number;
  stream: ReadableStream<Uint8Array>;
  fetchImpl: FetchLike;
}): Promise<{ messageId: string; contentLength: number }> {
  const method = telegramMethod(opts.mime);
  const field = method === "sendPhoto" ? "photo" : "video";
  const boundary = `afiliasiku${crypto.randomUUID().replaceAll("-", "")}`;
  const plan = multipartPlan({
    boundary,
    chatId: opts.chatId,
    field,
    filename: opts.filename,
    mime: opts.mime,
    size: opts.size,
  });
  const fixed = new FixedLengthStream(plan.contentLength);
  const writer = fixed.writable.getWriter();
  const writePromise = (async () => {
    await writer.write(plan.preamble);
    const reader = opts.stream.getReader();
    let written = 0;
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      written += next.value.byteLength;
      await writer.write(next.value);
    }
    if (written !== opts.size) throw new Error("size_mismatch");
    await writer.write(plan.closing);
    await writer.close();
  })();
  const responsePromise = opts.fetchImpl(`https://api.telegram.org/bot${opts.token}/${method}`, {
    method: "POST",
    headers: {
      "content-type": plan.contentType,
      "content-length": String(plan.contentLength),
    },
    body: fixed.readable,
  });
  const [response] = await Promise.all([responsePromise, writePromise]);
  const body = tgSchema.parse(await response.json());
  return { messageId: String(body.result.message_id), contentLength: plan.contentLength };
}
