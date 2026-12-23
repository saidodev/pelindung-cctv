/**
 * Capture snapshot CCTV: playlist HLS → segmen pertama → ffmpeg frame → JPEG 640w.
 * Logika dipindahkan dari scripts/lib/snapshot.ts repo lokal; temp di data/tmp/.
 */
import { rmSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { TMP_DIR } from "./dataset.ts";

const FFMPEG = process.env.FFMPEG ?? "/usr/bin/ffmpeg";

async function fetchText(url: string, timeoutMs = 15000): Promise<string> {
  const res = await fetch(url, {
    headers: { Accept: "*/*", "User-Agent": "pelindung-cctv-snapshot/1.0" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.text();
}

async function fetchBinary(url: string, timeoutMs = 20000): Promise<ArrayBuffer> {
  const res = await fetch(url, {
    headers: { Accept: "*/*", "User-Agent": "pelindung-cctv-snapshot/1.0" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.arrayBuffer();
}

function firstSegmentLine(playlist: string): string | null {
  for (const raw of playlist.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    return line;
  }
  return null;
}

async function resolveSegmentUrl(streamUrl: string): Promise<string> {
  let playlistUrl = streamUrl;
  let text = await fetchText(playlistUrl);
  if (text.includes("#EXT-X-STREAM-INF")) {
    const variant = firstSegmentLine(text);
    if (!variant) throw new Error("playlist master tanpa varian");
    playlistUrl = new URL(variant, playlistUrl).href;
    text = await fetchText(playlistUrl);
  }
  const line = firstSegmentLine(text);
  if (!line) throw new Error("playlist tanpa segmen");
  return new URL(line, playlistUrl).href;
}

/** Ambil frame pertama stream → buffer JPEG 640w. */
export async function captureStreamJpeg(
  id: string,
  streamUrl: string,
  ffmpeg = FFMPEG
): Promise<ArrayBuffer> {
  const token = `${process.pid}-${Date.now()}-${randomBytes(3).toString("hex")}`;
  const segPath = join(TMP_DIR, `seg-${id}-${token}.ts`);
  const jpgPath = join(TMP_DIR, `frame-${id}-${token}.jpg`);
  try {
    const segUrl = await resolveSegmentUrl(streamUrl);
    const seg = await fetchBinary(segUrl);
    if (seg.byteLength < 1000) throw new Error(`segmen kecil (${seg.byteLength}B)`);
    await Bun.write(segPath, seg);

    const proc = Bun.spawn(
      [
        ffmpeg,
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-i",
        segPath,
        "-map",
        "0:v:0",
        "-frames:v",
        "1",
        "-vf",
        "scale=640:-2:force_original_aspect_ratio=decrease",
        "-q:v",
        "6",
        "-f",
        "image2",
        jpgPath,
      ],
      { stdout: "ignore", stderr: "pipe" }
    );

    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      proc.kill("SIGKILL");
    }, 20000);
    const exitCode = await proc.exited;
    clearTimeout(timer);

    if (timedOut) {
      throw new Error("ffmpeg timeout");
    }
    if (exitCode !== 0) {
      const errText = (await new Response(proc.stderr).text()).slice(0, 160).trim();
      throw new Error(`ffmpeg ${exitCode}: ${errText}`);
    }
    const jpg = Bun.file(jpgPath);
    if (!(await jpg.exists())) throw new Error("ffmpeg tidak menghasilkan gambar");
    const bytes = await jpg.arrayBuffer();
    if (bytes.byteLength < 512) throw new Error("gambar terlalu kecil");
    return bytes;
  } finally {
    try {
      rmSync(segPath, { force: true });
      rmSync(jpgPath, { force: true });
    } catch {
      /* ignore */
    }
  }
}
