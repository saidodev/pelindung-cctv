/**
 * Antrean capture in-process + cooldown 1 jam per kamera.
 * Cooldown disimpan di memori (Map) dan dicerminkan ringan ke data/cache/cooldown.json
 * supaya tetap berlaku setelah restart service.
 */
import { join } from "node:path";
import {
  CACHE_DIR,
  SNAP_DIR,
  log,
  readJson,
  snapshotExists,
  writeBytesAtomic,
  writeJsonAtomic,
} from "./dataset.ts";
import { captureStreamJpeg } from "./capture.ts";

export const MAX_CONCURRENCY = 3;
const COOLDOWN_MS = 60 * 60 * 1000; // 1 jam
const COOLDOWN_FILE = join(CACHE_DIR, "cooldown.json");

// id → epoch ms saat request diantrekan
const cooldown = new Map<string, number>();

function loadCooldown() {
  const raw = readJson<Record<string, number>>(COOLDOWN_FILE);
  if (!raw || typeof raw !== "object") return;
  const now = Date.now();
  for (const [id, ts] of Object.entries(raw)) {
    if (typeof ts === "number" && Number.isFinite(ts) && now - ts < COOLDOWN_MS) {
      cooldown.set(id, ts);
    }
  }
}

function persistCooldown() {
  try {
    const now = Date.now();
    const out: Record<string, number> = {};
    for (const [id, ts] of cooldown) {
      if (now - ts < COOLDOWN_MS) out[id] = ts;
    }
    writeJsonAtomic(COOLDOWN_FILE, out);
  } catch (err) {
    log(`gagal simpan cooldown: ${err instanceof Error ? err.message : err}`);
  }
}

loadCooldown();

export function isCoolingDown(id: string): boolean {
  const ts = cooldown.get(id);
  if (!ts) return false;
  if (Date.now() - ts >= COOLDOWN_MS) {
    cooldown.delete(id);
    persistCooldown();
    return false;
  }
  return true;
}

export function markCooldown(id: string) {
  cooldown.set(id, Date.now());
  persistCooldown();
}

export interface CaptureJob {
  id: string;
  name: string;
  stream: string | null;
  reason: "request" | "backfill";
}

const queue: CaptureJob[] = [];
const inFlight = new Set<string>();
let activeCount = 0;
let completed = 0;
let failed = 0;

export function enqueueCapture(job: CaptureJob): boolean {
  if (inFlight.has(job.id) || queue.some((j) => j.id === job.id)) return false;
  queue.push(job);
  pump();
  return true;
}

export function queueStats() {
  return {
    queued: queue.length,
    active: activeCount,
    inFlight: inFlight.size,
    completed,
    failed,
    cooldownEntries: cooldown.size,
  };
}

function pump() {
  while (activeCount < MAX_CONCURRENCY && queue.length > 0) {
    const job = queue.shift() as CaptureJob;
    if (inFlight.has(job.id)) continue;
    inFlight.add(job.id);
    activeCount++;
    void runJob(job).finally(() => {
      inFlight.delete(job.id);
      activeCount--;
      pump();
    });
  }
}

async function runJob(job: CaptureJob) {
  const started = Date.now();
  try {
    if (!job.stream) throw new Error("tanpa stream");
    const bytes = await captureStreamJpeg(job.id, job.stream);
    const target = join(SNAP_DIR, `${job.id}.jpg`);
    writeBytesAtomic(target, new Uint8Array(bytes));
    completed++;
    const secs = ((Date.now() - started) / 1000).toFixed(1);
    log(`capture ok ${job.name} (${job.id}, ${bytes.byteLength}B, ${secs}s, ${job.reason})`);
  } catch (err) {
    failed++;
    const secs = ((Date.now() - started) / 1000).toFixed(1);
    log(
      `capture gagal ${job.name} (${job.id}): ${
        err instanceof Error ? err.message : String(err)
      } (${secs}s, ${job.reason})`
    );
  }
}

export { snapshotExists };
