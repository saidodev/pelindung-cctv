#!/usr/bin/env bun
/**
 * Backfill lokal di tencent-3: capture snapshot langsung ke data/snap/<id>.jpg.
 * Tidak memanggil KV/R2 Cloudflare dan tidak butuh service API berjalan.
 *
 * Pemakaian:
 *   bun run scripts/backfill.ts                      # semua kamera yang belum punya file
 *   bun run scripts/backfill.ts --force              # timpa semua snapshot
 *   bun run scripts/backfill.ts --only=<id>          # satu kamera
 *   bun run scripts/backfill.ts --concurrency=6
 */
import { join } from "node:path";
import {
  SNAP_DIR,
  getDatasetForCli,
  log,
  snapshotExists,
  writeBytesAtomic,
} from "../server/dataset.ts";
import { captureStreamJpeg } from "../server/capture.ts";

const args = process.argv.slice(2);
const ONLY = args.find((a) => a.startsWith("--only="))?.slice(7);
const FORCE = args.includes("--force");
const CONCURRENCY = Math.max(
  1,
  Number(args.find((a) => a.startsWith("--concurrency="))?.slice(14) ?? 6)
);

const stored = await getDatasetForCli();
let targets = stored.payload.cameras.filter((cam) => (ONLY ? cam.id === ONLY : true));
if (!FORCE) targets = targets.filter((cam) => !snapshotExists(cam.id));

if (!targets.length) {
  log("tidak ada kamera yang perlu di-backfill");
  process.exit(0);
}

const queue = targets.slice();
const total = queue.length;
const failures: string[] = [];
let ok = 0;
let fail = 0;
const started = Date.now();
log(`backfill mulai: ${total} kamera, concurrency ${CONCURRENCY}, force=${FORCE}`);

async function worker() {
  while (queue.length) {
    const cam = queue.shift() as (typeof targets)[number];
    try {
      if (!cam.stream) throw new Error("tanpa stream");
      const bytes = await captureStreamJpeg(cam.id, cam.stream);
      writeBytesAtomic(join(SNAP_DIR, `${cam.id}.jpg`), new Uint8Array(bytes));
      ok++;
    } catch (err) {
      fail++;
      const msg = err instanceof Error ? err.message : String(err);
      failures.push(`${cam.id}\t${cam.name}\t${msg}`);
      log(`gagal ${cam.name} (${cam.id}): ${msg}`);
    }
    const done = ok + fail;
    if (done % 20 === 0 || done === total) {
      log(`progress ${done}/${total} ok=${ok} fail=${fail}`);
    }
  }
}

await Promise.all(Array.from({ length: Math.min(CONCURRENCY, total) }, () => worker()));
const secs = ((Date.now() - started) / 1000).toFixed(1);
log(`backfill selesai ${secs}s: ok=${ok} fail=${fail} total=${total}`);
if (failures.length) {
  const failLog = join(SNAP_DIR, "..", "cache", "backfill-failures.txt");
  await Bun.write(failLog, failures.join("\n") + "\n");
  log(`kegagalan dicatat di ${failLog}`);
}
