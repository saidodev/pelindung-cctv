#!/usr/bin/env python3
"""Petakan setiap kamera CCTV ke kecamatan Kota Bandung.

Sumber batas: OpenStreetMap (Overpass, admin_level=6) → data/geo/kecamatan_bandung_osm.json.
Metode: point-in-polygon (even-odd) atas ring yang disusun dari member way; fallback
kecamatan terdekat untuk titik di luar batas; fallback nama-sefamili untuk kamera tanpa koordinat.

Output: data/geo/area_by_id.json dan tencent-api/server/areas.ts (salinan untuk bundel service).
"""
from __future__ import annotations

import collections
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CAMS = ROOT / "data/cctvs.json"
OSM = ROOT / "data/geo/kecamatan_bandung_osm.json"
OUT = ROOT / "data/geo/area_by_id.json"
OUT_SERVER = ROOT / "tencent-api/server/areas.ts"


def assemble_rings(members):
    segs = []
    for m in members:
        if m["type"] != "way":
            continue
        pts = [(p["lat"], p["lon"]) for p in m.get("geometry", []) if p]
        if len(pts) >= 2:
            segs.append(pts)
    rings, used = [], [False] * len(segs)
    for i, s in enumerate(segs):
        if used[i]:
            continue
        used[i] = True
        ring = list(s)
        changed = True
        while ring[0] != ring[-1] and changed:
            changed = False
            for j, t in enumerate(segs):
                if used[j]:
                    continue
                if t[0] == ring[-1]:
                    ring += t[1:]; used[j] = True; changed = True
                elif t[-1] == ring[-1]:
                    ring += list(reversed(t))[1:]; used[j] = True; changed = True
                elif t[-1] == ring[0]:
                    ring = t + ring[1:]; used[j] = True; changed = True
                elif t[0] == ring[0]:
                    ring = list(reversed(t)) + ring[1:]; used[j] = True; changed = True
        if ring[0] != ring[-1]:
            ring.append(ring[0])
        rings.append(ring)
    return rings


def point_in_rings(lat, lon, rings):
    inside = False
    for ring in rings:
        for i in range(len(ring) - 1):
            y1, x1 = ring[i]
            y2, x2 = ring[i + 1]
            if (y1 > lat) != (y2 > lat):
                if lon < x1 + (lat - y1) * (x2 - x1) / (y2 - y1):
                    inside = not inside
    return inside


def to_f(s):
    try:
        return float(s.strip())
    except Exception:
        return None


def main():
    osm = json.loads(OSM.read_text())["elements"]
    cams = json.loads(CAMS.read_text())
    kec = []
    for e in osm:
        rings = assemble_rings(e.get("members", []))
        pts = [p for r in rings for p in r]
        lat0 = sum(p[0] for p in pts) / len(pts)
        lon0 = sum(p[1] for p in pts) / len(pts)
        lats = [p[0] for p in pts]
        lons = [p[1] for p in pts]
        kec.append({
            "name": e["tags"]["name"],
            "rings": rings,
            "bbox": (min(lats), min(lons), max(lats), max(lons)),
            "center": (lat0, lon0),
        })

    area_by_id = {}
    pending = []
    for c in cams:
        lat, lon = to_f(c["lat"]), to_f(c["lng"])
        found = None
        if lat is not None and lon is not None:
            for k in kec:
                b = k["bbox"]
                if b[0] - 1e-6 <= lat <= b[2] + 1e-6 and b[1] - 1e-6 <= lon <= b[3] + 1e-6:
                    if point_in_rings(lat, lon, k["rings"]):
                        found = k["name"]
                        break
        if found:
            area_by_id[c["id"]] = found
        else:
            pending.append((c, lat, lon))

    # fallback 1: koordinat di luar batas → kecamatan terdekat (centroid poligon)
    still = []
    for c, lat, lon in pending:
        if lat is not None and lon is not None:
            best = min(kec, key=lambda k: (k["center"][0] - lat) ** 2 + (k["center"][1] - lon) ** 2)
            area_by_id[c["id"]] = best["name"]
        else:
            still.append(c)

    # fallback 2: tanpa koordinat → mayoritas kecamatan dari keluarga nama (token pertama)
    family = collections.defaultdict(collections.Counter)
    for c in cams:
        if c["id"] in area_by_id:
            tok = re.split(r"[\s_\-]", c["cctv_name"].replace("\xa0", " ").strip().upper())[0]
            family[tok][area_by_id[c["id"]]] += 1
    for c in still:
        tok = re.split(r"[\s_\-]", c["cctv_name"].replace("\xa0", " ").strip().upper())[0]
        area_by_id[c["id"]] = family[tok].most_common(1)[0][0] if family[tok] else "Lainnya"

    OUT.write_text(json.dumps(area_by_id, indent=1, ensure_ascii=False) + "\n")
    OUT_SERVER.write_text(
        "// Dibangkitkan oleh scripts/enrich_areas.py — jangan edit manual.\n"
        "export const AREA_BY_ID: Record<string, string> = "
        + json.dumps(area_by_id, ensure_ascii=False, indent=2)
        + ";\n"
    )
    dist = collections.Counter(area_by_id.values())
    print(f"mapped {len(area_by_id)}/{len(cams)} cameras across {len(dist)} kecamatan")
    for k, v in dist.most_common():
        print(f"  {k}: {v}")
    missing = [c["cctv_name"] for c in cams if c["id"] not in area_by_id]
    print("missing:", missing)


if __name__ == "__main__":
    main()
