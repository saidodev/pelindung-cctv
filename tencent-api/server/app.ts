import { Hono } from "hono";
import { statSync } from "node:fs";
import { join } from "node:path";
import {
  MAP_DIR,
  SNAP_DIR,
  getDataset,
  listMapTimes,
  listSnapshotTimes,
  snapshotExists,
} from "./dataset.ts";
import { enqueueCapture, isCoolingDown, markCooldown } from "./queue.ts";

const ID_RE = /^[a-zA-Z0-9-]{8,64}$/;
const SNAPSHOT_CACHE_SECONDS = 600; // 10 menit
const MAP_CACHE_SECONDS = 604800; // 7 hari (peta statis)

function makeEtag(size: number, mtimeMs: number): string {
  return `"${size.toString(16)}-${Math.floor(mtimeMs).toString(16)}"`;
}

function serveDiskImage(
  c: { req: { header(name: string): string | undefined } },
  filePath: string,
  contentType: string,
  cacheSeconds: number,
  timeHeader: string,
  missingMessage: string
): Response {
  let st;
  try {
    st = statSync(filePath);
  } catch {
    return new Response(JSON.stringify({ error: missingMessage }), {
      status: 404,
      headers: { "Content-Type": "application/json; charset=UTF-8" },
    });
  }
  if (!st.isFile() || st.size === 0) {
    return new Response(JSON.stringify({ error: missingMessage }), {
      status: 404,
      headers: { "Content-Type": "application/json; charset=UTF-8" },
    });
  }
  const etag = makeEtag(st.size, st.mtimeMs);
  const headers: Record<string, string> = {
    "Content-Type": contentType,
    "Cache-Control": `public, max-age=${cacheSeconds}`,
    "X-Content-Type-Options": "nosniff",
    [timeHeader]: st.mtime.toISOString(),
    ETag: etag,
  };
  const inm = c.req.header("if-none-match");
  if (inm && inm.split(",").some((v) => v.trim() === etag)) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(Bun.file(filePath), { headers });
}

function jsonError(error: string, status: number): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { "Content-Type": "application/json; charset=UTF-8" },
  });
}

export function createApp() {
  const app = new Hono();

  app.get("/api/cctvs", async (c) => {
    try {
      const { stored, cache } = await getDataset();
      const age = Math.max(0, Math.round((Date.now() - Date.parse(stored.updatedAt)) / 1000));
      const snapTimes = listSnapshotTimes();
      const mapTimes = listMapTimes();
      const cameras = stored.payload.cameras.map((cam) => ({
        ...cam,
        snapshotAt: snapTimes[cam.id] ?? null,
        mapAt: mapTimes[cam.id] ?? null,
      }));
      c.header("X-Cache", cache.toUpperCase());
      c.header("X-Data-Age", String(age));
      c.header("Cache-Control", "public, max-age=600");
      return c.json({ ...stored.payload, cameras, cache, ageSeconds: age }, 200);
    } catch (err) {
      c.header("X-Cache", "BYPASS");
      return c.json(
        {
          error: "Gagal mengambil daftar CCTV.",
          detail: err instanceof Error ? err.message : String(err),
        },
        502
      );
    }
  });

  app.get("/api/snapshot/:id", (c) => {
    const id = c.req.param("id");
    if (!ID_RE.test(id)) return c.json({ error: "id tidak valid" }, 400);
    return serveDiskImage(
      c,
      join(SNAP_DIR, `${id}.jpg`),
      "image/jpeg",
      SNAPSHOT_CACHE_SECONDS,
      "X-Snapshot-Time",
      "Snapshot belum tersedia."
    );
  });

  app.get("/api/map/:id", (c) => {
    const id = c.req.param("id");
    if (!ID_RE.test(id)) return c.json({ error: "id tidak valid" }, 400);
    return serveDiskImage(
      c,
      join(MAP_DIR, `${id}.png`),
      "image/png",
      MAP_CACHE_SECONDS,
      "X-Map-Time",
      "Peta belum tersedia."
    );
  });

  app.post("/api/snapshot/:id/request", async (c) => {
    const id = c.req.param("id");
    if (!ID_RE.test(id)) return c.json({ error: "id tidak valid" }, 400);

    // Pastikan id benar-benar kamera yang dikenal
    let stored;
    try {
      ({ stored } = await getDataset());
    } catch {
      return c.json({ error: "Daftar kamera sedang tidak tersedia." }, 503);
    }
    const cam = stored.payload.cameras.find((item) => item.id === id);
    if (!cam) return c.json({ error: "Kamera tidak ditemukan." }, 404);

    if (snapshotExists(id)) return c.json({ status: "ready" });
    if (isCoolingDown(id)) return c.json({ status: "cooldown" });

    markCooldown(id);
    const enqueued = enqueueCapture({
      id,
      name: cam.name,
      stream: cam.stream,
      reason: "request",
    });
    return c.json({ status: "queued", enqueued });
  });

  app.get("/api/health", (c) => c.json({ ok: true }));

  app.notFound((c) =>
    c.json({ error: "Tidak ditemukan. Coba /api/cctvs atau halaman utama." }, 404)
  );

  return app;
}

export { jsonError };
