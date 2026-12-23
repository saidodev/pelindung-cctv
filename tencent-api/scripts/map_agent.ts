#!/usr/bin/env bun
/**
 * Generator peta statis OpenStreetMap per kamera CCTV (sekali jalan; peta statis).
 * Baca dataset dari cache/upstream (server/dataset.ts), unduh tile OSM ke
 * data/osm-tiles/ (cache, concurrency ≤3, User-Agent sopan), komposisi PNG 640×480
 * dengan marker, lalu tulis ke data/map/<id>.png (menimpa bila ada).
 *
 * Pemakaian:
 *   bun run scripts/map_agent.ts                 # semua kamera berkoordinat
 *   bun run scripts/map_agent.ts --only=<id>     # satu kamera (tes)
 *   MAP_CONCURRENCY=2 bun run scripts/map_agent.ts
 */
import { join } from "node:path";
import { CACHE_DIR, getDatasetForCli, log } from "../server/dataset.ts";
import { generateMapFile, type MapCam } from "./lib/map.ts";

const CONCURRENCY = Math.max(1, Math.min(3, Number(process.env.MAP_CONCURRENCY ?? 2)));
const ONLY = process.argv.find((a) => a.startsWith("--only="))?.slice(7);

const started = Date.now();
const stored = await getDatasetForCli();
const all = stored.payload.cameras as MapCam[];
const withCoords = all.filter((c) => c.lat !== null && c.lng !== null);
const skipped = all.length - withCoords.length;
const selected = ONLY ? all.filter((c) => c.id === ONLY) : withCoords;

if (ONLY && selected.length === 0) {
  console.error(`kamera tidak ditemukan: ${ONLY}`);
  process.exit(1);
}

let ok = 0;
let fail = 0;
let skippedNoCoord = ONLY && (selected[0].lat === null || selected[0].lng === null) ? 1 : 0;
let tilesFetched = 0;
let tilesCached = 0;
const failures: string[] = [];
const queue = selected.slice();
const total = queue.length;

log(
  `map agent: ${total} kamera (dari ${all.length}; ${skipped} tanpa koordinat), concurrency ${CONCURRENCY}, zoom 17, 640×480`
);

const worker = async () => {
  while (queue.length) {
    const cam = queue.shift() as MapCam;
    if (cam.lat === null || cam.lng === null) {
      skippedNoCoord++;
      continue;
    }
    const res = await generateMapFile(cam);
    if (res.ok) {
      ok++;
      tilesFetched += res.tilesFetched ?? 0;
      tilesCached += res.tilesCached ?? 0;
    } else {
      fail++;
      failures.push(`${cam.id}\t${cam.name}\t${res.err}`);
      log(`gagal ${cam.id} ${cam.name}: ${res.err}`);
    }
    const done = ok + fail;
    if (done % 25 === 0 || done === total) {
      log(`progress ${done}/${total} ok=${ok} fail=${fail} tile(baru=${tilesFetched}, cache=${tilesCached})`);
    }
  }
};

await Promise.all(Array.from({ length: Math.min(CONCURRENCY, Math.max(1, total)) }, () => worker()));
const secs = ((Date.now() - started) / 1000).toFixed(1);
log(`map selesai ${secs}s: ok=${ok} fail=${fail} skipped=${skippedNoCoord} total=${all.length}`);

if (failures.length) {
  const failLog = join(CACHE_DIR, "map-failures.txt");
  await Bun.write(failLog, failures.join("\n") + "\n");
  log(`kegagalan dicatat di ${failLog}`);
}
if (fail > 0) process.exit(1);
