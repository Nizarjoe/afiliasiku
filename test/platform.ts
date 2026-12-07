export type RecordedCall = {
  url: string;
  method: string;
  contentRange: string | null;
  contentLength: string | null;
  contentType: string | null;
  bodyLength: number;
  bodyText: string;
};

export type YoutubeState = {
  received: number;
  total: number;
  inits: number;
  probes: number;
  puts: number;
  videos: number;
  ranges: string[];
};

async function readBody(body: BodyInit | null | undefined): Promise<{ bytes: number; text: string }> {
  if (body == null) return { bytes: 0, text: "" };
  if (typeof body === "string") return { bytes: new TextEncoder().encode(body).byteLength, text: body };
  if (body instanceof URLSearchParams) {
    const text = body.toString();
    return { bytes: text.length, text };
  }
  if (body instanceof ArrayBuffer) {
    return { bytes: body.byteLength, text: new TextDecoder().decode(body) };
  }
  if (ArrayBuffer.isView(body)) {
    const view = new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
    return { bytes: view.byteLength, text: new TextDecoder().decode(view) };
  }
  if (body instanceof ReadableStream) {
    const reader = body.getReader();
    let bytes = 0;
    const chunks: Uint8Array[] = [];
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      bytes += next.value.byteLength;
      if (bytes <= 1024 * 1024) chunks.push(next.value);
    }
    const text = chunks.length === 0 ? "" : new TextDecoder().decode(concat(chunks));
    return { bytes, text };
  }
  return { bytes: 0, text: "" };
}

function concat(chunks: Uint8Array[]): Uint8Array {
  const size = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export function createPlatform(dumpSql = "INSERT INTO products (id, name, shopee_url, created_at) VALUES ('p', 'Kaos', 'https://shopee.example/p', 1);\n") {
  const calls: RecordedCall[] = [];
  const yt: YoutubeState = { received: 0, total: 0, inits: 0, probes: 0, puts: 0, videos: 0, ranges: [] };
  const session = "https://upload.example/session";

  async function handle(url: string, init?: RequestInit): Promise<Response> {
    const method = init?.method ?? "GET";
    const headers = new Headers(init?.headers);
    const body = await readBody(init?.body);
    calls.push({
      url,
      method,
      contentRange: headers.get("content-range"),
      contentLength: headers.get("content-length"),
      contentType: headers.get("content-type"),
      bodyLength: body.bytes,
      bodyText: body.text,
    });
    const json = (payload: unknown, status = 200, extra?: HeadersInit) =>
      new Response(JSON.stringify(payload), {
        status,
        headers: { "content-type": "application/json", ...Object.fromEntries(new Headers(extra).entries()) },
      });
    if (url.includes("/content_publishing_limit")) {
      return json({ data: [{ quota_usage: 0, config: { quota_total: 25 } }] });
    }
    if (url.includes("fields=status_code")) return json({ status_code: "FINISHED" });
    if (url.includes("graph.threads.net") && url.endsWith("/media_publish")) return json({ id: "th-publish" });
    if (url.includes("graph.facebook.com") && url.endsWith("/media_publish")) return json({ id: "ig-publish" });
    if (url.includes("graph.threads.net") && url.endsWith("/media")) return json({ id: "th-container" });
    if (url.includes("graph.facebook.com") && url.endsWith("/media")) return json({ id: "ig-container" });
    if (url.includes("/photos")) return json({ id: "fb-photo" });
    if (url.includes("graph.facebook.com") && url.includes("/videos")) return json({ id: "fb-video" });
    if (url.includes("oauth2.googleapis.com/token")) return json({ access_token: "ya-test", expires_in: 3600 });
    if (url.includes("upload/youtube")) {
      yt.inits += 1;
      return new Response(null, { status: 200, headers: { location: session } });
    }
    if (url === session && method === "PUT") return youtubePut(headers, body.bytes, json);
    if (url.includes("/sendMessage")) return json({ ok: true });
    if (url.includes("/sendVideo") || url.includes("/sendPhoto")) return json({ ok: true, result: { message_id: 7 } });
    if (url.includes("/d1/database/") && url.endsWith("/export")) {
      return json({ success: true, result: { status: "complete", signed_url: "https://dump.example/dump.sql" } });
    }
    if (url === "https://dump.example/dump.sql") return new Response(dumpSql, { status: 200 });
    return new Response(`unmocked ${method} ${url}`, { status: 500 });
  }

  function youtubePut(
    headers: Headers,
    bodyBytes: number,
    json: (payload: unknown, status?: number, extra?: HeadersInit) => Response,
  ): Response {
    const range = headers.get("content-range") ?? "";
    yt.ranges.push(range);
    if (range.startsWith("bytes */")) {
      yt.probes += 1;
      const total = Number(range.slice("bytes */".length));
      yt.total = total;
      if (yt.received >= total && total > 0) {
        yt.videos = 1;
        return json({ id: "video-1" }, 200);
      }
      if (yt.received === 0) return new Response(null, { status: 308 });
      return new Response(null, { status: 308, headers: { range: `bytes=0-${yt.received - 1}` } });
    }
    const match = /bytes (\d+)-(\d+)\/(\d+)/.exec(range);
    if (!match) return new Response("bad range", { status: 400 });
    const start = Number(match[1]);
    const end = Number(match[2]);
    const total = Number(match[3]);
    yt.total = total;
    yt.puts += 1;
    if (start > yt.received) return new Response("gap", { status: 400 });
    if (bodyBytes !== end - start + 1) return new Response("length", { status: 400 });
    if (start === yt.received) yt.received = end + 1;
    if (yt.received >= total) {
      yt.videos = 1;
      return json({ id: "video-1" }, 201);
    }
    return new Response(null, { status: 308, headers: { range: `bytes=0-${yt.received - 1}` } });
  }

  return { calls, yt, handle, session };
}

export function zeroStream(length: number): ReadableStream<Uint8Array> {
  let sent = 0;
  const size = 64 * 1024;
  return new ReadableStream({
    pull(controller) {
      if (sent >= length) {
        controller.close();
        return;
      }
      const n = Math.min(size, length - sent);
      controller.enqueue(new Uint8Array(n));
      sent += n;
    },
  });
}
