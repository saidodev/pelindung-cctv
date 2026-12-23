/**
 * Utilitas peta statis OSM per kamera CCTV:
 * unduh tile (cache disk data/osm-tiles/{z}/{x}/{y}.png, concurrency ≤3,
 * User-Agent sopan), komposisi PNG 640×480 di sekitar koordinat kamera,
 * beri marker kuning berborder gelap, lalu tulis atomik ke data/map/<id>.png.
 */
import { existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { DATA_DIR, MAP_DIR, log, writeBytesAtomic } from "../../server/dataset.ts";

export interface MapCam {
  id: string;
  name: string;
  lat: number | null;
  lng: number | null;
}

export const MAP_WIDTH = 640;
export const MAP_HEIGHT = 480;
export const MAP_ZOOM = Number(process.env.MAP_ZOOM ?? 17);
export const TILE_SIZE = 256;
export const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const MAP_USER_AGENT = "pelindung-cctv-map/1.0";
const MAX_TILE_CONCURRENCY = 3;
const MIN_TILE_INTERVAL_MS = 80;

export const TILE_CACHE_ROOT = join(DATA_DIR, "osm-tiles");
mkdirSync(TILE_CACHE_ROOT, { recursive: true });

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/* ── Semaphore tile: concurrency ≤3 + jeda antar permintaan ── */
let activeTileFetches = 0;
let nextTileSlotAt = 0;
const tileWaiters: (() => void)[] = [];

async function withTileSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (activeTileFetches >= MAX_TILE_CONCURRENCY) {
    await new Promise<void>((resolve) => tileWaiters.push(resolve));
  }
  activeTileFetches++;
  const now = Date.now();
  const wait = Math.max(0, nextTileSlotAt - now);
  nextTileSlotAt = Math.max(now, nextTileSlotAt) + MIN_TILE_INTERVAL_MS;
  try {
    if (wait > 0) await sleep(wait);
    return await fn();
  } finally {
    activeTileFetches--;
    const next = tileWaiters.shift();
    if (next) next();
  }
}

function tileCachePath(z: number, x: number, y: number): string {
  return join(TILE_CACHE_ROOT, String(z), String(x), `${y}.png`);
}

function isPngBuffer(buf: Uint8Array): boolean {
  const magic = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (buf.length < magic.length) return false;
  for (let i = 0; i < magic.length; i++) if (buf[i] !== magic[i]) return false;
  return true;
}

const inflightTiles = new Map<string, Promise<Buffer>>();

