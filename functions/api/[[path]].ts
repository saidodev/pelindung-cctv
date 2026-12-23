/**
 * Cloudflare Pages Function: reverse proxy tipis /api/* → API tencent-3.
 * Tidak ada KV/R2, tidak ada logika bisnis — hanya meneruskan request/response.
 */
const API_ORIGIN = "http://43.133.144.82.sslip.io:3012";

const REQUEST_HEADERS = ["Content-Type", "Accept", "If-None-Match"];
const RESPONSE_HEADERS = [
  "Content-Type",
  "Cache-Control",
  "X-Cache",
  "X-Data-Age",
  "X-Snapshot-Time",
  "X-Map-Time",
  "ETag",
  "X-Content-Type-Options",
];

interface PagesContext {
  request: Request;
}

export async function onRequest(context: PagesContext): Promise<Response> {
  const incoming = context.request;
  const url = new URL(incoming.url);
  const target = `${API_ORIGIN}${url.pathname}${url.search}`;

  const headers = new Headers();
  for (const name of REQUEST_HEADERS) {
    const value = incoming.headers.get(name);
    if (value !== null) headers.set(name, value);
  }

  const method = incoming.method.toUpperCase();
  const hasBody = method !== "GET" && method !== "HEAD" && incoming.body !== null;
  const body = hasBody ? await incoming.arrayBuffer() : undefined;

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method,
      headers,
      body,
      redirect: "manual",
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: "Backend API tidak dapat dihubungi.",
        detail: err instanceof Error ? err.message : String(err),
      }),
      {
        status: 502,
        headers: { "Content-Type": "application/json; charset=UTF-8" },
      }
    );
  }

  const outHeaders = new Headers();
  for (const name of RESPONSE_HEADERS) {
    const value = upstream.headers.get(name);
    if (value !== null) outHeaders.set(name, value);
  }
  const length = upstream.headers.get("Content-Length");
  if (length !== null && upstream.status !== 304) outHeaders.set("Content-Length", length);

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: outHeaders,
  });
}
