#!/usr/bin/env bun
/**
 * Backend API + capture on-demand pelindung-cctv.
 * Bind 0.0.0.0:3012 (diakses langsung / lewat proxy tipis Pages), tanpa KV/R2 Cloudflare.
 */
import { createApp } from "./app.ts";
import { log } from "./dataset.ts";
import { queueStats } from "./queue.ts";

const PORT = Number(process.env.PORT ?? 3012);
const HOST = process.env.HOST ?? "0.0.0.0";
const app = createApp();

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, If-None-Match",
  "Access-Control-Expose-Headers":
    "X-Cache, X-Data-Age, X-Snapshot-Time, X-Map-Time, ETag",
};

const server = Bun.serve({
  port: PORT,
  hostname: HOST,
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/") || url.pathname === "/api") {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
      }
      const res = await app.fetch(request);
      const headers = new Headers(res.headers);
      for (const [k, v] of Object.entries(CORS_HEADERS)) headers.set(k, v);
      return new Response(res.body, {
        status: res.status,
        statusText: res.statusText,
        headers,
      });
    }
    return new Response(JSON.stringify({ error: "Tidak ditemukan." }), {
      status: 404,
      headers: { "Content-Type": "application/json; charset=UTF-8" },
    });
  },
});

log(`pelindung-cctv-api listening on http://${HOST}:${PORT} (queue ${JSON.stringify(queueStats())})`);

process.on("SIGTERM", () => {
  log("SIGTERM diterima, berhenti");
  server.stop();
  process.exit(0);
});
process.on("SIGINT", () => {
  log("SIGINT diterima, berhenti");
  server.stop();
  process.exit(0);
});
