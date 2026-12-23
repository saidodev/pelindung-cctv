/**
 * Dev server lokal: dist/ statis + proxy tipis /api/* ke API tencent-3.
 * Tidak memakai KV/R2. Jalankan `bun run build` dulu, lalu `bun run dev`.
 */
const PORT = Number(process.env.PORT ?? 8788);
const API_ORIGIN = (process.env.API_ORIGIN ?? "http://43.133.144.82.sslip.io:3012").replace(/\/$/, "");
const DIST = new URL("../dist", import.meta.url).pathname;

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

const MIME: Record<string, string> = {
  html: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  svg: "image/svg+xml",
  woff2: "font/woff2",
  json: "application/json; charset=utf-8",
  png: "image/png",
  jpg: "image/jpeg",
  ico: "image/x-icon",
  webmanifest: "application/manifest+json",
};

async function proxy(request: Request, url: URL): Promise<Response> {
  const headers = new Headers();
  for (const name of REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  const method = request.method.toUpperCase();
  const hasBody = method !== "GET" && method !== "HEAD" && request.body !== null;
  const body = hasBody ? await request.arrayBuffer() : undefined;

  let upstream: Response;
  try {
    upstream = await fetch(`${API_ORIGIN}${url.pathname}${url.search}`, {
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

const server = Bun.serve({
  port: PORT,
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/") || url.pathname === "/api") {
      return proxy(request, url);
    }
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === "/") pathname = "/index.html";
    let file = Bun.file(DIST + pathname);
    if (!(await file.exists())) file = Bun.file(DIST + "/index.html");
    const ext = (pathname.split(".").pop() ?? "html").toLowerCase();
    return new Response(file, {
      headers: {
        "Content-Type": MIME[ext] ?? "application/octet-stream",
        "Cache-Control": pathname.startsWith("/fonts/")
          ? "public, max-age=31536000, immutable"
          : "no-cache",
      },
    });
  },
});

console.log(`pelindung-cctv dev server → http://localhost:${server.port} (proxy /api → ${API_ORIGIN})`);