async function fetchTileFromNetwork(z: number, x: number, y: number): Promise<Buffer> {
  const url = TILE_URL.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y));
  let lastErr: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await withTileSlot(() =>
        fetch(url, {
          headers: {
            Accept: "image/png,image/*;q=0.8",
            "User-Agent": MAP_USER_AGENT,
          },
          signal: AbortSignal.timeout(20000),
        })
      );
      if (res.status === 429 || res.status >= 500) {
        const retryAfter = Number(res.headers.get("retry-after") ?? 0);
        await res.arrayBuffer().catch(() => {});
        const wait = retryAfter > 0 ? retryAfter * 1000 : 800 * (attempt + 1);
        await sleep(wait);
        lastErr = new Error(`tile HTTP ${res.status}`);
        continue;
      }
      if (!res.ok) throw new Error(`tile HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (!isPngBuffer(buf)) throw new Error("tile bukan PNG");
      return buf;
    } catch (err) {
      lastErr = err;
      await sleep(600 * (attempt + 1));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

/** Ambil tile PNG (dari cache disk bila ada; unduh sopan bila belum). */
export async function getTile(z: number, x: number, y: number): Promise<Buffer> {
  const n = 1 << z;
  if (y < 0 || y >= n) throw new Error(`tile y di luar jangkauan (${y})`);
  const wrappedX = ((x % n) + n) % n;
  const key = `${z}/${wrappedX}/${y}`;
  const path = tileCachePath(z, wrappedX, y);

  if (existsSync(path)) {
    try {
      const cached = Buffer.from(await Bun.file(path).arrayBuffer());
      if (cached.byteLength > 0 && isPngBuffer(cached)) return cached;
    } catch {
      /* cache rusak → unduh ulang */
    }
  }

  const pending = inflightTiles.get(key);
  if (pending) return pending;

  const task = (async () => {
    const buf = await fetchTileFromNetwork(z, wrappedX, y);
    mkdirSync(path.slice(0, path.lastIndexOf("/")), { recursive: true });
    const tmp = `${path}.tmp-${process.pid}-${Math.random().toString(36).slice(2)}`;
    try {
      await Bun.write(tmp, buf);
      renameSync(tmp, path);
    } catch (err) {
      rmSync(tmp, { force: true });
      throw err;
    }
    return buf;
  })().finally(() => {
    inflightTiles.delete(key);
  });

  inflightTiles.set(key, task);
  return task;
}

/* ── Proyeksi Web Mercator ─────────────────────────────────── */
export function lngToWorldX(lng: number, z: number): number {
  return ((lng + 180) / 360) * TILE_SIZE * 2 ** z;
}

export function latToWorldY(lat: number, z: number): number {
  const clamped = Math.max(-85.0511, Math.min(85.0511, lat));
  const rad = (clamped * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * TILE_SIZE * 2 ** z;
}

/* ── Cache tile ter-decode di memori ───────────────────────── */
const decodedCache = new Map<string, PNG>();
const DECODED_CACHE_LIMIT = 300;

async function getDecodedTile(z: number, x: number, y: number): Promise<PNG> {
  const n = 1 << z;
  const wrappedX = ((x % n) + n) % n;
  const key = `${z}/${wrappedX}/${y}`;
  const hit = decodedCache.get(key);
  if (hit) return hit;
  const buf = await getTile(z, x, y);
  const decoded = PNG.sync.read(buf);
  if (decodedCache.size >= DECODED_CACHE_LIMIT) {
    const oldest = decodedCache.keys().next().value;
    if (oldest !== undefined) decodedCache.delete(oldest);
  }
  decodedCache.set(key, decoded);
  return decoded;
}

/* ── Menggambar marker & komposisi ─────────────────────────── */
type RGBA = [number, number, number, number];

function blendPixel(img: PNG, x: number, y: number, color: RGBA): void {
  if (x < 0 || y < 0 || x >= img.width || y >= img.height) return;
  const idx = (y * img.width + x) * 4;
  const a = color[3] / 255;
  if (a <= 0) return;
  if (a >= 1) {
    img.data[idx] = color[0];
    img.data[idx + 1] = color[1];
    img.data[idx + 2] = color[2];
    img.data[idx + 3] = 255;
    return;
  }
  const da = img.data[idx + 3] / 255;
  const outA = a + da * (1 - a);
  if (outA <= 0) return;
  img.data[idx] = Math.round((color[0] * a + img.data[idx] * da * (1 - a)) / outA);
  img.data[idx + 1] = Math.round((color[1] * a + img.data[idx + 1] * da * (1 - a)) / outA);
  img.data[idx + 2] = Math.round((color[2] * a + img.data[idx + 2] * da * (1 - a)) / outA);
  img.data[idx + 3] = Math.round(outA * 255);
}

function fillCircle(img: PNG, cx: number, cy: number, r: number, color: RGBA): void {
  const r2 = r * r;
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      if (dx * dx + dy * dy <= r2) blendPixel(img, x, y, color);
    }
  }
}

/** Marker titik kamera: lingkaran kuning (±17px) berborder gelap (±22px) + halo. */
function drawMarker(img: PNG, px: number, py: number): void {
  const dark: RGBA = [16, 29, 24, 255]; // --ink
  const yellow: RGBA = [243, 196, 48, 255]; // --caution-yellow
  const white: RGBA = [255, 255, 255, 235];
  // Halo putih tipis dan bayangan agar kontras di atas peta padat
  fillCircle(img, px + 1, py + 2, 13, [0, 0, 0, 70]);
  fillCircle(img, px, py, 12.5, white);
  fillCircle(img, px, py, 11, dark);
  fillCircle(img, px, py, 8.5, yellow);
}

export interface MapComposeResult {
  bytes: Buffer;
  tilesFetched: number;
  tilesCached: number;
}

/** Komposisi PNG 640×480 di sekitar lat/lng dengan marker di titik kamera. */
export async function composeMapPng(
  lat: number,
  lng: number,
  opts: { zoom?: number; width?: number; height?: number } = {}
): Promise<MapComposeResult> {
  const zoom = opts.zoom ?? MAP_ZOOM;
  const W = opts.width ?? MAP_WIDTH;
  const H = opts.height ?? MAP_HEIGHT;
  const worldX = lngToWorldX(lng, zoom);
  const worldY = latToWorldY(lat, zoom);

  const originX = Math.round(worldX - W / 2);
  const originY = Math.round(worldY - H / 2);

  const out = new PNG({ width: W, height: H });
  // Latar netral bila ada tile gagal / di luar peta
  for (let i = 0; i < W * H; i++) {
    out.data[i * 4] = 232;
    out.data[i * 4 + 1] = 230;
    out.data[i * 4 + 2] = 223;
    out.data[i * 4 + 3] = 255;
  }

  const x0Tile = Math.floor(originX / TILE_SIZE);
  const x1Tile = Math.floor((originX + W - 1) / TILE_SIZE);
  const y0Tile = Math.floor(originY / TILE_SIZE);
  const y1Tile = Math.floor((originY + H - 1) / TILE_SIZE);

  let tilesFetched = 0;
  let tilesCached = 0;
  const n = 1 << zoom;

  for (let ty = y0Tile; ty <= y1Tile; ty++) {
    if (ty < 0 || ty >= n) continue;
    for (let tx = x0Tile; tx <= x1Tile; tx++) {
      const wrappedX = ((tx % n) + n) % n;
      const cachePath = tileCachePath(zoom, wrappedX, ty);
      const wasCached = existsSync(cachePath);
      let tile: PNG;
      try {
        tile = await getDecodedTile(zoom, tx, ty);
      } catch (err) {
        log(`tile ${zoom}/${tx}/${ty} gagal: ${err instanceof Error ? err.message : err}`);
        continue;
      }
      if (wasCached) tilesCached++;
      else tilesFetched++;

      const tileWorldX = tx * TILE_SIZE;
      const tileWorldY = ty * TILE_SIZE;
      const dstX0 = Math.max(0, tileWorldX - originX);
      const dstY0 = Math.max(0, tileWorldY - originY);
      const dstX1 = Math.min(W, tileWorldX + TILE_SIZE - originX);
      const dstY1 = Math.min(H, tileWorldY + TILE_SIZE - originY);
      const copyW = dstX1 - dstX0;
      const copyH = dstY1 - dstY0;
      if (copyW <= 0 || copyH <= 0) continue;
      const srcX0 = dstX0 + originX - tileWorldX;
      const srcY0 = dstY0 + originY - tileWorldY;

      for (let row = 0; row < copyH; row++) {
        const srcStart = ((srcY0 + row) * tile.width + srcX0) * 4;
        const srcEnd = srcStart + copyW * 4;
        if (srcStart < 0 || srcEnd > tile.data.length) continue;
        const dstStart = ((dstY0 + row) * W + dstX0) * 4;
        tile.data.copy(out.data, dstStart, srcStart, srcEnd);
      }
    }
  }

  drawMarker(out, Math.round(worldX - originX), Math.round(worldY - originY));
  const bytes = PNG.sync.write(out, { colorType: 6 });
  return { bytes, tilesFetched, tilesCached };
}

/** Komposisi lalu tulis ke data/map/<id>.png (atomik, menimpa bila ada). */
export async function generateMapFile(
  cam: MapCam,
  opts: { zoom?: number } = {}
): Promise<{ ok: boolean; bytes?: number; err?: string; tilesFetched?: number; tilesCached?: number }> {
  if (cam.lat === null || cam.lng === null) return { ok: false, err: "tanpa koordinat" };
  try {
    const { bytes, tilesFetched, tilesCached } = await composeMapPng(cam.lat, cam.lng, opts);
    mkdirSync(MAP_DIR, { recursive: true });
    const target = join(MAP_DIR, `${cam.id}.png`);
    writeBytesAtomic(target, new Uint8Array(bytes));
    return { ok: true, bytes: bytes.byteLength, tilesFetched, tilesCached };
  } catch (err) {
    return { ok: false, err: err instanceof Error ? err.message : String(err) };
  }
}
