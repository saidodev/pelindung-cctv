/**
 * Dataset CCTV: normalisasi data upstream + cache 24 jam di disk.
 * Tidak ada ketergantungan Cloudflare KV/R2 — semua state di bawah data/.
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { AREA_BY_ID } from "./areas.ts";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));
export const DATA_DIR = process.env.DATA_DIR ?? join(ROOT, "data");
export const CACHE_DIR = join(DATA_DIR, "cache");
export const SNAP_DIR = join(DATA_DIR, "snap");
export const MAP_DIR = join(DATA_DIR, "map");
export const TMP_DIR = join(DATA_DIR, "tmp");

for (const dir of [DATA_DIR, CACHE_DIR, SNAP_DIR, MAP_DIR, TMP_DIR]) {
  mkdirSync(dir, { recursive: true });
}

 const UPSTREAM_URL = "https://pelindung.bandung.go.id:8443/api/cek";
const TTL_SECONDS = 86400; // 1 hari
const UPSTREAM_TIMEOUT_MS = 12000;
const USER_AGENT = "pelindung-cctv-web/1.0 (cache 24h; kontak: pelindung.bandung.go.id)";

const CACHE_FILE = join(CACHE_DIR, "cctvs.json");
const LAST_GOOD_FILE = join(CACHE_DIR, "cctvs-last-good.json");

export interface Camera {
  id: string;
  name: string;
  area: string;
  dinas: string;
  lat: number | null;
  lng: number | null;
  stream: string | null;
  snapshotAt?: string | null;
  mapAt?: string | null;
}

export interface CctvPayload {
  source: string;
  updatedAt: string;
  expiresAt: string;
  ttlSeconds: number;
  count: number;
  areas: { name: string; count: number }[];
  dinas: { name: string; count: number }[];
  cameras: Camera[];
}

export interface Stored {
  updatedAt: string;
  expiresAt: string;
  payload: CctvPayload;
}

const cleanText = (value: unknown): string =>
  String(value ?? "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const cleanDinas = (value: unknown): string => {
  const v = cleanText(value);
  if (!v || v.toLowerCase() === "as") return "Lainnya";
  return v.toUpperCase();
};

const cleanStream = (value: unknown): string | null => {
  let v = cleanText(value);
  if (!v) return null;
  if (v.startsWith("https:/") && !v.startsWith("https://")) v = "https://" + v.slice(7);
  else if (v.startsWith("http:/") && !v.startsWith("http://")) v = "http://" + v.slice(6);
  return v;
};

const parseCoord = (value: unknown): number | null => {
  const v = cleanText(value);
  if (!v) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export function normalizeCameras(raw: unknown): Camera[] {
  if (!Array.isArray(raw)) throw new Error("respons upstream bukan array");
  const out: Camera[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const id = cleanText(r.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      name: cleanText(r.cctv_name) || "(tanpa nama)",
      area: AREA_BY_ID[id] ?? "Lainnya",
      dinas: cleanDinas(r.dinas),
      lat: parseCoord(r.lat),
      lng: parseCoord(r.lng),
      stream: cleanStream(r.stream_cctv),
    });
  }
  if (!out.length) throw new Error("respons upstream kosong");
  return out;
}

export function buildPayload(cameras: Camera[], updatedAt: Date): CctvPayload {
  const areaCount = new Map<string, number>();
  const dinasCount = new Map<string, number>();
  for (const c of cameras) {
    areaCount.set(c.area, (areaCount.get(c.area) ?? 0) + 1);
    dinasCount.set(c.dinas, (dinasCount.get(c.dinas) ?? 0) + 1);
  }
  const sortCounts = (m: Map<string, number>) =>
    [...m.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name, "id"));
  return {
    source: "pelindung.bandung.go.id",
    updatedAt: updatedAt.toISOString(),
    expiresAt: new Date(updatedAt.getTime() + TTL_SECONDS * 1000).toISOString(),
    ttlSeconds: TTL_SECONDS,
    count: cameras.length,
    areas: sortCounts(areaCount),
    dinas: sortCounts(dinasCount).sort((a, b) => b.count - a.count),
    cameras,
  };
}

async function fetchUpstream(): Promise<Camera[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const res = await fetch(UPSTREAM_URL, {
      headers: { Accept: "application/json", "User-Agent": USER_AGENT },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`upstream HTTP ${res.status}`);
    const json = await res.json();
    return normalizeCameras(json);
  } finally {
    clearTimeout(timer);
  }
}

function readJsonFile<T>(path: string): T | null {
  try {
    const text = readFileSync(path, "utf8");
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

function writeFileAtomic(path: string, text: string | Uint8Array) {
  const tmp = `${path}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, text);
  renameSync(tmp, path);
}

export function readJson<T>(path: string): T | null {
  return readJsonFile<T>(path);
}

export function writeJsonAtomic(path: string, value: unknown) {
  writeFileAtomic(path, JSON.stringify(value));
}

export function writeBytesAtomic(path: string, bytes: Uint8Array) {
  writeFileAtomic(path, bytes);
}

export function log(message: string) {
  console.log(`${new Date().toISOString()} ${message}`);
}

type CacheState = "hit" | "miss" | "stale";

function isValidCache(stored: Stored | null): stored is Stored {
  if (!stored || !stored.payload || !Array.isArray(stored.payload.cameras)) return false;
  const expires = Date.parse(stored.expiresAt);
  return Number.isFinite(expires) && expires > Date.now();
}

async function refreshDataset(): Promise<{ stored: Stored; cache: CacheState }> {
  try {
    const cameras = await fetchUpstream();
    const now = new Date();
    const payload = buildPayload(cameras, now);
    const stored: Stored = {
      updatedAt: payload.updatedAt,
      expiresAt: payload.expiresAt,
      payload,
    };
    const text = JSON.stringify(stored);
    writeFileAtomic(CACHE_FILE, text);
    writeFileAtomic(LAST_GOOD_FILE, text);
    log(`cache refresh upstream ok (${cameras.length} kamera)`);
    return { stored, cache: "miss" };
  } catch (err) {
    const last = readJsonFile<Stored>(LAST_GOOD_FILE);
    if (last && last.payload && Array.isArray(last.payload.cameras)) {
      const updatedAt = last.updatedAt ?? last.payload.updatedAt;
      last.payload = {
        ...last.payload,
        updatedAt,
        expiresAt: new Date(Date.parse(updatedAt) + TTL_SECONDS * 1000).toISOString(),
      };
      log(`cache refresh gagal, pakai last-good (${err instanceof Error ? err.message : String(err)})`);
      return { stored: last, cache: "stale" };
    }
    throw err instanceof Error ? err : new Error(String(err));
  }
}

let refreshInFlight: Promise<{ stored: Stored; cache: CacheState }> | null = null;

/** Baca dataset: cache disk 24 jam → upstream → fallback last-good (STALE). */
export async function getDataset(): Promise<{ stored: Stored; cache: CacheState }> {
  const cached = readJsonFile<Stored>(CACHE_FILE);
  if (isValidCache(cached)) return { stored: cached, cache: "hit" };
  if (!refreshInFlight) {
    refreshInFlight = refreshDataset().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

function listFileTimes(dir: string, ext: string): Record<string, string> {
  const out: Record<string, string> = {};
  let names: string[] = [];
  try {
    names = readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of names) {
    if (!name.endsWith(ext)) continue;
    const id = name.slice(0, -ext.length);
    if (!/^[a-zA-Z0-9-]{8,64}$/.test(id)) continue;
    try {
      const st = statSync(join(dir, name));
      if (st.isFile() && st.size > 0) out[id] = st.mtime.toISOString();
    } catch {
      /* file hilang di tengah scan */
    }
  }
  return out;
}

/** Peta id → waktu pengambilan snapshot (mtime file di data/snap). */
export function listSnapshotTimes(): Record<string, string> {
  return listFileTimes(SNAP_DIR, ".jpg");
}

/** Peta id → waktu pembuatan peta statis (mtime file di data/map). */
export function listMapTimes(): Record<string, string> {
  return listFileTimes(MAP_DIR, ".png");
}

export function snapshotExists(id: string): boolean {
  const path = join(SNAP_DIR, `${id}.jpg`);
  try {
    const st = statSync(path);
    return st.isFile() && st.size > 0;
  } catch {
    return false;
  }
}

export function hasCacheFiles(): boolean {
  return existsSync(CACHE_FILE) || existsSync(LAST_GOOD_FILE);
}

/** Ambil dataset untuk script CLI (backfill): baca cache/simpan jika perlu. */
export async function getDatasetForCli(): Promise<Stored> {
  const { stored, cache } = await getDataset();
  log(`dataset ${cache} (${stored.payload.cameras.length} kamera, updatedAt ${stored.updatedAt})`);
  return stored;
}
